/* Highway main screen: route and travel direction selection with a public-rest-stop reference list. */
(()=>{'use strict';
const FILE='./data/highway-rest-verified.json';
const $=s=>document.querySelector(s);
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let rows=null, error='', route='경부고속도로', direction='상행', request=null;
const kakao=text=>'https://map.kakao.com/?q='+encodeURIComponent(text);
const API='https://oilpick-api.kenter6746060.workers.dev';
const KATEC='+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs';
const FUELS=[['gasoline','휘발유'],['diesel','경유'],['lpg','LPG']];
const quotes=()=>document.querySelectorAll('.oil-highway-price-button');
const priceCache=new Map();
const PRICE_STORAGE='oilpick-highway-prices-v1';
const PRICE_RETENTION_MS=30*24*60*60*1000; // Preserve last verified prices; mark old values by date.
const PRICE_FRESH_MS=6*60*60*1000;
let autoCalls=0,autoBlocked=false,autoActive=0;
const AUTO_MAX=8; // Limit automatic requests. Worker enforces the shared daily cap.
const autoQueue=[];
const autoAttempted=new Set();
const autoQueued=new Set();
try{
 const saved=JSON.parse(localStorage.getItem(PRICE_STORAGE)||'{}');
 for(const [k,v] of Object.entries(saved))if(v&&Date.now()-v.timestamp<(v.result?.station?.price>0?PRICE_RETENTION_MS:60*60*1000))priceCache.set(k,v);
}catch{}
function storePrices(){
 try{const records={};for(const [k,v] of priceCache)if(Date.now()-v.timestamp<(v.result?.station?.price>0?PRICE_RETENTION_MS:60*60*1000))records[k]=v;localStorage.setItem(PRICE_STORAGE,JSON.stringify(records))}catch{}
}

function keyFor(item,fuel){return [item.route,item.direction,item.name,fuel].join('|')}
function stopName(name){return String(name).split('(')[0].replace(/(휴게소|주유소|충전소)/g,'').replace(/[^가-힣0-9]/g,'').trim()}
function matchName(name,stop){
 const normal=String(name).replace(/[^가-힣0-9]/g,'');
 const target=stopName(stop);
 // Reject unrecognized names rather than showing a nearby unrelated forecourt's price.
 return target.length>=2&&normal.includes(target);
}
async function obtainPrice(item,fuel){
 const key=keyFor(item,fuel),cached=priceCache.get(key);
 if(cached&&Date.now()-cached.timestamp<(cached.result?PRICE_FRESH_MS:60*60*1000))return cached.result;
 if(typeof proj4!=='function')throw Error('주유소 좌표 변환 기능이 아직 준비되지 않았습니다.');
 const [x,y]=proj4('EPSG:4326',KATEC,[Number(item.lng),Number(item.lat)]);
 const params=new URLSearchParams({x:String(x),y:String(y),radius:'2500',sort:'2',fuel});
 const resp=await fetch(API+'/api/stations/around?'+params);
 const data=await resp.json();
 if(!resp.ok)throw Error(data.message||data.error||'오피넷 조회 실패');
 const candidates=(data.items||[]).filter(st=>{
  if(st.x==null||st.y==null||!Number.isFinite(Number(st.price)))return false;
  return matchName(st.name,item.name)&&Math.hypot(Number(st.x)-x,Number(st.y)-y)<=1400;
 }).sort((a,b)=>Math.hypot(Number(a.x)-x,Number(a.y)-y)-Math.hypot(Number(b.x)-x,Number(b.y)-y));
 const result=candidates.length?{station:candidates[0],checkedAt:new Date().toISOString()}:null;
 priceCache.set(key,{timestamp:Date.now(),result});
 storePrices();
 return result;
}

let officialRows=null,officialError='',officialPromise=null,officialAttempted=false;
const OFFICIAL_STORAGE='oilpick-highway-official-prices-v1';
const OFFICIAL_RETENTION_MS=7*24*60*60*1000;
let officialCollectedAt='';
try{
 const saved=JSON.parse(localStorage.getItem(OFFICIAL_STORAGE)||'null');
 if(Array.isArray(saved?.items)&&saved.items.length&&Date.now()-saved.savedAt<OFFICIAL_RETENTION_MS){
  officialRows=saved.items;officialCollectedAt=saved.collectedAt||'';
 }
}catch{}
function saveOfficial(rows,collectedAt){
 if(!Array.isArray(rows)||!rows.length)return;
 officialRows=rows;officialCollectedAt=collectedAt||new Date().toISOString();officialError='';
 try{localStorage.setItem(OFFICIAL_STORAGE,JSON.stringify({items:rows,collectedAt:officialCollectedAt,savedAt:Date.now()}))}catch{}
}
// User-supplied Korea Expressway Corporation OpenOASIS CSV: 226 route/direction records.
// The CSV has no observation date, so these are reference prices, NOT today's live prices.
let oasisRows=[],oasisLoaded=false,oasisPending=false;
const OASIS_URL='./data/highway-oasis-snapshot.json';
const routeAliases={'경부고속도로':'경부선','서해안고속도로':'서해안선','영동고속도로':'영동선','중부내륙고속도로':'중부내륙선','호남고속도로':'호남선','남해고속도로':'남해선','중앙고속도로':'중앙선','중부고속도로':'중부선'};
const destDirection={'경부선':{'상행':'서울','하행':'부산'},'서해안선':{'상행':'시흥','하행':'목포'},'영동선':{'상행':'인천','하행':'강릉'},'남해선':{'상행':'순천','하행':'부산'},'중부내륙선':{'상행':'양평','하행':'마산'},'호남선':{'상행':'논산','하행':'순천'},'중앙선':{'상행':'춘천','하행':'부산'}};
function stopNameCore(v){return String(v||'').split('(')[0].replace(/휴게소|주유소|충전소|\s/g,'').replace(/[^가-힣0-9]/g,'')}
function priceNumber(value){const n=Number(String(value??'').replace(/[,원\\s]/g,''));return Number.isFinite(n)&&n>0?n:null}
function oasisMatch(item){
 if(!oasisRows.length)return null;
 const r=routeAliases[item.route]||item.route.replace(/고속도로$/,'선');
 const stop=stopNameCore(item.name);
 const suffix=(item.name.match(/\\(([^)]*)\\)/)||[])[1]||'';
 const dir=destDirection[r]?.[item.direction]||suffix;
 const matches=oasisRows.filter(x=>String(x[0]||'').trim()===r&&stopNameCore(x[2])===stop);
 // Never cross-fill opposite-direction gasoline/diesel prices.
 const directed=matches.filter(x=>String(x[1]||'').trim()===dir);
 return directed.length===1?directed[0]:null;
}
function oasisPrice(item,fuel){
 const row=oasisMatch(item);
 if(!row)return null;
 const ix={gasoline:4,diesel:5,lpg:6}[fuel];
 return Number.isInteger(ix)?priceNumber(row[ix]):null;
}
async function loadOasis(){
 if(oasisPending||oasisLoaded)return;
 oasisPending=true;
 try{
  const response=await fetch(OASIS_URL,{cache:'force-cache'});
  if(!response.ok)throw Error('OASIS_SNAPSHOT_HTTP_'+response.status);
  const archive=await response.json();
  if(archive.format!=='gzip-base64-json-rows'||!archive.data)throw Error('OASIS_SNAPSHOT_BAD_FORMAT');
  if(typeof DecompressionStream!=='function')throw Error('GZIP_NOT_SUPPORTED');
  const binary=atob(archive.data),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const parsed=JSON.parse(await new Response(stream).text());
  if(!Array.isArray(parsed)||!parsed.every(row=>Array.isArray(row)&&row.length>=7))throw Error('OASIS_ROWS_INVALID');
  oasisRows=parsed;
 }catch(e){console.warn('OASIS CSV snapshot unavailable:',String(e?.message||e))}
 finally{oasisLoaded=true;oasisPending=false;show()}
}
let facilityRows=[],facilitiesLoaded=false,facilitiesPending=false;
function facilityMatch(item){
 const core=stopCore(item.name);
 const directionLabel=(item.name.match(/\(([^)]*)\)/)||[])[1]||'';
 const exact=facilityRows.filter(x=>stopCore(x[0])===core);
 const directed=exact.filter(x=>{
  const text=String(x[0]||'');
  const suffix=(text.match(/\(([^)]*)\)/)||[])[1]||'';
  return directionLabel&&suffix.includes(directionLabel);
 });
 if(directed.length===1)return directed[0];
 // Undirected facilities only when both the source and target are unique.
 if(exact.length===1&&!directionLabel&&!/방향/.test(String(exact[0][0])))return exact[0];
 return null;
}
function facilityInfo(item){
 const x=facilityMatch(item);
 if(!x)return '';
 const parts=[];
 if(x[1])parts.push('전화 '+x[1]);
 if(x[2])parts.push('편의시설 '+x[2]);
 if(x[3]&&x[3]!=='X')parts.push('브랜드매장 '+x[3]);
 for(const [i,label] of [[4,'경정비소'],[5,'화물차 라운지'],[6,'세차장']]){
  parts.push(label+' '+(String(x[i]||'').trim()==='O'?'있음':'없음'));
 }
 return '<p class="oil-highway-weekly-info">한국도로공사 휴게소 편의시설 자료 · '+parts.map(esc).join(' · ')+'</p>';
}
async function loadFacilities(){
 if(facilitiesLoaded||facilitiesPending)return;
 facilitiesPending=true;
 try{
  const response=await fetch('./data/highway-rest-facilities.json',{cache:'force-cache'});
  if(!response.ok)throw Error('FACILITIES_HTTP_'+response.status);
  const archive=await response.json();
  if(archive.format!=='gzip-base64-json-rows'||!archive.data)throw Error('FACILITIES_BAD_FORMAT');
  if(typeof DecompressionStream!=='function')throw Error('GZIP_NOT_SUPPORTED');
  const binary=atob(archive.data),bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const parsed=JSON.parse(await new Response(stream).text());
  if(!Array.isArray(parsed)||parsed.length!==215||!parsed.every(row=>Array.isArray(row)&&row.length===7))throw Error('FACILITIES_ROWS_INVALID');
  facilityRows=parsed;
 }catch(e){console.warn('Rest-area facilities data unavailable:',String(e?.message||e))}
 finally{facilitiesPending=false;facilitiesLoaded=true;show()}
}
let weeklyRows=[],weeklyLoaded=false;
function weeklyMatch(item){
 const suffix=(item.name.match(/\(([^)]*)\)/)||[])[1]||'';
 const matches=weeklyRows.filter(x=>normRoute(x.route)===normRoute(item.route)&&stopCore(x.name)===stopCore(item.name));
 const exact=matches.filter(x=>x.direction===item.direction||(suffix&&(x.direction.includes(suffix)||x.name.includes('('+suffix+')'))));
 return exact.length===1?exact[0]:null;
}
function loadWeekly(){
 if(weeklyLoaded)return;
 weeklyLoaded=true;
 fetch('./data/weekly-highway-info.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{
  if(Array.isArray(j?.stations)&&j.stations.length)weeklyRows=j.stations;
  show();
 }).catch(()=>{});
}

