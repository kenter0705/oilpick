// Integrate into the EXISTING Oilpick Cloudflare Worker router, not as a replacement.
// Deployment configuration: KAKAO_REST_API_KEY is an existing secret; ALLOWED_ORIGIN is the approved Pages origin.
// Call handleGilmaruKakao(request, env) before the existing route dispatcher; null means unrelated request.
export async function handleGilmaruKakao(request, env) {
  const url = new URL(request.url);
  const isRoute=url.pathname==='/api/gilmaru/kakao/directions';
  const localKey=env.KAKAO_LOCAL_REST_API_KEY||env.KAKAO_REST_API_KEY;
  if (!isRoute && url.pathname !== '/api/gilmaru/kakao/keyword') return null;
  const allowed = env.GILMARU_ALLOWED_ORIGIN || 'https://kenter0705.github.io';
  const origin = request.headers.get('Origin');
  const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Vary':'Origin'};
  if (origin === allowed) headers['Access-Control-Allow-Origin']=allowed;
  const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if (origin !== allowed) return json({ok:false,error:'ORIGIN_NOT_ALLOWED'},403);
  if (request.method !== 'GET') return json({ok:false,error:'METHOD_NOT_ALLOWED'},405);
  if (!(isRoute ? (env.KAKAO_MOBILITY_REST_API_KEY || env.KAKAO_REST_API_KEY) : localKey)) return json({ok:false,error:'KAKAO_SECRET_MISSING'},503);
  if (!env.GILMARU_KAKAO_RATE_LIMITER || typeof env.GILMARU_KAKAO_RATE_LIMITER.limit!=='function') return json({ok:false,error:'RATE_LIMITER_NOT_CONFIGURED'},503);
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  const limit=await env.GILMARU_KAKAO_RATE_LIMITER.limit({key:'gilmaru-kakao:'+ip});
  if(!limit.success)return json({ok:false,error:'RATE_LIMIT'},429);
  if(isRoute){
    const point=value=>{const pair=String(value||'').split(',');if(pair.length!==2||pair.some(v=>!v.trim()))return null;const [x,y]=pair.map(Number);return Number.isFinite(x)&&Number.isFinite(y)&&x>=124&&x<=132&&y>=32&&y<=39?[x,y]:null};
    const origin=point(url.searchParams.get('origin')),destination=point(url.searchParams.get('destination'));
    if(!origin||!destination)return json({ok:false,error:'INVALID_COORDINATES'},400);
    const params=new URLSearchParams({origin:origin.join(','),destination:destination.join(','),priority:'RECOMMEND',summary:'false'});
    const waypoint=url.searchParams.get('waypoint');if(waypoint!==null){const via=point(waypoint);if(!via)return json({ok:false,error:'INVALID_WAYPOINT'},400);params.set('waypoints',via.join(','));}
    try{
      const r=await fetch('https://apis-navi.kakaomobility.com/v1/directions?'+params,{headers:{Authorization:'KakaoAK '+(env.KAKAO_MOBILITY_REST_API_KEY||env.KAKAO_REST_API_KEY)},signal:AbortSignal.timeout(12000)});
      if(!r.ok)return json({ok:false,error:'KAKAO_ROUTE_UPSTREAM_'+r.status},502);
      const data=await r.json(),route=data.routes?.[0];
      if(!route||route.result_code!==0||!route.summary)return json({ok:false,error:'NO_ROUTE'},422);
      const paths=[];
      for(const section of route.sections||[])for(const road of section.roads||[]){
        const v=road.vertexes||[],points=[];
        for(let i=0;i+1<v.length;i+=2){const x=Number(v[i]),y=Number(v[i+1]);if(Number.isFinite(x)&&Number.isFinite(y)&&x>=124&&x<=132&&y>=32&&y<=39)points.push([y,x])}
        if(points.length>1)paths.push(points);
      }
      if(!paths.length)return json({ok:false,error:'NO_ROUTE_GEOMETRY'},422);
      const first=route.sections?.[0];
      const waypointDistance=waypoint!==null&&route.sections?.length>=2&&typeof first?.distance==='number'&&Number.isFinite(first.distance)&&first.distance>=0?first.distance:null;
      return json({ok:true,paths,distance:route.summary.distance,duration:route.summary.duration,waypointDistance,source:'Kakao Mobility'});
    }catch{return json({ok:false,error:'KAKAO_ROUTE_UNAVAILABLE'},502)}
  }
  const q=(url.searchParams.get('query')||'').trim(); if(q.length<2||q.length>100)return json({ok:false,error:'INVALID_QUERY'},400);
  const page=Number(url.searchParams.get('page')||1);if(!Number.isInteger(page)||page<1||page>45)return json({ok:false,error:'INVALID_PAGE'},400);
  const params=new URLSearchParams({query:q,page:String(page),size:'15'});
  try {
    const r=await fetch('https://dapi.kakao.com/v2/local/search/keyword.json?'+params,{headers:{Authorization:'KakaoAK '+localKey},signal:AbortSignal.timeout(9000)});
    if(!r.ok){
      let error='KAKAO_UPSTREAM_'+r.status;
      if(r.status===403){try{const body=await r.json(),msg=String(body.message||body.msg||'');if(/(?:OPEN_MAP_AND_LOCAL|카카오맵|local|map).{0,60}(?:disabled|not enabled|비활성)|(?:disabled|not enabled).{0,60}(?:OPEN_MAP_AND_LOCAL|카카오맵|local|map)/i.test(msg))error='KAKAO_LOCAL_DISABLED';else if(/(?:IP address|허용 IP|allowed ip|ip mismatch)/i.test(msg))error='KAKAO_LOCAL_IP_RESTRICTED'}catch{}}
      return json({ok:false,error},502);
    }
    const data=await r.json();return json({ok:true,meta:{is_end:!!data.meta?.is_end,total_count:data.meta?.total_count},documents:(data.documents||[]).map(x=>({id:x.id,name:x.place_name,address:x.road_address_name||x.address_name,lat:Number(x.y),lon:Number(x.x),category:x.category_name,url:x.place_url}))});
  } catch{return json({ok:false,error:'KAKAO_UNAVAILABLE'},502)}
}