// ITS CCTV API gateway. No key or arbitrary URL is accepted from the client.
const ENDPOINT='https://openapi.its.go.kr:9443/cctvInfo';
const keyOf=env=>env.ITS_OPENAPI_KEY||env.ITS_API_KEY||env.CCTV_API_KEY||'';
const textValue=value=>typeof value==='object' && value!==null?String(value.value??''):String(value??'');
const unescapeXml=value=>value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(?:amp|lt|gt|quot|apos);/g,m=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[m]));
export function decodeCameras(raw,bounds,secret=''){
 let rows;
 if(raw.trimStart().startsWith('<')){
  rows=[...raw.matchAll(/<data(?:\s[^>]*)?>([\s\S]*?)<\/data>/gi)].map(m=>{
   const result={};for(const f of m[1].matchAll(/<(cctvname|cctvurl|coordx|coordy|cctvformat|cctvtype|filecreatetime)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi))result[f[1].toLowerCase()]=unescapeXml(f[2].trim());
   return result;
  });
  if(!/<response(?:\s|>)/i.test(raw))throw Error('ITS_RESPONSE_INVALID');
 }else{
  const root=JSON.parse(raw),response=root.response;
  if(!response||!Object.hasOwn(response,'data'))throw Error('ITS_RESPONSE_INVALID');
  const data=response.data;rows=Array.isArray(data)?data:data&&typeof data==='object'?[data]:[];
 }
 const seen=new Set(),items=[];
 for(const row of rows){
  if(!row||typeof row!=='object')continue;
  const name=textValue(row.cctvname).trim().slice(0,120);
  const lat=Number(row.coordy),lng=Number(row.coordx??row.cctvname?.coordx);
  const rawUrl=textValue(row.cctvurl).trim();
  if(!name||!Number.isFinite(lat)||!Number.isFinite(lng)||lat<bounds.minY||lat>bounds.maxY||lng<bounds.minX||lng>bounds.maxX||!rawUrl||rawUrl.length>3000)continue;
  let url;try{url=new URL(rawUrl)}catch{continue;}
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password||(secret&&rawUrl.includes(secret)))continue;
  const format=textValue(row.cctvformat).toUpperCase();
  if(format&&format!=='MP4')continue;
  const id=name+'@'+lat.toFixed(6)+','+lng.toFixed(6);
  if(seen.has(id))continue;seen.add(id);
  items.push({id,name,lat,lng,format:'MP4',url:url.href,inline:url.protocol==='https:',observedAt:textValue(row.filecreatetime).slice(0,32)});
 }
 return items;
}
export async function handleItsCctv(request,env,reserve){
 const u=new URL(request.url);
 if(!['/api/cctv/status','/api/cctv/cameras'].includes(u.pathname))return null;
 const headers={'Content-Type':'application/json; charset=utf-8','Access-Control-Allow-Origin':env.ALLOWED_ORIGIN||'https://kenter0705.github.io','Access-Control-Allow-Methods':'GET, OPTIONS','Vary':'Origin','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(request.method!=='GET')return reply({error:'METHOD_NOT_ALLOWED'},405);
 const key=keyOf(env);
 if(u.pathname.endsWith('/status'))return reply({configured:!!key&&!!env.OPINET_BUDGET,source:'국가교통정보센터 ITS'});
 if(!key||!env.OPINET_BUDGET)return reply({error:'ITS_CCTV_NOT_CONFIGURED'},503);
 const bounds={};for(const k of ['minX','maxX','minY','maxY']){
  const v=u.searchParams.get(k);if(v===null||v.trim()==='')return reply({error:'INVALID_BOUNDS'},400);
  bounds[k]=Number(v);if(!Number.isFinite(bounds[k]))return reply({error:'INVALID_BOUNDS'},400);
 }
 if(bounds.minX<124||bounds.maxX>132||bounds.minY<33||bounds.maxY>39.5||bounds.maxX<=bounds.minX||bounds.maxY<=bounds.minY||bounds.maxX-bounds.minX>2||bounds.maxY-bounds.minY>2)return reply({error:'ZOOM_IN'},400);
 // Round outward to a small shared search grid. Never collect the whole country.
 for(const k of Object.keys(bounds))bounds[k]=Number((k.startsWith('min')?Math.floor(bounds[k]*100)/100:Math.ceil(bounds[k]*100)/100).toFixed(2));
 const cacheUrl=new URL(u.origin+'/__its_camera_cache');for(const [k,v] of Object.entries(bounds))cacheUrl.searchParams.set(k,String(v));
 const cache=typeof caches!=='undefined'?caches.default:null;
 const cacheKey=new Request(cacheUrl);
 try{const hit=await cache?.match(cacheKey);if(hit)return reply(await hit.json());}catch{}
 try{await reserve()}catch{return reply({error:'ITS_CCTV_BUDGET_UNAVAILABLE'},429);}
 try{
  const target=new URL(ENDPOINT);for(const [k,v] of Object.entries({apiKey:key,type:'ex',cctvType:'2',getType:'json',...bounds}))target.searchParams.set(k,String(v));
  const upstream=await fetch(target,{signal:AbortSignal.timeout(10000),redirect:'manual',headers:{Accept:'application/json, application/xml'}});
  if(!upstream.ok)return reply({error:'ITS_CCTV_UPSTREAM'},502);
  const raw=await upstream.text();if(raw.length>3e6)return reply({error:'ITS_CCTV_RESPONSE_TOO_LARGE'},502);
  const items=decodeCameras(raw,bounds,key);
  // An empty or malformed response must not masquerade as a successful video feed.
  if(!items.length)return reply({error:'ITS_CCTV_NO_CAMERAS'},404);
  const data={source:'국가교통정보센터 ITS',fetchedAt:new Date().toISOString(),items};
  try{await cache?.put(cacheKey,new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json','Cache-Control':'public,max-age=30'}}))}catch{}
  return reply(data);
 }catch{return reply({error:'ITS_CCTV_UPSTREAM'},502);}
}
