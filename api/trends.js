/* OILPICK CSV-based charts: retail prices are not refinery supply prices. */
(()=>{'use strict';
const URL='./data/oil-price-trends.json',NAMES=['휘발유','경유','고급휘발유','실내등유'], COLORS=['#15866a','#3985cc','#ca884a','#8972b8'];
const state={period:'daily',fuel:0,barFuel:0,chart:'line',start:'',end:'',tab:5};
let data=null,loading=null;
const fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:2,minimumFractionDigits:2});
const esc=t=>String(t).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
async function getData(){if(data)return data;if(!loading)loading=fetch(URL).then(r=>{if(!r.ok)throw Error('CSV 통계 데이터를 불러오지 못했습니다.');return r.json()}).then(j=>{for(const key of ['daily','weekly'])j[key]=(j[key]||[]).map(row=>[row[0].length===5?'2026-'+row[0]:row[0],...row.slice(1)]);return data=j});return loading}
function lineSVG(rows,fuel){
 const vals=rows.map(r=>r[fuel+1]).filter(Number.isFinite);if(!vals.length)return '<p>선택한 기간에 유효한 가격이 없습니다.</p>';
 const lo=Math.floor((Math.min(...vals)-3)/10)*10,hi=Math.ceil((Math.max(...vals)+3)/10)*10,range=Math.max(hi-lo,1),W=900,H=300,L=72,R=24,T=24,B=42;
 const x=i=>L+(W-L-R)*i/Math.max(1,rows.length-1),y=v=>T+(H-T-B)*(hi-v)/range;
 const marks=Array.from({length:5},(_,i)=>{const val=lo+(hi-lo)*i/4;return '<line x1="'+L+'" x2="'+(W-R)+'" y1="'+y(val)+'" y2="'+y(val)+'" stroke="#e5ece8"/><text x="'+(L-10)+'" y="'+(y(val)+4)+'" text-anchor="end" fill="#708077" font-size="12">'+fmt(val)+'</text>'}).join('');
 const good=rows.map((r,i)=>Number.isFinite(r[fuel+1])?[i,r[fuel+1]]:null).filter(Boolean);
 const path=good.map((v,i)=>(i?'L':'M')+x(v[0]).toFixed(1)+','+y(v[1]).toFixed(1)).join(' ');
 const last=good[good.length-1];const idxs=[0,Math.floor((rows.length-1)/4),Math.floor((rows.length-1)/2),Math.floor(3*(rows.length-1)/4),rows.length-1];
 const ticks=[...new Set(idxs)].map(i=>'<text x="'+x(i)+'" y="'+(H-12)+'" text-anchor="middle" fill="#77877d" font-size="12">'+esc(rows[i][0].slice(2))+'</text>').join('');
 const dots=good.map(([i,v])=>'<circle cx="'+x(i)+'" cy="'+y(v)+'" r="3.2" fill="#fff" stroke="'+COLORS[fuel]+'" stroke-width="1.6"><title>'+esc(rows[i][0]+' · '+fmt(v)+'원/L')+'</title></circle>').join('');
 return '<svg class="oil-chart-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(NAMES[fuel])+' 가격 추이 꺾은선 그래프">'+marks+'<path d="'+path+'" stroke="'+COLORS[fuel]+'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'+dots+ticks+'</svg>';
}
function barsSVG(pairs,caption){
 const ordered=pairs.filter(r=>Number.isFinite(r[1])).sort((a,b)=>a[1]-b[1]), max=Math.max(...ordered.map(r=>r[1])),min=Math.min(...ordered.map(r=>r[1])),W=900,H=ordered.length*38+24,L=180,R=85;
 const bars=ordered.map((r,i)=>{const y=12+i*38,span=(r[1]-Math.max(0,min-50))/(max-Math.max(0,min-50)||1),width=Math.max(12,(W-L-R)*span);return '<text x="'+(L-10)+'" y="'+(y+18)+'" text-anchor="end" fill="#334a3d" font-size="13">'+esc(r[0])+'</text><rect x="'+L+'" y="'+y+'" width="'+(W-L-R)+'" height="25" rx="5" fill="#f1f5f2"/><rect x="'+L+'" y="'+y+'" width="'+width.toFixed(1)+'" height="25" rx="5" fill="#23836f"/><text x="'+(W-R+8)+'" y="'+(y+18)+'" fill="#31463a" font-size="13" font-weight="700">'+fmt(r[1])+'</text>'}).join('');
 return '<svg class="oil-chart-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(caption)+' 막대그래프">'+bars+'</svg><p class="oil-chart-note">막대 길이는 가격 차이를 구분하기 위해 축의 시작값을 조정했습니다. 실제 원/L 수치는 막대 오른쪽에 표시됩니다.</p>';
}
function sheet(title,body){return '<section class="oil-chart-card"><h3>'+esc(title)+'</h3>'+body+'</section>'}
function controls(fuel){return '<div class="oil-chart-controls"><label>유종 <select id="oilTrendFuel">'+NAMES.map((n,i)=>'<option value="'+i+'"'+(i===fuel?' selected':'')+'>'+n+'</option>').join('')+'</select></label><label>기간 유형 <select id="oilTrendPeriod">'+[['daily','일간 (최근 30일)'],['weekly','주간 (최근 23주)'],['monthly','월간 (최근 24개월)']].map(([v,n])=>'<option value="'+v+'"'+(state.period===v?' selected':'')+'>'+n+'</option>').join('')+'</select></label><label>시작 <input id="oilTrendFrom" type="date" value="'+esc(state.start)+'"></label><label>끝 <input id="oilTrendTo" type="date" value="'+esc(state.end)+'"></label><button id="oilTrendReset" class="iconbtn">기간 초기화</button></div>'}
function renderTrend(root){
 const all=data[state.period]||[],rows=all.filter(r=>(!state.start||r[0]>=state.start.slice(0,state.period==='monthly'?7:10))&&(!state.end||r[0]<=state.end.slice(0,state.period==='monthly'?7:10)));
 const fuel=state.fuel,last=rows.at(-1),prev=rows.at(-2),delta=last&&prev?(last[fuel+1]-prev[fuel+1]):null;
 root.innerHTML=controls(fuel)+'<div class="oil-chart-highlights">'+(last?'<div><span>최근 기록</span><strong>'+fmt(last[fuel+1])+'원/L</strong><small>'+esc(last[0])+'</small></div><div><span>직전 기록 대비</span><strong style="color:'+(delta>0?'#c6685e':'#13826b')+'">'+(delta>0?'+':'')+fmt(delta||0)+'원</strong><small>선택 주기 기준</small></div>':'<p>조회 기간의 데이터가 없습니다.</p>')+'</div>'+sheet('주유소 평균판매가격 · '+NAMES[fuel],lineSVG(rows,fuel))+'<p class="oil-chart-source">출처: 사용자 업로드 오피넷 CSV · 소비자 주유소 판매가격 · 월간 값은 해당 월 마지막 수록일이며 월평균이 아닙니다. 주간 값은 일요일 수록 값입니다. 최신 수록일 2026-12-06.</p>';
 root.querySelector('#oilTrendFuel').onchange=e=>{state.fuel=+e.target.value;renderTrend(root)};
 root.querySelector('#oilTrendPeriod').onchange=e=>{state.period=e.target.value;state.start='';state.end='';renderTrend(root)};
 root.querySelector('#oilTrendFrom').onchange=e=>{state.start=e.target.value;renderTrend(root)};
 root.querySelector('#oilTrendTo').onchange=e=>{state.end=e.target.value;renderTrend(root)};
 root.querySelector('#oilTrendReset').onclick=()=>{state.start='';state.end='';renderTrend(root)};
}
function renderBrand(root){
 const fuel=state.barFuel;
 root.innerHTML='<div class="oil-chart-controls"><label>비교 유종 <select id="oilBarFuel">'+NAMES.map((n,i)=>'<option value="'+i+'"'+(fuel===i?' selected':'')+'>'+n+'</option>').join('')+'</select></label></div>'+sheet('주유소 상표별 평균 판매가격 · '+NAMES[fuel],barsSVG(data.brands.map(r=>[r[0],r[fuel+1]]),'주유소 상표별 판매가격'))+'<p class="oil-chart-source">출처: 주유소_상표별_평균판매가격.csv · 원본 파일에 기준일이 없어 조회 시점의 실시간 가격으로 취급하지 않습니다.</p>'+sheet('정유사별 공급가격 · 2026년 11월 4주',barsSVG(data.supplierWeekly.company.map((n,i)=>[n,data.supplierWeekly.prices[i]]),'정유사 주간공급가격'))+sheet('정유사별 월간 판매가격 · 2026년 10월',barsSVG(data.supplierMonthly.company.map((n,i)=>[n,data.supplierMonthly.prices[i]]),'정유사 월간 판매가격'))+'<p class="oil-chart-source">공급가격·정유사 월간판매가격은 주유소 소비자 판매가격과 단위 및 거래 단계가 다르므로 직접 비교하지 마세요. 최신 수록 기간의 원본 파일 데이터를 사용했습니다.</p>';
 root.querySelector('#oilBarFuel').onchange=e=>{state.barFuel=+e.target.value;renderBrand(root)};
}
function attach(){const root=document.querySelector('#oilTrendsRoot,#oilBrandsRoot');if(!root||root.dataset.ready==='1')return;root.dataset.ready='1';root.textContent='CSV 가격 자료를 불러오는 중…';getData().then(()=>{if(root.isConnected)root.id==='oilTrendsRoot'?renderTrend(root):renderBrand(root)}).catch(e=>{if(root.isConnected)root.textContent='데이터 로딩 실패: '+e.message})}
const style=document.createElement('style');style.textContent='.oil-chart-card{border:1px solid #e2ebe5;background:#fff;border-radius:17px;padding:20px;margin:16px 0;box-shadow:0 5px 18px #1c4b3510}.oil-chart-card h3{font-size:16px;margin:0 0 16px}.oil-chart-svg{display:block;width:100%;height:auto;max-height:370px}.oil-chart-controls{display:flex;gap:12px;flex-wrap:wrap;align-items:end;margin:10px 0 18px}.oil-chart-controls label{display:flex;gap:5px;flex-direction:column;font-size:12px;color:#697970}.oil-chart-controls input,.oil-chart-controls select{border:1px solid #dce6df;border-radius:9px;background:white;padding:9px}.oil-chart-highlights{display:flex;gap:13px;flex-wrap:wrap}.oil-chart-highlights>div{flex:1;min-width:150px;border:1px solid #e4eee6;border-radius:13px;padding:14px;background:#fafdfb}.oil-chart-highlights span,.oil-chart-highlights small{display:block;color:#718174;font-size:12px}.oil-chart-highlights strong{font-size:23px;display:block;letter-spacing:-.6px}.oil-chart-source,.oil-chart-note{font-size:12px;color:#75857a;margin:9px 0 0}@media(max-width:600px){.oil-chart-card{padding:12px}.oil-chart-highlights strong{font-size:19px}}';
style.textContent+=`
/* Responsive line and bar chart readability */
#oilTrendsRoot,#oilBrandsRoot{min-width:0;max-width:100%;overflow:hidden}
.oil-chart-card{min-width:0}
.oil-chart-svg{max-width:100%;overflow:visible}
.oil-chart-controls{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.oil-chart-controls label{min-width:0}
.oil-chart-controls input,.oil-chart-controls select{width:100%;min-width:0;min-height:42px}
.oil-chart-highlights>div{min-width:0}
@media(min-width:741px) and (max-width:1099px){
 .oil-chart-controls{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media(max-width:740px){
 .oil-chart-controls{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
 .oil-chart-controls label{font-size:11px}
 .oil-chart-controls input,.oil-chart-controls select{font-size:16px;min-height:44px;padding:8px}
 .oil-chart-controls button{grid-column:1/-1;min-height:44px}
 .oil-chart-card{padding:10px 8px;margin:12px 0}
 .oil-chart-card h3{font-size:14px;margin:0 0 9px}
 .oil-chart-svg{width:100%;height:auto}
 .oil-chart-highlights{gap:8px}
 .oil-chart-highlights>div{padding:10px}
 .oil-chart-highlights strong{font-size:17px}
 .oil-chart-source,.oil-chart-note{line-height:1.55;overflow-wrap:anywhere}
}
@media(max-width:390px){
 .oil-chart-controls{gap:7px}
 .oil-chart-highlights{flex-direction:column}
}
`;
document.head.append(style);
const view=document.getElementById('view');if(view){new MutationObserver(attach).observe(view,{childList:true});attach()}
})();
