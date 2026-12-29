from pathlib import Path
import hashlib, gzip, json, re, urllib.request, urllib.parse
p=Path('oilpick-bicycle.html')
raw=p.read_bytes()
assert hashlib.sha256(raw).hexdigest()=='e20158068318b8ec9ddfa047b718192d88676b6b9c3ac14a09744111ea19dc6a'
s=raw.decode('utf-8')
def patch(a,b):
 global s
 assert s.count(a)==1, (a[:130],s.count(a))
 s=s.replace(a,b,1)

# Keep a real, local location schematic until the initial Naver map tiles have arrived.
patch('function gilSchematic(id, points, parts=[], click=null, national=false){','function gilSchematic(id, points, parts=[], click=null, national=false, viewport=null){')
patch('if(national){[a,b,c,d]=[32.9,39.0,124.2,132.1]}','if(viewport){const z=viewport.zoom,dy=180/Math.pow(2,z)*2;[a,b,c,d]=[viewport.p[0]-dy,viewport.p[0]+dy,viewport.p[1]-dy*1.3,viewport.p[1]+dy*1.3]}else if(national){[a,b,c,d]=[32.9,39.0,124.2,132.1]}')
patch("if(old){old.config=config;if(old.map)old.render();return}", "if(old){old.config=config;if(!old.ready&&old.fallback)gilSchematic(old.fallback.id,points,parts,click,config.national,viewport);if(old.map)old.render();return}")
patch("gilSchematic(id,points,parts,click,config.national);\n const info=", "if(getComputedStyle(el).position==='static')el.style.position='relative';el.replaceChildren();const fallback=document.createElement('div');fallback.id=id+'-fallback';fallback.className='gil-map-fallback';el.append(fallback);gilSchematic(fallback.id,points,parts,click,config.national,viewport);\n const info=")
patch("const state={config,map:null,node:null,overlays:[],masks:[]};", "const state={config,map:null,node:null,overlays:[],masks:[],fallback,ready:false};")
patch("node.dataset.provider='naver';el.replaceChildren(node);state.node=node;", "node.dataset.provider='naver';node.classList.add('gil-map-pending');el.append(node);state.node=node;")
patch("state.map=map;\n  // Calculate", "state.map=map;\n  N.Event.addListener(map,'tilesloaded',()=>{if(gilActiveMaps.get(el)!==state||state.ready)return;state.ready=true;node.classList.remove('gil-map-pending');fallback.remove()});\n  // Calculate")
patch("gilDisposeMap(el);gilSchematic(id,points,parts,click,config.national);", "const c=state.config;gilDisposeMap(el);gilSchematic(id,c.valid.map(x=>x.p),c.parts,c.click,c.national,c.viewport);")
# Scope dashboard view and region detail toggle
patch("function dashHome(m){mode=m;", "function dashHome(m){gilRegionDetails=false;mode=m;")
patch("if(gilPublicState===current&&selected===x.key&&$id('gDetail'))", "if(gilPublicState===current&&gilRegionDetails&&selected===x.key&&$id('gDetail')&&!dash.hidden)")
patch("const isFeature=x.key==='feature',guide=x.guide,all=gilPublicCombined(x,r,gilNearbyFilter)", "const isFeature=x.key==='feature',guide=x.guide,all=gilRegionDetails?gilPublicCombined(x,r,gilNearbyFilter):[]")
patch("const extra=isFeature?","const extra=gilRegionDetails&&isFeature?")
# Wrap only the facility content in the existing detail HTML; keep route description on nationwide.
patch("'<div class=\"gil-side-scroll\">'+(guide?officialCourseDetails(guide):'')+'<h3>주변 정보</h3>", "'<div class=\"gil-side-scroll\">'+(guide?(gilRegionDetails?officialCourseDetails(guide):'<h3>코스 경유지</h3><ol class=\"gil-guide-stops\">'+guide.route.split(' → ').map(v=>'<li>'+E(v)+'</li>').join('')+'</ol>'):'')+(gilRegionDetails?'<h3>주변 정보</h3>")
patch("gilAddressPanel(x)+(isFeature?", "gilAddressPanel(x):'')+(isFeature?")
patch("+'</div><button id=\"gLogTrip\">여행수첩에 기록</button>';", "+'</div><div class=\"gil-detail-actions\"><button id=\"gilRegionToggle\">'+(gilRegionDetails?'전국 화면으로':'지역 상세 보기')+'</button><button id=\"gLogTrip\">여행수첩에 기록</button></div>';")
patch("$id('gilFacilityFilter').onchange=()=>{gilNearbyFilter=$id('gilFacilityFilter').value;drawDetail()};gilBindAddressSearch();", "$id('gilRegionToggle').onclick=()=>{gilRegionDetails=!gilRegionDetails;drawDetail()};if(gilRegionDetails){$id('gilFacilityFilter').onchange=()=>{gilNearbyFilter=$id('gilFacilityFilter').value;drawDetail()};gilBindAddressSearch()};")
patch("photos.hidden=!(isFeature||guide);photos.innerHTML=isFeature?'<h3>창선의 풍경</h3>'+courseGallery():guide?'<h3>'+E(x.name)+' 풍경</h3>'+officialCourseGallery(guide):'';", "photos.hidden=!gilRegionDetails;photos.innerHTML=gilRegionDetails?'<h3>'+E(isFeature?'창선의 풍경':(x.region||x.name)+' 풍경')+'</h3>'+gilRegionPhotoHtml(x):'';")
# Add region/category index without copying the CSV facility records.
def region(a):
 a=str(a or '').strip()
 for key,patt in [('전남·광주',r'^(전라남도|전남|광주광역시|광주\s)'),('강원',r'^강원'),('전북',r'^(전라북도|전북)'),('충북',r'^(충청북도|충북)'),('충남',r'^(충청남도|충남)'),('경북',r'^(경상북도|경북)'),('경남',r'^(경상남도|경남)'),('경기',r'^경기')]:
  if re.match(patt,a):return key
 for key in ['서울','부산','대구','인천','대전','울산','세종','제주']:
  if a.startswith(key):return key
 return '기타'
