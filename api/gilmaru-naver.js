// NAVER Maps gateway. Separate from Opinet and existing Kakao routes.
// The Cloudflare rate limiter is a short-window abuse guard; NCP console quotas remain authoritative.
const BASE='https://maps.apigw.ntruss.com';
const OPTIONS=new Set(['traoptimal','trafast','tracomfort','traavoidtoll','traavoidcaronly']);
const coord=v=>{
  const p=String(v??'').split(',');
  if(p.length!==2||p.some(x=>!x.trim()||!/^[-+]?\d+(?:\.\d+)?$/.test(x.trim())))return null;
  const [x,y]=p.map(Number);
  return Number.isFinite(x)&&Number.isFinite(y)&&x>=124&&x<=132&&y>=32&&y<=39?[x,y]:null;
};
const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export async function handleGilmaruNaver(request,env,fetcher=(...args)=>globalThis.fetch(...args)){
  const url=new URL(request.url);
  const operation=url.pathname==='/api/gilmaru/naver/config'?'config':url.pathname==='/api/gilmaru/naver/geocode'?'geocode':url.pathname==='/api/gilmaru/naver/reverse-geocode'?'reverse-geocode':url.pathname==='/api/gilmaru/naver/directions'?'directions':null;
  if(!operation)return null;
  const origin=request.headers.get('Origin');
  const allowed=env.GILMARU_ALLOWED_ORIGIN||'https://kenter0705.github.io';
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin','X-Content-Type-Options':'nosniff'};
  if(origin===allowed)headers['Access-Control-Allow-Origin']=allowed;
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  const fail=(error,status)=>json({ok:false,error},status);
  if(origin!==allowed)return fail('ORIGIN_NOT_ALLOWED',403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
  if(request.method!=='GET')return fail('METHOD_NOT_ALLOWED',405);
  const clientId=String(env.NAVER_MAP_CLIENT_ID||'').trim(),clientSecret=String(env.NAVER_MAP_CLIENT_SECRET||'').trim(),opinet=String(env.OPINET_API_KEY||'').trim();
  if(!clientId||!clientSecret)return fail('NAVER_SECRET_MISSING',503);
  if(clientId===clientSecret||clientId===opinet||clientSecret===opinet)return fail('API_KEY_COLLISION',503);
  // Browser Maps SDK requires the public client ID; never return the REST secret.
  if(operation==='config')return json({ok:true,clientId});
  let endpoint,params,option,api;
  if(operation==='geocode'){
    const query=(url.searchParams.get('query')||'').trim();
    if(query.length<2||query.length>100||/[\x00-\x1f<>]/.test(query))return fail('INVALID_QUERY',400);
    endpoint='/map-geocode/v2/geocode';params=new URLSearchParams({query,count:'10'});api='Geocoding';
  }else if(operation==='reverse-geocode'){
    const p=coord(url.searchParams.get('coords'));
    if(!p)return fail('INVALID_COORDINATES',400);
    endpoint='/map-reversegeocode/v2/gc';params=new URLSearchParams({coords:p.join(','),sourcecrs:'epsg:4326',orders:'roadaddr,addr',output:'json'});api='Reverse Geocoding';
  }else{
    const from=coord(url.searchParams.get('origin')),to=coord(url.searchParams.get('destination'));
    if(!from||!to)return fail('INVALID_COORDINATES',400);
    if(from[0]===to[0]&&from[1]===to[1])return fail('IDENTICAL_ENDPOINTS',400);
    const singular=url.searchParams.get('waypoint'),plural=url.searchParams.get('waypoints');
    if(singular!==null&&plural!==null)return fail('INVALID_WAYPOINT',400);
    const raw=plural??singular;
    const via=raw===null?[]:raw.split('|').map(coord);
    if(via.length>15||via.some(p=>!p))return fail('INVALID_WAYPOINT',400);
    option=url.searchParams.get('option')||'traoptimal';
    if(!OPTIONS.has(option))return fail('INVALID_OPTION',400);
    api=via.length>5?'Directions 15':'Directions 5';
    endpoint=via.length>5?'/map-direction-15/v1/driving':'/map-direction/v1/driving';
    params=new URLSearchParams({start:from.join(','),goal:to.join(','),option});
    if(via.length)params.set('waypoints',via.map(p=>p.join(',')).join('|'));
  }
  // Existing binding is reused with independent NAVER keys. Do not consume Opinet quotas.
  const limiter=env.GILMARU_KAKAO_RATE_LIMITER;
  if(!limiter||typeof limiter.limit!=='function')return fail('RATE_LIMITER_NOT_CONFIGURED',503);
  try{
    const ip=request.headers.get('CF-Connecting-IP')||'unknown';
    if(!(await limiter.limit({key:'naver:'+operation+':'+ip})).success)return fail('RATE_LIMIT',429);
    if(!(await limiter.limit({key:'naver:shared:'+api})).success)return fail('RATE_LIMIT',429);
  }catch{return fail('RATE_LIMITER_UNAVAILABLE',503)}
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);
  let phase='FETCH';
  try{
    const response=await fetcher(BASE+endpoint+'?'+params,{headers:{
      'x-ncp-apigw-api-key-id':clientId,
      'x-ncp-apigw-api-key':clientSecret,Accept:'application/json'
    },signal:ctl.signal,redirect:'manual'});
    if(!response.ok){
      if(response.status===401){let subtype='';try{const error=await response.json();const code=String(error?.error?.errorCode??error?.errorCode??error?.code??'');if(code==='200'||code==='210')subtype='_'+code}catch{}return fail('NAVER_UPSTREAM_401'+subtype,502)}
      return fail('NAVER_UPSTREAM_'+response.status,response.status===429?429:502);
    }
    phase='PARSE';
    const body=await response.json();
    if(operation==='geocode'){
      if(body.status!=='OK'||!Array.isArray(body.addresses))return fail('NAVER_GEOCODE_INVALID',502);
      const documents=body.addresses.slice(0,10).flatMap(a=>{
        const p=coord(String(a.x??'')+','+String(a.y??''));
        const address=String(a.roadAddress||a.jibunAddress||'');
        return p&&address?[{id:'naver-address:'+p.join(','),name:address,address,lon:p[0],lat:p[1],category:'주소'}]:[];
      });
      return json({ok:true,source:'Naver Geocoding',documents,meta:{is_end:true,total_count:documents.length},scope:'address-only'});
    }
    if(operation==='reverse-geocode'){
      if(body.status?.code!==0||!Array.isArray(body.results))return fail('NAVER_REVERSE_GEOCODE_INVALID',502);
      const row=body.results.find(x=>x.name==='roadaddr')||body.results.find(x=>x.name==='addr');
      const area=row?.region||{},land=row?.land||{};
      const parts=[area.area1?.name,area.area2?.name,area.area3?.name,area.area4?.name,land.name,[land.number1,land.number2].filter(v=>v&&v!=='0').join('-')];
      return json({ok:true,source:'Naver Reverse Geocoding',address:parts.filter(Boolean).join(' ')});
    }
    if(body.code!==0)return fail('NO_ROUTE',422);
    const route=body.route?.[option]?.[0],summary=route?.summary;
    if(!summary||!Array.isArray(route.path)||route.path.length<2||!nonnegative(summary.distance)||!nonnegative(summary.duration))return fail('NAVER_ROUTE_INVALID',502);
    // Reject corrupted geometry rather than silently making straight-line gaps.
    const path=route.path.map(p=>Array.isArray(p)&&p.length===2?coord(p.join(',')):null);
    if(path.some(p=>!p))return fail('NAVER_ROUTE_INVALID',502);
    const sections=(Array.isArray(route.section)?route.section:[]).flatMap(s=>{
      if(!Number.isInteger(s.pointIndex)||!Number.isInteger(s.pointCount)||s.pointIndex<0||s.pointCount<1||s.pointIndex+s.pointCount>path.length)return [];
      return [{name:String(s.name||''),pointIndex:s.pointIndex,pointCount:s.pointCount,distance:nonnegative(s.distance)?s.distance:null,speed:nonnegative(s.speed)?s.speed:null,congestion:Number.isInteger(s.congestion)?s.congestion:null}];
    });
    return json({ok:true,source:'Naver Maps',api,option,paths:[path.map(([x,y])=>[y,x])],distance:summary.distance,duration:summary.duration/1000,tollFare:nonnegative(summary.tollFare)?summary.tollFare:null,fuelPrice:nonnegative(summary.fuelPrice)?summary.fuelPrice:null,sections,waypointDistance:null,highwayOnly:false});
  }catch(e){return fail('NAVER_'+phase+'_'+(e?.name==='AbortError'?'TIMEOUT':e?.name==='TypeError'?'TYPE_ERROR':'FAILED'),502)}finally{clearTimeout(timer)}
}
