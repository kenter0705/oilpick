
let gilRegionDetails=false;
function gilRegionPhotoHtml(x){
 const items=[];
 if(x.key==='feature'){
  for(const v of changseonGallery)items.push({src:v.src,original:v.src,title:v.title,credit:v.credit,license:v.license,source:v.url});
  for(const v of GIL_LOCAL_SCENERY)items.push(v);
 }else{
  const own=x.guide||hundred.find(h=>norm(h.name)===norm(x.name))?.guide;
  const region=String(x.region||hundred.find(h=>norm(h.name)===norm(x.name))?.region||'').slice(0,2);
  const add=g=>{if(!g)return;for(const f of g.photos||[])if(!items.some(v=>v.src==='./assets/bicycle-guide/'+f))items.push({src:'./assets/bicycle-guide/'+f,original:'./assets/bicycle-guide/'+f,title:g.title,credit:'행정안전부 아름다운 자전거길 100선',source:'https://www.data.go.kr/data/15141577/fileData.do'})};
  add(own);
  if(region)for(const h of hundred)if(String(h.region).slice(0,2)===region&&items.length<12)add(h.guide);
 }
 if(!items.length)return '<small>해당 지역의 사진 자료 없음</small>';
 return '<div class="gil-region-gallery">'+items.slice(0,12).map(v=>'<figure><a href="'+E(v.original||v.src)+'" target="_blank" rel="noopener noreferrer" aria-label="'+E(v.title)+' 원본 보기"><img loading="lazy" src="'+E(v.src)+'" alt="'+E(v.title)+'"></a><figcaption><strong>'+E(v.title)+'</strong><small>'+(v.source?link(v.source,v.credit):E(v.credit||''))+(v.license?' · '+link(v.license,'이용허락'):'')+'</small></figcaption></figure>').join('')+'</div>';
}
function gilCsvRegion(address){const a=String(address||'').trim();for(const [key,re] of [['전남·광주',/^(전라남도|전남|광주광역시|광주\s)/],['강원',/^강원/],['전북',/^(전라북도|전북)/],['충북',/^(충청북도|충북)/],['충남',/^(충청남도|충남)/],['경북',/^(경상북도|경북)/],['경남',/^(경상남도|경남)/],['경기',/^경기/]])if(re.test(a))return key;for(const key of ['서울','부산','대구','인천','대전','울산','세종','제주'])if(a.startsWith(key))return key;return '기타'}
function gilCsvFacilityPage(){
 const c=wrapContent('공공데이터 시설 검색');
 c.innerHTML+='<div class="g-filters gil-csv-filters"><select id="gilCsvRegion" aria-label="지역">'+gilPublicRegions.map(v=>'<option'+(v==='경남'?' selected':'')+'>'+E(v)+'</option>').join('')+'</select><select id="gilCsvType" aria-label="시설 종류">'+Object.entries(gilPublicNames).map(([k,v])=>'<option value="'+k+'">'+E(v)+'</option>').join('')+'</select><input id="gilCsvQuery" placeholder="시설명·주소 검색"><button id="gilCsvSearch">검색</button></div><div class="g-fac-layout gil-csv-layout"><section class="g-panel"><p id="gilCsvCount" class="g-muted">지역과 시설을 선택하세요.</p><div id="gilCsvRows" class="g-fac-list"></div><div class="g-pager"><button id="gilCsvPrev">이전</button><span id="gilCsvPage"></span><button id="gilCsvNext">다음</button></div></section><section class="g-panel"><div id="gilCsvDetail"><h3>시설 위치</h3></div><div id="gilCsvMap" class="g-detailmap"></div></section></div>';
 const region=$id('gilCsvRegion'),kind=$id('gilCsvType'),q=$id('gilCsvQuery'),out=$id('gilCsvRows'),status=$id('gilCsvCount'),map=$id('gilCsvMap');
 const showRegion=()=>{const v=gilRegionView[region.value==='전남·광주'?'전남':region.value];gilMap('gilCsvMap',[],[],null,true,v?{p:v.slice(0,2),zoom:v[2]}:null)};
 showRegion();let rows=[],page=0,seq=0;
 function show(r){const [cat,name,a,b,address,detail,date]=r;const has=Number.isFinite(a)&&Number.isFinite(b);
 $id('gilCsvDetail').innerHTML='<h3>'+E(name)+'</h3><p>'+E(gilPublicNames[cat])+(address?' · '+E(address):'')+'</p>'+(detail?'<p>'+E(detail)+'</p>':'')+(date?'<small>기준일 '+E(date)+'</small>':'')+' '+link(naverLink(name+' '+(address||'')),'네이버 지도에서 보기');
 if(has)gilMap('gilCsvMap',[[a,b,name]],[],null,false);else showRegion();
 }
 function render(){if(!out.isConnected)return;const n=30,max=Math.max(1,Math.ceil(rows.length/n));page=Math.min(page,max-1);out.innerHTML=rows.slice(page*n,(page+1)*n).map((r,i)=>'<button data-csv-row="'+(page*n+i)+'"><strong>'+E(r[1])+'</strong><small>'+E(r[4]||gilPublicNames[r[0]])+'</small></button>').join('')||'<p>검색 결과 없음</p>';
 out.querySelectorAll('[data-csv-row]').forEach(b=>b.onclick=()=>show(rows[+b.dataset.csvRow]));$id('gilCsvPage').textContent=(page+1)+' / '+max;$id('gilCsvPrev').disabled=!page;$id('gilCsvNext').disabled=page+1>=max;
 }
 async function search(){const token=++seq,reg=region.value,cat=kind.value,term=norm(q.value.trim()),matches=[];status.textContent='자료 불러오는 중';out.replaceChildren();rows=[];page=0;
 try{const index=await gilPublicFetch('region-tiles.json'),paths=index[reg]?.[cat]||[];
 for(let i=0;i<paths.length;i+=6){const batches=await Promise.all(paths.slice(i,i+6).map(gilPublicFetch));if(token!==seq||!out.isConnected)return;for(const batch of batches)for(const r of batch)if(r[0]===cat&&gilCsvRegion(r[4])===reg&&(!term||norm(r[1]+' '+r[4]).includes(term)))matches.push(r)}
 const addr=await gilPublicFetch('addresses/'+reg+'.json.gz');if(token!==seq||!out.isConnected)return;
 for(const [c,n,a,d,date] of addr)if(c===cat&&(!term||norm(n+' '+a).includes(term)))matches.push([c,n,null,null,a,d,date]);
 rows=matches.sort((a,b)=>a[1].localeCompare(b[1],'ko'));status.textContent=rows.length.toLocaleString()+'건';render();if(rows.length)show(rows[0]);else showRegion();
 }catch(e){if(token===seq&&out.isConnected)status.textContent='시설 데이터를 불러올 수 없습니다.'}}
 $id('gilCsvSearch').onclick=search;q.onkeydown=e=>{if(e.key==='Enter')search()};$id('gilCsvPrev').onclick=()=>{page=Math.max(0,page-1);render()};$id('gilCsvNext').onclick=()=>{page++;render()};
}
