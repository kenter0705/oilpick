from pathlib import Path
import hashlib, subprocess, re
p=Path('oilpick-bicycle.html')
original=p.read_bytes()
print('BASE SHA256',hashlib.sha256(original).hexdigest())
assert hashlib.sha256(original).hexdigest()=='81f6fd992b4fd08bae5107dd8d05c789fe2b7a55125716db1a9809e6906543a7', 'Unexpected source'
s=original.decode('utf-8')
old='#dashboard .gil-course-gallery{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}'
new='#dashboard .gil-course-gallery{display:grid;grid-template-columns:minmax(0,2.45fr) minmax(0,1fr);gap:10px;align-items:start}'
assert s.count(old)==1
s=s.replace(old,new,1)
old='#dashboard .gil-course-gallery img{width:100%;height:230px;object-fit:contain;display:block;background:#fff}'
new='#dashboard .gil-course-gallery figure>a{display:block;line-height:0}#dashboard .gil-course-gallery img{width:100%;height:auto!important;max-height:none!important;object-fit:contain;display:block;background:transparent}'
assert s.count(old)==1
s=s.replace(old,new,1)
old='#dashboard .gil-course-gallery img{height:auto;max-height:290px}'
new='#dashboard .gil-course-gallery img{height:auto;max-height:none}'
assert s.count(old)==1
s=s.replace(old,new,1)
p.write_bytes(s.encode('utf-8'))
print('NEW SHA256',hashlib.sha256(p.read_bytes()).hexdigest())
