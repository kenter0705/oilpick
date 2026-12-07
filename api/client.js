/* OILPICK optional live API client. No credentials in this file. */
(()=>{'use strict';
const key='oilpick-public-api-url';
const panel=document.createElement('section');
panel.className='panel';
panel.style.marginTop='12px';
panel.innerHTML='<div class="row"><div><h3>실시간 오피넷 유가</h3><p class="sub">API 인증키는 서버 Secret으로만 관리합니다. 아래에는 공개 중계 서버 주소만 입력합니다.</p></div><span class="tag" id="oilApiBadge">미연결</span></div><div class="toolbar"><input type="url" class="search" id="oilApiUrl" placeholder="https://oilpick-api.계정.workers.dev"><button type="button" class="primary" id="oilApiConnect">서버 연결 확인</button><label>검색 범위 <select id="oilTopArea"><option value="">전국</option></select></label><label>조회 건수 <select id="oilTopCount"><option value="10">TOP 10</option><option value="20" selected>TOP 20</option></select></label><button type="button" class="iconbtn" id="oilApiFetch">지역별 최저가 조회</button></div><div class="sub" role="status" aria-live="polite" id="oilApiStatus">중계 서버가 등록되지 않았습니다. 기존 데모는 계속 사용할 수 있습니다.</div><div id="oilApiResults"></div>';
const areaPanel=document.createElement('div');areaPanel.className='panel';areaPanel.style.marginTop='12px';areaPanel.innerHTML='<h3>지역코드 조회 (오피넷)</h3><p class="sub">시·도 선택 후 해당 시·군·구 코드를 조회합니다. 실시간 서버 연결이 필요합니다.</p><div class="toolbar"><button class="iconbtn" type="button" id="oilLoadAreas">시·도 불러오기</button><label>시·도 <select id="oilProvince" disabled><option value="">선택하세요</option></select></label><label>시·군·구 <select id="oilDistrict" disabled><option value="">시·도를 먼저 선택</option></select></label></div><div class="sub" id="oilAreaStatus" role="status"></div><div class="toolbar"><button type="button" class="primary" id="oilSigunAverage">선택 지역 평균 유가 조회</button></div><div id="oilSigunResults" class="tablewrap"></div>';panel.append(areaPanel);
const target=document.getElementById('view');if(!target)return;
target.before(panel);
const q=s=>panel.querySelector(s),status=(t,ok=false)=>{q('#oilApiStatus').textContent=t;q('#oilApiBadge').textContent=ok?'중계 서버 연결':'미연결'};
try{q('#oilApiUrl').value=localStorage.getItem(key)||''}catch{}
function base(){const s=q('#oilApiUrl').value.trim();let u;try{u=new URL(s)}catch{throw Error('올바른 서버 주소를 입력해 주세요.')};if(u.protocol!=='https:')throw Error('HTTPS 서버만 허용합니다.');return u.origin}
async function api(path){const u=base()+path;const controller=new AbortController();const id=setTimeout(()=>controller.abort(),12000);try{const r=await fetch(u,{signal:controller.signal,headers:{Accept:'application/json'}});let data;try{data=await r.json()}catch{throw Error('서버에서 JSON이 아닌 응답을 받았습니다.')};if(!r.ok)throw Error(data.message||data.error||'HTTP '+r.status);return data}finally{clearTimeout(id)}}
q('#oilApiConnect').onclick=async()=>{status('서버 연결을 확인하고 있습니다…');try{const j=await api('/api/health');if(!j.ok)throw Error('상태 응답이 올바르지 않습니다.');localStorage.setItem(key,base());status(j.opinetConfigured?'중계 서버 연결됨 · 오피넷 키 설정됨':'서버 연결됨 · 오피넷 키 미등록',true)}catch(e){status('연결 실패: '+e.message)}};
q('#oilApiFetch').onclick=async()=>{const output=q('#oilApiResults');output.replaceChildren();status('오피넷 유가 조회 중…');try{const fuels={'휘발유':'gasoline','경유':'diesel','고급휘발유':'premium','실내등유':'kerosene','자동차LPG':'lpg'};const selected=document.getElementById('fuel')?.value||'휘발유';const params=new URLSearchParams({fuel:fuels[selected]||'gasoline',cnt:q('#oilTopCount').value});if(q('#oilTopArea').value)params.set('area',q('#oilTopArea').value);const j=await api('/api/prices/lowest?'+params);const items=Array.isArray(j.items)?j.items:[];status('오피넷 실시간 API 응답 · '+items.length+'곳 · '+new Date(j.fetchedAt).toLocaleString('ko-KR'),true);if(!items.length){output.textContent='요청은 성공했지만 주유소 가격 데이터가 없습니다.';return}const table=document.createElement('table');const head=document.createElement('thead');head.innerHTML='<tr><th>주유소명</th><th>원/L</th><th>주소</th></tr>';table.append(head);const body=document.createElement('tbody');for(const s of items){const tr=document.createElement('tr');for(const value of [s.name,Number(s.price).toLocaleString('ko-KR'),s.address||'정보 없음']){const td=document.createElement('td');td.textContent=value;tr.append(td)}body.append(tr)}table.append(body);const wrap=document.createElement('div');wrap.className='tablewrap';wrap.append(table);output.append(wrap)}catch(e){status('조회 실패: '+e.message);output.textContent='데모 정보와 실제 데이터를 혼동하지 않도록 조회 실패 시 임의 가격은 표시하지 않습니다.'}};
const province=q('#oilProvince'),district=q('#oilDistrict'),areaStatus=q('#oilAreaStatus');
const topArea=q('#oilTopArea');
q('#oilLoadAreas').onclick=async()=>{areaStatus.textContent='오피넷 시·도 조회 중…';province.disabled=true;district.disabled=true;province.replaceChildren(new Option('선택하세요',''));district.replaceChildren(new Option('시·도를 먼저 선택',''));try{const j=await api('/api/areas');for(const x of j.items||[]){province.add(new Option(x.name,x.code));topArea.add(new Option(x.name,x.code))}province.disabled=false;areaStatus.textContent='시·도 '+(j.items||[]).length+'개 조회 완료'}catch(e){areaStatus.textContent='지역코드 조회 실패: '+e.message}};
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
})();