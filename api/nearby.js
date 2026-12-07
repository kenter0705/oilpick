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
restoreResults();
const SETTINGS_KEY='oilpick-nearby-search-v3';
const FUEL_LABELS={gasoline:'휘발유',diesel:'경유',premium:'고급휘발유',kerosene:'실내등유',lpg:'자동차 LPG'};
const selectedFuel=()=>q('#oilNearbyFuel')?.value||'';
function requireFuel(){const fuel=selectedFuel();if(FUEL_LABELS[fuel])return fuel;status('유종을 먼저 선택하세요. 휘발유·경유 등 선택 후 GPS 또는 지역 검색을 이용할 수 있습니다.');q('#oilNearbyFuel')?.focus();return null;}
const DEFAULT_RADIUS=15000;
function readSearchSettings(){
 try{
  const saved=JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}');
  return {radius:[5000,10000,15000,20000,25000,30000].includes(Number(saved.radius))?Number(saved.radius):DEFAULT_RADIUS,sort:saved.sort==='1'?'1':'2',fuel:FUEL_LABELS[saved.fuel]?saved.fuel:''};
 }catch{return {radius:DEFAULT_RADIUS,sort:'2',fuel:''}}
}
function saveSearchSettings(){
 try{localStorage.setItem(SETTINGS_KEY,JSON.stringify({radius:Number(q('#oilNearbyRadius')?.value)||DEFAULT_RADIUS,sort:q('#oilNearbySort')?.value||'2',fuel:selectedFuel()}))}catch{}
}
const queryCache=new Map();
const AROUND_STORAGE='oilpick-around-tile-cache-v1';
const AROUND_TTL=6*60*60*1000;
try{
 const saved=JSON.parse(localStorage.getItem(AROUND_STORAGE)||'{}');
 for(const [k,v] of Object.entries(saved)){
  if(v&&Array.isArray(v.data?.items)&&Date.now()-v.timestamp<AROUND_TTL)queryCache.set(k,v);
 }
}catch{}
function saveTiles(){
 try{
  const valid=[...queryCache.entries()].filter(([,v])=>Date.now()-v.timestamp<AROUND_TTL).slice(-80);
  localStorage.setItem(AROUND_STORAGE,JSON.stringify(Object.fromEntries(valid)));
 }catch{}
}
async function cachedAround(params){
 // Coarsen tile coordinates to 250m; repeated nearby GPS searches share one cached tile.
 const query=new URLSearchParams(params);
 for(const axis of ['x','y'])query.set(axis,String(Math.round(Number(query.get(axis))/250)*250));
 const key=query.toString(),cached=queryCache.get(key);
 if(cached&&Date.now()-cached.timestamp<AROUND_TTL)return cached.data;
 const response=await fetch(API+'/api/stations/around?'+query);
 const body=await response.json();
 if(!response.ok)throw Error(body.message||body.error||'조회 실패');
 queryCache.set(key,{timestamp:Date.now(),data:body});
 saveTiles();
 return body;
}
function status(msg){const el=q('#oilNearbyStatus');if(el)el.textContent=msg}
function coordsToKATEC(lat,lng){if(typeof proj4!=='function')throw Error('위치 좌표 변환 모듈을 사용할 수 없습니다.');return proj4('EPSG:4326',KATEC,[lng,lat])}
function kakaoSearch(station,route=false){const name=String(station.name||'주유소');if(station.x!=null&&station.y!=null&&typeof proj4==='function'){try{const [lng,lat]=proj4(KATEC,'EPSG:4326',[Number(station.x),Number(station.y)]);if(lng>=123&&lng<=133&&lat>=32&&lat<=40)return 'https://map.kakao.com/link/'+(route?'to':'map')+'/'+encodeURIComponent(name)+','+lat.toFixed(6)+','+lng.toFixed(6)}catch{}}const term=[name,station.address].filter(Boolean).join(' ');return 'https://map.kakao.com/?q='+encodeURIComponent(term)}
function fillResults(){const root=q('#oilNearbyResults');if(!root)return;root.replaceChildren();if(state.fuel!==selectedFuel()){root.classList.add('oil-nearby-is-empty');root.textContent='선택한 유종으로 검색하면 실제 가격을 표시합니다.';return}root.classList.toggle('oil-nearby-is-empty',!state.items.length);if(!state.items.length){root.textContent=state.failed?'오피넷 가격 서버에서 주유소 정보를 가져오지 못했습니다. 위의 지역 선택으로 다시 검색하거나 잠시 후 재시도하세요.':'조회 조건에 맞는 주유소가 없습니다. 반경을 확대하거나 지역별 검색을 이용하세요.';return}for(const [i,station] of state.items.entries()){const article=document.createElement('article');article.className='oil-nearby-card';const title=document.createElement('strong');title.textContent=(i+1)+'. '+(station.name||'주유소');const price=document.createElement('div');price.className='oil-nearby-price';price.textContent=fmt(station.price)+'원/L';const desc=document.createElement('div');desc.className='sub';desc.textContent=(station.distanceMeters!==null&&station.distanceMeters!==undefined?'기준점 거리 '+fmt(station.distanceMeters)+'m · ':'')+(station.brand||'상표 미상');const link=document.createElement('a');link.className='iconbtn';link.href=kakaoSearch(station);link.target='_blank';link.rel='noopener noreferrer';link.textContent='지도 보기';const direct=document.createElement('a');direct.className='iconbtn';direct.style.marginLeft='7px';direct.href=kakaoSearch(station,true);direct.target='_blank';direct.rel='noopener noreferrer';direct.textContent='길찾기';article.append(title,price,desc,link,direct);root.append(article)}}
async function lookup(){const fuel=requireFuel();if(!fuel)return;const token=++state.token,button=q('#oilNearbyGps');if(!button)return;if(!navigator.geolocation){status('브라우저에서 GPS를 지원하지 않습니다.');return}button.disabled=true;status('GPS 위치 권한을 요청합니다…');try{
const position=await (async()=>{if(!window.isSecureContext)throw Error('GPS 위치 검색은 HTTPS 사이트에서만 실행됩니다.');const options=[{enableHighAccuracy:true,timeout:12000,maximumAge:30000},{enableHighAccuracy:false,timeout:15000,maximumAge:60000}];let error;for(const option of options){try{return await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,option))}catch(e){error=e;if(e.code===1)break}}throw error})();
if(token!==state.token)return;
const newPosition={lat:position.coords.latitude,lng:position.coords.longitude};
const [x,y]=coordsToKATEC(newPosition.lat,newPosition.lng);
const wantedRadius=Number(q('#oilNearbyRadius')?.value)||DEFAULT_RADIUS,sort=q('#oilNearbySort')?.value||'2';
saveSearchSettings();
const centers=[[x,y]];
// Opinet limits one aroundAll.do call to 5 km. Cover the requested 10 km
// circle with one central tile and eight outer tiles. Larger ranges use a
// limited sample rather than claiming exhaustive search.
if(wantedRadius===10000){
 for(let k=0;k<8;k++){const a=k*Math.PI/4;centers.push([x+Math.cos(a)*7500,y+Math.sin(a)*7500])}
}else if(wantedRadius>5000){
 const offset=Math.max(1000,wantedRadius-3500);
 for(let k=0;k<6;k++){const a=k*Math.PI/3;centers.push([x+Math.cos(a)*offset,y+Math.sin(a)*offset])}
}
const unique=new Map();let succeeded=0,failed=0;const failureReasons=[];
for(let i=0;i<centers.length;i++){
 if(token!==state.token)return;
 status('오피넷 실제 가격 검색 중 · '+(i+1)+'/'+centers.length+'개 검색 지점');
 const c=centers[i],params=new URLSearchParams({x:String(c[0]),y:String(c[1]),radius:'5000',sort,fuel});
 try{
  const body=await cachedAround(params);
  succeeded++;
  for(const item of body.items||[]){
   if(item.x===null||item.y===null||!Number.isFinite(Number(item.x))||!Number.isFinite(Number(item.y)))continue;
   const meters=Math.hypot(Number(item.x)-x,Number(item.y)-y);
   if(meters>wantedRadius)continue;
   const key=item.id||String(item.name)+'-'+item.x+'-'+item.y;
   const existing=unique.get(key);
   if(!existing||Number(item.price)<Number(existing.price))unique.set(key,{...item,distanceMeters:meters});
  }
 }catch(e){failed++;failureReasons.push(String(e.message||'네트워크 오류'))}
}
if(token!==state.token)return;
const freshItems=[...unique.values()].sort((a,b)=>(a.distanceMeters-b.distanceMeters)||(Number(a.price)-Number(b.price))).slice(0,20);
state.failed=succeeded===0;
if(freshItems.length){
 state.items=freshItems;state.fuel=fuel;state.position=newPosition;state.savedAt=new Date().toISOString();
 state.summary='오피넷 실제 주유소 '+state.items.length+'곳 · 반경 '+wantedRadius/1000+'km · '+succeeded+'/'+centers.length+'개 지점 조회'+(wantedRadius>5000?' · 표본 검색이며 일부 주유소가 빠질 수 있습니다.':'')+(failed?' · '+failed+'개 지점 조회 실패':'');
 saveResults();fillResults();
}else if(!state.items.length){fillResults()}
const partial=wantedRadius>10000;
if(state.failed){
 const reason=[...new Set(failureReasons)].join(' / ').slice(0,240);
 status('새 조회 실패 ('+failed+'/'+centers.length+'건) · 기존 목록 유지 · '+reason);
}else{
 status(freshItems.length?state.summary:'새 조건에서 결과를 찾지 못했습니다. 이전 검색 목록은 그대로 유지됩니다.');
}

}catch(e){if(token===state.token)status(e.code===1?'GPS 권한이 거부되었습니다. 휴대폰 위치 서비스와 브라우저 사이트 위치 권한을 허용하거나 아래 지역 검색을 이용하세요.':e.code===2?'현재 위치를 확인할 수 없습니다.':e.code===3?'GPS 조회 시간이 초과됐습니다. 지역별 검색을 이용할 수 있습니다.':e.message)}finally{if(button.isConnected)button.disabled=false}}

