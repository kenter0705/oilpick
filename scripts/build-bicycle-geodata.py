from pathlib import Path
import json, hashlib, urllib.request, urllib.parse, math, heapq, collections, time
from shapely.geometry import shape, mapping, Point, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

root=Path('data');root.mkdir(exist_ok=True)
url='https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_countries.geojson'
req=urllib.request.Request(url,headers={'User-Agent':'Gilmaru-map-data/1.0'})
raw=urllib.request.urlopen(req,timeout=70).read()
assert hashlib.sha256(raw).hexdigest()=='239eec57ac17f100a11e2536cffc56752c318b50ae765b0918ff7aab4ce8f255','Natural Earth edition hash mismatch'
features=json.loads(raw)['features']
def country(code):
 matches=[shape(f['geometry']) for f in features if f['properties'].get('ADM0_A3')==code]
 assert matches,code
 return unary_union(matches).buffer(0)
kor=country('KOR');extent=box(120,29,136,43)
adjacent=unary_union([country(k) for k in ['PRK','CHN','JPN','RUS','TWN']]).intersection(extent)
allowed=kor.buffer(.24).difference(adjacent).intersection(extent)
mask=extent.difference(allowed).simplify(.003,preserve_topology=True)
def polys(g):
 if g.geom_type=='Polygon':return [g]
 return [x for x in g.geoms if x.geom_type=='Polygon']
def rings(p):
 p=orient(p,sign=-1.0)
 return [[[round(y,5),round(x,5)] for x,y in r.coords] for r in [p.exterior,*p.interiors]]
payload={'source':url,'sha256':hashlib.sha256(raw).hexdigest(),'license':'Public domain · Natural Earth 1:10m, buffered display mask; not a legal boundary','mask':[rings(p) for p in polys(mask)]}
(root/'bicycle-kr-mask.json').write_text(json.dumps(payload,separators=(',',':')))
print('Domestic mask verified',len(payload['mask']),'polygons')
# Changseon island, anchored to known island coordinate, coastline only used to reject other islands.
islands=sorted(polys(kor),key=lambda p:p.distance(Point(128.00692,34.85662)))
island=islands[0]
assert island.area<.025 and island.distance(Point(128.00692,34.85662))<.02,'No isolated Changseon polygon'
from shapely.prepared import prep
island_buffer=prep(island.buffer(.003))
bbox='34.800,127.945,34.945,128.100'
query=f'[out:json][timeout:80];(way["highway"]({bbox});nwr["name"~"단항|신흥|보천|지족|당저|장포|적량|대벽|동대만|가인|대곡"]({bbox}););out body geom;'
osm=None
for host in ['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter']:
 try:
  q=urllib.parse.urlencode({'data':query}).encode()
  r=urllib.request.Request(host,data=q,headers={'User-Agent':'Gilmaru bike course data integration/1.0'})
  with urllib.request.urlopen(r,timeout=100) as res: osm=json.load(res)
  if osm.get('elements'):break
 except Exception as e: print('Open road data source failed:',type(e).__name__)
assert osm and osm.get('elements'),'OSM road geometry unavailable'
nodes={};edges=collections.defaultdict(list);places=[]
def dist(a,b):
 y1,x1=map(math.radians,a);y2,x2=map(math.radians,b);h=math.sin((y2-y1)/2)**2+math.cos(y1)*math.cos(y2)*math.sin((x2-x1)/2)**2
 return 12742000*math.asin(min(1,math.sqrt(h)))
