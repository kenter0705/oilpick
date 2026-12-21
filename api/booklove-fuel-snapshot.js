/* Public Booklove snapshot adapter. No Opinet key or Opinet request. */
(function(root){
'use strict';
const URL='https://booklovestudio.lovable.app/api/public/fuel-snapshot';
const TTL=30*60*1000, KEY='oilpick-booklove-fuel-v1';
const FUELS={B027:'휘발유',B034:'고급휘발유',D047:'경유',C004:'실내등유',K015:'LPG'};
const KEYS=Object.keys(FUELS);
const REGIONS=[['00','전국'],['01','서울'],['02','경기'],['03','강원'],['04','충북'],['05','충남'],['06','전북'],['08','경북'],['09','경남'],['10','부산'],['11','제주'],['14','대구'],['15','인천'],['17','대전'],['18','울산'],['19','세종'],['20','전남광주']];
const fuelCodes={gasoline:'B027',premium:'B034',diesel:'D047',kerosene:'C004',lpg:'K015'};
const goodPrice=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const diff=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
function fail(msg){throw Error('공개 유가 자료 검증 실패: '+msg)}
function normalize(raw){
 if(raw?.ok!==true||raw.source!=='opinet')fail('출처 또는 상태');
 const date=raw.snapshot_date,stamp=raw.payload?.updatedAt;
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof stamp!=='string'||!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(stamp)||!stamp.startsWith(date+' '))fail('수집 시각');
 const iso=stamp.replace(' ','T')+':00+09:00',time=Date.parse(iso);
 if(!Number.isFinite(time)||time>Date.now()+5*60*1000||!Number.isFinite(Date.parse(raw.synced_at)))fail('수집 시각 범위');
 const national=raw.payload?.national,sidos=raw.payload?.sidos;
 if(!Array.isArray(national)||national.length!==KEYS.length||!Array.isArray(sidos)||sidos.length!==REGIONS.length)fail('전국 또는 지역 행 수');
 const byCode=new Map(national.map(x=>[x?.code,x]));
 const items=KEYS.map(code=>{const x=byCode.get(code);if(!x||x.date!==date||!goodPrice(x.price))fail('전국 '+code);return {tradeDate:date.replace(/-/g,''),fuelCode:code,fuelName:FUELS[code],price:x.price,difference:diff(x.diff)}});
 const byRegion=new Map(sidos.map(x=>[x?.sidoCode,x]));
 const regions=REGIONS.map(([code,name])=>{
  const x=byRegion.get(code);if(!x||x.sido!==name)fail('지역 '+code);
  const prices={},diffs={};
  for(const f of KEYS){if(!goodPrice(x.prices?.[f]))fail(code+' '+f);prices[f]=x.prices[f];diffs[f]=diff(x.diffs?.[f])}
  return {sidoCode:code,sidoName:name,prices,diffs};
 });
 for(const x of items){if(regions[0].prices[x.fuelCode]!==x.price)fail('전국 중복 행 불일치')}
 return {collectedAt:new Date(time).toISOString(),snapshotDate:date,items,regions};
}
function createClient({fetcher=globalThis.fetch?.bind(globalThis),storage=globalThis.localStorage,now=()=>Date.now()}={}){
 let last=null,attempt=-Infinity,pending=null;
 function restore(){
  try{const x=JSON.parse(storage?.getItem(KEY)||'null');if(x&&Number.isFinite(x.checkedAt)&&x.checkedAt<=now()){const data=normalize(x.raw);if(!last||Date.parse(data.collectedAt)>=Date.parse(last.data.collectedAt))last={raw:x.raw,data,checkedAt:x.checkedAt}}}catch{}
 }
 function result(data,stale){return {...data,stale:stale||now()-Date.parse(data.collectedAt)>8.5*3600000,source:'북러브 공개 API · 오피넷 저장 자료'}}
 async function get(){
  restore();const t=now();
  if(last&&t-last.checkedAt<TTL)return result(last.data,false);
  if(pending)return pending;
  if(t-attempt<TTL){if(last)return result(last.data,true);throw Error('공개 유가 재조회 대기 중')}
  attempt=t;
  pending=(async()=>{
   const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),10000);
   try{
    const response=await fetcher(URL,{headers:{Accept:'application/json'},signal:ctl.signal,credentials:'omit',redirect:'error'});
    if(!response.ok)throw Error('HTTP '+response.status);
    const raw=await response.json(),data=normalize(raw);
    if(last&&Date.parse(data.collectedAt)<Date.parse(last.data.collectedAt))return result(last.data,true);
    last={raw,data,checkedAt:now()};
    try{storage?.setItem(KEY,JSON.stringify({raw,checkedAt:last.checkedAt}))}catch{}
    return result(data,false);
   }catch(e){if(last)return result(last.data,true);throw e}
   finally{clearTimeout(timer)}
  })();
  try{return await pending}finally{pending=null}
 }
 return {get};
}
function regionalItems(snapshot,sido='',fuel=''){
 const code=fuel?fuelCodes[fuel]:null;if(fuel&&!code)throw Error('지원하지 않는 유종');
 // Both old station-area codes refer only to the combined source region when used for averages.
 const selected=sido==='07'?'20':sido;
 const rows=snapshot.regions.filter(r=>!selected||r.sidoCode===selected);
 return rows.flatMap(r=>KEYS.filter(f=>!code||f===code).map(f=>({sidoCode:r.sidoCode,sidoName:r.sidoName,fuelCode:f,price:r.prices[f],difference:r.diffs[f]})));
}
const api={normalize,createClient,regionalItems,regionOptions:REGIONS.map(([code,name])=>[code,name])};
if(typeof module==='object'&&module.exports)module.exports=api;
else {let storage;try{storage=root.localStorage}catch{}root.OilpickFuelSnapshots={...api,...createClient({storage})}}
})(globalThis);
