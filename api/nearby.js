/* OILPICK nearby: reuse the same stored station prices as TOP 5 and route search; no live fuel API. */
(()=>{'use strict';
const KATEC='+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs';
const FUELS={'휘발유':'gasoline','경유':'diesel','고급휘발유':'premium','실내등유':'kerosene','자동차LPG':'lpg'};
const q=s=>document.querySelector(s),fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:0});
const state={position:null,items:[],token:0,failed:false,summary:'',savedAt:null,fuel:''};
const RESULTS_KEY='oilpick-nearby-results-v2';
function restoreResults(){
 try{
  const saved=JSON.parse(localStorage.getItem(RESULTS_KEY)||'null');
  if(saved&&Array.isArray(saved.items)&&saved.items.length&&saved.items.length<=10000&&Object.values(FUELS).includes(saved.fuel)){
   if(!saved.items.every(row=>validDate(row.basisDate)&&validStation(row)&&(!saved.position||row.basisDate===today())))return;
   state.items=saved.items;state.fuel=saved.fuel;state.position=saved.position||null;
   state.summary=String(saved.summary||'저장된 주변 주유소 검색 결과');
   state.savedAt=saved.savedAt||null;
  }
 }catch{}
}
function saveResults(){
 if(!state.items.length)return;
 try{localStorage.setItem(RESULTS_KEY,JSON.stringify({
  items:state.items,fuel:state.fuel,position:state.position,summary:state.summary,savedAt:state.savedAt
 }))}catch{}
}
const SETTINGS_KEY='oilpick-nearby-search-v3';
const FUEL_LABELS={gasoline:'휘발유',diesel:'경유',premium:'고급휘발유',kerosene:'실내등유',lpg:'자동차 LPG'};
const selectedFuel=()=>q('#oilNearbyFuel')?.value||'';
function requireFuel(){const fuel=selectedFuel();if(FUEL_LABELS[fuel])return fuel;status('유종을 먼저 선택하세요. 휘발유·경유 등 선택 후 GPS 또는 지역 검색을 이용할 수 있습니다.');q('#oilNearbyFuel')?.focus();return null;}
const DEFAULT_RADIUS=15000;
function readSearchSettings(){
 try{
  const saved=JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}');
  return {radius:[5000,10000,15000,20000,25000,30000].includes(Number(saved.radius))?Number(saved.radius):DEFAULT_RADIUS,sort:saved.sort==='price'?'price':'distance',fuel:FUEL_LABELS[saved.fuel]?saved.fuel:''};
 }catch{return {radius:DEFAULT_RADIUS,sort:'distance',fuel:''}}
}
function saveSearchSettings(){
 try{localStorage.setItem(SETTINGS_KEY,JSON.stringify({radius:Number(q('#oilNearbyRadius')?.value)||DEFAULT_RADIUS,sort:q('#oilNearbySort')?.value||'distance',fuel:selectedFuel()}))}catch{}
}
const dateFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const kstDay=value=>value&&Number.isFinite(new Date(value).getTime())?dateFormatter.format(new Date(value)):'';
const today=()=>kstDay(Date.now());
const validDate=date=>typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&date<=today()&&Number.isFinite(Date.parse(date));
const validStation=row=>Boolean(row?.id&&row?.name&&row.price!=null&&Number.isFinite(Number(row.price))&&Number(row.price)>0);
restoreResults();
// Same archive and last-good snapshot as the desktop/mobile TOP 5 and route price pages.
const PRICE_BACKUP_KEY='oilpick-daily-last-good-v1';
let archivePending=null,archiveCache=null,archiveAt=0;
function readBackup(){try{const data=JSON.parse(localStorage.getItem(PRICE_BACKUP_KEY)||'null');return data&&(data.lowest||data.regions)?data:null}catch{return null}}
async function stationArchive(){
 if(archiveCache&&Date.now()-archiveAt<300000)return archiveCache;
 if(!archivePending)archivePending=(async()=>{
  const fallback=readBackup();
  try{
   const res=await fetch(new URL('./data/daily-prices.json',document.baseURI),{cache:'no-cache'});
   if(!res.ok)throw Error('저장 자료 HTTP '+res.status);
   const data=await res.json();
   if(!data.lowest&&!data.regions)throw Error('저장 주유소 자료 형식 오류');
   archiveCache=[data,fallback].filter(Boolean);archiveAt=Date.now();return archiveCache;
  }catch(e){if(fallback)return [fallback];throw e}
 })().finally(()=>{archivePending=null});
 return archivePending;
}
function savedStations(archive,fuel,{x,y,radius,area}={}){
 const sources=Array.isArray(archive)?archive:[archive];
 const found=new Map();
 for(const data of sources){
  const entries=area?[data?.regions?.[area]?.[fuel]]:[data?.lowest?.[fuel],...Object.values(data?.regions||{}).map(r=>r?.[fuel])];
  for(const entry of entries){
   const time=Date.parse(entry?.collectedAt),date=kstDay(entry?.collectedAt);
   if(!validDate(date)||!Number.isFinite(time)||time>Date.now()||!Array.isArray(entry.items))continue;
   for(const row of entry.items){
    if(!validStation(row))continue;
    const price=Number(row.price),sx=Number(row.x),sy=Number(row.y);
    let distanceMeters=null;
    if(!area){
     if(row.coordinateSystem!=='KATEC'||!(sx>=10000&&sx<=1000000&&sy>=10000&&sy<=1000000))continue;
     distanceMeters=Math.hypot(sx-x,sy-y);
    }
    const old=found.get(row.id);
    if(!old||time>old.collectedTime)found.set(row.id,{...row,price,basisDate:date,collectedTime:time,distanceMeters});
   }
  }
 }
 return [...found.values()].filter(row=>area||Number.isFinite(row.distanceMeters)&&row.distanceMeters<=radius);
}
// Original Lovable-style 5 km divided cache lookup: combine existing priced stations,
// never call the upstream Opinet service from the GPS button.
const AROUND_READ='https://oilpick-api.kenter6746060.workers.dev/api/stations/around';
const LEGACY_TILES='oilpick-around-tile-cache-v1';
const savedTileMemo=new Map();
function getDistanceMeter(lat1,lng1,lat2,lng2){
 const dLat=(lat2-lat1)*Math.PI/180,dLng=(lng2-lng1)*Math.PI/180;
 const a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLng/2)**2;
 return Math.round(6371000*2*Math.atan2(Math.sqrt(Math.min(1,Math.max(0,a))),Math.sqrt(Math.max(0,1-a))));
}
function buildNearbyLayout(x,y,radius){
 const points=new Map(),add=(dx,dy)=>{
  const tx=Math.round((x+dx)/250)*250,ty=Math.round((y+dy)/250)*250;
  if(tx<10000||tx>1000000||ty<10000||ty>1000000)return;
  points.set(tx+','+ty,[tx,ty]);
 };
 add(0,0);
 // The supplied ring method leaves geometric gaps. A triangular 8 km
 // lattice covers the requested circle with 5 km tiles (including rounding).
 if(radius>5000){
  const step=8000,h=step*Math.sqrt(3)/2,limit=radius+5000,n=Math.ceil(limit/h);
  for(let q=-n;q<=n;q++)for(let p=-n;p<=n;p++){
   const dx=step*(p+q/2),dy=h*q;
   if(Math.hypot(dx,dy)<=limit+200)add(dx,dy);
  }
 }
 return [...points.values()].sort((a,b)=>Math.hypot(a[0]-x,a[1]-y)-Math.hypot(b[0]-x,b[1]-y));
}
function tileRows(body,fuel){
 const time=Date.parse(body?.fetchedAt);
 if(!Number.isFinite(time)||time>Date.now()||!Array.isArray(body?.items))return [];
 return body.items.flatMap(row=>{
  const date=validDate(row.basisDate)?row.basisDate:kstDay(time);
  if(date!==today()||!validStation(row)||(row.fuel&&row.fuel!==fuel))return [];
  return [{...row,coordinateSystem:row.coordinateSystem||'KATEC',basisDate:date,collectedTime:Number.isFinite(row.collectedTime)?row.collectedTime:time}];
 });
}
function browserSavedTiles(fuel){
 let rows=[];
 try{
  const entries=JSON.parse(localStorage.getItem(LEGACY_TILES)||'{}');
  for(const [key,value] of Object.entries(entries)){if(new URLSearchParams(key).get('fuel')===fuel)rows.push(...tileRows(value.data,fuel))}
 }catch{}
 for(const key of ['oilpick-nearby-results-v1',RESULTS_KEY]){
  try{const saved=JSON.parse(localStorage.getItem(key)||'null');
   if(saved?.fuel===fuel&&Array.isArray(saved.items))for(const row of saved.items){
    if(row.basisDate!==today()||!validStation(row))continue;
    rows.push({...row,coordinateSystem:row.coordinateSystem||'KATEC'});
   }
  }catch{}
 }
 return rows;
}
function combineNearbyRows(rows,position,radius,fuel){
 const unique=new Map();
 for(const row of rows){
  if(!validStation(row)||row.basisDate!==today()||row.coordinateSystem!=='KATEC'||(row.fuel&&row.fuel!==fuel))continue;
  const sx=Number(row.x),sy=Number(row.y);
  if(!(sx>=10000&&sx<=1000000&&sy>=10000&&sy<=1000000))continue;
  const point=stationWgs84(row);if(!point)continue;
  const distanceMeters=getDistanceMeter(position.lat,position.lng,point.lat,point.lng);
  if(distanceMeters>radius)continue;
  const prior=unique.get(row.id),time=Number.isFinite(row.collectedTime)?row.collectedTime:Date.parse(row.basisDate+'T00:00:00+09:00');
  if(!prior||time>prior.collectedTime)unique.set(row.id,{...row,price:Number(row.price),distanceMeters,collectedTime:time});
 }
 return [...unique.values()];
}
async function readSavedTileBatch(centers,fuel){
 const params=new URLSearchParams({centers:centers.map(p=>p.join(',')).join(';'),radius:'5000',fuel,cacheOnly:'1'});
 const key=params.toString(),cached=savedTileMemo.get(key);
 if(cached?.day===today()&&Date.now()-cached.time<180000)return cached.rows;
 try{
  const res=await fetch(AROUND_READ+'/cache-grid?'+key,{cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!res.ok)return [];
  const body=await res.json();
  if(body.saved!==true)return [];
  const rows=tileRows(body,fuel);
  savedTileMemo.set(key,{day:today(),time:Date.now(),rows});
  return rows;
 }catch{return []}
}
async function readSavedLayout(x,y,radius,fuel,token){
 const centers=buildNearbyLayout(x,y,radius),batches=[];
 for(let i=0;i<centers.length;i+=20)batches.push(centers.slice(i,i+20));
 const batchesRows=await Promise.all(batches.map(batch=>token===state.token?readSavedTileBatch(batch,fuel):[]));
 return batchesRows.flat();
}
function showSavedRows(rows,fuel,position,label){
 const order=q('#oilNearbySort')?.value;
 rows.sort((a,b)=>order==='price'||!position?a.price-b.price||((a.distanceMeters??Infinity)-(b.distanceMeters??Infinity)):a.distanceMeters-b.distanceMeters||a.price-b.price);
 state.items=rows;state.fuel=fuel;state.position=position;state.savedAt=new Date().toISOString();state.failed=false;
 state.summary=label+' · '+Math.min(state.items.length,20)+'곳 · 저장 가격';
 saveResults();fillResults();status(state.summary);
}
function status(msg){const el=q('#oilNearbyStatus');if(el)el.textContent=msg}
function coordsToKATEC(lat,lng){if(typeof proj4!=='function')throw Error('위치 좌표 변환 모듈을 사용할 수 없습니다.');return proj4('EPSG:4326',KATEC,[lng,lat])}
// GPS stays WGS84; use NAVER's existing gateway to resolve the displayed location.
// Local projection remains independent of map-provider keys.
const NAVER_GATEWAY='https://oilpick-api.kenter6746060.workers.dev/api/gilmaru/naver/';
const naverAddressCache=new Map();
async function naverPositionAddress(position){
 const coords=position.lng.toFixed(5)+','+position.lat.toFixed(5);
 const hit=naverAddressCache.get(coords);
 if(hit&&Date.now()-hit.time<180000)return hit.address;
 try{
  const res=await fetch(NAVER_GATEWAY+'reverse-geocode?'+new URLSearchParams({coords}),{signal:AbortSignal.timeout(5000),cache:'no-store'});
  if(!res.ok)return '';
  const body=await res.json();
  const address=body.ok&&typeof body.address==='string'?body.address:'';
  if(address)naverAddressCache.set(coords,{address,time:Date.now()});
  return address;
 }catch{return ''}
}
function stationWgs84(station){
 if(station.x==null||station.y==null||typeof proj4!=='function')return null;
 try{const [lng,lat]=proj4(KATEC,'EPSG:4326',[Number(station.x),Number(station.y)]);
  return Number.isFinite(lng)&&Number.isFinite(lat)&&lng>=123&&lng<=133&&lat>=32&&lat<=40?{lat,lng}:null;
 }catch{return null}
}
function naverMapLink(station){return 'https://map.naver.com/p/search/'+encodeURIComponent([station.name,station.address].filter(Boolean).join(' '))}
function naverRouteLink(station){
 const p=stationWgs84(station);if(!p)return '';
 return 'nmap://route/car?'+new URLSearchParams({dlat:p.lat.toFixed(6),dlng:p.lng.toFixed(6),dname:station.name||'주유소',appname:location.origin});
}
function openNaverRoute(event,station){
 const uri=naverRouteLink(station);
 if(!uri||!(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent||'')))return;
 event.preventDefault();
 let hidden=false;
 const onHidden=()=>{if(document.hidden)hidden=true};
 document.addEventListener('visibilitychange',onHidden);
 window.setTimeout(()=>{document.removeEventListener('visibilitychange',onHidden);if(!hidden&&!document.hidden)window.location.href=naverMapLink(station)},1500);
 window.location.href=uri;
}
function fillResults(){const root=q('#oilNearbyResults');if(!root)return;root.replaceChildren();if(state.fuel!==selectedFuel()){root.classList.add('oil-nearby-is-empty');root.textContent='선택한 유종으로 검색하면 실제 가격을 표시합니다.';return}root.classList.toggle('oil-nearby-is-empty',!state.items.length);if(!state.items.length){root.textContent=state.failed?'저장 자료에서 해당 반경의 주유소를 찾지 못했습니다.':'조회 조건에 맞는 주유소가 없습니다. 반경을 확대하거나 지역별 검색을 이용하세요.';return}const ordered=[...state.items].sort((a,b)=>q('#oilNearbySort')?.value==='price'?(Number(a.price)-Number(b.price))||((a.distanceMeters??Infinity)-(b.distanceMeters??Infinity)):((a.distanceMeters??Infinity)-(b.distanceMeters??Infinity))||(Number(a.price)-Number(b.price))).slice(0,20);for(const [i,station] of ordered.entries()){const article=document.createElement('article');article.className='oil-nearby-card';const title=document.createElement('strong');title.textContent=(i+1)+'. '+(station.name||'주유소');const price=document.createElement('div');price.className='oil-nearby-price';price.textContent=fmt(station.price)+'원/L';const desc=document.createElement('div');desc.className='sub';desc.textContent=(station.distanceMeters!==null&&station.distanceMeters!==undefined?'기준점 거리 '+fmt(station.distanceMeters)+'m · ':'')+(station.brand||'상표 미상')+' · 가격 기준 '+(station.basisDate||'확인 불가');const link=document.createElement('a');link.className='iconbtn';link.href=naverMapLink(station);link.target='_blank';link.rel='noopener noreferrer';link.textContent='지도 보기';const direct=document.createElement('a');direct.className='iconbtn';direct.style.marginLeft='7px';direct.href=naverMapLink(station);direct.addEventListener('click',event=>openNaverRoute(event,station));direct.target='_blank';direct.rel='noopener noreferrer';direct.textContent='길찾기';article.append(title,price,desc,link,direct);root.append(article)}}
async function lookup(){const fuel=requireFuel();if(!fuel)return;const token=++state.token,button=q('#oilNearbyGps');if(!button)return;if(!navigator.geolocation){status('브라우저에서 GPS를 지원하지 않습니다.');return}button.disabled=true;status('GPS 위치 권한을 요청합니다…');try{
const position=await (async()=>{if(!window.isSecureContext)throw Error('GPS 위치 검색은 HTTPS 사이트에서만 실행됩니다.');const options=[{enableHighAccuracy:true,timeout:12000,maximumAge:30000},{enableHighAccuracy:false,timeout:15000,maximumAge:60000}];let error;for(const option of options){try{return await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,option))}catch(e){error=e;if(e.code===1)break}}throw error})();
if(token!==state.token)return;
const newPosition={lat:position.coords.latitude,lng:position.coords.longitude};
const [x,y]=coordsToKATEC(newPosition.lat,newPosition.lng);
// Resolve the address concurrently; location lookup never controls fuel price availability.
const naverAddress=naverPositionAddress(newPosition);
const wantedRadius=Number(q('#oilNearbyRadius')?.value)||DEFAULT_RADIUS;
saveSearchSettings();
status('저장된 전국·지역 주유소 가격 검색 중…');
let rows=[],reason='';
try{rows=savedStations(await stationArchive(),fuel,{x,y,radius:wantedRadius})}catch(e){reason=e.message}
rows.push(...browserSavedTiles(fuel));
if(token!==state.token)return;
rows.push(...await readSavedLayout(x,y,wantedRadius,fuel,token));
rows=combineNearbyRows(rows,newPosition,wantedRadius,fuel);
const address=await naverAddress;
if(token!==state.token)return;
if(address)newPosition.address=address;
if(rows.length){showSavedRows(rows,fuel,newPosition,'GPS 반경 '+wantedRadius/1000+'km'+(address?' · '+address:''));}
else{
 state.failed=true;state.items=[];state.summary='';state.savedAt=null;state.fuel=fuel;fillResults();
 status('반경 '+wantedRadius/1000+'km · 저장 자료 '+(reason?'조회 실패':'검색 결과 없음')+(address?' · '+address:''));
}

}catch(e){if(token===state.token)status(e.code===1?'GPS 권한이 거부되었습니다. 휴대폰 위치 서비스와 브라우저 사이트 위치 권한을 허용하거나 아래 지역 검색을 이용하세요.':e.code===2?'현재 위치를 확인할 수 없습니다.':e.code===3?'GPS 조회 시간이 초과됐습니다. 지역별 검색을 이용할 수 있습니다.':e.message)}finally{if(button.isConnected)button.disabled=false}}

