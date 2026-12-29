"""Assa a neblina do horizonte na foto do céu do Não Pare (Poly Haven, CC0).
Assim o chão e a mata somem na mesma cor do céu sem desenhar nada a mais por quadro.
Uso: python3 ceu-neblina.py ceu.webp ceu-v2.webp
A cor é a da neblina do jogo (cena.fog.color) dividida por backgroundIntensity."""
import sys, numpy as np
from PIL import Image
a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.float32) / 255
lin = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
H = a.shape[0]; el = (0.5 - (np.arange(H) + .5) / H) * np.pi
y = 290 * np.tan(np.clip(el, -1.4, 1.4)); S = lambda p, q: (lambda t: t * t * (3 - 2 * t))(np.clip((y - p) / (q - p), 0, 1))
f = np.maximum(.9 * (1 - S(-8, 25)), .5 * (1 - S(22, 80)))[:, None, None]
o = lin * (1 - f) + np.array([.02, .023, .038], np.float32) / .42 * f
s = np.where(o <= .0031308, o * 12.92, 1.055 * np.clip(o, 0, 1) ** (1 / 2.4) - .055) * 255
s += np.random.RandomState(1).rand(*s.shape) - .5   # evita faixas no degradê
Image.fromarray(np.clip(s + .5, 0, 255).astype(np.uint8)).save(sys.argv[2], quality=94, method=6)
