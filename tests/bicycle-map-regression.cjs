const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const tile=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAIAAADTED8xAAACwElEQVR4nO3TIQEAIADAMKB/RASSGMRAfEtw83nuHlC1fgfATwYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQJoBSDMAaQYgzQCkGYA0A5BmANIMQNoDQ/kEpCVgN2EAAAAASUVORK5CYII=','base64');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
   const page=await browser.newPage({viewport});
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8770/')?r.continue():r.request().url().includes('tile.openstreetmap.org')?r.fulfill({status:200,contentType:'image/png',body:tile}):r.abort());
   await page.goto('http://127.0.0.1:8770/oilpick-bicycle.html',{waitUntil:'domcontentloaded'});
   const overview=page.locator('#gOverview');
   await overview.locator('.gil-street-map').waitFor({state:'visible',timeout:20000});
   await overview.locator('.leaflet-overlay-pane svg').waitFor();
   const checkSvg=async(locator)=>{
    const m=await locator.evaluate(e=>({w:+e.getAttribute('width'),h:+e.getAttribute('height'),cw:parseFloat(getComputedStyle(e).width),ch:parseFloat(getComputedStyle(e).height),min:parseFloat(getComputedStyle(e).minHeight)}));
    assert(Math.abs(m.w-m.cw)<2&&Math.abs(m.h-m.ch)<2&&m.min===0,JSON.stringify(m));
   };
   await checkSvg(overview.locator('.leaflet-overlay-pane svg'));
   assert.match(await page.locator('#gOverviewStatus').innerText(),/42개/);
   await page.locator('#gSearch').fill('서울숲자전거길');
   await page.locator('#gList [data-key="h1"]').click();
   assert.match(await page.locator('#gDetail').innerText(),/6 km \(기록\)/);
   assert.match(await page.locator('#gOverviewStatus').innerText(),/좌표 미확보/);
   await page.locator('#gViewRoute').click();
   assert.match(await page.locator('#gDetailBody').innerText(),/임의 경로선은 그리지 않습니다/);
   await page.locator('#gSearch').fill('한강종주자전거길');
   await page.locator('#gList [data-key="r2"]').click();
   await page.locator('#gViewRoute').click();
   await page.locator('#gRouteMap .leaflet-overlay-pane path').first().waitFor();
   await checkSvg(page.locator('#gRouteMap .leaflet-overlay-pane svg'));
   assert.equal(await page.evaluate(()=>gilActiveMaps.size),2);
   await page.locator('#gDetail [data-tab="코스정보"]').click();
   assert.equal(await page.evaluate(()=>gilActiveMaps.size),1);
   await page.locator('#primaryNav [data-target="0"]').click();
   await page.locator('#gOverview .leaflet-overlay-pane svg').waitFor();
   assert.equal(await page.evaluate(()=>gilActiveMaps.size),1);
   assert.equal(await page.locator('#gOverview .gil-street-map').count(),1);
   assert.equal(errors.length,0,errors.join('\n'));
   console.log('PASS',viewport.width,'px: map SVG sizing, region/course search, source coordinates, no fake route, map teardown');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
