# Gera escudos (256x256) e uniformes (1024x1024, mesmo molde do jogo) da Liga Brasileira.
import math, io, sys
import cairocffi as cairo
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from times import TIMES, B, P

SA = '/home/claude/futebol/arte/saira-condensed-800-latin.ttf'
SY = '/home/claude/futebol/arte/syne-800-latin.ttf'
MOLDE = '/home/claude/futebol/web/data/databases/default/template_kit.png'
OURO = (240, 190, 40)

def c(rgb, a=1): return (rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, a)
def escuro(rgb): return sum(rgb) < 300
def contraste(rgb): return P if sum(rgb) > 450 else B

def caminho(ctx, forma, x, y, w, h):
    if forma == 'redondo':
        ctx.arc(x + w / 2, y + h / 2, min(w, h) / 2, 0, 2 * math.pi); return
    if forma == 'frances':
        ctx.move_to(x, y); ctx.line_to(x + w, y); ctx.line_to(x + w, y + h * .55)
        ctx.curve_to(x + w, y + h * .9, x + w * .6, y + h, x + w / 2, y + h)
        ctx.curve_to(x + w * .4, y + h, x, y + h * .9, x, y + h * .55); ctx.close_path(); return
    if forma == 'pontudo':
        ctx.move_to(x, y + h * .08); ctx.line_to(x + w / 2, y); ctx.line_to(x + w, y + h * .08)
        ctx.line_to(x + w, y + h * .5); ctx.curve_to(x + w, y + h * .78, x + w * .7, y + h * .9, x + w / 2, y + h)
        ctx.curve_to(x + w * .3, y + h * .9, x, y + h * .78, x, y + h * .5); ctx.close_path(); return
    # classico / estrela
    r = w * .08
    ctx.move_to(x + r, y); ctx.line_to(x + w - r, y); ctx.curve_to(x + w, y, x + w, y, x + w, y + r)
    ctx.line_to(x + w, y + h * .5); ctx.curve_to(x + w, y + h * .8, x + w * .62, y + h * .92, x + w / 2, y + h)
    ctx.curve_to(x + w * .38, y + h * .92, x, y + h * .8, x, y + h * .5); ctx.line_to(x, y + r)
    ctx.curve_to(x, y, x, y, x + r, y); ctx.close_path()

def padrao(ctx, t, x, y, w, h):
    # preenche o retângulo com o padrão da camisa do time
    cores, tipo = t['cores'], t['camisa']
    ctx.set_source_rgba(*c(cores[0])); ctx.rectangle(x, y, w, h); ctx.fill()
    if tipo in ('listras', 'tres'):
        n = 7; lw = w / n
        for i in range(n):
            cor = cores[i % len(cores)] if tipo == 'tres' else (cores[1] if i % 2 else cores[0])
            ctx.set_source_rgba(*c(cor)); ctx.rectangle(x + i * lw, y, lw + .5, h); ctx.fill()
    elif tipo in ('aros', 'aros_finos'):
        n = 8 if tipo == 'aros' else 14; lh = h / n
        for i in range(n):
            if i % 2:
                ctx.set_source_rgba(*c(cores[1])); ctx.rectangle(x, y + i * lh, w, lh + .5); ctx.fill()
    elif tipo == 'faixa':
        ctx.set_source_rgba(*c(cores[1])); ctx.rectangle(x, y + h * .38, w, h * .2); ctx.fill()
        if len(cores) > 2:
            ctx.set_source_rgba(*c(cores[2])); ctx.rectangle(x, y + h * .44, w, h * .08); ctx.fill()
    elif tipo == 'diagonal':
        ctx.set_source_rgba(*c(cores[1])); ctx.move_to(x, y + h * .1); ctx.line_to(x + w * .25, y)
        ctx.line_to(x + w, y + h * .75); ctx.line_to(x + w, y + h); ctx.line_to(x + w * .8, y + h); ctx.close_path(); ctx.fill()

def estrela(ctx, cx, cy, r, cor):
    ctx.move_to(cx, cy - r)
    for i in range(1, 10):
        a = -math.pi / 2 + i * math.pi / 5; rr = r if i % 2 == 0 else r * .42
        ctx.line_to(cx + rr * math.cos(a), cy + rr * math.sin(a))
    ctx.close_path(); ctx.set_source_rgba(*c(cor)); ctx.fill()

