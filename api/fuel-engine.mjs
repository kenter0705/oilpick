// Booklove fuel-engine adaptation: pure local calculations, no API calls.
export function calcNetSavings({basePrice,stationPrice,liters,detourKm,efficiencyKmPerL}) {
 if (![basePrice,stationPrice,liters,detourKm,efficiencyKmPerL].every(Number.isFinite)||basePrice<=0||stationPrice<=0||liters<=0||detourKm<0||efficiencyKmPerL<=0) return null;
 const rawSaving=Math.round((basePrice-stationPrice)*liters);
 const detourFuelCost=Math.round(detourKm/efficiencyKmPerL*stationPrice);
 const netSaving=rawSaving-detourFuelCost;
 return {rawSaving,detourFuelCost,netSaving,worthwhile:netSaving>0};
}
export function calcHourlySavingValue(netSaving,extraMinutes) {
 if(!Number.isFinite(netSaving)||!Number.isFinite(extraMinutes)||extraMinutes<0)return null;
 if(netSaving<=0)return {hourlyValue:0,label:'절약 효과 없음'};
 const hourlyValue=Math.round(netSaving/Math.max(.5,extraMinutes)*60);
 return {hourlyValue,label:(extraMinutes<=.5?'우회 거의 없음 · ':'')+'시급 '+hourlyValue.toLocaleString('ko-KR')+'원 상당 절약'};
}
export function scoreRoadAccess(address='',name='') {
 const text=address+' '+name;
 if(/고속도로|휴게소|IC|JC|분기점/.test(text))return {score:10,label:'고속도로 인접 추정',isMainRoad:true};
 if(/대로(\s|\d|$)/.test(address))return {score:10,label:'대로변 추정',isMainRoad:true};
 if(/로(\s|\d|$)/.test(address)&&!/길(\s|\d|$)/.test(address))return {score:8,label:'간선도로 인접 추정',isMainRoad:true};
 if(/길/.test(address))return {score:4,label:'이면도로 진입 추정',isMainRoad:false};
 return {score:6,label:'일반 도로 추정',isMainRoad:false};
}
export function evaluateStations(stations,basePrice,vehicle,sort='savings',filter={}) {
 const rows=stations.filter(s=>['carWash','maint','cvs','open24','self'].every(k=>!filter[k]||s[k])).map(station=>{
 const savings=calcNetSavings({basePrice,stationPrice:station.price,liters:vehicle.refuelLiters,detourKm:station.detourKm,efficiencyKmPerL:vehicle.efficiencyKmPerL});
 const hourly=savings?calcHourlySavingValue(savings.netSaving,station.extraMinutes):null;
 const road=scoreRoadAccess(station.address,station.name);
 const facilityScore=Math.min(10,Math.round((station.carWash?3:0)+(station.maint?2:0)+(station.cvs?2:0)+(station.open24?1.5:0)+(station.self?1.5:0)));
 const totalScore=savings&&hourly?Math.round(Math.max(0,Math.min(50,25+savings.netSaving/160))+Math.max(0,Math.min(30,hourly.hourlyValue/2500))+facilityScore+road.score):null;
 return {station,...(savings||{netSaving:null,worthwhile:null}),...(hourly||{hourlyValue:null}),roadScore:road.score,roadLabel:road.label,facilityScore,totalScore,detourKm:station.detourKm??null,extraMinutes:station.extraMinutes??null};
 }).filter(r=>!filter.hideUnprofitable||r.worthwhile===true);
 const n=v=>Number.isFinite(v)?v:Infinity;
 return rows.sort((a,b)=>sort==='price'?n(a.station.price)-n(b.station.price):sort==='distance'?n(a.station.roadDistanceKm)-n(b.station.roadDistanceKm):(b.netSaving??-Infinity)-(a.netSaving??-Infinity)||(b.totalScore??-Infinity)-(a.totalScore??-Infinity));
}
