/* Oilpick urea map view. Reads saved Opinet JSON or labeled user CSV, never calls Opinet directly. */
(()=>{'use strict';
const $=s=>document.querySelector(s);
const root=$('[data-live-pane="urea"]');if(!root)return;
const area=$('#oilUreaArea'),stock=$('#oilUreaStockOnly'),button=$('#oilUreaFetch'),list=$('#oilUreaResults'),status=$('#oilUreaStatus'),mapNote=$('#oilUreaMapNote'),mapHost=$('#oilUreaMap');
if(!area||!list||!mapHost)return;
const names={'충청북도':'04','충북':'04','서울특별시':'01','서울':'01','경기도':'02','경기':'02','강원특별자치도':'03','강원도':'03','강원':'03','충청남도':'05','충남':'05','전북특별자치도':'06','전라북도':'06','전북':'06','전라남도':'07','전남':'07','경상북도':'08','경북':'08','경상남도':'09','경남':'09','부산광역시':'10','부산':'10','제주특별자치도':'11','제주':'11','대구광역시':'14','대구':'14','인천광역시':'15','인천':'15','대전광역시':'17','대전':'17','울산광역시':'18','울산':'18','세종특별자치시':'19','세종':'19','광주광역시':'20','광주':'20'};
let records=[],source='csv',capture='',map=null,markers=null;
function province(x){return names[String(x.region||'').trim()]||names[String(x.address||'').trim().split(/\s+/)[0]]||x.areaCode||''}
function locate(x){
 if(!x.x||!x.y||typeof proj4!=='function')return null;
 try{
  const p=proj4('+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs','EPSG:4326',[Number(x.x),Number(x.y)]);
  return p[0]>124&&p[0]<132&&p[1]>33&&p[1]<39?[p[1],p[0]]:null
 }catch{return null}
}
function searchLink(x){return 'https://map.kakao.com/?q='+encodeURIComponent((x.name||'')+' '+(x.address||''))}
function drawMap(rows){
 if(typeof L==='undefined'){mapNote.textContent='지도를 불러오지 못했습니다. 목록의 지도 검색 링크를 이용하세요.';return}
 if(!map){
  map=L.map(mapHost,{preferCanvas:true,scrollWheelZoom:false}).setView([36.4,127.6],7);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
  markers=L.layerGroup().addTo(map)
 }
 markers.clearLayers();const bounds=[];let total=0;
 for(const x of rows){
  const pos=locate(x);if(!pos)continue;total++;
  if(bounds.length>=500)continue;
  const marker=L.circleMarker(pos,{radius:6,color:x.stockReported==='N'?'#b16c62':'#26734d',weight:1,fillOpacity:.85}).addTo(markers);
  const content=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('p'),a=document.createElement('a');
  title.textContent=x.name||'요소수 판매점';text.textContent=(x.address||'')+' · '+(x.pricePerLiter==null?'가격 미확인':Number(x.pricePerLiter).toLocaleString('ko-KR')+'원/L');
  a.textContent='카카오맵 길찾기';a.href=searchLink(x);a.target='_blank';a.rel='noopener noreferrer';content.append(title,text,a);marker.bindPopup(content);bounds.push(pos);
 }
 setTimeout(()=>{if(!mapHost.isConnected)return;map.invalidateSize();if(bounds.length)map.fitBounds(bounds,{padding:[24,24],maxZoom:12})},90);
 mapNote.textContent=total?'저장된 좌표 '+total+'곳 중 최대 500곳 표시 · 초록색 판매 신고 / 갈색 재고 N 신고':'위치 좌표가 없어 지도 핀은 표시하지 않았습니다. 각 주유소의 지도 검색 링크를 이용하세요.';
}
function show(){
 const matching=records.filter(x=>!area.value||province(x)===area.value);
 const rows=source==='official'&&stock.checked?matching.filter(x=>x.stockReported==='Y'):matching;
 list.replaceChildren();
 if(!rows.length){
  status.textContent=source==='official'&&stock.checked?'재고 Y 신고 매장이 없습니다. 필터를 해제해 확인하세요.':'선택 지역에 저장된 요소수 판매점이 없습니다.';
  drawMap([]);return;
 }
 const table=document.createElement('table'),head=document.createElement('thead'),hr=document.createElement('tr');
 for(const title of ['주유소','판매가 원/L','판매·재고 정보','지도']){const th=document.createElement('th');th.textContent=title;hr.append(th)}
 head.append(hr);table.append(head);const body=document.createElement('tbody');
 for(const x of rows.slice(0,300)){
  const tr=document.createElement('tr');
  for(const value of [x.name,x.pricePerLiter==null?'미확인':Number(x.pricePerLiter).toLocaleString('ko-KR'),source==='csv'?'CSV · '+(x.saleStatus||'판매 여부 미확인')+' · 기준일 미확인':x.stockReported==='Y'?'재고 Y 신고':x.stockReported==='N'?'재고 N 신고':'신고 미확인']){
   const td=document.createElement('td');td.textContent=value||'—';tr.append(td)
  }
  const td=document.createElement('td'),a=document.createElement('a');a.href=searchLink(x);a.target='_blank';a.rel='noopener noreferrer';a.textContent=(x.address||'주소 미확인')+' · 지도 보기';td.append(a);tr.append(td);body.append(tr);
 }
 table.append(body);list.append(table);
 status.textContent=(source==='csv'?'이용자 제공 전국 CSV · 가격 기준일 미확인 · 판매/매진은 원본 표시이며 현재 재고로 간주하지 않음': '오피넷 저장 자료 · '+capture+' · 신고 정보는 수집 당시 기준')+' · '+rows.length+'곳 조회'+(rows.length>300?' · 표는 앞 300곳 표시':'');
 drawMap(rows);
}
function parseCsv(csv){
 const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
 const header=lines.shift().split(',');
 return lines.map(line=>{
  const a=line.split(',');if(a.length!==header.length)return null;
  const x=Object.fromEntries(header.map((key,i)=>[key,a[i]]));
  return {name:x['상호'],address:x['주소'],region:x['지역'],brand:x['상표'],phone:x['전화번호'],pricePerLiter:Number(x['단가'])||null,stockReported:'UNKNOWN',saleStatus:x['재고상황'],autoDispenser:x['요소수 자동 주입기']};
 }).filter(x=>x&&x.name);
}
async function load(){
 status.textContent='저장된 요소수 주유소 자료 확인 중…';button.disabled=true;
 try{
  const r=await fetch('./data/daily-prices.json',{cache:'no-store'}),j=r.ok?await r.json():{};
  if(!Array.isArray(j.urea?.items)||!j.urea.items.length)throw Error('저장된 공식 요소수 자료 없음');
  records=j.urea.items;source='official';capture=j.urea.collectedAt?new Date(j.urea.collectedAt).toLocaleString('ko-KR'):'기준 시각 미확인';
 }catch{
  try{
   let r=await fetch('./data/urea-stations-national.csv',{cache:'no-store'});if(!r.ok)r=await fetch('./data/urea-stations-upload.csv',{cache:'no-store'});if(!r.ok)throw Error('CSV unavailable');
   records=parseCsv(await r.text());source='csv';capture='원본 기준일 미기재';
   if(!records.length)throw Error('empty CSV');
  }catch{status.textContent='저장된 요소수 자료가 없습니다. 오피넷 공식 요소수 지도에서 확인하세요.';list.replaceChildren();const a=document.createElement('a');a.href='https://www.opinet.co.kr/searUreaSelect.do';a.textContent='오피넷 요소수 지도';a.target='_blank';a.rel='noopener noreferrer';list.append(a);button.disabled=false;return}
 }
 button.disabled=false;show();
}
button.onclick=load;
area.addEventListener('change',show);
stock.addEventListener('change',show);
root.addEventListener('click',e=>{if(e.target.closest('[data-live-tab="urea"]'))setTimeout(()=>map?.invalidateSize(),100)});
const tabButton=$('[data-live-tab="urea"]');if(tabButton)tabButton.addEventListener('click',()=>{if(!records.length)load();else setTimeout(()=>map?.invalidateSize(),100)});
})();