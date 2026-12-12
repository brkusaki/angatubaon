"""Nas fileiras de assentos (material 30 "seats" do test.ase), cada repeticao da textura passa de 4 m para 16 m,
para a textura da torcida (2048 px) ter ~35 torcedores diferentes antes de repetir. Uso: ase_torcida.py <test.ase>"""
import re, sys
p = sys.argv[1]
t = open(p, encoding='latin-1').read()
partes = t.split('*GEOMOBJECT {')
n = 0
for i in range(1, len(partes)):
    if '*MATERIAL_REF 30' in partes[i]:
        partes[i] = re.sub(r'(\*MESH_TVERT \d+\t)(\S+)', lambda m: m.group(1) + '%.4f' % (float(m.group(2)) * 0.25), partes[i])
        n += 1
open(p, 'w', encoding='latin-1').write('*GEOMOBJECT {'.join(partes))
print('fileiras', n)
