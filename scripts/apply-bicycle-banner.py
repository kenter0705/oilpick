from pathlib import Path
import subprocess, hashlib
p=Path("oilpick-bicycle.html")
assert subprocess.check_output(["git","hash-object",str(p)],text=True).strip()=="6cb2e0b118199c1f477b1a60dc24ccfed73a1c82", "Unexpected source; stop"
image=Path("assets/changseon-samcheonpo-bridge.webp")
assert subprocess.check_output(["git","hash-object",str(image)],text=True).strip()=="e8931ca4145fea7d4eeb1966fa7992e521a467c0"
s=p.read_text()
old="$id('hero').querySelector('small').textContent='남해 창선대교 승인 시안 · 실제 코스 정보는 아래에서 확인';"
assert s.count(old)==1
s=s.replace(old,"$id('hero').querySelector('small').textContent=i===0?'창선·삼천포대교 재현 이미지 · 실제 코스 정보는 아래에서 확인':'남해 창선대교 승인 시안 · 실제 코스 정보는 아래에서 확인';")
css="""
/* User-approved home banner: only nationwide cycling home, preserve other tabs. */
#hero[data-page="0"]{min-height:clamp(235px,27vw,380px)!important;overflow:hidden;box-sizing:border-box}
#hero[data-page="0"]::before{inset:0!important;background-image:url('./assets/changseon-samcheonpo-bridge.webp')!important;background-position:center 54%!important;background-size:cover!important;background-repeat:no-repeat!important}
#hero[data-page="0"]::after{background:linear-gradient(90deg,rgba(12,35,30,.78) 0%,rgba(12,35,30,.53) 25%,rgba(12,35,30,.15) 49%,transparent 75%)!important}
@media(max-width:650px){
  #hero[data-page="0"]{min-height:190px!important;padding:16px 14px!important}
  #hero[data-page="0"]::before{background-position:center!important}
  #hero[data-page="0"]::after{background:linear-gradient(90deg,rgba(12,35,30,.8),rgba(12,35,30,.45) 54%,transparent 100%)!important}
  #hero[data-page="0"] h1,#hero[data-page="0"] p{max-width:82%}
}
"""
i=s.rfind("</style>")
assert i>0
s=s[:i]+css+s[i:]
p.write_text(s)
print("Updated home banner only; SHA-256",hashlib.sha256(p.read_bytes()).hexdigest())
