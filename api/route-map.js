/* Gilmaru route: Naver Maps address/road routing; saved Opinet and Expressway station data. */
(()=>{
'use strict';
const API='https://oilpick-api.kenter6746060.workers.dev/api/gilmaru/naver/';
const KATEC='+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs';
const id=x=>document.getElementById(x);
let cleanup=()=>{},archivePromise;
async function request(path,params){
 const response=await fetch(API+path+'?'+new URLSearchParams(params||{}),{cache:'no-store',signal:AbortSignal.timeout(15000)});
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
const errText=e=>({NOT_FOUND:'네이버 서버 기능이 배포되지 않았습니다.',NAVER_SECRET_MISSING:'네이버 인증 설정을 확인하세요.',RATE_LIMITER_NOT_CONFIGURED:'서버 호출 제한 설정이 필요합니다.',RATE_LIMIT:'잠시 후 다시 검색하세요.',NAVER_UPSTREAM_401:'네이버 API 인증을 확인하세요.',NAVER_UPSTREAM_403:'네이버 API 사용 권한을 확인하세요.',NAVER_UPSTREAM_429:'네이버 API 이용 한도에 도달했습니다.',NO_ROUTE:'자동차 이동 경로를 찾지 못했습니다.'}[e.message]||'네이버 API에 연결하지 못했습니다.');
let sdkPromise,highwayPromise;
async function naverSdk(){
 if(window.naver?.maps?.Map)return window.naver.maps;
 if(!sdkPromise)sdkPromise=(async()=>{
  const cfg=await request('config');
  if(typeof cfg.clientId!=='string'||!cfg.clientId.trim())throw Error('NAVER_SECRET_MISSING');
  await new Promise((resolve,reject)=>{
   const script=document.createElement('script');
   const timer=setTimeout(()=>{script.remove();reject(Error('NAVER_MAP_TIMEOUT'))},15000);
   const finish=error=>{clearTimeout(timer);if(error){script.remove();reject(error)}else resolve()};
   script.src='https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId='+encodeURIComponent(cfg.clientId);
   script.onload=()=>window.naver?.maps?.Map?finish():finish(Error('NAVER_MAP_UNAVAILABLE'));
   script.onerror=()=>finish(Error('NAVER_MAP_UNAVAILABLE'));document.head.append(script);
  });
  return window.naver.maps;
 })().catch(e=>{sdkPromise=null;throw e});
 return sdkPromise;
}
async function highwayArchive(){
 if(!highwayPromise)highwayPromise=fetch('./data/highway-rest-verified.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('highway');return r.json()}).catch(e=>{highwayPromise=null;throw e});
 return highwayPromise;
}

function mount(){
 cleanup();const root=id('oilRouteRoot');if(!root)return;
 let disposed=false,map=null,N=null,layer=[],previewLayer=[],routeToken=0,searchBusy=false,baseline=null,viaResult=null,station=null,candidates=[],stationToken=0,sortMode='price',quotes=new Map(),quotePending=new Map(),selectionToken=0;
 const forms=['From','To'].map((key,i)=>({key,i,input:id('route'+key),list:id('route'+key+'List'),status:id('route'+key+'Status'),items:[],chosen:null,token:0}));
 const status=t=>{if(!disposed)id('oilRouteStatus').textContent=t};
 const summary=id('oilRouteSummary'),plan=id('oilRoutePlan'),host=id('oilRouteMap');
 const trip=id('oilRouteTrip'),leg=id('oilRouteLeg'),detail=id('oilRouteStationDetail'),metrics=id('oilRouteMetrics'),savings=id('oilRouteSavings'),note=id('oilRouteStationsNote'),results=id('oilRouteResults'),chosen=id('oilRouteChosen'),savingsSection=id('oilRouteSavingsSection');
 cleanup=()=>{disposed=true;observer.disconnect();for(const f of ['fuel','eff','lit','base'])id(f)?.removeEventListener('input',vehicleChanged);clear(layer);clear(previewLayer);if(map)map.destroy()};
 const observer=new MutationObserver(()=>{if(!root.isConnected)cleanup()});observer.observe(root.parentElement,{childList:true});
 function clear(overlays){for(const x of overlays.splice(0))x.setMap(null)}
 function ll(p){return new N.LatLng(p[0],p[1])}
 function fit(points,maxZoom=16){
  if(!map||!points.length)return;
  if(points.length===1){map.setCenter(ll(points[0]));map.setZoom(maxZoom);return}
  const bounds=new N.LatLngBounds(ll(points[0]),ll(points[0]));for(const p of points)bounds.extend(ll(p));
  map.fitBounds(bounds,{top:35,right:35,bottom:35,left:35});if(map.getZoom()>maxZoom)map.setZoom(maxZoom);
 }
 function marker(p,color,label,overlays,click){
  const dot=document.createElement('span');dot.style.cssText='display:block;width:14px;height:14px;border-radius:50%;border:2px solid white;background:'+color+';box-shadow:0 1px 4px #3338';dot.title=label;
  const m=new N.Marker({map,position:ll([p.lat,p.lon]),title:label,icon:{content:dot.outerHTML,anchor:new N.Point(7,7)}});overlays.push(m);
  if(click)N.Event.addListener(m,'click',click);return m;
 }
 function line(path,color,dashed){
  const poly=new N.Polyline({map,path:path.map(ll),strokeColor:color,strokeWeight:5,strokeOpacity:.9,strokeStyle:dashed?'shortdash':'solid'});layer.push(poly);
 }
 function renderPoints(paths=[],alternate=[]){
  if(!map)return;clear(layer);clear(previewLayer);const points=[];
  forms.forEach(f=>{if(f.chosen){marker(f.chosen,f.i===0?'#476b35':'#bc5636',(f.i===0?'출발 · ':'도착 · ')+f.chosen.name,layer);points.push([f.chosen.lat,f.chosen.lon])}});
  for(const path of paths){line(path,'#456e37',false);points.push(...path)}
  for(const path of alternate){line(path,'#b66a28',true);points.push(...path)}
  for(const p of candidates){if(station?.id===p.id)continue;marker(p,'#2869aa',p.name+' · '+priceLabel(p),layer,()=>selectStation(p))}
  if(station){marker(station,'#d38321','선택 · '+station.name+' · '+priceLabel(station),layer);points.push([station.lat,station.lon])}
  fit(points);
 }
 id('oilRouteKorea').addEventListener('click',()=>{if(map){clear(previewLayer);map.setCenter(ll([36.2,127.8]));map.setZoom(7)}});
 id('oilRouteKorea').disabled=true;
 if(id('oilRouteMapNotice'))id('oilRouteMapNotice').textContent='네이버 지도 로딩 중…';
 naverSdk().then(maps=>{
  if(disposed)return;N=maps;host.replaceChildren();map=new N.Map(host,{center:ll([36.2,127.8]),zoom:7,minZoom:6,scrollWheel:false,zoomControl:true});
  id('oilRouteKorea').disabled=false;
  if(id('oilRouteMapNotice'))id('oilRouteMapNotice').textContent='네이버 지도 · 파란 점: 경로 주변 주유소 · 주황색: 선택 주유소 · 녹색: 기본 경로';
  renderPoints(allPaths(baseline),station&&viaResult?pathsOf(quotes.get(station.id)?.via):[]);
 }).catch(()=>{if(!disposed){host.textContent='네이버 지도를 표시할 수 없습니다. 경로와 목록 검색은 별도로 이용할 수 있습니다.';if(id('oilRouteMapNotice'))id('oilRouteMapNotice').textContent='지도 연결 실패';}});

 function invalidate(){routeToken++;baseline=null;resetStation();plan.disabled=searchBusy;plan.textContent=searchBusy?'검색 중…':'경로 선택';summary.textContent='';updateMetrics();renderPoints();}
 function choose(f){const p=f.items[Number(f.list.value)];f.chosen=f.list.value!==''&&p?p:null;f.status.textContent=f.chosen?f.chosen.name+' · '+(f.chosen.address||'주소 없음'):'검색 결과를 선택하세요.';if(f.chosen){f.input.value=f.chosen.name;f.list.hidden=true}invalidate();if(forms.every(f=>f.chosen)){status('');if(!searchBusy)plan.click()}else if(!searchBusy)status('다른 장소를 선택하세요.');}
 function preview(f){
  if(!map||!f.items.length)return;clear(previewLayer);const points=[];
  f.items.forEach((p,i)=>{marker(p,'#306caa',p.name+' · '+(p.address||''),previewLayer,()=>{f.list.value=String(i);choose(f)});points.push([p.lat,p.lon])});fit(points,15);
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
  const token=++f.token;f.chosen=null;f.items=[];f.list.hidden=true;f.list.disabled=true;invalidate();f.status.textContent='네이버 주소 검색 중…';
  let rows=[],note='';
  try{const result=await request('geocode',{query:q});rows=(result.documents||[]).filter(p=>valid(p.lat,p.lon)).map(p=>({...p,source:'네이버 주소 검색'}));note=rows.length?'':'주소 검색 결과 없음'}
  catch(e){note=errText(e)}
  if(!rows.length){try{rows=await savedSearch(q)}catch{}if(rows.length)note='오피넷 저장 주유소 '+rows.length+'곳';else note+=' · 도로명 주소 또는 위도,경도를 입력하세요.'}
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
 const nameNorm=x=>String(x||'').replace(/주식회사|㈜|\(주\)|\s|[()·]/g,'').toLowerCase();
 function highwayRows(data,route,archived){
  const paths=pathsOf(route),path=paths[0]||[],sections=(route?.sections||[]).filter(s=>/고속도로/.test(s.name));
  return (data?.stations||[]).flatMap(x=>{
   const lat=Number(x.lat),lon=Number(x.lng);
   if(x.fuel!==true||!valid(lat,lon)||!x.name||!x.route)return [];
   const matching=sections.filter(s=>nameNorm(s.name)===nameNorm(x.route)).map(s=>path.slice(s.pointIndex,s.pointIndex+s.pointCount)).filter(p=>p.length>1);
   if(!matching.length||distToPaths({lat,lon},matching).near>1.5)return [];
   const p={id:'highway:'+x.route+':'+x.name+':'+x.direction,lat,lon,name:x.name+' 주유소',address:x.route+' · '+x.direction,price:null,when:null,source:'한국도로공사 저장 휴게소 위치 · 방향 및 가격 확인 필요'};
   if(archived.some(a=>distanceKm([a.lat,a.lon],[lat,lon])<.3&&nameNorm(a.name).includes(nameNorm(x.name))))return [];
   return [p];
  });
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
  let highway=[],highwayReady=false;
  try{highway=highwayRows(await highwayArchive(),leg.value==='back'?baseline.back:baseline.out,archived);highwayReady=true}catch{}
  if(disposed||baseRoute!==baseline||token!==stationToken)return;
  setCandidates([...archived,...highway],paths,offset);
  const priced=candidates.filter(hasPrice).length;
  note.textContent=candidates.length+'곳 (가격 확인 '+priced+'곳) · 오피넷 저장 자료 및 '+(highwayReady?'도로공사 검증 휴게소 일부':'휴게소 자료 연결 실패')+' · 전체 주유소 목록 아님 · 출발지 거리 및 방향은 선택 후 실제 경유 확인';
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
  const option=(back?original.back:original.out)?.option||'traoptimal';const promise=(async()=>{const via=await request('directions',{origin:start.lon+','+start.lat,destination:end.lon+','+end.lat,waypoint:p.lon+','+p.lat,option});const result=back?{out:original.out,back:via}:{out:via,back:original.back};const actual=total(result,'distance'),direct=total(original,'distance');if(actual===null||direct===null||!pathsOf(via).length)throw Error('NO_ROUTE');let first=via.waypointDistance; if(!Number.isFinite(first)&&!selectedSame(start,p)){try{const leg1=await request('directions',{origin:start.lon+','+start.lat,destination:p.lon+','+p.lat,option});if(Number.isFinite(leg1.distance)&&leg1.distance>=0)first=leg1.distance}catch{}}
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
   if(matches.length!==1)return null;const hit=matches[0];return {...p,price:Number(hit.price),when:data.fetchedAt,opinetId:hit.id,source:'오피넷 당일/전일 저장 가격'};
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
  const token=++routeToken,[a,b]=forms.map(f=>f.chosen),round=trip.value==='round';baseline=null;resetStation();updateMetrics();plan.disabled=true;plan.textContent='검색 중…';summary.textContent='';renderPoints();status('네이버 자동차 경로 검색 중…');
  try{const option=distanceKm([a.lat,a.lon],[b.lat,b.lon])>=60?'trafast':'traoptimal';const out=await request('directions',{origin:a.lon+','+a.lat,destination:b.lon+','+b.lat,option});if(disposed||token!==routeToken)return;
   const back=round?await request('directions',{origin:b.lon+','+b.lat,destination:a.lon+','+a.lat,option}):null;if(disposed||token!==routeToken)return;
   if(!pathsOf(out).length||(round&&!pathsOf(back).length))throw Error('NO_ROUTE');baseline={out,back};const distance=total(baseline,'distance'),duration=total(baseline,'duration');if(distance===null||duration===null){baseline=null;throw Error('NO_ROUTE')}renderPoints(allPaths(baseline));summary.textContent=(round?'왕복 ':'편도 ')+fmt(distance/1000,1)+' km · 예상 '+Math.round(duration/60)+'분';status('네이버 실제 자동차 '+(option==='trafast'?'빠른 경로 (고속도로 전용 아님)':'최적 경로')+' · 왕복은 양방향 각각 조회합니다.');updateMetrics();loadCandidates();
  }catch(e){if(!disposed&&token===routeToken){status(errText(e)+' 출발·도착 위치는 지도에 유지됩니다. 실제 경로가 아닌 직선은 표시하지 않습니다.');renderPoints()}}
  finally{if(!disposed&&token===routeToken){plan.disabled=false;plan.textContent='경로 선택'}}
 });
}
window.oilRouteMount=mount;if(id('oilRouteRoot'))mount();
})();