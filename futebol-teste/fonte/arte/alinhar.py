# Separa a gravação nas falas: escolhe, entre as pausas, as 42 que melhor batem com o tamanho de cada texto.
import numpy as np, wave, subprocess, sys, os
TEXTOS = ['Goooooool! Que golaço!','É gol! Bola no fundo da rede!','Goooool! Explode a torcida!','Gol! Não deu nem pro goleiro pensar!','Gol contra! Que azar!',
 'Na trave! Uhhh!','Por pouco! Passou raspando!','Falta marcada.','O juiz apita a falta.','Cartão amarelo!','Amarelo pra ele.','Cartão vermelho! Tá expulso!',
 'Impedimento!','Bandeira levantada, impedido.','É pênalti!','Escanteio.','Vai pra cobrança de escanteio.','Rola a bola! Começa o jogo!','Fim do primeiro tempo.',
 'Começa o segundo tempo!','Fim de jogo!','Acabou! Apita o árbitro!','Bola rolando de novo.','É do Mengão!','É do Verdão!','É do Furacão!','É do Flu!',
 'É do Tricolor Baiano!','É da Raposa!','É do Galo!','É do Peixe!','É do Coxa!','É do Massa Bruta!','É do Tricolor Paulista!','É do Fogão!','É do Leão da Barra!',
 'É do Timão!','É do Leão Caipira!','É do Gigante da Colina!','É do Imortal!','É do Colorado!','É do Leão Azul!','É do Chapecó!']
from cortar_nomes import NOMES
w = wave.open('bruto.wav'); sr = w.getframerate(); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768
f = sr // 100
e = np.array([np.sqrt(np.mean(a[i:i + f] ** 2)) for i in range(0, len(a) - f, f)]); db = 20 * np.log10(e + 1e-9)
quiet = db < -30
gaps = []; i = 0
while i < len(quiet):
    if quiet[i]:
        j = i
        while j < len(quiet) and quiet[j]: j += 1
        if j - i >= 12: gaps.append((i, j))
        i = j
    else: i += 1
# começo e fim da fala total
fala = np.where(~quiet)[0]; ini, fim = fala[0], fala[-1] + 1
gaps = [g for g in gaps if g[0] > ini and g[1] < fim]
n = len(TEXTOS); peso = np.array([len(t.replace(' ', '')) + 4 for t in TEXTOS], float)
k = sum((g[0] - (gaps[x - 1][1] if x else ini)) for x, g in enumerate(gaps)) * 0 + (fim - ini - sum(g[1] - g[0] for g in gaps) * 0.5) / peso.sum()
# DP: escolher n-1 pausas em ordem
G = len(gaps); pontos = [ini] + [ (g[0] + g[1]) // 2 for g in gaps] + [fim]
bonus = [0] + [min(g[1] - g[0], 40) for g in gaps] + [0]
INF = 1e18
custo = np.full((n + 1, G + 2), INF); vem = np.zeros((n + 1, G + 2), int); custo[0][0] = 0
for s in range(1, n + 1):
    for b in range(1, G + 2):
        if s < n and b == G + 1: continue
        if s == n and b != G + 1: continue
        esperado = peso[s - 1] * k
        for p in range(0, b):
            if custo[s - 1][p] >= INF: continue
            d = pontos[b] - pontos[p]
            c = custo[s - 1][p] + (d - esperado) ** 2 / esperado - (bonus[b] * 1.5 if b <= G else 0)
            if c < custo[s][b]: custo[s][b] = c; vem[s][b] = p
cortes = [G + 1]; s = n
while s > 0: cortes.append(vem[s][cortes[-1]]); s -= 1
cortes = cortes[::-1]
os.makedirs('falas', exist_ok=True)
for idx in range(n):
    p, b = cortes[idx], cortes[idx + 1]
    a0 = (gaps[p - 1][1] if p else ini) / 100 - 0.04
    b0 = (gaps[b - 1][0] if b <= G else fim) / 100 + 0.1
    print(f'{NOMES[idx]:18s} {a0:6.2f}-{b0:6.2f} ({b0-a0:4.2f}s, esperado {peso[idx]*k/100:4.2f}s)')
    subprocess.run(['ffmpeg','-y','-v','error','-ss',f'{max(0,a0):.3f}','-to',f'{b0:.3f}','-i','bruto.mp3','-af',f'afade=t=out:st={max(0,b0-a0-0.06):.3f}:d=0.06,volume=1.4','-ac','1','-b:a','80k',f'falas/{NOMES[idx]}.mp3'],check=True)
