from pathlib import Path
import json, hashlib, re, zipfile
p=Path('oilpick-bicycle.html')
original=p.read_bytes()
assert hashlib.sha256(original).hexdigest()=='eb59e3fea9664148c721b65ad6e957e81db0368a547aabf74249bc86200598bb', 'Unexpected source blob'
print('BASE SHA256',hashlib.sha256(original).hexdigest())
s=original.decode('utf-8')
data=json.loads(Path('data/bicycle-guide/courses.json').read_text())
courses=data['courses']
assert len(courses)==100 and {g['id'] for g in courses}==set(range(1,101))
m=re.search(r'const G100\s*=\s*',s)
assert m
old,n=json.JSONDecoder().raw_decode(s[m.end():])
assert len(old)==100
normalize=lambda x:re.sub(r'[\W_]+','',x.lower())
byid={g['id']:g for g in courses}
for x in old:
    g=byid[x['id']]
    match=normalize(g['title']).endswith(normalize(x['name']))
    assert match or (x['id']==42 and '두타연' in x['name'] and '두타연' in g['title']), (x,g['title'])
    assert all(g[k] for k in ['route','duration','km','description','contact','view','tips','food','transit','facilities','photos'])
    x['guide']=g
    x['route']=g['route']
    if len(g['km'])==1: x['km']=g['km'][0]
    if len(g['duration'])==1:
        d=g['duration'][0].split('/')[0]
        hh=re.search(r'(\d+)\s*시간',d);mm=re.search(r'(\d+)\s*분',d)
        x['minutes']=60*int(hh.group(1) if hh else 0)+int(mm.group(1) if mm else 0)
s=s[:m.end()]+json.dumps(old,ensure_ascii=False,separators=(',',':'))+s[m.end()+n:]
def patch(a,b):
    global s
    assert s.count(a)==1,('patch match',a[:120],s.count(a))
    s=s.replace(a,b,1)
