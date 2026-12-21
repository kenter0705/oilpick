/* OILPICK Desktop Dashboard — real Opinet API, no fabricated station prices. */
(()=>{'use strict';
const ENDPOINT='https://oilpick-api.kenter6746060.workers.dev';
const FUELS=[['gasoline','휘발유','B027'],['diesel','경유','D047'],['premium','고급휘발유','B034'],['kerosene','실내등유','C004'],['lpg','LPG','K015']];
const AREAS=[['','전국'],['01','서울'],['02','경기'],['03','강원'],['04','충북'],['05','충남'],['06','전북'],['20','광주·전남'],['08','경북'],['09','경남'],['10','부산'],['11','제주'],['14','대구'],['15','인천'],['17','대전'],['18','울산'],['19','세종']];
const fmt=n=>n==null||!Number.isFinite(+n)?'—':Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2});
const state={area:'',fuel:'gasoline',averages:[],stations:[],loading:false,error:'',stamp:'',chart:null,chartError:'',period:'daily',selectedMonth:'',selectedYear:'',request:0,averageSource:'loading',averageDate:'',averageError:'',refinery:null,refineryError:'',refineryMonths:12,refinerySelected:[0,1,2,3],detourKm:0};
const getRoot=()=>document.getElementById('oilDesktopDashboard');
const PRICE_BACKUP_KEY='oilpick-daily-last-good-v1';
const dateOnly=v=>{const t=Date.parse(v||'');return Number.isFinite(t)?new Date(t).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):'기준일 미확인'};
const priceDate=v=>'<small style="display:block;font-size:11px;font-weight:400;color:#718176">기준 '+escape(dateOnly(v))+'</small>';
let stationCollectedAt='',averageCollectedAt='';
const escape=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const fuelInfo=()=>FUELS.find(row=>row[0]===state.fuel)||FUELS[0];
function avgFor(key){
 const code=FUELS.find(f=>f[0]===key)?.[2];if(!code)return null;
 return state.averages.find(r=>String(r.fuelCode||'').trim().toUpperCase()===code)
 ||state.averages.find(r=>{const name=String(r.fuelName||'');return key==='gasoline'?name.includes('보통휘발유')||name==='휘발유':key==='diesel'?name.includes('경유'):key==='premium'?name.includes('고급휘발유'):key==='kerosene'?name.includes('등유'):key==='lpg'?name.includes('LPG'):false})||null;
}
function averageValue(key){return avgFor(key)?.price??null}
function dateLabel(){return state.averageSource==='booklove'?'북러브 공개 API · '+state.averageDate:state.averageSource==='api'?'오피넷 API · '+(state.averageDate||'조회 시점'):state.averageSource==='csv'?'업로드 CSV · '+(state.averageDate||'기준일 미확인')+' (과거 자료)':state.averageSource==='loading'?'조회 중':'조회 실패'}
function button(label,data,cls=''){return '<button type="button" data-desktop="'+data+'" class="'+cls+'">'+label+'</button>'}
function metric(label,value,meta){return '<div class="oil-dash-card"><div class="kicker">'+escape(label)+'</div><div class="metric">'+value+'</div><div class="meta">'+escape(meta)+'</div></div>'}
function changeFor(key){const v=avgFor(key);return v?.difference==null?'전일 대비 정보 없음':'전일 대비 '+(Number(v.difference)>0?'+':'')+fmt(v.difference)+'원'}
function cards(){
 const ordered=[FUELS[0],FUELS[1],FUELS[4],FUELS[2],FUELS[3]];
 const summary='<div class="oil-dash-card fuel-summary-label"><div class="kicker">⛽ 전국 평균 유가 (원/L)</div><div class="meta">기준: '+escape(state.averageSource==='csv'?state.averageDate:dateOnly(averageCollectedAt))+'</div></div>';
 const fuels=ordered.map(f=>'<button type="button" class="oil-dash-card '+(state.fuel===f[0]?'fuel-selected':'')+'" data-home-fuel="'+f[0]+'" aria-pressed="'+(state.fuel===f[0])+'"><div class="kicker">⛽ '+escape(f[1])+'</div><div class="metric">'+fmt(averageValue(f[0]))+'<small> 원</small></div><div class="meta">'+escape(state.averageSource==='csv'?'과거 CSV 자료':changeFor(f[0]))+'</div></button>');
 return '<section class="oil-dash-metrics oil-dash-fuel-metrics">'+summary+fuels.join('')+'</section><p class="oil-dash-average-source" role="status">평균가격 자료: '+escape(dateLabel())+(state.averageError?' · '+escape(state.averageError):'')+'</p>';
}
function miniTrend(){
 const key=FUELS.findIndex(f=>f[0]===state.fuel), data=state.chart?.daily||[];
 const recent=data.filter(row=>Number.isFinite(Number(row[key+1]))&&Number(row[key+1])>0).slice(-7);
 if(key>=4||!recent.length)return '<p class="oil-dash-empty">'+(key>=4?'LPG 날짜별 자료 없음':escape(state.chartError||'가격동향 자료 확인 중…'))+'</p>';
 const W=320,H=118,L=36,R=14,T=13,B=22, vals=recent.map(r=>Number(r[key+1])),lo=Math.floor((Math.min(...vals)-2)/5)*5,hi=Math.ceil((Math.max(...vals)+2)/5)*5;
 const x=i=>L+(W-L-R)*i/Math.max(1,recent.length-1), y=v=>T+(H-B-T)*(hi-v)/Math.max(1,hi-lo);
 const grid=[lo,(lo+hi)/2,hi].map(v=>'<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#e7ebe6" stroke-dasharray="3 3"/><text x="'+(L-4)+'" y="'+(y(v)+3)+'" text-anchor="end" fill="#566258" font-size="9">'+fmt(v)+'</text>').join('');
 let d='';const labels=recent.map((r,i)=>{const value=Number(r[key+1]);d+=(i?'L':'M')+x(i)+' '+y(value)+' ';return '<circle cx="'+x(i)+'" cy="'+y(value)+'" r="3" fill="#45684a"><title>'+escape(r[0]+' '+fmt(value)+'원/L')+'</title></circle><text x="'+x(i)+'" y="'+(H-6)+'" text-anchor="middle" font-size="9" fill="#566258">'+escape(r[0].slice(-5))+'</text>'}).join('');
 return '<svg class="approved-mini-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="최근 저장 관측값 유가 동향">'+grid+'<path d="'+d+'" stroke="#45684a" stroke-width="2" fill="none"/>'+labels+'</svg><p class="oil-dash-note">최근 '+recent.length+'개 실제 관측값 · '+escape(recent.at(-1)[0])+' 기준</p>';
}
function recommendation(){
 const valid=state.stations.filter(s=>Number.isFinite(Number(s.price))&&Number(s.price)>0).sort((a,b)=>Number(a.price)-Number(b.price));
 const item=valid[0],avg=averageValue(state.fuel),lit=Math.max(0,Number(document.getElementById('lit')?.value)||0);
 const saving=item&&avg!=null?(Number(avg)-Number(item.price))*lit:null;
 if(!item)return '<p class="oil-dash-empty">추천에 필요한 저장 가격이 없습니다.</p><p class="oil-dash-note">내 위치 주유소에서 실제 주변 가격을 확인할 수 있습니다.</p>';
 const url='https://map.kakao.com/?q='+encodeURIComponent([item.name,item.address].filter(Boolean).join(' '));
 return '<div class="approved-rec-head"><div><div class="approved-rec-name">'+escape(item.name)+'</div><div class="meta">'+escape(item.brand||item.address||'저장 주유소')+'</div><div class="approved-rec-price">'+fmt(item.price)+'원/L</div></div></div>'+(saving!=null?'<div class="approved-rec-saving">전국 평균 대비 '+(saving>=0?'+':'')+fmt(Math.round(saving))+'원 가격차</div>':'')+'<p class="oil-dash-note">'+fmt(lit)+'L 기준 · 우회 비용 제외 · '+escape(dateOnly(stationCollectedAt))+' 저장 가격</p><a class="oil-dash-link" href="'+url+'" target="_blank" rel="noopener noreferrer">지도에서 위치 확인</a>';
}