index={}
data=Path('data/public-facilities')
for f in sorted((data/'tiles').glob('*.json.gz')):
 rows=json.loads(gzip.decompress(f.read_bytes()))
 for reg,cat in {(region(v[4]),v[0]) for v in rows}:
  index.setdefault(reg,{}).setdefault(cat,[]).append('tiles/'+f.name)
(data/'region-tiles.json').write_text(json.dumps(index,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
# Four additional verified, freely-licensed actual views of Changseon–Samcheonpo bridge.
scenery=[]
for i,(name,author) in enumerate([('Changseon-Samcheonpo Bridge1.jpg','Glabb'),('Changsun Sachunpo Bridge.JPG','Woohyong'),('Changsun Sachunpo Bridge2.JPG','Woohyong'),('Changsun Sachunpo Bridge3.JPG','Woohyong')],1):
 file=name.replace(' ','_')
 h=hashlib.md5(file.encode()).hexdigest()
 url='https://upload.wikimedia.org/wikipedia/commons/'+h[0]+'/'+h[:2]+'/'+urllib.parse.quote(file)
 source='https://commons.wikimedia.org/wiki/File:'+urllib.parse.quote(file)
 dest=Path('assets/bicycle-region')/('changseon-'+str(i)+'.jpg')
 dest.parent.mkdir(exist_ok=True)
 try:
  req=urllib.request.Request(url,headers={'User-Agent':'GilmaruBicycle/2.0 (public bicycle guide; repository kenter0705/oilpick)'})
  with urllib.request.urlopen(req,timeout=12) as resp: b=resp.read(12_000_000)
  assert b[:2]==b'\xff\xd8' and len(b)>10000 and b[-2:]==b'\xff\xd9'
  dest.write_bytes(b);src='./'+str(dest)
 except Exception as e:
  print('Photo remote fallback',name,type(e).__name__);src=url
 scenery.append(dict(src=src,original=src,title='창선·삼천포대교 풍경 '+str(i+2),credit=author+' · CC BY-SA 3.0',source=source,license='https://creativecommons.org/licenses/by-sa/3.0/'))
helper='const GIL_LOCAL_SCENERY='+json.dumps(scenery,ensure_ascii=False,separators=(',',':'))+';\n'+Path('scripts/bicycle-page-scope.js').read_text(encoding='utf-8')
patch("function drawDetail(){const target=$id('gDetail')",helper+"\nfunction drawDetail(){const target=$id('gDetail')")
patch("['등록 시설','맛집·카페 기록','명소·숙박·쉼터 기록'],[()=>facilityPage(false),()=>{placeMenu(true);placeTabs()},()=>{placeMenu(false);placeTabs()}]", "['공공데이터 시설 검색','자전거길 등록 시설','맛집·카페 기록','명소·숙박·쉼터 기록'],[gilCsvFacilityPage,()=>facilityPage(false),()=>{placeMenu(true);placeTabs()},()=>{placeMenu(false);placeTabs()}]")
# Retain earlier links that open the record sub-tabs.
patch("function travelGroup(i=0){groupPage(", "function travelGroup(i=0){if(i>0)i++;groupPage(")
s+='''
<style id="gil-page-scope-layout">
#dashboard[hidden],#gFooter[hidden],#workspace[hidden],#mapbox[hidden],#gCoursePhotos[hidden]{display:none!important}
#dashboard .g-overviewmap,#dashboard .g-detailmap,#gilCsvMap{position:relative}
.gil-map-fallback{width:100%;height:100%;position:absolute;inset:0;overflow:hidden;display:flex;flex-direction:column}
.gil-map-fallback .gil-schematic{flex:1 1 auto;min-height:0;width:100%;height:calc(100% - 32px)!important;object-fit:contain;display:block}
.gil-naver-map.gil-map-pending{position:absolute!important;inset:0!important;opacity:0!important;pointer-events:none!important;width:100%!important;height:100%!important}
#dashboard .gil-detail-actions{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:7px;flex:0 0 auto}
#dashboard .gil-detail-actions button{flex:0 1 auto}
#dashboard .gil-region-gallery{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px;align-items:stretch}
#dashboard .gil-region-gallery figure{margin:0;min-width:0;border:1px solid #dce4d8;border-radius:7px;overflow:hidden;background:#fff;display:flex;flex-direction:column}
#dashboard .gil-region-gallery figure>a{display:flex;align-items:center;justify-content:center;height:clamp(90px,10vw,155px);padding:4px;box-sizing:border-box;background:#f6f8f4}
#dashboard .gil-region-gallery figure img{display:block;width:auto!important;height:auto!important;max-width:100%!important;max-height:100%!important;object-fit:contain!important;object-position:center!important}
#dashboard .gil-region-gallery figcaption{padding:7px;display:flex;flex-direction:column;gap:3px;overflow-wrap:anywhere}
#dashboard .gil-region-gallery figcaption strong{font-size:13px}#dashboard .gil-region-gallery figcaption small{font-size:11px}
.gil-csv-layout{align-items:stretch}.gil-csv-layout>section{min-width:0}.gil-csv-layout .g-fac-list{max-height:520px;overflow:auto}.gil-csv-layout .g-fac-list button{display:flex;flex-direction:column;width:100%;text-align:left;gap:3px}
@media(max-width:1000px){#dashboard .gil-region-gallery{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:1000px){#dashboard .g-course-column .g-map-column{display:block!important;position:relative!important;top:auto!important;min-width:0!important}#dashboard #gOverview{display:block!important;width:100%!important;height:clamp(220px,42vh,340px)!important;min-height:220px!important}}
@media(max-width:650px){#dashboard .gil-region-gallery{grid-template-columns:repeat(2,minmax(0,1fr))}#dashboard .gil-region-gallery figure>a{height:120px}}
</style>
'''
p.write_bytes(s.encode('utf-8'))
print('PAGE SCOPE SHA256',hashlib.sha256(p.read_bytes()).hexdigest(),'region tile groups',len(index),'scenery',len(scenery),'local',sum(v['src'].startswith('./') for v in scenery))
