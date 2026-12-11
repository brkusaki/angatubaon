# Corta a narração gravada de uma vez (falas separadas por silêncio) em um arquivo por fala.
import subprocess, re, sys, os
NOMES = ['gol1','gol2','gol3','gol4','golcontra','trave1','trave2','falta1','falta2','amarelo1','amarelo2','vermelho',
         'impedimento1','impedimento2','penalti','escanteio1','escanteio2','inicio','fim1tempo','inicio2tempo','fim1','fim2','rolando',
         'mengao','verdao','furacao','flu','tricolorbaiano','raposa','galo','peixe','coxa','massabruta','tricolorpaulista','fogao',
         'leaobarra','timao','leaocaipira','colina','imortal','colorado','leaoazul','chapeverde']
src, dest = sys.argv[1], sys.argv[2]
os.makedirs(dest, exist_ok=True)
dur = float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',src],capture_output=True,text=True).stdout)
for limiar in (0.45, 0.38, 0.32, 0.28, 0.24, 0.2):
    log = subprocess.run(['ffmpeg','-i',src,'-af',f'silencedetect=noise=-38dB:d={limiar}','-f','null','-'],capture_output=True,text=True).stderr
    ini = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', log)]
    fim = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', log)]
    # trechos de fala = entre o fim de um silêncio e o começo do próximo
    falas = []; t0 = 0.0
    for s, e in zip(ini, fim + [dur]):
        if s - t0 > 0.15: falas.append((t0, s))
        t0 = e
    if dur - t0 > 0.15: falas.append((t0, dur))
    print(limiar, len(falas))
    if len(falas) == len(NOMES): break
else:
    sys.exit('não deu para separar em %d falas' % len(NOMES))
for nome, (a, b) in zip(NOMES, falas):
    a = max(0, a - 0.05); b = min(dur, b + 0.12)
    subprocess.run(['ffmpeg','-y','-v','error','-ss',f'{a:.3f}','-to',f'{b:.3f}','-i',src,'-af','loudnorm=I=-15:TP=-1.5,afade=t=out:st=%.3f:d=0.08' % max(0,b-a-0.08),'-ac','1','-b:a','80k',f'{dest}/{nome}.mp3'],check=True)
print('ok', len(falas))