function rows(){if(!state.stations.length)return '<tr><td colspan="4" class="oil-dash-empty">'+(state.error?escape(state.error):'선택 지역의 주유소 조회 결과가 없습니다.')+'</td></tr>';
return state.stations.slice(0,5).map((s,i)=>'<tr><td>'+(i+1)+'</td><td><div class="oil-dash-station-name">'+escape(s.name)+'</div><div class="meta">'+escape(s.address||s.brand||'주소 정보 없음')+'</div></td><td><strong>'+fmt(s.price)+'</strong><span style="font-size:11px"> 원/L</span></td><td><a href="https://map.kakao.com/?q='+encodeURIComponent([s.name,s.address].filter(Boolean).join(' '))+'" target="_blank" rel="noopener noreferrer">지도 열기</a></td></tr>').join('')}
function savings(){
 const min=state.stations.length?Math.min(...state.stations.map(s=>+s.price)):null;
 const avg=averageValue(state.fuel);
 const lit=Math.max(0,Number(document.getElementById('lit')?.value)||0);
 const eff=Math.max(0,Number(document.getElementById('eff')?.value)||0);
 const base=Number(document.getElementById('base')?.value)||0;
 const selected=state.stations.find(item=>Number(item.price)===min);
 const amount=min!=null&&avg!=null?Math.max(0,(avg-min)*lit):null;
 const perKm=eff>0&&min!=null?min/eff:null;
 const detour=state.detourKm;
 const detourCost=perKm!=null?perKm*detour:null;
 const net=amount!=null&&detourCost!=null?amount-detourCost:null;
 const value=n=>n==null?'조회 후 표시':fmt(Math.round(n))+'원';
 return '<div class="oil-dash-savings"><div class="kicker">선택 유종의 가격차 절감 추정</div><strong>'+value(amount)+'</strong><p>전국 평균가격 − 검색된 최저가격 × '+fmt(lit)+'L</p><p>실제 경로의 우회 연료비와 시간은 아직 반영하지 않은 가격차입니다.</p></div>'+
 '<div class="oil-vehicle-summary"><div class="oil-dash-title"><h4>내 차량 연비·주유비 분석</h4><span class="oil-highway-tag">차량정보 연동</span></div>'+
 '<div class="oil-vehicle-grid"><div><span>공인연비</span><strong>'+fmt(eff)+' <small>km/L</small></strong></div>'+
 '<div><span>주유 예정량</span><strong>'+fmt(lit)+' <small>L</small></strong></div>'+
 '<div><span>기준 주유비</span><strong>'+fmt(base*lit)+' <small>원</small></strong></div>'+
 '<div><span>검색 최저가 기준 1km 연료비</span><strong>'+value(perKm)+'</strong></div></div>'+
 '<label class="oil-detour-label">가정 우회거리 <span><input id="oilDetourKm" type="number" min="0" max="100" step="0.5" value="'+escape(detour)+'"> km</span></label>'+
 '<div class="oil-vehicle-result"><div><span>가정 우회 연료비</span><strong>'+value(detourCost)+'</strong></div><div><span>우회 반영 예상 절감액</span><strong class="'+(net!=null&&net<0?'negative':'')+'">'+(net==null?'조회 후 표시':(net>0?'+':'')+fmt(Math.round(net))+'원')+'</strong></div></div>'+
 '<p class="oil-dash-note">우회거리는 직접 입력한 가정값입니다. 실제 도로거리·소요시간이 아니라 공인연비로 계산한 참고치입니다. 상단 차량정보를 수정하면 다시 계산됩니다.</p></div>';
}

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
function chart(){
 const data=state.chart?.[state.period==='yearly'?'monthly':state.period]||[];
 const key=FUELS.findIndex(f=>f[0]===state.fuel);
 if(key>=4)return '<div class="oil-dash-empty">LPG 가격의 날짜별 이력은 현재 업로드 CSV에 없습니다.</div>';
 if(!data.length)return '<div class="oil-dash-empty">'+(state.chartError?'가격동향 자료 불러오기 실패: '+escape(state.chartError):'가격동향 자료를 불러오는 중…')+'</div>';
 let rows=[],labels=[],description='';
 if(state.period==='daily'){
  const mostRecent=data.filter(r=>/^\d{4}-\d{2}-\d{2}$/.test(r[0])).at(-1)?.[0]||'';
  const month=state.selectedMonth||mostRecent.slice(0,7);
  if(!/^\d{4}-\d{2}$/.test(month))return '<div class="oil-dash-empty">조회할 월을 선택하세요.</div>';
  const [year,m]=month.split('-').map(Number);
  const days=new Date(Date.UTC(year,m,0)).getUTCDate();
  const byDate=new Map(data.filter(row=>row[0].startsWith(month+'-')).map(row=>[Number(row[0].slice(8)),row]));
  rows=Array.from({length:days},(_,i)=>byDate.get(i+1)||null);
  labels=rows.map((_,i)=>String(i+1));description=month+' · 1일~'+days+'일';
 }else if(state.period==='yearly'){
  // Arithmetic mean of available monthly values, NOT an official annual/day-weighted average.
  const grouped=new Map();
  for(const row of data){
   if(!/^\d{4}-\d{2}$/.test(row[0]))continue;
   const year=row[0].slice(0,4);
   const value=Number(row[key+1]);
   if(!Number.isFinite(value)||value<=0)continue;
   if(!grouped.has(year))grouped.set(year,[]);
   grouped.get(year).push(value);
  }
  const years=[...grouped.keys()].sort();
  rows=years.map(year=>[year,...Array.from({length:4},(_,i)=>{
   const entries=data.filter(r=>r[0].startsWith(year+'-')).map(r=>Number(r[i+1])).filter(n=>Number.isFinite(n)&&n>0);
   return entries.length?entries.reduce((a,b)=>a+b,0)/entries.length:null;
  })]);
  labels=years.map(y=>y+'년');description='년도별 월간 가격 산술평균 비교';
 }else if(state.period==='monthly'){
  // Show the chosen full calendar year, with all 12 month labels.
  const lastYear=data.filter(row=>/^\d{4}-\d{2}$/.test(row[0])).at(-1)?.[0].slice(0,4)||String(new Date().getFullYear());
  const year=state.selectedYear||lastYear;
  const byMonth=new Map(data.filter(row=>row[0].startsWith(year+'-')).map(row=>[Number(row[0].slice(5,7)),row]));
  rows=Array.from({length:12},(_,i)=>byMonth.get(i+1)||null);
  labels=Array.from({length:12},(_,i)=>(i+1)+'월');
  description=year+'년 · 1월~12월';
 }else{
  rows=data.slice(-23);
  labels=rows.map(row=>row[0].slice(-5));description='주간 가격 추이';
 }
 const observed=rows.map((row,i)=>row&&Number.isFinite(Number(row[key+1]))?{i,date:row[0],price:Number(row[key+1])}:null);
 const values=observed.filter(Boolean).map(p=>p.price);
 const W=1010,H=270,L=66,R=22,T=20,B=50,x=i=>L+(W-L-R)*i/Math.max(rows.length-1,1);
 const base='<svg class="oil-dash-chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+escape(description+' · '+fuelInfo()[1])+'">';
 const axisLabels=labels.map((label,i)=>{
  if(state.period==='weekly'&&i%Math.max(1,Math.ceil(labels.length/8))!==0&&i!==labels.length-1)return '';
  return '<text x="'+x(i).toFixed(1)+'" y="'+(H-18)+'" font-size="'+(state.period==='daily'?'10':'12')+'" text-anchor="middle" fill="#75877a">'+escape(label)+'</text>';
 }).join('');
 const axisTitle=state.period==='daily'?'<text x="'+(W-R)+'" y="'+(H-2)+'" text-anchor="end" font-size="11" fill="#8a978e">일</text>':'';
 if(!values.length)return base+axisLabels+axisTitle+'</svg><p class="oil-dash-note">'+escape(description)+'에 수록된 가격이 없습니다. 값이 없는 날은 추정하지 않습니다.</p>';
 const low=Math.floor((Math.min(...values)-3)/10)*10,high=Math.ceil((Math.max(...values)+3)/10)*10,range=Math.max(high-low,1);
 const y=n=>T+(H-T-B)*(high-n)/range;
 const grid=Array.from({length:4},(_,i)=>{const val=low+range*i/3;return '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(val)+'" y2="'+y(val)+'" stroke="#e6eee8"/><text x="'+(L-9)+'" y="'+(y(val)+4)+'" text-anchor="end" font-size="12" fill="#87978c">'+fmt(val)+'</text>';}).join('');
 // Missing dates deliberately break the path: no falsely interpolated prices.
 let path='',active=false;
 observed.forEach(point=>{if(!point){active=false;return}path+=(active?'L':'M')+x(point.i).toFixed(2)+' '+y(point.price).toFixed(2)+' ';active=true});
 const dots=observed.filter(Boolean).map(point=>{const suffix=state.period==='yearly'?' · '+data.filter(r=>r[0].startsWith(point.date+'-')&&Number.isFinite(Number(r[key+1]))).length+'/12개월 자료':'';
 return '<circle cx="'+x(point.i).toFixed(2)+'" cy="'+y(point.price).toFixed(2)+'" r="3.4" fill="#fff" stroke="#1760d5" stroke-width="1.6"><title>'+escape(point.date+' · '+fmt(point.price)+'원/L'+suffix)+'</title></circle>';
}).join('');
 return base+grid+'<path d="'+path.trim()+'" stroke="#1760d5" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'+dots+axisLabels+axisTitle+'</svg>';
}

function refineryChart(){
 const series=state.refinery?.rows||[];
 if(!series.length)return '<p class="oil-dash-empty">'+(state.refineryError?'정유사 월간 자료를 불러올 수 없습니다: '+escape(state.refineryError):'정유사 월간 자료 불러오는 중…')+'</p>';
 const rows=series.slice(-state.refineryMonths),names=state.refinery.companies,colors=['#196b4c','#d96748','#387ec0','#b38b43'];
 const selected=state.refinerySelected.filter(i=>Number.isInteger(i)&&i>=0&&i<names.length);
 const last=rows.at(-1),format=n=>Number.isFinite(Number(n))?Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2}):'—';
 // The four cards are interactive: clicking one isolates that company.
 const legend=names.map((name,i)=>'<button type="button" data-refinery-only="'+i+'" aria-pressed="'+(selected.length===1&&selected[0]===i)+'" class="oil-refinery-legend-item'+(selected.includes(i)?' is-selected':' is-muted')+'"><span class="oil-refinery-swatch" style="background:'+colors[i]+'"></span><span>'+escape(name)+'</span><strong>'+format(last[i+1])+' <small>원/L</small></strong></button>').join('');
 const selectors='<div class="oil-refinery-filter"><button type="button" class="oil-refinery-all'+(selected.length===names.length?' active':'')+'" data-refinery-all="1" aria-pressed="'+(selected.length===names.length)+'">전체 보기</button><span class="oil-refinery-filter-label">비교할 정유사 선택</span>'+names.map((name,i)=>'<label class="oil-refinery-check'+(selected.includes(i)?' checked':'')+'"><input type="checkbox" data-refinery-check="'+i+'" '+(selected.includes(i)?'checked':'')+'><span class="oil-refinery-swatch" style="background:'+colors[i]+'"></span>'+escape(name)+'</label>').join('')+'</div>';
 if(!selected.length)return '<div class="oil-refinery-legend">'+legend+'</div>'+selectors+'<p class="oil-dash-empty" role="status">비교할 정유사를 한 곳 이상 체크하면 그래프가 표시됩니다.</p>';
 const values=rows.flatMap(r=>selected.map(j=>Number(r[j+1]))).filter(n=>Number.isFinite(n));
 const ymin=Math.floor((Math.min(...values)-18)/50)*50,ymax=Math.ceil((Math.max(...values)+18)/50)*50,delta=Math.max(ymax-ymin,1);
 const w=960,h=280,left=68,right=22,top=16,bottom=38;
 const X=i=>left+(w-left-right)*i/Math.max(rows.length-1,1);
 const Y=n=>top+(h-top-bottom)*(ymax-n)/delta;
 const ticks=Array.from({length:5},(_,i)=>{const n=ymin+delta*i/4;return '<line x1="'+left+'" x2="'+(w-right)+'" y1="'+Y(n)+'" y2="'+Y(n)+'" stroke="#e9efea" stroke-width="1"/><text x="'+(left-10)+'" y="'+(Y(n)+4)+'" text-anchor="end" font-size="12" fill="#89958d">'+Math.round(n).toLocaleString('ko-KR')+'</text>'}).join('');
 const tickIndex=rows.map((r,i)=>i).filter(i=>i===0||i===rows.length-1||i%Math.max(1,Math.floor(rows.length/6))===0);
 const xticks=tickIndex.map(i=>'<text x="'+X(i)+'" y="'+(h-10)+'" text-anchor="middle" font-size="11" fill="#7b897e">'+escape(rows[i][0])+'</text>').join('');
 const lines=selected.map(j=>{
  const name=names[j],lineColor=colors[j];
  const d=rows.map((r,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(Number(r[j+1])).toFixed(1)).join(' ');
  const dots=rows.map((r,i)=>'<circle cx="'+X(i)+'" cy="'+Y(Number(r[j+1]))+'" r="3" fill="#fff" stroke="'+lineColor+'" stroke-width="1.5"><title>'+escape(r[0]+' · '+name+' · '+format(r[j+1])+'원/L')+'</title></circle>').join('');
  return '<path d="'+d+'" stroke="'+lineColor+'" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none"/>'+dots+'<circle cx="'+X(rows.length-1)+'" cy="'+Y(Number(last[j+1]))+'" r="4" fill="'+lineColor+'" stroke="white" stroke-width="2"/>';
 }).join('');
 return '<div class="oil-refinery-legend">'+legend+'</div><svg viewBox="0 0 '+w+' '+h+'" class="oil-dash-chart" role="img" aria-label="선택한 '+selected.length+'개 정유사의 최근 '+rows.length+'개월 월간 판매가격 추이">'+ticks+lines+xticks+'</svg>'+selectors+'<div class="oil-refinery-foot"><span>자료 기간 '+escape(rows[0][0])+' ~ '+escape(last[0])+'</span><span>선택 '+selected.length+'/'+names.length+'곳 · 점 위에 마우스를 올리면 가격 확인</span></div>';
}
async function loadRefinery(){
 try{const response=await fetch('./data/refinery-monthly.json');if(!response.ok)throw Error('HTTP '+response.status);const json=await response.json();if(!Array.isArray(json.rows)||!Array.isArray(json.companies))throw Error('데이터 구조 오류');state.refinery=json}
 catch(e){state.refineryError=e.message}
 render();
}

function fuelChangeCompare(){
 const rows=FUELS.map(f=>{
  const data=avgFor(f[0]);
  const raw=data?.difference;
  const valid=['api','booklove'].includes(state.averageSource)&&raw!==null&&raw!==undefined&&String(raw).trim()!==''&&Number.isFinite(Number(raw));
  return {name:f[1],diff:valid?Number(raw):null,valid};
 });
 const hasReal=rows.some(r=>r.valid);
 if(!hasReal){
  return '<div class="oil-dash-change-rows">'+rows.map(r=>
   '<div class="oil-dash-change-row"><span>'+escape(r.name)+'</span><div class="oil-dash-change-track"><span style="width:0%"></span></div><strong>—</strong></div>'
  ).join('')+'</div><p class="oil-dash-note">전일 대비 공식 변동값을 아직 수집하지 못했습니다. 확인된 값만 표시하며 과거 가격을 오늘의 변동값으로 사용하지 않습니다.</p>';
 }
 const max=Math.max(...rows.filter(r=>r.valid).map(r=>Math.abs(r.diff)),1);
 return '<div class="oil-dash-change-rows">'+rows.map(r=>{
  const amount=r.valid?(r.diff>0?'+':'')+fmt(r.diff)+'원':'—';
  const pct=r.valid?Math.max(0,Math.min(100,Math.abs(r.diff)/max*100)):0;
  return '<div class="oil-dash-change-row"><span>'+escape(r.name)+'</span><div class="oil-dash-change-track"><span style="width:'+pct+'%;background:'+(r.diff>0?'#c77b5e':r.diff<0?'#287d5b':'#a2afa6')+'"></span></div><strong class="'+(r.diff>0?'up':r.diff<0?'down':'')+'">'+escape(amount)+'</strong></div>';
 }).join('')+'</div><p class="oil-dash-note">오피넷 전국 평균가 전일 대비 공식 변동값 · '+escape(state.averageDate||'관측 시점 미상')+' · 상승 주황 / 하락 녹색</p>';
}
function fuelQuantityCompare(){
 const prices=state.stations.map(st=>Number(st.price)).filter(n=>Number.isFinite(n)&&n>0);
 const min=prices.length?Math.min(...prices):null;
 const a=Number(averageValue(state.fuel));
 const avg=['api','booklove'].includes(state.averageSource)&&Number.isFinite(a)&&a>0?a:null;
 const volumes=[20,40,60,80];
 if(min===null||avg===null){
  return '<div class="oil-dash-volume-rows">'+volumes.map(lit=>
   '<div class="oil-dash-volume-row"><span>'+lit+'L</span><div class="oil-dash-volume-track"><span style="width:0%"></span></div><strong>—</strong></div>'
  ).join('')+'</div><p class="oil-dash-note">실제 최저가와 전국 평균가가 모두 수집되면 자동 계산됩니다. 임의의 가격으로 절감액을 표시하지 않습니다.</p>';
 }
 const diff=avg-min,maximum=Math.max(Math.abs(diff)*80,1);
 return '<div class="oil-dash-volume-rows">'+volumes.map(lit=>{
  const money=diff*lit;
  return '<div class="oil-dash-volume-row"><span>'+lit+'L</span><div class="oil-dash-volume-track"><span style="width:'+Math.max(0,Math.abs(money)/maximum*100)+'%;background:'+(money>=0?'#287d5b':'#c77b5e')+'"></span></div><strong>'+(money>0?'+':'')+fmt(Math.round(money))+'원</strong></div>';
 }).join('')+'</div><p class="oil-dash-note">전국 평균 '+fmt(avg)+'원/L − 조회 최저 '+fmt(min)+'원/L · '+escape(state.stamp||state.averageDate||'')+' · 경로 우회비용 제외</p>';
}
let homeDetailsOpen=false;
function render(){const root=getRoot();if(!root)return;
const opts=(arr,val)=>arr.map(([v,title])=>'<option value="'+escape(v)+'"'+(v===val?' selected':'')+'>'+escape(title)+'</option>').join('');
root.innerHTML='<div class="oil-dash-head"><div><h1>전국 주유정보 스마트 대시보드</h1><p>오피넷 공식 유가 정보 · '+(state.stamp?escape(state.stamp)+' 조회':'최신 데이터 조회')+'</p></div><div class="oil-dash-controls"><select id="oilDesktopArea" aria-label="최저가 검색 지역">'+opts(AREAS,state.area)+'</select><select id="oilDesktopFuel" aria-label="비교 유종">'+opts(FUELS.map(f=>f.slice(0,2)),state.fuel)+'</select>'+button('새로고침','refresh')+'</div></div>'+
cards()+'<section class="oil-dash-card oil-dash-chart-feature"><div class="oil-dash-title"><h3>주유 가격 변동 추이 · '+escape(fuelInfo()[1])+'</h3><div class="oil-dash-periods">'+[['yearly','년도별'],['monthly','월간'],['weekly','주간'],['daily','일간']].map(([p,label])=>'<button type="button" data-oil-period="'+p+'" class="'+(state.period===p?'active':'')+'">'+label+'</button>').join('')+'</div>'+(state.period==='daily'?'<label class="oil-month-picker">조회 월 <input id="oilDailyMonth" type="month" value="'+escape(state.selectedMonth||state.chart?.daily?.at(-1)?.[0]?.slice(0,7)||'2026-12')+'" aria-label="일간 그래프 조회 연월"></label>':state.period==='monthly'?'<label class="oil-month-picker">조회 연도 <select id="oilMonthlyYear" aria-label="월간 그래프 조회 연도">'+[...new Set((state.chart?.monthly||[]).map(r=>r[0].slice(0,4)))].sort().reverse().map(y=>'<option value="'+escape(y)+'"'+(y===(state.selectedYear||state.chart?.monthly?.at(-1)?.[0]?.slice(0,4))?' selected':'')+'>'+escape(y)+'년</option>').join('')+'</select></label>':'')+button('상세 그래프','trends','oil-dash-link')+'</div>'+chart()+'<p class="oil-dash-note">년도별은 해당 연도 수록 월들의 단순 산술평균으로, 12개월 미만이면 부분연도입니다. 과거 CSV와 이후 오피넷 API 수집자료를 이어 표시하며 주간·월간 추가 관측값은 공식 기간 평균이 아닙니다.</p></section><section class="oil-dash-card oil-refinery-chart-card"><div class="oil-dash-title"><div><h3>정유사별 월간 판매가격 추이</h3><div class="oil-dash-note">SK에너지 · GS칼텍스 · HD현대오일뱅크 · S-OIL</div></div><div class="oil-dash-periods">'+[12,24,36].map(n=>'<button type="button" data-refinery-months="'+n+'" class="'+(state.refineryMonths===n?'active':'')+'">'+n+'개월</button>').join('')+'</div></div>'+refineryChart()+'<p class="oil-dash-note">자료: 오피넷 정유사 월간판매가격 회사별 CSV · 최신 2026년 10월 · 주유소 소비자 판매가격과 서로 다른 지표입니다.</p></section><div class="oil-dash-main"><section class="oil-dash-card"><div class="oil-dash-title"><h3>'+escape(AREAS.find(a=>a[0]===state.area)?.[1]||'전국')+' 주유소 최저가 TOP 5</h3>'+button('최대 20곳 더 보기','nearby','oil-dash-link')+'</div><div class="tablewrap"><table class="oil-dash-table"><thead><tr><th>순위</th><th>주유소</th><th>원/L</th><th>지도</th></tr></thead><tbody>'+rows()+'</tbody></table></div><p class="oil-dash-note">실제 오피넷 최저가 API 조회 결과 중 상위 5개입니다. 반경 검색은 ‘내 주변’ 메뉴에서 수행합니다.</p></section>'+
'<section class="oil-dash-card"><div class="oil-dash-title"><h3>주유비 비교·절감 분석</h3></div>'+savings()+'</section></div>'+
'<div class="oil-dash-bottom"><section class="oil-dash-card"><div class="oil-dash-title"><h3>전일 대비 유종별 유가 등락</h3><span class="oil-dash-note">실제 오피넷 API</span></div>'+fuelChangeCompare()+'</section><section class="oil-dash-card"><div class="oil-dash-title"><h3>주유량별 예상 가격차</h3><span class="oil-dash-note">'+escape(fuelInfo()[1])+'</span></div>'+fuelQuantityCompare()+'</section></div>'+
(state.loading?'<div class="oil-dash-note">실제 오피넷 데이터를 불러오는 중입니다…</div>':'');
const main=root.querySelector('.oil-dash-main'), trend=root.querySelector('.oil-dash-chart-feature'), refinery=root.querySelector('.oil-refinery-chart-card'), head=root.querySelector('.oil-dash-head'), bottom=root.querySelector('.oil-dash-bottom');
if(main&&trend&&refinery){
 const [lowest,saving]=Array.from(main.children);
 const overview=document.createElement('div');overview.className='approved-overview';
 lowest.querySelector('h3').textContent=(state.area?(AREAS.find(a=>a[0]===state.area)?.[1]||'선택 지역'):'전국')+' 최저가 TOP 5 · '+fuelInfo()[1];
 lowest.querySelector('.oil-dash-link').textContent='내 주변';
 lowest.querySelector('.oil-dash-note').textContent='GPS 거리 미적용 · '+dateOnly(stationCollectedAt)+' 기준';
 const mini=document.createElement('section');mini.className='oil-dash-card';mini.innerHTML='<div class="oil-dash-title"><h3>유가 동향 · '+escape(fuelInfo()[1])+'</h3>'+button('더보기','trends','oil-dash-link')+'</div>'+miniTrend();
 const rec=document.createElement('section');rec.className='oil-dash-card approved-recommendation';rec.innerHTML='<div class="oil-dash-title"><h3>스마트 추천 주유소</h3></div>'+recommendation();
 const detail=document.createElement('details');detail.className='approved-data-details';detail.open=homeDetailsOpen;detail.innerHTML='<summary>상세 유가 분석 · 그래프 · 절약 계산</summary>';main.before(overview);overview.append(lowest,mini,rec);overview.after(detail);detail.append(head,trend,refinery,saving,bottom);main.remove();detail.addEventListener('toggle',()=>{homeDetailsOpen=detail.open});
}
root.querySelectorAll('[data-home-fuel]').forEach(b=>b.onclick=()=>{state.fuel=b.dataset.homeFuel;load(true)});

root.querySelector('#oilDesktopArea').onchange=e=>{state.area=e.target.value;load(true)};
root.querySelector('#oilDesktopFuel').onchange=e=>{state.fuel=e.target.value;load(true)};
const detourInput=root.querySelector('#oilDetourKm');if(detourInput)detourInput.onchange=e=>{const n=Number(e.target.value);state.detourKm=Number.isFinite(n)?Math.max(0,Math.min(100,n)):0;render()};
root.querySelectorAll('[data-oil-period]').forEach(btn=>btn.onclick=()=>{state.period=btn.dataset.oilPeriod;render()});
const monthInput=root.querySelector('#oilDailyMonth');if(monthInput)monthInput.onchange=e=>{state.selectedMonth=e.target.value;render()};
const yearInput=root.querySelector('#oilMonthlyYear');if(yearInput)yearInput.onchange=e=>{state.selectedYear=e.target.value;render()};
root.querySelectorAll('[data-refinery-months]').forEach(btn=>btn.onclick=()=>{state.refineryMonths=+btn.dataset.refineryMonths;render()});
root.querySelectorAll('[data-refinery-only]').forEach(btn=>btn.onclick=()=>{state.refinerySelected=[Number(btn.dataset.refineryOnly)];render()});
root.querySelectorAll('[data-refinery-all]').forEach(btn=>btn.onclick=()=>{state.refinerySelected=[0,1,2,3];render()});
root.querySelectorAll('[data-refinery-check]').forEach(input=>input.onchange=()=>{const i=Number(input.dataset.refineryCheck);state.refinerySelected=input.checked?[...new Set([...state.refinerySelected,i])].sort((a,b)=>a-b):state.refinerySelected.filter(j=>j!==i);render()});
root.querySelectorAll('[data-desktop]').forEach(btn=>btn.onclick=()=>{const act=btn.dataset.desktop;if(act==='refresh')return load(true);const tab={nearby:1,highway:3,trends:5,brands:6,live:2}[act];if(tab!=null){document.querySelector('#menu [data-tab="'+tab+'"]')?.click();if(act==='live'){document.querySelector('[data-live-tab="lowest"]')?.click()}}});
}
async function request(path){const controller=new AbortController(),id=setTimeout(()=>controller.abort(),14000);try{const response=await fetch(ENDPOINT+path,{signal:controller.signal});const data=await response.json();if(!response.ok)throw Error(data.message||data.error||'오피넷 데이터 요청 실패');return data}finally{clearTimeout(id)}}
async function load(userTriggered=false){const root=getRoot();if(!root)return;const token=++state.request;state.loading=true;state.error='';render();
let snapshot;
const publicPromise=window.OilpickFuelSnapshots?.get().catch(()=>null);
try{
 const response=await fetch('./data/daily-prices.json',{cache:'no-store'});
 if(!response.ok)throw Error('저장된 가격 자료 접근 실패');
 snapshot=await response.json();
 if(snapshot?.averages?.items?.length||Object.values(snapshot?.lowest||{}).some(x=>x?.items?.length)){
  try{localStorage.setItem(PRICE_BACKUP_KEY,JSON.stringify(snapshot))}catch{}
 }
}catch(e){
 try{snapshot=JSON.parse(localStorage.getItem(PRICE_BACKUP_KEY)||'null')}catch{snapshot=null}
}
const shared=await publicPromise;
if(token!==state.request)return;
const saved=snapshot?.averages;
const useShared=shared&&(!saved?.items?.length||Date.parse(shared.collectedAt)>=Date.parse(saved.collectedAt));
const averages=useShared?shared:saved;
if(Array.isArray(averages?.items)&&averages.items.length){
 state.averages=averages.items;averageCollectedAt=averages.collectedAt||'';recordSnapshot(averages.items);state.averageSource=useShared?'booklove':'api';state.averageDate=new Date(averages.collectedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+' · 수집 기준';state.averageError=useShared?(shared.stale?'이전 정상 공개 자료 · 갱신 지연':''):'기존 저장 자료 사용 · 공개 API 미수신';
}else{
 state.averageError='저장된 평균 가격 데이터 없음';
 if(state.chart?.daily?.length){
  const last=state.chart.daily.at(-1);
  state.averages=FUELS.slice(0,4).map((f,i)=>({fuelCode:f[2],fuelName:f[1],price:Number(last[i+1]),difference:null}));
  state.averageSource='csv';state.averageDate=last[0];
 }else{state.averages=[];state.averageSource='error'}
}
const area=state.area;
const lowest=area?null:snapshot?.lowest?.[state.fuel];
if(Array.isArray(lowest?.items)&&lowest.items.length){
 state.stations=lowest.items;stationCollectedAt=lowest.collectedAt||'';state.stamp=new Date(lowest.collectedAt).toLocaleString('ko-KR')+' · 서버 저장 가격';
 state.error='';
}else{
 state.stations=[];
 state.error=area?'선택 지역의 저장 가격이 아직 없습니다. 전국 기준으로 조회할 수 있습니다.':'해당 유종의 서버 저장 가격 자료가 아직 없습니다.';
}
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
  if(!state.selectedMonth){const last=state.chart.daily.at(-1)?.[0];if(last)state.selectedMonth=last.slice(0,7)}
  state.chart.weeklyBase=state.chart.weekly.slice();state.chart.monthlyBase=state.chart.monthly.slice();
  rebuildPriceHistory();
  if(state.averageSource==='error'&&state.chart.daily.length){
   const last=state.chart.daily.at(-1);
   state.averages=FUELS.slice(0,4).map((f,i)=>({fuelCode:f[2],fuelName:f[1],price:Number(last[i+1]),difference:null}));
   state.averageSource='csv';state.averageDate=last[0];
  }
  render();
 }).catch(e=>{state.chartError=e.message;render()});
}

for(const id of ['eff','lit','base']){const input=document.getElementById(id);if(input)input.addEventListener('change',()=>{if(getRoot())render()})}
let started=false;function mount(){if(!getRoot())return;render();if(!started){started=true;chartData();loadSharedHistory();loadRefinery();load()}}
const observer=new MutationObserver(()=>{if(getRoot()&&!getRoot().dataset.mounted){getRoot().dataset.mounted='1';mount()}});
observer.observe(document.getElementById('view'),{childList:true});mount();
setInterval(()=>{if(getRoot()&&!document.hidden&&!state.loading)load()},30*60*1000);
})();

