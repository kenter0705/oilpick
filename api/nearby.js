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
   if(!saved.items.every(row=>validDate(row.basisDate)&&validStation(row)))return;
   state.items=saved.items;state.fuel=saved.fuel;state.position=saved.position||null;
   state.summary=String(saved.summary||'저장된 주변 주유소 검색 결과').replace(/오늘 러브블 (?:실제|수집) 가격/,saved.items.every(row=>row.observedDate===today())?'오늘 러브블 수집 가격':'이전 러브블 저장 가격');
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
const SETTINGS_KEY='oilpick-nearby-search-v4';
const FUEL_LABELS={gasoline:'휘발유',diesel:'경유',premium:'고급휘발유',kerosene:'실내등유',lpg:'자동차 LPG'};
const selectedFuel=()=>q('#oilNearbyFuel')?.value||'';
function requireFuel(){const fuel=selectedFuel();if(FUEL_LABELS[fuel])return fuel;status('유종을 먼저 선택하세요. 휘발유·경유 등 선택 후 GPS 또는 지역 검색을 이용할 수 있습니다.');q('#oilNearbyFuel')?.focus();return null;}
const DEFAULT_RADIUS=30000;
const MAX_STATIONS=20;
function readSearchSettings(){
 try{
  const saved=JSON.parse(localStorage.getItem(SETTINGS_KEY)||'{}');
  return {radius:[5000,10000,15000,20000,25000,30000].includes(Number(saved.radius))?Number(saved.radius):DEFAULT_RADIUS,sort:saved.sort==='price'?'price':'distance',fuel:FUEL_LABELS[saved.fuel]?saved.fuel:'gasoline'};
 }catch{return {radius:DEFAULT_RADIUS,sort:'distance',fuel:'gasoline'}}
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
const LEGACY_TILES='oilpick-around-tile-cache-v1';
function getDistanceMeter(lat1,lng1,lat2,lng2){
 const dLat=(lat2-lat1)*Math.PI/180,dLng=(lng2-lng1)*Math.PI/180;
 const a=Math.sin(dLat/2)**2+Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLng/2)**2;
 return Math.round(6371000*2*Math.atan2(Math.sqrt(Math.min(1,Math.max(0,a))),Math.sqrt(Math.max(0,1-a))));
}
function tileRows(body,fuel){
 const time=Date.parse(body?.fetchedAt);
 if(!Number.isFinite(time)||time>Date.now()||!Array.isArray(body?.items))return [];
 return body.items.flatMap(row=>{
  const date=validDate(row.basisDate)?row.basisDate:kstDay(time);
  if(!validDate(date)||!validStation(row)||(row.fuel&&row.fuel!==fuel))return [];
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
    if(!validDate(row.basisDate)||!validStation(row))continue;
    rows.push({...row,coordinateSystem:row.coordinateSystem||'KATEC'});
   }
  }catch{}
 }
 return rows;
}
// Lovable's public snapshot is a read-only source: no upstream fuel API calls.
const BOOKLOVE_URL='https://booklovestudio.lovable.app/api/public/fuel-stations';
const FUEL_CODES={gasoline:'B027',diesel:'D047',premium:'B034',kerosene:'C004',lpg:'K015'};
const BRAND_META={SKE:{name:'SK에너지',short:'SK',color:'#e11d48'},GSC:{name:'GS칼텍스',short:'GS',color:'#0284c7'},SOL:{name:'S-OIL',short:'S-OIL',color:'#eab308'},HDO:{name:'HD현대오일뱅크',short:'HD현대',color:'#1d4ed8'},RTO:{name:'자영알뜰',short:'알뜰',color:'#16a34a'},RTX:{name:'고속도로알뜰(EX-OIL)',short:'EX-OIL',color:'#146747'},NHO:{name:'농협알뜰',short:'농협',color:'#65a30d'},E1G:{name:'E1',short:'E1',color:'#ea580c'},SKG:{name:'SK가스',short:'SK가스',color:'#dc2626'},ETC:{name:'자가상표',short:'자가',color:'#64748b'}};
function displayBrand(row){const code=String(row.brandCode||row.brand||'').trim();return BRAND_META[code]?.name||row.brand||code||'상표 미상'}
function facilityFlag(value){return value===true||value==='Y'?true:value===false||value==='N'?false:undefined}
let booklovePending=null,bookloveCached=null,bookloveChecked=0;
function actualDate(value){
 if(typeof value!=='string')return '';
 if(/^\d{8}$/.test(value))value=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6,8);
 if(/^\d{4}-\d{2}-\d{2}$/.test(value))return validDate(value)?value:'';
 if(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(value))value=value.replace(' ','T')+'+09:00';
 const t=Date.parse(value);return Number.isFinite(t)&&t<=Date.now()?kstDay(t):'';
}
const fuelKey=value=>Object.keys(FUEL_CODES).find(key=>FUEL_CODES[key]===value)||(Object.hasOwn(FUEL_CODES,value)?value:null);
function priceTradeStamp(date,time){
 const d=actualDate(date);
 if(!d)return null;
 const t=String(time??'').trim();
 if(!/^\d{6}$/.test(t)||Number(t.slice(0,2))>23||Number(t.slice(2,4))>59||Number(t.slice(4,6))>59)return null;
 const stamp=d+'T'+t.slice(0,2)+':'+t.slice(2,4)+':'+t.slice(4,6)+'+09:00';
 const ms=Date.parse(stamp);
 return Number.isFinite(ms)&&ms<=Date.now()?ms:null;
}
function areaKey(row){
 const code=String(row.areaCode??row.area??row.AREA_CD??'').trim();
 if(/^\d{2}(?:\d{2})?$/.test(code)){const prefix=code.slice(0,2);return ['07','20'].includes(prefix)?'20':prefix;}
 const address=String(row.address??row.NEW_ADR??row.VAN_ADR??'').trim();
 const areas=[['서울','01'],['경기','02'],['강원','03'],['충북','04'],['충청북','04'],['충남','05'],['충청남','05'],['전북','06'],['전라북','06'],['전남','20'],['전라남','20'],['광주','20'],['경북','08'],['경상북','08'],['경남','09'],['경상남','09'],['부산','10'],['제주','11'],['대구','14'],['인천','15'],['대전','17'],['울산','18'],['세종','19']];
 return areas.find(([name])=>address.startsWith(name))?.[1]||'';
}
function normalizeBooklove(raw){
 if(raw?.ok===false||raw?.error||(raw?.ok!==true&&!Array.isArray(raw?.stations)))throw Error('러브블 저장 자료 조회 오류');
 const rows=raw.payload?.stations??raw.stations;
 if(!Array.isArray(rows))return {available:false,rows:[]};
 const result=[],meta=new Map();
 for(const row of rows){
  if(!row||typeof row!=='object')continue;
  const id=String(row.id??row.uniId??row.UNI_ID??'').trim();if(!id)continue;
  const brandCode=String(row.brandCode??row.POLL_DIV_CD??row.POLL_DIV_CO??'').trim();
  const current={id,name:String(row.name??row.OS_NM??'').trim(),brand:String(row.brand??BRAND_META[brandCode]?.name??brandCode).trim(),brandCode,
   address:String(row.address||row.NEW_ADR||row.VAN_ADR||'').trim(),phone:String(row.phone??row.tel??row.TEL??'').trim(),
   carWash:facilityFlag(row.carWash??row.CAR_WASH_YN),maint:facilityFlag(row.maint??row.MAINT_YN),cvs:facilityFlag(row.cvs??row.CVS_YN),
   lat:row.lat??row.latitude??null,lng:row.lng??row.longitude??null,x:row.x??row.GIS_X_COOR??null,y:row.y??row.GIS_Y_COOR??null,
   coordinateSystem:row.coordinateSystem||(row.lat!=null&&row.lng!=null?'WGS84':'KATEC'),areaCode:areaKey(row)};
  const old=meta.get(id)||{};
  const point=stationWgs84(current);
  const merged={...old,id};
  for(const key of ['name','brand','brandCode','address','phone','areaCode'])if(current[key])merged[key]=current[key];
  for(const key of ['carWash','maint','cvs'])if(typeof current[key]==='boolean')merged[key]=current[key];
  if(point)Object.assign(merged,point,{coordinateSystem:'WGS84'});
  meta.set(id,merged);
  // aroundAll/lowTop10 have one price; detailById has an OIL_PRICE array.
  const nested=row.prices??row.OIL_PRICE;
  const prices=[row,...(Array.isArray(nested)?nested:nested&&typeof nested==='object'?[nested]:[])];
  for(const p of prices){
   const fuel=fuelKey(p.prodcd??p.PRODCD??p.fuelCode??p.fuel),price=Number(p.price??p.PRICE);
   if(!fuel||!Number.isFinite(price)||price<=0)continue;
   const collectedAt=p.collectedAt??row.collectedAt??p.fetchedAt??row.fetchedAt??null;
   const observedDate=actualDate(collectedAt);
   const tradeDt=p.tradeDt??p.TRADE_DT??p.tradeDate??null,tradeTm=p.tradeTm??p.TRADE_TM??null;
   const tradeDate=actualDate(tradeDt),basisDate=tradeDate||actualDate(p.basisDate??row.basisDate)||observedDate;
   if(!basisDate)continue; // Never manufacture a price date from the current clock.
   const tradeTime=priceTradeStamp(tradeDt,tradeTm);
   const observedTime=typeof collectedAt==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(collectedAt)?Date.parse(collectedAt+'T00:00:00+09:00'):Date.parse(collectedAt);
   const collectedTime=Number.isFinite(observedTime)&&observedDate?observedTime:Date.parse((observedDate||basisDate)+'T00:00:00+09:00');
   result.push({id,fuel,price,basisDate,observedDate,collectedAt,tradeDt,tradeTm,tradeTime,collectedTime,source:'lovable'});
  }
 }
 const enriched=result.map(p=>({...meta.get(p.id),...p}));
 // Location-only rows can still be used to join prices from another snapshot.
 return {available:true,rows:[...meta.values()].map(m=>({...m,source:'lovable'})).concat(enriched)};
}
async function bookloveStations(){
 if(bookloveCached&&Date.now()-bookloveChecked<300000)return bookloveCached;
 if(!booklovePending)booklovePending=(async()=>{
  const res=await fetch(BOOKLOVE_URL,{cache:'no-cache',credentials:'omit',signal:AbortSignal.timeout(8000)});
  if(res.status===404){bookloveCached={available:false,rows:[]};bookloveChecked=Date.now();return bookloveCached;}
  if(!res.ok)throw Error('러브블 HTTP '+res.status);
  bookloveCached=normalizeBooklove(await res.json());bookloveChecked=Date.now();return bookloveCached;
 })().finally(()=>{booklovePending=null});
 return booklovePending;
}
function archiveNearbyRows(archive){
 const rows=[];
 for(const data of (Array.isArray(archive)?archive:[archive])){
  if(data?.bookloveStations){try{rows.push(...normalizeBooklove(data.bookloveStations).rows)}catch{}}
  for(const region of [data?.lowest,...Object.values(data?.regions||{})]){
   for(const fuel of Object.keys(FUEL_CODES)){
    const entry=region?.[fuel],date=actualDate(entry?.collectedAt);
    if(!Array.isArray(entry?.items))continue;
    for(const row of entry.items)rows.push({...row,fuel,basisDate:date,collectedTime:Date.parse(entry.collectedAt),source:'archive'});
   }
  }
 }
 return rows;
}
function combineNearbyRows(rows,position,radius,fuel){
 // First identify physical stations in the requested circle, even when a
 // different fuel or an older row is the only record containing coordinates.
 const nearby=new Map();
 for(const row of rows){
  const id=String(row?.id??'').trim();if(!id)continue;
  const point=stationWgs84(row);if(!point)continue;
  const distanceMeters=getDistanceMeter(position.lat,position.lng,point.lat,point.lng);
  if(distanceMeters>radius)continue;
  const prior=nearby.get(id);
  if(!prior||row.source==='lovable')nearby.set(id,{...row,id,...point,distanceMeters});
 }
 // Then attach actual dated prices by station ID and selected fuel.
 const unique=new Map();
 for(const row of rows){
  const id=String(row?.id??'').trim(),station=nearby.get(id);
  if(!station||row.fuel!==fuel||!validDate(row.basisDate)||!Number.isFinite(Number(row.price))||Number(row.price)<=0)continue;
  const prior=unique.get(id),time=Number.isFinite(row.collectedTime)?row.collectedTime:Date.parse(row.basisDate+'T00:00:00+09:00');
  const freshPrice=p=>p?.source==='lovable'&&p.observedDate===today();
  const isTodayLovable=freshPrice(row),priorTodayLovable=freshPrice(prior);
  const basisOrder=Date.parse(row.basisDate)-Date.parse(prior?.basisDate||'');
  const newerTrade=basisOrder>0||(basisOrder===0&&((row.tradeTime??-Infinity)>(prior?.tradeTime??-Infinity)||(row.tradeTime??-Infinity)===(prior?.tradeTime??-Infinity)&&time>prior.collectedTime));
  if(!prior||(isTodayLovable&&!priorTodayLovable)||(isTodayLovable===priorTodayLovable&&newerTrade)){
   unique.set(id,{...station,...row,id,name:row.name||station.name,lat:station.lat,lng:station.lng,distanceMeters:station.distanceMeters,price:Number(row.price),collectedTime:time});
  }
 }
 const priced=[...unique.values()].filter(validStation);
 const fresh=priced.filter(row=>row.source==='lovable'&&row.observedDate===today());
 return {stationCount:nearby.size,rows:fresh.length?fresh:priced,fresh:fresh.length>0};
}
function showSavedRows(rows,fuel,position,label){
 const order=q('#oilNearbySort')?.value;
 rows.sort((a,b)=>order==='price'||!position?a.price-b.price||((a.distanceMeters??Infinity)-(b.distanceMeters??Infinity)):a.distanceMeters-b.distanceMeters||a.price-b.price);
 state.items=rows;state.fuel=fuel;state.position=position;state.savedAt=new Date().toISOString();state.failed=false;
 state.summary=label+' · '+Math.min(state.items.length,MAX_STATIONS)+'곳';
 saveResults();fillResults();status(state.summary);
}
function status(msg){const el=q('#oilNearbyStatus');if(el)el.textContent=msg}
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
// The supplied inverse transverse-Mercator method, using the same seven
// Bessel-to-WGS84 datum parameters as the existing project's proj4 definition.
function inverseKatec(x,y){
 const a=6377397.155,f=1/299.1528128,e=2*f-f*f,ep=e/(1-e),rad=Math.PI/180;
 const mer=p=>a*((1-e/4-3*e**2/64-5*e**3/256)*p-(3*e/8+3*e**2/32+45*e**3/1024)*Math.sin(2*p)+(15*e**2/256+45*e**3/1024)*Math.sin(4*p)-35*e**3/3072*Math.sin(6*p));
 const mu=(mer(38*rad)+(y-600000)/0.9999)/(a*(1-e/4-3*e**2/64-5*e**3/256));
 const j=(1-Math.sqrt(1-e))/(1+Math.sqrt(1-e));
 const p=mu+(3*j/2-27*j**3/32)*Math.sin(2*mu)+(21*j*j/16-55*j**4/32)*Math.sin(4*mu)+151*j**3/96*Math.sin(6*mu)+1097*j**4/512*Math.sin(8*mu);
 const n=a/Math.sqrt(1-e*Math.sin(p)**2),t=Math.tan(p)**2,c=ep*Math.cos(p)**2,r=a*(1-e)/(1-e*Math.sin(p)**2)**1.5,d=(x-400000)/(0.9999*n);
 const phi=p-n*Math.tan(p)/r*(d*d/2-(5+3*t+10*c-4*c*c-9*ep)*d**4/24+(61+90*t+298*c+45*t*t-252*ep-3*c*c)*d**6/720);
 const lam=128*rad+(d-(1+2*t+c)*d**3/6+(5-2*c+28*t-3*c*c+8*ep+24*t*t)*d**5/120)/Math.cos(p);
 const N=a/Math.sqrt(1-e*Math.sin(phi)**2),X=N*Math.cos(phi)*Math.cos(lam),Y=N*Math.cos(phi)*Math.sin(lam),Z=N*(1-e)*Math.sin(phi);
 const sec=rad/3600,rx=1.16*sec,ry=-2.31*sec,rz=-1.63*sec,m=1+6.43e-6;
 const A=-115.8+m*(X-rz*Y+ry*Z),B=474.99+m*(rz*X+Y-rx*Z),C=674.11+m*(-ry*X+rx*Y+Z);
 const w=6378137,ef=1/298.257223563,ew=2*ef-ef*ef,h=Math.hypot(A,B);
 let lat=Math.atan2(C,h*(1-ew));
 for(let i=0;i<8;i++){const v=w/Math.sqrt(1-ew*Math.sin(lat)**2);lat=Math.atan2(C+ew*v*Math.sin(lat),h);}
 return {lat:lat/rad,lng:Math.atan2(B,A)/rad};
}
// Forward TM from the supplied Lovable mathematics. Refine its initial
// datum approximation using the same seven-parameter inverse as the archive
// to avoid mixing two different KATEC/WGS84 definitions.
function wgs84ToKtm(lat,lng){
 if(lat==null||lng==null||lat===''||lng==='')return null;
 lat=Number(lat);lng=Number(lng);
 if(!Number.isFinite(lat)||!Number.isFinite(lng)||lat<32||lat>40||lng<123||lng>133)return null;
 const rad=Math.PI/180,a=6377397.155,f=1/299.1528128,e=2*f-f*f,ep=e/(1-e);
 const p=lat*rad,l=lng*rad,dx=115.8,dy=-474.99,dz=-674.11,da=a-6378137,df=f-1/298.257223563;
 const sn=Math.sin(p),cs=Math.cos(p),rn=a/Math.sqrt(1-e*sn*sn),rm=a*(1-e)/(1-e*sn*sn)**1.5;
 const phi=p+(-dx*sn*Math.cos(l)-dy*sn*Math.sin(l)+dz*cs+da*rn*e*sn*cs/a+df*(rm/(1-f)+rn*(1-f))*sn*cs)/rm;
 const lam=l+(-dx*Math.sin(l)+dy*Math.cos(l))/(rn*cs);
 const mer=q=>a*((1-e/4-3*e**2/64-5*e**3/256)*q-(3*e/8+3*e**2/32+45*e**3/1024)*Math.sin(2*q)+(15*e**2/256+45*e**3/1024)*Math.sin(4*q)-35*e**3/3072*Math.sin(6*q));
 const N=a/Math.sqrt(1-e*Math.sin(phi)**2),t=Math.tan(phi)**2,c=ep*Math.cos(phi)**2,al=Math.cos(phi)*(lam-128*rad);
 let x=400000+0.9999*N*(al+(1-t+c)*al**3/6+(5-18*t+t*t+72*c-58*ep)*al**5/120);
 let y=600000+0.9999*(mer(phi)-mer(38*rad)+N*Math.tan(phi)*(al**2/2+(5-t+9*c+4*c*c)*al**4/24+(61-58*t+t*t+600*c-330*ep)*al**6/720));
 // Finite-difference Jacobian: solve the inverse projection for this exact
 // WGS84 point, without a network request or external library.
 for(let i=0;i<5;i++){
  const q=inverseKatec(x,y),qx=inverseKatec(x+1,y),qy=inverseKatec(x,y+1);
  const u=lat-q.lat,v=lng-q.lng,A=qx.lat-q.lat,B=qy.lat-q.lat,C=qx.lng-q.lng,D=qy.lng-q.lng,det=A*D-B*C;
  if(!Number.isFinite(det)||Math.abs(det)<1e-15)return null;
  const sx=(u*D-B*v)/det,sy=(A*v-u*C)/det;
  x+=sx;y+=sy;
  if(!Number.isFinite(x)||!Number.isFinite(y)||Math.hypot(sx,sy)>10000)return null;
  if(Math.hypot(sx,sy)<0.0001)break;
 }
 const check=inverseKatec(x,y);
 if(Math.abs(check.lat-lat)>1e-7||Math.abs(check.lng-lng)>1e-7)return null;
 return {x:Number(x.toFixed(2)),y:Number(y.toFixed(2))};
}
function ktmToWgs84(x,y){
 if(x==null||y==null||x===''||y==='')return null;
 x=Number(x);y=Number(y);
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<=0||y<=0)return null;
 const p=inverseKatec(x,y);
 return Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&p.lat>=32&&p.lat<=40&&p.lng>=123&&p.lng<=133?p:null;
}
// Reusable local conversion interface; exports no credentials and makes no
// calls to Opinet, Kakao, Naver or other APIs.
window.oilNearbyCoordinates=Object.freeze({wgs84ToKtm,ktmToWgs84});
function stationWgs84(station){
 const valid=p=>p&&Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&p.lng>=123&&p.lng<=133&&p.lat>=32&&p.lat<=40;
 if(station.lat!=null&&station.lng!=null){
  const p={lat:Number(station.lat),lng:Number(station.lng)};if(valid(p))return p;
 }
 if(station.coordinateSystem&&station.coordinateSystem!=='KATEC')return null;
 const x=Number(station.x),y=Number(station.y);
 if(!(x>=10000&&x<=1000000&&y>=10000&&y<=1000000))return null;
 if(typeof proj4==='function'){
  try{const [lng,lat]=proj4(KATEC,'EPSG:4326',[x,y]);if(valid({lat,lng}))return {lat,lng}}catch{}
 }
 return ktmToWgs84(x,y);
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
function fillResults(){const root=q('#oilNearbyResults');if(!root)return;root.replaceChildren();if(state.fuel!==selectedFuel()){root.classList.add('oil-nearby-is-empty');root.textContent='선택한 유종으로 검색하면 실제 가격을 표시합니다.';return}root.classList.toggle('oil-nearby-is-empty',!state.items.length);if(!state.items.length){root.textContent=state.failed?'저장 자료에서 해당 반경의 주유소를 찾지 못했습니다.':'조회 조건에 맞는 주유소가 없습니다. 반경을 확대하거나 지역별 검색을 이용하세요.';return}const ordered=[...state.items].sort((a,b)=>q('#oilNearbySort')?.value==='price'?(Number(a.price)-Number(b.price))||((a.distanceMeters??Infinity)-(b.distanceMeters??Infinity)):((a.distanceMeters??Infinity)-(b.distanceMeters??Infinity))||(Number(a.price)-Number(b.price))).slice(0,MAX_STATIONS);for(const [i,station] of ordered.entries()){const article=document.createElement('article');article.className='oil-nearby-card';const title=document.createElement('strong');title.textContent=(i+1)+'. '+(station.name||'주유소');const price=document.createElement('div');price.className='oil-nearby-price';price.textContent=fmt(station.price)+'원/L';const desc=document.createElement('div');desc.className='sub';desc.textContent=(station.distanceMeters!==null&&station.distanceMeters!==undefined?'기준점 거리 '+fmt(station.distanceMeters)+'m · ':'')+displayBrand(station)+' · 가격 기준 '+(station.basisDate||'확인 불가')+(station.observedDate&&station.observedDate!==station.basisDate?' · 수집 '+station.observedDate:'');const link=document.createElement('a');link.className='iconbtn';link.href=naverMapLink(station);link.target='_blank';link.rel='noopener noreferrer';link.textContent='지도 보기';const direct=document.createElement('a');direct.className='iconbtn';direct.style.marginLeft='7px';direct.href=naverMapLink(station);direct.addEventListener('click',event=>openNaverRoute(event,station));direct.target='_blank';direct.rel='noopener noreferrer';direct.textContent='길찾기';article.append(title,price,desc);const extra=[station.carWash===true?'세차':'',station.maint===true?'경정비':'',station.cvs===true?'편의점':'',station.phone?'전화 '+station.phone:''].filter(Boolean);if(extra.length){const info=document.createElement('div');info.className='sub';info.textContent=extra.join(' · ');article.append(info)}article.append(link,direct);root.append(article)}}
async function lookup(){const fuel=requireFuel();if(!fuel)return;const token=++state.token,button=q('#oilNearbyGps');if(!button)return;if(!navigator.geolocation){status('브라우저에서 GPS를 지원하지 않습니다.');return}button.disabled=true;status('GPS 위치 권한을 요청합니다…');try{
const position=await (async()=>{if(!window.isSecureContext)throw Error('GPS 위치 검색은 HTTPS 사이트에서만 실행됩니다.');const options=[{enableHighAccuracy:true,timeout:12000,maximumAge:30000},{enableHighAccuracy:false,timeout:15000,maximumAge:60000}];let error;for(const option of options){try{return await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,option))}catch(e){error=e;if(e.code===1)break}}throw error})();
if(token!==state.token)return;
const newPosition={lat:position.coords.latitude,lng:position.coords.longitude};
const naverAddress=naverPositionAddress(newPosition);
const wantedRadius=Number(q('#oilNearbyRadius')?.value)||DEFAULT_RADIUS;
saveSearchSettings();
status('반경 '+wantedRadius/1000+'km 주유소 위치 및 러브블 저장 가격 검색 중…');
const [lovable,archive]=await Promise.allSettled([bookloveStations(),stationArchive()]);
if(token!==state.token)return;
const live=lovable.status==='fulfilled'?lovable.value:{available:false,rows:[]};
const stored=archive.status==='fulfilled'?archiveNearbyRows(archive.value):[];
const cached=browserSavedTiles(fuel).map(row=>({...row,fuel,source:row.source||'cache'}));
const result=combineNearbyRows([...live.rows,...stored,...cached],newPosition,wantedRadius,fuel);
const address=await naverAddress;
if(token!==state.token)return;
if(address)newPosition.address=address;
const label='GPS 반경 '+wantedRadius/1000+'km'+(address?' · '+address:'');
if(result.rows.length){
 const note=result.fresh?'오늘 러브블 수집 가격':(lovable.status==='rejected'?'통신 장애 · 이전 저장 가격':'러브블 당일 가격 미수신 · 기존 저장 가격');
 showSavedRows(result.rows,fuel,newPosition,label+' · '+note);
}else{
 const failed=lovable.status==='rejected'||archive.status==='rejected'||!live.available;
 state.failed=failed;
 if(failed&&state.items.length&&state.fuel===fuel){
  status(label+' · 가격 자료 미수신 · 이전 검색 결과 유지 (이전 검색 위치 기준)');
 }else{
  state.items=[];state.summary='';state.savedAt=null;state.fuel=fuel;state.position=newPosition;fillResults();
  status(label+' · '+(failed?'저장 가격 자료 미수신':result.stationCount?'반경 내 주유소 '+result.stationCount+'곳 · 선택 유종 가격 없음':'저장 자료 기준 반경 내 주유소 없음'));
 }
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
 const token=++state.token,btn=q('#oilMobileAreaSearch');btn.disabled=true;status('지역별 저장 실제 가격 검색 중…');
 try{
  const [lovable,archive]=await Promise.allSettled([bookloveStations(),stationArchive()]);
  const live=lovable.status==='fulfilled'?lovable.value:{available:false,rows:[]};
  const serverSaved=archive.status==='fulfilled'?archiveNearbyRows(archive.value).filter(row=>row.source==='lovable'):[];
  const fromLovable=[...live.rows,...serverSaved].filter(row=>row.areaCode===code&&row.fuel===fuel&&validStation(row)&&validDate(row.basisDate));
  const current=fromLovable.filter(row=>row.observedDate===today());
  const archived=archive.status==='fulfilled'?savedStations(archive.value,fuel,{area:code}):[];
  const candidates=current.length?current:[...fromLovable,...archived],byId=new Map();
  for(const row of candidates){const prior=byId.get(row.id);if(!prior||row.basisDate>prior.basisDate||(row.basisDate===prior.basisDate&&(row.tradeTime??row.collectedTime??0)>(prior.tradeTime??prior.collectedTime??0)))byId.set(row.id,{...row,distanceMeters:null});}
  const rows=[...byId.values()];
  if(token!==state.token)return;
  if(!rows.length){if((lovable.status==='rejected'||archive.status==='rejected'||!live.available)&&state.items.length&&state.fuel===fuel){status('지역 가격 자료 미수신 · 이전 정상 검색 결과 유지');return;}state.items=[];state.summary='';state.savedAt=null;state.fuel=fuel;state.failed=false;fillResults();status('선택 지역의 저장 주유소 가격 없음.');return;}
  showSavedRows(rows,fuel,null,(MOBILE_AREAS.find(row=>row[0]===code)?.[1]||'선택 지역')+' 지역 최저가 · '+(current.length?'오늘 러브블 수집 가격':'기존 저장 가격'));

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
