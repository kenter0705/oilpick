/* OILPICK nearby: GPS -> Opinet API -> simple Kakao Map links (no Kakao SDK or key). */
(()=>{'use strict';
const API='https://oilpick-api.kenter6746060.workers.dev';
const KATEC='+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43 +units=m +no_defs';
const FUELS={'휘발유':'gasoline','경유':'diesel','고급휘발유':'premium','실내등유':'kerosene','자동차LPG':'lpg'};
const q=s=>document.querySelector(s),fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:0});
const state={position:null,items:[],token:0};
function status(msg){const el=q('#oilNearbyStatus');if(el)el.textContent=msg}
function coordsToKATEC(lat,lng){if(typeof proj4!=='function')throw Error('위치 좌표 변환 모듈을 사용할 수 없습니다.');return proj4('EPSG:4326',KATEC,[lng,lat])}
function kakaoSearch(station,route=false){const name=String(station.name||'주유소');if(station.x!=null&&station.y!=null&&typeof proj4==='function'){try{const [lng,lat]=proj4(KATEC,'EPSG:4326',[Number(station.x),Number(station.y)]);if(lng>=123&&lng<=133&&lat>=32&&lat<=40)return 'https://map.kakao.com/link/'+(route?'to':'map')+'/'+encodeURIComponent(name)+','+lat.toFixed(6)+','+lng.toFixed(6)}catch{}}const term=[name,station.address].filter(Boolean).join(' ');return 'https://map.kakao.com/?q='+encodeURIComponent(term)}
function fillResults(){const root=q('#oilNearbyResults');if(!root)return;root.replaceChildren();if(!state.items.length){root.textContent='조회된 주유소가 없습니다.';return}for(const [i,station] of state.items.entries()){const article=document.createElement('article');article.className='oil-nearby-card';const title=document.createElement('strong');title.textContent=(i+1)+'. '+(station.name||'주유소');const price=document.createElement('div');price.className='oil-nearby-price';price.textContent=fmt(station.price)+'원/L';const desc=document.createElement('div');desc.className='sub';desc.textContent=(station.distanceMeters!==null&&station.distanceMeters!==undefined?'기준점 거리 '+fmt(station.distanceMeters)+'m · ':'')+(station.brand||'상표 미상');const link=document.createElement('a');link.className='iconbtn';link.href=kakaoSearch(station);link.target='_blank';link.rel='noopener noreferrer';link.textContent='카카오맵에서 위치 보기';const direct=document.createElement('a');direct.className='iconbtn';direct.style.marginLeft='7px';direct.href=kakaoSearch(station,true);direct.target='_blank';direct.rel='noopener noreferrer';direct.textContent='길찾기';article.append(title,price,desc,link,direct);root.append(article)}}
function showKakaoLinks(){const side=q('#oilNearbyRealMap');if(!side)return;side.replaceChildren();side.classList.add('oil-kakao-links');const heading=document.createElement('h3');heading.textContent='카카오맵 바로가기';const note=document.createElement('p');note.className='sub';note.textContent='주유소를 선택하면 카카오맵에서 실제 위치와 길찾기를 확인할 수 있습니다. 별도 지도 API 키가 필요하지 않습니다.';side.append(heading,note);const all=document.createElement('a');all.className='oil-kakao-station-link';all.href='https://map.kakao.com/?q='+encodeURIComponent('주변 주유소');all.target='_blank';all.rel='noopener noreferrer';all.textContent='카카오맵에서 주유소 검색';side.append(all);if(state.position){const here=document.createElement('a');here.className='iconbtn';here.href='https://map.kakao.com/?q='+encodeURIComponent(state.position.lat.toFixed(6)+','+state.position.lng.toFixed(6));here.target='_blank';here.rel='noopener noreferrer';here.textContent='현재 GPS 좌표 지도에서 검색';side.append(here)}for(const station of state.items.slice(0,5)){const a=document.createElement('a');a.className='oil-kakao-station-link';a.href=kakaoSearch(station);a.target='_blank';a.rel='noopener noreferrer';a.textContent=(station.name||'주유소')+' · '+fmt(station.price)+'원/L';side.append(a)}}
async function lookup(){const token=++state.token,button=q('#oilNearbyGps');if(!button)return;if(!navigator.geolocation){status('브라우저에서 GPS를 지원하지 않습니다.');return}button.disabled=true;status('GPS 위치 권한을 요청합니다…');try{
const position=await (async()=>{if(!window.isSecureContext)throw Error('GPS 위치 검색은 HTTPS 사이트에서만 실행됩니다.');const options=[{enableHighAccuracy:true,timeout:12000,maximumAge:30000},{enableHighAccuracy:false,timeout:15000,maximumAge:60000}];let error;for(const option of options){try{return await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,option))}catch(e){error=e;if(e.code===1)break}}throw error})();
if(token!==state.token)return;state.position={lat:position.coords.latitude,lng:position.coords.longitude};
const [x,y]=coordsToKATEC(state.position.lat,state.position.lng);
const wantedRadius=Number(q('#oilNearbyRadius').value),fuel=FUELS[q('#fuel')?.value]||'gasoline',sort=q('#oilNearbySort').value;
const centers=[[x,y]];
// Official Opinet aroundAll.do accepts at most 5,000 m per request.
// For a larger selected radius sample six evenly spaced outer points.
// This is exploratory coverage only, not an exhaustive 30 km station search.
if(wantedRadius>5000){const offset=Math.max(1000,wantedRadius-3500);for(let k=0;k<6;k++){const a=k*Math.PI/3;centers.push([x+Math.cos(a)*offset,y+Math.sin(a)*offset])}}
const unique=new Map();let succeeded=0,failed=0;
for(let i=0;i<centers.length;i++){
 if(token!==state.token)return;
 status('오피넷 실제 가격 검색 중 · '+(i+1)+'/'+centers.length+'개 검색 지점');
 const c=centers[i],params=new URLSearchParams({x:String(c[0]),y:String(c[1]),radius:'5000',sort,fuel});
 try{
  const response=await fetch(API+'/api/stations/around?'+params);
  const body=await response.json();if(!response.ok)throw Error(body.message||body.error||'조회 실패');
  succeeded++;
  for(const item of body.items||[]){
   if(item.x===null||item.y===null||!Number.isFinite(Number(item.x))||!Number.isFinite(Number(item.y)))continue;
   const meters=Math.hypot(Number(item.x)-x,Number(item.y)-y);
   if(meters>wantedRadius)continue;
   const key=item.id||String(item.name)+'-'+item.x+'-'+item.y;
   const existing=unique.get(key);
   if(!existing||Number(item.price)<Number(existing.price))unique.set(key,{...item,distanceMeters:meters});
  }
 }catch(e){failed++}
}
if(token!==state.token)return;
state.items=[...unique.values()].sort((a,b)=>sort==='2'?a.distanceMeters-b.distanceMeters:Number(a.price)-Number(b.price)).slice(0,20);
fillResults();showKakaoLinks();
const partial=wantedRadius>5000;
status('실제 오피넷 주유소 '+state.items.length+'곳 · 반경 '+wantedRadius/1000+'km · '+succeeded+'/'+centers.length+'개 지점 조회'+(partial?' · 일부 지점 표본 검색이므로 반경 내 모든 주유소를 포함하지 않습니다.':'')+(failed?' · '+failed+'개 지점 조회 실패':''));

}catch(e){if(token===state.token)status(e.code===1?'GPS 권한이 거부되었습니다. 휴대폰 위치 서비스와 브라우저 사이트 위치 권한을 허용하거나 아래 지역 검색을 이용하세요.':e.code===2?'현재 위치를 확인할 수 없습니다.':e.code===3?'GPS 조회 시간이 초과됐습니다. 지역별 검색을 이용할 수 있습니다.':e.message)}finally{if(button.isConnected)button.disabled=false}}

