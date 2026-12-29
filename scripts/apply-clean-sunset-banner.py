from pathlib import Path
import re,hashlib
p=Path('oilpick-bicycle.html');raw=p.read_bytes()
assert hashlib.sha256(raw).hexdigest()=='39a7e616c0c6a590fa03a0886edcb78884b78ce61f952da120811d1a0d550b3e'
s=raw.decode('utf-8')
asset='./assets/gilmaru-sunset-cycling.webp'
s,n=re.subn(r'(<div class="bike-art"[^>]*>\s*<img[^>]*?src=")data:image/[^"]+(")',lambda m:m[1]+asset+m[2],s,count=1)
assert n==1,'original hero image'
s,n=re.subn(r"previousHeroPhoto=heroPhoto\?\.getAttribute\('src'\)", "previousHeroPhoto='"+asset+"'",s,count=1)
assert n==1
s,n=re.subn(r"previousHeroAlt=heroPhoto\?\.alt", "previousHeroAlt='남해 창선 해안의 석양과 자전거 풍경'",s,count=1)
assert n==1
s,n=re.subn(r"\$id\('hero'\)\.querySelector\('small'\)\.textContent=i===0\?[^;]+;", "$id('hero').querySelector('small').textContent='';",s,count=1)
assert n==1
s+='''
<script id="gil-clean-sunset-layout">
(()=>{const h=document.querySelector('#hero'),t=h?.querySelector('h1');if(!t)return;let box=t.parentElement;if(box===h){box=document.createElement('div');t.before(box);for(const el of [t,h.querySelector('p'),h.querySelector('small')])if(el)box.append(el)}box.classList.add('gil-clean-title')})();
</script>
<style>
#hero .gil-clean-title{display:contents}
#hero[data-page="1"]{display:grid!important;grid-template-columns:minmax(0,30fr) minmax(0,70fr)!important;grid-template-rows:auto!important;gap:12px!important;background:transparent!important;border:0!important;padding:0!important;box-shadow:none!important;min-height:0!important;align-items:stretch!important;overflow:visible!important}
#hero[data-page="1"]::before,#hero[data-page="1"]::after{display:none!important;content:none!important}
#hero[data-page="1"] .gil-clean-title{grid-column:1;grid-row:1;display:flex!important;flex-direction:column;justify-content:center;align-items:flex-start;box-sizing:border-box;gap:8px;background:#2d4538!important;border:1px solid #2d4538;border-radius:12px;padding:22px!important;min-width:0}
#hero[data-page="1"] .gil-clean-title h1{font-size:clamp(22px,2.4vw,42px)!important;color:white!important;align-self:auto!important;margin:0!important;line-height:1.2}
#hero[data-page="1"] .gil-clean-title p{color:#edf4ed!important;margin:0!important;font-size:clamp(12px,1.15vw,19px)!important;display:block!important}
#hero[data-page="1"] small{display:none!important}
#hero[data-page="1"] .bike-art{grid-column:2!important;grid-row:1!important;display:block!important;position:relative!important;width:100%!important;min-width:0;aspect-ratio:auto!important;height:auto!important;min-height:0!important;max-height:none!important;overflow:hidden!important;background:transparent!important;border:0!important;padding:0!important;box-shadow:none!important;border-radius:12px!important;align-self:center!important}
#hero[data-page="1"] .bike-art::before,#hero[data-page="1"] .bike-art::after{display:none!important;content:none!important}
#hero[data-page="1"] .bike-art img{position:static!important;display:block!important;width:100%!important;max-width:100%!important;height:auto!important;max-height:none!important;object-fit:contain!important;transform:none!important;margin:0!important;inset:auto!important}
@media(max-width:650px){#hero[data-page="1"]{grid-template-columns:1fr!important;grid-template-rows:auto auto!important;gap:7px!important}#hero[data-page="1"] .gil-clean-title{padding:12px!important}#hero[data-page="1"] .bike-art{grid-column:1!important;grid-row:2!important}}
</style>
'''
p.write_text(s,encoding='utf-8')
assert Path('assets/gilmaru-sunset-cycling.webp').is_file()
print('BANNER SHA256',hashlib.sha256(p.read_bytes()).hexdigest())
