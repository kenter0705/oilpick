from pathlib import Path
import hashlib, json, urllib.request, urllib.parse, re
p=Path('oilpick-bicycle.html')
s=p.read_text(encoding='utf-8')
data=[
 ('서울','Seoulforest 001.jpg','서울숲 산책로','Enigma7seven','3.0'),
 ('서울','Seoulforest lake01.jpg','서울숲 호수','Enigma7seven','3.0'),
 ('서울','Seoulforest path01.jpg','서울숲 숲길','Enigma7seven','3.0'),
 ('서울','Seoulforest path02.jpg','서울숲 나무길','Enigma7seven','3.0'),
 ('세종','Sejong lake park 190609 01.jpg','세종호수공원 전경','*Youngjin','3.0'),
 ('세종','Sejong lake park 190609 12.jpg','세종호수공원의 호숫가','*Youngjin','3.0'),
 ('대구','신천.jpg','대구 신천 전경','Xxpooun','4.0'),
 ('대구','Korea-Daegu-Shincheon River-01.jpg','대구 신천과 도시 풍경','Tory','2.0'),
]
extra={}
for i,(region,name,title,author,version) in enumerate(data,1):
 name=name.replace(' ','_')
 h=hashlib.md5(name.encode()).hexdigest()
 enc=urllib.parse.quote(name)
 url=f'https://upload.wikimedia.org/wikipedia/commons/{h[0]}/{h[:2]}/{enc}'
 source='https://commons.wikimedia.org/wiki/File:'+enc
 dest=Path('assets/bicycle-region')/f'region-extra-{i}.jpg'
 dest.parent.mkdir(exist_ok=True)
 try:
  req=urllib.request.Request(url,headers={'User-Agent':'GilmaruBicycle/2.0 (public bicycle guide; repository kenter0705/oilpick)'})
  with urllib.request.urlopen(req,timeout=8) as resp:b=resp.read(15_000_000)
  assert b[:2]==b'\xff\xd8' and b[-2:]==b'\xff\xd9' and len(b)>10000
  dest.write_bytes(b); src='./'+str(dest)
 except Exception as e:
  print('Photo remote fallback',name,type(e).__name__); src=url
 extra.setdefault(region,[]).append(dict(src=src,original=src,title=title,credit=f'{author} · CC BY-SA {version}',source=source,license=f'https://creativecommons.org/licenses/by-sa/{version}/'))
needle="  if(region)for(const h of hundred)if(String(h.region).slice(0,2)===region&&items.length<12)add(h.guide);"
assert s.count(needle)==1
insert=needle+"\n  for(const v of GIL_REGION_EXTRA[region]||[])if(items.length<12)items.push(v);"
s=s.replace(needle,insert,1)
marker='function gilRegionPhotoHtml(x){'
assert s.count(marker)==1
s=s.replace(marker,'const GIL_REGION_EXTRA='+json.dumps(extra,ensure_ascii=False,separators=(',',':'))+';\n'+marker,1)
guide=json.JSONDecoder().raw_decode(s.split('const G100=',1)[1])[0]
counts={}
for x in guide:
 r=x['region'][:2]
 counts.setdefault(r,set()).update(x.get('guide',{}).get('photos',[]))
for reg,files in counts.items():
 assert len(files)+len(extra.get(reg,[]))>=6,(reg,len(files))
print('Photo coverage:',{r:min(12,len(v)+len(extra.get(r,[]))) for r,v in counts.items()})
p.write_text(s,encoding='utf-8')
