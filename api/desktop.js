/* OILPICK Desktop Dashboard — real Opinet API, no fabricated station prices. */
(()=>{'use strict';
const ENDPOINT='https://oilpick-api.kenter6746060.workers.dev';
const FUELS=[['gasoline','휘발유','B027'],['diesel','경유','D047'],['premium','고급휘발유','B034'],['kerosene','실내등유','C004'],['lpg','LPG','K015']];
const AREAS=[['','전국'],['01','서울'],['02','경기'],['03','강원'],['04','충북'],['05','충남'],['06','전북'],['20','광주·전남'],['08','경북'],['09','경남'],['10','부산'],['11','제주'],['14','대구'],['15','인천'],['17','대전'],['18','울산'],['19','세종']];
const fmt=n=>n==null||!Number.isFinite(+n)?'—':Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2});
const state={area:'',fuel:'gasoline',averages:[],stations:[],loading:false,error:'',stamp:'',chart:null,chartError:'',period:'daily',request:0,averageSource:'loading',averageDate:'',averageError:''};
const getRoot=()=>document.getElementById('oilDesktopDashboard');
const escape=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const fuelInfo=()=>FUELS.find(row=>row[0]===state.fuel)||FUELS[0];
function avgFor(key){
 const code=FUELS.find(f=>f[0]===key)?.[2];if(!code)return null;
 return state.averages.find(r=>String(r.fuelCode||'').trim().toUpperCase()===code)
 ||state.averages.find(r=>{const name=String(r.fuelName||'');return key==='gasoline'?name.includes('보통휘발유')||name==='휘발유':key==='diesel'?name.includes('경유'):key==='premium'?name.includes('고급휘발유'):key==='kerosene'?name.includes('등유'):key==='lpg'?name.includes('LPG'):false})||null;
}
function averageValue(key){return avgFor(key)?.price??null}
function dateLabel(){return state.averageSource==='api'?'오피넷 API · '+(state.averageDate||'조회 시점'):state.averageSource==='csv'?'업로드 CSV · 2026-12-06 (과거 자료)':state.averageSource==='loading'?'조회 중':'조회 실패'}
function button(label,data,cls=''){return '<button type="button" data-desktop="'+data+'" class="'+cls+'">'+label+'</button>'}
function metric(label,value,meta){return '<div class="oil-dash-card"><div class="kicker">'+escape(label)+'</div><div class="metric">'+value+'</div><div class="meta">'+escape(meta)+'</div></div>'}
function changeFor(key){const v=avgFor(key);return v?.difference==null?'전일 대비 정보 없음':'전일 대비 '+(Number(v.difference)>0?'+':'')+fmt(v.difference)+'원'}
function cards(){
 const fuels=FUELS.map(f=>metric('전국 '+f[1]+' 평균',fmt(averageValue(f[0]))+'<small> 원/L</small>',state.averageSource==='csv'?'2026-12-06 CSV · 실시간 아님':changeFor(f[0])));
 return '<section class="oil-dash-metrics oil-dash-fuel-metrics">'+fuels.join('')+'</section><p class="oil-dash-average-source" role="status">평균가격 자료: '+escape(dateLabel())+(state.averageError?' · '+escape(state.averageError):'')+'</p>';
}
function rows(){if(!state.stations.length)return '<tr><td colspan="4" class="oil-dash-empty">'+(state.error?escape(state.error):'선택 지역의 주유소 조회 결과가 없습니다.')+'</td></tr>';
return state.stations.slice(0,8).map((s,i)=>'<tr><td>'+(i+1)+'</td><td><div style="font-weight:700">'+escape(s.name)+'</div><div class="meta">'+escape(s.address||s.brand||'주소 정보 없음')+'</div></td><td><strong>'+fmt(s.price)+'</strong><span style="font-size:11px"> 원/L</span></td><td><a href="https://map.kakao.com/?q='+encodeURIComponent([s.name,s.address].filter(Boolean).join(' '))+'" target="_blank" rel="noopener noreferrer">지도 열기</a></td></tr>').join('')}
function savings(){const min=state.stations.length?Math.min(...state.stations.map(s=>+s.price)):null,avg=averageValue(state.fuel),lit=Number(document.getElementById('lit')?.value)||40;const amount=min!=null&&avg!=null?Math.max(0,(avg-min)*lit):null;
return '<div class="oil-dash-savings"><div class="kicker">선택 유종의 가격차 절감 추정</div><strong>'+fmt(amount)+(amount==null?'':'원')+'</strong><p>전국 평균가 − 검색된 최저가 × '+fmt(lit)+'L</p><p>우회 연료비·실제 도로거리·주행시간은 반영하지 않은 비교값입니다.</p></div>'}
function chart(){const data=state.chart?.[state.period]||[];const key=FUELS.findIndex(f=>f[0]===state.fuel);if(key>=4)return '<div class="oil-dash-empty">LPG 가격의 시계열 자료는 현재 업로드 CSV에 없습니다.</div>';
if(!data.length)return '<div class="oil-dash-empty">'+(state.chartError?'CSV 가격동향 불러오기 실패: '+escape(state.chartError):'가격동향 자료를 불러오는 중…')+'</div>';
const rows=data.slice(-30),values=rows.map(x=>Number(x[key+1])).filter(Number.isFinite);if(!values.length)return '<div class="oil-dash-empty">시계열 자료가 없습니다.</div>';
const mn=Math.min(...values),mx=Math.max(...values),low=Math.floor((mn-4)/10)*10,high=Math.ceil((mx+4)/10)*10,ran=Math.max(high-low,1),w=810,h=210,l=62,r=18,t=12,b=35;
const X=i=>l+(w-l-r)*i/Math.max(1,rows.length-1),Y=v=>t+(h-t-b)*(high-v)/ran;
const grid=Array.from({length:4},(_,i)=>{const val=low+ran*i/3;return '<line x1="'+l+'" x2="'+(w-r)+'" y1="'+Y(val)+'" y2="'+Y(val)+'" stroke="#e8eeea"/><text x="'+(l-9)+'" y="'+(Y(val)+4)+'" fill="#84928a" font-size="11" text-anchor="end">'+fmt(val)+'</text>'}).join('');
const path=rows.map((row,i)=>(i?'L':'M')+X(i).toFixed(2)+','+Y(+row[key+1]).toFixed(2)).join(' ');
const dates=[0,Math.round((rows.length-1)/2),rows.length-1].map(i=>'<text x="'+X(i)+'" y="'+(h-9)+'" font-size="11" text-anchor="middle" fill="#8a988e">'+escape(rows[i][0].slice(-5))+'</text>').join('');
return '<svg class="oil-dash-chart" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="오피넷 업로드 CSV 기반 '+escape(fuelInfo()[1])+' 최근 30일 가격 추이">'+grid+'<path d="'+path+'" stroke="#248465" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round"/>'+dates+'</svg>'}
function render(){const root=getRoot();if(!root)return;
const opts=(arr,val)=>arr.map(([v,title])=>'<option value="'+escape(v)+'"'+(v===val?' selected':'')+'>'+escape(title)+'</option>').join('');
root.innerHTML='<div class="oil-dash-head"><div><h1>전국 주유정보 스마트 대시보드</h1><p>오피넷 공식 유가 정보 · '+(state.stamp?escape(state.stamp)+' 조회':'최신 데이터 조회')+'</p></div><div class="oil-dash-controls"><select id="oilDesktopArea" aria-label="최저가 검색 지역">'+opts(AREAS,state.area)+'</select><select id="oilDesktopFuel" aria-label="비교 유종">'+opts(FUELS.map(f=>f.slice(0,2)),state.fuel)+'</select>'+button('새로고침','refresh')+'</div></div>'+
cards()+'<section class="oil-dash-card oil-dash-chart-feature"><div class="oil-dash-title"><h3>주유 가격 변동 추이 · '+escape(fuelInfo()[1])+'</h3><div class="oil-dash-periods">'+[['daily','일간'],['weekly','주간'],['monthly','월간']].map(([p,label])=>'<button type="button" data-oil-period="'+p+'" class="'+(state.period===p?'active':'')+'">'+label+'</button>').join('')+'</div>'+button('상세 그래프','trends','oil-dash-link')+'</div>'+chart()+'<p class="oil-dash-note">오피넷 CSV 가격 추이 · 일간 30일 / 주간 23주 / 월간 24개월 (월 최종 수록값) · 실시간 가격과 구별합니다.</p></section><div class="oil-dash-main"><section class="oil-dash-card"><div class="oil-dash-title"><h3>'+escape(AREAS.find(a=>a[0]===state.area)?.[1]||'전국')+' 주유소 최저가 TOP 8</h3>'+button('최대 20곳 더 보기','nearby','oil-dash-link')+'</div><div class="tablewrap"><table class="oil-dash-table"><thead><tr><th>순위</th><th>주유소</th><th>원/L</th><th>지도</th></tr></thead><tbody>'+rows()+'</tbody></table></div><p class="oil-dash-note">실제 오피넷 최저가 API 조회 결과 중 상위 8개입니다. 반경 검색은 ‘내 주변’ 메뉴에서 수행합니다.</p></section>'+
'<section class="oil-dash-card"><div class="oil-dash-title"><h3>주유비 비교·절감 분석</h3></div>'+savings()+'<div class="oil-dash-action">'+button('GPS 주변 주유소 검색','nearby')+button('고속도로 주유소','highway')+'</div><p class="oil-dash-note">주유소별 위치·길찾기는 지도 열기 버튼을 통해 카카오맵에서 확인합니다. 지도 API 키가 필요하지 않습니다.</p><p class="oil-dash-note">주유소 정보는 유가 신고 시점의 값이며 실제 현장 가격과 다를 수 있습니다.</p></section></div>'+
'<div class="oil-dash-bottom"><section class="oil-dash-card"><div class="oil-dash-title"><h3>전국 유종별 평균가격</h3>'+button('상세 가격동향','trends','oil-dash-link')+'</div><div class="oil-dash-mini-averages">'+FUELS.filter(f=>f[0]!=='lpg').map(f=>'<div><span>'+escape(f[1])+'</span><strong>'+fmt(averageValue(f[0]))+'원/L</strong></div>').join('')+'</div><p class="oil-dash-note">오피넷 평균가격 API 기준</p></section><section class="oil-dash-card"><div class="oil-dash-title"><h3>서비스 바로가기</h3></div><div class="oil-dash-action" style="flex-direction:column">'+button('실시간 가격 비교','live')+button('고속도로 상·하행 정보','highway')+button('공급사별 막대그래프','brands')+'</div><p class="oil-dash-note">고속도로 방향별 휴게소 데이터는 아직 공식 연동 전입니다.</p></section></div>'+
(state.loading?'<div class="oil-dash-note">실제 오피넷 데이터를 불러오는 중입니다…</div>':'');
root.querySelector('#oilDesktopArea').onchange=e=>{state.area=e.target.value;load(true)};
root.querySelector('#oilDesktopFuel').onchange=e=>{state.fuel=e.target.value;load(true)};
root.querySelectorAll('[data-oil-period]').forEach(btn=>btn.onclick=()=>{state.period=btn.dataset.oilPeriod;render()});
root.querySelectorAll('[data-desktop]').forEach(btn=>btn.onclick=()=>{const act=btn.dataset.desktop;if(act==='refresh')return load(true);const tab={nearby:1,highway:3,trends:5,brands:6,live:2}[act];if(tab!=null){document.querySelector('#menu [data-tab="'+tab+'"]')?.click();if(act==='live'){document.querySelector('[data-live-tab="lowest"]')?.click()}}});
}
async function request(path){const controller=new AbortController(),id=setTimeout(()=>controller.abort(),14000);try{const response=await fetch(ENDPOINT+path,{signal:controller.signal});const data=await response.json();if(!response.ok)throw Error(data.message||data.error||'오피넷 데이터 요청 실패');return data}finally{clearTimeout(id)}}
async function load(userTriggered=false){const root=getRoot();if(!root||window.innerWidth<1000)return;const token=++state.request;state.loading=true;state.error='';render();
const area=state.area,params=new URLSearchParams({fuel:state.fuel,cnt:'20'});if(area)params.set('area',area);
const [avg,low]=await Promise.allSettled([request('/api/prices/average'),request('/api/prices/lowest?'+params)]);
if(token!==state.request)return;
if(avg.status==='fulfilled'&&Array.isArray(avg.value.items)&&avg.value.items.length){
 state.averages=avg.value.items;state.averageSource='api';state.averageDate=new Date(avg.value.fetchedAt||Date.now()).toLocaleString('ko-KR');state.averageError='';
}else{
 state.averageError='실시간 평균가 조회 실패';
 if(state.chart?.daily?.length){
  const last=state.chart.daily.at(-1);
  state.averages=FUELS.slice(0,4).map((f,i)=>({fuelCode:f[2],fuelName:f[1],price:Number(last[i+1]),difference:null}));
  state.averageSource='csv';state.averageDate='2026-12-06';
 }else{state.averages=[];state.averageSource='error'}
}

if(low.status==='fulfilled'){state.stations=Array.isArray(low.value.items)?low.value.items:[];state.stamp=new Date(low.value.fetchedAt||Date.now()).toLocaleString('ko-KR')}else{state.stations=[];state.error=(low.reason?.message||'실제 주유소 조회에 실패했습니다.')}
state.loading=false;render();
}
function chartData(){
 fetch('./data/oil-price-trends.json').then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(data=>{
  state.chart=Object.fromEntries(['daily','weekly','monthly'].map(k=>[k,(data[k]||[]).map(row=>[row[0].length===5?'2026-'+row[0]:row[0],...row.slice(1)])]));
  if(state.averageSource==='error'&&state.chart.daily.length){
   const last=state.chart.daily.at(-1);
   state.averages=FUELS.slice(0,4).map((f,i)=>({fuelCode:f[2],fuelName:f[1],price:Number(last[i+1]),difference:null}));
   state.averageSource='csv';
  }
  render();
 }).catch(e=>{state.chartError=e.message;render()});
}

let started=false;function mount(){if(!getRoot())return;render();if(!started){started=true;chartData();load()}}
const observer=new MutationObserver(()=>{if(getRoot()&&!getRoot().dataset.mounted){getRoot().dataset.mounted='1';mount()}});
observer.observe(document.getElementById('view'),{childList:true});mount();
})();