def bola(ctx, cx, cy, r, cor):
    # bola de futebol simples: círculo com pentágono central e gomos
    ctx.arc(cx, cy, r, 0, 2 * math.pi); ctx.set_source_rgba(*c(B)); ctx.fill_preserve()
    ctx.set_line_width(3); ctx.set_source_rgba(*c(P)); ctx.stroke()
    pts = [(cx + r * .38 * math.cos(-math.pi / 2 + i * 2 * math.pi / 5), cy + r * .38 * math.sin(-math.pi / 2 + i * 2 * math.pi / 5)) for i in range(5)]
    ctx.move_to(*pts[0]); [ctx.line_to(*p) for p in pts[1:]]; ctx.close_path(); ctx.set_source_rgba(*c(P)); ctx.fill()
    for px, py in pts:
        ctx.move_to(px, py); ctx.line_to(cx + (px - cx) * 2.6, cy + (py - cy) * 2.6); ctx.set_line_width(3); ctx.stroke()

def nome_anel(im, t, cx, cy, raio, k):
    # nome do time em volta do escudo redondo, letra por letra
    texto = t['nome'].upper()
    f = ImageFont.truetype(SA, int(26 * k))
    anel = (230, 230, 230)
    passo = 0.155
    ang0 = -math.pi / 2 - passo * (len(texto) - 1) / 2
    for i, ch in enumerate(texto):
        a = ang0 + i * passo
        letra = Image.new('RGBA', (int(40 * k), int(40 * k)), (0, 0, 0, 0))
        ImageDraw.Draw(letra).text((20 * k, 20 * k), ch, font=f, fill=anel, anchor='mm')
        letra = letra.rotate(-math.degrees(a + math.pi / 2), resample=Image.BICUBIC)
        px = cx + raio * math.cos(a); py = cy + raio * math.sin(a)
        im.alpha_composite(letra, (int(px - 20 * k), int(py - 20 * k)))

def escudo(t, tam=256):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, tam, tam); ctx = cairo.Context(s); k = tam / 256
    ctx.scale(k, k)
    forma = t['escudo']; topo = 30 if t['est'] else 12
    x, y, w, h = 38, topo, 180, 256 - topo - 10
    if forma == 'redondo': x, y, w, h = 28, topo + 2, 200, 200 if not t['est'] else 196
    cor1, cor2 = t['cores'][0], t['cores'][1]
    borda = cor2 if not (escuro(cor1) and escuro(cor2)) else B
    # contorno externo
    caminho(ctx, forma, x - 7, y - 7, w + 14, h + 14); ctx.set_source_rgba(*c(OURO if forma != 'redondo' else borda)); ctx.fill()
    caminho(ctx, forma, x, y, w, h); ctx.set_source_rgba(*c(P)); ctx.fill_preserve(); ctx.clip()
    if forma == 'redondo':
        anel = cor2 if cor1 == B else (P if cor2 == B and not escuro(cor1) else cor1)
        anel = P if cor1 != B and cor2 == B else anel
        ctx.set_source_rgba(*c(anel)); ctx.paint()
        caminho(ctx, 'redondo', x + 34, y + 34, w - 68, h - 68); ctx.clip(); padrao(ctx, t, x, y, w, h)
    else:
        padrao(ctx, t, x, y, w, h * .58)
        ctx.set_source_rgba(*c(cor1 if t['camisa'] != 'liso' or cor1 != B else cor2)); ctx.rectangle(x, y + h * .58, w, h)
        ctx.fill()
        ctx.set_source_rgba(*c(OURO)); ctx.rectangle(x, y + h * .56, w, h * .03); ctx.fill()
        if forma == 'estrela': estrela(ctx, x + w / 2, y + h * .3, 52, B)
        elif t['camisa'] == 'liso': bola(ctx, x + w / 2, y + h * .3, 40, contraste(cor1))
    ctx.reset_clip()
    caminho(ctx, forma, x, y, w, h); ctx.set_line_width(4); ctx.set_source_rgba(*c(P, .6)); ctx.stroke()
    n = t['est']
    for i in range(n):
        cx = 128 + (i - (n - 1) / 2) * 30; estrela(ctx, cx, 15 if n else 0, 12, OURO)
    buf = io.BytesIO(); s.write_to_png(buf); im = Image.open(buf).convert('RGBA')
    # iniciais
    d = ImageDraw.Draw(im); ini = t['ini']
    fs = int((64 if len(ini) <= 2 else 54) * k)
    f = ImageFont.truetype(SA, fs)
    if forma == 'redondo': pos = (128 * k, (y + h * .5) * k)
    else: pos = (128 * k, (y + h * .76) * k)
    fundo = cor1 if t['camisa'] != 'liso' or cor1 != B else cor2
    if forma == 'redondo': fundo = t['cores'][0]
    tc = contraste(fundo) if forma != 'redondo' else contraste(t['cores'][0])
    d.text(pos, ini, font=f, fill=tc + (255,), anchor='mm', stroke_width=max(2, int(3 * k)), stroke_fill=(contraste(tc) + (255,)))
    if forma == 'redondo' and tam >= 128: nome_anel(im, t, 128 * k, (y + h / 2) * k, (w / 2 - 17) * k, k)
    return im

