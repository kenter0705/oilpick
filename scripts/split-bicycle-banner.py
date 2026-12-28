from pathlib import Path
import subprocess
p=Path('oilpick-bicycle.html')
assert subprocess.check_output(['git','hash-object',str(p)],text=True).strip()=='ae4d6de277dbd04e96edb09da5e9af96da94fd2e'
s=p.read_text()
old='<section id=hero><h1>'
assert s.count(old)==1
s=s.replace(old,'<section id=hero><div class="hero-title-panel"><h1>')
old='남해 창선 해안 · 승인 시안 이미지 일부</small><div class="bike-art">'
assert s.count(old)==1
s=s.replace(old,'남해 창선 해안 · 승인 시안 이미지 일부</small></div><div class="bike-art">')
css='''
/* Separate title card and image. Home only; other pages retain their own appearance. */
#hero .hero-title-panel{display:contents}
#hero[data-page="0"]{background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important;border-radius:0!important;grid-template-columns:minmax(0,30%) minmax(0,1fr)!important;grid-template-rows:auto!important;gap:12px!important;align-items:stretch!important;overflow:visible!important}
#hero[data-page="0"] .hero-title-panel{display:flex!important;flex-direction:column;justify-content:center;align-items:flex-start;grid-column:1;grid-row:1;min-width:0;box-sizing:border-box;padding:16px 18px;background:#204838;border:1px solid #204838;border-radius:10px;color:#fff}
#hero[data-page="0"] .hero-title-panel h1,#hero[data-page="0"] .hero-title-panel p,#hero[data-page="0"] .hero-title-panel small{align-self:auto!important;max-width:100%!important}
#hero[data-page="0"] .bike-art{grid-column:2;grid-row:1;align-self:center!important;background:transparent!important;border:0!important;box-shadow:none!important;padding:0!important;margin:0!important;border-radius:9px!important}
@media(max-width:650px){
 #hero[data-page="0"]{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto!important;gap:8px!important;padding:0!important}
 #hero[data-page="0"] .hero-title-panel{grid-column:1;grid-row:1;padding:12px 14px}
 #hero[data-page="0"] .bike-art{grid-column:1;grid-row:2}
}
'''
i=s.rfind('</style>');assert i>0;s=s[:i]+css+s[i:]
p.write_text(s)
print('Separated title panel and image: transparent outer container')
