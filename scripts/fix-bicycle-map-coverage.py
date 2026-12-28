from pathlib import Path
import hashlib
p=Path('oilpick-bicycle.html')
original=p.read_bytes()
assert hashlib.sha256(original).hexdigest()=='065d3b25e39b80ab73d5f91fad8ecdde9b6a780445fdd484a8f3750943057eea'
s=original.decode('utf-8')
def patch(a,b):
    global s
    assert s.count(a)==1,(a[:160],s.count(a))
    s=s.replace(a,b,1)
patch("const gilKnownAnchors={'광안해변로자전거길':", "const gilKnownAnchors={'서울숲자전거길':{p:[37.544625,127.039844],name:'서울숲',source:'https://ko.wikipedia.org/wiki/서울숲'},'광안해변로자전거길':")
patch("function gilMap(id,points,parts=[],click=null,national=false){", "function gilMap(id,points,parts=[],click=null,national=false,viewport=null){")
patch("const config={valid,parts,click,national:national||!valid.length};", "const config={valid,parts,click,national:national||!valid.length,viewport};")
patch("if(c.national){", "if(c.viewport){map.setCenter(ll(c.viewport.p));map.setZoom(c.viewport.zoom);node.dataset.regionalViewport='true'}else if(c.national){")
patch("function drawLocalCourseMap(x,r,near){", "const gilRegionView={서울:[37.55,127.0,11],부산:[35.18,129.08,10],대구:[35.87,128.60,10],인천:[37.46,126.53,10],광주:[35.16,126.85,11],대전:[36.35,127.38,11],울산:[35.55,129.25,10],세종:[36.50,127.25,11],경기:[37.45,127.20,8],강원:[37.65,128.25,8],충북:[36.80,127.85,8],충남:[36.55,126.85,8],전북:[35.75,127.10,8],전남:[34.85,126.90,8],경북:[36.35,128.75,8],경남:[35.25,128.30,8],제주:[33.40,126.55,10]};\nfunction drawLocalCourseMap(x,r,near){")
patch("if(!pts.length){gilDisposeMap(node);node.hidden=true;return}", "if(!pts.length){const region=String(x.region||'').slice(0,2),v=gilRegionView[region];node.hidden=false;$id('gRouteFit').disabled=false;$id('gRouteFit').textContent='지역 전체';$id('gRouteLink').innerHTML='<small>'+E(v?region+' 지역 지도':'전국 지도')+' · '+E('코스 경로 미등록')+'</small> '+link(naverLink(x.name),'네이버 지도에서 보기');gilMap('gRouteMap',[],[],null,true,v?{p:v.slice(0,2),zoom:v[2]}:null);return}\n $id('gRouteFit').textContent='코스 전체';")
p.write_bytes(s.encode('utf-8'))
print('Map coverage patch',hashlib.sha256(original).hexdigest(),hashlib.sha256(p.read_bytes()).hexdigest())
