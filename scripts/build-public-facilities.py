from pathlib import Path
from collections import defaultdict, Counter
import csv, re, json, math, hashlib, zipfile
from decimal import Decimal
UP=Path('upload')
OUT=Path('/tmp/gil-public');OUT.mkdir(exist_ok=True)
SOURCES={
 'CCTV정보.csv':('cctv','CCTV','설치목적구분'),
 'CCTV정보_서울특별시.csv':('cctv','CCTV','설치목적구분'),
 '과속방지턱정보.csv':('bump','과속방지턱','도로명'),
 '공중화장실정보.csv':('toilet','화장실','화장실명'),
 '낚시터정보.csv':('fishing','낚시터','낚시터명'),
 '모범음식점정보.csv':('food','모범음식점','업소명'),
 '무료와이파이정보.csv':('wifi','무료 Wi-Fi','설치장소명'),
 '세차장정보.csv':('wash','세차장','사업장명'),
 '안전비상벨위치정보.csv':('bell','안전비상벨','설치위치'),
 '자전거보관소정보.csv':('parking','자전거보관소','자전거보관소명'),
}
REG={'전남광주통합특별시':'전남·광주','서울특별시':'서울','부산광역시':'부산','대구광역시':'대구','인천광역시':'인천','광주광역시':'광주','대전광역시':'대전','울산광역시':'울산','세종특별자치시':'세종','경기도':'경기','강원특별자치도':'강원','강원도':'강원','충청북도':'충북','충청남도':'충남','전북특별자치도':'전북','전라북도':'전북','전라남도':'전남','경상북도':'경북','경상남도':'경남','제주특별자치도':'제주','제주도':'제주'}
def txt(r,k):return re.sub(r'\s+',' ',str(r.get(k,'') or '')).strip()
def first(r,*keys):return next((txt(r,k) for k in keys if txt(r,k)),'')
def coord(r):
 try:
  a,b=float(txt(r,'WGS84위도')),float(txt(r,'WGS84경도'))
  return (round(a,6),round(b,6)) if math.isfinite(a) and math.isfinite(b) and 33<=a<=38.7 and 124.5<=b<=132 else None
 except ValueError:return None
def dt(r):return first(r,'데이터기준일자','최종수정시점','데이터갱신시점')[:10]
def details(r,c):
 fields={'parking':[('보관대수','보관대수'),('차양막','차양막설치여부'),('공기주입기','공기주입기비치여부'),('수리대','수리대설치여부')],
 'cctv':[('설치목적','설치목적구분')],
 'bump':[('형태','과속방지턱형태구분')],
 'toilet':[('개방시간','개방시간'),('상세','개방시간상세')],
 'wifi':[('SSID','와이파이SSID')],
 'bell':[('설치목적','설치목적')],
 'fishing':[('유형','낚시터유형'),('어종','주요어종')],
 'wash':[('세차유형','세차유형')],
 'food':[('음식','주된음식종류'),('유형','음식의유형')]}[c]
 return ' · '.join(label+' '+txt(r,k) for label,k in fields if txt(r,k))[:180]
# exact duplicate upload detection
seen_hash={};duplicate_files=[];manifest=[]
for p in sorted(UP.glob('*.csv')):
 h=hashlib.sha256(p.read_bytes()).hexdigest()
 if h in seen_hash:duplicate_files.append([p.name,seen_hash[h]])
 else:seen_hash[h]=p.name
# merge by administrative code and management number (latest data date)
bycat=defaultdict(dict);stats=defaultdict(Counter)
for file,(c,label,namekey) in SOURCES.items():
 p=UP/file
 h=hashlib.sha256(p.read_bytes()).hexdigest()
 local=Counter()
 with p.open(encoding='cp949',newline='') as f:
  for r in csv.DictReader(f):
   local['raw']+=1
   if c=='food' and (txt(r,'영업상태명') not in ('영업/정상','영업','정상') or txt(r,'폐업일자') or (txt(r,'지정취소일자') and txt(r,'지정취소일자')>=max(txt(r,'지정일자'),txt(r,'재지정일자')))):
    local['inactive']+=1;continue
   if txt(r,'데이터갱신구분')=='D':
    local['deleted']+=1;continue
   address=first(r,'소재지도로명주소','소재지지번주소','도로명주소','소재지주소')
   name=txt(r,namekey) or address or label
   if c=='cctv':name='CCTV · '+(name if name!='CCTV' else '설치지점')
   if c=='bump':name='과속방지턱 · '+name
   pxy=coord(r);d=dt(r);detail=details(r,c)
   # No private representative names, personal phone numbers, camera orientation, or retention metadata.
   row=[name,pxy[0] if pxy else None,pxy[1] if pxy else None,address,detail,d]
   sid=txt(r,'관리번호');key=(txt(r,'개방자치단체코드'),sid) if sid else ('fallback',name,address,str(pxy))
   old=bycat[c].get(key)
   if old:
    local['duplicate_id']+=1
    if (d,bool(pxy))<(old[5],old[1] is not None):continue
   bycat[c][key]=row
 stats[c].update(local)
 manifest.append({'file':file,'category':c,'sha256':h,'rows':local['raw']})
 print(file,local,flush=True)
tiles=defaultdict(list);address_dir=defaultdict(list);catalog={}
for c,rows in bycat.items():
 seen={}
 for row in rows.values():
  name,a,b,address,detail,d=row
  # Remove exact same facility (not distinct facilities at different coordinates).
  key=(name,a,b,address)
  if key in seen:
   stats[c]['duplicate_facility']+=1
   if d<=seen[key][5]:continue
  seen[key]=row
 for row in seen.values():
  name,a,b,address,detail,d=row
  if a is not None:
   tile=f'{math.floor(a*4)}_{math.floor(b*4)}'
   tiles[tile].append([c,*row]);stats[c]['mapped']+=1
  else:
   region=next((REG[k] for k in sorted(REG,key=len,reverse=True) if address.startswith(k)),next((v for v in set(REG.values()) if address.split(' ')[0]==v),'기타')) if address else '기타'
   if address:
    address_dir[region].append([c,name,address,detail,d]);stats[c]['address_only']+=1
   else:stats[c]['no_location']+=1
 catalog[c]=dict(stats[c])
def dump(p,obj):p.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
(OUT/'tiles').mkdir(exist_ok=True);(OUT/'addresses').mkdir(exist_ok=True)
for k,v in tiles.items():dump(OUT/'tiles'/f'{k}.json',v)
for k,v in address_dir.items():dump(OUT/'addresses'/f'{k}.json',v)
meta={'schema':1,'tileDegrees':.25,'categories':{v[0]:v[1] for v in SOURCES.values()},'stats':catalog,'duplicate_uploads':duplicate_files,'sources':manifest,'tiles':sorted(tiles),'addressRegions':sorted(address_dir),'coordinate_system':'WGS84','note':'사용자 제공 공공데이터 CSV 스냅샷. 주소만 있는 자료는 경로거리 계산 및 지도점에 사용하지 않음.'}
dump(OUT/'manifest.json',meta)
print('STATS',json.dumps(meta['stats'],ensure_ascii=False));print('DUP FILES',duplicate_files);print('tiles',len(tiles),'addresses',len(address_dir))
