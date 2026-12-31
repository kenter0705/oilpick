import {handleGilmaruNaver} from './gilmaru-naver.js';
import {handleGilmaruKakao} from './gilmaru-kakao.js';
/**
 * OILPICK secure API gateway
 * Secrets are configured on Cloudflare Workers, never committed to GitHub.
 * Cloudflare: OPINET_API_KEY secret, optional ALLOWED_ORIGIN var.
 */
// Stateful, atomic quota shared across all Worker isolates. The Worker fails closed
// if OPINET_BUDGET Durable Object binding is missing (never bypasses the limit).
const DAILY_COLLECTION_BUDGET = 10;
const DAILY_WORKER_BUDGET = 100; // Hard daily cap for this Worker; shared across all API endpoints and sessions.
const koreanDay=(timestamp=Date.now())=>new Date(timestamp+9*3600000).toISOString().slice(0,10);
async function findArchivedNearby({x,y,radius,sort,type},today,previousDay){
 try{
  const url='https://kenter0705.github.io/oilpick/data/daily-prices.json';
  const response=await fetch(url,{cf:{cacheEverything:true,cacheTtl:300}});
  if(!response.ok)return null;
  const archive=await response.json();
  const entry=archive.lowest?.[type];
  const timestamp=Date.parse(entry?.collectedAt);
  if(!Number.isFinite(timestamp)||!Array.isArray(entry.items))return null;
  const day=koreanDay(timestamp);
  if(day!==today&&day!==previousDay)return null;
  const rows=entry.items.flatMap(item=>{
   const stationX=Number(item.x),stationY=Number(item.y),price=Number(item.price);
   if(item.coordinateSystem!=='KATEC'||!item.id||stationX<10000||stationY<10000||!Number.isFinite(price)||price<=0)return [];
   const distanceMeters=Math.hypot(stationX-x,stationY-y);
   return distanceMeters<=radius?[{...item,distanceMeters}]:[];
  }).sort((a,b)=>sort==='1'?Number(a.price)-Number(b.price):a.distanceMeters-b.distanceMeters);
  if(!rows.length)return null;
  return {source:'Opinet archived lowest prices',fetchedAt:entry.collectedAt,saved:true,coverage:'partial',distanceKind:'straight-line',count:rows.length,items:rows};
 }catch{return null;}
}
async function fetchNearby({x,y,radius,sort,type},env){
 const j=await opinet('aroundAll.do',{x:String(x),y:String(y),radius:String(radius),sort,prodcd:FUELS[type]},env.OPINET_API_KEY,env,false);
 const rows=items(j).map(o=>({id:String(o.UNI_ID||''),name:String(o.OS_NM||''),brand:String(o.POLL_DIV_CD||o.POLL_DIV_CO||''),price:price(o.PRICE),distanceMeters:Number.isFinite(Number(o.DISTANCE))?Number(o.DISTANCE):null,coordinateSystem:'KATEC',x:Number(o.GIS_X_COOR)||null,y:Number(o.GIS_Y_COOR)||null})).filter(o=>o.id&&o.price!==null);
 if(!rows.length)throw new Error('OPINET_EMPTY');
 return {source:'Opinet',fetchedAt:new Date().toISOString(),query:{radius,sort,fuel:type,coordinateSystem:'KATEC'},count:rows.length,items:rows};
}

// Scheduled station-only collection. Public GETs never trigger upstream calls.
// The daily ceiling remains 10 actual Opinet requests, across all Worker endpoints.
async function collectStationPrices(env,storage){
 const today=koreanDay(), priorDay=await storage.get('stationCollectionDay');
 if(priorDay===today)return;
 const mark=await storage.transaction(async tx=>{
  if(await tx.get('stationCollectionDay')===today)return false;
  await tx.put('stationCollectionDay',today);return true;
 });
 if(!mark)return;
 const archive=await storage.get('stationPriceSnapshot')||{items:[]};
 const results=new Map((archive.items||[]).map(r=>[r.id+':'+r.prodcd,r]));
 const provinces=['04','05','01','02','03','06','08','09','10','11','14','15','17','18','19','20'];
 const fuels=Object.entries(FUELS);
 const selection=await storage.get('stationAreaCursor')||0;
 // Low-price list returns multiple individually identified stations per API call.
 // Two regions per day, five fuel types each; rotate rather than calling for every user.
 const areas=[provinces[selection%provinces.length],provinces[(selection+1)%provinces.length]];
 let attempts=0,successes=0,lastError=null;
 for(const area of areas){
  for(const [fuel,prodcd] of fuels){
   try{
    attempts++;
    const json=await opinet('lowTop10.do',{area,prodcd,cnt:'20'},env.OPINET_API_KEY,{...env,__scheduledCollection:true},false);
    const collectedAt=new Date().toISOString();
    let accepted=0;
    for(const o of items(json)){
     const id=String(o.UNI_ID||'').trim(),name=String(o.OS_NM||'').trim(),value=price(o.PRICE);
     const x=Number(o.GIS_X_COOR),y=Number(o.GIS_Y_COOR);
     if(!id||!name||value===null)continue;
     const row={id,name,prodcd,price:value,brandCode:String(o.POLL_DIV_CD||o.POLL_DIV_CO||''),address:String(o.NEW_ADR||o.VAN_ADR||''),areaCode:area,collectedAt,source:'opinet',coordinateSystem:'KATEC'};
     if(x>=10000&&x<=1000000&&y>=10000&&y<=1000000)Object.assign(row,{x,y});
     if(o.TRADE_DT)row.tradeDt=String(o.TRADE_DT);
     if(o.TRADE_TM)row.tradeTm=String(o.TRADE_TM);
     const prior=results.get(id+':'+prodcd);
     if(prior){
      for(const field of ['x','y','address','brandCode'])if((row[field]==null||row[field]==='')&&prior[field]!=null)row[field]=prior[field];
     }
     results.set(id+':'+prodcd,row);accepted++;
    }
    if(!accepted)throw new Error('OPINET_EMPTY');
    successes++;
   }catch(e){
    lastError=String(e?.message||'unknown').replace(/[A-Za-z0-9]{24,}/g,'[redacted]').slice(0,120);
    // Do not burn the entire quota when authentication, upstream, or quota is unavailable.
    if(!successes||String(e.message).includes('BUDGET'))break;
   }
  }
  if(!successes)break;
 }
 // Failed collection must not relabel or overwrite the last good snapshot.
 if(!successes)return;
 const snapshot={ok:true,source:'opinet',coverage:'partial',date:today,areas,attempts,successes,lastError,items:[...results.values()]};
 await storage.put('stationPriceSnapshot',snapshot);
 if(successes)await storage.put('stationAreaCursor',(selection+2)%provinces.length);
}

