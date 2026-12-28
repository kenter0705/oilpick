from pathlib import Path
import subprocess
p=Path('oilpick-bicycle.html')
assert subprocess.check_output(['git','hash-object',str(p)],text=True).strip()=='a3f5b545a37c7a2e8f0263ca5f4384b11d01daea'
s=p.read_text()
old="querySelector('h1').textContent='남해 창선 자전거길'"
assert s.count(old)==1
s=s.replace(old,"querySelector('h1').textContent='길마루 자전거 길'")
old="fetch('./data/bicycle-kr-mask.json'"
assert s.count(old)==1
s=s.replace(old,"fetch('./data/bicycle-kr-mask.json?v=20261228-wide'")
css='''
/* Compact full-image home banner, no stretching or cropping. */
#hero[data-page="0"]{padding:12px!important;grid-template-columns:minmax(220px,30%) minmax(0,1fr)!important}
#hero[data-page="0"] .bike-art{height:clamp(200px,17vw,265px)!important;aspect-ratio:auto!important;display:flex!important;align-items:center;justify-content:center;isolation:isolate;background:#25483f}
#hero[data-page="0"] .bike-art::before{content:"";position:absolute;inset:-18px;background:url('./assets/changseon-samcheonpo-bridge.webp') center/cover no-repeat;filter:blur(18px);opacity:.55;z-index:-1}
#hero[data-page="0"] .bike-art img{position:relative!important;inset:auto!important;display:block;width:100%!important;height:100%!important;object-fit:contain!important;object-position:center!important}
@media(max-width:650px){#hero[data-page="0"]{grid-template-columns:minmax(0,1fr)!important;padding:10px!important}#hero[data-page="0"] .bike-art{height:auto!important;aspect-ratio:1829/860!important}#hero[data-page="0"] .bike-art img{position:absolute!important;inset:0!important}}
'''
i=s.rfind('</style>');assert i>0;s=s[:i]+css+s[i:]
p.write_text(s)
print("Compact banner applied")
