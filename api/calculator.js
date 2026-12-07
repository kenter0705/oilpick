(()=>{'use strict';
const $=id=>document.getElementById(id),money=v=>Math.round(v).toLocaleString('ko-KR'),html=v=>String(v??'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
const fuels={gasoline:['휘발유','B027'],diesel:['경유','D047'],premium:['고급휘발유','B034'],kerosene:['실내등유','C004'],lpg:['LPG','K015']};
const provinces=[['','전국'],['01','서울'],['02','경기'],['03','강원'],['04','충북'],['05','충남'],['06','전북'],['20','광주·전남'],['08','경북'],['09','경남'],['10','부산'],['11','제주'],['14','대구'],['15','인천'],['17','대전'],['18','울산'],['19','세종']];
let snapshot=null;
const date=t=>t&&!isNaN(Date.parse(t))?new Date(t).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'}):'날짜 미확인';
const n=id=>Number($(id).value),district=x=>String(x.address||'').split(/\s+/)[1]||'';
function regionRows(){let s=snapshot?.regions?.[$('oilCalcRegion').value]?.[$('oilCalcFuel').value];return (s?.items||[]).filter(x=>+x.price>0)}
function refreshDistrict(){const el=$('oilCalcDistrict'),prior=el.value;el.replaceChildren(new Option('시·군·구 전체',''));for(let x of [...new Set(regionRows().map(district).filter(Boolean))].sort())el.add(new Option(x,x));if([...el.options].some(x=>x.value===prior))el.value=prior;el.disabled=el.options.length===1}
function calc(){
 let box=$('oilCalcResult');if(!box)return;
 if(!snapshot){box.textContent='저장된 오피넷 가격을 불러오지 못했습니다.';return}
 const mode=$('oilCalcMode').value,eff=n('oilCalcEfficiency'),qty=mode==='distance'?n('oilCalcKm')*($('oilCalcRoundtrip').checked?2:1)/eff:n('oilCalcLiters');
 if(!(qty>0&&qty<100000)){box.textContent='주유량 또는 주행거리와 연비를 확인하세요.';return}
 const key=$('oilCalcFuel').value,avg=snapshot.averages?.items?.find(x=>x.fuelCode===fuels[key][1]);
 if(!(Number(avg?.price)>0)){box.textContent='해당 유종의 전국 평균 저장 가격이 없습니다.';return}
 const districtValue=$('oilCalcDistrict').value,rows=regionRows().filter(x=>!districtValue||district(x)===districtValue);
 const low=rows.length?rows.reduce((a,b)=>+b.price<+a.price?b:a):null;
 const avgCost=qty*+avg.price,lowCost=low?qty*+low.price:NaN,extra=n('oilCalcExtraKm')*($('oilCalcExtraReturn').checked?2:1);
 const detour=low&&extra>0&&eff>0?extra/eff*+low.price:0,save=avgCost-lowCost-detour;
 const card=(label,value,small)=>'<div class="oil-calc-stat"><span>'+label+'</span><strong>'+value+'</strong><small>'+small+'</small></div>';
 box.innerHTML='<div class="oil-calc-results">'+card('필요한 기름',qty.toLocaleString('ko-KR',{maximumFractionDigits:2})+' L','거리 ÷ 연비 또는 주유량 직접 입력')+
 card('전국 평균 기준',money(avgCost)+'원',money(+avg.price)+'원/L · '+date(snapshot.averages?.collectedAt))+
 card('지역 저장 최저가',low?money(lowCost)+'원':'—',low?money(+low.price)+'원/L · '+date(snapshot.regions?.[$('oilCalcRegion').value]?.[key]?.collectedAt):'저장된 지역 자료 없음')+
 card('예상 절약액',low?money(save)+'원':'—',low?'추가 이동 연료비 '+money(detour)+'원 차감':'지역 선택 후 계산')+'</div>'+
 (low?'<p class="oil-calc-best">저장 최저가 주유소: <b>'+html(low.name)+'</b> · '+html(low.address)+'</p>':'')+
 '<p class="oil-calc-disclaimer">출처 한국석유공사 오피넷. 지역 가격은 시·도별 저장 최저가 최대 20곳 중 최저값이며 전체 지역 평균이 아닙니다. 결제액·실제 운행거리와 다를 수 있습니다.</p>';
}
async function load(){
 try{let r=await fetch('./data/daily-prices.json',{cache:'no-store'});if(!r.ok)throw Error(r.status);snapshot=await r.json();localStorage.setItem('oilpick-calculator-prices',JSON.stringify(snapshot))}
 catch{try{snapshot=JSON.parse(localStorage.getItem('oilpick-calculator-prices')||'null')}catch{}}
 refreshDistrict();calc();
}
function mount(){
 if(!$('oilCalcResult'))return;
 const f=$('oilCalcFuel'),r=$('oilCalcRegion');if(!f.options.length)for(const [k,v] of Object.entries(fuels))f.add(new Option(v[0],k));if(!r.options.length)for(const [k,v] of provinces)r.add(new Option(v,k));
 const saved=(()=>{try{return JSON.parse(localStorage.getItem('oilpick-calculator-settings')||'{}')}catch{return {}}})();
 for(const [k,id] of Object.entries({fuel:'oilCalcFuel',region:'oilCalcRegion',mode:'oilCalcMode',liters:'oilCalcLiters',km:'oilCalcKm',eff:'oilCalcEfficiency',extra:'oilCalcExtraKm'}))if(saved[k]!==undefined)$(id).value=saved[k];
 for(const [k,id] of Object.entries({roundtrip:'oilCalcRoundtrip',extraReturn:'oilCalcExtraReturn'}))if(saved[k]!==undefined)$(id).checked=!!saved[k];
 const apply=()=>{let distance=$('oilCalcMode').value==='distance';$('oilCalcLitersWrap').hidden=distance;$('oilCalcDistanceWrap').hidden=!distance;try{localStorage.setItem('oilpick-calculator-settings',JSON.stringify({fuel:f.value,region:r.value,mode:$('oilCalcMode').value,liters:$('oilCalcLiters').value,km:$('oilCalcKm').value,eff:$('oilCalcEfficiency').value,extra:$('oilCalcExtraKm').value,roundtrip:$('oilCalcRoundtrip').checked,extraReturn:$('oilCalcExtraReturn').checked}))}catch{}calc()};
 for(const id of ['oilCalcFuel','oilCalcRegion','oilCalcDistrict','oilCalcMode','oilCalcLiters','oilCalcKm','oilCalcEfficiency','oilCalcExtraKm','oilCalcRoundtrip','oilCalcExtraReturn'])$(id).addEventListener('input',()=>{if(id==='oilCalcFuel'||id==='oilCalcRegion')refreshDistrict();apply()});
 apply();load();
}
window.oilCalculatorMount=mount;
if($('oilCalcResult'))mount();
})();