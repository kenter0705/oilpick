const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{const browser=await chromium.launch();try{for(const width of [1920,1280,390]){
 const p=await browser.newPage({viewport:{width,height:900}}),errors=[],calls=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/*',r=>{if(r.request().url().startsWith('http://127.0.0.1:8772/'))return r.continue();calls.push(r.request().url());return r.abort()});
 await p.addInitScript(()=>{class LatLng{constructor(lat,lng){this.lat=lat;this.lng=lng}}class Bounds{constructor(){}extend(){}} class MapMock{constructor(el){this.el=el;el.dataset.mockMap='true';el.dataset.markerCount='0'}setCenter(){}setZoom(){}setSize(){}fitBounds(){}destroy(){}} class Overlay{constructor(o){this.o=o}setMap(){}}class Marker extends Overlay{constructor(o){super(o);o.map.el.dataset.markerCount=String(+o.map.el.dataset.markerCount+1)}}class Polyline extends Overlay{constructor(o){super(o);o.map.el.dataset.pathCount=String(o.path.length)}}window.naver={maps:{Map:MapMock,LatLng,LatLngBounds:Bounds,Marker,Polyline,Polygon:Overlay,Point:class{},Size:class{},Event:{addListener(){}}}}});
 await p.goto('http://127.0.0.1:8772/oilpick-bicycle.html',{waitUntil:'domcontentloaded'});
 await p.waitForFunction(()=>document.querySelector('#gRouteMap .gil-naver-map')?.dataset.pathCount>100&&document.querySelector('#gOverview .gil-naver-map')?.dataset.nationalZoom);
 const m=await p.evaluate(()=>{const rect=s=>document.querySelector(s).getBoundingClientRect();return {a:rect('.g-course-column').toJSON(),b:rect('.g-course-map-column').toJSON(),c:rect('#gDetail').toJSON(),d:rect('#gCoursePhotos').toJSON(),search:rect('#gSearch').width,body:document.body.scrollWidth,viewport:innerWidth,photo:document.querySelector('.gil-course-gallery img')?.getAttribute('src'),text:document.querySelector('#gDetail').innerText,zoom:document.querySelector('#gOverview .gil-naver-map').dataset.nationalZoom}});
 assert(m.text.includes('56.2 km'));assert(!/고도 정보|원본 미제공|주행안내|OpenStreetMap 도로망 기반 계획/.test(m.text),m.text);
 assert(m.photo.includes('changseon-lachiveum-user.webp'));assert.equal(await p.locator('#gDetail .gil-stop-grid>div').count(),10);
 assert(m.search<=(width>1000?350:width));if(width>1000){assert(m.a.right<=m.b.left&&m.b.right<=m.c.left,JSON.stringify(m));assert(Math.abs(m.b.top-m.c.top)<5);assert(m.b.width>m.a.width&&m.b.width>m.c.width);assert(m.d.top>=m.b.bottom)}
 assert(m.body<=width+4,'horizontal overflow '+JSON.stringify(m));
 assert(await p.locator('#gDetail .gil-poi-card').count()>=3);await p.locator('.gil-course-gallery img').first().evaluate(e=>e.decode());assert(await p.locator('#gRouteMap .gil-naver-map').count());
 await p.locator('#gList [data-key="r2"]').click();await p.waitForFunction(()=>document.querySelector('#gRouteTitle').textContent.includes('창선')===false);
 assert(await p.locator('#gOverview .gil-naver-map').count());assert(!calls.some(x=>x.includes('oilpick-api')||x.includes('oapi.map.naver')));
 assert.equal(errors.length,0,errors.join('\n'));
 await p.screenshot({path:'gilmaru-'+width+'.png',fullPage:true});console.log('PASS',width,JSON.stringify({zoom:m.zoom,columns:[m.a.width,m.b.width,m.c.width]}));await p.close();
 }}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});