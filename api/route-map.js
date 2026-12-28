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
 let disposed=false,map=null,layer=null,previewLayer=null,routeToken=0,pick=null,baseline=null,viaResult=null,station=null,candidates=[],stationToken=0,sortMode='price',quotes=new Map(),quotePending=new Map(),selectionToken=0;
 const forms=['From','To'].map((key,i)=>({key,i,input:id('route'+key),list:id('route'+key+'List'),status:id('route'+key+'Status'),find:id('routeFind'+key),pick:id('routePick'+key),items:[],chosen:null,token:0}));
 const status=t=>{if(!disposed)id('oilRouteStatus').textContent=t};
 const summary=id('oilRouteSummary'),plan=id('oilRoutePlan'),host=id('oilRouteMap');
 const trip=id('oilRouteTrip'),leg=id('oilRouteLeg'),detail=id('oilRouteStationDetail'),metrics=id('oilRouteMetrics'),savings=id('oilRouteSavings'),note=id('oilRouteStationsNote'),results=id('oilRouteResults'),rec=id('oilRouteRecommendations'),chosen=id('oilRouteChosen'),savingsSection=id('oilRouteSavingsSection');
 cleanup=()=>{disposed=true;observer.disconnect();for(const f of ['fuel','eff','lit','base'])id(f)?.removeEventListener('input',vehicleChanged);if(map)map.remove()};
 const observer=new MutationObserver(()=>{if(!root.isConnected)cleanup()});observer.observe(root.parentElement,{childList:true});
 function marker(p,i){const node=document.createElement('div');node.textContent=(i===0?'출발 · ':'도착 · ')+p.name;const m=L.circleMarker([p.lat,p.lon],{radius:9,color:'#fff',weight:3,fillColor:i===0?'#476b35':'#bc5636',fillOpacity:1}).addTo(layer);m.bindTooltip(node,{permanent:true,direction:'top',offset:[0,-6]});return m}
 function renderPoints(paths=[],alternate=[]){
  if(!map)return;layer.clearLayers();previewLayer?.clearLayers();const points=[];forms.forEach(f=>{if(f.chosen){marker(f.chosen,f.i);points.push([f.chosen.lat,f.chosen.lon])}});
  for(const path of paths){L.polyline(path,{color:'#456e37',weight:5,opacity:.9}).addTo(layer);points.push(...path)}
  for(const path of alternate){L.polyline(path,{color:'#b66a28',weight:5,dashArray:'8 5',opacity:.9}).addTo(layer);points.push(...path)}
  for(const p of candidates){if(station?.id===p.id)continue;const node=document.createElement('div');node.textContent=p.name+' · '+Number(p.price).toLocaleString('ko-KR')+'원/L';const marker=L.circleMarker([p.lat,p.lon],{radius:6,color:'#fff',weight:1.5,fillColor:'#2869aa',fillOpacity:.95}).addTo(layer).bindTooltip(node);marker.on('click',()=>selectStation(p))}
  if(station){const node=document.createElement('div');node.textContent='선택 · '+station.name+' · '+Number(station.price).toLocaleString('ko-KR')+'원/L';L.circleMarker([station.lat,station.lon],{radius:11,color:'#fff',weight:3,fillColor:'#d38321',fillOpacity:1}).addTo(layer).bindTooltip(node,{permanent:true,direction:'top',offset:[0,-10],className:'oil-route-selected-tooltip'});points.push([station.lat,station.lon])}
  if(points.length===1)map.setView(points[0],15);else if(points.length>1)map.fitBounds(L.latLngBounds(points),{padding:[35,35],maxZoom:16});
 }
 if(window.L){
  const korea=L.latLngBounds([33.0,124.6],[38.8,131.9]);
  map=L.map(host,{scrollWheelZoom:false,maxBounds:korea,maxBoundsViscosity:1,minZoom:6}).setView([36.2,127.8],7);
  id('oilRouteKorea').addEventListener('click',()=>{previewLayer?.clearLayers();map.setView([36.2,127.8],7)});
  const tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,noWrap:true,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  let loaded=false;tiles.on('tileload',()=>{loaded=true;id('oilRouteMapNotice')&&(id('oilRouteMapNotice').textContent='배경 지도: OpenStreetMap · 파란 점: 경로 주변 주유소 · 주황색: 선택 주유소 · 녹색: 기본 경로')});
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
  if(!station){savings.replaceChildren();renderCandidateTable();return}
  const p=Number(station.price),ok=Number.isFinite(p)&&p>0,delta=viaResult&&km!==null?total(viaResult,'distance')-km:null,extra=delta!==null?Math.max(0,delta)/1000:null;
  const gross=ok&&validLit&&base>0?(base-p)*lit:null,cost=extra!==null&&ok&&validEff?extra/eff*p:null;
  const net=gross!==null&&cost!==null?gross-cost:null,actual=viaResult?total(viaResult,'distance'):null;
  cards(savings,[['주유소 예상 결제액',ok&&validLit?fmt(p*lit)+'원':'—'],['주유 가격 차이 절약액',gross!==null?fmt(gross)+'원':'—'],['주유소 경유 실제 총 거리',actual!==null?fmt(actual/1000,1)+' km':'—'],['추가 주행거리',extra!==null?fmt(extra,2)+' km':'경유 계산 필요'],['추가 연료비',cost!==null?fmt(cost)+'원':'—'],['순절약액',net!==null?(net<0?fmt(Math.abs(net))+'원 추가 지출':fmt(net)+'원 절약'):'경유 계산 필요'],['경유 포함 실제 주행 예상 연료',actual!==null&&validEff?fmt(actual/1000/eff,1)+' L':'—']]);
  renderCandidateTable();
 }
 function resetStation(){stationToken++;selectionToken++;viaResult=null;station=null;candidates=[];quotes=new Map();quotePending=new Map();chosen.hidden=true;chosen.textContent='';savingsSection.hidden=true;detail.textContent='';note.textContent='경로를 검색하면 구간 주변 주유소가 자동으로 표시됩니다.';rec.replaceChildren();results.replaceChildren();savings.replaceChildren();}
 function vehicleChanged(e){if(disposed)return;if(e?.target?.id==='fuel'&&baseline){resetStation();renderPoints(allPaths(baseline));loadCandidates()}updateMetrics();renderCandidateTable()}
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
  const token=++stationToken,baseRoute=baseline;if(!baseRoute)return;note.textContent='저장 주유소 위치와 실제 경로를 비교하는 중…';
  try{const j=await archive(),fuel=fuelCode(),sources=[j.lowest?.[fuel],...Object.values(j.regions||{}).map(group=>group?.[fuel])],all=new Map();
   for(const source of sources)for(const x of source?.items||[]){if(!x.id||!Number.isFinite(Number(x.price))||Number(x.price)<=0)continue;const point=stationPoint(x);if(!point)continue;const before=all.get(x.id),when=source.collectedAt;if(!before||Date.parse(when)>Date.parse(before.when))all.set(x.id,{...point,when})}
   if(disposed||baseRoute!==baseline||token!==stationToken)return;
   const paths=pathsOf(leg.value==='back'?baseline.back:baseline.out);
   candidates=[...all.values()].map(x=>({...x,near:distToPaths(x,paths)})).filter(x=>x.near<=5).sort((a,b)=>a.price-b.price||a.near-b.near);
   note.textContent=candidates.length+'곳 · 오피넷 저장 가격 자료 내 실제 경로 5km 이내 후보 · 파란 점: 주유소, 주황색: 선택 주유소. 저장가격은 현재 판매가격과 다를 수 있습니다.';
   renderPoints(allPaths(baseline));renderCandidateTable();
   if(candidates.length){const cheapest=sorted('price')[0],nearest=sorted('near')[0];for(const p of [...new Map([cheapest,nearest].map(p=>[p.id,p])).values()]){if(disposed||baseRoute!==baseline||token!==stationToken)break;try{await quote(p,baseRoute);if(!disposed&&baseRoute===baseline&&token===stationToken)renderCandidateTable()}catch{}}}
  }catch{if(!disposed&&baseline===baseRoute)note.textContent='저장 주유소 가격 자료를 불러오지 못했습니다. 잠시 후 다시 경로 검색을 실행하세요.'}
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

 const sorted=(mode=sortMode)=>[...candidates].sort((a,b)=>mode==='near'?(a.near-b.near||Number(a.price)-Number(b.price)):(Number(a.price)-Number(b.price)||a.near-b.near));
 function dateOf(p){return p.when&&Number.isFinite(Date.parse(p.when))?new Date(p.when).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):'기준일 미확인'}
 function netOf(p,q){const eff=num('eff'),lit=num('lit'),base=num('base'),price=Number(p.price);return q&&eff>0&&lit>0&&base>0?(base-price)*lit-q.extra/eff*price:null}
 function quoteLabel(p){const q=quotes.get(p.id),net=netOf(p,q);return q?'실제 우회 '+fmt(q.extra,2)+'km · '+(net===null?'차량 정보 입력':net>=0?fmt(net)+'원 절약':fmt(-net)+'원 추가'):'선택 시 실제 경유 계산'}
 function renderCandidateTable(){
  if(disposed)return;const rows=sorted();rec.replaceChildren();results.replaceChildren();
  if(!rows.length){const p=document.createElement('p');p.className='sub';p.textContent=baseline?'자료에 포함된 경로 5km 이내 주유소가 없습니다.':'출발지·도착지 선택 후 경로 검색을 누르세요.';results.append(p);return}
  const cheap=sorted('price')[0],near=sorted('near')[0];const pairs=cheap.id===near.id?[['최저가 · 경로 가장 가까운 후보',cheap]]:[['최저가 후보',cheap],['경로 가까운 후보 (직선거리)',near]];
  for(const [label,p] of pairs){const button=document.createElement('button');button.type='button';button.className='oil-route-rec';const small=document.createElement('small'),name=document.createElement('b'),amount=document.createElement('span'),sub=document.createElement('small');small.textContent=label;name.textContent=p.name;amount.textContent=fmt(Number(p.price))+'원/L · 경로 '+fmt(p.near,2)+'km';sub.textContent=quoteLabel(p);button.append(small,name,amount,sub);button.addEventListener('click',()=>selectStation(p));rec.append(button)}
  const table=document.createElement('table'),thead=document.createElement('thead'),header=document.createElement('tr');for(const label of ['주유소 / 가격 기준일','가격 (원/L)','경로 근접','실제 우회 / 순절약','선택']){const cell=document.createElement('th');cell.textContent=label;header.append(cell)}thead.append(header);table.append(thead);
  const tbody=document.createElement('tbody');for(const p of rows){const tr=document.createElement('tr');if(station?.id===p.id)tr.className='selected';const nameCell=document.createElement('td'),name=document.createElement('div'),date=document.createElement('div');name.className='oil-route-station-name';date.className='oil-route-station-date';name.textContent=p.name;date.textContent=dateOf(p);nameCell.append(name,date);tr.append(nameCell);
   for(const value of [fmt(Number(p.price)),fmt(p.near,2)+' km',quotes.has(p.id)?quoteLabel(p):'미계산']){const td=document.createElement('td');td.textContent=value;tr.append(td)}
   const cell=document.createElement('td'),button=document.createElement('button');button.type='button';button.className=station?.id===p.id?'primary':'';button.textContent=station?.id===p.id?'선택됨':'선택';button.addEventListener('click',()=>selectStation(p));cell.append(button);tr.append(cell);tbody.append(tr);
  }table.append(tbody);results.append(table);
 }
 for(const [key,mode] of [['oilRouteSortPrice','price'],['oilRouteSortNear','near']])id(key).addEventListener('click',()=>{sortMode=mode;for(const [k,m] of [['oilRouteSortPrice','price'],['oilRouteSortNear','near']]){id(k).classList.toggle('primary',mode===m);id(k).setAttribute('aria-pressed',String(mode===m))}renderCandidateTable()});
 leg.addEventListener('change',()=>{resetStation();renderPoints(allPaths(baseline));loadCandidates();updateMetrics()});
 async function quote(p,original){
  const memo=quotes,pending=quotePending;if(memo.has(p.id))return memo.get(p.id);if(pending.has(p.id))return pending.get(p.id);
  const back=leg.value==='back'&&!!original.back,[a,b]=forms.map(f=>f.chosen),start=back?b:a,end=back?a:b;
  const promise=(async()=>{const via=await request('directions',{origin:start.lon+','+start.lat,destination:end.lon+','+end.lat,waypoint:p.lon+','+p.lat});const result=back?{out:original.out,back:via}:{out:via,back:original.back};const actual=total(result,'distance'),direct=total(original,'distance');if(actual===null||direct===null||!pathsOf(via).length)throw Error('NO_ROUTE');const q={result,via,extra:Math.max(0,actual-direct)/1000};memo.set(p.id,q);return q})().finally(()=>pending.delete(p.id));pending.set(p.id,promise);return promise;
 }
 async function selectStation(p){
  if(!baseline||!p)return;const token=++selectionToken,original=baseline;station=p;viaResult=null;savingsSection.hidden=false;chosen.hidden=false;chosen.textContent='선택한 주유소 · '+p.name+' · '+fmt(Number(p.price))+'원/L ('+dateOf(p)+')';detail.textContent=p.name+' · '+(p.address||'주소 없음')+' · 실제 경유 거리 조회 중…';renderPoints(allPaths(original));updateMetrics();
  try{const q=await quote(p,original);if(disposed||token!==selectionToken||original!==baseline)return;viaResult=q.result;renderPoints(allPaths(original),pathsOf(q.via));detail.textContent=p.name+' · '+(p.address||'')+' · 가격 '+fmt(Number(p.price))+'원/L · 저장 기준 '+dateOf(p)+' · 녹색 기본 경로 / 주황색 실제 주유소 경유 경로';updateMetrics();}
  catch(e){if(!disposed&&token===selectionToken){viaResult=null;detail.textContent=errText(e)+' 순절약액은 실제 경유 거리가 확인될 때만 표시합니다.';updateMetrics()}}
 }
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