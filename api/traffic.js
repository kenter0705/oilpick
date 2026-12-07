/* Oilpick highway traffic: shared Roadplus 48-hour archive. No per-view upstream calls. */
(()=>{'use strict';
const FILE='./data/highway-traffic-48h.json';
const REFRESH_MS=120000;
const HOUR=3600000;
const state={route:'경부고속도로',direction:'상행',snapshot:null,loadedAt:0,request:null,timer:null,error:''};
const el=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=v=>String(v||'').replace(/고속도로|선|도로|[\s·\-]/g,'');
const fmt=v=>new Date(v).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const localDay=v=>new Date(v).toLocaleDateString('en-CA',{timeZone:'Asia/Seoul'});
const TODAY=()=>localDay(Date.now());
function rowDirection(row){
 const d=String(row.direction||'');
 if(d==='상행'||d==='하행')return d;
 // Direction destinations are road-specific: only map Seoul/Busan for Gyeongbu.
 if(norm(state.route)==='경부'){
  if(d==='서울방향'||d==='서울')return '상행';
  if(d==='부산방향'||d==='부산')return '하행';
 }
 return null;
}
function render(){
 const host=el('oilTrafficAlerts');if(!host)return;
 const snap=state.snapshot;
 const day=TODAY();
 // Trust only individual entries with today's official date.
 const current=Array.isArray(snap?.current)&&snap.date===day?snap.current:[];
 const at=snap?.date===day?snap.capturedAt:null,ts=Date.parse(at||'');
 const age=Number.isFinite(ts)?Date.now()-ts:Infinity;
 const valid=age>=0&&age<=24*HOUR;
 const rows=valid?current.filter(x=>x.eventDate===day&&norm(x.route)===norm(state.route)&&rowDirection(x)===state.direction):[];
 const verified=snap?.captureStatus==='ok'&&valid&&age<=2*HOUR;
 if(!valid){
  host.innerHTML='<p style="margin:0;font-size:13px;color:#6b776f">오늘 확인된 교통속보가 아직 없습니다. <a href="https://www.roadplus.co.kr/sokbo" target="_blank" rel="noopener noreferrer">공식 속보 확인</a></p>';
  return;
 }
 const source=verified?'당일 확인':'마지막 당일 저장';
 const prefix=verified?'':'<small style="display:block;font-size:11px;color:#986d37;margin-bottom:6px">최신 수집 미확인 · 마지막 당일 저장 정보</small>';
 const texts=rows.slice(0,8).map(x=>{
  const time=(String(x.text||'').match(/(?:[01]?\\d|2[0-3]):[0-5]\\d/)||[])[0]||'';
  return '<div style="padding:8px 0;border-bottom:1px solid #e5eae6;font-size:14px;line-height:1.5">'+esc(String(x.text||'').slice(0,260))+(time?'<small style="display:block;font-size:11px;color:#718176">속보 표기 시각 '+esc(time)+'</small>':'')+'</div>';
 }).join('');
 host.innerHTML=prefix+(texts||'<p style="margin:0;font-size:13px;color:#6b776f">선택 노선·방향에 오늘 날짜로 확인된 속보가 없습니다. 원활을 뜻하지는 않습니다.</p>')+
 '<small style="display:block;margin-top:9px;font-size:11px;color:#718176">출처 한국도로공사 · '+esc(day)+' · 저장 기준 '+esc(fmt(at))+' · '+source+' · <a href="https://www.roadplus.co.kr/sokbo" target="_blank" rel="noopener noreferrer">전체 속보</a></small>';
}
async function load(force=false){
 if(state.request)return state.request;
 if(!force&&state.snapshot&&Date.now()-state.loadedAt<REFRESH_MS){render();return}
 state.request=(async()=>{
  try{
   const response=await fetch(FILE,{cache:'no-store'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const data=await response.json();
   if(data?.schema!==2||!Array.isArray(data.current))throw Error('Invalid archive format');
   state.snapshot=data;state.loadedAt=Date.now();state.error='';
  }catch(e){state.error=String(e?.message||e)}
  finally{state.request=null;render()}
 })();
 return state.request;
}
function update(route,direction,force=false){
 state.route=String(route||el('oilHighwayRouteMain')?.value||state.route);
 state.direction=String(direction||document.querySelector('[data-highway-direction].active')?.dataset.highwayDirection||state.direction);
 // Dropdown changes read the same saved JSON; they do not request another provider API.
 render();
 if(!state.snapshot||force)load(force);
}
function mount(){
 const b=el('oilTrafficRefresh');
 if(b)b.onclick=()=>load(true);
 update();
 if(state.timer===null)state.timer=setInterval(()=>{
  if(!document.hidden&&el('oilTrafficAlerts')?.getClientRects().length)load(true);
 },REFRESH_MS);
}
window.oilTrafficUpdate=update;
window.oilTrafficMount=mount;
if(el('oilTrafficAlerts'))mount();
})();