export class OpinetDailyBudget {
 constructor(state,env){this.state=state;this.env=env}
 async fetch(request){
  const operation=new URL(request.url).pathname;
  if(operation==='/station-collect'&&request.method==='POST'){
   if(!this.env.OPINET_API_KEY)return Response.json({error:'OPINET_NOT_CONFIGURED'},{status:503});
   if(!this.stationTask)this.stationTask=collectStationPrices(this.env,this.state.storage).finally(()=>{this.stationTask=null});
   await this.stationTask;return Response.json({ok:true});
  }
  if(operation==='/station-snapshot'&&request.method==='GET'){
   const saved=await this.state.storage.get('stationPriceSnapshot');
   return Response.json(saved||{ok:true,source:'opinet',coverage:'partial',items:[]});
  }
  if(operation==='/nearby'&&request.method==='POST')return this.nearby(await request.json());
  // Explicit read-only endpoint. Never fall back to Opinet or another live fetch.
  if(operation==='/nearby-cache'&&request.method==='GET'){
   const saved=await this.state.storage.get('nearby');
   const stamp=Date.parse(saved?.fetchedAt);
   if(!Number.isFinite(stamp)||stamp>Date.now()||koreanDay(stamp)!==koreanDay()||!Array.isArray(saved.items))return Response.json({saved:true,items:[]});
   return Response.json({saved:true,fetchedAt:saved.fetchedAt,items:saved.items});
  }
  if(operation==='/its-cctv')return this.cctv();
  if(operation==='/its-events')return this.itsEvents();
  if(operation==='/its-media-check')return this.itsMediaCheck(new URL(request.url).searchParams.get('name'));
  const date=koreanDay();
  return this.state.storage.transaction(async tx=>{
   const prior=await tx.get('quota');
   const count=prior?.date===date?prior.count:0;
   if(operation==='/status')return Response.json({date,used:count,limit:DAILY_WORKER_BUDGET,collectionLimit:DAILY_COLLECTION_BUDGET,collectionRemaining:Math.max(0,DAILY_COLLECTION_BUDGET-count),remaining:Math.max(0,DAILY_WORKER_BUDGET-count)});
   if(operation!=='/reserve')return new Response('Not Found',{status:404});
   if(count>=Math.min(DAILY_WORKER_BUDGET,DAILY_COLLECTION_BUDGET))return Response.json({error:'OPINET_DAILY_BUDGET',date,used:count,limit:DAILY_WORKER_BUDGET},{status:429});
   await tx.put('quota',{date,count:count+1});
   return Response.json({ok:true,date,used:count+1,remaining:DAILY_WORKER_BUDGET-count-1});
  });
 }

