/* OILPICK: official Korea Expressway Corporation real-time flow panel. */
(()=>{'use strict';
const API='https://oilpick-api.kenter6746060.workers.dev/api/highway/traffic';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;','\'':'&#39;'}[c]));
let route='',direction='',sequence=0,lastKey='',lastAt=0,cached=null,lastObserved='';
const REFRESH_MS=120000;
const ALERT_API='https://oilpick-api.kenter6746060.workers.dev/api/highway/alerts';
let alertKey='',alertCache=null,alertAt=0,alertRequest=0,alertUpdated='';
const routeNameAliases={'경부고속도로':'경부선','서해안고속도로':'서해안선','영동고속도로':'영동선','중부고속도로':'중부선','중부내륙고속도로':'중부내륙선','호남고속도로':'호남선','남해고속도로':'남해선','중앙고속도로':'중앙선'};
function routeWords(r){const name=String(r||'');return [name,routeNameAliases[name],name.replace('고속도로','').replace('선','')].filter(Boolean)}
function alertDirection(x,desired){
 const source=[x.dirText,x.text,x.point].filter(Boolean).join(' ');
 const positive=desired==='상행'?['상행','서울방향','서울 방향','인천방향','인천 방향','대전방향','대전 방향']:['하행','부산방향','부산 방향','목포방향','목포 방향','강릉방향','강릉 방향'];
 const reverse=desired==='상행'?['하행','부산방향','부산 방향','목포방향','목포 방향']:['상행','서울방향','서울 방향','인천방향','인천 방향'];
 if(reverse.some(t=>source.includes(t)))return false;
 if(positive.some(t=>source.includes(t)))return true;
 return null;
}
function displayAlerts(list,fetchError=''){
 const host=$('oilTrafficAlerts');if(!host)return;
 if(fetchError){host.innerHTML='<p class="oil-traffic-status">교통속보 API 조회 실패: '+esc(fetchError)+' · <a href="https://www.roadplus.co.kr/sokbo" target="_blank" rel="noopener noreferrer">로드플러스 교통속보 직접 보기</a></p>';return}
 const matched=list.filter(x=>alertDirection(x,direction)!==false);
 const confirmed=matched.filter(x=>alertDirection(x,direction)===true),unknown=matched.filter(x=>alertDirection(x,direction)===null);
 let out='<h4>선택 노선 교통속보 · '+esc(route)+' · '+esc(direction)+'</h4>';
 if(!matched.length)out+='<p class="oil-traffic-status">현재 선택한 방향으로 표시 가능한 속보가 없습니다. 통행이 원활하다는 의미는 아닙니다.</p>';
 else{
  out+='<p class="oil-traffic-status">방향 확인 '+confirmed.length+'건 · 방향 추가 확인 '+unknown.length+'건 · '+esc(alertUpdated)+'</p>';
  out+=matched.slice(0,30).map(x=>'<div class="oil-traffic-row"><div><strong>'+esc(x.point||x.road||'교통속보')+'</strong><small>'+esc([x.kind,x.dirText,x.date,x.hour].filter(Boolean).join(' · '))+'</small><div>'+esc(x.text)+'</div>'+(alertDirection(x,direction)===null?'<small>방향 미확인 · 실제 진행 방향은 원문 확인</small>':'')+'</div></div>').join('');
 }
 host.innerHTML=out;
}
async function updateAlerts(r,d,force=false){
 const host=$('oilTrafficAlerts');if(!host)return;
 const alias=routeNameAliases[r]||r,now=Date.now();
 if(!force&&alertCache&&alias===alertKey&&now-alertAt<REFRESH_MS){displayAlerts(alertCache);return}
 const ticket=++alertRequest;host.textContent='선택 노선 사고·공사·차단 속보 확인 중…';
 try{
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),14000);
  let response;
  try{response=await fetch(ALERT_API+'?route='+encodeURIComponent(r),{signal:ctl.signal,cache:'no-store',headers:{Accept:'application/json'}})}finally{clearTimeout(timer)}
  const result=await response.json();
  if(!response.ok)throw Error(result.reason||result.message||result.error||'통신 오류');
  if(!Array.isArray(result.items))throw Error('교통속보 응답 형식 오류');
  if(ticket!==alertRequest)return;
  alertCache=result.items;alertKey=alias;alertAt=now;alertUpdated=new Date(result.fetchedAt||now).toLocaleTimeString('ko-KR');
  displayAlerts(alertCache);
 }catch(e){if(ticket===alertRequest)displayAlerts([],String(e?.message||e))}
}