const MOBILE_AREAS=[['01','서울'],['02','경기'],['03','강원'],['04','충북'],['05','충남'],['06','전북'],['20','광주·전남'],['08','경북'],['09','경남'],['10','부산'],['11','제주'],['14','대구'],['15','인천'],['17','대전'],['18','울산'],['19','세종']];
function ensureManualArea(){
 const bar=q('.oil-nearby-toolbar');if(!bar||q('#oilMobileArea'))return;
 const section=document.createElement('div');section.className='oil-manual-area';
 const label=document.createElement('label');label.textContent='GPS가 안 될 때 ';
 const select=document.createElement('select');select.id='oilMobileArea';select.setAttribute('aria-label','검색 시도');
 select.add(new Option('지역 선택',''));for(const [id,name] of MOBILE_AREAS)select.add(new Option(name,id));
 label.append(select);const btn=document.createElement('button');btn.type='button';btn.id='oilMobileAreaSearch';btn.className='iconbtn';btn.textContent='지역 최저가 검색';section.append(label,btn);bar.after(section);btn.onclick=searchArea;
 const st=document.createElement('style');st.textContent='.oil-manual-area{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0 12px}.oil-manual-area label{display:flex;gap:7px;align-items:center;font-size:12px;color:#627565}.oil-manual-area select{min-height:40px;border:1px solid #dae8df;border-radius:9px;background:white;padding:6px 12px}.oil-nearby-card a.iconbtn{display:inline-block;margin-top:7px}@media(max-width:740px){.oil-manual-area{display:grid;grid-template-columns:1fr}.oil-manual-area label,.oil-manual-area select,.oil-manual-area button{width:100%;min-height:44px}.oil-nearby-card a.iconbtn{min-height:42px;padding:9px 12px}}';document.head.append(st)
}
async function searchArea(){
 const code=q('#oilMobileArea')?.value;if(!code){status('검색할 지역을 선택하세요.');return}
 const token=++state.token,btn=q('#oilMobileAreaSearch');btn.disabled=true;status('지역별 오피넷 실제 최저가 검색 중…');
 try{
  const params=new URLSearchParams({area:code,cnt:'20',fuel:FUELS[q('#fuel')?.value]||'gasoline'});
  const response=await fetch(API+'/api/prices/lowest?'+params),body=await response.json();
  if(!response.ok)throw Error(body.message||body.error||'오피넷 조회 오류');
  if(token!==state.token)return;
  state.items=(body.items||[]).filter(item=>item.price!==null&&Number.isFinite(Number(item.price))).slice(0,20);
  state.position=null;fillResults();showKakaoLinks();
  const label=MOBILE_AREAS.find(row=>row[0]===code)?.[1]||'선택 지역';
  status(label+' 지역 최저가 '+state.items.length+'곳 조회 · GPS를 이용하지 않는 지역별 검색 결과입니다.');
 }catch(e){if(token===state.token)status('지역 검색 실패: '+e.message)}
 finally{if(btn.isConnected)btn.disabled=false}
}
window.oilNearbyMount=()=>{const button=q('#oilNearbyGps');if(!button||button.dataset.bound)return;button.dataset.bound='1';button.onclick=lookup;ensureManualArea();for(const id of ['#oilNearbyRadius','#oilNearbySort'])q(id).onchange=()=>{if(state.position)lookup()};fillResults();showKakaoLinks();};
if(q('#oilNearbyGps'))window.oilNearbyMount();
})();