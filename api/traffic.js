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
 const host=el('oilTrafficAlerts');
 if(!host)return;
 const snap=state.snapshot,at=snap?.capturedAt,ts=Date.parse(at||''),age=Number.isFinite(ts)?Date.now()-ts:Infinity;
 const valid=Array.isArray(snap?.current)&&age>=0&&age<=48*HOUR;
 const today=valid&&localDay(ts)===TODAY();
 // Store two days for traceability, but only present today's bulletins to drivers.
 const rows=today?snap.current.filter(x=>norm(x.route)===norm(state.route)&&rowDirection(x)===state.direction):[];
 const verified=snap?.captureStatus==='ok'&&today&&age<=2*HOUR;
 if(!valid){
  host.innerHTML='<p style="margin:0;font-size:13px;color:#6b776f">아직 확인된 교통속보 저장 자료가 없습니다. <a href="https://www.roadplus.co.kr/sokbo" target="_blank" rel="noopener noreferrer">한국도로공사 속보 확인</a></p>';
  return;
 }
 const prefix=verified?'':'<div style="font-size:12px;color:#986d37;margin-bottom:6px">이전 저장 정보 · 최신 교통상황이 아닐 수 있습니다</div>';
 const texts=rows.slice(0,8).map(x=>'<div style="padding:9px 0;border-bottom:1px solid #e5eae6;font-size:14px;line-height:1.5">'+esc(String(x.text||'').slice(0,260))+'</div>').join('');
 host.innerHTML=prefix+(texts||'<p style="margin:0;font-size:13px;color:#6b776f">선택한 노선·방향에 대해 저장된 속보가 확인되지 않습니다. 교통 원활을 의미하지는 않습니다.</p>')+
 '<small style="display:block;margin-top:9px;font-size:11px;color:#718176">출처 한국도로공사 로드플러스 · 기준 '+esc(fmt(at))+' · '+(verified?'당일 확인 자료':'저장 자료')+' · <a href="https://www.roadplus.co.kr/sokbo" target="_blank" rel="noopener noreferrer">공식 속보 보기</a></small>';
}
async function load(force=false){
 if(state.request)return state.request;
 if(!force&&state.snapshot&&Date.now()-state.loadedAt<REFRESH_MS){render();return}
 state.request=(async()=>{
  try{
   const response=await fetch(FILE,{cache:'no-store'});
   if(!response.ok)throw Error('HTTP '+response.status);
   const data=await response.json();
   if(data?.schema!==1||!Array.isArray(data.current))throw Error('Invalid archive format');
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