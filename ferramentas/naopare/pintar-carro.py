"""Repinta o carro do Não Pare por cima do modelo original (rashad-brahimli, CC BY 4.0).

Lê a malha despejada em JSON (despejar.mjs), descobre onde cada ponto da textura
fica no carro e pinta: vidro liso, tinta queimada de sol, ferrugem nas bordas,
poeira e barro de terra vermelha (mais atrás e perto das rodas) e sombra de fresta.
Uso: python3 pintar-carro.py carro.json baseColor.webp metallicRoughness.webp <saida>
Precisa: numpy scipy pillow trimesh embreex
"""
import json, sys
import numpy as np, trimesh
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom, distance_transform_edt
N = 1024
rs = np.random.RandomState(7)
malhas = json.load(open(sys.argv[1]))
le = lambda a: np.asarray(Image.open(a).convert('RGB').resize((N, N), Image.LANCZOS)).astype(np.float32) / 255
cor0, mr0 = le(sys.argv[2]), le(sys.argv[3])

# --- mapa: cada pixel da textura -> ponto e normal no carro ---
pos = np.zeros((N, N, 3), np.float32); nor = np.zeros((N, N, 3), np.float32); dono = np.full((N, N), -1, np.int16)
todos = []
for k, m in enumerate(malhas):
    M = np.array(m['m']).reshape(4, 4).T
    P = np.array(m['p']).reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]; Nn = np.array(m['n']).reshape(-1, 3) @ M[:3, :3].T
    U = np.array(m['u']).reshape(-1, 2) * N; I = np.array(m['i']).reshape(-1, 3)
    todos.append(trimesh.Trimesh(P, I, process=False))
    for t in I:
        a, b, c = U[t]; x0, y0 = np.floor(U[t].min(0)).astype(int); x1, y1 = np.ceil(U[t].max(0)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, N - 1), min(y1, N - 1)
        det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if x1 < x0 or y1 < y0 or abs(det) < 1e-9: continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        l0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / det; l1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / det; l2 = 1 - l0 - l1
        d = (l0 > -.02) & (l1 > -.02) & (l2 > -.02); yy, xx = Y[d].astype(int), X[d].astype(int); L = np.stack([l0[d], l1[d], l2[d]], 1)
        # duas faces no mesmo pedaço da textura: vale a mais alta (a que se vê)
        v = (dono[yy, xx] < 0) | ((L @ P[t])[:, 1] > pos[yy, xx, 1]); yy, xx, L = yy[v], xx[v], L[v]
        pos[yy, xx] = L @ P[t]; nor[yy, xx] = L @ Nn[t]; dono[yy, xx] = k
nor /= np.linalg.norm(nor, axis=2, keepdims=True) + 1e-9
usa = dono >= 0; print('textura usada', usa.mean().round(2))

# --- sombra de fresta (raios em todas as direções; o chão também tapa) ---
chao = trimesh.creation.box((8, .02, 10)); chao.apply_translation((0, -.02, 0))
cena = trimesh.util.concatenate(todos + [chao])
yy, xx = np.nonzero(usa[::2, ::2]); p, n = pos[::2, ::2][yy, xx], nor[::2, ::2][yy, xx]
RA = 48; soma = np.zeros(len(p))
for _ in range(RA):
    v = rs.normal(size=p.shape); v /= np.linalg.norm(v, axis=1, keepdims=True); v = v + n * 1.001; v /= np.linalg.norm(v, axis=1, keepdims=True)
    h = np.full(len(p), 9.0); loc, ir, _t = cena.ray.intersects_location(p + n * .004, v, multiple_hits=False)
    h[ir] = np.linalg.norm(loc - p[ir], axis=1); soma += np.clip(h / .55, 0, 1)
ao = np.ones((N // 2, N // 2), np.float32); ao[yy, xx] = soma / RA
def tapa(a, m):   # espalha para fora das ilhas
    i = distance_transform_edt(~m, return_distances=False, return_indices=True); return a[tuple(i)]
ao = zoom(gaussian_filter(tapa(ao, usa[::2, ::2]), .8), 2, order=1)

# --- ruído preso ao carro (não à textura), para não aparecer emenda ---
def ruido(esc, sem):
    r = np.random.RandomState(sem); g = r.rand(24, 24, 24); q = (pos * esc) % 24; i = np.floor(q).astype(int); f = q - i; f = f * f * (3 - 2 * f); o = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2]); o = o + w * g[(i[..., 0] + a) % 24, (i[..., 1] + b) % 24, (i[..., 2] + c) % 24]
    return o