function normRoute(v){return String(v||'').replace(/고속도로|\s|[-·]/g,'').replace(/선$/,'')}
function stopCore(v){return String(v||'').split('(')[0].replace(/휴게소|주유소|\s/g,'')}
function officialMatch(item){
 if(!officialRows)return null;
 const suffix=(item.name.match(/\(([^)]*)\)/)||[])[1]||'';
 const same=officialRows.filter(o=>normRoute(o.routeName)===normRoute(item.route)&&stopCore(o.serviceAreaName)===stopCore(item.name));
 const dir=same.filter(o=>o.direction===item.direction||(suffix&&(o.direction.includes(suffix)||o.serviceAreaName.includes('('+suffix+')'))));
 return dir.length===1?dir[0]:same.length===1&&item.direction==='양방향'?same[0]:null;
}
function savedPriceText(item,fuel){
 const cached=priceCache.get(keyFor(item,fuel));
 const value=Number(cached?.result?.station?.price);
 if(!Number.isFinite(value)||value<=0||!cached?.timestamp||Date.now()-cached.timestamp>PRICE_RETENTION_MS)return null;
 const observed=cached.result.checkedAt||new Date(cached.timestamp).toISOString();
 const when=new Date(observed);
 const label=Number.isNaN(when.getTime())?'저장 가격':when.toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})+' 확인 · 저장 가격';
 return '<strong class="oil-highway-summary-price">'+value.toLocaleString('ko-KR')+'원/L</strong><small> · '+esc(label)+'</small>';
}
function officialPriceText(item){
 const o=officialMatch(item),n=Number(o?.prices?.[priceFuel]);
 if(Number.isFinite(n)&&n>0)return '<strong class="oil-highway-summary-price">'+n.toLocaleString('ko-KR')+'원/L</strong><small> · 한국도로공사'+(officialCollectedAt?' · '+esc(new Date(officialCollectedAt).toLocaleDateString('ko-KR')):'')+'</small>';
 const oasis=oasisPrice(item,priceFuel);
 if(oasis!==null)return '<strong class="oil-highway-summary-price">'+oasis.toLocaleString('ko-KR')+'원/L</strong><small> · 한국도로공사 CSV · 기준일 미상</small>';
 return savedPriceText(item,priceFuel)||'<span class="oil-highway-price-missing">가격 정보 미확인</span>';
}
function loadOfficial(){
 if(officialPromise||officialAttempted)return;
 officialAttempted=true;
 // Daily GitHub snapshot first: no upstream API call when registered prices exist.
 officialPromise=fetch('./data/daily-prices.json',{cache:'no-store'})
  .then(async r=>{
   if(!r.ok)throw Error('가격 저장 파일을 읽지 못했습니다.');
   const snapshot=await r.json();
   const archived=snapshot.highway;
   if(Array.isArray(archived?.items)&&archived.items.length){
    saveOfficial(archived.items,archived.collectedAt);
    return;
   }
   // The archive may not have collected any prices yet; query gateway once per page session.
   const response=await fetch(API+'/api/highway/prices',{headers:{Accept:'application/json'}});
   const live=await response.json();
   if(!response.ok||!Array.isArray(live.items)||!live.items.length)throw Error('등록된 휴게소 주유가격을 수신하지 못했습니다.');
   const valid=live.items.filter(x=>x?.routeName&&x?.serviceAreaName&&Object.values(x.prices||{}).some(v=>Number(v)>0));
   if(!valid.length)throw Error('유효한 주유가격을 수신하지 못했습니다.');
   saveOfficial(valid,live.fetchedAt);
  })
  .catch(e=>{officialError=String(e.message||e)})
  .finally(()=>{officialPromise=null;show()});
}

