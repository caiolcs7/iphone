#!/bin/sh
# monta index.html: gera o mapa e o embute na cena do caminho
cd "$(dirname "$0")" && python3 -I build_map.py >/dev/null && python3 -I -c "
s=open('index.src.html').read();m=open('assets/map.svg').read()
open('index.html','w').write(s.replace('{{MAP}}',m))"
