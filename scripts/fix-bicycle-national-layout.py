from pathlib import Path
import subprocess
p=Path('oilpick-bicycle.html')
assert subprocess.check_output(['git','hash-object',str(p)],text=True).strip()=='3695db37216762eeab60b30f87d655d03b4ee0fd'
s=p.read_text()
def one(a,b):
 global s
 assert s.count(a)==1,(a,s.count(a))
 s=s.replace(a,b)
one('<div class="g-subgrid"><div><h3 id="gListTitle"','<div class="g-subgrid"><div class="g-course-column"><h3 id="gListTitle"')
one('</button></div></div><div><h3 style="margin:7px 0;color:#154b6c">전국 자전거길 지도</h3>','</button></div></div><div class="g-map-column"><div class="g-map-title"><h3 style="margin:7px 0;color:#154b6c">전국 자전거길 지도</h3><button id="gNationalFit" type="button">전국 보기</button></div>')
one('</small></div></div></section><section class="g-panel" id="gDetail"></section>','</small></div><section class="g-panel" id="gDetail"></section></div></section>')
one("$id('gNearby').onclick=nearby;page=0;drawList();drawDetail()","$id('gNearby').onclick=nearby;$id('gNationalFit').onclick=()=>{const state=gilActiveMaps.get($id('gOverview'));if(state?.fitNational)state.fitNational()};page=0;drawList();drawDetail()")
one('zoom:7,minZoom:6,maxZoom:19','zoom:6,minZoom:5,maxZoom:19')
one('state.map=map;','''state.map=map;
  // Calculate against actual displayed pixels, rather than SDK fitBounds rounding.
  state.fitNational=()=>{
   const south=32.95,north=38.75,west=124.55,east=132.05,pad=48;
   const merc=lat=>(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2;
   const y0=merc(north),y1=merc(south),xspan=(east-west)/360,yspan=y1-y0;
   const width=Math.max(1,el.clientWidth-pad),height=Math.max(1,el.clientHeight-pad);
   const zoom=Math.max(5,Math.min(8,Math.floor(Math.log2(Math.min(width/(256*xspan),height/(256*yspan))))));
   const centerLat=Math.atan(Math.sinh(Math.PI*(1-y0-y1)))*180/Math.PI;
   map.setCenter(ll([centerLat,(west+east)/2]));map.setZoom(zoom,false);
   node.dataset.nationalZoom=String(zoom);
  };''')
one("if(c.national){map.fitBounds(new N.LatLngBounds(ll([33.05,124.7]),ll([38.62,131.95])),{top:8,right:8,bottom:8,left:8})}","if(c.national){state.fitNational()}")
# Keep full photo across the same width: precisely shorten vertical display only, no blur/sidebars.
one('filter:blur(18px);opacity:.55;z-index:-1','filter:blur(18px);opacity:.55;z-index:-1;display:none')
one('#hero[data-page="0"] .bike-art img{position:relative!important;inset:auto!important;display:block;width:100%!important;height:100%!important;object-fit:contain!important;object-position:center!important}', '#hero[data-page="0"] .bike-art img{position:relative!important;inset:auto!important;display:block;width:100%!important;height:100%!important;object-fit:fill!important;object-position:center!important}')
css='''
/* Nationwide layout: use left-hand space for selected course, full-height national map. */
#dashboard .g-subgrid{grid-template-columns:minmax(0,47%) minmax(0,1fr)!important;grid-template-areas:"courses map" "details map";grid-template-rows:auto 1fr;gap:12px;align-items:start}
#dashboard .g-course-column{grid-area:courses;min-width:0}
#dashboard .g-map-column{grid-area:map;min-width:0}
#dashboard #gDetail{grid-area:details;min-width:0;padding:10px!important;margin:0!important}
#dashboard .g-list{max-height:clamp(210px,30vh,300px);overflow:auto}
.g-map-title{display:flex;align-items:center;justify-content:space-between;gap:6px}
#gOverview{height:clamp(680px,80vh,850px)!important;max-height:none!important}
@media(min-width:1000px){#dashboard .g-map-column{position:sticky;top:110px}}
@media(max-width:850px){#dashboard .g-subgrid{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"courses" "map" "details";grid-template-rows:auto auto auto}#gOverview{height:clamp(480px,74vh,650px)!important}#dashboard .g-list{max-height:250px}}
#hero[data-page="0"] .bike-art::before{display:none!important}
'''
i=s.rfind('</style>');assert i>0;s=s[:i]+css+s[i:]
p.write_text(s)
# Keep standalone implementation consistent with inline copy.
q=Path('scripts/bicycle-naver-map.js')
js=q.read_text()
a=s.index('const gilActiveMaps=new Map();'); b=s.index('gilMapCleanupObserver.observe(document.documentElement,{childList:true,subtree:true});',a)+len('gilMapCleanupObserver.observe(document.documentElement,{childList:true,subtree:true});')
q.write_text(s[a:b]+'\n')
print("National viewport and full-width banner corrected")
