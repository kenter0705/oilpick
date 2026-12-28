from pathlib import Path
import hashlib
p=Path('oilpick-bicycle.html')
original=p.read_bytes()
assert hashlib.sha256(original).hexdigest()=='95e7401aa636d79307f00f82f8ab679363c85b9e434a640230f83940480b2c70','Unexpected source blob'
s=original.decode('utf-8')
assert 'gil-official-guide-style' in s and 'gil-course-three-column' in s
css='''<style id="gil-align-column-bottom">
@media(min-width:1001px){
#dashboard .g-subgrid{--gil-row-height:clamp(650px,45vw,840px);grid-template-rows:var(--gil-row-height)!important;align-items:stretch!important;row-gap:12px!important}
#dashboard .g-subgrid>.g-course-column,#dashboard .g-subgrid>.g-course-map-column,#dashboard .g-subgrid>#gDetail{display:flex!important;flex-direction:column;align-items:stretch;min-height:0!important;height:100%!important;max-height:none!important;box-sizing:border-box;overflow:hidden}
#dashboard .g-course-column>.g-list{flex:0 1 auto;min-height:0!important;max-height:240px!important;overflow:auto}
#dashboard .g-course-column>.g-map-column{display:flex!important;flex-direction:column;flex:1 1 0;min-height:0!important;height:auto!important;margin-top:10px!important}
#dashboard .g-subgrid>.g-course-column #gOverview,#dashboard .g-subgrid>.g-course-map-column #gRouteMap{flex:1 1 0;height:auto!important;max-height:none!important;min-height:0!important;width:100%}
#dashboard .g-subgrid>.g-course-column #gOverviewStatus,#dashboard .g-subgrid>.g-course-map-column #gRouteLink{height:32px!important;min-height:32px!important;max-height:32px!important;display:flex;align-items:center;flex:0 0 32px;margin:0;padding:3px 0;box-sizing:border-box;overflow:hidden}
#dashboard .g-subgrid>.g-course-map-column #gRouteLink{justify-content:space-between}
#dashboard .g-subgrid>.g-course-map-column #gRouteMap[hidden]{display:none!important}
#dashboard .g-subgrid>#gDetail>.gil-side-scroll{flex:1 1 0;min-height:0!important;height:auto!important;max-height:none!important;overflow-y:auto!important}
#dashboard .g-subgrid>#gDetail>#gLogTrip{flex:0 0 auto;align-self:flex-start;margin-top:8px}
#dashboard #gCoursePhotos{margin-top:12px!important}
}
</style>'''
assert 'gil-align-column-bottom' not in s
s+='\n'+css
p.write_bytes(s.encode('utf-8'))
print('BASE SHA256',hashlib.sha256(original).hexdigest())
print('NEW SHA256',hashlib.sha256(p.read_bytes()).hexdigest())
