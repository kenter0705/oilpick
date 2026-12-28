import test from 'node:test';
import assert from 'node:assert/strict';
import {handleGilmaruNaver} from '../api/gilmaru-naver.js';
import worker from '../api/worker.js';
const env={NAVER_MAP_CLIENT_ID:'test-id',NAVER_MAP_CLIENT_SECRET:'test-secret',GILMARU_KAKAO_RATE_LIMITER:{limit:async()=>({success:true})}};
const origin='https://kenter0705.github.io';
const req=(p,opts={})=>new Request('https://worker.example'+p,{headers:{Origin:origin},...opts});
const route='/api/gilmaru/naver/directions?origin=127,37&destination=129,35';
const geo='/api/gilmaru/naver/geocode?query=서울시청';
const fixture={code:0,route:{traoptimal:[{path:[[127,37],[128,36],[129,35]],summary:{distance:300000,duration:1234567,tollFare:8000,fuelPrice:21000},section:[{name:'경부고속도로',pointIndex:0,pointCount:2,distance:150000,speed:95,congestion:1}]}]}};
const mock=(body,status=200)=>async()=>Response.json(body,{status});
const body=async res=>res.json();
const noFetch=()=>{throw Error('Unexpected upstream')};
test('unrelated paths fall through',async()=>assert.equal(await handleGilmaruNaver(req('/api/health'),env,noFetch),null));
test('wrong origin blocked',async()=>assert.equal((await handleGilmaruNaver(req(route,{headers:{Origin:'https://other.example'}}),env,noFetch)).status,403));
test('preflight',async()=>assert.equal((await handleGilmaruNaver(req(route,{method:'OPTIONS'}),env,noFetch)).status,204));
test('wrong method blocked',async()=>assert.equal((await handleGilmaruNaver(req(route,{method:'POST'}),env,noFetch)).status,405));
test('missing secret blocks upstream',async()=>assert.equal((await handleGilmaruNaver(req(route),{},noFetch)).status,503));
test('invalid coordinate',async()=>assert.equal((await handleGilmaruNaver(req(route.replace('127,37','abc')),env,noFetch)).status,400));
test('invalid option',async()=>assert.equal((await handleGilmaruNaver(req(route+'&option=highway'),env,noFetch)).status,400));
test('rate limiting fails closed',async()=>assert.equal((await handleGilmaruNaver(req(route),{...env,GILMARU_KAKAO_RATE_LIMITER:{limit:async()=>({success:false})}},noFetch)).status,429));
test('missing limiter fails closed',async()=>assert.equal((await handleGilmaruNaver(req(route),{...env,GILMARU_KAKAO_RATE_LIMITER:null},noFetch)).status,503));
test('Directions 5 auth/units/geometry, no returned secret',async()=>{
 const r=await handleGilmaruNaver(req(route),env,async(u,o)=>{
  assert.equal(new URL(u).pathname,'/map-direction/v1/driving');assert.equal(new URL(u).searchParams.get('goal'),'129,35');
  assert.equal(o.headers['x-ncp-apigw-api-key-id'],'test-id');assert.equal(o.headers['x-ncp-apigw-api-key'],'test-secret');return Response.json(fixture);
 });const j=await body(r);assert.equal(r.status,200);assert.equal(j.duration,1234.567);assert.deepEqual(j.paths,[[[37,127],[36,128],[35,129]]]);assert.equal(j.sections[0].name,'경부고속도로');assert.equal(j.highwayOnly,false);assert.ok(!JSON.stringify(j).includes('test-secret'));
});
test('Directions 15 for six waypoints',async()=>{
 const way=Array.from({length:6},(_,i)=>'127.'+(i+1)+',36').join('|');
 const r=await handleGilmaruNaver(req(route+'&waypoints='+encodeURIComponent(way)),env,async(u)=>{assert.equal(new URL(u).pathname,'/map-direction-15/v1/driving');assert.equal(new URL(u).searchParams.get('waypoints'),way);return Response.json(fixture)});
 assert.equal((await body(r)).api,'Directions 15');
});
test('more than fifteen rejected',async()=>assert.equal((await handleGilmaruNaver(req(route+'&waypoints='+encodeURIComponent(Array(16).fill('127.1,36').join('|'))),env,noFetch)).status,400));
test('upstream quota errors preserved',async()=>assert.equal((await handleGilmaruNaver(req(route),env,mock({},429))).status,429));
test('no geometry not fabricated',async()=>assert.equal((await handleGilmaruNaver(req(route),env,mock({code:0,route:{}}))).status,502));
test('no route is distinct',async()=>assert.equal((await handleGilmaruNaver(req(route),env,mock({code:3}))).status,422));
test('address lookup returns address-only metadata',async()=>{
 const r=await handleGilmaruNaver(req(geo),env,async(u)=>{assert.equal(new URL(u).pathname,'/map-geocode/v2/geocode');return Response.json({status:'OK',addresses:[{roadAddress:'서울시청 주소',x:'126.978',y:'37.566'}]})});
 const j=await body(r);assert.equal(j.scope,'address-only');assert.equal(j.documents[0].lat,37.566);
});
test('health reports secrets presence only and preserves existing fields',async()=>{
 const j=await body(await worker.fetch(req('/api/health'),{...env,OPINET_API_KEY:'private'}));assert.equal(j.naverConfigured,true);assert.equal(j.opinetConfigured,true);assert.ok(!JSON.stringify(j).includes('test-secret'));
});
test('config exposes public browser ID only, never REST secret',async()=>{
 const r=await handleGilmaruNaver(req('/api/gilmaru/naver/config'),env,noFetch);const j=await body(r);
 assert.deepEqual(j,{ok:true,clientId:'test-id'});assert.ok(!JSON.stringify(j).includes('test-secret'));
});
