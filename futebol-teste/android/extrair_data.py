#!/usr/bin/env python3
"""Reconstroi a pasta de dados do jogo (data/) a partir do pacote do navegador (gameplayfootball.data + o indice
que fica dentro de gameplayfootball.js). Assim o app Android usa exatamente os mesmos arquivos da versao web.
Uso: extrair_data.py <pasta futebol-teste> <pasta de saida> [game.zip]"""
import json, os, sys, zipfile
origem, saida = sys.argv[1], sys.argv[2]
js = open(os.path.join(origem, 'gameplayfootball.js'), encoding='utf-8', errors='replace').read()
ini = js.index('loadPackage(') + len('loadPackage(')
meta, _ = json.JSONDecoder().raw_decode(js[ini:])
dados = open(os.path.join(origem, 'gameplayfootball.data'), 'rb').read()
n = 0
for f in meta['files']:
    rel = f['filename'].split('/game/', 1)[1]
    dest = os.path.join(saida, rel)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, 'wb') as o: o.write(dados[int(f['start']):int(f['end'])])
    n += 1
print('arquivos extraidos:', n)
if len(sys.argv) > 3:
    with zipfile.ZipFile(sys.argv[3], 'w', zipfile.ZIP_DEFLATED, compresslevel=1) as z:
        for raiz, _, nomes in os.walk(saida):
            for nome in nomes:
                p = os.path.join(raiz, nome); z.write(p, os.path.relpath(p, saida))
    print('zip:', sys.argv[3], os.path.getsize(sys.argv[3]))
