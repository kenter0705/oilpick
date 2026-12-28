/* Gilmaru route: Kakao place search and driving directions; internal Leaflet map. */
(()=>{
'use strict';
const API='https://oilpick-api.kenter6746060.workers.dev/api/gilmaru/kakao/';
const KATEC='+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs';
const id=x=>document.getElementById(x);
let cleanup=()=>{},archivePromise;
async function request(path,params){
 const response=await fetch(API+path+'?'+new URLSearchParams(params),{cache:'no-store',signal:AbortSignal.timeout(path==='stations'?45000:15000)});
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
const errText=e=>({NOT_FOUND:'카카오 서버 기능이 아직 배포되지 않았습니다.',KAKAO_SECRET_MISSING:'서버 카카오 REST 키 연결이 필요합니다.',RATE_LIMITER_NOT_CONFIGURED:'카카오 서버 호출 제한 설정이 필요합니다.',RATE_LIMIT:'잠시 후 다시 검색하세요.',KAKAO_UPSTREAM_401:'카카오 REST 인증을 확인해 주세요.',KAKAO_UPSTREAM_403:'카카오 장소 검색 권한이 거부되었습니다(403). 카카오맵 사용 설정을 확인하세요.',KAKAO_STATIONS_UPSTREAM_403:'카카오 주유소 위치 검색 권한이 거부되었습니다(403).',KAKAO_STATIONS_UPSTREAM_401:'카카오 주유소 위치 검색 인증을 확인하세요.',KAKAO_LOCAL_DISABLED:'카카오맵 장소 검색이 비활성화되어 있습니다.',KAKAO_LOCAL_IP_RESTRICTED:'카카오 REST 키의 서버 IP 허용 설정을 확인하세요.',KAKAO_ROUTE_UPSTREAM_403:'카카오모빌리티 자동차 길찾기 권한을 확인해 주세요.',KAKAO_ROUTE_UPSTREAM_401:'카카오모빌리티 REST 인증을 확인해 주세요.',NO_ROUTE:'자동차 이동 경로를 찾지 못했습니다.'}[e.message]||'카카오 서버에 연결하지 못했습니다.');
function mount(){
 cleanup();const root=id('oilRouteRoot');if(!root)return;
 let disposed=false,map=null,layer=null,previewLayer=null,routeToken=0,searchBusy=false,baseline=null,viaResult=null,station=null,candidates=[],stationToken=0,sortMode='price',quotes=new Map(),quotePending=new Map(),selectionToken=0;
 const forms=['From','To'].map((key,i)=>({key,i,input:id('route'+key),list:id('route'+key+'List'),status:id('route'+key+'Status'),items:[],chosen:null,token:0}));
 const status=t=>{if(!disposed)id('oilRouteStatus').textContent=t};
 const summary=id('oilRouteSummary'),plan=id('oilRoutePlan'),host=id('oilRouteMap');
 const trip=id('oilRouteTrip'),leg=id('oilRouteLeg'),detail=id('oilRouteStationDetail'),metrics=id('oilRouteMetrics'),savings=id('oilRouteSavings'),note=id('oilRouteStationsNote'),results=id('oilRouteResults'),chosen=id('oilRouteChosen'),savingsSection=id('oilRouteSavingsSection');
 cleanup=()=>{disposed=true;observer.disconnect();for(const f of ['fuel','eff','lit','base'])id(f)?.removeEventListener('input',vehicleChanged);if(map)map.remove()};
 const observer=new MutationObserver(()=>{if(!root.isConnected)cleanup()});observer.observe(root.parentElement,{childList:true});
 function marker(p,i){const node=document.createElement('div');node.textContent=(i===0?'출발 · ':'도착 · ')+p.name;const m=L.circleMarker([p.lat,p.lon],{radius:9,color:'#fff',weight:3,fillColor:i===0?'#476b35':'#bc5636',fillOpacity:1}).addTo(layer);m.bindTooltip(node,{permanent:true,direction:'top',offset:[0,-6]});return m}
 function renderPoints(paths=[],alternate=[]){
  if(!map)return;layer.clearLayers();previewLayer?.clearLayers();const points=[];forms.forEach(f=>{if(f.chosen){marker(f.chosen,f.i);points.push([f.chosen.lat,f.chosen.lon])}});
  for(const path of paths){L.polyline(path,{color:'#456e37',weight:5,opacity:.9}).addTo(layer);points.push(...path)}
  for(const path of alternate){L.polyline(path,{color:'#b66a28',weight:5,dashArray:'8 5',opacity:.9}).addTo(layer);points.push(...path)}
  for(const p of candidates){if(station?.id===p.id)continue;const node=document.createElement('div');node.textContent=p.name+' · '+priceLabel(p);const marker=L.circleMarker([p.lat,p.lon],{radius:6,color:'#fff',weight:1.5,fillColor:'#2869aa',fillOpacity:.95}).addTo(layer).bindTooltip(node);marker.on('click',()=>selectStation(p))}
  if(station){const node=document.createElement('div');node.textContent='선택 · '+station.name+' · '+priceLabel(station);L.circleMarker([station.lat,station.lon],{radius:11,color:'#fff',weight:3,fillColor:'#d38321',fillOpacity:1}).addTo(layer).bindTooltip(node,{permanent:true,direction:'top',offset:[0,-10],className:'oil-route-selected-tooltip'});points.push([station.lat,station.lon])}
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
  requestAnimationFrame(()=>{if(!disposed){map.invalidateSize();map.setView([36.2,127.8],7)}});
 }else{host.textContent='지도 프로그램을 불러오지 못했습니다. 인터넷 연결 후 다시 열어 주세요.';id('oilRouteKorea').disabled=true}
 function invalidate(){routeToken++;baseline=null;resetStation();plan.disabled=searchBusy;plan.textContent=searchBusy?'검색 중…':'경로 선택';summary.textContent='';updateMetrics();renderPoints();}
 function choose(f){const p=f.items[Number(f.list.value)];f.chosen=f.list.value!==''&&p?p:null;f.status.textContent=f.chosen?f.chosen.name+' · '+(f.chosen.address||'주소 없음'):'검색 결과를 선택하세요.';if(f.chosen){f.input.value=f.chosen.name;f.list.hidden=true}invalidate();if(forms.every(f=>f.chosen)){status('');if(!searchBusy)plan.click()}else if(!searchBusy)status('다른 장소를 선택하세요.');}
 function preview(f){
  if(!map||!previewLayer||!f.items.length)return;previewLayer.clearLayers();const points=[];
  f.items.forEach((p,i)=>{const node=document.createElement('div');node.textContent=p.name+' · '+(p.address||'');const marker=L.circleMarker([p.lat,p.lon],{radius:7,color:'#fff',weight:2,fillColor:'#306caa',fillOpacity:.95}).addTo(previewLayer);marker.bindTooltip(node);marker.on('click',()=>{f.list.value=String(i);choose(f)});points.push([p.lat,p.lon])});
  if(points.length===1)map.setView(points[0],15);else map.fitBounds(L.latLngBounds(points),{padding:[30,30],maxZoom:15});
 }
 async function gps(f){
  if(!navigator.geolocation){f.status.textContent='이 브라우저에서 GPS를 지원하지 않습니다.';return}
  const token=++f.token;f.status.textContent='GPS 위치 확인 중…';status('GPS 위치 권한을 허용해 주세요.');
  await new Promise(resolve=>navigator.geolocation.getCurrentPosition(pos=>{
   if(disposed||f.token!==token){resolve();return}const {latitude:lat,longitude:lon,accuracy}=pos.coords;
   if(!valid(lat,lon)){f.status.textContent='국내 GPS 위치를 확인하지 못했습니다.';resolve();return}
   const p={name:'현재 위치 (GPS)',address:lat.toFixed(5)+', '+lon.toFixed(5)+' · 정확도 약 '+Math.round(accuracy)+'m',lat,lon,source:'기기 GPS'};
   f.items=[p];f.list.replaceChildren(new Option(p.name+' · '+p.address,'0'));f.list.disabled=false;f.list.value='0';choose(f);resolve();
  },err=>{if(!disposed&&f.token===token)f.status.textContent=err.code===1?'GPS 위치 권한을 허용해 주세요.':'GPS 위치를 확인하지 못했습니다.';resolve()},{enableHighAccuracy:true,timeout:12000,maximumAge:30000}));
 }
 async function find(f){
  const q=f.input.value.trim();
  if(f.i===0&&/^(현재\s*위치|내\s*위치|gps|현재\s*위치\s*\(gps\))$/i.test(q)){await gps(f);return}
  const coords=q.match(/^(\d{2}(?:\.\d+)?),\s*(\d{3}(?:\.\d+)?)$/);if(coords&&valid(Number(coords[1]),Number(coords[2]))){const p={name:q,address:q,lat:Number(coords[1]),lon:Number(coords[2]),source:'입력 좌표'};f.items=[p];f.list.replaceChildren(new Option(q,'0'));f.list.value='0';choose(f);return}
  const token=++f.token;f.chosen=null;f.items=[];f.list.hidden=true;f.list.disabled=true;invalidate();f.status.textContent='카카오 장소 검색 중…';
  let rows=[],note='';
  try{const result=await request('keyword',{query:q});rows=(result.documents||[]).filter(p=>valid(p.lat,p.lon)).map(p=>({...p,source:'카카오 장소 검색'}));note=rows.length?'':'검색 결과 없음'}
  catch(e){note=errText(e);try{rows=await savedSearch(q)}catch{}if(rows.length)note='오피넷 저장 주유소 '+rows.length+'곳'}
  if(disposed||token!==f.token)return;f.items=rows;f.list.replaceChildren(new Option(f.i===0?'출발지 선택':'도착지 선택',''),...rows.map((p,i)=>new Option(p.name+' · '+(p.address||'주소 없음'),String(i))));f.list.disabled=!rows.length;f.list.hidden=!rows.length;f.status.textContent=note;
  if(rows.length===1){f.list.value='0';choose(f)}else if(rows.length)preview(f);
 }
 forms.forEach(f=>{
  f.input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();plan.click()}});
  f.input.addEventListener('input',()=>{f.token++;f.chosen=null;f.items=[];f.list.replaceChildren(new Option(f.i===0?'출발지 선택':'도착지 선택',''));f.list.disabled=true;f.list.hidden=true;f.status.textContent='';invalidate();if(!searchBusy)status('')});
  f.list.addEventListener('change',()=>choose(f));
 });
 const num=idValue=>{const v=id(idValue)?.value;return v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v))?Number(v):null};
 const fmt=(n,d=0)=>Number.isFinite(n)?n.toLocaleString('ko-KR',{maximumFractionDigits:d,minimumFractionDigits:d}):'—';
 const hasPrice=p=>p?.price!==null&&p?.price!==undefined&&Number.isFinite(Number(p.price))&&Number(p.price)>0;
 const priceLabel=p=>hasPrice(p)?fmt(Number(p.price))+'원/L':'가격 미확인';
 const fuelCode=()=>({'휘발유':'gasoline','경유':'diesel','고급휘발유':'premium','실내등유':'kerosene','자동차LPG':'lpg'}[id('fuel')?.value]||'gasoline');
 function cards(host,rows){host.replaceChildren(...rows.map(([name,value])=>{const box=document.createElement('div');box.className='oil-route-metric';const label=document.createElement('span'),strong=document.createElement('strong');label.textContent=name;strong.textContent=value;box.append(label,strong);return box}))}
 function pathsOf(result){return (result?.paths||[]).filter(p=>Array.isArray(p)&&p.length>1)}
 function allPaths(b){return [...pathsOf(b?.out),...pathsOf(b?.back)]}
 function total(b,key){const a=Number(b?.out?.[key]);if(!b||!Number.isFinite(a)||a<0)return null;if(b.back){const c=Number(b.back[key]);return Number.isFinite(c)&&c>=0?a+c:null}return a}
 function updateMetrics(){
  const eff=num('eff'),lit=num('lit'),base=num('base'),validEff=eff>0,validLit=lit>=0&&lit!==null,km=total(baseline,'distance'),duration=total(baseline,'duration'),needed=validEff&&km!==null?km/1000/eff:null;
  cards(metrics,[['실제 '+(trip.value==='round'?'왕복':'편도')+' 주행거리',km!==null?fmt(km/1000,1)+' km':'—'],['예상 소요 연료',needed!==null?fmt(needed,1)+' L':'—'],['예상 주행 연료비 (기준가)',needed!==null&&base>0?fmt(needed*base)+'원':'—'],['주유 후 예상 주행 가능 거리',validEff&&validLit?fmt(eff*lit,1)+' km':'—']]);
  if(!station){savings.replaceChildren();renderCandidateTable();return}
  const p=Number(station.price),ok=hasPrice(station),delta=viaResult&&km!==null?total(viaResult,'distance')-km:null,extra=delta!==null?Math.max(0,delta)/1000:null;
  const gross=ok&&validLit&&base>0?(base-p)*lit:null,cost=extra!==null&&ok&&validEff?extra/eff*p:null;
  const net=gross!==null&&cost!==null?gross-cost:null,actual=viaResult?total(viaResult,'distance'):null;
  const q=quotes.get(station.id),toStation=q?.toStationMeters;
  cards(savings,[['선택 주유소 판매가격',ok?fmt(p)+'원/L':'—'],['출발지→주유소 실제 주행거리',Number.isFinite(toStation)?fmt(toStation/1000,1)+' km':'조회 중 / 미확인'],['주유 예상 결제액',ok&&validLit?fmt(p*lit)+'원':'—'],['순절약액',net!==null?(net<0?fmt(Math.abs(net))+'원 추가 지출':fmt(net)+'원 절약'):!ok?'가격 미확인':'실제 경유 계산 중 / 미확인']]);
  id('oilRouteDetourNote').textContent=extra!==null&&cost!==null?'실제 추가 주행 '+fmt(extra,2)+' km · 추가 연료비 '+fmt(cost)+'원 · 가격 차이 절약액 '+fmt(gross)+'원':'';
  renderCandidateTable();
 }
 function resetStation(){stationToken++;selectionToken++;viaResult=null;station=null;candidates=[];quotes=new Map();quotePending=new Map();chosen.hidden=true;chosen.textContent='';savingsSection.hidden=true;detail.textContent='';note.textContent='경로를 검색하면 구간 주변 주유소가 자동으로 표시됩니다.';results.replaceChildren();savings.replaceChildren();}
 function vehicleChanged(e){if(disposed)return;if(e?.target?.id==='fuel'&&baseline){resetStation();renderPoints(allPaths(baseline));loadCandidates()}updateMetrics();renderCandidateTable()}
 for(const f of ['fuel','eff','lit','base'])id(f)?.addEventListener('input',vehicleChanged);
 trip.addEventListener('change',()=>{id('oilRouteLegWrap').hidden=trip.value!=='round';leg.value='out';invalidate();if(forms.every(f=>f.chosen))plan.click()});
 function distToPaths(p,paths){
  const cx=Math.cos(p.lat*Math.PI/180)*111.32,cy=110.57;let min=Infinity,along=0,cumulative=0;
  for(const path of paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],ax=(a[1]-p.lon)*cx,ay=(a[0]-p.lat)*cy,bx=(b[1]-p.lon)*cx,by=(b[0]-p.lat)*cy;
    const dx=bx-ax,dy=by-ay,length=Math.hypot(dx,dy),t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(length*length||1))),dist=Math.hypot(ax+t*dx,ay+t*dy);
    if(dist<min){min=dist;along=cumulative+t*length}cumulative+=length;
  }return {near:min,approach:along+min};
 }

 function distanceKm(a,b){return Math.hypot((b[0]-a[0])*110.57,(b[1]-a[1])*111.32*Math.cos((a[0]+b[0])*Math.PI/360))}
 function sampleRoute(paths){
   const segments=[];let length=0,first=null,last=null;
   for(const path of paths){if(!path.length)continue;first=first||path[0];last=path[path.length-1];for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i],km=distanceKm(a,b);if(km>0){segments.push({a,b,km,start:length});length+=km}}}
   if(!first)return {points:[],radius:3500,spacing:0};
   if(length===0)return {points:[first],radius:3500,spacing:0};
   const intervals=Math.min(23,Math.max(1,Math.ceil(length/6))),spacing=length/intervals,points=[first];let at=0;
   for(let j=1;j<intervals;j++){const target=j*spacing;while(at<segments.length-1&&segments[at].start+segments[at].km<target)at++;const {a,b,km,start}=segments[at],t=Math.max(0,Math.min(1,(target-start)/km));points.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}points.push(last);
   return {points,radius:Math.min(15000,Math.max(3500,Math.ceil((Math.hypot(spacing/2,3)+.25)*1000))),spacing};
 }
 const nameNorm=x=>String(x||'').replace(/주식회사|㈜|\(주\)|\s|[()·]/g,'').toLowerCase();
 const addrNorm=x=>String(x||'').replace(/\s+/g,'').toLowerCase();
 function mergePrice(location,archive){
   const name=nameNorm(location.name),address=addrNorm(location.address);
   const matches=archive.filter(p=>{const d=distanceKm([location.lat,location.lon],[p.lat,p.lon]);return d<=.25&&name.length>3&&name===nameNorm(p.name)||d<=.08&&address.length>7&&address===addrNorm(p.address)});
   if(matches.length!==1)return {...location,id:'kakao:'+location.id,price:null,when:null,source:'카카오 주유소 위치 · 오피넷 미매칭'};
   const p=matches[0];return {...location,id:p.id,opinetId:p.opinetId||p.id,price:Number(p.price),when:p.when,source:'카카오 위치 · 오피넷 저장 가격'};
 }
 function setCandidates(rows,paths,offset){
   const prior=station;candidates=rows.map(p=>{const d=distToPaths(p,paths);return {...p,near:d.near,approach:d.approach+offset}}).filter(p=>p.near<=5);
   if(prior){station=candidates.find(p=>p.id===prior.id)||prior}
   renderPoints(allPaths(baseline),station&&viaResult?pathsOf(quotes.get(station.id)?.via):[]);renderCandidateTable();
   if(station)updateMetrics();
 }
 async function loadCandidates(){
  const token=++stationToken,baseRoute=baseline;if(!baseRoute)return;note.textContent='경로 주변 주유소 위치 및 오피넷 가격을 조회하는 중…';
  const paths=pathsOf(leg.value==='back'?baseline.back:baseline.out),offset=leg.value==='back'?Number(baseline.out.distance)/1000:0;
  let archived=[];
  try{const j=await archive(),fuel=fuelCode(),sources=[j.lowest?.[fuel],...Object.values(j.regions||{}).map(group=>group?.[fuel])],all=new Map();
   for(const source of sources)for(const x of source?.items||[]){if(!x.id||!Number.isFinite(Number(x.price))||Number(x.price)<=0)continue;const point=stationPoint(x);if(!point)continue;const before=all.get(x.id),when=source.collectedAt;if(!before||Date.parse(when)>Date.parse(before.when))all.set(x.id,{...point,id:'opinet:'+x.id,opinetId:x.id,price:Number(x.price),when})}
   archived=[...all.values()];
  }catch{}
  if(disposed||baseRoute!==baseline||token!==stationToken)return;
  setCandidates(archived,paths,offset);const sample=sampleRoute(paths);
  note.textContent='카카오 주유소 위치 검색 중 · 저장 가격 후보 '+candidates.length+'곳';
  if(!sample.points.length){note.textContent='경로 좌표를 확인하지 못했습니다.';return}
  try{
    const result=await request('stations',{points:sample.points.map(p=>p[1].toFixed(5)+','+p[0].toFixed(5)).join('|'),radius:String(sample.radius)});
    if(disposed||baseRoute!==baseline||token!==stationToken)return;
    const combined=new Map(archived.map(p=>[p.id,p]));
    for(const item of result.documents||[]){if(!valid(item.lat,item.lon)||!item.id||!item.name)continue;const merged=mergePrice(item,archived);combined.set(merged.id,merged)}
    setCandidates([...combined.values()],paths,offset);const priced=candidates.filter(hasPrice).length;
    note.textContent=candidates.length+'곳 (가격 확인 '+priced+'곳) · 카카오 위치/오피넷 저장 가격'+(result.partial?' · 카테고리 검색 일부만 완료':'')+' · 가까운순은 출발지 기준 예상 거리, 선택하면 실제 거리 표시';
  }catch(e){if(!disposed&&baseRoute===baseline&&token===stationToken){note.textContent=candidates.length+'곳 · '+errText(e)+' 오피넷 저장 위치와 가격만 표시합니다.'}}
 }
 const sorted=(mode=sortMode)=>[...candidates].sort((a,b)=>mode==='near'?(a.approach-b.approach||(hasPrice(a)?Number(a.price):Infinity)-(hasPrice(b)?Number(b.price):Infinity)):((hasPrice(a)?Number(a.price):Infinity)-(hasPrice(b)?Number(b.price):Infinity)||a.approach-b.approach));
 function dateOf(p){return p.when&&Number.isFinite(Date.parse(p.when))?new Date(p.when).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):'기준일 미확인'}
 function renderCandidateTable(){
  if(disposed)return;const rows=sorted();results.replaceChildren();
  if(!rows.length){const p=document.createElement('p');p.className='sub';p.textContent=baseline?'자료에 포함된 경로 5km 이내 주유소가 없습니다.':'출발지·도착지 선택 후 경로 검색을 누르세요.';results.append(p);return}
  const table=document.createElement('table'),thead=document.createElement('thead'),header=document.createElement('tr');for(const label of ['주유소 / 기준일','가격 (원/L)','출발지부터 거리','선택']){const cell=document.createElement('th');cell.textContent=label;header.append(cell)}thead.append(header);table.append(thead);
  const tbody=document.createElement('tbody');for(const p of rows){const tr=document.createElement('tr');if(station?.id===p.id)tr.className='selected';const nameCell=document.createElement('td'),name=document.createElement('div'),date=document.createElement('div');name.className='oil-route-station-name';date.className='oil-route-station-date';name.textContent=p.name;date.textContent=dateOf(p);nameCell.append(name,date);tr.append(nameCell);
   for(const value of [hasPrice(p)?fmt(Number(p.price)):'미확인',Number.isFinite(quotes.get(p.id)?.toStationMeters)?fmt(quotes.get(p.id).toStationMeters/1000,1)+' km (실제)':'약 '+fmt(p.approach,1)+' km']){const td=document.createElement('td');td.textContent=value;tr.append(td)}
   const cell=document.createElement('td'),button=document.createElement('button');button.type='button';button.className=station?.id===p.id?'primary':'';button.textContent=station?.id===p.id?'선택됨':'선택';button.addEventListener('click',()=>selectStation(p));tr.addEventListener('click',e=>{if(e.target!==button)selectStation(p)});cell.append(button);tr.append(cell);tbody.append(tr);
  }table.append(tbody);results.append(table);
 }
 for(const [key,mode] of [['oilRouteSortPrice','price'],['oilRouteSortNear','near']])id(key).addEventListener('click',()=>{sortMode=mode;for(const [k,m] of [['oilRouteSortPrice','price'],['oilRouteSortNear','near']]){id(k).classList.toggle('primary',mode===m);id(k).setAttribute('aria-pressed',String(mode===m))}renderCandidateTable()});
 leg.addEventListener('change',()=>{resetStation();renderPoints(allPaths(baseline));loadCandidates();updateMetrics()});
 function selectedSame(a,p){return Math.abs(a.lat-p.lat)<1e-6&&Math.abs(a.lon-p.lon)<1e-6}
 async function quote(p,original){
  const memo=quotes,pending=quotePending;if(memo.has(p.id))return memo.get(p.id);if(pending.has(p.id))return pending.get(p.id);
  const back=leg.value==='back'&&!!original.back,[a,b]=forms.map(f=>f.chosen),start=back?b:a,end=back?a:b;
  const promise=(async()=>{const via=await request('directions',{origin:start.lon+','+start.lat,destination:end.lon+','+end.lat,waypoint:p.lon+','+p.lat});const result=back?{out:original.out,back:via}:{out:via,back:original.back};const actual=total(result,'distance'),direct=total(original,'distance');if(actual===null||direct===null||!pathsOf(via).length)throw Error('NO_ROUTE');const first=via.waypointDistance;
  const toStationMeters=typeof first==='number'&&Number.isFinite(first)&&first>=0?first+(back?Number(original.out.distance):0):(selectedSame(start,p)?(back?Number(original.out.distance):0):null);
  const q={result,via,extra:Math.max(0,actual-direct)/1000,toStationMeters};memo.set(p.id,q);return q})().finally(()=>pending.delete(p.id));pending.set(p.id,promise);return promise;
 }
 async function lookupSavedPrice(p){
  if(hasPrice(p)||!window.proj4)return null;
  try{
   const [x,y]=window.proj4('EPSG:4326',KATEC,[p.lon,p.lat]);
   if(!Number.isFinite(x)||!Number.isFinite(y))return null;
   const query=new URLSearchParams({x:String(Math.round(x)),y:String(Math.round(y)),radius:'500',sort:'2',fuel:fuelCode()});
   const res=await fetch('https://oilpick-api.kenter6746060.workers.dev/api/stations/around?'+query,{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!res.ok)return null;
   const data=await res.json();if(!Array.isArray(data.items)||!data.fetchedAt)return null;
   const matches=data.items.filter(q=>{
    if(!hasPrice(q)||nameNorm(q.name)!==nameNorm(p.name))return false;
    const loc=stationPoint(q);
    return loc?distanceKm([p.lat,p.lon],[loc.lat,loc.lon])<=.25:Number.isFinite(q.distanceMeters)&&q.distanceMeters<=100;
   });
   if(matches.length!==1)return null;const hit=matches[0];return {...p,price:Number(hit.price),when:data.fetchedAt,opinetId:hit.id,source:'카카오 위치 · 오피넷 당일/전일 저장 가격'};
  }catch{return null}
 }
 async function selectStation(p){
  if(!baseline||!p)return;const token=++selectionToken,original=baseline;station=p;viaResult=null;savingsSection.hidden=false;chosen.hidden=false;chosen.textContent='선택한 주유소 · '+p.name+' · '+priceLabel(p)+' ('+dateOf(p)+')';detail.textContent=p.name+' · '+(p.address||'주소 없음')+' · 실제 경유 거리 조회 중…';renderPoints(allPaths(original));updateMetrics();
  try{const [q,priced]=await Promise.all([quote(p,original),lookupSavedPrice(p)]);if(disposed||token!==selectionToken||original!==baseline)return;if(priced){station=priced;p=priced;candidates=candidates.map(a=>a.id===p.id?p:a);chosen.textContent='선택한 주유소 · '+p.name+' · '+priceLabel(p)+' ('+dateOf(p)+')'}viaResult=q.result;renderPoints(allPaths(original),pathsOf(q.via));detail.textContent=p.name+' · '+(p.address||'')+' · '+priceLabel(p)+' · 가격 기준 '+dateOf(p)+' · 실제 경유 경로를 지도에 표시했습니다.';updateMetrics();}
  catch(e){if(!disposed&&token===selectionToken){viaResult=null;detail.textContent=errText(e)+' 순절약액은 실제 경유 거리가 확인될 때만 표시합니다.';updateMetrics()}}
 }
 updateMetrics();

 plan.addEventListener('click',async()=>{
  if(searchBusy)return;
  if(!forms.every(f=>f.chosen)){
   const incomplete=forms.filter(f=>!f.chosen);const missing=incomplete.find(f=>f.input.value.trim().length<2);if(missing){status((missing.i===0?'출발지':'도착지')+'를 입력하세요.');missing.input.focus();return}
   searchBusy=true;plan.disabled=true;plan.textContent='검색 중…';status('장소를 검색하는 중…');
   try{await Promise.all(incomplete.map(find))}finally{if(!disposed){searchBusy=false;plan.disabled=false;plan.textContent='경로 선택'}}
   if(disposed)return;
   if(forms.every(f=>f.chosen)){plan.click();return}
   const failures=forms.filter(f=>!f.chosen&&!f.items.length).map(f=>f.status.textContent).filter(Boolean);status(failures.length?[...new Set(failures)].join(' · '):'검색 목록에서 출발지와 도착지를 선택하세요.');return;
  }
  const token=++routeToken,[a,b]=forms.map(f=>f.chosen),round=trip.value==='round';baseline=null;resetStation();updateMetrics();plan.disabled=true;plan.textContent='검색 중…';summary.textContent='';renderPoints();status('카카오모빌리티 자동차 경로 검색 중…');
  try{const out=await request('directions',{origin:a.lon+','+a.lat,destination:b.lon+','+b.lat});if(disposed||token!==routeToken)return;
   const back=round?await request('directions',{origin:b.lon+','+b.lat,destination:a.lon+','+a.lat}):null;if(disposed||token!==routeToken)return;
   if(!pathsOf(out).length||(round&&!pathsOf(back).length))throw Error('NO_ROUTE');baseline={out,back};const distance=total(baseline,'distance'),duration=total(baseline,'duration');if(distance===null||duration===null){baseline=null;throw Error('NO_ROUTE')}renderPoints(allPaths(baseline));summary.textContent=(round?'왕복 ':'편도 ')+fmt(distance/1000,1)+' km · 예상 '+Math.round(duration/60)+'분';status('카카오모빌리티 실제 자동차 추천 경로 · 왕복은 양방향 각각 조회합니다.');updateMetrics();loadCandidates();
  }catch(e){if(!disposed&&token===routeToken){status(errText(e)+' 출발·도착 위치는 지도에 유지됩니다. 실제 경로가 아닌 직선은 표시하지 않습니다.');renderPoints()}}
  finally{if(!disposed&&token===routeToken){plan.disabled=false;plan.textContent='경로 선택'}}
 });
}
window.oilRouteMount=mount;if(id('oilRouteRoot'))mount();
})();