 // Separate Durable Object ID for ITS; never touches the Opinet quota or data.
 async cctv(){
  if(!this.cctvRequest)this.cctvRequest=this.loadCctv().finally(()=>{this.cctvRequest=null});
  const result=await this.cctvRequest;
  return Response.json(result.data,{status:result.status});
 }
 async loadCctv(){
  const key=this.env.ITS_OPENAPI_KEY||this.env.ITS_API_KEY;
  if(!key)return {status:503,data:{error:'ITS_CCTV_NOT_CONFIGURED'}};
  const now=Date.now(),month=koreanDay(now).slice(0,7),limit=1000;
  const prior=await this.state.storage.get('itsCctvSnapshot');
  if(prior&&now-Date.parse(prior.fetchedAt)<300000)return {status:200,data:{...prior,cached:true}};
  const reservation=await this.state.storage.transaction(async tx=>{
   const old=await tx.get('itsCctvQuota');
   const used=old?.month===month?old.used:0;
   if(used>=limit)return {error:'ITS_MONTHLY_LIMIT',month,used,limit};
   if(old?.lastAttempt&&now-old.lastAttempt<300000)return {error:'ITS_RETRY_COOLDOWN',month,used,limit};
   await tx.put('itsCctvQuota',{...old,month,used:used+1,lastAttempt:now});
   return {month,used:used+1,limit};
  });
  if(reservation.error)return {status:429,data:reservation};
  try{
   const endpoint=new URL('https://openapi.its.go.kr:9443/cctvInfo');
   for(const [k,v] of Object.entries({apiKey:key,type:'ex',cctvType:'1',minX:'124',maxX:'132',minY:'33',maxY:'39',getType:'json'}))endpoint.searchParams.set(k,v);
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
   let res;
   try{res=await fetch(endpoint.toString(),{headers:{Accept:'application/json'},signal:controller.signal,redirect:'manual'});}finally{clearTimeout(timer);}
   if(!res.ok)return {status:502,data:{error:'ITS_UPSTREAM_HTTP',upstreamStatus:res.status,quota:reservation}};
   const body=await res.text();
   let json;
   try{json=JSON.parse(body)}catch{return {status:502,data:{error:'ITS_INVALID_JSON',quota:reservation}}}
   const source=json?.response?.data;
   if(!Array.isArray(source))return {status:502,data:{error:'ITS_UNEXPECTED_RESPONSE',quota:reservation}};
   const rows=[];
   for(const row of source){
    const name=String(row?.cctvname??'').trim(),lat=Number(row?.coordy),lon=Number(row?.coordx),raw=String(row?.cctvurl??'').trim();
    if(!name||!Number.isFinite(lat)||!Number.isFinite(lon)||lat<33||lat>39||lon<124||lon>132||!raw||raw.includes(key))continue;
    let url;try{url=new URL(raw)}catch{continue}
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password||[...url.searchParams.keys()].some(k=>/^(apiKey|serviceKey)$/i.test(k)))continue;
    const route=/^\[([^\]]+)\]/.exec(name)?.[1]||'';
    rows.push({name,route,lat,lon,url:url.href,format:String(row?.cctvformat??''),type:String(row?.cctvtype??'1'),generatedAt:String(row?.filecreatetime??'')});
   }
   if(!rows.length)return {status:502,data:{error:'ITS_NO_VIDEO_ADDRESSES',received:source.length,quota:reservation}};
   const data={ok:true,source:'국가교통정보센터 ITS',fetchedAt:new Date().toISOString(),quota:reservation,count:rows.length,httpsCount:rows.filter(r=>r.url.startsWith('https:')).length,items:rows};
   await this.state.storage.put('itsCctvSnapshot',data);
   return {status:200,data};
  }catch{return {status:502,data:{error:'ITS_CCTV_CONNECTION_FAILED',quota:reservation}}}
 }

 async itsEvents(){
  if(!this.itsEventRequest)this.itsEventRequest=this.loadItsEvents().finally(()=>{this.itsEventRequest=null});
  const result=await this.itsEventRequest;
  return Response.json(result.data,{status:result.status});
 }
 async loadItsEvents(){
  const key=this.env.ITS_OPENAPI_KEY||this.env.ITS_API_KEY;
  if(!key)return {status:503,data:{error:'ITS_EVENTS_NOT_CONFIGURED'}};
  const now=Date.now(),month=koreanDay(now).slice(0,7),limit=1000;
  const prior=await this.state.storage.get('itsEventsSnapshot');
  if(prior&&now-Date.parse(prior.fetchedAt)<300000)return {status:200,data:{...prior,cached:true}};
  const reservation=await this.state.storage.transaction(async tx=>{
   const old=await tx.get('itsCctvQuota'),used=old?.month===month?old.used:0;
   if(used>=limit)return {error:'ITS_MONTHLY_LIMIT',month,used,limit};
   if(old?.lastEventAttempt&&now-old.lastEventAttempt<300000)return {error:'ITS_RETRY_COOLDOWN',month,used,limit};
   await tx.put('itsCctvQuota',{...old,month,used:used+1,lastEventAttempt:now});
   return {month,used:used+1,limit};
  });
  if(reservation.error)return {status:429,data:reservation};
  try{
   const endpoint=new URL('https://openapi.its.go.kr:9443/eventInfo');
   for(const [k,v] of Object.entries({apiKey:key,type:'ex',eventType:'all',minX:'124',maxX:'132',minY:'33',maxY:'39',getType:'json'}))endpoint.searchParams.set(k,v);
   const c=new AbortController(),t=setTimeout(()=>c.abort(),24000);let res;
   try{res=await fetch(endpoint,{headers:{Accept:'application/json'},signal:c.signal,redirect:'manual'});if(!res.ok)return {status:502,data:{error:'ITS_EVENTS_UPSTREAM_HTTP',upstreamStatus:res.status,quota:reservation}};
    const j=await res.json(),a=j?.response?.data??j?.response?.body?.items??j?.body?.items??j?.body?.item;
    const source=Array.isArray(a)?a:Array.isArray(a?.item)?a.item:null;
    if(!source)return {status:502,data:{error:'ITS_EVENTS_UNEXPECTED_RESPONSE',quota:reservation}};
    const items=source.flatMap(x=>{let lat=Number(x.coordY??x.coordy),lon=Number(x.coordX??x.coordx),road=String(x.roadName??x.roadname??'').trim(),message=String(x.message??'').trim();return lat>=33&&lat<=39&&lon>=124&&lon<=132&&road&&message?[{id:String(x.incidentId??''),road,roadNo:String(x.roadNo??''),lat,lon,message,kind:String(x.eventType??''),start:String(x.startDate??''),direction:String(x.roadDrcType??'')}]:[]});
    const data={ok:true,source:'국가교통정보센터 ITS',fetchedAt:new Date().toISOString(),quota:reservation,count:items.length,items};
    await this.state.storage.put('itsEventsSnapshot',data);return {status:200,data};
   }finally{clearTimeout(t)}
  }catch{return {status:502,data:{error:'ITS_EVENTS_CONNECTION_FAILED',quota:reservation}}}
 }
 async itsMediaCheck(name){
  const snapshot=await this.state.storage.get('itsCctvSnapshot');
  if(!snapshot?.items)return Response.json({error:'ITS_CCTV_SNAPSHOT_REQUIRED'},{status:409});
  const row=snapshot.items.find(x=>x.name===name);
  if(!row)return Response.json({error:'ITS_CCTV_NOT_FOUND'},{status:404});
  const url=new URL(row.url);
  if(url.hostname!=='cctvsec.ktict.co.kr'||url.username||url.password)return Response.json({error:'ITS_MEDIA_HOST_NOT_VERIFIED'},{status:422});
  const testKey='itsMediaProbe:'+row.name;
  const old=await this.state.storage.get(testKey);
  if(old&&old.fetchedAt===snapshot.fetchedAt)return Response.json(old);
  url.protocol='https:';
  let result={ok:false,https:false,manifest:false,cors:false,fetchedAt:snapshot.fetchedAt};
  const c=new AbortController(),t=setTimeout(()=>c.abort(),12000);
  try{
   const res=await fetch(url,{headers:{Origin:'https://kenter0705.github.io',Accept:'application/vnd.apple.mpegurl,application/x-mpegURL,*/*'},redirect:'manual',signal:c.signal});
   result.status=res.status;
   if(res.ok){const reader=res.body?.getReader();if(reader){try{const b=await reader.read();const head=new TextDecoder().decode(b.value||new Uint8Array());result.manifest=head.trimStart().startsWith('#EXTM3U');}finally{await reader.cancel().catch(()=>{})}}result.https=true;const h=res.headers.get('Access-Control-Allow-Origin');result.cors=h==='*'||h==='https://kenter0705.github.io';result.ok=result.https&&result.manifest&&result.cors;}
  }catch{result.error='ITS_MEDIA_HTTPS_UNREACHABLE'}finally{clearTimeout(t)}
  await this.state.storage.put(testKey,result);return Response.json(result);
 }

 async nearby(query){
  // One lookup per grid tile is in flight, even when several visitors search together.
  if(!this.nearbyRequest){
   this.nearbyRequest=this.loadNearby(query).finally(()=>{this.nearbyRequest=null;});
  }
  const {data,status}=await this.nearbyRequest;
  return Response.json(data,{status});
 }
 async loadNearby(query){
  const now=Date.now();
  const saved=await this.state.storage.get('nearby');
  const savedDay=saved?.fetchedAt?koreanDay(Date.parse(saved.fetchedAt)):null;
  const today=koreanDay(now);
  if(savedDay===today||savedDay===koreanDay(now-86400000)){
   return {data:{...saved,saved:true},status:200};
  }
  const archived=await findArchivedNearby(query,today,koreanDay(now-86400000));
  if(archived)return {data:archived,status:200};
  return {data:{error:'SAVED_PRICE_UNAVAILABLE',message:'해당 구역의 당일 또는 전일 저장 가격이 없습니다.'},status:503};
 }
 async alarm(){
  const saved=await this.state.storage.get('nearby');
  if(saved&&Date.now()-Date.parse(saved.fetchedAt)>=172800000)await this.state.storage.delete('nearby');
 }
}
async function budgetRequest(env,operation){
 if(!env.OPINET_BUDGET)throw new Error('OPINET_BUDGET_NOT_CONFIGURED');
 const id=env.OPINET_BUDGET.idFromName('shared-opinet-key-v1');
 const res=await env.OPINET_BUDGET.get(id).fetch('https://quota.internal/'+operation);
 const value=await res.json();
 if(!res.ok)throw new Error(value.error||'OPINET_BUDGET_UNAVAILABLE');
 return value;
}
const ORIGIN = 'https://kenter0705.github.io';
const FUELS = Object.freeze({gasoline:'B027',diesel:'D047',premium:'B034',kerosene:'C004',lpg:'K015'});
function cors(origin){return {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=120'}}
function reply(data,status,origin){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json;charset=utf-8',...cors(origin)}})}
function items(json){const a=json?.RESULT?.OIL??json?.RESPONSE?.OIL??json?.OIL??[];return Array.isArray(a)?a:(a?[a]:[])}
async function opinet(path,params,key,env,useCache=true){
 // Opinet public API documents certkey; the shared Worker quota remains enforced.
 // Successful responses are shared across requests for 15 minutes to conserve quota.
 const query=new URLSearchParams(Object.entries(params).map(([k,v])=>[k,String(v)]));
 const cache=useCache&&typeof caches!=='undefined'&&caches.default?caches.default:null;
 const cacheRequest=cache?new Request('https://oilpick-cache.invalid/opinet/'+encodeURIComponent(path)+'?'+query.toString()):null;
 if(cache){
  try{const existing=await cache.match(cacheRequest);if(existing){const payload=await existing.json();if(items(payload).length)return payload}}catch{}
 }
 if(!env.__scheduledCollection)throw new Error('SAVED_PRICE_UNAVAILABLE');
 const u=new URL('https://www.opinet.co.kr/api/'+path);
 u.searchParams.set('out','json');
 u.searchParams.set('certkey',key);
 u.searchParams.set('_t',String(Date.now()));
 for(const [k,v] of Object.entries(params))u.searchParams.set(k,String(v));
 await budgetRequest(env,'reserve');
 const response=await fetch(u.toString(),{headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw new Error('UPSTREAM_HTTP_'+response.status);
 const body=await response.text();let json;
 try{json=JSON.parse(body)}catch{throw new Error('UPSTREAM_BAD_JSON')}
 if(!json||typeof json!=='object'||!json.RESULT||!Object.prototype.hasOwnProperty.call(json.RESULT,'OIL'))throw new Error('UPSTREAM_UNEXPECTED_RESPONSE');
 if(cache&&items(json).length){
  try{await cache.put(cacheRequest,new Response(JSON.stringify(json),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=900'}}))}catch{}
 }
 return json;
}
function decodeXmlText(s){return String(s).replace(/&(?:amp|lt|gt|quot|apos|#(\d+)|#x([0-9a-fA-F]+));/g,(m,d,h)=>{if(d||h){const n=parseInt(d||h,h?16:10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):''}return {'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'" }[m]||m})}
function parseOpinetXml(xml){if(typeof xml!=='string'||xml.length>2000000||!/<RESULT(?:\s[^>]*)?>/i.test(xml))throw new Error('UPSTREAM_UNEXPECTED_XML');const list=[];for(const m of xml.matchAll(/<OIL(?:\s[^>]*)?>([\s\S]*?)<\/OIL>/gi)){const item={};for(const f of m[1].matchAll(/<([A-Z][A-Z0-9_]*)>([^<]*)<\/\1>/g))item[f[1]]=decodeXmlText(f[2]).trim();list.push(item)}return {RESULT:{OIL:list}}}
function opinetDiagnostic(j){
 const result=j?.RESULT||{};
 const code=String(result.CODE??result.RESULT_CODE??'').slice(0,40);
 const source=Object.prototype.hasOwnProperty.call(result,'OIL')?result.OIL:null;
 return {
  responseShape:Array.isArray(source)?'array':source===null?'missing':typeof source,
  recordCount:items(j).length,
  resultFields:Object.keys(result).filter(k=>/^[A-Z_]{1,28}$/.test(k)).slice(0,12),
  upstreamCode:code||null,
  guidance:'인증키가 등록되어도 오피넷 서비스 승인·활성화·호출 한도 문제로 빈 응답이 올 수 있습니다. 오피넷에서 발급 상태를 확인하세요.'
 };
}
function price(p){const n=Number(p);return Number.isFinite(n)&&n>0?n:null}
function oilPrices(v){return (Array.isArray(v)?v:(v?[v]:[])).map(p=>({fuelCode:String(p.PRODCD||''),price:price(p.PRICE),date:String(p.TRADE_DT||''),time:String(p.TRADE_TM||'')})).filter(p=>p.fuelCode&&p.price!==null)}
function dataAgeDays(v){if(!/^\d{8}$/.test(v))return null;const d=Date.UTC(+v.slice(0,4),+v.slice(4,6)-1,+v.slice(6,8));const now=Date.now();return Number.isFinite(d)?Math.floor((now-d)/86400000):null}

async function srtBooks(request,env,u){
 const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Content-Type':'application/json;charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'no-store'};
 const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(request.method!=='GET')return out({error:'METHOD_NOT_ALLOWED'},405);
 if(u.pathname==='/api/books/health')return out({ok:true,keyConfigured:!!env.YES24_API_KEY});
 const kind=u.pathname.split('/').pop();
 if(!['new','best'].includes(kind))return out({error:'NOT_FOUND'},404);
 if(!env.YES24_API_KEY)return out({error:'YES24_NOT_CONFIGURED'},503);
 const categoryId=u.searchParams.get('categoryId')||'001';
 const page=Number(u.searchParams.get('page')||1);
 const pageSize=Number(u.searchParams.get('pageSize')||20);
 if(!/^001(\d{3}){0,3}$/.test(categoryId)||!Number.isInteger(page)||page<1||page>50||!Number.isInteger(pageSize)||pageSize<1||pageSize>50)return out({error:'INVALID_QUERY'},400);
 const endpoint=new URL('https://apis.yes24.com/v1/category/'+(kind==='new'?'newproduct':'bestsellerMonthly'));
 for(const [k,v] of Object.entries({categoryId,page,pageSize}))endpoint.searchParams.set(k,String(v));
 const cacheKey=new Request(u.origin+'/__srt_books_cache/'+kind+'?'+endpoint.searchParams.toString());
 const cache=typeof caches!=='undefined'?caches.default:null;
 try{
  if(cache){try{const hit=await cache.match(cacheKey);if(hit)return out(await hit.json())}catch{}}
  let res;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),15000);
  try {
   res=await fetch(endpoint.toString(),{headers:{'X-Api-Key':env.YES24_API_KEY,Accept:'application/json'},signal:controller.signal,redirect:'manual'});
  } catch(e) {
   return out({error:controller.signal.aborted?'YES24_TIMEOUT':'YES24_NETWORK_ERROR',errorType:e?.name==='TypeError'?'TypeError':'Other'},502);
  } finally {clearTimeout(timer)}
  if(res.status>=300&&res.status<400)return out({error:'YES24_REDIRECT',upstreamStatus:res.status},502);
  if(!res.ok)return out({error:'YES24_UPSTREAM_HTTP',upstreamStatus:res.status},502);
  let j;try{j=await res.json()}catch{return out({error:'YES24_INVALID_JSON',upstreamStatus:res.status},502)}
  if(!Array.isArray(j?.data?.items))return out({error:'YES24_UNEXPECTED_RESPONSE'},502);
  const books=j.data.items.filter(i=>i&&i.title).map(i=>({itemId:i.itemId,title:i.title,author:i.author||'',publisher:i.publisher||'',isbn13:i.isbn13||'',publishDate:i.publishDate||'',cover:i.cover||'',link:i.link||('https://www.yes24.com/product/goods/'+i.itemId),salePrice:i.salePrice??null}));
  const data={source:'YES24',kind,categoryId,page,pageSize,total:j.data.totalCount??books.length,books,fetchedAt:new Date().toISOString()};
  if(cache){try{await cache.put(cacheKey,new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=300'}}))}catch{}}
  return out(data);
 }catch{return out({error:'YES24_CONNECTION_FAILED'},502)}
}
export default {async scheduled(event,env,ctx){
 if(!env.OPINET_BUDGET||!env.OPINET_API_KEY)return;
 const id=env.OPINET_BUDGET.idFromName('scheduled-station-prices-v1');
 ctx.waitUntil(env.OPINET_BUDGET.get(id).fetch('https://quota.internal/station-collect',{method:'POST'}));
},async fetch(request,env){const naver=await handleGilmaruNaver(request,env);if(naver)return naver;const kakao=await handleGilmaruKakao(request,env);if(kakao)return kakao;const bookUrl=new URL(request.url);if(bookUrl.pathname.startsWith('/api/books/'))return srtBooks(request,env,bookUrl);const origin=request.headers.get('Origin')||'';const allowed=env.ALLOWED_ORIGIN||ORIGIN;const headersOrigin=origin===allowed?allowed:allowed;if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors(headersOrigin)});if(request.method!=='GET')return reply({error:'METHOD_NOT_ALLOWED'},405,headersOrigin);
const u=new URL(request.url);if(u.pathname==='/api/health')return reply({ok:true,service:'oilpick-api',opinetConfigured:Boolean(env.OPINET_API_KEY),expresswayConfigured:Boolean(env.EX_API_KEY),itsCctvConfigured:Boolean(env.ITS_OPENAPI_KEY||env.ITS_API_KEY),opinetBudgetConfigured:Boolean(env.OPINET_BUDGET),liveSmsAlertsEnabled:false,naverConfigured:Boolean(env.NAVER_MAP_CLIENT_ID&&env.NAVER_MAP_CLIENT_SECRET),kakaoConfigured:Boolean(env.KAKAO_REST_API_KEY),kakaoDirectionsKeyConfigured:Boolean(env.KAKAO_MOBILITY_REST_API_KEY||env.KAKAO_REST_API_KEY),kakaoRateLimitConfigured:Boolean(env.GILMARU_KAKAO_RATE_LIMITER),version:'2.6'},200,headersOrigin);
if(['/api/traffic/cctv','/api/traffic/events','/api/traffic/media-check'].includes(u.pathname)){
 if(!env.ITS_OPENAPI_KEY&&!env.ITS_API_KEY)return reply({error:'ITS_CCTV_NOT_CONFIGURED'},503,headersOrigin);
 if(!env.OPINET_BUDGET)return reply({error:'ITS_CCTV_QUOTA_UNAVAILABLE'},503,headersOrigin);
 try{
  const id=env.OPINET_BUDGET.idFromName('independent-its-cctv-v1');
  const endpoint=u.pathname==='/api/traffic/events'?'its-events':u.pathname==='/api/traffic/media-check'?'its-media-check':'its-cctv';
  const request=new URL('https://quota.internal/'+endpoint);if(endpoint==='its-media-check')request.searchParams.set('name',(u.searchParams.get('name')||'').slice(0,150));
  const res=await env.OPINET_BUDGET.get(id).fetch(request.toString());
  const data=await res.json();
  return new Response(JSON.stringify(data),{status:res.status,headers:{...cors(headersOrigin),'Content-Type':'application/json;charset=utf-8','Cache-Control':'no-store'}});
 }catch{return reply({error:'ITS_CCTV_QUOTA_UNAVAILABLE'},503,headersOrigin)}
}
if(u.pathname==='/api/stations/snapshot'){
 if(!env.OPINET_BUDGET)return reply({error:'SAVED_PRICE_UNAVAILABLE'},503,headersOrigin);
 const id=env.OPINET_BUDGET.idFromName('scheduled-station-prices-v1');
 const result=await env.OPINET_BUDGET.get(id).fetch('https://quota.internal/station-snapshot');
 return reply(await result.json(),result.status,headersOrigin);
}
if(u.pathname==='/api/opinet/budget'){
 try{return reply({...(await budgetRequest(env,'status')),source:'Worker Durable Object',note:'다른 앱에서 직접 사용한 호출은 포함하지 않습니다.'},200,headersOrigin)}
 catch(e){return reply({error:String(e.message||e)},503,headersOrigin)}
}

// Live SMS alerts are temporarily disabled; stored Roadplus traffic remains available.
if(u.pathname==='/api/highway/alerts')return reply({error:'EX_ALERTS_DISABLED',message:'실시간 문자속보는 현재 제공하지 않습니다. 저장 교통정보를 이용해 주세요.'},410,headersOrigin);
if(u.pathname==='/api/highway/traffic'){
 if(!env.EX_API_KEY)return reply({error:'EX_API_NOT_CONFIGURED',message:'한국도로공사 공개키를 Cloudflare Worker EX_API_KEY Secret에 등록한 뒤 배포해야 합니다.'},503,headersOrigin);
 const route=(u.searchParams.get('route')||'').trim();
 if(route.length>45||(/[<>{}]/.test(route)))return reply({error:'INVALID_ROUTE'},400,headersOrigin);
 try{
  // Korea Expressway Corporation OpenAPI: real-time traffic speed/grade by VDS.
  const endpoint=new URL('https://data.ex.co.kr/openapi/odtraffic/trafficAmountByRealtime');
  endpoint.searchParams.set('key',env.EX_API_KEY);
  endpoint.searchParams.set('type','json');
  endpoint.searchParams.set('numOfRows','1000');
  endpoint.searchParams.set('pageNo','1');
  const response=await fetch(endpoint.toString(),{headers:{Accept:'application/json'},cf:{cacheTtl:60,cacheEverything:true}});
  if(!response.ok)throw Error('EX_TRAFFIC_HTTP_'+response.status);
  const raw=await response.text();
  let data;try{data=JSON.parse(raw)}catch{throw Error('EX_TRAFFIC_BAD_JSON')}
  const source=Array.isArray(data?.list)?data.list:Array.isArray(data?.trafficAmountByRealtime)?data.trafficAmountByRealtime:null;
  if(data?.code&&String(data.code).toUpperCase()!=='SUCCESS'&&String(data.code)!=='0')throw Error('EX_TRAFFIC_PROVIDER_ERROR_'+String(data.code).slice(0,24));
  if(!source)throw Error('EX_TRAFFIC_UNEXPECTED_FORMAT');
  const number=v=>{const n=Number(v);return v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(n)&&n>=0?n:null};
  const directionCodes={S:'상행',N:'상행',E:'하행',W:'하행'};
  const grades={'1':'원활','2':'서행','3':'정체'};
  const items=source.map(o=>({
   routeName:String(o.routeName??''),
   routeNo:String(o.routeNo??''),
   direction:directionCodes[String(o.updownTypeCode??'')]??'',
   directionCode:String(o.updownTypeCode??''),
   section:String(o.conzoneName??''),
   speedKmh:number(o.speed),
   trafficVolume:number(o.trafficAmout),
   congestionCode:String(o.grade??''),
   congestionLabel:grades[String(o.grade??'')]??'',
   observedAt:[o.stdDate,o.stdHour].filter(Boolean).join(' ')
  })).filter(o=>o.routeName&&o.section);
  const norm=v=>String(v||'').replace(/고속도로|선|\s/g,'');
  const filtered=route?items.filter(o=>norm(o.routeName)===norm(route)):items;
  return reply({source:'Korea Expressway Corporation',scope:'realtime-highway-traffic',fetchedAt:new Date().toISOString(),query:{route:route||null},count:filtered.length,items:filtered.slice(0,1500),notice:'데이터는 실시간 관측값입니다. 관측 시각과 소통등급은 원자료 기준이며, 미수집 구간을 원활로 해석하지 않습니다.'},200,headersOrigin);
 }catch(err){return reply({error:'EX_TRAFFIC_UPSTREAM_ERROR',message:'한국도로공사 실시간 소통정보 조회에 실패했습니다. 인증키 활성화 및 응답을 확인하세요.',reason:String(err?.message||'unknown').slice(0,100)},502,headersOrigin)}
}
if(u.pathname==='/api/highway/prices'){
 if(!env.EX_API_KEY)return reply({error:'EX_API_NOT_CONFIGURED',message:'한국도로공사 공개키를 Cloudflare Worker의 EX_API_KEY Secret에 등록해야 가격을 조회할 수 있습니다.'},503,headersOrigin);
 const route=(u.searchParams.get('route')||'').trim();
 if(route.length>50||(/[<>{}]/.test(route)))return reply({error:'INVALID_ROUTE'},400,headersOrigin);
 try{
  const ex=new URL('https://data.ex.co.kr/openapi/business/curStateStation');
  ex.searchParams.set('key',env.EX_API_KEY);
  ex.searchParams.set('type','json');
  ex.searchParams.set('numOfRows','1000');
  ex.searchParams.set('pageNo','1');
  if(route)ex.searchParams.set('routeName',route);
  const response=await fetch(ex.toString(),{headers:{Accept:'application/json'},cf:{cacheTtl:600,cacheEverything:true}});
  if(!response.ok)throw new Error('EX_UPSTREAM_HTTP_'+response.status);
  const raw=await response.text();
  let data;try{data=JSON.parse(raw)}catch{throw new Error('EX_BAD_JSON')}
  const list=Array.isArray(data?.list)?data.list:Array.isArray(data?.data)?data.data:Array.isArray(data?.items)?data.items:Array.isArray(data?.response?.body?.items?.item)?data.response.body.items.item:[];
  if(!Array.isArray(list))throw new Error('EX_UNEXPECTED_FORMAT');
  const p=value=>{const t=String(value??'').replace(/,/g,'').trim();if(!t||t==='-'||t.toUpperCase()==='X')return null;const n=Number(t);return Number.isFinite(n)&&n>0?n:null};
  const items=list.map(row=>({
   routeCode:String(row.routeCode??''),
   serviceAreaCode:String(row.serviceAreaCode??''),
   routeName:String(row.routeName??''),
   direction:String(row.direction??''),
   serviceAreaName:String(row.serviceAreaName??''),
   oilCompany:String(row.oilCompany??''),
   phone:String(row.telNo??''),
   lpgAvailable:String(row.lpgYn??''),
   prices:{gasoline:p(row.gasolinePrice),diesel:p(row.diselPrice??row.dieselPrice),lpg:p(row.lpgPrice)}
  })).filter(item=>item.serviceAreaName&&item.routeName);
  if(data?.code&&String(data.code)!=='SUCCESS'&&String(data.code)!=='0'&&items.length===0){
   return reply({error:'EX_API_ERROR',message:'한국도로공사 API가 오류를 반환했습니다. 키 활성화 및 사용 권한을 확인하세요.'},502,headersOrigin);
  }
  return reply({source:'Korea Expressway Corporation',scope:'highway-fuel-prices',fetchedAt:new Date().toISOString(),count:items.length,items},200,headersOrigin);
 }catch(err){return reply({error:'EX_UPSTREAM_ERROR',message:'한국도로공사 주유가격 조회가 실패했습니다.',reason:String(err?.message||'unknown').slice(0,120)},502,headersOrigin)}
}
if(u.pathname!=='/api/stations/around'&&!env.OPINET_API_KEY)return reply({error:'OPINET_NOT_CONFIGURED',message:'중계 서버의 오피넷 인증키가 등록되지 않았습니다.'},503,headersOrigin);
try{
 if(u.pathname==='/api/diagnostics/opinet-auth')return reply({error:'COLLECTION_ONLY'},403,headersOrigin);
 if(false){
  // Explicit, on-demand check: two calls total. No secrets, request URLs, or response bodies disclosed.
  const results={};
  for(const field of ['code','certkey']){
   try{
    const endpoint=new URL('https://www.opinet.co.kr/api/avgAllPrice.do');
    endpoint.searchParams.set('out','json');
    endpoint.searchParams.set(field,env.OPINET_API_KEY);
    await budgetRequest(env,'reserve');
    const r=await fetch(endpoint.toString(),{headers:{Accept:'application/json'}});
    const raw=await r.text();
    let j=null;try{j=JSON.parse(raw)}catch{}
    const oil=j?.RESULT?.OIL;
    const count=Array.isArray(oil)?oil.length:oil&&typeof oil==='object'?1:0;
    results[field]={httpStatus:r.status,recordCount:count,responseShape:Array.isArray(oil)?'array':oil===undefined?'missing':typeof oil,successful:r.ok&&count>0};
   }catch(e){results[field]={successful:false,errorType:'NETWORK_OR_UPSTREAM_ERROR'}}
  }
  return reply({source:'Opinet',checkedAt:new Date().toISOString(),testedEndpoint:'avgAllPrice.do',results,notice:'인증키 값은 출력하지 않습니다. 이 진단은 호출 한도에서 최대 2회를 사용합니다.'},200,headersOrigin);
 }

 if(u.pathname==='/api/stations/urea'){
  const area=(u.searchParams.get('area')||'').trim();
  if(area&&!/^[0-9]{2}$/.test(area))return reply({error:'INVALID_AREA',message:'요소수 지역코드는 시·도 2자리만 허용합니다.'},400,headersOrigin);
  // Official ureaPrice API: certkey, out=xml, optional two-digit area.
  // Successful nonempty results are cached for six hours (provider updates four times daily).
  const cache=typeof caches!=='undefined'&&caches.default?caches.default:null;
  const cacheKey=cache?new Request('https://oilpick-cache.invalid/urea/v2/'+(area||'all')):null;
  if(cache){
   try{
    const hit=await cache.match(cacheKey);
    if(hit){
     const old=await hit.json();
     if(Array.isArray(old.items)&&old.items.length)return reply({...old,cache:'hit'},200,headersOrigin);
    }
   }catch{}
  }
  if(!env.__scheduledCollection)return reply({error:'SAVED_PRICE_UNAVAILABLE'},503,headersOrigin);
  const endpoint=new URL('https://www.opinet.co.kr/api/ureaPrice.do');
  endpoint.searchParams.set('out','xml');
  endpoint.searchParams.set('certkey',env.OPINET_API_KEY);
  if(area)endpoint.searchParams.set('area',area);
  await budgetRequest(env,'reserve');
  const upstream=await fetch(endpoint.toString(),{headers:{Accept:'application/xml, application/json;q=0.9'}});
  if(!upstream.ok)throw new Error('UREA_UPSTREAM_HTTP_'+upstream.status);
  const body=await upstream.text();let j;
  if(body.trimStart().startsWith('<'))j=parseOpinetXml(body);
  else{
   try{j=JSON.parse(body)}catch{throw new Error('UREA_INVALID_RESPONSE')}
  }
  const raw=j?.RESULT?.OIL??j?.RESULT?.oil??j?.result?.oil??j?.result?.OIL??j?.OIL??j?.oil??[];
  const data=Array.isArray(raw)?raw:(raw&&typeof raw==='object'?[raw]:[]);
  const valid=v=>{const n=Number(String(v??'').replace(/,/g,'').trim());return Number.isFinite(n)&&n>0?n:null};
  const arr=data.map(o=>{
   const id=String(o.UNI_ID??o.uni_id??'').trim();
   const name=String(o.OS_NM??o.os_nm??'').trim();
   const date=String(o.TRADE_DT??o.trade_dt??'');
   const ageDays=dataAgeDays(date);
   const flag=String(o.STOCK_YN??o.stock_yn??'').toUpperCase();
   return {
    id,name,
    address:String(o.ADR??o.ADRESS??o.ADDRESS??o.adr??o.adress??''),
    phone:String(o.TEL??o.tel??''),
    coordinateSystem:'KATEC',
    x:valid(o.GIS_X_COOR??o.gis_x_coor),y:valid(o.GIS_Y_COOR??o.gis_y_coor),
    stockReported:flag==='Y'?'Y':flag==='N'?'N':'UNKNOWN',
    pricePerLiter:valid(o.PRICE??o.price),
    reportedDate:date,reportedTime:String(o.TRADE_TM??o.trade_tm??''),
    ageDays,isStale:ageDays===null?true:ageDays>1
   };
  }).filter(o=>o.id&&o.name);
  if(!arr.length){
   const result=j?.RESULT??j?.result??{};
   const code=String(result.CODE??result.code??result.RESULT_CODE??'').slice(0,32);
   return reply({error:'UREA_NO_RECORDS',endpoint:'ureaPrice.do',message:'요소수 판매 주유소 자료가 수신되지 않았습니다. 해당 지역 자료가 없거나 서비스 응답을 확인해야 합니다.',diagnostic:{recordCount:data.length,upstreamCode:code||null,format:body.trimStart().startsWith('<')?'xml':'json'},query:{area:area||null}},502,headersOrigin);
  }
  const result={source:'Opinet',scope:'urea-stations',fetchedAt:new Date().toISOString(),query:{area:area||null},count:arr.length,stockNotice:'재고와 판매가는 신고 시점 기준입니다. 방문 전 전화 확인이 필요합니다.',items:arr};
  if(cache){
   try{await cache.put(cacheKey,new Response(JSON.stringify(result),{headers:{'Content-Type':'application/json','Cache-Control':'public, max-age=21600'}}))}catch{}
  }
  return reply(result,200,headersOrigin);
 }

 if(u.pathname==='/api/prices/sido-average'){
 const sido=(u.searchParams.get('sido')||'').trim();
 const fuel=(u.searchParams.get('fuel')||'').trim();
 if(sido&&!/^\d{2}$/.test(sido))return reply({error:'INVALID_SIDO',message:'시·도 코드는 2자리 숫자여야 합니다.'},400,headersOrigin);
 if(fuel&&!Object.hasOwn(FUELS,fuel))return reply({error:'INVALID_FUEL'},400,headersOrigin);
 const params={};if(sido)params.sido=sido;if(fuel)params.prodcd=FUELS[fuel];
 const j=await opinet('avgSidoPrice.do',params,env.OPINET_API_KEY,env);
 const rows=items(j).map(o=>({sidoCode:String(o.SIDOCD||''),sidoName:String(o.SIDONM||''),fuelCode:String(o.PRODCD||''),price:price(o.PRICE),difference:o.DIFF===undefined||o.DIFF===null||String(o.DIFF).trim()===''?null:Number.isFinite(Number(o.DIFF))?Number(o.DIFF):null})).filter(o=>o.sidoCode&&o.fuelCode&&o.price!==null);
 if(!rows.length)return reply({error:'OPINET_EMPTY',endpoint:'avgSidoPrice.do',message:'시·도 평균가격 데이터가 없습니다. 오피넷 호출 한도와 실제 응답을 확인하세요.'},502,headersOrigin);
 return reply({source:'Opinet',scope:'sido-average',fetchedAt:new Date().toISOString(),query:{sido:sido||null,fuel:fuel||null},count:rows.length,items:rows},200,headersOrigin);
 }
 if(u.pathname==='/api/prices/sigun-average'){
 const sido=(u.searchParams.get('sido')||'').trim();
 const sigun=(u.searchParams.get('sigun')||'').trim();
 const fuel=(u.searchParams.get('fuel')||'').trim();
 if(!/^\d{2}$/.test(sido))return reply({error:'INVALID_SIDO',message:'시·도코드는 2자리 숫자여야 합니다.'},400,headersOrigin);
 if(sigun&&(!/^\d{4}$/.test(sigun)||!sigun.startsWith(sido)))return reply({error:'INVALID_SIGUN',message:'시·군·구코드는 해당 시·도의 4자리 코드여야 합니다.'},400,headersOrigin);
 if(fuel&&!Object.hasOwn(FUELS,fuel))return reply({error:'INVALID_FUEL'},400,headersOrigin);
 const p={sido};if(sigun)p.sigun=sigun;if(fuel)p.prodcd=FUELS[fuel];
 const j=await opinet('avgSigunPrice.do',p,env.OPINET_API_KEY,env);
 const arr=items(j).map(o=>({sigunCode:String(o.SIGUNCD||''),sigunName:String(o.SIGUNNM||''),fuelCode:String(o.PRODCD||''),price:price(o.PRICE),difference:Number.isFinite(Number(o.DIFF))?Number(o.DIFF):null})).filter(o=>o.sigunCode&&o.fuelCode&&o.price!==null);
 if(!arr.length)return reply({error:'OPINET_EMPTY',endpoint:'avgSigunPrice.do',message:'선택 지역의 평균 유가 데이터가 없습니다. 인증키 권한, 호출 한도, 지역코드를 확인하세요.'},502,headersOrigin);
 return reply({source:'Opinet',scope:'sigun-average',fetchedAt:new Date().toISOString(),query:{sido,sigun:sigun||null,fuel:fuel||null},count:arr.length,items:arr},200,headersOrigin);
 }
 if(u.pathname==='/api/areas'){
 const code=(u.searchParams.get('area')||'').trim();
 if(code && !/^[0-9]{2,5}$/.test(code))return reply({error:'INVALID_AREA_CODE',message:'오피넷 지역코드는 2~5자리 숫자만 허용합니다.'},400,headersOrigin);
 const j=await opinet('areaCode.do',code?{area:code}:{},env.OPINET_API_KEY,env);
 const areas=items(j).map(o=>({code:String(o.AREA_CD??''),name:String(o.AREA_NM??'')})).filter(o=>o.code&&o.name);
 if(!areas.length)return reply({error:'OPINET_EMPTY',endpoint:'areaCode.do',message:'지역코드 데이터가 없습니다. API 응답 또는 호출 한도를 확인하세요.'},502,headersOrigin);
 return reply({source:'Opinet',level:code?'sigungu':'sido',parent:code||null,fetchedAt:new Date().toISOString(),count:areas.length,items:areas},200,headersOrigin);
 }
 if(u.pathname==='/api/stations/around/cache-grid'){
  if(origin!==allowed)return reply({error:'ORIGIN_NOT_ALLOWED'},403,headersOrigin);
  const type=String(u.searchParams.get('fuel')||'gasoline'),radius=Number(u.searchParams.get('radius'));
  const raw=u.searchParams.get('centers')||'';
  if(radius!==5000||u.searchParams.get('cacheOnly')!=='1'||!Object.hasOwn(FUELS,type)||raw.length>400)return reply({error:'INVALID_CACHE_GRID'},400,headersOrigin);
  const points=raw.split(';').map(v=>v.split(',').map(Number));
  if(!points.length||points.length>20||points.some(p=>p.length!==2||p.some(v=>!Number.isInteger(v)||v<10000||v>1000000)))return reply({error:'INVALID_CACHE_GRID'},400,headersOrigin);
  if(!env.OPINET_BUDGET)return reply({error:'CACHE_UNAVAILABLE'},503,headersOrigin);
  const rows=new Map();let newest=0;
  async function read(p,sort){
   const id=env.OPINET_BUDGET.idFromName('nearby-v1:'+p[0]+':'+p[1]+':5000:'+sort+':'+type);
   try{const res=await env.OPINET_BUDGET.get(id).fetch('https://quota.internal/nearby-cache');
    if(!res.ok)return;const b=await res.json(),time=Date.parse(b.fetchedAt);
    if(b.saved!==true||!Array.isArray(b.items)||!Number.isFinite(time)||time>Date.now()||koreanDay(time)!==koreanDay())return;
    newest=Math.max(newest,time);
    for(const row of b.items){
     if(!row.id||!row.name||!Number.isFinite(Number(row.price))||Number(row.price)<=0)continue;
     const old=rows.get(row.id);
     if(!old||time>old.collectedTime)rows.set(row.id,{...row,basisDate:koreanDay(time),collectedTime:time});
    }
   }catch{}
  }
  // Two old sort-specific tile caches, at most 40 Durable Object reads per batch.
  await Promise.all(points.flatMap(p=>[read(p,'1'),read(p,'2')]));
  return reply({saved:true,fetchedAt:newest?new Date(newest).toISOString():null,count:rows.size,items:[...rows.values()]},200,headersOrigin);
 }
 if(u.pathname==='/api/stations/around'){
 const x=Number(u.searchParams.get('x')),y=Number(u.searchParams.get('y'));
 const radius=Number(u.searchParams.get('radius')||5000);
 const sort=String(u.searchParams.get('sort')||'1');
 const type=String(u.searchParams.get('fuel')||'gasoline');
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<10000||x>1000000||y<10000||y>1000000)return reply({error:'INVALID_KATEC_COORDINATES',message:'KATEC 좌표 x와 y가 필요합니다.'},400,headersOrigin);
 if(!Number.isInteger(radius)||radius<100||radius>30000)return reply({error:'INVALID_RADIUS',message:'반경은 100~30000m로 설정하세요.'},400,headersOrigin);
 if(sort!=='1'&&sort!=='2')return reply({error:'INVALID_SORT'},400,headersOrigin);
 if(!Object.hasOwn(FUELS,type))return reply({error:'INVALID_FUEL'},400,headersOrigin);
 if(!env.OPINET_BUDGET)throw new Error('OPINET_BUDGET_NOT_CONFIGURED');
 const tile=env.OPINET_BUDGET.idFromName(`nearby-v1:${x}:${y}:${radius}:${sort}:${type}`);
 const result=await env.OPINET_BUDGET.get(tile).fetch('https://quota.internal/nearby',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({x,y,radius,sort,type})
 });
 const payload=await result.json();
 return reply(payload,result.status,headersOrigin);
 }
 if(u.pathname==='/api/stations/detail'){const id=(u.searchParams.get('id')||'').trim();if(!/^[A-Za-z0-9]{5,24}$/.test(id))return reply({error:'INVALID_STATION_ID'},400,headersOrigin);const j=await opinet('detailById.do',{id},env.OPINET_API_KEY,env);const a=items(j);if(!a.length)return reply({error:'OPINET_EMPTY',endpoint:'detailById.do',message:'주유소 상세정보가 비어 있습니다. API 호출 한도 및 인증권한을 확인하세요.'},502,headersOrigin);const o=a[0];const prices=oilPrices(o.OIL_PRICE);const newestDate=prices.map(p=>p.date).filter(v=>/^\d{8}$/.test(v)).sort().at(-1)||null;const ageDays=newestDate?dataAgeDays(newestDate):null;return reply({source:'Opinet',fetchedAt:new Date().toISOString(),item:{id:o.UNI_ID||id,name:o.OS_NM||'',brand:o.POLL_DIV_CD||o.POLL_DIV_CO||'',address:o.NEW_ADR||o.VAN_ADR||'',phone:o.TEL||'',carWash:o.CAR_WASH_YN==='Y',maintenance:o.MAINT_YN==='Y',convenience:o.CVS_YN==='Y',coordinateSystem:'KATEC',x:o.GIS_X_COOR||null,y:o.GIS_Y_COOR||null,lastReportedDate:newestDate,ageDays,isHistorical:ageDays===null?null:ageDays>7,prices}},200,headersOrigin)}
 if(u.pathname==='/api/prices/average'){const j=await opinet('avgAllPrice.do',{},env.OPINET_API_KEY,env);if(!items(j).length)return reply({error:'OPINET_EMPTY',message:'오피넷이 빈 목록을 반환했습니다. 인증키의 유효성 및 API 사용 권한을 확인하세요.',endpoint:'avgAllPrice.do',diagnostic:opinetDiagnostic(j)},502,headersOrigin);const arr=items(j).map(o=>({tradeDate:String(o.TRADE_DT||''),fuelCode:String(o.PRODCD??o.PROD_CD??''),fuelName:String(o.PRODNM||''),price:price(o.PRICE),difference:Number.isFinite(Number(o.DIFF))?Number(o.DIFF):null})).filter(o=>o.price!==null);return reply({source:'Opinet',fetchedAt:new Date().toISOString(),items:arr},200,headersOrigin)}
 if(u.pathname==='/api/prices/lowest'){const type=u.searchParams.get('fuel')||'gasoline';if(!Object.hasOwn(FUELS,type))return reply({error:'INVALID_FUEL'},400,headersOrigin);const area=(u.searchParams.get('area')||'').trim();const count=Number(u.searchParams.get('cnt')||10);
 if(area&&!/^(?:[0-9]{2}|[0-9]{4})$/.test(area))return reply({error:'INVALID_AREA',message:'지역코드는 시·도 2자리 또는 시·군·구 4자리 숫자여야 합니다.'},400,headersOrigin);
 if(!Number.isInteger(count)||count<1||count>20)return reply({error:'INVALID_COUNT',message:'조회 건수는 1~20이어야 합니다.'},400,headersOrigin);
 const params={prodcd:FUELS[type],cnt:String(count)};if(area)params.area=area;
 const j=await opinet('lowTop10.do',params,env.OPINET_API_KEY,env);if(!items(j).length)return reply({error:'OPINET_EMPTY',message:'오피넷에서 최저가 목록이 비어 있습니다. 인증키 유효성, API 승인 범위, 상위 서버 응답을 점검하세요.',endpoint:'lowTop10.do',fuel:type,diagnostic:opinetDiagnostic(j)},502,headersOrigin);const arr=items(j).map(o=>({id:String(o.UNI_ID??o.OS_NM??''),name:o.OS_NM||'주유소',brand:o.POLL_DIV_CD||o.POLL_DIV_CO||'',address:o.NEW_ADR||o.VAN_ADR||'',price:price(o.PRICE),fuel:type,coordinateSystem:'KATEC',x:price(o.GIS_X_COOR),y:price(o.GIS_Y_COOR),rawLocationAvailable:Boolean(o.GIS_X_COOR&&o.GIS_Y_COOR)})).filter(o=>o.price!==null);return reply({source:'Opinet',scope:area?'지역별 최저가':'전국 최저가',query:{area:area||null,cnt:count,fuel:type},fetchedAt:new Date().toISOString(),items:arr},200,headersOrigin)}
 return reply({error:'NOT_FOUND'},404,headersOrigin)
}catch(e){return reply({error:'UPSTREAM_ERROR',message:'오피넷 조회에 실패했습니다. API 키 권한과 제공 데이터 범위를 확인하세요.',reason:String(e?.message||'unknown').replace(/[A-Za-z0-9]{24,}/g,'[redacted]')},502,headersOrigin)}
}};
