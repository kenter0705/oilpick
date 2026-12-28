const { chromium } = require('playwright-core');
const fs = require('fs');
const widths = [320, 360, 390, 430, 768];
const browserOptions = {channel:'chrome',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']};
(async()=>{
 const browser=await chromium.launch(browserOptions);
 let errors=0; fs.mkdirSync('mobile-test-results',{recursive:true});
 for(const width of widths){
  const page=await browser.newPage({viewport:{width,height:760},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const uiErrors=[];page.on('pageerror',e=>uiErrors.push(e.message));
  await page.route('**/api/highway/traffic*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({source:'test-traffic-fixture',items:[{routeName:'경부선',direction:'상행',section:'테스트IC~테스트JC',speedKmh:38,congestionCode:'3',observedAt:'test'}]})}));

  if(width===390){
   for(const [slug,expected] of [['home','0'],['nearby','1'],['regions','2'],['highway','3'],['route','4'],['trends','5'],['brands','6'],['favorites','7']]){
    await page.goto('http://127.0.0.1:8765/?screen='+slug,{waitUntil:'domcontentloaded',timeout:25000});
    const active=await page.evaluate(()=>document.body.dataset.oilTab);
    if(active!==expected){errors++;console.error('FAIL direct screen link',slug,active,expected)}
   }
  }
  await page.goto('http://127.0.0.1:8765/',{waitUntil:'domcontentloaded',timeout:25000});
  await page.waitForSelector('#menu .oil-mobile-nav',{timeout:15000});
  await page.screenshot({path:'mobile-test-results/home-'+width+'.png',fullPage:false});
  const vehicleHidden=await page.locator('.oil-car-controls').evaluate(el=>el.hidden&&getComputedStyle(el).display==='none');
  if(!vehicleHidden){errors++;console.error('FAIL vehicle controls visible on home',width)}

  const state=await page.evaluate(()=>{
   const nav=[...document.querySelectorAll('#menu .oil-mobile-nav')].filter(el=>getComputedStyle(el).display!=='none');
   const rects=nav.map(el=>el.getBoundingClientRect());
   const visible=rects.every(r=>r.left>=-1&&r.right<=innerWidth+1&&r.width>0);
   const docOverflow=document.documentElement.scrollWidth-innerWidth;
   const navCount=nav.length;
   const menu=document.getElementById('menu').getBoundingClientRect();
   return {navCount,visible,docOverflow,navBottom:Math.round(menu.bottom),height:innerHeight,positions:rects.map(r=>[Math.round(r.left),Math.round(r.right)])};
  });
  if(state.navCount!==7||!state.visible||state.docOverflow>1||state.navBottom>state.height+1){
   errors++;console.error('FAIL',width,JSON.stringify(state));
  }else console.log('PASS home',width,JSON.stringify(state));
  await page.locator('#menu .oil-mobile-more-button').click();
  const extras=await page.locator('#oilMobileExtra .oil-mobile-extra').count();
  if(extras!==5){errors++;console.error('FAIL extra menu count',width,extras)}
  await page.locator('#oilMobileExtra [data-tab="2"]').click();
  await page.waitForTimeout(100);
  const regionState=await page.evaluate(()=>({
   width:innerWidth,
   docOverflow:document.documentElement.scrollWidth-innerWidth,
   nav:[...document.querySelectorAll('#menu .oil-mobile-nav')].filter(e=>getComputedStyle(e).display!=='none').length
  }));
  if(regionState.docOverflow>1){errors++;console.error('FAIL region overflow',width,JSON.stringify(regionState))}
  await page.locator('#menu [data-tab="1"].oil-mobile-nav').click();
  const nearbyVehicleHidden=await page.locator('.oil-car-controls').evaluate(el=>el.hidden&&getComputedStyle(el).display==='none');
  if(!nearbyVehicleHidden){errors++;console.error('FAIL vehicle controls visible on nearby',width)}
  const averages=await page.evaluate(()=>{
    const panel=document.getElementById('oilMobileFuelAverages');
    return {visible:!!panel&&!panel.hidden&&getComputedStyle(panel).display!=='none',count:panel?.querySelectorAll('.oil-mobile-fuel').length||0,hasApiText:!!panel?.textContent?.includes('오피넷 API'),left:panel?.getBoundingClientRect().left,right:panel?.getBoundingClientRect().right};
  });
  if(!averages.visible||averages.count!==5||averages.right>width+1||averages.left<0){
    errors++;console.error('FAIL nearby real average cards',width,JSON.stringify(averages));
  }

  await page.locator('#menu .oil-mobile-more-button').click();
  await page.locator('#oilMobileExtra [data-tab="4"]').click();
  const routeVehicleVisible=await page.locator('.oil-car-controls').evaluate(el=>!el.hidden&&getComputedStyle(el).display!=='none');
  if(!routeVehicleVisible){errors++;console.error('FAIL route vehicle controls hidden',width)}
  const routeLayout=await page.evaluate(()=>({buttons:document.querySelectorAll('.oil-route-toolbar button').length,fromHidden:document.getElementById('routeFromList')?.hidden,toHidden:document.getElementById('routeToList')?.hidden,map:!!document.getElementById('oilRouteMap'),results:!!document.getElementById('oilRouteResults'),manualPrice:!!document.getElementById('oilRouteStationPrice'),overflow:document.documentElement.scrollWidth-innerWidth}));
  if(routeLayout.buttons!==1||!routeLayout.fromHidden||!routeLayout.toHidden||!routeLayout.map||!routeLayout.results||routeLayout.manualPrice||routeLayout.overflow>1){errors++;console.error('FAIL route compact layout',width,JSON.stringify(routeLayout))}
  else console.log('PASS route compact layout',width,JSON.stringify(routeLayout));
  await page.screenshot({path:'mobile-test-results/route-'+width+'.png',fullPage:false});
  await page.locator('#menu [data-tab="9"].oil-mobile-nav').click();
  const separateTraffic=await page.evaluate(()=>({page:!!document.querySelector('.roadplus-page'),buttons:document.querySelectorAll('[data-roadplus]').length,overflow:document.documentElement.scrollWidth-innerWidth}));
  if(!separateTraffic.page||separateTraffic.buttons!==2||separateTraffic.overflow>1){errors++;console.error('FAIL separate traffic screen',width,JSON.stringify(separateTraffic))}
  await page.locator('#menu [data-tab="3"].oil-mobile-nav').click();
  await page.waitForSelector('#oilHighwayList .oil-highway-stop',{timeout:15000});
  const trafficPanel=await page.evaluate(()=>({panel:!!document.querySelector('.oil-traffic-panel'),documentOverflow:document.documentElement.scrollWidth-innerWidth}));
  if(trafficPanel.panel||trafficPanel.documentOverflow>1){errors++;console.error('FAIL removed highway bulletin still present',width,JSON.stringify(trafficPanel))}
  const highway=await page.evaluate(()=>{
    const select=document.getElementById('oilHighwayPriceFuel');
    const item=document.querySelector('#oilHighwayList .oil-highway-stop');
    const button=item?.querySelector('.oil-highway-price-button');
    const sel=select?.getBoundingClientRect();
    return {fuel:!!select,stop:!!item,lookup:!!button,overflow:document.documentElement.scrollWidth-innerWidth,selectRight:sel?.right};
  });
  if(!highway.fuel||!highway.stop||!highway.lookup||highway.overflow>1||highway.selectRight>width+1){errors++;console.error('FAIL highway price controls',width,JSON.stringify(highway))}
  await page.locator('#menu [data-tab="1"].oil-mobile-nav').click();
  const noDuplicate=await page.evaluate(()=>!document.querySelector('#oilNearbyRealMap')&&!document.body.textContent.includes('카카오맵 바로가기'));
  if(!noDuplicate){errors++;console.error('FAIL duplicated map shortcuts',width)}
  await page.screenshot({path:'mobile-test-results/nearby-'+width+'.png',fullPage:false});
  const inputBox=await page.evaluate(()=>{
   const btn=document.querySelector('#oilNearbyGps');
   const rect=btn?.getBoundingClientRect();
   return {exists:!!btn,left:rect?.left,right:rect?.right};
  });
  if(!inputBox.exists||inputBox.left<0||inputBox.right>width+1){errors++;console.error('FAIL GPS button',width,JSON.stringify(inputBox))}
  if(uiErrors.length){errors++;console.error('FAIL page JavaScript error',width,uiErrors.slice(0,3));}
  await page.close();
 }
 await browser.close();
 if(errors){console.error(errors+' mobile layout failures');process.exit(1)}
 console.log('All mobile viewport containment checks passed');
})().catch(e=>{console.error(e);process.exit(1)});