# ---------- uniformes
molde = np.array(Image.open(MOLDE).convert('RGB')).astype(int)
usado = molde.sum(2) > 360  # áreas claras do molde (fora disso é o fundo com grade)
from scipy.ndimage import binary_fill_holes, binary_closing
usado = binary_fill_holes(binary_closing(usado, iterations=3))  # tapa os textos e linhas do molde
Y, X = np.mgrid[0:1024, 0:1024]
camisa = usado & (Y < 418)
calcao = usado & (Y >= 418) & (Y < 580)
meiao = usado & (Y >= 580)
tronco = camisa & (((X % 512) >= 108) & ((X % 512) <= 403)) & (Y >= 150)

def uniforme(t, fora=False):
    cores = list(t['cores'])
    cal, mei = t['calcao'], t['meiao']
    if fora:  # reserva: branco com detalhes na cor principal (ou principal se a camisa já é branca)
        if cores[0] == B: cores = [cores[1], B] + cores[2:]
        else: cores = [B, cores[0]] + cores[2:]
        cal = cores[1] if cores[0] == B else B; mei = cores[0]
        t = dict(t, cores=cores, camisa='faixa' if t['camisa'] in ('listras', 'tres', 'aros', 'aros_finos') else t['camisa'])
    s = cairo.ImageSurface(cairo.FORMAT_RGB24, 1024, 1024); ctx = cairo.Context(s)
    # camisa: padrão em cada metade (frente e costas)
    for x0 in (0, 512):
        padrao(ctx, t, x0, 0, 512, 418)
    buf = io.BytesIO(); s.write_to_png(buf); img = np.array(Image.open(buf).convert('RGB'))
    out = np.zeros((1024, 1024, 3), np.uint8)
    out[camisa] = img[camisa]
    out[calcao] = cal
    out[meiao] = mei
    # punhos e barra do meião
    faixa = meiao & (Y < 612); out[faixa] = cores[1] if cores[1] != mei else cores[0]
    im = Image.fromarray(out).convert('RGBA')
    # patrocínio AngatubaON e escudo no peito (frente)
    d = ImageDraw.Draw(im)
    base = tuple(int(v) for v in out[250, 256])
    cor = contraste(base)
    f = ImageFont.truetype(SY, 30)
    w1 = d.textlength('Angatuba', font=f)
    w2 = d.textlength('ON', font=f); x = 256 - (w1 + w2) / 2
    d.rounded_rectangle([x - 10, 230, x + w1 + w2 + 10, 274], 8, fill=(13, 13, 13, 235))
    d.text((x, 252), 'Angatuba', font=f, fill=(255, 255, 255), anchor='lm')
    d.text((x + w1, 252), 'ON', font=f, fill=(0, 208, 132), anchor='lm')
    esc = escudo(dict(t, cores=list(TIMES_ORIG[t['k']]['cores'])), 64)
    im.alpha_composite(esc, (300, 150))
    # número nas costas
    fn = ImageFont.truetype(SA, 150)
    d.text((768, 270), '10', font=fn, fill=cor + (255,), anchor='mm', stroke_width=3, stroke_fill=contraste(cor) + (255,))
    return im.convert('RGB')

TIMES_ORIG = {t['k']: t for t in TIMES}

if __name__ == '__main__':
    import os
    dest = sys.argv[1] if len(sys.argv) > 1 else '/tmp/liga'
    os.makedirs(dest, exist_ok=True)
    for t in TIMES:
        escudo(t).save(f"{dest}/{t['k']}_logo.png")
        uniforme(t).save(f"{dest}/{t['k']}_kit_01.png")
        uniforme(t, True).save(f"{dest}/{t['k']}_kit_02.png")
    # folha de conferência
    f = Image.new('RGBA', (10 * 140, 2 * 140), (60, 60, 60, 255))
    for i, t in enumerate(TIMES):
        e = Image.open(f"{dest}/{t['k']}_logo.png").resize((128, 128)); f.alpha_composite(e, ((i % 10) * 140 + 6, (i // 10) * 140 + 6))
    f.save('/tmp/escudos.png')
    g = Image.new('RGB', (5 * 260, 4 * 260), (40, 40, 40))
    for i, t in enumerate(TIMES):
        k = Image.open(f"{dest}/{t['k']}_kit_01.png").crop((0, 0, 1024, 800)).resize((256, 200)); g.paste(k, ((i % 5) * 260, (i // 5) * 260))
    g.save('/tmp/kits.png')
