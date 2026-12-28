from pathlib import Path
import subprocess
p=Path('oilpick-bicycle.html')
assert subprocess.check_output(['git','hash-object',str(p)],text=True).strip()=='a72ea09f3de02e8c13ac127ae6520c8d45819cbf'
s=p.read_text()
old="heroPhoto.src=i===0?'./assets/changseon-samcheonpo-bridge.webp'"
assert s.count(old)==1
s=s.replace(old,"heroPhoto.src=i===0?'./assets/changseon-bridge-panorama.webp'")
css='''
/* Approved landscape panorama: exact 2172:480 display ratio, no blur or distortion. */
#hero[data-page="0"] .bike-art{width:100%!important;height:auto!important;aspect-ratio:2172/480!important;background:none!important;overflow:hidden!important}
#hero[data-page="0"] .bike-art img{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;object-fit:contain!important;object-position:center!important}
#hero[data-page="0"] .bike-art::before,#hero[data-page="0"] .bike-art::after{display:none!important}
'''
i=s.rfind('</style>');assert i>0;s=s[:i]+css+s[i:]
p.write_text(s)
print('Panorama applied with native aspect ratio')
