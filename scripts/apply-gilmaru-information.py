from pathlib import Path
import hashlib
p=Path('oilpick-bicycle.html')
s=p.read_text()
print('BEFORE',hashlib.sha256(p.read_bytes()).hexdigest())
mark="const entrySection=new URLSearchParams(location.search).get('section');"
assert s.count(mark)==1
code=Path('scripts/gilmaru-information.js').read_text()
start='(()=>{\n"use strict";\nconst br='
if start in s:
    i=s.index(start)
    j=s.index(mark,i)
    s=s[:i]+s[j:]
s=s.replace(mark,code+'\n'+mark,1)
if 'gilmaru-information.css' not in s:
    s += '\n<link rel="stylesheet" href="./scripts/gilmaru-information.css">\n'
p.write_text(s)
print('AFTER',hashlib.sha256(p.read_bytes()).hexdigest())
