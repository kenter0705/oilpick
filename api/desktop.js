/* OILPICK Desktop Dashboard — real Opinet API, no fabricated station prices. */
(()=>{'use strict';
const ENDPOINT='https://oilpick-api.kenter6746060.workers.dev';
const FUELS=[['gasoline','휘발유','B027'],['diesel','경유','D047'],['premium','고급휘발유','B034'],['kerosene','실내등유','C004'],['lpg','LPG','K015']];
const AREAS=[['','전국'],['01','서울'],['02','경기'],['03','강원'],['04','충북'],['05','충남'],['06','전북'],['20','광주·전남'],['08','경북'],['09','경남'],['10','부산'],['11','제주'],['14','대구'],['15','인천'],['17','대전'],['18','울산'],['19','세종']];
const fmt=n=>n==null||!Number.isFinite(+n)?'—':Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2});
const state={area:'',fuel:'gasoline',averages:[],stations:[],loading:false,error:'',stamp:'',chart:null,chartError:'',period:'daily',request:0,averageSource:'loading',averageDate:'',averageError:'',refinery:null,refineryError:'',refineryMonths:12};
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

/* CSV history + actual API snapshots. Saved on this browser only until server-side history storage is provisioned. */
const HISTORY_KEY='oilpick-national-avg-snapshots-v1';
let sourceDaily=[],snapshots=[],remoteSnapshots=[];
function validDate(raw){const v=String(raw||'').replace(/[^0-9]/g,'');if(!/^[0-9]{8}$/.test(v))return null;const y=v.slice(0,4),m=v.slice(4,6),d=v.slice(6,8);const t=new Date(y+'-'+m+'-'+d+'T00:00:00Z');return Number.isNaN(t.getTime())||t.toISOString().slice(0,10)!==y+'-'+m+'-'+d?null:y+'-'+m+'-'+d}
function localDate(){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const v={};for(const p of parts)v[p.type]=p.value;return v.year+'-'+v.month+'-'+v.day}
function restoreSnapshots(){try{const stored=JSON.parse(localStorage.getItem(HISTORY_KEY)||'[]');snapshots=Array.isArray(stored)?stored.filter(r=>Array.isArray(r)&&/^\d{4}-\d{2}-\d{2}$/.test(r[0])):[]}catch{snapshots=[]}}
function recordSnapshot(items){
 if(!Array.isArray(items)||!items.length)return;
 const lookup=FUELS.slice(0,4).map(f=>items.find(it=>String(it.fuelCode||'').trim().toUpperCase()===f[2]));
 if(lookup.some(it=>!it||it.price==null||!Number.isFinite(Number(it.price))))return;
 const day=validDate(lookup[0].tradeDate)||localDate();
 const row=[day,...lookup.map(it=>Number(it.price))];
 const newestInCSV=sourceDaily.at(-1)?.[0]||'';
 if(day<=newestInCSV)return;
 snapshots=[...snapshots.filter(r=>r[0]!==day),row].sort((a,b)=>a[0].localeCompare(b[0])).slice(-365);
 try{localStorage.setItem(HISTORY_KEY,JSON.stringify(snapshots))}catch{}
 rebuildPriceHistory();
}
function rebuildPriceHistory(){
 if(!state.chart)return;
 const firstMissing=sourceDaily.at(-1)?.[0]||'';const mergedSnapshots=new Map([...remoteSnapshots,...snapshots].filter(row=>row[0]>firstMissing).map(row=>[row[0],row]));const fresh=[...mergedSnapshots.values()].sort((a,b)=>a[0].localeCompare(b[0]));
 state.chart.daily=[...sourceDaily,...fresh];
 const weekRows=state.chart.weeklyBase||[];
 // Historical weekly rows are Sunday observations; API rows are new observed dates, not weekly averages.
 const lastWeek=weekRows.at(-1)?.[0]||'';
 const weeklyExtra=new Map();
 for(const row of fresh){if(row[0]<=lastWeek)continue;const date=new Date(row[0]+'T00:00:00Z');const weekDate=new Date(date);weekDate.setUTCDate(date.getUTCDate()-date.getUTCDay());const key=weekDate.toISOString().slice(0,10);weeklyExtra.set(key,row)}
 state.chart.weekly=[...weekRows,...[...weeklyExtra.values()].sort((a,b)=>a[0].localeCompare(b[0]))];
 const months=new Map((state.chart.monthlyBase||[]).map(row=>[row[0].slice(0,7),row]));
 for(const row of fresh)months.set(row[0].slice(0,7),[row[0].slice(0,7),...row.slice(1)]);
 state.chart.monthly=[...months.values()].sort((a,b)=>a[0].localeCompare(b[0]));
}
restoreSnapshots();
function chart(){const data=state.chart?.[state.period]||[];const key=FUELS.findIndex(f=>f[0]===state.fuel);if(key>=4)return '<div class="oil-dash-empty">LPG 가격의 시계열 자료는 현재 업로드 CSV에 없습니다.</div>';
if(!data.length)return '<div class="oil-dash-empty">'+(state.chartError?'CSV 가격동향 불러오기 실패: '+escape(state.chartError):'가격동향 자료를 불러오는 중…')+'</div>';
const rows=data.slice(state.period==='monthly'?-24:state.period==='weekly'?-23:-30),values=rows.map(x=>Number(x[key+1])).filter(Number.isFinite);if(!values.length)return '<div class="oil-dash-empty">시계열 자료가 없습니다.</div>';
const mn=Math.min(...values),mx=Math.max(...values),low=Math.floor((mn-4)/10)*10,high=Math.ceil((mx+4)/10)*10,ran=Math.max(high-low,1),w=810,h=210,l=62,r=18,t=12,b=35;
const X=i=>l+(w-l-r)*i/Math.max(1,rows.length-1),Y=v=>t+(h-t-b)*(high-v)/ran;
const grid=Array.from({length:4},(_,i)=>{const val=low+ran*i/3;return '<line x1="'+l+'" x2="'+(w-r)+'" y1="'+Y(val)+'" y2="'+Y(val)+'" stroke="#e8eeea"/><text x="'+(l-9)+'" y="'+(Y(val)+4)+'" fill="#84928a" font-size="11" text-anchor="end">'+fmt(val)+'</text>'}).join('');
const path=rows.map((row,i)=>(i?'L':'M')+X(i).toFixed(2)+','+Y(+row[key+1]).toFixed(2)).join(' ');
const dates=[0,Math.round((rows.length-1)/2),rows.length-1].map(i=>'<text x="'+X(i)+'" y="'+(h-9)+'" font-size="11" text-anchor="middle" fill="#8a988e">'+escape(rows[i][0].slice(-5))+'</text>').join('');
const points=rows.map((row,i)=>'<circle cx="'+X(i).toFixed(2)+'" cy="'+Y(Number(row[key+1])).toFixed(2)+'" r="3.2" fill="#ffffff" stroke="#248465" stroke-width="1.7"><title>'+escape(row[0]+' · '+fmt(row[key+1])+'원/L')+'</title></circle>').join('');
return '<svg class="oil-dash-chart" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="오피넷 업로드 CSV 기반 '+escape(fuelInfo()[1])+' 가격 추이">'+grid+'<path d="'+path+'" stroke="#248465" stroke-width="1.8" fill="none" stroke-linejoin="round" stroke-linecap="round"/>'+points+dates+'</svg>'}

