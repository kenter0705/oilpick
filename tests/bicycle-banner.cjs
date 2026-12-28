const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{const browser=await chromium.launch({headless:true});
try{
 for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
  const p=await browser.newPage({viewport});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>r.request().url().startsWith('http://127.0.0.1:8771/')?r.continue():r.abort());
  await p.goto('http://127.0.0.1:8771/oilpick-bicycle.html',{waitUntil:'domcontentloaded'});
  await p.locator('#hero[data-page="0"]').waitFor();
  const info=await p.locator('#hero').evaluate(async e=>{
   const css=getComputedStyle(e,'::before');
   const image=new Image();image.src=new URL('./assets/changseon-samcheonpo-bridge.webp',location.href).href;await image.decode();
   return {bg:css.backgroundImage,size:css.backgroundSize,width:image.naturalWidth,height:image.naturalHeight,rect:e.getBoundingClientRect().toJSON(),caption:e.querySelector('small').textContent};
  });
  assert(info.bg.includes('changseon-samcheonpo-bridge.webp'));assert.equal(info.size,'cover');assert.equal(info.width,1829);assert.equal(info.height,860);assert(info.rect.width<=viewport.width&&info.rect.height>=190);assert(info.caption.includes('재현 이미지'));
  await p.locator('#hero').screenshot({path:'banner-test-'+viewport.width+'.png'});
  await p.locator('#nav [data-menu="1"]').click();
  assert(!(await p.locator('#hero').evaluate(e=>getComputedStyle(e,'::before').backgroundImage)).includes('changseon-samcheonpo-bridge.webp'),'Other tab banner changed');
  await p.locator('#primaryNav [data-target="0"]').click();
  assert((await p.locator('#hero').evaluate(e=>getComputedStyle(e,'::before').backgroundImage)).includes('changseon-samcheonpo-bridge.webp'));
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS '+viewport.width+'px banner loaded, home only, no JavaScript errors');
  await p.close();
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
