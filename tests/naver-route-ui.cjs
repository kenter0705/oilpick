const { chromium }=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),html=fs.readFileSync(path.join(root,'index.html'),'utf8'),script=fs.readFileSync(path.join(root,'api/route-map.js'),'utf8');
const line=html.split('\n').find(x=>x.startsWith('if(tab===4){'));
const match=line.match(/card\('구간 검색',("(?:\\.|[^"\\])*")\)/);
assert.ok(match,'Original route markup');
const markup=JSON.parse(match[1]);
const styles=[...html.matchAll(/<style(?:\s[^>]*)?>([\s\S]*?)<\/style>/gi)].map(m=>m[1]).join('\n');
const sdk=`
window.__overlays=[];window.naver={maps:{
 LatLng:class{constructor(lat,lng){this.lat=lat;this.lng=lng}},
 LatLngBounds:class{constructor(a,b){this.a=a;this.b=b}extend(p){}},
 Point:class{constructor(x,y){this.x=x;this.y=y}},
 Map:class{constructor(host,options){this.zoom=options.zoom;host.dataset.mockmap='ready'}setCenter(){}setZoom(z){this.zoom=z}getZoom(){return this.zoom}fitBounds(){}destroy(){}},
 Marker:class{constructor(opts){this.opts=opts;window.__overlays.push(this)}setMap(v){this.removed=!v}},
 Polyline:class{constructor(opts){this.opts=opts;window.__overlays.push(this)}setMap(v){this.removed=!v}},
 Event:{addListener(m,k,f){m[k]=f}}
}};`;
const pageHtml='<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+styles+'</style><body><div class="shell"><input id="eff" value="14"><input id="lit" value="40"><input id="base" value="1800"><select id="fuel"><option>휘발유</option></select><div class="panel">'+markup+'</div></div><script>window.proj4=()=>[127.5,36.5];</script><script src="/oilpick/api/route-map.js"></script></body></html>';
const json=(r,v)=>r.fulfill({contentType:'application/json; charset=utf-8',headers:{'Access-Control-Allow-Origin':'https://kenter0705.github.io'},body:JSON.stringify(v)});
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 try{
 for(const width of [1440,390]){
  const page=await browser.newPage({viewport:{width,height:900}});const calls=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url());calls.push(u.href);
   if(u.host==='kenter0705.github.io'&&u.pathname==='/oilpick/test')return r.fulfill({contentType:'text/html; charset=utf-8',body:pageHtml});
   if(u.pathname.endsWith('/route-map.js'))return r.fulfill({contentType:'application/javascript; charset=utf-8',body:script});
   if(u.host==='oapi.map.naver.com')return r.fulfill({contentType:'application/javascript',body:sdk});
   if(u.pathname.endsWith('/naver/config'))return json(r,{ok:true,clientId:'public-fake-id'});
   if(u.pathname.endsWith('/naver/geocode')){const a=u.searchParams.get('query')==='출발 주소';return json(r,{ok:true,documents:[{name:a?'출발 주소':'도착 주소',address:'시험 주소',lat:a?36.8:35.2,lon:a?127.35:129.05}]})}
   if(u.pathname.endsWith('/naver/directions')){
    const wp=u.searchParams.get('waypoint');const goal=u.searchParams.get('destination');
    return json(r,{ok:true,source:'Naver Maps',option:u.searchParams.get('option'),distance:goal==='127.5,36.5'?40000:wp?215000:210000,duration:7200,paths:[[[36.8,127.35],[36.5,127.5],[35.2,129.05]]],sections:[{name:'경부고속도로',pointIndex:0,pointCount:3}],waypointDistance:null});
   }
   if(u.pathname.endsWith('/daily-prices.json'))return json(r,{lowest:{gasoline:{collectedAt:'2026-12-28T00:00:00Z',items:[{id:'A1',name:'저장 주유소',price:1650,x:400000,y:400000,coordinateSystem:'KATEC'}]}},regions:{}});
   if(u.pathname.endsWith('/highway-rest-verified.json'))return json(r,{stations:[{fuel:true,name:'검증휴게소',route:'경부고속도로',direction:'하행',lat:36.5,lng:127.5},{fuel:true,name:'엉뚱한 휴게소',route:'영동고속도로',direction:'하행',lat:36.5,lng:127.5}]});
   return r.abort();
  });
  await page.goto('https://kenter0705.github.io/oilpick/test');
  await page.locator('#oilRouteMap[data-mockmap=ready]').waitFor();
  await page.locator('#routeFrom').fill('출발 주소');await page.locator('#routeTo').fill('도착 주소');await page.locator('#oilRoutePlan').click();
  await page.getByText('저장 주유소',{exact:true}).waitFor();
  assert.match(await page.locator('#oilRouteSummary').innerText(),/210/);
  assert.match(await page.locator('#oilRouteResults').innerText(),/검증휴게소/);
  assert.doesNotMatch(await page.locator('#oilRouteResults').innerText(),/엉뚱한 휴게소/);
  assert.match(await page.locator('#oilRouteStationsNote').innerText(),/전체 주유소 목록 아님/);
  assert.equal(await page.locator('#routeTo').inputValue(),'도착 주소');
  assert.ok(calls.some(s=>s.includes('option=trafast')));
  assert.ok(!calls.some(s=>s.includes('/kakao/')));
  await page.locator('#oilRouteSortNear').click();
  await page.locator('#oilRouteResults tr').filter({hasText:'저장 주유소'}).getByRole('button').click();
  await page.getByText(/실제 경유 경로를 지도에 표시했습니다/).waitFor();
  assert.match(await page.locator('#oilRouteSavings').innerText(),/40.0 km/);
  assert.ok(await page.evaluate(()=>window.__overlays.some(o=>o.opts.path)));
  assert.deepEqual(errors,[]);
  await page.close();console.log('PASS route UI '+width+'px (mock NAVER SDK/API and data)');
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