let priceFuel='gasoline';
async function lookUpStop(index,btn){
 const item=rows?.[index];if(!item||!btn)return;
 const output=btn.closest('.oil-highway-stop')?.querySelector('.oil-highway-price-out');
 if(!output)return;
 btn.disabled=true;output.textContent='오피넷 주유소 가격 조회 중…';
 try{
  const found=await obtainPrice(item,priceFuel);
  if(!btn.isConnected||!output.isConnected)return;
  if(!found){output.textContent='가격을 확인하지 못했습니다. 휴게소명·위치와 일치하는 오피넷 주유소가 없습니다.';return}
  applyPrice(btn.closest('.oil-highway-stop'),found,priceFuel);
  output.innerHTML='<strong>'+esc(Number(found.station.price).toLocaleString('ko-KR'))+'원/L</strong><span> '+esc(FUELS.find(f=>f[0]===priceFuel)?.[1]||priceFuel)+' · '+esc(found.station.name)+' · 오피넷 조회</span>';
 }catch(e){if(output.isConnected)output.textContent='가격 조회 실패: '+String(e.message||'알 수 없는 오류')}
 finally{if(btn.isConnected)btn.disabled=false}
}

function priceLabel(found,fuel){
 if(!found)return null;
 const amount=Number(found.station.price);
 if(!Number.isFinite(amount)||amount<=0)return null;
 return '<strong class="oil-highway-summary-price">'+esc(amount.toLocaleString('ko-KR'))+'원/L</strong><small> · 오피넷</small>';
}
function applyPrice(card,found,fuel){
 if(!card?.isConnected)return;
 const top=card.querySelector('.oil-highway-summary-amount');
 const output=card.querySelector('.oil-highway-price-out');
 const text=priceLabel(found,fuel);
 if(text&&top&&(!officialMatchForFuel(card,fuel)))top.innerHTML=text;
 if(output&&text)output.innerHTML=text+' <span>· '+esc(found.station.name)+'</span>';
 if(output&&!text)output.textContent='해당 휴게소와 이름·위치가 일치하는 가격을 확인하지 못했습니다.';
}
function officialMatchForFuel(card,fuel){return card.dataset.official==='1'&&fuel===priceFuel}
function processAutoQueue(){
 while(autoActive<2&&autoQueue.length&&!autoBlocked&&autoCalls<AUTO_MAX){
  const job=autoQueue.shift(),key=keyFor(job.item,job.fuel);
  autoQueued.delete(key);
  if(autoAttempted.has(key))continue;
  const cached=priceCache.get(key);
  if(cached&&Date.now()-cached.timestamp<(cached.result?PRICE_FRESH_MS:60*60*1000))continue;
  autoAttempted.add(key);autoActive++;autoCalls++;
  // The item is matched by road, direction, name and coordinate, never an unrelated nearby forecourt.
  obtainPrice(job.item,job.fuel).then(found=>{
   const card=[...document.querySelectorAll('#oilHighwayList .oil-highway-stop')]
    .find(el=>Number(el.dataset.priceIndex)===job.index&&el.dataset.priceFuel===job.fuel);
   if(card&&found)applyPrice(card,found,job.fuel);
   if(card&&!found){
    const top=card.querySelector('.oil-highway-summary-amount');
    if(top&&!officialMatchForFuel(card,job.fuel))top.textContent='오피넷 가격 미확인';
   }
  }).catch(e=>{
   const message=String(e?.message||'');
   if(/OPINET_BUDGET|LIMIT|429|503|OPINET_EMPTY|UPSTREAM/i.test(message))autoBlocked=true;
   const card=[...document.querySelectorAll('#oilHighwayList .oil-highway-stop')]
    .find(el=>Number(el.dataset.priceIndex)===job.index&&el.dataset.priceFuel===job.fuel);
   if(card){
    const top=card.querySelector('.oil-highway-summary-amount');
    if(top&&!officialMatchForFuel(card,job.fuel))top.textContent='오피넷 조회 실패';
   }
  }).finally(()=>{autoActive--;processAutoQueue()});
 }
}
function startAutoPrices(){
 if(!rows||autoBlocked||autoCalls>=AUTO_MAX)return;
 // First reuse saved valid prices. Only uncached, unmatched stations consume calls.
 for(const card of document.querySelectorAll('#oilHighwayList .oil-highway-stop')){
  const index=Number(card.dataset.priceIndex),item=rows[index];
  if(!item||item.route!==route||!(item.direction===direction||item.direction==='양방향'))continue;
  if(card.dataset.official==='1'||oasisPrice(item,priceFuel)!==null)continue;
  const key=keyFor(item,priceFuel),cached=priceCache.get(key);
  if(cached?.result?.station?.price>0)continue;
  if(cached&&Date.now()-cached.timestamp<60*60*1000)continue;
  if(autoAttempted.has(key)||autoQueued.has(key))continue;
  if(autoCalls+autoActive+autoQueue.length>=AUTO_MAX)break;
  autoQueued.add(key);autoQueue.push({index,item,fuel:priceFuel});
  const top=card.querySelector('.oil-highway-summary-amount');
  if(top)top.textContent='오피넷 가격 조회 중…';
 }
 processAutoQueue();
}
async function load(){
 if(rows||request)return request;
 request=fetch(FILE,{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(json=>{
  if(!Array.isArray(json.stations))throw Error('자료 형식이 올바르지 않습니다.');
  rows=json.stations.filter(p=>p.route&&p.direction&&p.name);
 }).catch(e=>{error=e.message;rows=[]}).finally(()=>{request=null;show()});
 return request;
}
function show(){
 const list=$('#oilHighwayList'),selector=$('#oilHighwayRouteMain');
 if(!list||!selector)return;
 route=selector.value||route;
 window.oilTrafficUpdate?.(route,direction);
 const title=$('#oilHighwayListTitle'),counter=$('#oilHighwayCount');
 const dirButtons=[...document.querySelectorAll('[data-highway-direction]')];
 dirButtons.forEach(b=>{const active=b.dataset.highwayDirection===direction;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
 if(title)title.textContent=route+' · '+direction+' 휴게소 목록';
 const fuelSelect=$('#oilHighwayPriceFuel');if(fuelSelect)priceFuel=fuelSelect.value;
 if(!rows){list.textContent='공개 휴게소 목록을 불러오는 중입니다…';load();return}
 const found=rows.filter(item=>item.route===route&&(item.direction===direction||item.direction==='양방향'));
 // Manual details remain optional; price collection starts for visible route automatically.
 if(counter)counter.textContent=found.length+'곳 (공개자료 일부, 완전한 목록 아님)';
 const apiState=$('#oilHighwayApiStatus');
 if(apiState){
  const savedCount=found.filter(item=>officialPriceText(item).includes('oil-highway-summary-price')).length;
  apiState.textContent= savedCount
    ? '확인된 저장 가격 '+savedCount+'곳 표시 · 실시간 가격과 다를 수 있으니 기준일을 확인하세요.'
    : officialPromise?'등록된 휴게소 가격을 확인하고 있습니다…':'오피넷 가격을 자동 조회합니다. 확인된 가격은 저장해 재사용하며 조회 한도를 지킵니다.';
 }
 if(!found.length){
  list.innerHTML='<p class="oil-dash-empty">'+(error?'목록 불러오기 실패: '+esc(error):'선택 노선·방향에 등록된 휴게소 자료가 없습니다. 미등록을 휴게소가 없다는 의미로 해석하면 안 됩니다.')+'</p>';
  return;
 }
 list.innerHTML=found.slice(0,20).map(item=>{
  const term=route+' '+item.name+' 휴게소';
  const dirLabel=item.direction==='양방향'?'양방향':direction;
  const label=item.name.includes('휴게소')?item.name:item.name+' 휴게소';
  const officialSearch='https://data.ex.co.kr/';
  const more=weeklyMatch(item);
  const weeklyInfo=more?'<p class="oil-highway-weekly-info">주간 확인 정보 · '+[more.company?'정유사 '+more.company:'',more.phone?'전화 '+more.phone:'',more.lpgAvailable?'LPG '+more.lpgAvailable:''].filter(Boolean).map(esc).join(' · ')+'</p>':'';
  return '<details class="oil-highway-stop" data-price-index="'+rows.indexOf(item)+'" data-price-fuel="'+esc(priceFuel)+'" data-official="'+(Number(officialMatch(item)?.prices?.[priceFuel])>0||oasisPrice(item,priceFuel)!==null?'1':'0')+'"><summary><div><div class="oil-highway-stop-name">'+esc(label)+'</div><div class="oil-highway-stop-sub">'+esc(route)+' · '+esc(dirLabel)+' · 위치 정보 참조</div></div><div class="oil-highway-summary-amount">'+officialPriceText(item)+'</div></summary>'+
   '<div class="oil-highway-stop-body">'+facilityInfo(item)+weeklyInfo+'<p>휴게소별 주유소 운영 여부, LPG·충전시설, 실시간 가격 및 진입 방향은 공식 데이터와 현장에서 추가 확인해야 합니다. 본 목록은 주행 순서가 아닙니다.</p>'+
   '<a href="'+kakao(term)+'" target="_blank" rel="noopener noreferrer">카카오맵에서 위치 확인</a>'+
   '<a href="'+kakao(route+' '+direction+' '+item.name+' 주유소')+'" target="_blank" rel="noopener noreferrer">주유소 검색</a>'+
   '<a href="'+officialSearch+'" target="_blank" rel="noopener noreferrer">한국도로공사 자료</a><div class="oil-highway-price-check"><button type="button" class="oil-highway-price-button" data-highway-price-index="'+rows.indexOf(item)+'">가격 다시 확인</button><span class="oil-highway-price-out" role="status">판매가격은 목록에서 자동 조회됩니다. 이 버튼은 필요할 때만 사용하세요.</span></div></div></details>';
 }).join('');
 list.querySelectorAll('[data-highway-price-index]').forEach(btn=>btn.onclick=()=>lookUpStop(Number(btn.dataset.highwayPriceIndex),btn));
 // Fill summary prices without opening a card or pressing its detail button.
 if(oasisLoaded)startAutoPrices();
}
function mount(){
 const selector=$('#oilHighwayRouteMain');if(!selector)return;
 selector.value=route;
 selector.onchange=()=>{route=selector.value;show()};
 const fuel=$('#oilHighwayPriceFuel');if(fuel)fuel.onchange=()=>{priceFuel=fuel.value;show()};
 document.querySelectorAll('[data-highway-direction]').forEach(btn=>{
  btn.onclick=()=>{direction=btn.dataset.highwayDirection;show()};
 });
 show();
 window.oilTrafficMount?.();
 loadOfficial();
 loadOasis();
 loadFacilities();
}
window.oilHighwayMount=mount;
if($('#oilHighwayRouteMain'))mount();
})();