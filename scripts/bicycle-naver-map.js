const gilActiveMaps=new Map();
const GIL_NAVER_API='https://oilpick-api.kenter6746060.workers.dev/api/gilmaru/naver/';
let gilSdkPromise=null,gilMaskPromise=null;
function gilNaverSdk(){
 if(window.naver?.maps?.Map)return Promise.resolve(window.naver.maps);
 if(!gilSdkPromise)gilSdkPromise=(async()=>{
  const r=await fetch(GIL_NAVER_API+'config',{cache:'no-store',signal:AbortSignal.timeout(8000)}),cfg=await r.json();
  if(!r.ok||!cfg.ok||!cfg.clientId)throw Error('NAVER_MAP_CONFIG');
  return new Promise((resolve,reject)=>{
   const script=document.createElement('script'),timer=setTimeout(()=>{script.remove();reject(Error('NAVER_MAP_TIMEOUT'))},15000);
   script.src='https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId='+encodeURIComponent(cfg.clientId);
   script.onload=()=>{clearTimeout(timer);window.naver?.maps?.Map?resolve(window.naver.maps):reject(Error('NAVER_MAP_UNAVAILABLE'))};
   script.onerror=()=>{clearTimeout(timer);script.remove();reject(Error('NAVER_MAP_UNAVAILABLE'))};document.head.append(script);
  });
 })().catch(e=>{gilSdkPromise=null;throw e});
 return gilSdkPromise;
}
function gilMask(){
 if(!gilMaskPromise)gilMaskPromise=fetch('./data/bicycle-kr-mask.json?v=20261228-wide',{cache:'force-cache'}).then(r=>{if(!r.ok)throw Error('MASK_UNAVAILABLE');return r.json()}).then(j=>{if(!Array.isArray(j.mask)||!j.mask.length)throw Error('MASK_INVALID');return j.mask}).catch(e=>{gilMaskPromise=null;throw e});
 return gilMaskPromise;
}
function gilDisposeMap(el){
 const state=gilActiveMaps.get(el);if(!state)return;
 gilActiveMaps.delete(el);state.observer?.disconnect();state.overlays?.forEach(o=>o.setMap(null));state.masks?.forEach(o=>o.setMap(null));state.map?.destroy?.();state.node?.remove();
}
function gilDisposeAll(){for(const el of [...gilActiveMaps.keys()])gilDisposeMap(el)}
function gilMap(id,points,parts=[],click=null,national=false){
 const el=document.getElementById(id);if(!el)return;
 const valid=points.map((p,index)=>({p,index})).filter(({p})=>Number.isFinite(+p[0])&&Number.isFinite(+p[1])&&+p[0]>=33&&+p[0]<=38.7&&+p[1]>=124.5&&+p[1]<=132);
 const config={valid,parts,click,national:national||!valid.length};
 const old=gilActiveMaps.get(el);
 if(old){old.config=config;if(old.map)old.render();return}
 gilSchematic(id,points,parts,click,config.national);
 const info=el.querySelector('.g-map-controls small');if(info)info.textContent='대한민국 위치 약도 · 네이버 지도 연결 중';
 const state={config,map:null,node:null,overlays:[],masks:[]};gilActiveMaps.set(el,state);
 Promise.all([gilNaverSdk(),gilMask()]).then(([N,mask])=>{
  if(gilActiveMaps.get(el)!==state||!el.isConnected)return;
  const node=document.createElement('div');node.className='gil-naver-map';node.dataset.provider='naver';el.replaceChildren(node);state.node=node;
  const ll=p=>new N.LatLng(+p[0],+p[1]);
  const domestic=new N.LatLngBounds(ll([33.0,124.5]),ll([38.7,132.0]));
  const map=new N.Map(node,{center:ll([36.1,127.8]),zoom:6,minZoom:5,maxZoom:19,maxBounds:domestic,zoomControl:true,scrollWheel:false,mapTypeControl:false});
  state.map=map;
  // Calculate against actual displayed pixels, rather than SDK fitBounds rounding.
  state.fitNational=()=>{
   const south=32.95,north=38.75,west=124.55,east=132.05,pad=48;
   const merc=lat=>(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2;
   const y0=merc(north),y1=merc(south),xspan=(east-west)/360,yspan=y1-y0;
   const width=Math.max(1,el.clientWidth-pad),height=Math.max(1,el.clientHeight-pad);
   const zoom=Math.max(5,Math.min(8,Math.floor(Math.log2(Math.min(width/(256*xspan),height/(256*yspan))))));
   const centerLat=Math.atan(Math.sinh(Math.PI*(1-y0-y1)))*180/Math.PI;
   map.setCenter(ll([centerLat,(west+east)/2]));map.setZoom(zoom,false);
   node.dataset.nationalZoom=String(zoom);
  };
  // Natural Earth exterior mask, with holes oriented in opposite directions.
  // Do not cover the provider attribution and controls.
  for(const polygon of mask)state.masks.push(new N.Polygon({map,paths:polygon.map(r=>r.map(ll)),strokeWeight:0,strokeOpacity:0,fillColor:'#dbe9eb',fillOpacity:1,clickable:false,zIndex:1}));
  state.render=()=>{
   state.overlays.forEach(o=>o.setMap(null));state.overlays=[];
   const c=state.config,bounds=new N.LatLngBounds(),all=[];
   for(const {p,index} of c.valid){const pos=ll(p);all.push(pos);const marker=new N.Marker({map,position:pos,title:String(p[2]||'등록 위치'),zIndex:20,icon:{content:'<span class="gil-naver-dot"></span>',anchor:new N.Point(7,7)}});state.overlays.push(marker);if(c.click)N.Event.addListener(marker,'click',()=>c.click(index))}
   for(const part of c.parts)if(part.length>1){const path=part.map(ll);all.push(...path);state.overlays.push(new N.Polyline({map,path,strokeColor:'#176f54',strokeWeight:5,strokeOpacity:.9,zIndex:10}))}
   if(c.national){state.fitNational()}
   else if(all.length===1){map.setCenter(all[0]);map.setZoom(13)}
   else{all.forEach(v=>bounds.extend(v));map.fitBounds(bounds,{top:24,right:24,bottom:24,left:24})}
  };state.render();
  if(window.ResizeObserver){state.observer=new ResizeObserver(()=>{if(gilActiveMaps.get(el)===state&&el.isConnected){map.setSize?.(new N.Size(el.clientWidth,el.clientHeight));state.render()}});state.observer.observe(el)}
 }).catch(()=>{
  if(gilActiveMaps.get(el)!==state||!el.isConnected)return;
  gilDisposeMap(el);gilSchematic(id,points,parts,click,config.national);
  const t=el.querySelector('.g-map-controls small');if(t)t.textContent='네이버 지도 연결 실패 · 대한민국 원본 좌표 약도';
 });
}
const gilMapCleanupObserver=new MutationObserver(()=>{for(const el of gilActiveMaps.keys())if(!el.isConnected)gilDisposeMap(el)});
gilMapCleanupObserver.observe(document.documentElement,{childList:true,subtree:true});
