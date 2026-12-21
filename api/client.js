/* OILPICK optional live API client. No credentials in this file. */
(()=>{'use strict';
const key='oilpick-public-api-url';
const panel=document.createElement('section');
panel.className='panel oil-live-container';
panel.style.marginTop='12px';

panel.innerHTML=`
<div class="oil-live-head"><div><h3>실시간 유가 조회</h3><p class="sub">오피넷 제공 데이터 · 가격 기준은 조회 응답에 따름</p></div><span class="tag" id="oilApiBadge">연결 확인 중</span></div>
<nav class="oil-live-tabs" aria-label="실시간 유가 조회 종류">
<button type="button" class="oil-live-tab active" data-live-tab="lowest" aria-selected="true">최저가 TOP20</button>
<button type="button" class="oil-live-tab" data-live-tab="average" aria-selected="false">평균 유가</button>
<button type="button" class="oil-live-tab" data-live-tab="urea" aria-selected="false">요소수</button>
</nav>
<div class="oil-live-pane" data-live-pane="lowest">
 <div class="oil-live-filter">
  <label>지역<select id="oilTopArea"><option value="">전국</option></select></label>
  <label>조회 건수<select id="oilTopCount"><option value="10">10곳</option><option value="20" selected>20곳</option></select></label>
  <button type="button" class="primary" id="oilApiFetch">주유소 조회</button>
 </div>
 <div id="oilApiStatus" class="oil-live-status" role="status" aria-live="polite">선택한 지역의 최저가 주유소를 조회합니다.</div>
 <div id="oilApiResults" class="tablewrap"></div>
</div>
<div class="oil-live-pane" data-live-pane="average" hidden>
 <div class="oil-live-section"><div class="oil-live-line"><strong>전국 평균 유가</strong><button type="button" class="primary" id="oilNationalAverage">조회</button></div><div id="oilNationalAverageStatus" class="oil-live-status" role="status"></div><div id="oilNationalAverageResults" class="tablewrap"></div></div>
 <div class="oil-live-section"><div class="oil-live-filter">
  <label>시·도<select id="oilSidoAvgArea"><option value="">전국 시·도 비교</option></select></label>
  <label>유종<select id="oilSidoAvgFuel"><option value="">전체</option><option value="gasoline">휘발유</option><option value="diesel">경유</option><option value="premium">고급휘발유</option><option value="kerosene">실내등유</option><option value="lpg">LPG</option></select></label>
  <button type="button" class="primary" id="oilSidoAverage">시·도 조회</button></div>
  <div id="oilSidoAverageStatus" class="oil-live-status" role="status"></div><div id="oilSidoAverageResults" class="tablewrap"></div>
 </div>
 <details class="oil-live-advanced"><summary>시·군·구 평균 유가 상세 조회</summary>
  <div class="oil-live-filter"><button type="button" class="iconbtn" id="oilLoadAreas">지역 새로고침</button>
  <label>시·도<select id="oilProvince" disabled><option value="">선택</option></select></label>
  <label>시·군·구<select id="oilDistrict" disabled><option value="">시·도 먼저 선택</option></select></label>
  <button type="button" class="primary" id="oilSigunAverage">평균가 조회</button></div>
  <div id="oilAreaStatus" class="oil-live-status" role="status"></div><div id="oilSigunResults" class="tablewrap"></div>
 </details>
</div>
<div class="oil-live-pane" data-live-pane="urea" hidden>
 <div class="oil-live-filter"><label>지역<select id="oilUreaArea"><option value="">전국</option></select></label><label class="oil-inline-check"><input type="checkbox" id="oilUreaStockOnly" checked> 재고 신고 Y만</label><button type="button" class="primary" id="oilUreaFetch">요소수 조회</button></div>
 <div class="oil-live-status" id="oilUreaStatus" role="status">재고는 신고 시각 기준이며 방문 전 확인이 필요합니다.</div><div class="oil-urea-layout"><div class="oil-urea-list"><div id="oilUreaResults" class="tablewrap"></div></div><div class="oil-urea-map-area"><div id="oilUreaMap" aria-label="요소수 주유소 지도"></div><div id="oilUreaMapNote" class="oil-live-status"></div></div></div><p class="oil-urea-source">지도 © OpenStreetMap · 자료 오피넷/이용자 제공 CSV · 방문 전 재고 및 가격 확인</p>
</div>
<details class="oil-live-settings"><summary>서버 연결 설정</summary>
 <div class="oil-live-filter"><input type="url" class="search" id="oilApiUrl" aria-label="API 중계 서버 주소" placeholder="Cloudflare Workers 공개 주소"><button type="button" class="iconbtn" id="oilApiConnect">연결 확인</button></div>
 <p class="sub">인증키는 Cloudflare Secret에서만 관리합니다. 이곳에는 공개 서버 주소만 입력합니다.</p>
</details>`;
const liveStyle=document.createElement('style');
liveStyle.textContent=`.oil-urea-layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:14px;margin-top:12px}.oil-urea-list{min-width:0;max-height:420px;overflow:auto}.oil-urea-map-area{min-width:0}#oilUreaMap{height:370px;border-radius:12px;background:#e8f0e9;border:1px solid #d8e5db}#oilUreaResults td{white-space:normal;min-width:80px}#oilUreaResults table{min-width:480px}.oil-urea-source{font-size:11px;color:#657a6b;margin-top:10px}@media(max-width:740px){.oil-urea-layout{grid-template-columns:minmax(0,1fr)}.oil-urea-list{max-height:300px}#oilUreaMap{height:290px}}.oil-live-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding-bottom:14px}.oil-live-head h3{margin:0 0 3px;font-size:18px}.oil-live-head p{margin:0}.oil-live-tabs{display:flex;border-bottom:1px solid #e3ebe5;gap:18px;overflow-x:auto}.oil-live-tab{background:transparent;border:0;border-bottom:3px solid transparent;border-radius:0;padding:12px 3px;font-size:13px;font-weight:700;color:#718075;white-space:nowrap}.oil-live-tab.active{color:#216c50;border-color:#216c50}.oil-live-pane{padding:18px 0 4px}.oil-live-pane[hidden]{display:none!important}.oil-live-filter{display:flex;align-items:end;gap:10px;flex-wrap:wrap;margin:0 0 12px}.oil-live-filter>label{display:flex;flex-direction:column;gap:5px;font-size:12px;color:#63776a;min-width:115px}.oil-live-filter select,.oil-live-filter input[type=url]{border:1px solid #dce6df;border-radius:9px;background:#fff;padding:9px 11px;min-height:40px}.oil-live-filter button{min-height:40px;white-space:nowrap;padding:8px 15px}.oil-live-filter .oil-inline-check{flex-direction:row;align-items:center;min-width:auto;padding:8px}.oil-live-status{font-size:12px;color:#728178;margin:9px 0}.oil-live-section{padding:5px 0 17px;margin-bottom:10px;border-bottom:1px solid #eef2ef}.oil-live-line{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}.oil-live-line strong{font-size:14px}.oil-live-advanced,.oil-live-settings{border-top:1px solid #e8eee9;padding:12px 0 2px;margin-top:12px}.oil-live-advanced summary,.oil-live-settings summary{cursor:pointer;color:#64786b;font-size:12px;font-weight:650}.oil-live-advanced[open] summary,.oil-live-settings[open] summary{margin-bottom:13px}.oil-live-settings .oil-live-filter{margin-top:12px}.oil-live-settings input.search{flex:1;min-width:210px}.oil-live-pane table{font-size:12px}.oil-live-pane td,.oil-live-pane th{padding:9px 11px}@media(max-width:600px){.oil-live-tabs{gap:12px}.oil-live-filter>label{flex:1;min-width:120px}.oil-live-filter button{flex:1}}`;

liveStyle.textContent+=`
/* Responsive live-price interface */
.oil-live-head,.oil-live-pane,.oil-live-section{min-width:0}
.oil-live-tabs{scrollbar-width:thin;-webkit-overflow-scrolling:touch}
.oil-live-tabs button{min-height:44px;flex-shrink:0}
.oil-live-filter>label{flex:1 1 150px;min-width:0}
.oil-live-filter select{width:100%;max-width:100%}
.oil-live-pane .tablewrap{max-width:100%;max-height:360px;overflow:auto;-webkit-overflow-scrolling:touch}
.oil-live-pane table{min-width:540px}
.oil-live-pane th{position:sticky;top:0;z-index:1;background:#f1f7f2}
.oil-live-filter .primary,.oil-live-filter .iconbtn{border-radius:9px}
.oil-live-head .tag{white-space:nowrap}
@media(min-width:1100px){
 .oil-live-pane{padding-top:14px}
 .oil-live-filter{display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;align-items:end;gap:12px}
 .oil-live-filter>label{min-width:0}
 .oil-live-filter button{width:auto}
 .oil-live-section{padding-bottom:14px}
}
@media(min-width:741px) and (max-width:1099px){
 .oil-live-filter{display:flex;gap:9px}
 .oil-live-filter>label{flex:1 1 160px}
}
@media(max-width:740px){
 .oil-live-head{align-items:flex-start;gap:8px;padding-bottom:10px}
 .oil-live-head h3{font-size:16px}
 .oil-live-head p{font-size:11px}
 .oil-live-head .tag{font-size:10px;margin-top:3px}
 .oil-live-tabs{gap:10px;white-space:nowrap;overflow-x:auto}
 .oil-live-tab{min-height:44px;font-size:12px}
 .oil-live-pane{padding:12px 0 2px}
 .oil-live-filter{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
 .oil-live-filter>label{min-width:0;width:100%;flex:none}
 .oil-live-filter select{font-size:16px;min-height:44px;padding:8px}
 .oil-live-filter .primary,.oil-live-filter .iconbtn{min-height:44px;grid-column:1/-1;width:100%;font-size:13px}
 .oil-live-filter .oil-inline-check{grid-column:1/-1}
 .oil-live-line{flex-wrap:wrap}
 .oil-live-line button{min-height:42px}
 .oil-live-pane table{min-width:520px;font-size:12px}
 .oil-live-settings input.search{min-width:0}
 .oil-live-status{line-height:1.5}
}
@media(max-width:390px){
 .oil-live-tabs{gap:7px}
 .oil-live-tab{font-size:11px}
 .oil-live-filter{gap:7px}
 .oil-live-pane table{min-width:480px}
}
`;
document.head.append(liveStyle);
const target=document.getElementById('view');if(!target)return;
target.before(panel);
const q=s=>panel.querySelector(s),status=(t,ok=false)=>{q('#oilApiStatus').textContent=t;q('#oilApiBadge').textContent=ok?'중계 서버 연결':'미연결'};
q('#oilApiUrl').value='https://oilpick-api.kenter6746060.workers.dev';
function base(){const s=q('#oilApiUrl').value.trim();let u;try{u=new URL(s)}catch{throw Error('올바른 서버 주소를 입력해 주세요.')};if(u.protocol!=='https:')throw Error('HTTPS 서버만 허용합니다.');return u.origin}
async function api(path){
 const parsed=new URL(path,'https://oilpick.local');
 if(parsed.pathname==='/api/prices/average'||parsed.pathname==='/api/prices/sido-average'){
  try{
   const shared=await window.OilpickFuelSnapshots.get();
   return {source:shared.source,fetchedAt:shared.collectedAt,stale:shared.stale,items:parsed.pathname==='/api/prices/average'?shared.items:window.OilpickFuelSnapshots.regionalItems(shared,parsed.searchParams.get('sido')||'',parsed.searchParams.get('fuel')||'')};
  }catch(e){if(parsed.pathname==='/api/prices/sido-average')throw Error('공개 시·도 유가 조회 실패 · '+e.message)}
 }
 // Share the verified daily snapshot across every user. No Opinet call for these views.
 if(path.startsWith('/api/prices/average')||path.startsWith('/api/prices/lowest')){
  const url=new URL(path,'https://oilpick.local');
  const area=url.searchParams.get('area');
  if(path.startsWith('/api/prices/average')||!area){
   const r=await fetch('./data/daily-prices.json',{cache:'no-store'});
   if(!r.ok)throw Error('서버 저장 가격 파일 접근 실패');
   const snap=await r.json();
   const average=path.startsWith('/api/prices/average');
   const item=average?snap.averages:snap.lowest?.[url.searchParams.get('fuel')||'gasoline'];
   if(!Array.isArray(item?.items)||!item.items.length)throw Error('서버에 저장된 실제 가격이 아직 없습니다.');
   const cnt=Number(url.searchParams.get('cnt')||20);
   return {source:'Opinet saved daily prices',fetchedAt:item.collectedAt,items:average?item.items:item.items.slice(0,cnt)};
  }
 }
 const u=base()+path;const controller=new AbortController();const id=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(u,{signal:controller.signal,headers:{Accept:'application/json'}});let data;try{data=await r.json()}catch{throw Error('서버에서 JSON이 아닌 응답을 받았습니다.')};if(!r.ok)throw Error(data.message||data.error||'HTTP '+r.status);return data}finally{clearTimeout(id)}}
panel.querySelectorAll('[data-live-tab]').forEach(btn=>{btn.onclick=()=>{panel.querySelectorAll('[data-live-tab]').forEach(b=>{const chosen=b===btn;b.classList.toggle('active',chosen);b.setAttribute('aria-selected',String(chosen))});panel.querySelectorAll('[data-live-pane]').forEach(p=>p.hidden=p.dataset.livePane!==btn.dataset.liveTab)}});
q('#oilApiConnect').onclick=async()=>{status('서버 연결을 확인하고 있습니다…');try{const j=await api('/api/health');if(!j.ok)throw Error('상태 응답이 올바르지 않습니다.');localStorage.setItem(key,base());status(j.opinetConfigured?'중계 서버 연결됨 · 오피넷 키 설정됨':'서버 연결됨 · 오피넷 키 미등록',true)}catch(e){status('연결 실패: '+e.message)}};
q('#oilApiFetch').onclick=async()=>{const output=q('#oilApiResults');output.replaceChildren();status('오피넷 유가 조회 중…');try{const fuels={'휘발유':'gasoline','경유':'diesel','고급휘발유':'premium','실내등유':'kerosene','자동차LPG':'lpg'};const selected=document.getElementById('fuel')?.value||'휘발유';const params=new URLSearchParams({fuel:fuels[selected]||'gasoline',cnt:q('#oilTopCount').value});if(q('#oilTopArea').value)params.set('area',q('#oilTopArea').value);const j=await api('/api/prices/lowest?'+params);const items=Array.isArray(j.items)?j.items:[];status('오피넷 실시간 API 응답 · '+items.length+'곳 · '+new Date(j.fetchedAt).toLocaleString('ko-KR'),true);if(!items.length){output.textContent='요청은 성공했지만 주유소 가격 데이터가 없습니다.';return}const table=document.createElement('table');const head=document.createElement('thead');head.innerHTML='<tr><th>주유소명</th><th>원/L</th><th>주소</th></tr>';table.append(head);const body=document.createElement('tbody');for(const s of items){const tr=document.createElement('tr');for(const value of [s.name,Number(s.price).toLocaleString('ko-KR'),s.address||'정보 없음']){const td=document.createElement('td');td.textContent=value;tr.append(td)}body.append(tr)}table.append(body);const wrap=document.createElement('div');wrap.className='tablewrap';wrap.append(table);output.append(wrap)}catch(e){status('조회 실패: '+e.message);output.textContent='데모 정보와 실제 데이터를 혼동하지 않도록 조회 실패 시 임의 가격은 표시하지 않습니다.'}};
q('#oilNationalAverage').onclick=async()=>{const output=q('#oilNationalAverageResults'),note=q('#oilNationalAverageStatus');output.replaceChildren();note.textContent='전국 평균 유가 조회 중…';try{const j=await api('/api/prices/average');const rows=Array.isArray(j.items)?j.items:[];if(!rows.length){note.textContent='평균가격 데이터가 없습니다.';return}const table=document.createElement('table'),head=document.createElement('thead'),hr=document.createElement('tr');for(const h of ['기준일','제품명','평균가격(원/L)','전일 대비']){const th=document.createElement('th');th.textContent=h;hr.append(th)}head.append(hr);table.append(head);const body=document.createElement('tbody');for(const item of rows){const tr=document.createElement('tr');const diff=Number(item.difference),day=String(item.tradeDate||'');for(const v of [/^\d{8}$/.test(day)?day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6,8):day,item.fuelName||item.fuelCode,Number(item.price).toLocaleString('ko-KR',{minimumFractionDigits:2,maximumFractionDigits:2}),item.difference===null?'—':(diff>0?'+':'')+diff.toFixed(2)]){const td=document.createElement('td');td.textContent=v;tr.append(td)}body.append(tr)}table.append(body);output.append(table);note.textContent=(j.source||'기존 저장 자료')+' · 수집 '+new Date(j.fetchedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+(j.stale?' · 이전 정상 자료':'')}catch(e){note.textContent='전국 평균 유가 조회 실패: '+e.message}};
q('#oilSidoAverage').onclick=async()=>{const output=q('#oilSidoAverageResults'),note=q('#oilSidoAverageStatus'),p=new URLSearchParams();output.replaceChildren();const sido=q('#oilSidoAvgArea').value,fuel=q('#oilSidoAvgFuel').value;if(sido)p.set('sido',sido);if(fuel)p.set('fuel',fuel);note.textContent='시·도별 평균가격 조회 중…';try{const j=await api('/api/prices/sido-average'+(p.size?'?'+p:''));const rows=Array.isArray(j.items)?j.items:[];const names={B027:'휘발유',B034:'고급휘발유',D047:'경유',C004:'실내등유',K015:'LPG'};const table=document.createElement('table'),head=document.createElement('thead'),tr=document.createElement('tr');for(const label of ['시·도','유종','평균가격(원/L)','전일 대비(원)']){const th=document.createElement('th');th.textContent=label;tr.append(th)}head.append(tr);table.append(head);const body=document.createElement('tbody');for(const v of rows){const tr=document.createElement('tr');const diff=v.difference;for(const value of [v.sidoName||v.sidoCode,names[v.fuelCode]||v.fuelCode,Number(v.price).toLocaleString('ko-KR',{minimumFractionDigits:2,maximumFractionDigits:2}),diff===null||diff===undefined?'—':(Number(diff)>0?'+':'')+Number(diff).toFixed(2)]){const td=document.createElement('td');td.textContent=value;tr.append(td)}body.append(tr)}table.append(body);output.append(table);note.textContent=(j.source||'공개 자료')+' · '+rows.length+'건 · 수집 '+new Date(j.fetchedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})+(j.stale?' · 이전 정상 자료':'')+' · 전남광주 통합'}catch(e){note.textContent='시·도 평균가격 조회 실패: '+e.message}};
for(const [code,name] of window.OilpickFuelSnapshots?.regionOptions||[])q('#oilSidoAvgArea').add(new Option(name,code));
const UREA_PROVINCES=[['01','서울'],['02','경기'],['03','강원'],['04','충북'],['05','충남'],['06','전북'],['07','전남'],['08','경북'],['09','경남'],['10','부산'],['11','제주'],['14','대구'],['15','인천'],['17','대전'],['18','울산'],['19','세종'],['20','광주']];
const ureaArea=q('#oilUreaArea');for(const [code,name] of UREA_PROVINCES)if(![...ureaArea.options].some(o=>o.value===code))ureaArea.add(new Option(name,code));
const ureaDate=s=>{const raw=String(s||'');return /^\d{8}$/.test(raw)?raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6,8):raw||'미상'};
let ureaRows=[],ureaCollectedAt=null;
function paintUrea(){
 const output=q('#oilUreaResults'),note=q('#oilUreaStatus');output.replaceChildren();
 const all=ureaRows.filter(x=>!ureaArea.value||String(x.areaCode||'')===ureaArea.value);
 const yesOnly=q('#oilUreaStockOnly').checked;
 const shown=yesOnly?all.filter(x=>x.stockReported==='Y'):all;
 if(!shown.length){
  note.textContent=all.length&&yesOnly?'선택한 지역에 재고 Y로 신고된 주유소가 없습니다. 체크를 해제하면 재고 미확인 주유소도 볼 수 있습니다.':'해당 지역의 저장된 요소수 자료가 없습니다. 현재 전국 저장 목록에 포함되지 않았을 수 있습니다.';
  return;
 }
 const table=document.createElement('table'),head=document.createElement('thead'),hr=document.createElement('tr');
 for(const label of ['주유소','판매가(원/L)','재고 신고','정보 보고일','주소·전화']){const th=document.createElement('th');th.textContent=label;hr.append(th)}
 head.append(hr);table.append(head);const body=document.createElement('tbody');
 for(const item of shown){
  const row=document.createElement('tr');
  const vals=[item.name||item.id,item.pricePerLiter==null?'정보 없음':Number(item.pricePerLiter).toLocaleString('ko-KR'),item.stockReported==='Y'?'Y (신고)':item.stockReported==='N'?'N (신고)':'미확인',ureaDate(item.reportedDate)+(item.isStale?' · 오래됨':''),(item.address||'')+(item.phone?' / '+item.phone:'')];
  for(const v of vals){let td=document.createElement('td');td.textContent=v;row.append(td)}
  body.append(row)
 }
 table.append(body);output.append(table);
 let stamp=ureaCollectedAt&&!isNaN(Date.parse(ureaCollectedAt))?new Date(ureaCollectedAt).toLocaleString('ko-KR'):'기준시각 미확인';
 note.textContent='저장된 오피넷 요소수 '+shown.length+'곳 표시 / 선택 지역 '+all.length+'곳 · 수집 '+stamp+' · 방문 전 재고·가격 확인';
}
q('#oilUreaStockOnly').onchange=paintUrea;
q('#oilUreaArea').onchange=paintUrea;
q('#oilUreaFetch').onclick=async()=>{
 const note=q('#oilUreaStatus');note.textContent='서버에 저장된 요소수 자료 확인 중…';
 try{
  const r=await fetch('./data/daily-prices.json',{cache:'no-store'});
  if(!r.ok)throw Error('요소수 저장 파일에 접근할 수 없습니다.');
  const snapshot=await r.json();const entry=snapshot.urea;
  if(!Array.isArray(entry?.items)||!entry.items.length)throw Error('오늘 수집에 성공한 요소수 자료가 아직 없습니다.');
  ureaRows=entry.items.map(x=>({...x,areaCode:String(x.areaCode||'')||null}));
  // The official endpoint returns no area code for nationwide queries.
  // Resolve province by the stored station address without sending location or API requests.
  const matches={'서울':'01','경기':'02','강원':'03','충북':'04','충남':'05','전북':'06','전남':'07','경북':'08','경남':'09','부산':'10','제주':'11','대구':'14','인천':'15','대전':'17','울산':'18','세종':'19','광주':'20'};
  const full={'서울특별시':'01','경기도':'02','강원특별자치도':'03','강원도':'03','충청북도':'04','충청남도':'05','전북특별자치도':'06','전라북도':'06','전라남도':'07','경상북도':'08','경상남도':'09','부산광역시':'10','제주특별자치도':'11','대구광역시':'14','인천광역시':'15','대전광역시':'17','울산광역시':'18','세종특별자치시':'19','광주광역시':'20'};
  ureaRows=ureaRows.map(x=>({...x,areaCode:x.areaCode||full[String(x.address||'').split(/\s+/)[0]]||matches[String(x.address||'').split(/\s+/)[0]]||''}));
  ureaCollectedAt=entry.collectedAt;
  paintUrea();
 }catch(e){
  note.textContent='저장된 요소수 정보를 아직 제공할 수 없습니다. '+e.message+' 오피넷 공식 사이트에서 직접 확인할 수 있습니다.';
  const output=q('#oilUreaResults');output.replaceChildren();
  const a=document.createElement('a');a.href='https://www.opinet.co.kr/searUreaSelect.do';a.target='_blank';a.rel='noopener noreferrer';a.textContent='오피넷 공식 요소수 판매 주유소 확인';output.append(a);
 }
};
const province=q('#oilProvince'),district=q('#oilDistrict'),areaStatus=q('#oilAreaStatus');
const topArea=q('#oilTopArea');
q('#oilLoadAreas').onclick=async()=>{areaStatus.textContent='오피넷 시·도 조회 중…';province.disabled=true;district.disabled=true;province.replaceChildren(new Option('선택하세요',''));district.replaceChildren(new Option('시·도를 먼저 선택',''));try{const j=await api('/api/areas');for(const el of [province,topArea,q('#oilUreaArea')]){while(el.options.length>1)el.remove(1)}for(const x of j.items||[]){province.add(new Option(x.name,x.code));topArea.add(new Option(x.name,x.code));q('#oilUreaArea').add(new Option(x.name,x.code))}province.disabled=false;areaStatus.textContent='시·도 '+(j.items||[]).length+'개 조회 완료'}catch(e){areaStatus.textContent='지역코드 조회 실패: '+e.message}};
province.onchange=async()=>{district.disabled=true;district.replaceChildren(new Option('시·군·구 선택',''));if(!province.value)return;areaStatus.textContent='시·군·구 조회 중…';try{const j=await api('/api/areas?area='+encodeURIComponent(province.value));for(const x of j.items||[]){district.add(new Option(x.name,x.code));topArea.add(new Option(province.selectedOptions[0].text+' '+x.name,x.code))}district.disabled=false;areaStatus.textContent='시·군·구 '+(j.items||[]).length+'개 조회 완료'}catch(e){areaStatus.textContent='시·군·구 조회 실패: '+e.message}};

