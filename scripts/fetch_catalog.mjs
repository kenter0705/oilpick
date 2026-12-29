import fs from "node:fs/promises";
import path from "node:path";
const BASE="https://supremebikes.ph";
const DIR=path.resolve("assets/catalog/data");
const CATS=[
  {
    "id": "accessories",
    "label": "Accessories and Tools",
    "labelKo": "액세서리 & 공구",
    "allLabel": "All Accessories",
    "brands": [
      "Blackburn",
      "Buzz Rack",
      "Camelbak",
      "Cateye",
      "Ciclovation",
      "Crankbrothers",
      "Elite",
      "Giyo",
      "Lezyne",
      "Muc-Off",
      "Park Tool",
      "Selle",
      "Super B Tools",
      "Weldtite",
      "WD40",
      "Zefal",
      "All Accessories"
    ]
  },
  {
    "id": "apparel",
    "label": "Apparel",
    "labelKo": "의류 & 슈즈",
    "allLabel": "All Apparel",
    "brands": [
      "6bySix",
      "Bont",
      "Cyclonus",
      "Giro",
      "IXS",
      "Look",
      "Shimano",
      "Santic Cycling",
      "All Apparel"
    ]
  },
  {
    "id": "bikes",
    "label": "Bikes",
    "labelKo": "완성차 (Bikes)",
    "allLabel": "All Bikes",
    "brands": [
      "BMC",
      "Canyon",
      "Cannondale",
      "Cervelo",
      "Crosta",
      "Dahon",
      "Fuji Bikes",
      "Jamis",
      "Mountain Peak",
      "Orbea",
      "Reid Bikes",
      "Scott",
      "Trek",
      "Willier",
      "All Bikes"
    ]
  },
  {
    "id": "helmets",
    "label": "Helmets",
    "labelKo": "헬멧 (Helmets)",
    "allLabel": "All Helmets",
    "brands": [
      "ABUS",
      "Bell",
      "Giro",
      "MET",
      "Lazer",
      "IXS",
      "Spyder",
      "All Helmets"
    ]
  },
  {
    "id": "parts",
    "label": "Parts",
    "labelKo": "부품 & 구동계",
    "allLabel": "All Parts",
    "brands": [
      "DT Swiss",
      "Funn",
      "FSA",
      "Hope Tech",
      "Jagwire",
      "KMC",
      "Microshift",
      "Mountain Peak",
      "Ragusa",
      "Redshift",
      "RockShox",
      "Sagmit",
      "Shimano",
      "Spank",
      "SRAM",
      "Traction",
      "TRP",
      "All Parts"
    ]
  }
];
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function fetchAll(s){const all=new Map();for(let page=1;page<=20;page++){const r=await fetch(BASE+"/collections/"+s+"/products.json?limit=250&page="+page,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error("HTTP "+r.status);const d=await r.json();if(!Array.isArray(d.products))throw Error("Invalid products");for(const p of d.products)all.set(p.id,p);if(d.products.length<250)return [...all.values()];await sleep(500)}throw Error("20 page limit: incomplete source")}
await fs.mkdir(path.join(DIR,"brands"),{recursive:true});
let previous={brands:{}};try{previous=JSON.parse(await fs.readFile(path.join(DIR,"catalog.json"),"utf8"))}catch{}
const catalog={source:BASE,fetchedAt:new Date().toISOString(),brands:{...previous.brands},failures:[]};
for(const c of CATS)for(const brand of c.brands.filter(b=>!b.startsWith("All "))){const s=c.id==="helmets"&&["Giro","IXS"].includes(brand)?slug(brand)+"-helmets":slug(brand),key=c.label+"::"+brand;try{const raw=await fetchAll(s);const items=raw.map(p=>{const variants=(p.variants||[]).map(v=>({id:v.id,title:v.title,sku:v.sku||"",pricePhp:Number(v.price)>0?Number(v.price):null,available:v.available===true})),prices=variants.map(v=>v.pricePhp).filter(n=>n>0);return {id:p.id,title:p.title,handle:p.handle,vendor:p.vendor,productType:p.product_type,images:(p.images||[]).map(i=>i.src),variants,minPhp:prices.length?Math.min(...prices):null,maxPhp:prices.length?Math.max(...prices):null,available:variants.some(v=>v.available),url:BASE+"/products/"+p.handle,bodyHtml:p.body_html||"",source:BASE,fetchedAt:new Date().toISOString()}});catalog.brands[key]={category:c.label,brand,slug:s,count:items.length,items};await fs.writeFile(path.join(DIR,"brands",s+".json"),JSON.stringify(items,null,2));console.log(key,items.length)}catch(e){catalog.failures.push({key,error:String(e)});console.error(key,String(e))}await sleep(500)}
await fs.writeFile(path.join(DIR,"catalog.json")+".tmp",JSON.stringify(catalog,null,2));await fs.rename(path.join(DIR,"catalog.json")+".tmp",path.join(DIR,"catalog.json"));
console.log("Collected records:",Object.values(catalog.brands).reduce((a,b)=>a+b.count,0),"failed:",catalog.failures.length);