let refreshTimer=null;
function isTrafficVisible(){const el=$('oilTrafficContent');return !!(el&&el.isConnected&&!document.hidden&&el.getClientRects().length)}
function norm(v){return String(v||'').replace(/고속도로|선|도로|\s/g,'')}
function directionMatches(v,want){
 const s=String(v||'').trim();
 if(!s)return false;
 if(s.includes(want))return true;
 // The provider's numeric direction codes aren't assumed to be up or down.
 return false;
}
function classify(label){
 const v=String(label||'').trim();
 return ({'1':'원활','2':'서행','3':'정체'})[v]||(['정체','지체','원활','서행'].includes(v)?v:'');
}
function render(items,info){
 const host=$('oilTrafficContent');if(!host)return;
 if(info){host.innerHTML='<div class="oil-traffic-status">'+esc(info)+'</div>';return}
 const filtered=items.filter(x=>directionMatches(x.direction,direction));
 if(!filtered.length){
  host.innerHTML='<div class="oil-traffic-status">선택한 '+esc(route)+' · '+esc(direction)+'의 방향이 확인된 구간 정보가 없습니다. 이것은 정체가 없다는 뜻이 아닙니다. 로드플러스에서 실시간 정체·사고·CCTV를 확인할 수 있습니다.</div>';
  return;
 }
 const usable=filtered.filter(x=>Number.isFinite(x.speedKmh)||classify(x.congestionCode));
 if(!usable.length){
  host.innerHTML='<div class="oil-traffic-status">구간 소통정보는 수신되었지만 속도·혼잡도 항목을 확인할 수 없습니다.</div>';
  return;
 }
 const sorted=usable.slice().sort((a,b)=>(Number.isFinite(a.speedKmh)?a.speedKmh:9999)-(Number.isFinite(b.speedKmh)?b.speedKmh:9999));
 const counts={원활:0,서행:0,정체:0};
 sorted.forEach(item=>{const grade=classify(item.congestionCode);if(Object.hasOwn(counts,grade))counts[grade]++});
 const summary='<p class="oil-traffic-status">'+esc(route)+' · '+esc(direction)+' · 소통관측 '+sorted.length+'개 구간'+(lastObserved?' · 서버 조회 '+esc(lastObserved):'')+'</p><div class="oil-traffic-stats">'+[['정체',counts.정체,'jam'],['서행',counts.서행,'slow'],['원활',counts.원활,'clear']].map(([label,count,cls])=>'<span class="oil-traffic-pill '+cls+'">'+label+' <strong>'+count+'</strong></span>').join('')+'</div>';
 host.innerHTML=summary+sorted.slice(0,25).map(x=>{
  const section=x.section||'구간명 미제공',grade=classify(x.congestionCode);
  const suffix=[x.direction,grade,x.observedAt].filter(Boolean).join(' · ');
  return '<div class="oil-traffic-row"><div><strong>'+esc(section)+'</strong><small>'+esc(suffix||'한국도로공사 소통 자료')+'</small></div><div class="oil-traffic-speed">'+(Number.isFinite(x.speedKmh)?esc(Math.round(x.speedKmh))+' <small>km/h</small>':'속도 미확인')+'</div></div>';
 }).join('');
}
async function update(nextRoute,nextDirection,force=false){
 if(!$('oilTrafficContent'))return;
 const r=String(nextRoute||$('oilHighwayRouteMain')?.value||'경부고속도로');
 const d=String(nextDirection||document.querySelector('[data-highway-direction].active')?.dataset.highwayDirection||'상행');
 route=r;direction=d;
 updateAlerts(r,d,force);
 const key=norm(r);
 if(!force&&cached&&lastKey===key&&Date.now()-lastAt<REFRESH_MS){render(cached);return}
 const ticket=++sequence;
 render([], '한국도로공사 공식 '+r+' 소통정보를 불러오는 중입니다…');
 try{
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),14000);
  let response;
  try{response=await fetch(API+'?route='+encodeURIComponent(r)+'&_refresh='+Date.now(),{signal:ctl.signal,cache:'no-store',headers:{'Accept':'application/json'}})}finally{clearTimeout(timer)}
  const payload=await response.json();
  if(!response.ok){
   const code=String(payload.error||'');
   if(code==='EX_API_NOT_CONFIGURED')throw Error('한국도로공사 EX_API_KEY가 Cloudflare Worker에 등록되지 않았습니다. 서버 설정이 필요합니다. 새로고침만으로 해결되지 않습니다.');
   if(code==='EX_TRAFFIC_UPSTREAM_ERROR')throw Error('한국도로공사 실시간 자료 수신 실패 · '+String(payload.reason||payload.message||'API 상태 확인 필요'));
   throw Error(String(payload.message||payload.error||'API 연결 실패')+' (HTTP '+response.status+')');
  }
  if(!Array.isArray(payload.items))throw Error('교통정보 자료 형식 오류');
  if(ticket!==sequence)return;
  cached=payload.items;lastKey=key;lastAt=Date.now();lastObserved=new Date(payload.fetchedAt||Date.now()).toLocaleTimeString('ko-KR');
  if(!cached.length){render([], '선택 노선의 공식 소통자료가 조회되지 않았습니다. 정체가 없다는 뜻은 아닙니다.');return}
  render(cached);
 }catch(e){if(ticket===sequence)render([], '실시간 교통정보 조회 실패: '+String(e.message||'알 수 없는 오류')+'. 아래 로드플러스에서 직접 확인하세요.')}
}
window.oilTrafficUpdate=update;
window.oilTrafficMount=mount;
function mount(){
 const btn=$('oilTrafficRefresh');
 if(!btn)return;
 btn.onclick=()=>update($('oilHighwayRouteMain')?.value,document.querySelector('[data-highway-direction].active')?.dataset.highwayDirection,true);
 update();
 if(refreshTimer===null){refreshTimer=setInterval(()=>{if(isTrafficVisible())update($('oilHighwayRouteMain')?.value,document.querySelector('[data-highway-direction].active')?.dataset.highwayDirection,true)},REFRESH_MS)}
}
if($('oilTrafficRefresh'))mount();
})();