patch("km=p&&!p.gaps.length?p.mappedKm:r.km;", "km=r.guide&&r.guide.km.length===1?r.guide.km[0]:p&&!p.gaps.length?p.mappedKm:r.km;")
patch("E(routeFor(x)?lengthText(routeFor(x)):Number.isFinite(x.km)?x.km+' km (기록)':'미확인')", "E(x.guide?x.guide.km.map(v=>v+' km').join(' / '):routeFor(x)?lengthText(routeFor(x)):Number.isFinite(x.km)?x.km+' km':'')")
patch("const isFeature=x.key==='feature',all=courseNearby(x,r)", "const isFeature=x.key==='feature',guide=x.guide,all=courseNearby(x,r)")
patch("const km=r?lengthText(r):Number.isFinite(x.km)?x.km+' km':'',minutes=r&&!r.gaps.length?Math.round(r.mappedKm/(r.planned?14:15)*60):x.minutes||0,duration=minutes?'약 '+Math.floor(minutes/60)+'시간 '+minutes%60+'분':'';", "const km=guide?guide.km.map(v=>v+' km').join(' / '):r?lengthText(r):Number.isFinite(x.km)?x.km+' km':'',minutes=r&&!r.gaps.length?Math.round(r.mappedKm/(r.planned?14:15)*60):x.minutes||0,duration=guide?guide.duration.map(t=>t.split('/')[0].trim()).join(' / '):minutes?'약 '+Math.floor(minutes/60)+'시간 '+minutes%60+'분':'';")
patch("'<div class=\"gil-side-scroll\"><h3>주변 정보</h3>'+ (groups.length>1?", "'<div class=\"gil-side-scroll\">'+(guide?officialCourseDetails(guide):'')+((near.length||isFeature)?'<h3>주변 정보</h3>':'')+ (groups.length>1?")
patch("(isFeature?'<h3>일주 경유지</h3>'+courseStops(x):x.route?'<h3>코스 정보</h3><p>'+E(x.route)+'</p>':'')", "(isFeature?'<h3>일주 경유지</h3>'+courseStops(x):!guide&&x.route?'<h3>코스 정보</h3><p>'+E(x.route)+'</p>':'')")
patch("const photos=$id('gCoursePhotos');photos.hidden=!isFeature;photos.innerHTML=isFeature?'<h3>창선의 풍경</h3>'+courseGallery():'';", "const photos=$id('gCoursePhotos');photos.hidden=!(isFeature||guide);photos.innerHTML=isFeature?'<h3>창선의 풍경</h3>'+courseGallery():guide?'<h3>'+E(x.name)+' 풍경</h3>'+officialCourseGallery(guide):'';")
helpers='''function officialCourseDetails(g){
 const fields=[['감상 포인트',g.view],['여행 팁',g.tips],['먹거리',g.food],['대중교통',g.transit],['자전거 편의시설',g.facilities],['문의',g.contact]];
 return '<div class="gil-official-guide"><h3>코스 경유지</h3><ol class="gil-guide-stops">'+g.route.split(' → ').map(v=>'<li>'+E(v)+'</li>').join('')+'</ol>'+fields.map(([k,v])=>'<div class="gil-guide-row"><strong>'+E(k)+'</strong><p>'+E(v)+'</p></div>').join('')+'<details><summary>코스 소개</summary><p>'+E(g.description)+'</p></details><small class="g-muted">'+link('https://www.data.go.kr/data/15141577/fileData.do','행정안전부 아름다운 자전거길 100선')+'</small></div>';
}
function officialCourseGallery(g){return '<div class="gil-course-gallery gil-official-gallery" style="--photo-columns:'+g.photos.length+'">'+g.photos.map((f,i)=>'<figure><a href="./assets/bicycle-guide/'+E(f)+'" target="_blank" rel="noopener"><img loading="eager" src="./assets/bicycle-guide/'+E(f)+'" alt="'+E(g.title)+' 풍경 '+(i+1)+'"></a></figure>').join('')+'</div>'}
'''
patch("function drawDetail(){const target=$id('gDetail')",helpers+"function drawDetail(){const target=$id('gDetail')")
s+='<style id="gil-official-guide-style">#dashboard .gil-guide-stops{display:grid;grid-template-columns:1fr;gap:4px;padding-left:26px;margin:7px 0 12px}#dashboard .gil-guide-stops li{margin:0;padding:4px 6px;background:#f4f7f1;border-radius:5px}#dashboard .gil-guide-row{padding:8px 0;border-bottom:1px solid #e1e7df}#dashboard .gil-guide-row strong{color:#36583f;font-size:13px}#dashboard .gil-guide-row p,#dashboard .gil-official-guide details p{margin:4px 0 0;line-height:1.5;overflow-wrap:anywhere}#dashboard .gil-official-guide details{margin:9px 0}#dashboard .gil-official-gallery{grid-template-columns:repeat(var(--photo-columns,2),minmax(0,1fr))!important}#dashboard .gil-official-gallery img{height:auto!important;max-height:none!important;width:100%;display:block}@media(max-width:600px){#dashboard .gil-official-gallery{grid-template-columns:1fr!important}}</style>'
assets=Path('assets/bicycle-guide')
assets.mkdir(parents=True,exist_ok=True)
expected={f for g in courses for f in g['photos']}
# All archive Git blob IDs were independently matched to the original local bytes.
assert len(expected)==199
extracted=set()
for z in sorted(Path('data/bicycle-guide').glob('part*.zip')):
    with zipfile.ZipFile(z) as archive:
        for f in archive.namelist():
            assert f in expected and f not in extracted and Path(f).name==f
            (assets/f).write_bytes(archive.read(f));extracted.add(f)
assert extracted==expected
p.write_bytes(s.encode('utf-8'))
print('NEW SHA256',hashlib.sha256(p.read_bytes()).hexdigest(),'COURSES',len(old),'PHOTOS',len(extracted))