def on_island(p):return island_buffer.covers(Point(p[1],p[0]))
valid_types={'primary','secondary','tertiary','unclassified','residential','living_street','service','cycleway','primary_link','secondary_link','tertiary_link','track','path'}
for e in osm['elements']:
 t=e.get('tags',{});g=e.get('geometry') or []
 if t.get('name'):
  p=(e.get('lat'),e.get('lon')) if e.get('type')=='node' else (g[len(g)//2]['lat'],g[len(g)//2]['lon']) if g else (None,None)
  if p[0] is not None and on_island(p):places.append((t['name'],p,t.get('place','')))
 if e.get('type')!='way' or t.get('highway') not in valid_types or t.get('access') in ('no','private','customers') or t.get('bicycle') in ('no','dismount') or t.get('motorroad')=='yes':continue
 if t.get('highway') in ('track','path') and t.get('bicycle') not in ('yes','designated','permissive'):continue
 ns=e.get('nodes',[])
 if len(ns)!=len(g):continue
 one=t.get('oneway:bicycle',t.get('oneway','no'))
 if t.get('junction')=='roundabout' and 'oneway' not in t:one='yes'
 factor={'primary':1.6,'primary_link':1.6,'secondary':1.3,'secondary_link':1.3,'service':1.2,'track':1.4,'path':1.3}.get(t['highway'],1.0)
 for i in range(len(ns)-1):
  a,b=ns[i:i+2];p1=(g[i]['lat'],g[i]['lon']);p2=(g[i+1]['lat'],g[i+1]['lon'])
  if not on_island(p1) or not on_island(p2):continue
  meters=dist(p1,p2)
  if meters<=0 or meters>2000:continue
  nodes[a]=p1;nodes[b]=p2
  if one not in ('-1','reverse'):edges[a].append((b,meters*factor,meters))
  if one not in ('yes','1','true'):edges[b].append((a,meters*factor,meters))
assert len(nodes)>200 and len(edges)>150,'Road graph insufficient'
# Use only the largest connected local road network.
undirected=collections.defaultdict(set)
for a,ls in edges.items():
 for b,_,_ in ls:undirected[a].add(b);undirected[b].add(a)
unseen=set(nodes);largest=set()
while unseen:
 seed=unseen.pop();component={seed};stack=[seed]
 while stack:
  for b in undirected[stack.pop()]:
   if b in unseen:unseen.remove(b);component.add(b);stack.append(b)
 if len(component)>len(largest):largest=component
assert len(largest)>200
nodes={k:v for k,v in nodes.items() if k in largest}
def near(p):return min(nodes,key=lambda n:dist(nodes[n],p))
# Named places where present; otherwise label a verified road junction by direction, not an invented village.
# The target seeds for missing names are only selectors, never the displayed coordinates.
def anchor(name,aliases,seed,alternate):
 matching=[(nm,p,pl) for nm,p,pl in places if any(x in nm for x in aliases) and dist(p,seed)<5500]
 if matching:
  nm,p,_=min(matching,key=lambda v:(0 if v[0] in aliases else 1,0 if v[2] in ('village','hamlet','neighbourhood') else 1,dist(v[1],seed)))
  n=near(p)
  if dist(nodes[n],p)<800:return {'name':name+' ('+nm+')' if nm!=name else name,'lat':nodes[n][0],'lon':nodes[n][1],'node':n,'source':'OSM named location snapped to connected road'}
 n=near(seed)
 return {'name':alternate,'lat':nodes[n][0],'lon':nodes[n][1],'node':n,'source':'verified OSM road junction; planned waypoint'}
# Clockwise/shore-first route including the western and eastern coasts and Dongdaeman.
stops=[
 anchor('단항',['단항','단항회센터'],(34.919,128.043),'섬 북부 단항 방면 출발 도로'),
 anchor('보천',['보천'],(34.893,127.98),'서북 해안도로 경유점'),
 anchor('신흥',['신흥','해바리'],(34.860,127.969),'서쪽 해안도로 경유점'),
 anchor('지족',['지족'],(34.837,128.001),'창선교 북단 방면 경유점'),
 anchor('당저',['당저'],(34.831,128.020),'남부 해안도로 경유점'),
 anchor('장포',['장포'],(34.833,128.046),'남동 해안도로 경유점'),
 anchor('적량',['적량'],(34.8603282,128.0594973),'적량 방면 동쪽 해안도로 경유점'),
 anchor('대벽·가인',['대벽','가인'],(34.905,128.065),'동북 해안도로 경유점'),
 anchor('동대만',['동대만','동대'],(34.887,128.031),'동대만 내측 경유점')
]
# remove consecutive duplicate snaps
stops=[st for i,st in enumerate(stops) if i==0 or st['node']!=stops[i-1]['node']]
assert len(set(s['node'] for s in stops))>=6,'Not enough distinct loop anchors'
stops.append({**stops[0],'name':stops[0]['name']+' 복귀'})
def dijkstra(a,b):
 queue=[(0,a)];cost={a:0};prev={}
 while queue:
  c,k=heapq.heappop(queue)
  if c!=cost[k]:continue
  if k==b:break
  for nxt,weight,meters in edges.get(k,[]):
   nv=c+weight
   if nv<cost.get(nxt,float('inf')):cost[nxt]=nv;prev[nxt]=(k,meters);heapq.heappush(queue,(nv,nxt))
 if b not in cost:return None
 path=[b];m=0
 while path[-1]!=a:
  parent,meter=prev[path[-1]];path.append(parent);m+=meter
 return path[::-1],m
path=[];total=0;segments=[]
for a,b in zip(stops,stops[1:]):
 result=dijkstra(a['node'],b['node'])
 assert result,'No connected bike-eligible mapped road segment: '+a['name']+' → '+b['name']
 ids,meters=result;path.extend(ids if not path else ids[1:]);total+=meters
 segments.append({'from':a['name'],'to':b['name'],'km':round(meters/1000,2)})
coords=[list(nodes[n]) for n in path]
assert path[0]==path[-1] and 20<=total/1000<=120 and max(p[0] for p in coords)-min(p[0] for p in coords)>.06 and max(p[1] for p in coords)-min(p[1] for p in coords)>.055,'Loop geometry coverage/length invalid'
# Document overlapping traversals instead of claiming a dedicated uninterrupted track.
undirected_edges=[tuple(sorted((a,b))) for a,b in zip(path,path[1:])]
repeated=1-len(set(undirected_edges))/max(1,len(undirected_edges))
assert repeated<.55,'Too much route overlap to be a credible island loop'
for a in stops:a.pop('node')
payload={'name':'길마루 추천 창선도 일주','waypoints':stops,'legs':segments,'source':'OpenStreetMap contributors, ODbL; planned connected road graph, not official or field-verified bicycle route. Western coast supported by Namhae county tourism guide and badaon 1024 road description.','sourceUrl':'https://www.openstreetmap.org/copyright','status':'planned_not_field_verified','geometry':{'points':coords,'segments':[len(coords)],'gaps':[],'mappedKm':round(total/1000,2)},'repeatedEdgeRatio':round(repeated,3),'assumedSpeedKmh':14}
(root/'changseon-bike-loop.json').write_text(json.dumps(payload,ensure_ascii=False,separators=(',',':')))
print('Changseon closed road loop:',round(total/1000,2),'km;',len(coords),'road vertices;',len(stops),'stops; overlap',round(repeated,3))
