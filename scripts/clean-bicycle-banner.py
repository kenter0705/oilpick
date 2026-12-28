from pathlib import Path
import subprocess
p=Path('oilpick-bicycle.html')
assert subprocess.check_output(['git','hash-object',str(p)],text=True).strip()=='62fded7d4a07dc51a1b792f294dd202bc61bc85d'
s=p.read_text()
old="i===0?'창선·삼천포대교 재현 이미지 · 실제 코스 정보는 아래에서 확인'"
assert s.count(old)==1
s=s.replace(old,"i===0?''")
i=s.rfind('</style>');assert i>0
s=s[:i]+'\n#hero[data-page="0"] .hero-title-panel small{display:none!important}\n'+s[i:]
p.write_text(s)
print('Removed home banner explanatory line; title, slogan, image unchanged')
