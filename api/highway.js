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
function keyFor(item,fuel){return [item.route,item.direction,item.name,fuel].join('|')}
function stopName(name){return String(name).split('(')[0].replace(/(상행|하행|서울|부산|순천|강릉|목포|춘천|인천|양평|창원|영암|천안)/g,'').replace(/\s+/g,'').trim()}
function matchName(name,stop){
 const normal=String(name).replace(/[^가-힣0-9]/g,'');
 const target=stopName(stop);
 // Reject unrecognized names rather than showing a nearby unrelated forecourt's price.
 return target.length>=2&&normal.includes(target);
}
async function obtainPrice(item,fuel){
 const key=keyFor(item,fuel),cached=priceCache.get(key);
 if(cached&&Date.now()-cached.timestamp<15*60*1000)return cached.result;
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
 return result;
}

let officialRows=null,officialError='',officialPromise=null;
function normRoute(v){return String(v||'').replace(/고속도로|\s|[-·]/g,'').replace(/선$/,'')}
function stopCore(v){return String(v||'').split('(')[0].replace(/휴게소|주유소|\s/g,'')}
function officialMatch(item){
 if(!officialRows)return null;
 const suffix=(item.name.match(/\(([^)]*)\)/)||[])[1]||'';
 const same=officialRows.filter(o=>normRoute(o.routeName)===normRoute(item.route)&&stopCore(o.serviceAreaName)===stopCore(item.name));
 const dir=same.filter(o=>o.direction===item.direction||(suffix&&(o.direction.includes(suffix)||o.serviceAreaName.includes('('+suffix+')'))));
 return dir.length===1?dir[0]:same.length===1&&item.direction==='양방향'?same[0]:null;
}
function officialPriceText(item){
 if(!officialRows)return '<span class="oil-highway-price-missing">'+(officialError?'가격 API 미연결':'가격 조회 중')+'</span>';
 const o=officialMatch(item),n=Number(o?.prices?.[priceFuel]);
 return Number.isFinite(n)&&n>0?'<strong class="oil-highway-summary-price">'+n.toLocaleString('ko-KR')+'원/L</strong><small> · 한국도로공사</small>':'<span class="oil-highway-price-missing">가격 미확인</span>';
}
function loadOfficial(){
 if(officialRows||officialPromise)return;
 officialPromise=fetch(API+'/api/highway/prices').then(async r=>{
  const j=await r.json();if(!r.ok)throw Error(j.message||j.error||'API 오류');
  if(!Array.isArray(j.items))throw Error('응답 형식 오류');
  officialRows=j.items;officialError='';
 }).catch(e=>{officialError=String(e.message||e)}).finally(()=>{officialPromise=null;show()});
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
  output.innerHTML='<strong>'+esc(Number(found.station.price).toLocaleString('ko-KR'))+'원/L</strong><span> '+esc(FUELS.find(f=>f[0]===priceFuel)?.[1]||priceFuel)+' · '+esc(found.station.name)+' · 오피넷 조회</span>';
 }catch(e){if(output.isConnected)output.textContent='가격 조회 실패: '+String(e.message||'알 수 없는 오류')}
 finally{if(btn.isConnected)btn.disabled=false}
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
 if(counter)counter.textContent=found.length+'곳 (공개자료 일부, 완전한 목록 아님)';
 const apiState=$('#oilHighwayApiStatus');if(apiState)apiState.textContent=officialRows?'한국도로공사 주유가격 연결 · 휴게소명과 방향이 일치하는 가격만 표시':officialError?'고속도로 가격 API 연결 안 됨: '+officialError+' · Cloudflare EX_API_KEY 등록과 최신 Worker 배포 상태를 확인하세요.':'한국도로공사 공식 판매가격 조회 중…';
 if(!found.length){
  list.innerHTML='<p class="oil-dash-empty">'+(error?'목록 불러오기 실패: '+esc(error):'선택 노선·방향에 등록된 휴게소 자료가 없습니다. 미등록을 휴게소가 없다는 의미로 해석하면 안 됩니다.')+'</p>';
  return;
 }
 list.innerHTML=found.slice(0,20).map(item=>{
  const term=route+' '+item.name+' 휴게소';
  const dirLabel=item.direction==='양방향'?'양방향':direction;
  const label=item.name.includes('휴게소')?item.name:item.name+' 휴게소';
  const officialSearch='https://data.ex.co.kr/';
  return '<details class="oil-highway-stop"><summary><div><div class="oil-highway-stop-name">'+esc(label)+'</div><div class="oil-highway-stop-sub">'+esc(route)+' · '+esc(dirLabel)+' · 위치 정보 참조</div></div><div class="oil-highway-summary-amount">'+officialPriceText(item)+'</div></summary>'+
   '<div class="oil-highway-stop-body"><p>휴게소별 주유소 운영 여부, LPG·충전시설, 실시간 가격 및 진입 방향은 공식 데이터와 현장에서 추가 확인해야 합니다. 본 목록은 주행 순서가 아닙니다.</p>'+
   '<a href="'+kakao(term)+'" target="_blank" rel="noopener noreferrer">카카오맵에서 위치 확인</a>'+
   '<a href="'+kakao(route+' '+direction+' '+item.name+' 주유소')+'" target="_blank" rel="noopener noreferrer">주유소 검색</a>'+
   '<a href="'+officialSearch+'" target="_blank" rel="noopener noreferrer">한국도로공사 자료</a><div class="oil-highway-price-check"><button type="button" class="oil-highway-price-button" data-highway-price-index="'+rows.indexOf(item)+'">실제 주유가격 조회</button><span class="oil-highway-price-out" role="status">가격 조회를 누르면 오피넷과 이름·위치를 대조합니다.</span></div></div></details>';
 }).join('');
 list.querySelectorAll('[data-highway-price-index]').forEach(btn=>btn.onclick=()=>lookUpStop(Number(btn.dataset.highwayPriceIndex),btn));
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
}
window.oilHighwayMount=mount;
if($('#oilHighwayRouteMain'))mount();
})();