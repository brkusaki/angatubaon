"""Grava as falas do Aprender que ainda não existem.

Voz: Kokoro v1.0 (Apache 2.0), af_heart no inglês e ef_dora no espanhol.
Uso, na raiz do repositório (precisa de node e ffmpeg):
  pip install kokoro-onnx soundfile
  baixe kokoro-v1.0.onnx e voices-v1.0.bin (página de releases do kokoro-onnx)
  python ferramentas/aprender-vozes/gerar.py CAMINHO/kokoro-v1.0.onnx CAMINHO/voices-v1.0.bin

Só grava texto novo. Para REGRAVAR uma fala, apague o .mp3 dela, rode de novo
e suba o CACHE_APR no service-worker.js (a URL não muda).
"""
import json, os, subprocess, sys, tempfile

VOZ = {'en': ('af_heart', 'en-us'), 'es': ('ef_dora', 'es-419')}
LISTAR = r'''
global.window = {};
for (const f of ['conteudo.js', 'conteudo-es.js']) (0, eval)(require('fs').readFileSync('Aprender/' + f, 'utf8'));
const s = {};
const junta = (l, c) => c.unidades.forEach(u => u.licoes.forEach(x => x.blocos.concat([{ exemplo: x.fraseFinal }]).forEach(b => {
  (b.palavras || []).forEach(p => s[l + '|' + p.en] = 1);
  if (b.exemplo) s[l + '|' + b.exemplo.en] = 1;
})));
junta('en', window.APRENDER_CONTEUDO); junta('es', window.APRENDER_CONTEUDO_ES);
console.log(JSON.stringify(Object.keys(s)));
'''

def codigo(texto):
    """Mesmo cálculo de _aprCodigo em Aprender/hub.js (FNV-1a, UTF-16)."""
    h, b = 2166136261, texto.encode('utf-16-le')
    for i in range(0, len(b), 2):
        h = ((h ^ (b[i] | b[i + 1] << 8)) * 16777619) & 0xFFFFFFFF
    return '%08x' % h

def salvar(wav, lingua, texto):
    destino = f'Aprender/audio/{lingua}/{codigo(texto)}.mp3'
    os.makedirs(os.path.dirname(destino), exist_ok=True)
    # Tira o silêncio das pontas e nivela o volume
    corta = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.04'
    filtro = f'{corta},areverse,{corta},areverse,loudnorm=I=-17:TP=-1.5:LRA=11,apad=pad_dur=0.08'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', filtro, '-ar', '24000', '-ac', '1', '-b:a', '40k', destino], check=True)

def main():
    itens = [x.split('|', 1) for x in json.loads(subprocess.check_output(['node', '-e', LISTAR]))]
    faltam = [(l, t) for l, t in itens if not os.path.exists(f'Aprender/audio/{l}/{codigo(t)}.mp3')]
    print(len(itens), 'falas,', len(faltam), 'para gravar')
    if not faltam: return
    import soundfile
    from kokoro_onnx import Kokoro
    k = Kokoro(sys.argv[1], sys.argv[2])
    with tempfile.TemporaryDirectory() as d:
        for l, t in faltam:
            a, sr = k.create(t, voice=VOZ[l][0], speed=0.9, lang=VOZ[l][1])
            soundfile.write(d + '/a.wav', a, sr)
            salvar(d + '/a.wav', l, t)
            print(l, t)

if __name__ == '__main__':
    main()
