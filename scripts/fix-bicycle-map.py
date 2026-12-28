from pathlib import Path
import hashlib, subprocess
p=Path("oilpick-bicycle.html")
assert subprocess.check_output(["git","hash-object",str(p)],text=True).strip()=="148cdbf086da41d5fee80d435138c99814a09dc3", "Unexpected source version; stop"
s=p.read_text()
def change(old,new):
 global s
 assert s.count(old)==1, (old[:120],s.count(old))
 s=s.replace(old,new)
change(".g-overviewmap svg,.g-detailmap svg,#map svg{display:block;width:100%;height:100%;min-height:300px}",
       ".g-overviewmap>svg.gil-schematic,.g-detailmap>svg.gil-schematic,#map>svg.gil-schematic{display:block;width:100%;height:100%}.g-overviewmap,.g-detailmap,#map{isolation:isolate}.gil-street-map{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;z-index:1}.gil-street-map .leaflet-overlay-pane>svg{max-width:none;max-height:none;min-height:0}.gil-street-map .leaflet-tile{max-width:none!important;max-height:none!important}")
change("svg.setAttribute('viewBox','0 0 420 400');","svg.setAttribute('class','gil-schematic');svg.setAttribute('viewBox','0 0 420 400');")
start=s.index("function gilMap(id,points,parts=[],click=null,national=false){")
end=s.index("\nlet gilKakaoPromise;",start)
s=s[:start]+"""const gilActiveMaps=new Map();
function gilDisposeMap(el){
 const state=gilActiveMaps.get(el);
 if(!state)return;
 gilActiveMaps.delete(el);clearTimeout(state.timer);state.observer?.disconnect();
 state.map.remove();state.node.remove();
}
function gilDisposeAll(){for(const el of [...gilActiveMaps.keys()])gilDisposeMap(el)}
function gilMap(id,points,parts=[],click=null,national=false){
 const el=document.getElementById(id);if(!el)return;
 gilDisposeMap(el);gilSchematic(id,points,parts,click,national);
 const valid=points.map((p,index)=>({p,index})).filter(({p})=>Number.isFinite(+p[0])&&Number.isFinite(+p[1])&&+p[0]>=33&&+p[0]<=39&&+p[1]>=124&&+p[1]<=132);
 if(!valid.length)return;
 const info=el.querySelector('.g-map-controls small');
 if(info)info.textContent='개략 위치 약도 · 실제 도로 지도 로딩 중';
 if(document.querySelector('meta[name="gilmaru-kakao-js-key"]')?.content?.trim())return;
 if(!window.L){if(info)info.textContent='개략 위치 약도 · 상세 도로 지도 연결 불가';return}
 const original=[...el.childNodes],node=document.createElement('div');node.className='gil-street-map';
 node.style.visibility='hidden';el.append(node);
 const map=L.map(node,{scrollWheelZoom:false});
 const state={map,node,timer:null,observer:null};gilActiveMaps.set(el,state);
 const active=()=>gilActiveMaps.get(el)===state&&el.isConnected;
 const points2=valid.map(({p})=>[+p[0],+p[1]]);
 if(national)map.fitBounds([[33.1,124.6],[38.8,131.9]]);
 else if(points2.length===1&&!parts.length)map.setView(points2[0],15);
 else map.fitBounds(L.latLngBounds([...points2,...parts.flat().map(p=>[+p[0],+p[1]])]),{padding:[20,20],maxZoom:15});
 const layer=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'});
 for(const {p,index} of valid){const marker=L.circleMarker([+p[0],+p[1]],{radius:6,weight:2,color:'#fff',fillColor:'#a34c35',fillOpacity:1}).addTo(map);const label=document.createElement('span');label.textContent=p[2]||'등록 위치';marker.bindTooltip(label);if(click)marker.on('click',()=>click(index))}
 for(const part of parts)if(part.length>1)L.polyline(part,{color:'#176eb4',weight:4}).addTo(map);
 let loaded=false;
 layer.once('tileload',()=>{if(!active())return;loaded=true;clearTimeout(state.timer);node.style.visibility='visible';original.forEach(n=>n.remove());map.invalidateSize()});
 state.timer=setTimeout(()=>{if(!loaded&&active()){gilDisposeMap(el);if(info)info.textContent='상세 도로 지도 연결 실패 · 개략 위치 약도'}},10000);
 layer.addTo(map);
 if(window.ResizeObserver){state.observer=new ResizeObserver(()=>{if(active())map.invalidateSize({pan:false})});state.observer.observe(el)}
}
const gilMapCleanupObserver=new MutationObserver(()=>{for(const el of gilActiveMaps.keys())if(!el.isConnected)gilDisposeMap(el)});
gilMapCleanupObserver.observe(document.documentElement,{childList:true,subtree:true});
"""+s[end:]
change("function removeMaps(){if(overview){overview.remove();overview=null}if(detailMap){detailMap.remove();detailMap=null}}","function removeMaps(){gilDisposeAll();overview=null;detailMap=null}")
change("if(!target||!x)return;if(detailMap){detailMap.remove();detailMap=null}","if(!target||!x)return;const previousMap=$id('gRouteMap');if(previousMap)gilDisposeMap(previousMap);detailMap=null;")
change("function drawOverview(){gilMap('gOverview',routes.map(r=>[...r.points[0],r.name]),[],i=>select('r'+routes[i].id,'지도·경로'),true);const status=$id('gOverviewStatus');if(status)status.textContent='공식 원본 출발 좌표 42개 · 상세 도로 지도는 카카오에서 확인'}",
"""function drawOverview(rows=null){
 const visible=rows===null?routes:[...new Map(rows.map(routeFor).filter(Boolean).map(r=>[r.id,r])).values()];
 gilMap('gOverview',visible.map(r=>[...r.points[0],r.name]),rows===null?[]:visible.flatMap(routeParts),i=>select('r'+visible[i].id,'지도·경로'),rows===null);
 const status=$id('gOverviewStatus');if(status)status.textContent=visible.length?'원본 GPS 노선 '+visible.length+'개 · OpenStreetMap 지도':'검색 결과의 원본 GPS 좌표 미확보 · 임의 위치를 표시하지 않습니다';
}""")
change("page=0;drawList();drawDetail();drawOverview()}","page=0;drawList();drawDetail()}")
change("function drawList(){if(!$id('gList'))return;const q=$id('gSearch').value.trim().toLowerCase(),reg=$id('gRegion').value,dist=$id('gDistance').value;",
"""let overviewSignature=null;
function drawList(){if(!$id('gList'))return;const q=norm($id('gSearch').value.trim()),reg=$id('gRegion').value,dist=$id('gDistance').value;""")
change("[r.name,r.region,r.route].join(' ').toLowerCase().includes(q)","norm([r.name,r.region,r.route].join(' ')).includes(q)")
change("&&(!reg||r.region===reg)","&&(!reg||String(r.region||'').startsWith(reg))")
change("$id('gNext').disabled=page+1>=pages}","$id('gNext').disabled=page+1>=pages;const filtered=Boolean(q||reg||dist||!['top','all','routes'].includes(mode));const sig=filtered?rows.map(r=>r.key).join(','):'national';const node=$id('gOverview');if(node&&(node.dataset.mapSignature!==sig)){node.dataset.mapSignature=sig;drawOverview(filtered?rows:null)}}")
# Show documented distance where available, without treating it as GPS measurement.
change("E(lengthText(routeFor(x)))","E(routeFor(x)?lengthText(routeFor(x)):Number.isFinite(x.km)?x.km+' km (기록)':'미확인')")
change("E(lengthText(r))","E(r?lengthText(r):Number.isFinite(x.km)?x.km+' km (기록)':'미확인')")
p.write_text(s)
print("Bike map updated; sha256",hashlib.sha256(p.read_bytes()).hexdigest())
