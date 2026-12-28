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
 let disposed=false,map=null,layer=null,previewLayer=null,routeToken=0,pick=null,baseline=null,viaResult=null,station=null,candidates=[],manual=[],stationToken=0;
 const forms=['From','To'].map((key,i)=>({key,i,input:id('route'+key),list:id('route'+key+'List'),status:id('route'+key+'Status'),find:id('routeFind'+key),pick:id('routePick'+key),items:[],chosen:null,token:0}));
 const status=t=>{if(!disposed)id('oilRouteStatus').textContent=t};
 const summary=id('oilRouteSummary'),plan=id('oilRoutePlan'),host=id('oilRouteMap');
 const trip=id('oilRouteTrip'),stationList=id('oilRouteStation'),manualList=id('oilRouteManualList'),price=id('oilRouteStationPrice'),compare=id('oilRouteCompare'),findStation=id('oilRouteStationFind'),leg=id('oilRouteLeg'),detail=id('oilRouteStationDetail'),metrics=id('oilRouteMetrics'),savings=id('oilRouteSavings'),note=id('oilRouteStationsNote');
 cleanup=()=>{disposed=true;observer.disconnect();for(const f of ['fuel','eff','lit','base'])id(f)?.removeEventListener('input',vehicleChanged);if(map)map.remove()};
 const observer=new MutationObserver(()=>{if(!root.isConnected)cleanup()});observer.observe(root.parentElement,{childList:true});
 function marker(p,i){const node=document.createElement('div');node.textContent=(i===0?'출발 · ':'도착 · ')+p.name;const m=L.circleMarker([p.lat,p.lon],{radius:9,color:'#fff',weight:3,fillColor:i===0?'#476b35':'#bc5636',fillOpacity:1}).addTo(layer);m.bindTooltip(node,{permanent:true,direction:'top',offset:[0,-6]});return m}
 function renderPoints(paths=[],alternate=[]){
  if(!map)return;layer.clearLayers();previewLayer?.clearLayers();const points=[];forms.forEach(f=>{if(f.chosen){marker(f.chosen,f.i);points.push([f.chosen.lat,f.chosen.lon])}});
  for(const path of paths){L.polyline(path,{color:'#456e37',weight:5,opacity:.9}).addTo(layer);points.push(...path)}
  for(const path of alternate){L.polyline(path,{color:'#b66a28',weight:5,dashArray:'8 5',opacity:.9}).addTo(layer);points.push(...path)}
  if(station){const node=document.createElement('div');node.textContent='주유소 · '+station.name;L.circleMarker([station.lat,station.lon],{radius:8,color:'#fff',weight:2,fillColor:'#b66a28',fillOpacity:1}).addTo(layer).bindTooltip(node);points.push([station.lat,station.lon])}
  if(points.length===1)map.setView(points[0],15);else if(points.length>1)map.fitBounds(L.latLngBounds(points),{padding:[35,35],maxZoom:16});
 }
 if(window.L){
  const korea=L.latLngBounds([33.0,124.6],[38.8,131.9]);
  map=L.map(host,{scrollWheelZoom:false,maxBounds:korea,maxBoundsViscosity:1,minZoom:6}).fitBounds(korea,{padding:[6,6]});
  id('oilRouteKorea').addEventListener('click',()=>{previewLayer?.clearLayers();map.fitBounds(korea,{padding:[6,6]})});
  const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,noWrap:true,bounds:korea,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  let loaded=false;tiles.on('tileload',()=>{loaded=true;id('oilRouteMapNotice')&&(id('oilRouteMapNotice').textContent='배경 지도: OpenStreetMap · 카카오 검색 좌표 및 자동차 경로 표시')});
  tiles.on('tileerror',()=>{if(!loaded&&id('oilRouteMapNotice'))id('oilRouteMapNotice').textContent='지도 타일을 불러오지 못했습니다. 인터넷 연결을 확인하세요.'});
  layer=L.layerGroup().addTo(map);previewLayer=L.layerGroup().addTo(map);
  map.on('click',e=>{if(!pick)return;const f=pick;pick=null;const {lat,lng:lon}=e.latlng;if(!valid(lat,lon)){f.status.textContent='국내 위치를 선택하세요.';return}f.token++;f.find.disabled=false;const p={name:'지도에서 선택한 위치',address:lat.toFixed(5)+', '+lon.toFixed(5),lat,lon,source:'지도 직접 선택'};f.items=[p];f.list.replaceChildren(new Option(p.name+' · '+p.address,'0'));f.list.disabled=false;f.list.value='0';f.input.value=p.name;choose(f);});
  requestAnimationFrame(()=>{if(!disposed){map.invalidateSize();map.fitBounds(korea,{padding:[6,6]})}});
 }else{host.textContent='지도 프로그램을 불러오지 못했습니다. 인터넷 연결 후 다시 열어 주세요.';forms.forEach(f=>f.pick.disabled=true);id('oilRouteKorea').disabled=true}
 function invalidate(){routeToken++;baseline=null;resetStation();plan.disabled=!forms.every(f=>f.chosen);plan.textContent='경로 검색';summary.textContent='';updateMetrics();renderPoints();}
 function choose(f){const p=f.items[Number(f.list.value)];f.chosen=f.list.value!==''&&p?p:null;f.status.textContent=f.chosen?f.chosen.name+' · '+(f.chosen.address||'주소 없음')+' ('+f.chosen.source+')':'검색 결과를 선택하세요.';pick=null;invalidate();status(forms.every(f=>f.chosen)?'출발지와 도착지를 선택했습니다. 경로 검색을 누르세요.':'다른 위치를 검색하고 선택하세요.')}
 function preview(f){
  if(!map||!previewLayer||!f.items.length)return;previewLayer.clearLayers();const points=[];
  f.items.forEach((p,i)=>{const node=document.createElement('div');node.textContent=p.name+' · '+(p.address||'');const marker=L.circleMarker([p.lat,p.lon],{radius:7,color:'#fff',weight:2,fillColor:'#306caa',fillOpacity:.95}).addTo(previewLayer);marker.bindTooltip(node);marker.on('click',()=>{f.list.value=String(i);choose(f)});points.push([p.lat,p.lon])});
  if(points.length===1)map.setView(points[0],15);else map.fitBounds(L.latLngBounds(points),{padding:[30,30],maxZoom:15});
 }
 async function find(f){
  const q=f.input.value.trim();if(q.length<2){f.status.textContent='두 글자 이상 입력하세요.';f.input.focus();return}
  const token=++f.token;f.chosen=null;f.items=[];f.list.replaceChildren(new Option('검색 중…',''));f.list.disabled=true;f.find.disabled=true;invalidate();f.status.textContent='카카오 장소 검색 중…';
  let rows=[],note='';
  try{const result=await request('keyword',{query:q});rows=(result.documents||[]).filter(p=>valid(p.lat,p.lon)).map(p=>({...p,source:'카카오 장소 검색'}));note=rows.length?rows.length+'곳 · 원하는 장소를 선택하세요.':'검색 결과가 없습니다. 상세 주소나 다른 검색어를 입력하세요.'}
  catch(e){note=errText(e);try{rows=await savedSearch(q)}catch{}note+=rows.length?' 오피넷에 저장된 주유소 위치 '+rows.length+'곳을 대신 표시합니다.':' 지도에서 위치를 직접 선택할 수 있습니다.'}
  if(disposed||token!==f.token)return;f.items=rows;f.list.replaceChildren(new Option(rows.length?'검색 결과 선택':'검색 결과 없음',''),...rows.map((p,i)=>new Option(p.name+' · '+(p.address||'주소 없음'),String(i))));f.list.disabled=!rows.length;f.find.disabled=false;f.status.textContent=note;if(rows.length)preview(f);
 }
 forms.forEach(f=>{
  f.find.addEventListener('click',()=>find(f));f.input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();find(f)}});
  f.input.addEventListener('input',()=>{f.token++;f.find.disabled=false;f.chosen=null;f.items=[];f.list.replaceChildren(new Option('검색 결과 선택',''));f.list.disabled=true;f.status.textContent='검색 버튼을 누르세요.';invalidate()});
  f.list.addEventListener('change',()=>choose(f));
  f.pick.addEventListener('click',()=>{pick=f;status((f.i===0?'출발지':'도착지')+'를 지도에서 클릭하세요. 확대하여 정확한 지점을 선택할 수 있습니다.');host.scrollIntoView({block:'nearest',behavior:'smooth'})});
 });

 const num=idValue=>{const v=id(idValue)?.value;return v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v))?Number(v):null};
 const fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('ko-KR',{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
 const fuelCode=()=>({'휘발유':'gasoline','경유':'diesel','고급휘발유':'premium','실내등유':'kerosene','자동차LPG':'lpg'}[id('fuel')?.value]||'gasoline');
 function cards(host,rows){host.replaceChildren(...rows.map(([name,value])=>{const box=document.createElement('div');box.className='oil-route-metric';const label=document.createElement('span'),strong=document.createElement('strong');label.textContent=name;strong.textContent=value;box.append(label,strong);return box}))}
 function pathsOf(result){return (result?.paths||[]).filter(p=>Array.isArray(p)&&p.length>1)}
 function allPaths(b){return [...pathsOf(b?.out),...pathsOf(b?.back)]}
 function total(b,key){const a=Number(b?.out?.[key]);if(!b||!Number.isFinite(a)||a<0)return null;if(b.back){const c=Number(b.back[key]);return Number.isFinite(c)&&c>=0?a+c:null}return a}
 function updateMetrics(){
  const eff=num('eff'),lit=num('lit'),base=num('base'),validEff=eff>0,validLit=lit>=0&&lit!==null,km=total(baseline,'distance'),duration=total(baseline,'duration'),needed=validEff&&km!==null?km/1000/eff:null;
  cards(metrics,[['주유 후 예상 주행 가능 거리',validEff&&validLit?fmt(eff*lit,1)+' km':'—'],['실제 '+(trip.value==='round'?'왕복':'편도')+' 주행거리',km!==null?fmt(km/1000,1)+' km':'—'],['예상 주행 시간',duration!==null?fmt(duration/60)+'분':'—'],['예상 소요 연료',needed!==null?fmt(needed,1)+' L':'—'],['기준가 예상 주행 연료비',needed!==null&&base>0?fmt(needed*base)+'원':'—'],['주유량 대비 필요 연료',needed!==null&&validLit?(lit>=needed?fmt(lit-needed,1)+' L 여유':fmt(needed-lit,1)+' L 부족'):'—']]);
  if(!station){savings.replaceChildren();return}
  const p=Number(price.value),ok=price.value.trim()!==''&&Number.isFinite(p)&&p>0,delta=viaResult&&km!==null?total(viaResult,'distance')-km:null,extra=delta!==null?Math.max(0,delta)/1000:null;
  const gross=ok&&validLit&&base>0?(base-p)*lit:null,cost=extra!==null&&ok&&validEff?extra/eff*p:null;
  const net=gross!==null&&cost!==null?gross-cost:null,actual=viaResult?total(viaResult,'distance'):null;
  cards(savings,[['주유소 예상 결제액',ok&&validLit?fmt(p*lit)+'원':'—'],['주유 가격 차이 절약액',gross!==null?fmt(gross)+'원':'—'],['주유소 경유 실제 총 거리',actual!==null?fmt(actual/1000,1)+' km':'—'],['추가 주행거리',extra!==null?fmt(extra,2)+' km':'경유 계산 필요'],['추가 연료비',cost!==null?fmt(cost)+'원':'—'],['순절약액',net!==null?(net<0?fmt(Math.abs(net))+'원 추가 지출':fmt(net)+'원 절약'):'경유 계산 필요'],['경유 포함 실제 주행 예상 연료',actual!==null&&validEff?fmt(actual/1000/eff,1)+' L':'—']]);
  compare.disabled=!baseline||!station||!ok||!(eff>0)||!(lit>0)||!(base>0);
 }
 function resetStation(){stationToken++;viaResult=null;station=null;candidates=[];manual=[];stationList.replaceChildren(new Option('경로 검색 후 선택',''));manualList.replaceChildren(new Option('검색 결과 선택',''));stationList.disabled=true;manualList.disabled=true;findStation.disabled=!baseline;price.value='';compare.disabled=true;detail.textContent='주유소를 선택하고 판매가격을 확인하세요.';note.textContent='실제 경로 검색 후 저장된 주유소 후보를 표시합니다.';savings.replaceChildren()}
 function vehicleChanged(e){if(disposed)return;if(e?.target?.id==='fuel'&&baseline){resetStation();loadCandidates()}updateMetrics()}
 for(const f of ['fuel','eff','lit','base'])id(f)?.addEventListener('input',vehicleChanged);
 trip.addEventListener('change',()=>{id('oilRouteLegWrap').hidden=trip.value!=='round';leg.value='out';invalidate();if(forms.every(f=>f.chosen))status('주행 방식을 변경했습니다. 다시 경로 검색을 누르세요.')});
 function distToPaths(station,paths){
  const cx=Math.cos(station.lat*Math.PI/180)*111.32,cy=110.57;let min=Infinity;
  for(const path of paths){for(let i=1;i<path.length;i++){
   const a=path[i-1],b=path[i],ax=(a[1]-station.lon)*cx,ay=(a[0]-station.lat)*cy,bx=(b[1]-station.lon)*cx,by=(b[0]-station.lat)*cy;
   const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));min=Math.min(min,Math.hypot(ax+t*dx,ay+t*dy));if(min<.01)return min;
  }}return min;
 }
 async function loadCandidates(){
  const token=++stationToken,baseRoute=baseline;if(!baseRoute)return;findStation.disabled=false;note.textContent='저장 주유소 위치와 실제 경로를 비교하는 중…';
  try{const j=await archive(),fuel=fuelCode(),sources=[j.lowest?.[fuel],...Object.values(j.regions||{}).map(group=>group?.[fuel])],all=new Map();
   for(const source of sources)for(const x of source?.items||[]){if(!x.id||!Number.isFinite(Number(x.price))||Number(x.price)<=0)continue;const point=stationPoint(x);if(!point)continue;const before=all.get(x.id),when=source.collectedAt;if(!before||Date.parse(when)>Date.parse(before.when))all.set(x.id,{...point,when})}
   if(disposed||baseRoute!==baseline||token!==stationToken)return;
   const paths=pathsOf(leg.value==='back'?baseline.back:baseline.out);
   candidates=[...all.values()].map(x=>({...x,near:distToPaths(x,paths)})).filter(x=>x.near<=5).sort((a,b)=>a.price-b.price||a.near-b.near).slice(0,30);
   stationList.replaceChildren(new Option('주유소 선택',''),...candidates.map((p,i)=>new Option(p.name+' · '+fmt(Number(p.price))+'원/L · 경로 근처 '+fmt(p.near,1)+'km',String(i))));stationList.disabled=!candidates.length;
   note.textContent=candidates.length+'곳 · 오피넷 저장 자료에서 경로 5km 이내 후보(직선거리, 최대 30곳) · 경유 계산은 실제 자동차 경로를 이용합니다. 저장가격은 현재 판매가격과 다를 수 있습니다.';
  }catch{if(!disposed&&baseline===baseRoute)note.textContent='저장 가격 자료를 불러오지 못했습니다. 주유소를 직접 검색하고 가격을 입력하세요.'}
 }
 id('oilRouteGps').addEventListener('click',()=>{
  if(!navigator.geolocation){status('이 브라우저에서 GPS를 지원하지 않습니다.');return}
  const btn=id('oilRouteGps'),f=forms[0],token=++f.token;btn.disabled=true;f.find.disabled=true;f.status.textContent='GPS 현재 위치 확인 중…';status('위치 권한을 허용해 주세요.');
  navigator.geolocation.getCurrentPosition(pos=>{
   if(disposed||f.token!==token){if(!disposed){btn.disabled=false;f.find.disabled=false}return}
   btn.disabled=false;f.find.disabled=false;const {latitude:lat,longitude:lon,accuracy}=pos.coords;
   if(!valid(lat,lon)){f.status.textContent='국내 GPS 위치가 아닙니다. 다른 출발지를 검색하세요.';return}
   const p={name:'내 현재 위치 (GPS)',address:lat.toFixed(5)+', '+lon.toFixed(5)+' · 정확도 약 '+Math.round(accuracy)+'m',lat,lon,source:'기기 GPS'};
   f.items=[p];f.list.replaceChildren(new Option(p.name+' · '+p.address,'0'));f.list.disabled=false;f.list.value='0';f.input.value=p.name;choose(f);
  },err=>{if(disposed)return;btn.disabled=false;f.find.disabled=false;if(f.token!==token)return;f.status.textContent=err.code===1?'위치 권한이 거부되었습니다. 브라우저 설정에서 위치 접근을 허용하세요.':err.code===3?'GPS 위치 확인 시간이 초과되었습니다. 다시 시도하세요.':'현재 위치를 확인하지 못했습니다.';status('GPS 확인 실패 · 검색이나 지도 직접 선택을 이용하세요.')},{enableHighAccuracy:true,timeout:12000,maximumAge:30000});
 });
 function pickStation(p){stationToken++;viaResult=null;station=p||null;price.value=p&&Number(p.price)>0?String(p.price):'';detail.textContent=p?p.name+' · '+(p.address||'주소 없음')+(p.when?' · 저장 가격 '+new Date(p.when).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):' · 현재 판매가격을 입력하세요.'):'주유소를 선택하세요.';renderPoints(allPaths(baseline));updateMetrics();compare.disabled=!p||!baseline||!price.value}
 stationList.addEventListener('change',()=>{manualList.value='';pickStation(stationList.value===''?null:candidates[Number(stationList.value)])});
 manualList.addEventListener('change',()=>{stationList.value='';pickStation(manualList.value===''?null:manual[Number(manualList.value)])});
 price.addEventListener('input',updateMetrics);
 leg.addEventListener('change',()=>{resetStation();renderPoints(allPaths(baseline));loadCandidates();updateMetrics()});
 findStation.addEventListener('click',async()=>{const q=id('oilRouteStationQuery').value.trim();if(q.length<2){detail.textContent='주유소 이름 또는 주소를 두 글자 이상 입력하세요.';return}const token=++stationToken;detail.textContent='카카오 주유소 검색 중…';manualList.disabled=true;
  try{const result=await request('keyword',{query:q.includes('주유소')||q.includes('충전소')?q:q+' 주유소'});if(disposed||token!==stationToken)return;
   manual=(result.documents||[]).filter(p=>valid(p.lat,p.lon)&&(/주유소|충전소/.test(p.category||'')||/주유소|충전소/.test(p.name||''))).map(p=>({...p,source:'카카오 장소 검색'}));manualList.replaceChildren(new Option('주유소 선택',''),...manual.map((p,i)=>new Option(p.name+' · '+(p.address||''),String(i))));manualList.disabled=!manual.length;detail.textContent=manual.length?'검색 결과에서 주유소를 선택하세요.':'주유소 검색 결과가 없습니다.';
  }catch(e){if(!disposed&&token===stationToken)detail.textContent=errText(e)}
 });
 compare.addEventListener('click',async()=>{if(!station||!baseline)return;const token=++stationToken,original=baseline,selected=station,back=leg.value==='back'&&!!baseline.back,[a,b]=forms.map(f=>f.chosen),start=back?b:a,end=back?a:b;compare.disabled=true;viaResult=null;updateMetrics();compare.disabled=true;detail.textContent='카카오 실제 주유소 경유 경로 계산 중…';
  try{const via=await request('directions',{origin:start.lon+','+start.lat,destination:end.lon+','+end.lat,waypoint:selected.lon+','+selected.lat});if(disposed||token!==stationToken||original!==baseline)return;
    viaResult=back?{out:original.out,back:via}:{out:via,back:original.back};const actual=total(viaResult,'distance'),direct=total(original,'distance');if(actual===null||direct===null)throw Error('NO_ROUTE');renderPoints(allPaths(original),pathsOf(via));detail.textContent=selected.name+' · '+(selected.address||'')+' · 녹색 기본 경로 / 주황색 주유소 실제 경유 경로'+(actual<direct?' · 경유 추천 경로가 기본보다 짧아 추가 비용은 0원으로 계산합니다.':'')+' · 주유가격 '+(price.value||'미입력')+'원/L';updateMetrics();
  }catch(e){if(!disposed&&token===stationToken){viaResult=null;detail.textContent=errText(e)+' 순절약액은 실제 경유 거리가 확인될 때만 표시합니다.';updateMetrics()}}finally{if(!disposed&&token===stationToken)updateMetrics()}
 });
 updateMetrics();

 plan.addEventListener('click',async()=>{
  if(!forms.every(f=>f.chosen))return;
  const token=++routeToken,[a,b]=forms.map(f=>f.chosen),round=trip.value==='round';baseline=null;resetStation();updateMetrics();plan.disabled=true;plan.textContent='검색 중…';summary.textContent='';renderPoints();status('카카오모빌리티 자동차 경로 검색 중…');
  try{const out=await request('directions',{origin:a.lon+','+a.lat,destination:b.lon+','+b.lat});if(disposed||token!==routeToken)return;
   const back=round?await request('directions',{origin:b.lon+','+b.lat,destination:a.lon+','+a.lat}):null;if(disposed||token!==routeToken)return;
   if(!pathsOf(out).length||(round&&!pathsOf(back).length))throw Error('NO_ROUTE');baseline={out,back};const distance=total(baseline,'distance'),duration=total(baseline,'duration');if(distance===null||duration===null){baseline=null;throw Error('NO_ROUTE')}renderPoints(allPaths(baseline));summary.textContent=(round?'왕복 ':'편도 ')+fmt(distance/1000,1)+' km · 예상 '+Math.round(duration/60)+'분';status('카카오모빌리티 실제 자동차 추천 경로 · 왕복은 양방향 각각 조회합니다.');updateMetrics();loadCandidates();
  }catch(e){if(!disposed&&token===routeToken){status(errText(e)+' 출발·도착 위치는 지도에 유지됩니다. 실제 경로가 아닌 직선은 표시하지 않습니다.');renderPoints()}}
  finally{if(!disposed&&token===routeToken){plan.disabled=false;plan.textContent='경로 검색'}}
 });
}
window.oilRouteMount=mount;if(id('oilRouteRoot'))mount();
})();