from pathlib import Path
import hashlib,re
p=Path('oilpick-bicycle.html')
s=p.read_text()
print('BEFORE',hashlib.sha256(p.read_bytes()).hexdigest())
assert 'gilmaru-information.js' not in s
s += '\n<link rel="stylesheet" href="./scripts/gilmaru-information.css">\n<script src="./scripts/gilmaru-information.js"></script>\n'
p.write_text(s)
print('AFTER',hashlib.sha256(p.read_bytes()).hexdigest())
