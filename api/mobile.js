/* Oilpick mobile home: authentic public Opinet data, no sample prices. */
(()=>{'use strict';
const API='https://oilpick-api.kenter6746060.workers.dev';
const LABELS=[['B027','휘발유'],['D047','경유'],['B034','고급휘발유'],['C004','실내등유'],['K015','LPG']];
const cache={averages:null,stations:null,stamp:'',error:''};
const fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const root=()=>document.getElementById('oilMobileHome');
async function fetchData(path){const c=new AbortController(),id=setTimeout(()=>c.abort(),14000);try{const r=await fetch(API+path,{signal:c.signal});const data=await r.json();if(!r.ok)throw Error(data.message||data.error||'오피넷 API 오류');return data}finally{clearTimeout(id)}}
function priceCards(){
 return LABELS.map(([id,name])=>{
  const v=cache.averages?.find(x=>x.fuelCode===id);
  const diff=Number(v?.difference);
  return '<div class="oil-mobile-fuel"><div class="sub">'+name+'</div><strong>'+(v?.price!=null?fmt(v.price)+' <small>원/L</small>':'조회 전')+'</strong><div class="delta">'+(v?.difference!=null?(diff>0?'+':'')+fmt(diff)+'원 전일 대비':'가격 업데이트 필요')+'</div></div>';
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
 const prices=priceCards();
 const rows=(cache.stations||[]).slice(0,5).map((st,i)=>{
  const term=[st.name,st.address].filter(Boolean).join(' ');
  const link='https://map.kakao.com/?q='+encodeURIComponent(term);
  return '<a class="oil-mobile-top-item" href="'+link+'" target="_blank" rel="noopener noreferrer"><span>'+(i+1)+'</span><span><span class="name">'+esc(st.name)+'</span><span class="sub">'+esc(st.address||st.brand||'위치 정보 확인')+'</span></span><span class="price">'+fmt(st.price)+'<small>원/L</small></span></a>';
 }).join('');
 box.innerHTML='<div class="sectionHead"><h2>종합현황</h2><span class="sub">오피넷 실제 데이터</span></div>'+
 '<section class="panel"><div class="oil-mobile-head"><h3>전국 유종별 평균가격</h3><button type="button" id="oilMobileRefresh" class="iconbtn">새로고침</button></div><div class="oil-mobile-prices">'+prices+'</div><p class="oil-mobile-source">'+(cache.stamp?esc(cache.stamp)+' 조회 · ':'')+'오피넷 전국 평균가격'+(cache.error?' · '+esc(cache.error):'')+'</p></section>'+
 '<section class="panel"><div class="oil-mobile-head"><h3>전국 최저가 TOP 5 · 휘발유</h3></div><div class="oil-mobile-top">'+(rows||'<p class="sub">실제 주유소 데이터를 확인 중입니다. 조회에 실패하면 임의 가격을 표시하지 않습니다.</p>')+'</div><div class="oil-mobile-actions"><button type="button" data-mobile-tab="1">GPS 주변 검색</button><button type="button" data-mobile-tab="5">가격 변동 그래프</button></div><p class="oil-mobile-source">최저가는 오피넷 실제 조회 결과입니다. 현장 가격과 다를 수 있습니다.</p></section>';
 box.querySelector('#oilMobileRefresh')?.addEventListener('click',load);
 box.querySelectorAll('[data-mobile-tab]').forEach(btn=>btn.onclick=()=>document.querySelector('#menu [data-tab="'+btn.dataset.mobileTab+'"]')?.click());
}
let busy=false;
async function load(){
 if(busy)return;busy=true;
 const button=root()?.querySelector('#oilMobileRefresh');if(button)button.disabled=true;
 try{
  const [a,b]=await Promise.allSettled([fetchData('/api/prices/average'),fetchData('/api/prices/lowest?fuel=gasoline&cnt=10')]);
  let errors=[];
  if(a.status==='fulfilled'){cache.averages=a.value.items||[]}else errors.push('평균가 수신 실패');
  if(b.status==='fulfilled'){cache.stations=b.value.items||[]}else errors.push('최저가 수신 실패');
  cache.stamp=new Date().toLocaleString('ko-KR');cache.error=errors.join(' · ');
 }finally{busy=false;paint()}
}
let loaded=false;
window.oilMobileAverageMount=()=>{paintNearbyAverages();if(!loaded){loaded=true;load()}};
window.oilMobileMount=()=>{
 const host=root();if(!host)return;
 paint();if(!loaded){loaded=true;load()}
};
if(root())window.oilMobileMount();else if(document.getElementById('oilMobileFuelAverages')&&!document.getElementById('oilMobileFuelAverages').hidden)window.oilMobileAverageMount();
})();