q('#oilSigunAverage').onclick=async()=>{
 const sido=province.value,sigun=district.value,output=q('#oilSigunResults');output.replaceChildren();
 if(!sido){areaStatus.textContent='먼저 시·도를 선택하세요.';return}
 const params=new URLSearchParams({sido});if(sigun)params.set('sigun',sigun);
 areaStatus.textContent='오피넷 시·군·구 평균가격 조회 중…';
 try{
  const response=await api('/api/prices/sigun-average?'+params);
  const rows=Array.isArray(response.items)?response.items:[];
  areaStatus.textContent='실제 평균가격 '+rows.length+'건 조회 · '+new Date(response.fetchedAt).toLocaleString('ko-KR');
  const names={B027:'휘발유',B034:'고급휘발유',D047:'경유',C004:'실내등유',K015:'자동차 LPG'};
  const table=document.createElement('table'),thead=document.createElement('thead'),tr=document.createElement('tr');
  for(const n of ['시·군·구','유종','평균가격(원/L)','전일 대비']){const th=document.createElement('th');th.textContent=n;tr.append(th)}thead.append(tr);table.append(thead);
  const tbody=document.createElement('tbody');
  for(const row of rows){const t=document.createElement('tr');const diff=Number(row.difference);
   for(const v of [row.sigunName||row.sigunCode,names[row.fuelCode]||row.fuelCode,Number(row.price).toLocaleString('ko-KR',{minimumFractionDigits:2,maximumFractionDigits:2}),Number.isFinite(diff)?(diff>0?'+':'')+diff.toFixed(2):'—']){const td=document.createElement('td');td.textContent=v;t.append(td)}tbody.append(t)}
  table.append(tbody);output.append(table);
 }catch(e){areaStatus.textContent='평균 유가 조회 실패: '+e.message}
};
async function startLive(){try{const j=await api('/api/health');if(!j.ok)throw Error('health');status('연결됨',Boolean(j.opinetConfigured));if(!j.opinetConfigured)q('#oilApiBadge').textContent='키 미등록';q('#oilLoadAreas').click()}catch{q('#oilApiBadge').textContent='연결 확인 필요';q('#oilApiStatus').textContent='서버 연결을 확인해 주세요. 하단 설정에서 주소를 변경할 수 있습니다.'}}
startLive();
})();