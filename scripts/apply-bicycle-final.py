from pathlib import Path
import re, subprocess, hashlib
p=Path('oilpick-bicycle.html')
assert subprocess.check_output(['git','hash-object',str(p)],text=True).strip()=='9ab91a2360d484cb8d52f1e64110ee79664e5422'
s=p.read_text()
def one(a,b):
 global s
 assert s.count(a)==1,(a[:100],s.count(a))
 s=s.replace(a,b)
# Actual image element, not the hidden pseudo-element.
one("$id('hero').querySelector('small').textContent=i===0?", "updateHomeBanner(i);$id('hero').querySelector('small').textContent=i===0?")
one("const originalOpen=openMenu, routes=D.routes", """const heroPhoto=document.querySelector('#hero .bike-art img'),previousHeroPhoto=heroPhoto?.getAttribute('src'),previousHeroAlt=heroPhoto?.alt;
function updateHomeBanner(i){if(!heroPhoto)return;heroPhoto.src=i===0?'./assets/changseon-samcheonpo-bridge.webp':previousHeroPhoto;heroPhoto.alt=i===0?'창선·삼천포대교 재현 이미지':previousHeroAlt}
const originalOpen=openMenu, routes=D.routes""")
start=s.index('/* User-approved home banner:')
end=s.index('</style>',start)
s=s[:start]+"""
#hero[data-page="0"]{min-height:0!important;overflow:hidden;box-sizing:border-box}
#hero[data-page="0"]::before,#hero[data-page="0"]::after{display:none!important}
#hero[data-page="0"] .bike-art{aspect-ratio:1829/860!important;overflow:hidden}
#hero[data-page="0"] .bike-art img{width:100%!important;height:100%!important;inset:0!important;object-fit:contain!important}
main{max-width:none!important;width:100%;box-sizing:border-box;padding:12px clamp(8px,1.1vw,20px)!important}
#dashboard{grid-template-columns:minmax(0,1fr)!important;align-items:start}
#dashboard .g-subgrid{grid-template-columns:minmax(220px,30%) minmax(0,1fr)!important;align-items:start}
#dashboard .g-list{max-height:clamp(400px,55vh,650px)}
.g-overviewmap{height:clamp(430px,60vh,700px)!important;min-height:0!important;width:100%;overflow:hidden;position:relative}
.g-detailmap{height:clamp(390px,55vh,620px)!important;min-height:0!important;width:100%;overflow:hidden;position:relative}
.gil-naver-map{position:absolute;inset:0;width:100%;height:100%;overflow:hidden}
.gil-naver-dot{display:block;width:14px;height:14px;background:#ad503c;border:2px solid white;border-radius:50%;box-shadow:0 1px 3px #0005;box-sizing:border-box}
.g-panel{min-height:0!important}
#naverSearchList{max-height:350px;overflow:auto}
#naverSearchMap{margin:6px 0}
.g-course-plan{display:grid;gap:8px;margin:10px 0}.g-course-plan li{margin:3px 0}
@media(max-width:650px){
 #dashboard .g-subgrid{grid-template-columns:1fr!important}
 #dashboard .g-list{max-height:260px}
 .g-overviewmap{height:420px!important}.g-detailmap{height:340px!important}
 #hero[data-page="0"] .bike-art{aspect-ratio:1829/860!important}
}
"""+s[end:]
# remove Kakao SDK and Leaflet from bicycle only. Use Naver map or domestic source-coordinate schematic.
one('<link rel="stylesheet" href="./vendor/leaflet/leaflet.css"><script src="./vendor/leaflet/leaflet.js"></script><meta name="gilmaru-kakao-js-key" content=""><meta name="gilmaru-kakao-rest-proxy" content="">','')
one("if(!valid.length){el.textContent='실제 좌표 미확보';return}","if(!valid.length&&!national){el.textContent='실제 좌표 미확보';return}")
one("for(const f of GIL_BOUNDARY.features){","for(const f of GIL_BOUNDARY.features.filter(f=>f.properties.name==='South Korea')){")
a=s.index("  // SDK is enabled only") if "  // SDK is enabled only" in s else s.index(" // SDK is enabled only")
b=s.index('\n}',a)
s=s[:a]+s[b:]
a=s.index('const gilActiveMaps=new Map();');b=s.index('</script><script>const D=',a)
s=s[:a]+Path('scripts/bicycle-naver-map.js').read_text()+'\n'+s[b:]
# All map-related links and UI, without changing unrelated product source metadata.
one("const kakao=(q)=>'https://map.kakao.com/link/search/'+encodeURIComponent(q);","const naverLink=(q)=>'https://map.naver.com/p/search/'+encodeURIComponent(q);")
s=s.replace("kakao(","naverLink(")
# The old link/map variants include a title and coordinate values; preserve desired information in query.
s=s.replace("'https://map.kakao.com/link/map/'+encodeURIComponent(","'https://map.naver.com/p/search/'+encodeURIComponent(")
s=s.replace("https://map.kakao.com","https://map.naver.com")
s=s.replace("카카오","네이버").replace("gilKakaoSearchPanel","gilNaverSearchPanel").replace("kakaoSearch","naverSearch").replace("kakaoRest","naverRest").replace("kakaoExternal","naverExternal").replace("kakaoPrev","naverPrev").replace("kakaoNext","naverNext").replace("sosKakao","sosNaver").replace("placeKakao","placeNaver").replace("'kakao'","'naver'")
# replace coordinates in URL with encoded coordinate/query part rather than old Kakao comma format.
s=s.replace("+' ,'+","+' ,'+")  # harmless
# Replace the old map screen completely with local data and explicit address Geocoding.
a=s.index('function gilNaverSearchPanel()');b=s.index('\n',a)
s=s[:a]+"""function gilNaverSearchPanel(){
 const c=$id('content');c.innerHTML='<h2>네이버 지도검색</h2><div class="g-filters"><input id="naverSearchQ" placeholder="장소·주소·자전거길 검색"><button id="naverSearchGo">검색</button><button id="naverExternal">네이버 지도에서 열기</button></div><p id="naverRestStatus" class="g-muted">등록된 코스·시설을 먼저 검색합니다. 주소 변환은 필요할 때만 1회 요청합니다.</p><div id="naverSearchMap" class="g-detailmap"></div><div id="naverSearchList"></div><div class="g-pager"><button id="naverPrev" disabled>이전</button><span id="naverSearchPage"></span><button id="naverNext" disabled>다음</button></div>';
 const q=$id('naverSearchQ'),status=$id('naverRestStatus');let rows=[],page=0,sequence=0;
 const catalog=[...routes.map(r=>({name:r.name,address:'등록 GPS 노선',lat:r.points[0][0],lon:r.points[0][1]})),...D.rentals.map(r=>({name:r.자전거대여소명,address:r.소재지도로명주소||r.소재지지번주소||'',lat:Number(r.위도),lon:Number(r.경도)})),...D.facilities.map(r=>({name:r[1],address:r[0],lat:Number(r[3]),lon:Number(r[2])})),...hundred.map(r=>({name:r.name,address:r.region})),{name:'남해 창선도 일주 추천 코스',address:'경남 남해군 창선면',lat:34.85662,lon:128.00692}];
 function render(){if(!q.isConnected)return;const f=rows.slice(page*20,page*20+20),pts=f.filter(x=>Number.isFinite(x.lat)&&Number.isFinite(x.lon)).map(x=>[x.lat,x.lon,x.name]);$id('naverSearchList').innerHTML=f.map(x=>'<article><strong>'+E(x.name)+'</strong><p>'+E(x.address||'')+'</p>'+link(naverLink(x.name+' '+(x.address||'')),'네이버 지도 상세')+'</article>').join('')||'<p>검색 결과 없음. 네이버 지도에서 장소명을 확인하세요.</p>';gilMap('naverSearchMap',pts,[],null,!pts.length);$id('naverSearchPage').textContent=(page+1)+' 페이지';$id('naverPrev').disabled=!page;$id('naverNext').disabled=(page+1)*20>=rows.length}
 const memo=new Map();
 async function search(){const query=q.value.trim(),token=++sequence;if(!query)return;page=0;rows=catalog.filter(x=>norm(x.name+' '+x.address).includes(norm(query)));if(rows.length){status.textContent='등록 자료 '+rows.length+'건 · 장소 좌표 미확보 항목은 경로로 표시하지 않음';render();return}
 status.textContent='네이버 주소 검색 중…';$id('naverSearchGo').disabled=true;
 try{if(!memo.has(query)){const r=await fetch(GIL_NAVER_API+'geocode?'+new URLSearchParams({query}),{signal:AbortSignal.timeout(15000)}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error);memo.set(query,j.documents||[])}
 if(token!==sequence||!q.isConnected)return;rows=memo.get(query);status.textContent='네이버 주소 검색 '+rows.length+'건 · 일반 상호명은 외부 네이버 지도에서 검색';render()}
 catch{if(q.isConnected&&token===sequence){status.textContent='네이버 주소 검색 실패 · 외부 지도에서 확인';rows=[];render()}}
 finally{if(q.isConnected&&token===sequence)$id('naverSearchGo').disabled=false}}
 $id('naverSearchGo').onclick=search;q.onkeydown=e=>{if(e.key==='Enter')search()};$id('naverExternal').onclick=()=>openBikeMapWindow(q.value.trim()?naverLink(q.value.trim()):'https://map.naver.com/p/');$id('naverPrev').onclick=()=>{page--;render()};$id('naverNext').onclick=()=>{page++;render()};gilMap('naverSearchMap',[],[],null,true);
}"""+s[b:]
# Feature is a proposed loop, independent of the official GPS catalog.
one("const feature={key:'feature',name:'남해 창선 자전거길',region:'경남 남해',kind:'feature',route:'창선대교·창선 해안',note:'승인 시안 대표 코스. 실제 개별 GPS 경로·거리·고도 자료는 미확보.'};recordMap.set('feature',feature);",
"""const feature={key:'feature',name:'남해 창선도 일주 자전거길',region:'경남 남해',kind:'feature',route:'창선면 단항 → 보천·신흥 해안 → 창선교 북단·지족 → 당저·장포 → 적량 → 동대만·대벽 → 단항 복귀',note:'길마루 제안 순환 코스 · 공식 자전거 전용도로 아님',anchor:[34.85662,128.00692],plan:null};recordMap.set('feature',feature);
fetch('./data/changseon-bike-loop.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('course');return r.json()}).then(j=>{feature.plan=j;feature.route=j.waypoints.map(x=>x.name).join(' → ');if(j.geometry&&j.geometry.points?.length>1){feature.planned={...j.geometry,id:'feature',name:feature.name,planned:true,source:j.source};feature.km=j.geometry.mappedKm;feature.minutes=Math.round(feature.km/14*60)}if($id('gList')){delete $id('gOverview').dataset.mapSignature;drawList();if(selected==='feature')drawDetail()}}).catch(()=>{});""")
one("function routeFor(x){return x?.kind==='route'?x:x?.routeRef?routes.find(r=>r.id===x.routeRef):null}","function routeFor(x){return x?.key==='feature'?x.planned||null:x?.kind==='route'?x:x?.routeRef?routes.find(r=>r.id===x.routeRef):null}")
one("function lengthText(r){return r?r.gaps.length?","function lengthText(r){return r?r.planned?'제안 약 '+r.mappedKm.toFixed(1)+' km':r.gaps.length?")
one("const visible=rows===null?routes:[...new Map(rows.map(routeFor).filter(Boolean).map(r=>[r.id,r])).values()];","const visible=rows===null?[...routes,...(feature.planned?[feature.planned]:[])]:[...new Map(rows.map(routeFor).filter(Boolean).map(r=>[r.id,r])).values()];")
one("i=>select('r'+visible[i].id,'지도·경로'),rows===null);","i=>select(visible[i].id==='feature'?'feature':'r'+visible[i].id,'지도·경로'),rows===null||!visible.length);")
one("'개수'","'개수'") if "'개수'" in s and s.count("'개수'")==1 else None
s=s.replace("원본 GPS 노선 '+visible.length+'개 · OpenStreetMap 지도","GPS·추천 노선 '+visible.length+'개 · 네이버 지도")
s=s.replace("검색 결과의 원본 GPS 좌표 미확보 · 임의 위치를 표시하지 않습니다","해당 코스 좌표 미확보 · 대한민국 지도 표시")
one("let info=r?(r.gaps.length?","let info=r?(r.planned?'길마루 추천 순환 경로 · OpenStreetMap 도로망 기반 계획이며 실제 자전거 통행 가능 여부·노면·공사상황은 현장 확인 필요':r.gaps.length?")
one("r&&!r.gaps.length?'약 '+Math.round(r.mappedKm/15*60)+'분'","r&&!r.gaps.length?'약 '+Math.round(r.mappedKm/(r.planned?14:15)*60)+'분 (휴식 제외)'")
one("<strong>미확인</strong></div></div><div class=\"g-tabs\">","<strong>'+E(x.key==='feature'?'혼합도로 · 고도 미확인':'미확인')+'</strong></div></div><div class=\"g-tabs\">")
one("if(!r){b.innerHTML='<p class=\"g-notice\">해당 코스의 실제 전체 좌표를 확보하지 못했습니다. 임의 경로선은 그리지 않습니다.</p><p>'+link(naverLink(x.name),'네이버 지도에서 코스 검색')+'</p>';return}","""if(!r){b.innerHTML='<div class="g-detailmap" id="gRouteMap"></div><p class="g-notice">'+E(x.key==='feature'?'길마루 추천 일주 코스 · 실제 도로망 연결이 확보되지 않은 구간은 순서만 안내합니다.':'해당 코스의 실제 전체 좌표 미확보 · 임의 경로선을 그리지 않습니다.')+'</p><p>'+link(naverLink(x.name),'네이버 지도에서 확인')+'</p>';const pts=x.key==='feature'?(x.plan?.waypoints||[]).filter(v=>Number.isFinite(v.lat)&&Number.isFinite(v.lon)).map(v=>[v.lat,v.lon,v.name]):[];gilMap('gRouteMap',pts.length?pts:x.anchor?[[...x.anchor,x.name]]:[],[],null,!pts.length&&!x.anchor);return}""")
one("gilMap('gRouteMap',[[...r.points[0],'원본 출발 좌표'],[...r.points.at(-1),'원본 도착 좌표']],routeParts(r));return}","gilMap('gRouteMap',r.planned?x.plan.waypoints.filter(v=>Number.isFinite(v.lat)&&Number.isFinite(v.lon)).map(v=>[v.lat,v.lon,v.name]):[[...r.points[0],'원본 출발 좌표'],[...r.points.at(-1),'원본 도착 좌표']],routeParts(r));return}")
one("if(tab==='주요지점'){if(!r){","if(tab==='주요지점'){if(x.key==='feature'){b.innerHTML='<h3>길마루 추천 일주 순서</h3><ol class=\"g-course-plan\">'+(x.plan?.waypoints||x.route.split(' → ').map(name=>({name}))).map(v=>'<li>'+E(v.name)+'</li>').join('')+'</ol><p class=\"g-muted\">공식 자전거 전용 코스가 아닙니다. 도로 통행 여건을 확인하세요.</p>';return}if(!r){")
one("E(r?r.points[0].join(', '):'실제 좌표 미확인')","E(x.key==='feature'?(x.plan?.waypoints?.[0]?.name||'단항 일대'):r?r.points[0].join(', '):'실제 좌표 미확인')")
one("E(r?r.points.at(-1).join(', '):'실제 좌표 미확인')","E(x.key==='feature'?(x.plan?.waypoints?.at(-1)?.name||'단항 복귀'):r?r.points.at(-1).join(', '):'실제 좌표 미확인')")
# Remove map status references to provider that no longer exists.
s=s.replace("네이버 REST API 연동, 정확한","전국 코스 원본 GPS 추가 확보, 정확한")
assert 'map.kakao.com' not in s and 'dapi.kakao.com' not in s
p.write_text(s)
print("Bicycle NAVER/broad layout/banner/Changseon plan integrated. SHA256",hashlib.sha256(p.read_bytes()).hexdigest())
