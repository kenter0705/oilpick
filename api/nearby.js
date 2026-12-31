/* OILPICK nearby: GPS -> Opinet API -> simple Kakao Map links (no Kakao SDK or key). */
(()=>{'use strict';
const API='https://oilpick-api.kenter6746060.workers.dev';
const KATEC='+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs';
const FUELS={'휘발유':'gasoline','경유':'diesel','고급휘발유':'premium','실내등유':'kerosene','자동차LPG':'lpg'};
const q=s=>document.querySelector(s),fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:0});
const state={position:null,items:[],token:0,failed:false,summary:'',savedAt:null,fuel:''};
const RESULTS_KEY='oilpick-nearby-results-v1';
function restoreResults(){
 try{
  const saved=JSON.parse(localStorage.getItem(RESULTS_KEY)||'null');
  if(saved&&Array.isArray(saved.items)&&saved.items.length&&saved.items.length<=20&&Object.values(FUELS).includes(saved.fuel)){
   if(!saved.items.every(row=>[today(),yesterday()].includes(row.basisDate)))return;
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
const queryCache=new Map();
const AROUND_STORAGE='oilpick-around-tile-cache-v1';
const dateFormatter=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const kstDay=value=>value&&Number.isFinite(new Date(value).getTime())?dateFormatter.format(new Date(value)):'';
const today=()=>kstDay(Date.now());
const yesterday=()=>kstDay(Date.now()-86400000);
const basisDay=body=>kstDay(body?.fetchedAt);
const recent=body=>[today(),yesterday()].includes(basisDay(body));
restoreResults();
try{
 const saved=JSON.parse(localStorage.getItem(AROUND_STORAGE)||'{}');
 for(const [k,v] of Object.entries(saved)){
  if(v&&Array.isArray(v.data?.items)&&recent(v.data))queryCache.set(k,v);
 }
}catch{}
function saveTiles(){
 try{
  const valid=[...queryCache.entries()].filter(([,v])=>recent(v.data)).slice(-80);
  localStorage.setItem(AROUND_STORAGE,JSON.stringify(Object.fromEntries(valid)));
 }catch{}
}
async function cachedAround(params,allowUpstream){
 // Coarsen tile coordinates to 250m; repeated nearby GPS searches share one cached tile.
 const query=new URLSearchParams(params);
 for(const axis of ['x','y'])query.set(axis,String(Math.round(Number(query.get(axis))/250)*250));
 const key=query.toString(),cached=queryCache.get(key);
 if(cached&&basisDay(cached.data)===today())return {body:cached.data};
 const previous=cached&&basisDay(cached.data)===yesterday()?cached.data:null;
 if(!allowUpstream)return {body:previous};
 try{
  const response=await fetch(API+'/api/stations/around?'+query);
  if(response.status===429)return {body:previous,limited:true,error:'오피넷 일일 호출 한도 도달'};
  const body=await response.json();
  if(body.reason==='OPINET_DAILY_BUDGET'||body.error==='OPINET_DAILY_BUDGET')return {body:previous,limited:true,error:'오피넷 일일 호출 한도 도달'};
  if(!response.ok||!body.items?.length)return {body:previous,error:body.message||body.error||'조회 결과 없음'};
  if(!recent(body))return {body:previous,error:'조회 기준일을 확인할 수 없습니다.'};
  queryCache.set(key,{timestamp:Date.now(),data:body});
  saveTiles();
  return {body};
 }catch(e){return {body:previous,error:e.message||'네트워크 오류'};}
}
// Read the already collected regional and national station archive once.
// No Opinet requests are made by this browser path. Never invent a price.
let archivePending=null,archiveCache=null,archiveAt=0;
async function stationArchive(){
 if(archiveCache&&Date.now()-archiveAt<300000)return archiveCache;
 if(!archivePending)archivePending=(async()=>{
  const res=await fetch(new URL('./data/daily-prices.json',document.baseURI),{cache:'no-cache'});
  if(!res.ok)throw Error('저장 자료 HTTP '+res.status);
  const data=await res.json();
  if(!data.lowest||!data.regions)throw Error('저장 주유소 자료 형식 오류');
  archiveCache=data;archiveAt=Date.now();return data;
 })().finally(()=>{archivePending=null});
 return archivePending;
}
function savedStations(archive,fuel,{x,y,radius,area}={}){
 const entries=area?[archive.regions?.[area]?.[fuel]]:[archive.lowest?.[fuel],...Object.values(archive.regions||{}).map(r=>r?.[fuel])];
 const found=new Map();
 for(const entry of entries){
  const date=kstDay(entry?.collectedAt);
  if(![today(),yesterday()].includes(date)||!Array.isArray(entry.items))continue;
  for(const row of entry.items){
   const price=Number(row.price),sx=Number(row.x),sy=Number(row.y);
   if(!row.id||!row.name||row.price==null||!(price>0)||!Number.isFinite(price))continue;
   let distanceMeters=null;
   if(!area){
    if(row.coordinateSystem!=='KATEC'||!(sx>=10000&&sx<=1000000&&sy>=10000&&sy<=1000000))continue;
    distanceMeters=Math.hypot(sx-x,sy-y);if(distanceMeters>radius)continue;
   }
   const old=found.get(row.id);
   if(!old||date>old.basisDate)found.set(row.id,{...row,price,basisDate:date,distanceMeters});
  }
 }
 const rows=[...found.values()];
 const recentRows=rows.filter(row=>[today(),yesterday()].includes(row.basisDate));
 return recentRows;
}
function showSavedRows(rows,fuel,position,label){
 const order=q('#oilNearbySort')?.value;
 rows.sort((a,b)=>order==='price'||!position?a.price-b.price||((a.distanceMeters??Infinity)-(b.distanceMeters??Infinity)):a.distanceMeters-b.distanceMeters||a.price-b.price);
 state.items=rows.slice(0,20);state.fuel=fuel;state.position=position;state.savedAt=new Date().toISOString();state.failed=false;
 const dates=[...new Set(state.items.map(r=>r.basisDate))].sort().reverse();
 state.summary=label+' · '+state.items.length+'곳 · 자료 기준일 '+dates.join(' / ')+' · 오피넷 개별 주유소 저장 가격';
 saveResults();fillResults();status(state.summary);
}
function status(msg){const el=q('#oilNearbyStatus');if(el)el.textContent=msg}
function coordsToKATEC(lat,lng){if(typeof proj4!=='function')throw Error('위치 좌표 변환 모듈을 사용할 수 없습니다.');return proj4('EPSG:4326',KATEC,[lng,lat])}
function kakaoSearch(station,route=false){const name=String(station.name||'주유소');if(station.x!=null&&station.y!=null&&typeof proj4==='function'){try{const [lng,lat]=proj4(KATEC,'EPSG:4326',[Number(station.x),Number(station.y)]);if(lng>=123&&lng<=133&&lat>=32&&lat<=40)return 'https://map.kakao.com/link/'+(route?'to':'map')+'/'+encodeURIComponent(name)+','+lat.toFixed(6)+','+lng.toFixed(6)}catch{}}const term=[name,station.address].filter(Boolean).join(' ');return 'https://map.kakao.com/?q='+encodeURIComponent(term)}
function fillResults(){const root=q('#oilNearbyResults');if(!root)return;root.replaceChildren();if(state.items.some(row=>![today(),yesterday()].includes(row.basisDate))){state.items=[];state.summary='';state.savedAt=null;}if(state.fuel!==selectedFuel()){root.classList.add('oil-nearby-is-empty');root.textContent='선택한 유종으로 검색하면 실제 가격을 표시합니다.';return}root.classList.toggle('oil-nearby-is-empty',!state.items.length);if(!state.items.length){root.textContent=state.failed?'주유소별 최신 가격이 제공되지 않았습니다.':'조회 조건에 맞는 주유소가 없습니다. 반경을 확대하거나 지역별 검색을 이용하세요.';return}const ordered=[...state.items].sort((a,b)=>q('#oilNearbySort')?.value==='price'?(Number(a.price)-Number(b.price))||((a.distanceMeters??Infinity)-(b.distanceMeters??Infinity)):((a.distanceMeters??Infinity)-(b.distanceMeters??Infinity))||(Number(a.price)-Number(b.price)));for(const [i,station] of ordered.entries()){const article=document.createElement('article');article.className='oil-nearby-card';const title=document.createElement('strong');title.textContent=(i+1)+'. '+(station.name||'주유소');const price=document.createElement('div');price.className='oil-nearby-price';price.textContent=fmt(station.price)+'원/L';const desc=document.createElement('div');desc.className='sub';desc.textContent=(station.distanceMeters!==null&&station.distanceMeters!==undefined?'기준점 거리 '+fmt(station.distanceMeters)+'m · ':'')+(station.brand||'상표 미상')+' · 조회 기준일 '+(station.basisDate||'확인 불가')+(![today(),yesterday()].includes(station.basisDate)?' · 과거 가격':'');const link=document.createElement('a');link.className='iconbtn';link.href=kakaoSearch(station);link.target='_blank';link.rel='noopener noreferrer';link.textContent='지도 보기';const direct=document.createElement('a');direct.className='iconbtn';direct.style.marginLeft='7px';direct.href=kakaoSearch(station,true);direct.target='_blank';direct.rel='noopener noreferrer';direct.textContent='길찾기';article.append(title,price,desc,link,direct);root.append(article)}}
async function lookup(){const fuel=requireFuel();if(!fuel)return;const token=++state.token,button=q('#oilNearbyGps');if(!button)return;if(!navigator.geolocation){status('브라우저에서 GPS를 지원하지 않습니다.');return}button.disabled=true;status('GPS 위치 권한을 요청합니다…');try{
const position=await (async()=>{if(!window.isSecureContext)throw Error('GPS 위치 검색은 HTTPS 사이트에서만 실행됩니다.');const options=[{enableHighAccuracy:true,timeout:12000,maximumAge:30000},{enableHighAccuracy:false,timeout:15000,maximumAge:60000}];let error;for(const option of options){try{return await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,option))}catch(e){error=e;if(e.code===1)break}}throw error})();
if(token!==state.token)return;
const newPosition={lat:position.coords.latitude,lng:position.coords.longitude};
const [x,y]=coordsToKATEC(newPosition.lat,newPosition.lng);
const wantedRadius=Number(q('#oilNearbyRadius')?.value)||DEFAULT_RADIUS,sort='2'; // Provider distance order; UI price sort is local and free.
saveSearchSettings();
status('저장된 전국·지역 주유소 가격 검색 중…');
let rows=[],reason='';
try{rows=savedStations(await stationArchive(),fuel,{x,y,radius:wantedRadius})}catch(e){reason=e.message}
if(token!==state.token)return;
// A single cache-only Worker lookup may provide a newer stored GPS result.
if(!rows.some(r=>[today(),yesterday()].includes(r.basisDate))){
 const result=await cachedAround(new URLSearchParams({x:String(x),y:String(y),radius:String(wantedRadius),sort,fuel}),true);
 if(token!==state.token)return;
 if(result.body){
  const date=basisDay(result.body);
  const fresh=(result.body.items||[]).filter(r=>r.x!=null&&r.y!=null&&Number(r.price)>0&&Math.hypot(Number(r.x)-x,Number(r.y)-y)<=wantedRadius).map(r=>({...r,basisDate:date,distanceMeters:Math.hypot(Number(r.x)-x,Number(r.y)-y)}));
  if(fresh.length)rows=fresh;
 }
}
if(rows.length){showSavedRows(rows,fuel,newPosition,'GPS 반경 '+wantedRadius/1000+'km');}
else{
 state.failed=true;state.items=[];state.summary='';state.savedAt=null;state.fuel=fuel;fillResults();
 status('반경 '+wantedRadius/1000+'km: 당일·전일 주유소별 가격 없음.');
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
  if(!rows.length){state.items=[];state.summary='';state.savedAt=null;state.fuel=fuel;state.failed=false;fillResults();status('선택 지역의 당일·전일 주유소별 가격 없음.');return;}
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
