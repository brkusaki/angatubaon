"""Gera a textura da torcida (crowd01.png + crowd01_normal.png) para as arquibancadas do estadio.
Cada fileira de assentos do estadio e um retangulo de 1 m de altura; com as UVs reescaladas (ase_torcida.py),
a textura cobre 16 m de fileira: 2048x128 px, ~35 torcedores sentados, alguns em pe comemorando.
Uso: torcida.py <pasta media/textures/stadium>"""
import sys, random, math, cairocffi as cairo
from PIL import Image
W, H = 2048, 128
random.seed(7)
s = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
c = cairo.Context(s)
PELE = [(0.96, 0.80, 0.69), (0.89, 0.69, 0.55), (0.78, 0.57, 0.42), (0.62, 0.43, 0.30), (0.45, 0.30, 0.20), (0.33, 0.22, 0.15)]
CABELO = [(0.08, 0.06, 0.05), (0.2, 0.13, 0.08), (0.35, 0.24, 0.14), (0.6, 0.45, 0.25), (0.55, 0.55, 0.55)]
# camisas: muitas nas cores mais comuns de time (vermelho, branco, preto, verde, amarelo, azul) e algumas comuns
CAMISA = [(0.80, 0.08, 0.10), (0.92, 0.92, 0.92), (0.10, 0.10, 0.12), (0.05, 0.45, 0.20), (0.98, 0.82, 0.10),
          (0.10, 0.25, 0.70), (0.55, 0.55, 0.58), (0.95, 0.45, 0.10), (0.40, 0.12, 0.45), (0.30, 0.55, 0.85)]
ASSENTO = (0.16, 0.20, 0.30)

def ret(x, y, w, h, r):
    c.new_sub_path()
    c.arc(x + w - r, y + r, r, -math.pi / 2, 0); c.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    c.arc(x + r, y + h - r, r, math.pi / 2, math.pi); c.arc(x + r, y + r, r, math.pi, 1.5 * math.pi)
    c.close_path()

def cor(rgb, f=1.0, a=1.0):
    c.set_source_rgba(min(1, rgb[0] * f), min(1, rgb[1] * f), min(1, rgb[2] * f), a)

x = 6.0
while x < W - 30:
    larg = random.uniform(46, 56)
    cx = x + larg / 2
    # encosto da cadeira
    cor(ASSENTO); ret(cx - 26, 74, 52, 54, 6); c.fill()
    if random.random() < 0.08:  # cadeira vazia
        x += larg; continue
    em_pe = random.random() < 0.22
    sobe = -14 if em_pe else 0
    camisa = random.choice(CAMISA); pele = random.choice(PELE)
    larg_t = random.uniform(36, 46)
    topo_t = 66 + sobe + random.uniform(-3, 3)
    # tronco com sombra embaixo
    g = cairo.LinearGradient(0, topo_t, 0, H)
    g.add_color_stop_rgb(0, *camisa); g.add_color_stop_rgb(1, camisa[0] * .55, camisa[1] * .55, camisa[2] * .55)
    c.set_source(g); ret(cx - larg_t / 2, topo_t, larg_t, H - topo_t + 8, 12); c.fill()
    if random.random() < 0.25:  # faixa/listra ou cachecol
        cor(random.choice(CAMISA)); c.rectangle(cx - larg_t / 2, topo_t + 14, larg_t, 6); c.fill()
    # bracos levantados comemorando
    if em_pe and random.random() < 0.7:
        c.set_line_width(9); c.set_line_cap(cairo.LINE_CAP_ROUND)
        for lado in (-1, 1):
            ox = cx + lado * (larg_t / 2 - 4)
            mx = ox + lado * random.uniform(4, 12); my = random.uniform(8, 22)
            cor(camisa, .9); c.move_to(ox, topo_t + 8); c.line_to(mx, my + 14); c.stroke()
            cor(pele); c.arc(mx, my + 8, 6, 0, 2 * math.pi); c.fill()
    # pescoco e cabeca
    raio = random.uniform(12, 14.5)
    cy = topo_t - raio + 2
    cor(pele, .85); c.rectangle(cx - 5, cy + raio - 4, 10, 8); c.fill()
    cor(pele); c.arc(cx, cy, raio, 0, 2 * math.pi); c.fill()
    # cabelo ou bone
    if random.random() < 0.15:
        cor(random.choice(CAMISA)); c.arc(cx, cy - 1, raio + 1, math.pi, 2 * math.pi); c.fill()
        c.rectangle(cx - raio - 4, cy - 2, raio * 2 + 6, 4); c.fill()
    elif random.random() < 0.9:
        cor(random.choice(CABELO)); c.arc(cx, cy - 2, raio + 0.5, math.pi * 1.05, math.pi * 1.95); c.fill()
    # luz de cima (cabeca e ombros mais claros)
    c.set_source_rgba(1, 1, 1, .10); c.arc(cx - 3, cy - 4, raio * .6, 0, 2 * math.pi); c.fill()
    x += larg

s.write_to_png(sys.argv[1] + '/crowd01.png')
# normal map plano (a textura ja tem o sombreado desenhado)
Image.new('RGB', (W // 4, H // 4), (128, 128, 255)).save(sys.argv[1] + '/crowd01_normal.png')
print('ok', W, H)
