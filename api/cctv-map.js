/* CCTV map -> same camera's official MP4 -> inline player below the map. */
(()=>{'use strict';
const API='https://oilpick-api.kenter6746060.workers.dev/api/cctv/';
let state=null,statusPromise=null;
const apiStatus=()=>statusPromise||(statusPromise=fetch(API+'status',{cache:'no-store',signal:AbortSignal.timeout(5000)}).then(r=>r.ok?r.json():null).catch(()=>null));
function mount(){
 const page=document.querySelector('.roadplus-page');
 if(state?.page===page)return;
 if(state){state.destroy?.();state=null;}
 if(!page||!window.L)return;
 const current=state={page};
 apiStatus().then(info=>{
  if(state!==current||!page.isConnected)return;
  const configured=info?.configured===true;
  const section=document.createElement('section');section.className='oil-cctv-native';
  section.innerHTML='<div class="oil-cctv-head"><h3>고속도로 CCTV 지도</h3><button type="button" data-cctv-query>현재 지도 CCTV 불러오기</button></div><div class="oil-cctv-map" aria-label="고속도로 CCTV 위치 지도"></div><p class="oil-cctv-status" role="status" aria-live="polite">지도에서 CCTV를 선택하세요.</p><section class="oil-cctv-player"><div class="oil-cctv-head"><h3 data-cctv-name>CCTV 영상</h3><button type="button" data-cctv-replay disabled>영상 다시 불러오기</button></div><video controls playsinline webkit-playsinline muted preload="none" hidden></video><p data-cctv-media-status role="status" aria-live="polite">위 지도에서 카메라 아이콘을 누르면 해당 CCTV 영상이 이곳에 표시됩니다.</p><a data-cctv-external target="_blank" rel="noopener noreferrer" hidden>제공 영상 원본 열기</a><small>출처: 국토교통부 국가교통정보센터(ITS) · 원본 동영상의 재생 시간은 제공기관 기준</small></section>';
  page.prepend(section);
  const oldLayout=page.querySelector('.oil-roadplus-layout');
  let oldDetails=null;
  if(oldLayout){
   oldDetails=document.createElement('details');oldDetails.className='oil-cctv-official';const summary=document.createElement('summary');summary.textContent='한국도로공사 ROADPLUS 공식 교통지도·속보';oldDetails.append(summary);oldLayout.before(oldDetails);oldDetails.append(oldLayout);oldDetails.open=true;
  }
  const host=section.querySelector('.oil-cctv-map'),status=section.querySelector('.oil-cctv-status'),query=section.querySelector('[data-cctv-query]'),player=section.querySelector('.oil-cctv-player'),name=section.querySelector('[data-cctv-name]'),mediaStatus=section.querySelector('[data-cctv-media-status]'),video=section.querySelector('video'),replay=section.querySelector('[data-cctv-replay]'),external=section.querySelector('[data-cctv-external]');
  const map=L.map(host,{scrollWheelZoom:false}).setView([36.6,127.7],10);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
  const layer=L.layerGroup().addTo(map);
  const icon=L.divIcon({className:'oil-cctv-marker',html:'<span aria-hidden="true">📹</span>',iconSize:[34,34],iconAnchor:[17,17]});
  let selected=null,marked=null,requestController=null,lookupId=0;
  const mediaMessage=msg=>mediaStatus.textContent=msg;
  function openCamera(camera,marker,scroll=true){
   selected=camera;
   marked?.getElement()?.classList.remove('selected');
   marked=marker;marked?.getElement()?.classList.add('selected');
   name.textContent=camera.name;
   replay.disabled=false;video.pause();video.removeAttribute('src');video.load();video.hidden=true;external.hidden=true;
   let source;try{source=new URL(camera.url)}catch{}
   if(!source||!['https:','http:'].includes(source.protocol)){mediaMessage('이 CCTV 영상 주소를 사용할 수 없습니다.');return;}
   external.href=source.href;external.hidden=false;
   if(source.protocol!=='https:'||!camera.inline){
    mediaMessage('제공기관 영상 주소가 HTTP입니다. 보안상 이 화면에서 재생할 수 없어 원본 보기로 연결합니다.');
   }else{
    video.hidden=false;video.src=source.href;video.muted=true;video.playsInline=true;video.load();mediaMessage('영상을 불러오는 중…');
    video.play().catch(()=>{if(selected===camera)mediaMessage('자동재생이 제한되면 영상의 ▶ 재생 버튼을 누르세요.');});
   }
   if(scroll)player.scrollIntoView({block:'nearest',behavior:'smooth'});
  }
  video.addEventListener('playing',()=>mediaMessage('선택한 CCTV 영상 재생 중'));
  video.addEventListener('ended',()=>mediaMessage('영상 재생이 끝났습니다. 다시 불러오기 또는 영상 재생 버튼을 이용하세요.'));
  video.addEventListener('error',()=>{if(video.getAttribute('src'))mediaMessage('영상 재생이 제한되었습니다. 다시 불러오기 또는 제공 영상 원본을 이용하세요.');});
  function mapBounds(){
   const b=map.getBounds();return{minX:Math.max(124,b.getWest()),maxX:Math.min(132,b.getEast()),minY:Math.max(33,b.getSouth()),maxY:Math.min(39.5,b.getNorth())};
  }
  async function fetchRows(bounds){
   if(bounds.maxX-bounds.minX>2||bounds.maxY-bounds.minY>2)throw Error('ZOOM_IN');
   requestController?.abort();requestController=new AbortController();
   const res=await fetch(API+'cameras?'+new URLSearchParams(bounds),{signal:requestController.signal,cache:'no-store'});
   const data=await res.json();if(!res.ok||!Array.isArray(data.items))throw Error(data.error||'ITS_CCTV_UPSTREAM');
   return data;
  }
  function showError(err){
   const msg={ZOOM_IN:'지도를 확대한 후 CCTV를 불러오세요.',ITS_CCTV_NO_CAMERAS:'현재 조회 범위에 영상이 제공되는 CCTV가 없습니다.',ITS_CCTV_BUDGET_UNAVAILABLE:'오늘 CCTV 조회 한도에 도달했습니다.',ITS_CCTV_NOT_CONFIGURED:'CCTV 영상 인증이 아직 연결되지 않았습니다.'};
   status.textContent=msg[err.message]||'CCTV 위치 조회가 실패했습니다. 기존 공식 교통지도는 아래에서 이용할 수 있습니다.';
   if(oldDetails)oldDetails.open=true;
  }
  async function loadMarkers(){
   const requestId=++lookupId;query.disabled=true;status.textContent='현재 지도 범위 CCTV 조회 중…';
   try{
    const data=await fetchRows(mapBounds());if(requestId!==lookupId||!section.isConnected)return;
    layer.clearLayers();marked=null;
    for(const row of data.items){
     if(!row?.id||!Number.isFinite(row.lat)||!Number.isFinite(row.lng))continue;
     const marker=L.marker([row.lat,row.lng],{icon,title:row.name,alt:row.name,keyboard:true}).addTo(layer);
     const label=document.createElement('span');label.textContent=row.name;marker.bindTooltip(label);
     marker.on('click',()=>openCamera(row,marker));
     if(selected?.id===row.id){marked=marker;marker.getElement()?.classList.add('selected');}
    }
    status.textContent=data.items.length+'개 CCTV · 지도 위 카메라 아이콘을 누르면 아래에서 재생합니다.';
    if(oldDetails)oldDetails.open=false;
   }catch(err){if(requestId===lookupId&&err.name!=='AbortError')showError(err)}
   finally{if(requestId===lookupId)query.disabled=false;}
  }
  replay.addEventListener('click',async()=>{
   if(!selected)return;
   const camera=selected,requestId=++lookupId;replay.disabled=true;query.disabled=true;mediaMessage('선택한 CCTV 영상 주소 갱신 중…');
   try{
    const data=await fetchRows({minX:Math.max(124,camera.lng-.01),maxX:Math.min(132,camera.lng+.01),minY:Math.max(33,camera.lat-.01),maxY:Math.min(39.5,camera.lat+.01)});
    if(requestId!==lookupId||selected?.id!==camera.id||!section.isConnected)return;
    const refreshed=data.items.find(row=>row.id===camera.id);
    if(!refreshed)throw Error('CCTV_NOT_FOUND');openCamera(refreshed,marked,false);
   }catch(err){if(requestId===lookupId&&selected?.id===camera.id&&err.name!=='AbortError')mediaMessage('선택한 CCTV 영상 주소를 갱신하지 못했습니다. 기존 영상 또는 원본 보기를 이용하세요.')}
   finally{if(requestId===lookupId){replay.disabled=false;query.disabled=false;}}
  });
  query.addEventListener('click',()=>{if(configured)loadMarkers();});
  map.on('moveend',()=>{if(configured&&!query.disabled)status.textContent='이동한 지도 범위는 CCTV 불러오기 버튼으로 조회할 수 있습니다.';});
  const observer=new ResizeObserver(()=>map.invalidateSize({pan:false}));observer.observe(host);
  current.destroy=()=>{lookupId++;requestController?.abort();video.pause();video.removeAttribute('src');video.load();observer.disconnect();map.remove();};
  if(!configured){
   query.disabled=true;query.textContent='영상 연결 대기';
   status.textContent=info?'ITS 영상 인증키가 미등록 상태입니다. 지도와 하단 재생창을 확인할 수 있습니다.':'영상 연동 서버에 연결하지 못했습니다. 아래 공식 교통지도는 계속 이용할 수 있습니다.';
   mediaMessage('영상 연결 확인 대기 중 · 현재 실시간 영상은 아래 ROADPLUS 공식 지도에서 확인하세요.');
  }
  requestAnimationFrame(()=>{if(section.isConnected){map.invalidateSize();if(mapBounds().maxX-mapBounds().minX>2)map.setZoom(11);if(configured)loadMarkers();}});
 });
}
window.oilCctvMount=mount;
const view=document.getElementById('view');if(view)new MutationObserver(mount).observe(view,{childList:true});mount();
})();
