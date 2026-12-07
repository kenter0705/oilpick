/**
 * OILPICK secure API gateway
 * Secrets are configured on Cloudflare Workers, never committed to GitHub.
 * Cloudflare: OPINET_API_KEY secret, optional ALLOWED_ORIGIN var.
 */
const ORIGIN = 'https://kenter0705.github.io';
const FUELS = Object.freeze({gasoline:'B027',diesel:'D047',premium:'B034',kerosene:'C004',lpg:'K015'});
function cors(origin){return {'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type','Vary':'Origin','X-Content-Type-Options':'nosniff','Cache-Control':'public, max-age=120'}}
function reply(data,status,origin){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json;charset=utf-8',...cors(origin)}})}
function items(json){const a=json?.RESULT?.OIL??json?.RESPONSE?.OIL??json?.OIL??[];return Array.isArray(a)?a:(a?[a]:[])}
async function opinet(path,params,key){const u=new URL('https://www.opinet.co.kr/api/'+path);u.searchParams.set('out','json');u.searchParams.set('certkey',key);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);const r=await fetch(u.toString(),{cf:{cacheTtl:600,cacheEverything:true},headers:{Accept:'application/json'}});if(!r.ok)throw new Error('UPSTREAM_HTTP_'+r.status);const body=await r.text();let json;try{json=JSON.parse(body)}catch{throw new Error('UPSTREAM_BAD_JSON')}if(!json||typeof json!=='object'||!json.RESULT||!Object.prototype.hasOwnProperty.call(json.RESULT,'OIL'))throw new Error('UPSTREAM_UNEXPECTED_RESPONSE');return json}
function price(p){const n=Number(p);return Number.isFinite(n)&&n>0?n:null}
export default {async fetch(request,env){const origin=request.headers.get('Origin')||'';const allowed=env.ALLOWED_ORIGIN||ORIGIN;const headersOrigin=origin===allowed?allowed:allowed;if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors(headersOrigin)});if(request.method!=='GET')return reply({error:'METHOD_NOT_ALLOWED'},405,headersOrigin);
const u=new URL(request.url);if(u.pathname==='/api/health')return reply({ok:true,service:'oilpick-api',opinetConfigured:Boolean(env.OPINET_API_KEY),version:'1.1'},200,headersOrigin);
if(!env.OPINET_API_KEY)return reply({error:'OPINET_NOT_CONFIGURED',message:'중계 서버의 오피넷 인증키가 등록되지 않았습니다.'},503,headersOrigin);
try{
 if(u.pathname==='/api/prices/average'){const j=await opinet('avgAllPrice.do',{},env.OPINET_API_KEY);const arr=items(j).map(o=>({fuelCode:o.PRODCD??o.PROD_CD??'',price:price(o.PRICE),difference:Number(o.DIFF)||0})).filter(o=>o.price!==null);return reply({source:'Opinet',fetchedAt:new Date().toISOString(),items:arr},200,headersOrigin)}
 if(u.pathname==='/api/prices/lowest'){const type=u.searchParams.get('fuel')||'gasoline';if(!Object.hasOwn(FUELS,type))return reply({error:'INVALID_FUEL'},400,headersOrigin);const j=await opinet('lowTop10.do',{prodcd:FUELS[type]},env.OPINET_API_KEY);const arr=items(j).map(o=>({id:String(o.UNI_ID??o.OS_NM??''),name:o.OS_NM||'주유소',brand:o.POLL_DIV_CD||o.POLL_DIV_CO||'',address:o.NEW_ADR||o.VAN_ADR||'',price:price(o.PRICE),fuel:type,rawLocationAvailable:Boolean(o.GIS_X_COOR&&o.GIS_Y_COOR)})).filter(o=>o.price!==null);return reply({source:'Opinet',scope:'전국/지역별 최저가',fetchedAt:new Date().toISOString(),items:arr},200,headersOrigin)}
 return reply({error:'NOT_FOUND'},404,headersOrigin)
}catch(e){return reply({error:'UPSTREAM_ERROR',message:'오피넷 조회에 실패했습니다. API 키 권한과 제공 데이터 범위를 확인하세요.'},502,headersOrigin)}
}};
