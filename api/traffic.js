/* Oilpick highway brief: show only relevant Korea Expressway SMS alerts. */
(()=>{'use strict';
const ENDPOINT='https://oilpick-api.kenter6746060.workers.dev/api/highway/alerts';
const TTL=120000;
const FAILURE_TTL=10*60*1000;
let pauseUntil=0;
const state={route:'',direction:'',pending:0,cache:new Map(),timer:null};
const el=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function normal(v){return String(v||'').replace(/고속도로|선|도로|[\s·-]/g,'')}
function wantedRoute(name){return normal(name)}
function matchesRoute(row,route){
 const road=normal(row.road||'');
 return !!road&&road===wantedRoute(route);
}
function directionOf(row){
 const raw=[row.dirText,row.point,row.text].filter(Boolean).join(' ');
 // Only use explicit up/down wording. Destination names can vary between roads.
 const up=/상행|서울\s*방향|상행선/.test(raw),down=/하행|부산\s*방향|하행선/.test(raw);
 if(up&&!down)return '상행';
 if(down&&!up)return '하행';
 return '';
}
function lineText(row){
 const p=String(row.point||'').trim();
 let message=String(row.text||'').replace(/[\r\n\t]+/g,' ').replace(/\s{2,}/g,' ').trim();
 if(message.length>165)message=message.slice(0,162)+'…';
 return (p&&!message.includes(p)?p+' · ':'')+message;
}
function render(rows,status,observed){
 const box=el('oilTrafficAlerts');if(!box)return;
 const exact=rows.filter(x=>directionOf(x)===state.direction);
 // Do not assign direction-unknown alerts to the user's chosen direction.
 const selected=exact.slice(0,8);
 const heading='';
 if(!rows.length){
  const note=status==='error'?'현재 공식 속보를 연결하지 못했습니다.':status==='loading'?'선택 구간 속보 확인 중…':'선택 노선에 등록된 속보가 없습니다. 원활하다는 의미는 아닙니다.';
  box.innerHTML='<p style="margin:0;font-size:13px;color:#6f7c74">'+esc(note)+' <a href="https://www.roadplus.co.kr/sokbo" target="_blank" rel="noopener noreferrer">공식 속보 보기</a></p>';
  return;
 }
 if(!selected.length){
  box.innerHTML=heading+'<p class="oil-traffic-status" style="margin:0">선택한 방향에 해당하는 확인된 속보가 없습니다. <a href="https://www.roadplus.co.kr/sokbo" target="_blank" rel="noopener noreferrer">원문 보기</a></p>';
  return;
 }
 const rendered=selected.map(x=>{
  const unclear=!directionOf(x);
  const kind=String(x.kind||'').trim();
  const day=[x.date,x.hour].filter(Boolean).join(' ');
  const mark=unclear?' <small style="font-size:11px;color:#8a796a">(방향 미확인)</small>':'';
  return '<div style="padding:9px 0;border-bottom:1px solid #e1e7e3;font-size:14px;line-height:1.5">'+(kind?'<strong>'+esc(kind)+' </strong>':'')+esc(lineText(x))+mark+(day?'<small style="display:block;color:#76847c;font-size:11px">'+esc(day)+'</small>':'')+'</div>';
 }).join('');
 box.innerHTML=heading+rendered+'<div style="font-size:11px;color:#718176;margin-top:8px">출처 한국도로공사 · '+(observed?'조회 '+esc(observed)+' · ':'')+'최대 8건 · <a href="https://www.roadplus.co.kr/sokbo" target="_blank" rel="noopener noreferrer">속보 전체 보기</a></div>';
}
async function update(route,direction,force=false){
 if(!el('oilTrafficAlerts'))return;
 state.route=String(route||el('oilHighwayRouteMain')?.value||'경부고속도로');
 state.direction=String(direction||document.querySelector('[data-highway-direction].active')?.dataset.highwayDirection||'상행');
 const key=wantedRoute(state.route);
 const cached=state.cache.get(key);
 if(Date.now()<pauseUntil){if(cached)render(cached.rows,'ok',cached.stamp);else render([],'error','');return}
 if(!force&&cached&&Date.now()-cached.at<TTL){render(cached.rows,'ok',cached.stamp);return}
 const req=++state.pending;
 if(cached){render(cached.rows,'ok',cached.stamp)}else render([],'loading','');
 try{
  const ctl=new AbortController(),id=setTimeout(()=>ctl.abort(),10000);
  let response;
  try{response=await fetch(ENDPOINT+'?route='+encodeURIComponent(state.route),{signal:ctl.signal,cache:'no-store',headers:{Accept:'application/json'}})}
  finally{clearTimeout(id)}
  if(!response.ok)throw Error('HTTP_'+response.status);
  const payload=await response.json();
  if(!Array.isArray(payload.items))throw Error('INVALID_ALERT_DATA');
  if(req!==state.pending)return;
  const rows=payload.items.filter(x=>matchesRoute(x,state.route)&&x.text);
  const stamp=new Date(payload.fetchedAt||Date.now()).toLocaleTimeString('ko-KR');
  state.cache.set(key,{rows,stamp,at:Date.now()});
  render(rows,'ok',stamp);
 }catch(e){
  if(req!==state.pending)return;
  pauseUntil=Date.now()+FAILURE_TTL;
  if(cached)render(cached.rows,'ok',cached.stamp);
  else render([],'error','');
  console.warn('Highway SMS source unavailable',String(e?.message||e));
 }
}
function mount(){
 const btn=el('oilTrafficRefresh');
 if(btn)btn.onclick=()=>update(el('oilHighwayRouteMain')?.value,document.querySelector('[data-highway-direction].active')?.dataset.highwayDirection,true);
 update();
 if(state.timer===null)state.timer=setInterval(()=>{
  if(!document.hidden&&el('oilTrafficAlerts')?.getClientRects().length)update(state.route,state.direction,true);
 },TTL);
}
window.oilTrafficUpdate=update;
window.oilTrafficMount=mount;
if(el('oilTrafficAlerts'))mount();
})();