function refineryChart(){
 const series=state.refinery?.rows||[];
 if(!series.length)return '<p class="oil-dash-empty">'+(state.refineryError?'정유사 월간 자료를 불러올 수 없습니다: '+escape(state.refineryError):'정유사 월간 자료 불러오는 중…')+'</p>';
 const rows=series.slice(-state.refineryMonths), names=state.refinery.companies,colors=['#196b4c','#d96748','#387ec0','#b38b43'];
 const values=rows.flatMap(r=>r.slice(1,5)).filter(v=>Number.isFinite(v));
 const ymin=Math.floor((Math.min(...values)-18)/50)*50,ymax=Math.ceil((Math.max(...values)+18)/50)*50,delta=Math.max(ymax-ymin,1);
 const w=960,h=280,left=68,right=22,top=16,bottom=38;
 const X=i=>left+(w-left-right)*i/Math.max(rows.length-1,1);
 const Y=n=>top+(h-top-bottom)*(ymax-n)/delta;
 const ticks=Array.from({length:5},(_,i)=>{const n=ymin+delta*i/4;return '<line x1="'+left+'" x2="'+(w-right)+'" y1="'+Y(n)+'" y2="'+Y(n)+'" stroke="#e9efea" stroke-width="1"/><text x="'+(left-10)+'" y="'+(Y(n)+4)+'" text-anchor="end" font-size="12" fill="#89958d">'+Math.round(n).toLocaleString('ko-KR')+'</text>'}).join('');
 const tickIndex=rows.map((r,i)=>i).filter(i=>i===0||i===rows.length-1||i%Math.max(1,Math.floor(rows.length/6))===0);
 const xticks=tickIndex.map(i=>'<text x="'+X(i)+'" y="'+(h-10)+'" text-anchor="middle" font-size="11" fill="#7b897e">'+escape(rows[i][0])+'</text>').join('');
 const lines=names.map((name,j)=>{
  const d=rows.map((r,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(r[j+1]).toFixed(1)).join(' ');
  const last=rows.at(-1)[j+1],lineColor=colors[j];
  const dots=rows.map((r,i)=>'<circle cx="'+X(i)+'" cy="'+Y(r[j+1])+'" r="3" fill="#fff" stroke="'+lineColor+'" stroke-width="1.5"><title>'+escape(r[0]+' · '+name+' · '+r[j+1].toLocaleString('ko-KR')+'원/L')+'</title></circle>').join('');
  return '<path d="'+d+'" stroke="'+lineColor+'" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none"/>'+dots+'<circle cx="'+X(rows.length-1)+'" cy="'+Y(last)+'" r="4" fill="'+lineColor+'" stroke="white" stroke-width="2"/>';
 }).join('');
 const last=rows.at(-1);
 const legend=names.map((name,i)=>'<div class="oil-refinery-legend-item"><span class="oil-refinery-swatch" style="background:'+colors[i]+'"></span><span>'+escape(name)+'</span><strong>'+last[i+1].toLocaleString('ko-KR',{maximumFractionDigits:2})+' <small>원/L</small></strong></div>').join('');
 return '<div class="oil-refinery-legend">'+legend+'</div><svg viewBox="0 0 '+w+' '+h+'" class="oil-dash-chart" role="img" aria-label="정유사별 최근 '+rows.length+'개월 월간 판매가격 추이">'+ticks+lines+xticks+'</svg><div class="oil-refinery-foot"><span>자료 기간 '+escape(rows[0][0])+' ~ '+escape(last[0])+'</span><span>점 위에 마우스를 올리면 해당 월 가격 표시</span></div>';
}
async function loadRefinery(){
 try{const response=await fetch('./data/refinery-monthly.json');if(!response.ok)throw Error('HTTP '+response.status);const json=await response.json();if(!Array.isArray(json.rows)||!Array.isArray(json.companies))throw Error('데이터 구조 오류');state.refinery=json}
 catch(e){state.refineryError=e.message}
 render();
}
function render(){const root=getRoot();if(!root)return;
const opts=(arr,val)=>arr.map(([v,title])=>'<option value="'+escape(v)+'"'+(v===val?' selected':'')+'>'+escape(title)+'</option>').join('');
root.innerHTML='<div class="oil-dash-head"><div><h1>전국 주유정보 스마트 대시보드</h1><p>오피넷 공식 유가 정보 · '+(state.stamp?escape(state.stamp)+' 조회':'최신 데이터 조회')+'</p></div><div class="oil-dash-controls"><select id="oilDesktopArea" aria-label="최저가 검색 지역">'+opts(AREAS,state.area)+'</select><select id="oilDesktopFuel" aria-label="비교 유종">'+opts(FUELS.map(f=>f.slice(0,2)),state.fuel)+'</select>'+button('새로고침','refresh')+'</div></div>'+
cards()+'<section class="oil-dash-card oil-dash-chart-feature"><div class="oil-dash-title"><h3>주유 가격 변동 추이 · '+escape(fuelInfo()[1])+'</h3><div class="oil-dash-periods">'+[['daily','일간'],['weekly','주간'],['monthly','월간']].map(([p,label])=>'<button type="button" data-oil-period="'+p+'" class="'+(state.period===p?'active':'')+'">'+label+'</button>').join('')+'</div>'+button('상세 그래프','trends','oil-dash-link')+'</div>'+chart()+'<p class="oil-dash-note">과거 CSV + 이후 오피넷 평균가격 API 날짜별 수집자료 연결 · 매일 정기 수집(오전 9:30 KST, 실행 성공 시) · 브라우저 방문 시 수신값도 임시 저장. 주간·월간 추가분은 마지막 관측값이지 공식 평균은 아닙니다.</p></section><section class="oil-dash-card oil-refinery-chart-card"><div class="oil-dash-title"><div><h3>정유사별 월간 판매가격 추이</h3><div class="oil-dash-note">SK에너지 · GS칼텍스 · HD현대오일뱅크 · S-OIL</div></div><div class="oil-dash-periods">'+[12,24,36].map(n=>'<button type="button" data-refinery-months="'+n+'" class="'+(state.refineryMonths===n?'active':'')+'">'+n+'개월</button>').join('')+'</div></div>'+refineryChart()+'<p class="oil-dash-note">자료: 오피넷 정유사 월간판매가격 회사별 CSV · 최신 2026년 10월 · 주유소 소비자 판매가격과 서로 다른 지표입니다.</p></section><div class="oil-dash-main"><section class="oil-dash-card"><div class="oil-dash-title"><h3>'+escape(AREAS.find(a=>a[0]===state.area)?.[1]||'전국')+' 주유소 최저가 TOP 8</h3>'+button('최대 20곳 더 보기','nearby','oil-dash-link')+'</div><div class="tablewrap"><table class="oil-dash-table"><thead><tr><th>순위</th><th>주유소</th><th>원/L</th><th>지도</th></tr></thead><tbody>'+rows()+'</tbody></table></div><p class="oil-dash-note">실제 오피넷 최저가 API 조회 결과 중 상위 8개입니다. 반경 검색은 ‘내 주변’ 메뉴에서 수행합니다.</p></section>'+
'<section class="oil-dash-card"><div class="oil-dash-title"><h3>주유비 비교·절감 분석</h3></div>'+savings()+'<div class="oil-dash-action">'+button('GPS 주변 주유소 검색','nearby')+button('고속도로 주유소','highway')+'</div><p class="oil-dash-note">주유소별 위치·길찾기는 지도 열기 버튼을 통해 카카오맵에서 확인합니다. 지도 API 키가 필요하지 않습니다.</p><p class="oil-dash-note">주유소 정보는 유가 신고 시점의 값이며 실제 현장 가격과 다를 수 있습니다.</p></section></div>'+
'<div class="oil-dash-bottom"><section class="oil-dash-card"><div class="oil-dash-title"><h3>전국 유종별 평균가격</h3>'+button('상세 가격동향','trends','oil-dash-link')+'</div><div class="oil-dash-mini-averages">'+FUELS.filter(f=>f[0]!=='lpg').map(f=>'<div><span>'+escape(f[1])+'</span><strong>'+fmt(averageValue(f[0]))+'원/L</strong></div>').join('')+'</div><p class="oil-dash-note">오피넷 평균가격 API 기준</p></section><section class="oil-dash-card"><div class="oil-dash-title"><h3>서비스 바로가기</h3></div><div class="oil-dash-action" style="flex-direction:column">'+button('실시간 가격 비교','live')+button('고속도로 상·하행 정보','highway')+button('공급사별 막대그래프','brands')+'</div><p class="oil-dash-note">고속도로 방향별 휴게소 데이터는 아직 공식 연동 전입니다.</p></section></div>'+
(state.loading?'<div class="oil-dash-note">실제 오피넷 데이터를 불러오는 중입니다…</div>':'');
root.querySelector('#oilDesktopArea').onchange=e=>{state.area=e.target.value;load(true)};
root.querySelector('#oilDesktopFuel').onchange=e=>{state.fuel=e.target.value;load(true)};
root.querySelectorAll('[data-oil-period]').forEach(btn=>btn.onclick=()=>{state.period=btn.dataset.oilPeriod;render()});
root.querySelectorAll('[data-refinery-months]').forEach(btn=>btn.onclick=()=>{state.refineryMonths=+btn.dataset.refineryMonths;render()});
root.querySelectorAll('[data-desktop]').forEach(btn=>btn.onclick=()=>{const act=btn.dataset.desktop;if(act==='refresh')return load(true);const tab={nearby:1,highway:3,trends:5,brands:6,live:2}[act];if(tab!=null){document.querySelector('#menu [data-tab="'+tab+'"]')?.click();if(act==='live'){document.querySelector('[data-live-tab="lowest"]')?.click()}}});
}
async function request(path){const controller=new AbortController(),id=setTimeout(()=>controller.abort(),14000);try{const response=await fetch(ENDPOINT+path,{signal:controller.signal});const data=await response.json();if(!response.ok)throw Error(data.message||data.error||'오피넷 데이터 요청 실패');return data}finally{clearTimeout(id)}}
async function load(userTriggered=false){const root=getRoot();if(!root||window.innerWidth<1000)return;const token=++state.request;state.loading=true;state.error='';render();
const area=state.area,params=new URLSearchParams({fuel:state.fuel,cnt:'20'});if(area)params.set('area',area);
const [avg,low]=await Promise.allSettled([request('/api/prices/average'),request('/api/prices/lowest?'+params)]);
if(token!==state.request)return;
if(avg.status==='fulfilled'&&Array.isArray(avg.value.items)&&avg.value.items.length){
 state.averages=avg.value.items;recordSnapshot(avg.value.items);state.averageSource='api';state.averageDate=new Date(avg.value.fetchedAt||Date.now()).toLocaleString('ko-KR');state.averageError='';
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

async function loadSharedHistory(){
 try{
  const response=await fetch('https://raw.githubusercontent.com/kenter0705/oilpick/main/data/oil-price-api-history.json',{cache:'no-store'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const data=await response.json();
  if(!Array.isArray(data.rows))throw Error('API archive format error');
  remoteSnapshots=data.rows.filter(r=>Array.isArray(r)&&/^\d{4}-\d{2}-\d{2}$/.test(r[0])&&r.slice(1,5).every(n=>Number.isFinite(Number(n))&&Number(n)>0)).map(r=>[r[0],...r.slice(1,5).map(Number)]);
  rebuildPriceHistory();render();
 }catch(e){console.warn('Shared Opinet archive unavailable; using locally observed prices only',e.message)}
}
function chartData(){
 fetch('./data/oil-price-trends.json').then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(data=>{
  state.chart=Object.fromEntries(['daily','weekly','monthly'].map(k=>[k,(data[k]||[]).map(row=>[row[0].length===5?'2026-'+row[0]:row[0],...row.slice(1)])]));
  sourceDaily=state.chart.daily.slice();
  state.chart.weeklyBase=state.chart.weekly.slice();state.chart.monthlyBase=state.chart.monthly.slice();
  rebuildPriceHistory();
  if(state.averageSource==='error'&&state.chart.daily.length){
   const last=state.chart.daily.at(-1);
   state.averages=FUELS.slice(0,4).map((f,i)=>({fuelCode:f[2],fuelName:f[1],price:Number(last[i+1]),difference:null}));
   state.averageSource='csv';
  }
  render();
 }).catch(e=>{state.chartError=e.message;render()});
}

let started=false;function mount(){if(!getRoot())return;render();if(!started){started=true;chartData();loadSharedHistory();loadRefinery();load()}}
const observer=new MutationObserver(()=>{if(getRoot()&&!getRoot().dataset.mounted){getRoot().dataset.mounted='1';mount()}});
observer.observe(document.getElementById('view'),{childList:true});mount();
})();