const MOBILE_AREAS=[['01','서울'],['02','경기'],['03','강원'],['04','충북'],['05','충남'],['06','전북'],['20','광주·전남'],['08','경북'],['09','경남'],['10','부산'],['11','제주'],['14','대구'],['15','인천'],['17','대전'],['18','울산'],['19','세종']];
function ensureManualArea(){
 const bar=q('.oil-nearby-toolbar');if(!bar||q('#oilMobileArea'))return;
 const section=document.createElement('div');section.className='oil-manual-area';
 const row=document.createElement('div');row.className='oil-manual-row';
 const caption=document.createElement('span');caption.className='oil-manual-caption';caption.textContent='GPS가 안 될 때';
 const select=document.createElement('select');select.id='oilMobileArea';select.setAttribute('aria-label','GPS 없이 검색할 지역');
 select.add(new Option('지역 선택',''));
 for(const [id,name] of MOBILE_AREAS)select.add(new Option(name,id));
 row.append(caption,select);
 const btn=document.createElement('button');btn.type='button';btn.id='oilMobileAreaSearch';btn.className='iconbtn';btn.textContent='지역 최저가 검색';
 section.append(row,btn);bar.after(section);btn.onclick=searchArea;
 btn.disabled=!selectedFuel();
}
async function searchArea(){
 const code=q('#oilMobileArea')?.value;if(!code){status('검색할 지역을 선택하세요.');return}
 const fuel=requireFuel();if(!fuel)return;
 const token=++state.token,btn=q('#oilMobileAreaSearch');btn.disabled=true;status('지역별 오피넷 실제 최저가 검색 중…');
 try{
  const rows=savedStations(await stationArchive(),fuel,{area:code});
  if(token!==state.token)return;
  if(!rows.length){state.items=[];state.summary='';state.savedAt=null;state.fuel=fuel;state.failed=false;fillResults();status('선택 지역의 저장 주유소 가격 없음.');return;}
  showSavedRows(rows,fuel,null,(MOBILE_AREAS.find(row=>row[0]===code)?.[1]||'선택 지역')+' 지역 최저가');

 }catch(e){if(token===state.token)status('지역 검색 실패: '+e.message)}
 finally{if(btn.isConnected)btn.disabled=false}
}
window.oilNearbyMount=()=>{
 const radius=q('#oilNearbyRadius'),sort=q('#oilNearbySort'),fuelInput=q('#oilNearbyFuel');
 const preferences=readSearchSettings();
 if(radius)radius.value=String(preferences.radius);
 if(sort)sort.value=preferences.sort; // Switch distance/price instantly on existing saved results.
 if(fuelInput)fuelInput.value=preferences.fuel;
 const button=q('#oilNearbyGps');if(!button)return;
 if(!button.dataset.bound){
  button.dataset.bound='1';button.onclick=lookup;ensureManualArea();
  if(fuelInput)fuelInput.onchange=()=>{
   state.token++;saveSearchSettings();
   button.disabled=!selectedFuel();
   const areaButton=q('#oilMobileAreaSearch');if(areaButton)areaButton.disabled=!selectedFuel();
   fillResults();
   status(selectedFuel()?'선택 유종: '+FUEL_LABELS[selectedFuel()]+' · GPS 또는 지역 검색을 실행하세요.':'휘발유·경유 등 유종을 먼저 선택하세요.');
  };
  if(radius)radius.onchange=()=>{saveSearchSettings();status('검색 반경이 '+Number(radius.value)/1000+'km로 변경되었습니다. 기존 목록은 유지됩니다. 새 조건으로 검색하려면 「내 위치로 주변 주유소 검색」을 누르세요.')};
  if(sort)sort.onchange=()=>{saveSearchSettings();fillResults();status((state.summary||'저장된 검색 결과')+' · '+(sort.value==='price'?'가격순':'거리순')+' 정렬 · API 추가 호출 없음')};
 }
 button.disabled=!selectedFuel();
 const areaButton=q('#oilMobileAreaSearch');if(areaButton)areaButton.disabled=!selectedFuel();
 fillResults();
 if(state.items.length&&state.fuel===selectedFuel())status(state.summary+(state.savedAt?' · 저장 시각 '+new Date(state.savedAt).toLocaleString('ko-KR'):'')+' · 저장 결과 유지');
};
if(q('#oilNearbyGps'))window.oilNearbyMount();
})();
