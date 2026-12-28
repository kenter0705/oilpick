/* Gilmaru route: Kakao place search and driving directions; internal Leaflet map. */
(()=>{
'use strict';
const API='https://oilpick-api.kenter6746060.workers.dev/api/gilmaru/kakao/';
const KATEC='+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs';
const id=x=>document.getElementById(x);
let cleanup=()=>{},archivePromise;
async function request(path,params){
 const response=await fetch(API+path+'?'+new URLSearchParams(params),{cache:'no-store',signal:AbortSignal.timeout(15000)});
 const body=await response.json();if(!response.ok||!body.ok)throw Error(body.error||'API_'+response.status);return body;
}
const valid=(lat,lon)=>Number.isFinite(lat)&&Number.isFinite(lon)&&lat>=32&&lat<=39&&lon>=124&&lon<=132;
function stationPoint(x){
 if(x.coordinateSystem!=='KATEC'||!window.proj4||!(Number(x.x)>10000&&Number(x.y)>10000))return null;
 try{const [lon,lat]=window.proj4(KATEC,'EPSG:4326',[Number(x.x),Number(x.y)]);return valid(lat,lon)?{...x,lat,lon,source:'오피넷 저장 위치'}:null}catch{return null}
}
async function archive(){
 if(!archivePromise)archivePromise=fetch('./data/daily-prices.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('archive');return r.json()}).catch(e=>{archivePromise=null;throw e});
 return archivePromise;
}
function groups(j){return [...Object.values(j.lowest||{}),...Object.values(j.regions||{}).flatMap(Object.values)]}
const norm=v=>String(v||'').toLowerCase().replace(/\s+/g,'');
async function savedSearch(query){
 const j=await archive(),n=norm(query),seen=new Set(),results=[];
 for(const group of groups(j))for(const x of group?.items||[]){
  if(seen.has(x.id)||!norm(x.name+' '+x.address).includes(n))continue;const p=stationPoint(x);if(!p)continue;seen.add(x.id);results.push(p);
 }
 return results.sort((a,b)=>Number(!norm(a.name).startsWith(n))-Number(!norm(b.name).startsWith(n))||a.name.localeCompare(b.name,'ko')).slice(0,15);
}
const errText=e=>({NOT_FOUND:'카카오 서버 기능이 아직 배포되지 않았습니다.',KAKAO_SECRET_MISSING:'서버 카카오 REST 키 연결이 필요합니다.',RATE_LIMITER_NOT_CONFIGURED:'카카오 서버 호출 제한 설정이 필요합니다.',RATE_LIMIT:'잠시 후 다시 검색하세요.',KAKAO_UPSTREAM_401:'카카오 REST 인증을 확인해 주세요.',KAKAO_UPSTREAM_403:'카카오 장소 검색 권한을 확인해 주세요.',KAKAO_ROUTE_UPSTREAM_403:'카카오모빌리티 자동차 길찾기 권한을 확인해 주세요.',KAKAO_ROUTE_UPSTREAM_401:'카카오모빌리티 REST 인증을 확인해 주세요.',NO_ROUTE:'자동차 이동 경로를 찾지 못했습니다.'}[e.message]||'카카오 서버에 연결하지 못했습니다.');
function mount(){
 cleanup();const root=id('oilRouteRoot');if(!root)return;
 let disposed=false,map=null,layer=null,routeToken=0,pick=null;
 const forms=['From','To'].map((key,i)=>({key,i,input:id('route'+key),list:id('route'+key+'List'),status:id('route'+key+'Status'),find:id('routeFind'+key),pick:id('routePick'+key),items:[],chosen:null,token:0}));
 const status=t=>{if(!disposed)id('oilRouteStatus').textContent=t};
 const summary=id('oilRouteSummary'),plan=id('oilRoutePlan'),host=id('oilRouteMap');
 cleanup=()=>{disposed=true;observer.disconnect();if(map)map.remove()};
 const observer=new MutationObserver(()=>{if(!root.isConnected)cleanup()});observer.observe(root.parentElement,{childList:true});
 function marker(p,i){const node=document.createElement('div');node.textContent=(i===0?'출발 · ':'도착 · ')+p.name;const m=L.circleMarker([p.lat,p.lon],{radius:9,color:'#fff',weight:3,fillColor:i===0?'#476b35':'#bc5636',fillOpacity:1}).addTo(layer);m.bindTooltip(node,{permanent:true,direction:'top',offset:[0,-6]});return m}
 function renderPoints(paths=[]){
  if(!map)return;layer.clearLayers();const points=[];forms.forEach(f=>{if(f.chosen){marker(f.chosen,f.i);points.push([f.chosen.lat,f.chosen.lon])}});
  for(const path of paths){L.polyline(path,{color:'#456e37',weight:5,opacity:.9}).addTo(layer);points.push(...path)}
  if(points.length===1)map.setView(points[0],15);else if(points.length>1)map.fitBounds(L.latLngBounds(points),{padding:[35,35],maxZoom:16});
 }
 if(window.L){
  map=L.map(host,{scrollWheelZoom:false}).setView([36.35,127.8],7);
  const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  let loaded=false;tiles.on('tileload',()=>{loaded=true;id('oilRouteMapNotice')&&(id('oilRouteMapNotice').textContent='배경 지도: OpenStreetMap · 카카오 검색 좌표 및 자동차 경로 표시')});
  tiles.on('tileerror',()=>{if(!loaded&&id('oilRouteMapNotice'))id('oilRouteMapNotice').textContent='지도 타일을 불러오지 못했습니다. 인터넷 연결을 확인하세요.'});
  layer=L.layerGroup().addTo(map);
  map.on('click',e=>{if(!pick)return;const f=pick;pick=null;const {lat,lng:lon}=e.latlng;if(!valid(lat,lon)){f.status.textContent='국내 위치를 선택하세요.';return}f.token++;f.find.disabled=false;const p={name:'지도에서 선택한 위치',address:lat.toFixed(5)+', '+lon.toFixed(5),lat,lon,source:'지도 직접 선택'};f.items=[p];f.list.replaceChildren(new Option(p.name+' · '+p.address,'0'));f.list.disabled=false;f.list.value='0';f.input.value=p.name;choose(f);});
  requestAnimationFrame(()=>{if(!disposed)map.invalidateSize()});
 }else{host.textContent='지도 프로그램을 불러오지 못했습니다. 인터넷 연결 후 다시 열어 주세요.';forms.forEach(f=>f.pick.disabled=true)}
 function invalidate(){routeToken++;plan.disabled=!forms.every(f=>f.chosen);plan.textContent='경로 검색';summary.textContent='';renderPoints();}
 function choose(f){const p=f.items[Number(f.list.value)];f.chosen=f.list.value!==''&&p?p:null;f.status.textContent=f.chosen?f.chosen.name+' · '+(f.chosen.address||'주소 없음')+' ('+f.chosen.source+')':'검색 결과를 선택하세요.';pick=null;invalidate();status(forms.every(f=>f.chosen)?'출발지와 도착지를 선택했습니다. 경로 검색을 누르세요.':'다른 위치를 검색하고 선택하세요.')}
 async function find(f){
  const q=f.input.value.trim();if(q.length<2){f.status.textContent='두 글자 이상 입력하세요.';f.input.focus();return}
  const token=++f.token;f.chosen=null;f.items=[];f.list.replaceChildren(new Option('검색 중…',''));f.list.disabled=true;f.find.disabled=true;invalidate();f.status.textContent='카카오 장소 검색 중…';
  let rows=[],note='';
  try{const result=await request('keyword',{query:q});rows=(result.documents||[]).filter(p=>valid(p.lat,p.lon)).map(p=>({...p,source:'카카오 장소 검색'}));note=rows.length?rows.length+'곳 · 원하는 장소를 선택하세요.':'검색 결과가 없습니다. 상세 주소나 다른 검색어를 입력하세요.'}
  catch(e){note=errText(e);try{rows=await savedSearch(q)}catch{}note+=rows.length?' 오피넷에 저장된 주유소 위치 '+rows.length+'곳을 대신 표시합니다.':' 지도에서 위치를 직접 선택할 수 있습니다.'}
  if(disposed||token!==f.token)return;f.items=rows;f.list.replaceChildren(new Option(rows.length?'검색 결과 선택':'검색 결과 없음',''),...rows.map((p,i)=>new Option(p.name+' · '+(p.address||'주소 없음'),String(i))));f.list.disabled=!rows.length;f.find.disabled=false;f.status.textContent=note;
 }
 forms.forEach(f=>{
  f.find.addEventListener('click',()=>find(f));f.input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();find(f)}});
  f.input.addEventListener('input',()=>{f.token++;f.find.disabled=false;f.chosen=null;f.items=[];f.list.replaceChildren(new Option('검색 결과 선택',''));f.list.disabled=true;f.status.textContent='검색 버튼을 누르세요.';invalidate()});
  f.list.addEventListener('change',()=>choose(f));
  f.pick.addEventListener('click',()=>{pick=f;status((f.i===0?'출발지':'도착지')+'를 지도에서 클릭하세요. 확대하여 정확한 지점을 선택할 수 있습니다.');host.scrollIntoView({block:'nearest',behavior:'smooth'})});
 });
 plan.addEventListener('click',async()=>{
  if(!forms.every(f=>f.chosen))return;
  const token=++routeToken,[a,b]=forms.map(f=>f.chosen);plan.disabled=true;plan.textContent='검색 중…';summary.textContent='';renderPoints();status('카카오모빌리티 자동차 경로 검색 중…');
  try{const result=await request('directions',{origin:a.lon+','+a.lat,destination:b.lon+','+b.lat});if(disposed||token!==routeToken)return;const paths=(result.paths||[]).filter(p=>Array.isArray(p)&&p.length>1);
   if(!paths.length)throw Error('NO_ROUTE');renderPoints(paths);const distance=Number(result.distance),duration=Number(result.duration);summary.textContent=(Number.isFinite(distance)?'전체 '+(distance/1000).toFixed(1)+' km':'')+(Number.isFinite(duration)?' · 예상 '+Math.round(duration/60)+'분':'');status('카카오모빌리티 자동차 추천 경로입니다. 예상 시간은 교통 상황에 따라 달라집니다.');
  }catch(e){if(!disposed&&token===routeToken){status(errText(e)+' 출발·도착 위치는 지도에 유지됩니다. 실제 경로가 아닌 직선은 표시하지 않습니다.');renderPoints()}}
  finally{if(!disposed&&token===routeToken){plan.disabled=false;plan.textContent='경로 검색'}}
 });
}
window.oilRouteMount=mount;if(id('oilRouteRoot'))mount();
})();