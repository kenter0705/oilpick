const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs');
(async()=>{const browser=await chromium.launch({headless:true});
try{
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const p=await browser.newPage({viewport});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{
   const all=[];window.__naverChecks=all;
   class P{constructor(lat,lng){this.lat=lat;this.lng=lng}}
   class B{constructor(a,b){this.a=a;this.b=b;this.points=[]}extend(p){this.points.push(p)}}
   class Map{constructor(node,options){this.node=node;this.options=options;node.style.background='#d9e9e0';node.dataset.testMap='1';all.push({type:'map',options})}fitBounds(b,o){this.bounds=b;all.push({type:'bounds',b})}setCenter(){}setZoom(){}setSize(){}destroy(){this.node.removeAttribute('data-test-map')}}
   class Overlay{constructor(options){this.options=options;all.push({type:this.constructor.name,options})}setMap(x){this.map=x}}
   class Polygon extends Overlay{}class Marker extends Overlay{}class Polyline extends Overlay{}
   window.naver={maps:{Map,LatLng:P,LatLngBounds:B,Point:P,Size:P,Polygon,Marker,Polyline,Event:{addListener(){}}}};
  });
  await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8772/')?r.continue():r.abort());
  await p.goto('http://127.0.0.1:8772/oilpick-bicycle.html',{waitUntil:'domcontentloaded'});
  await p.locator('#gOverview .gil-naver-map').waitFor({state:'visible',timeout:20000});
  const img=p.locator('#hero .bike-art img');await img.evaluate(e=>e.decode());
  assert((await img.getAttribute('src')).includes('changseon-samcheonpo-bridge.webp'));
  assert.equal(await img.evaluate(e=>e.naturalWidth),1829);
  assert.equal(await img.evaluate(e=>getComputedStyle(e).objectFit),'contain');
  const widths=await p.locator('#gOverview').evaluate(e=>({map:e.getBoundingClientRect().width,parent:e.closest('.g-subgrid').getBoundingClientRect().width}));
  if(viewport.width>=1000)assert(widths.map/widths.parent>.6,JSON.stringify(widths));
  assert(await p.evaluate(()=>__naverChecks.some(x=>x.type==='map'&&x.options.maxBounds&&x.options.minZoom===6)));
  assert(await p.evaluate(()=>__naverChecks.some(x=>x.type==='Polygon'&&x.options.fillOpacity===1)));
  assert(!await p.locator('body').innerText().then(s=>s.includes('카카오 지도')));
  await p.waitForFunction(()=>document.querySelector('#gDetail')?.innerText.includes('제안 약'),{timeout:20000});
  await p.locator('#gViewRoute').click();
  await p.locator('#gRouteMap .gil-naver-map').waitFor();
  assert(await p.evaluate(()=>__naverChecks.some(x=>x.type==='Polyline'&&x.options.path.length>20)));
  await p.locator('#gDetail [data-tab="주요지점"]').click();
  assert.match(await p.locator('#gDetailBody').innerText(),/복귀/);
  await p.locator('#primaryNav [data-target="naver"]').click();
  await p.locator('#naverSearchMap .gil-naver-map').waitFor();
  await p.locator('#naverSearchQ').fill('한강');await p.locator('#naverSearchGo').click();assert.match(await p.locator('#naverRestStatus').innerText(),/등록 자료/);
  await p.locator('#primaryNav [data-target="0"]').click();await p.locator('#hero .bike-art img').evaluate(e=>e.decode());
  await p.locator('#hero').screenshot({path:'final-banner-'+viewport.width+'.png'});
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS '+viewport.width+' banner actual image, navigation, map mask/bounds and planned loop, no external API');
  await p.close();
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