const MOBILE_AREAS=[['01','서울'],['02','경기'],['03','강원'],['04','충북'],['05','충남'],['06','전북'],['20','광주·전남'],['08','경북'],['09','경남'],['10','부산'],['11','제주'],['14','대구'],['15','인천'],['17','대전'],['18','울산'],['19','세종']];
function ensureManualArea(){
 const bar=q('.oil-nearby-toolbar');if(!bar||q('#oilMobileArea'))return;
 const section=document.createElement('div');section.className='oil-manual-area';
 const label=document.createElement('label');label.textContent='GPS가 안 될 때 ';
 const select=document.createElement('select');select.id='oilMobileArea';select.setAttribute('aria-label','검색 시도');
 select.add(new Option('지역 선택',''));for(const [id,name] of MOBILE_AREAS)select.add(new Option(name,id));
 label.append(select);const btn=document.createElement('button');btn.type='button';btn.id='oilMobileAreaSearch';btn.className='iconbtn';btn.textContent='지역 최저가 검색';section.append(label,btn);bar.after(section);btn.onclick=searchArea;
 const st=document.createElement('style');st.textContent='.oil-manual-area{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0 12px}.oil-manual-area label{display:flex;gap:7px;align-items:center;font-size:12px;color:#627565}.oil-manual-area select{min-height:40px;border:1px solid #dae8df;border-radius:9px;background:white;padding:6px 12px}.oil-nearby-card a.iconbtn{display:inline-block;margin-top:7px}@media(max-width:740px){.oil-manual-area{display:grid;grid-template-columns:1fr}.oil-manual-area label,.oil-manual-area select,.oil-manual-area button{width:100%;min-height:44px}.oil-nearby-card a.iconbtn{min-height:42px;padding:9px 12px}}';document.head.append(st)
}
async function searchArea(){
 const code=q('#oilMobileArea')?.value;if(!code){status('검색할 지역을 선택하세요.');return}
 const fuel=requireFuel();if(!fuel)return;
 const token=++state.token,btn=q('#oilMobileAreaSearch');btn.disabled=true;status('지역별 오피넷 실제 최저가 검색 중…');
 try{
  const params=new URLSearchParams({area:code,cnt:'20',fuel});
  const response=await fetch(API+'/api/prices/lowest?'+params),body=await response.json();
  if(!response.ok)throw Error(body.message||body.error||'오피넷 조회 오류');
  if(token!==state.token)return;
  state.failed=false;state.fuel=fuel;state.items=(body.items||[]).filter(item=>item.price!==null&&Number.isFinite(Number(item.price))).slice(0,20);
  state.position=null;state.savedAt=new Date().toISOString();state.summary=(MOBILE_AREAS.find(row=>row[0]===code)?.[1]||'선택 지역')+' 지역 최저가 '+state.items.length+'곳 · 지역별 검색 결과';saveResults();fillResults();
  const label=MOBILE_AREAS.find(row=>row[0]===code)?.[1]||'선택 지역';
  status(label+' 지역 최저가 '+state.items.length+'곳 조회 · GPS를 이용하지 않는 지역별 검색 결과입니다.');
 }catch(e){if(token===state.token)status('지역 검색 실패: '+e.message)}
 finally{if(btn.isConnected)btn.disabled=false}
}
window.oilNearbyMount=()=>{
 const radius=q('#oilNearbyRadius'),sort=q('#oilNearbySort'),fuelInput=q('#oilNearbyFuel');
 const preferences=readSearchSettings();
 if(radius)radius.value=String(preferences.radius);
 if(sort)sort.value='2'; // Always present nearest stations first.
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
  if(sort)sort.onchange=()=>{sort.value='2';saveSearchSettings()};
 }
 button.disabled=!selectedFuel();
 const areaButton=q('#oilMobileAreaSearch');if(areaButton)areaButton.disabled=!selectedFuel();
 fillResults();
 if(state.items.length&&state.fuel===selectedFuel())status(state.summary+(state.savedAt?' · 저장 시각 '+new Date(state.savedAt).toLocaleString('ko-KR'):'')+' · 저장 결과 유지');
};
if(q('#oilNearbyGps'))window.oilNearbyMount();
})();