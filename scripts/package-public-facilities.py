from pathlib import Path
import gzip,json,zipfile,hashlib
src=Path('/tmp/gil-public');out=Path('/tmp/gil-public-packed');out.mkdir(exist_ok=True)
m=json.loads((src/'manifest.json').read_text())
files=[]
def write(name,rows):
 p=out/name;p.parent.mkdir(exist_ok=True,parents=True)
 p.write_bytes(gzip.compress(json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode(),compresslevel=6,mtime=0))
 files.append(p)
m['tileGroups']={}
for k in m['tiles']:
 rows=json.loads((src/'tiles'/f'{k}.json').read_text())
 groups={}
 for row in rows:
  group='traffic' if row[0] in ('cctv','bump') else 'core'
  groups.setdefault(group,[]).append(row)
 for group,rs in groups.items(): write(f'tiles/{k}-{group}.json.gz',rs)
 m['tileGroups'][k]=sorted(groups)
for r in m['addressRegions']:write(f'addresses/{r}.json.gz',json.loads((src/'addresses'/f'{r}.json').read_text()))
(out/'manifest.json').write_text(json.dumps(m,ensure_ascii=False,separators=(',',':')))
files.append(out/'manifest.json')
# Pack compressed static assets into < 700k archives except individual larger tiles.
parts=[];pending=[];size=0
for p in sorted(files):
 if pending and size+p.stat().st_size>700000:parts.append(pending);pending=[];size=0
 pending.append(p);size+=p.stat().st_size
if pending:parts.append(pending)
for i,part in enumerate(parts,1):
 z=Path(f'/tmp/gil-public-part{i:02d}.zip')
 with zipfile.ZipFile(z,'w',zipfile.ZIP_STORED) as f:
  for p in part:f.write(p,p.relative_to(out))
print('compressed assets',len(files),'bytes',sum(p.stat().st_size for p in files),'archives',len(parts))
for i in range(1,len(parts)+1):
 z=Path(f'/tmp/gil-public-part{i:02d}.zip');print(z.name,z.stat().st_size,hashlib.sha1(b'blob '+str(z.stat().st_size).encode()+b'\x00'+z.read_bytes()).hexdigest())
