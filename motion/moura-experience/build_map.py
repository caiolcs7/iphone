# Gera o mapa ilustrativo (determinístico) usado no filme. Não é cartografia real.
import math
W,H=3300,1900
def lcg(seed):
    s=seed
    while True:
        s=(s*1103515245+12345)%2**31; yield s/2**31
r=lcg(7)
minor=[]
# grade levemente inclinada
for i in range(-2,30):
    x0=i*110+next(r)*30; minor.append(f"M{x0:.0f} -50 L{x0+160:.0f} {H+50}")
for j in range(-2,22):
    y0=j*105+next(r)*30; minor.append(f"M-50 {y0:.0f} L{W+50} {y0-170:.0f}")
paths=[]
blocks=[]
for i in range(0,31):
    for j in range(0,19):
        if next(r)<.55:
            x=i*110+18+next(r)*20; y=j*105-i*6.3+20+next(r)*16
            blocks.append(f'<rect x="{x:.0f}" y="{y:.0f}" width="{60+next(r)*20:.0f}" height="{50+next(r)*18:.0f}" rx="4" transform="rotate(-3.5 {x:.0f} {y:.0f})"/>')
for d in minor: paths.append(f'<path d="{d}" class="st"/>')
main='M-40 600 C500 520 900 470 1300 540 S2100 470 3400 400'
frontin='M880 760 C1150 725 1450 700 1720 690 S2200 660 3400 620'
river='M2080 -40 C2010 300 2160 520 2050 800 S2120 1250 2010 1560'
route='M380 1300 L380 905 L1150 875 L1170 742 C1450 702 1600 694 1720 690'
park='M1380 960 L1720 930 L1760 1180 L1400 1210 Z'
mall='M1230 300 L1480 290 L1490 420 L1240 430 Z'
svg=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">
<rect width="{W}" height="{H}" fill="#121418"/>
<g fill="#181b21">{''.join(blocks)}</g><path d="{park}" fill="#17271d"/><path d="{mall}" fill="#1d2027"/>
<g fill="none" stroke="#22262e" stroke-width="7">{''.join(paths)}</g>
<path d="{river}" fill="none" stroke="#16263a" stroke-width="26" stroke-linecap="round"/>
<path d="{main}" fill="none" stroke="#323743" stroke-width="22" stroke-linecap="round"/>
<path d="{frontin}" fill="none" stroke="#2d323c" stroke-width="15" stroke-linecap="round"/>
<path d="M380 1300 L380 905 L1150 875 L1170 742" fill="none" stroke="#2a2e37" stroke-width="12"/>
<g font-family="Inter, sans-serif" font-size="30" fill="#6f7785" font-weight="500">
<text x="1445" y="1080" fill="#4f6b58">Área da Expo</text>
<text x="1210" y="700" transform="rotate(-4 1210 700)">R. Paulo de Frontin</text>
</g>
<path id="route" d="{route}" fill="none" stroke="#ff8a3d" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>
</svg>'''
open('assets/map.svg','w').write(svg)
import re
print(len(svg))