fb = lambda e, s: ruido(e, s) * .5 + ruido(e * 2.1, s + 1) * .3 + ruido(e * 4.7, s + 2) * .2
S = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t[..., None]
C = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255

x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
lum = cor0.mean(2); lata = (cor0[..., 0] > cor0[..., 1] * 1.45) & (cor0[..., 0] > .2) & (dono == 0)
vidro = (dono == 0) & ~lata & (y > .80) & (mr0[..., 2] < .12) & (nor[..., 1] > -.3) & (z < .95)
lata = gaussian_filter(lata.astype(np.float32), .8); vidro = gaussian_filter(vidro.astype(np.float32), .8)
roda = dono > 0
g1, g2, g3 = fb(3, 1), fb(9, 5), fb(34, 9)

# base: tinta vermelha queimada de sol em cima; plástico e borracha no resto
sol = S(.5, .95, nor[..., 1])
fresta = 1 - S(.16, .34, lum / (gaussian_filter(lum, 14) + 1e-3) * .4)   # vincos das portas do original
tinta = mix(np.broadcast_to(C('#6e1512'), (N, N, 3)), C('#94483c'), sol * (.35 + .5 * g1)) * (.86 + .28 * g2)[..., None] * (1 - .75 * fresta)[..., None]
resto = np.clip(cor0 * .75, 0, 1) * (.8 + .4 * g2)[..., None]
cor = mix(resto, tinta, lata); rug = .72 + .2 * g2; rug = rug + ((.30 + .28 * sol + .16 * g2) - rug) * lata; met = np.where(roda & (lum > .32), .8, 0.0)
rug = np.where(roda & (lum > .32), .42, rug)
# ferrugem: bordas de baixo, vincos e manchas do original
fer = lata * np.clip(S(.60, .74, g1 * .55 + g2 * .45 + .16 * (1 - S(.3, .55, y)) + .10 * sol + .12 * fresta), 0, 1)
cor = mix(cor, mix(np.broadcast_to(C('#3a1c0f'), (N, N, 3)), C('#74401f'), g3), fer * .9); rug = rug + (.93 - rug) * fer
# vidro
cor = mix(cor, np.broadcast_to(C('#0b0e12'), (N, N, 3)), vidro); rug = rug * (1 - vidro) + .07 * vidro; met = met * (1 - vidro)
# poeira: sobe do chão, toma a traseira e assenta no que é deitado
tras = S(-1.35, -1.75, z) * S(-.15, -.6, nor[..., 2])
po = np.clip(S(1.02, .28, y) * .72 + tras * .34 + sol * .14, 0, 1) * (.45 + .85 * g1)
# vidro de trás: empoeirado, com o leque limpo do limpador
arco = np.hypot(x, (y - .90) * 1.64); limpo = S(.50, .47, arco) * S(.12, .15, arco) * (z < -1.0)
po = np.where(z < -1.0, np.maximum(po, vidro * (.42 + .3 * g2)) * (1 - .85 * limpo * vidro), po * (1 - .55 * vidro))
# barro atirado pelas rodas
bar = np.zeros((N, N))
for rz in (1.23, -1.16): bar = np.maximum(bar, S(.72, .30, np.hypot(z - rz + .12, y - .29)))
bar = bar * S(.50, .60, g2 * .5 + g3 * .5 + .12 * S(.6, .3, y)) * (np.abs(x) > .55)
terra = mix(np.broadcast_to(C('#6b3d2a'), (N, N, 3)), C('#93604a'), g2)
po = np.clip(po, 0, .88); cor = mix(cor, terra, po); rug = rug + (.96 - rug) * np.clip(po * 1.35, 0, 1); met = met * (1 - po)
cor = mix(cor, C('#4a2718') * (.8 + .4 * g3)[..., None], bar * .85); rug = rug + (.9 - rug) * bar
cor = cor * (.22 + .78 * ao ** 1.15)[..., None]
cor[~usa] = 0; i = distance_transform_edt(~usa, return_distances=False, return_indices=True); cor = cor[tuple(i)]; rug = rug[tuple(i)]; met = np.asarray(met)[tuple(i)]
sai = lambda a, n: Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{sys.argv[4]}/{n}.png')
sai(cor, 'cor'); sai(np.stack([np.ones((N, N)), rug, met], 2), 'mr'); sai(np.stack([ao, vidro, lata], 2), 'mascaras')
