/* Highway main screen: route and travel direction selection with a public-rest-stop reference list. */
(()=>{'use strict';
const FILE='./data/highway-rest-verified.json';
const $=s=>document.querySelector(s);
const esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let rows=null, error='', route='경부고속도로', direction='상행', request=null;
const kakao=text=>'https://map.kakao.com/?q='+encodeURIComponent(text);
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
 const title=$('#oilHighwayListTitle'),counter=$('#oilHighwayCount');
 const dirButtons=[...document.querySelectorAll('[data-highway-direction]')];
 dirButtons.forEach(b=>{const active=b.dataset.highwayDirection===direction;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active))});
 if(title)title.textContent=route+' · '+direction+' 휴게소 목록';
 if(!rows){list.textContent='공개 휴게소 목록을 불러오는 중입니다…';load();return}
 const found=rows.filter(item=>item.route===route&&(item.direction===direction||item.direction==='양방향'));
 if(counter)counter.textContent=found.length+'곳 (공개자료 일부, 완전한 목록 아님)';
 if(!found.length){
  list.innerHTML='<p class="oil-dash-empty">'+(error?'목록 불러오기 실패: '+esc(error):'선택 노선·방향에 등록된 휴게소 자료가 없습니다. 미등록을 휴게소가 없다는 의미로 해석하면 안 됩니다.')+'</p>';
  return;
 }
 list.innerHTML=found.slice(0,20).map(item=>{
  const term=route+' '+item.name+' 휴게소';
  const dirLabel=item.direction==='양방향'?'양방향':direction;
  const label=item.name.includes('휴게소')?item.name:item.name+' 휴게소';
  const officialSearch='https://data.ex.co.kr/';
  return '<details class="oil-highway-stop"><summary><div><div class="oil-highway-stop-name">'+esc(label)+'</div><div class="oil-highway-stop-sub">'+esc(route)+' · '+esc(dirLabel)+' · 위치 정보 참조</div></div></summary>'+
   '<div class="oil-highway-stop-body"><p>휴게소별 주유소 운영 여부, LPG·충전시설, 실시간 가격 및 진입 방향은 공식 데이터와 현장에서 추가 확인해야 합니다. 본 목록은 주행 순서가 아닙니다.</p>'+
   '<a href="'+kakao(term)+'" target="_blank" rel="noopener noreferrer">카카오맵에서 위치 확인</a>'+
   '<a href="'+kakao(route+' '+direction+' '+item.name+' 주유소')+'" target="_blank" rel="noopener noreferrer">주유소 검색</a>'+
   '<a href="'+officialSearch+'" target="_blank" rel="noopener noreferrer">한국도로공사 자료</a></div></details>';
 }).join('');
}
function mount(){
 const selector=$('#oilHighwayRouteMain');if(!selector)return;
 selector.value=route;
 selector.onchange=()=>{route=selector.value;show()};
 document.querySelectorAll('[data-highway-direction]').forEach(btn=>{
  btn.onclick=()=>{direction=btn.dataset.highwayDirection;show()};
 });
 show();
}
window.oilHighwayMount=mount;
if($('#oilHighwayRouteMain'))mount();
})();