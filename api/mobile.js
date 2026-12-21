/* Oilpick mobile home: authentic public Opinet data, no sample prices. */
(()=>{'use strict';
const API='https://oilpick-api.kenter6746060.workers.dev';
const LABELS=[['B027','휘발유'],['D047','경유'],['K015','LPG'],['B034','고급휘발유'],['C004','실내등유']];
const cache={averages:null,stations:null,stamp:'',error:'',averageAt:'',lowestAt:''};
const BACKUP_KEY='oilpick-daily-last-good-v1';
const dateLabel=v=>{const t=Date.parse(v||'');return Number.isFinite(t)?new Date(t).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):'기준일 미확인'};
const fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const root=()=>document.getElementById('oilMobileHome');
async function fetchData(path){const c=new AbortController(),id=setTimeout(()=>c.abort(),14000);try{const r=await fetch(API+path,{signal:c.signal});const data=await r.json();if(!r.ok)throw Error(data.message||data.error||'오피넷 API 오류');return data}finally{clearTimeout(id)}}
function priceCards(){
 return LABELS.map(([id,name])=>{
  const v=cache.averages?.find(x=>x.fuelCode===id);
  const diff=Number(v?.difference);
  return '<div class="oil-mobile-fuel"><div class="sub">'+name+'</div><strong>'+(v?.price!=null?fmt(v.price)+' <small>원/L</small>':'조회 전')+'</strong><div class="delta">'+(v?.difference!=null?(diff>0?'+':'')+fmt(diff)+'원 전일 대비':'가격 업데이트 필요')+'</div><small style="display:block;font-size:11px;color:#7a877e">기준 '+esc(dateLabel(cache.averageAt))+'</small></div>';
 }).join('');
}
function paintNearbyAverages(){
 const box=document.getElementById('oilMobileFuelAverages');
 if(!box)return;
 box.innerHTML='<div class="oil-mobile-head"><h3>전국 유종별 평균가격</h3><button type="button" class="iconbtn" id="oilMobileNearbyRefresh">새로고침</button></div><div class="oil-mobile-prices">'+priceCards()+'</div><p class="oil-mobile-source">'+(cache.stamp?esc(cache.stamp)+' 조회 · ':'')+'오피넷 API 기준'+(cache.error?' · '+esc(cache.error):'')+'</p>';
 box.querySelector('#oilMobileNearbyRefresh')?.addEventListener('click',load);
}
function paint(){
 paintNearbyAverages();
 const box=root();if(!box)return;
 const prices=priceCards(); const shortcuts='<div class="approved-shortcuts">'+[[1,'◎','내 주변'],[2,'♧','지역별'],[3,'▣','고속도로'],[4,'↝','경로별'],[5,'▥','가격동향'],[6,'▤','공급사별'],[8,'▦','계산기'],[7,'☆','즐겨찾기']].map(([i,icon,label])=>'<button type="button" data-mobile-tab="'+i+'"><b>'+icon+'</b>'+label+'</button>').join('')+'<a href="./oilpick-bicycle.html"><b>🚲</b>자전거 길</a></div>';
 const rows=(cache.stations||[]).slice(0,5).map((st,i)=>{
  const term=[st.name,st.address].filter(Boolean).join(' ');
  const link='https://map.kakao.com/?q='+encodeURIComponent(term);
  return '<a class="oil-mobile-top-item" href="'+link+'" target="_blank" rel="noopener noreferrer"><span>'+(i+1)+'</span><span><span class="name">'+esc(st.name)+'</span><span class="sub">'+esc(st.address||st.brand||'위치 정보 확인')+'</span></span><span class="price">'+fmt(st.price)+'<small>원/L</small><small style="display:block;font-size:11px;color:#7a877e">기준 '+esc(dateLabel(cache.lowestAt))+'</small></span></a>';
 }).join('');
 box.innerHTML='<div class="sectionHead"><h2>종합현황</h2><span class="sub">오피넷 실제 데이터</span></div>'+
 '<section class="panel"><div class="oil-mobile-head"><h3>전국 유종별 평균가격</h3><button type="button" id="oilMobileRefresh" class="iconbtn">새로고침</button></div><div class="oil-mobile-prices">'+prices+'</div><p class="oil-mobile-source">'+(cache.stamp?esc(cache.stamp)+' 조회 · ':'')+'오피넷 전국 평균가격'+(cache.error?' · '+esc(cache.error):'')+'</p></section>'+shortcuts+
 '<section class="panel"><div class="oil-mobile-head"><h3>전국 최저가 TOP 5 · 휘발유</h3></div><div class="oil-mobile-top">'+(rows||'<p class="sub">실제 주유소 데이터를 확인 중입니다. 조회에 실패하면 임의 가격을 표시하지 않습니다.</p>')+'</div><div class="oil-mobile-actions"><button type="button" data-mobile-tab="1">GPS 주변 검색</button><button type="button" data-mobile-tab="5">가격 변동 그래프</button></div><p class="oil-mobile-source">최저가는 오피넷 실제 조회 결과입니다. 현장 가격과 다를 수 있습니다.</p></section>';
 box.querySelector('#oilMobileRefresh')?.addEventListener('click',load);
 box.querySelectorAll('[data-mobile-tab]').forEach(btn=>btn.onclick=()=>document.querySelector('#menu [data-tab="'+btn.dataset.mobileTab+'"]')?.click());
}
let busy=false;
async function load(){
 if(busy)return;busy=true;
 const publicPromise=window.OilpickFuelSnapshots?.get().catch(()=>null);
 const button=root()?.querySelector('#oilMobileRefresh');if(button)button.disabled=true;
 try{
  // Browsers read the single daily server snapshot, never call Opinet per visitor.
  const response=await fetch('./data/daily-prices.json',{cache:'no-store'});
  if(!response.ok)throw Error('저장된 가격 자료를 읽을 수 없습니다.');
  const snapshot=await response.json();
  if(snapshot.averages?.items?.length||snapshot.lowest?.gasoline?.items?.length)try{localStorage.setItem(BACKUP_KEY,JSON.stringify(snapshot))}catch{}
  if(snapshot.averages?.items?.length){cache.averages=snapshot.averages.items;cache.averageAt=snapshot.averages.collectedAt||''}
  if(snapshot.lowest?.gasoline?.items?.length){cache.stations=snapshot.lowest.gasoline.items;cache.lowestAt=snapshot.lowest.gasoline.collectedAt||''}
  const times=[snapshot.averages?.collectedAt,snapshot.lowest?.gasoline?.collectedAt].filter(Boolean);
  cache.stamp=times.length?new Date(Math.min(...times.map(t=>new Date(t).getTime()))).toLocaleString('ko-KR'):'';
  cache.error=times.length?'서버 저장 자료 · 수집 시각 기준':'수집된 실제 가격이 아직 없습니다.';
 }catch(e){
  try{
   const old=JSON.parse(localStorage.getItem(BACKUP_KEY)||'null');
   if(!old?.averages?.items?.length&&!old?.lowest?.gasoline?.items?.length)throw Error('No backup');
   if(old?.averages?.items?.length){cache.averages=old.averages.items;cache.averageAt=old.averages.collectedAt||''}
   if(old?.lowest?.gasoline?.items?.length){cache.stations=old.lowest.gasoline.items;cache.lowestAt=old.lowest.gasoline.collectedAt||''}
   cache.error='새 가격 수신 실패 · 이전 저장 자료 사용 · 각 가격 아래 기준일 확인';
  }catch{cache.error='가격 수신 및 저장 자료 조회 실패: '+String(e.message||e)}
 }
 finally{
  const shared=await publicPromise;
  if(shared&&(!cache.averages?.length||Date.parse(shared.collectedAt)>=Date.parse(cache.averageAt))){cache.averages=shared.items;cache.averageAt=shared.collectedAt;cache.stamp=new Date(shared.collectedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'});cache.error='북러브 공개 API · 실제 수집 시각'+(shared.stale?' · 이전 정상 자료(갱신 지연)':'');}
  busy=false;paint()
 }
}
let loaded=false;
window.oilMobileAverageMount=()=>{paintNearbyAverages();if(!loaded){loaded=true;load()}};
window.oilMobileMount=()=>{
 const host=root();if(!host)return;
 paint();if(!loaded){loaded=true;load()}
};
if(root())window.oilMobileMount();else if(document.getElementById('oilMobileFuelAverages')&&!document.getElementById('oilMobileFuelAverages').hidden)window.oilMobileAverageMount();
setInterval(()=>{const strip=document.getElementById('oilMobileFuelAverages');if(!document.hidden&&(root()||(strip&&!strip.hidden)))load()},30*60*1000);
})();