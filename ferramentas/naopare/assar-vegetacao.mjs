/* Assa a vegetação do Não Pare: modela em 3D (vegetacao.html), fotografa e
   grava os recortes em Jogos/assets/naopare/tex/.
   Copas largas e arbustos vêm do ez-tree (Daniel Greenheck, MIT); capim, cana
   e eucalipto são feitos aqui.
   Uso, numa pasta à parte: npm i three@0.187 sharp playwright, baixe o pacote
   @dgreenheck/ez-tree para ./ez-tree-pkg, copie os dois arquivos e
     CHROME=<chrome> node assar-vegetacao.mjs <pasta tex>
   Trocou o resultado? Mude o -v1 do nome (o celular guarda em cache). */
import { chromium } from 'playwright';
import sharp from 'sharp';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const DESTINO = process.argv[2], S = 3;   // S: fotografa 3x maior e reduz
const FOLHAS = {
  'capim-v1': { w: 1024, h: 512, itens: [['capim-alto', 11, {}], ['capim', 5, {}]] },
  'cana-v1': { w: 512, h: 512, itens: [['cana', 3, {}], ['cana', 8, {}]] },
  'eucalipto-v1': { w: 1024, h: 1024, itens: [['eucalipto', 4, {}], ['eucalipto', 21, {}]] },
  'seca-v1': { w: 512, h: 512, itens: [['Ash Medium', 5, { cor: 0xffffff, folhas: { count: 0 } }]] },
  'mata-v1': { w: 1024, h: 1024, linhas: 2, itens: [
    ['Oak Medium', 31, { cor: 0x8f9a70, corta: 0.27 }], ['Ash Medium', 77, { cor: 0x8a9468, corta: 0.27 }],
    ['Bush 1', 12, { cor: 0x8f9668 }], ['Bush 3', 40, { cor: 0x98945e }]] }
};
const serv = http.createServer((q, r) => { const f = path.join(process.cwd(), decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : 'text/javascript' }); fs.createReadStream(f).pipe(r); }).listen(4181);
const nav = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pag = await nav.newPage(); pag.on('pageerror', e => console.log('erro', e.message)); pag.on('console', m => m.type() === 'error' && console.log(m.text()));
await pag.goto('http://localhost:4181/vegetacao.html'); await pag.waitForFunction(() => window.pronto, null, { timeout: 60000 });
console.log((await pag.evaluate(() => presets)).join(', '));
for (const [nome, f] of Object.entries(FOLHAS)) {
  if (process.argv[3] && !nome.startsWith(process.argv[3])) continue;
  const lin = f.linhas || 1, cols = f.itens.length / lin, w = f.w / cols, h = f.h / lin, m = 6, partes = [];
  for (let i = 0; i < f.itens.length; i++) {
    const [tipo, sem, ex] = f.itens[i];
    const { png, larg, alt } = await pag.evaluate(a => fotografar(...a), [tipo, sem, (w - 2 * m) * S, (h - m) * S, ex]);
    console.log(nome, tipo, 'largura/altura', (larg / alt).toFixed(2));
    partes.push({ input: await sharp(Buffer.from(png.split(',')[1], 'base64')).resize(w - 2 * m, h - m, { kernel: 'lanczos3' }).toBuffer(), left: (i % cols) * w + m, top: Math.floor(i / cols) * h + m });
  }
  const { data } = await sharp({ create: { width: f.w, height: f.h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(partes).raw().toBuffer({ resolveWithObject: true });
  // cor vaza para o vazio em volta, para a borda não ficar com halo
  const N = f.w * f.h, cor = new Float32Array(N * 3), peso = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (data[i * 4 + 3] > 100) { peso[i] = 1; for (let q = 0; q < 3; q++) cor[i * 3 + q] = data[i * 4 + q]; }
  for (let volta = 0; volta < 14; volta++) {
    const novos = [];
    for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) { const i = y * f.w + x; if (peso[i]) continue; let n = 0, s = [0, 0, 0];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= f.w || Y >= f.h) continue; const j = Y * f.w + X; if (peso[j]) { n++; for (let q = 0; q < 3; q++) s[q] += cor[j * 3 + q]; } }
      if (n) novos.push([i, s.map(v => v / n)]); }
    for (const [i, s] of novos) { peso[i] = 1; for (let q = 0; q < 3; q++) cor[i * 3 + q] = s[q]; }
  }
  let md = [0, 0, 0], n = 0; for (let i = 0; i < N; i++) if (data[i * 4 + 3] > 100) { n++; for (let q = 0; q < 3; q++) md[q] += data[i * 4 + q]; }
  md = md.map(v => v / n);
  for (let i = 0; i < N; i++) for (let q = 0; q < 3; q++) data[i * 4 + q] = Math.round(peso[i] ? cor[i * 3 + q] : md[q]);
  const arq = `${DESTINO}/${nome}.webp`;
  await sharp(data, { raw: { width: f.w, height: f.h, channels: 4 } }).webp({ quality: 74, alphaQuality: 80, exact: true, effort: 6 }).toFile(arq);
  console.log(nome, Math.round(fs.statSync(arq).size / 1024), 'KB, cobertura', (n / N).toFixed(2), 'cor média', md.map(Math.round).join());
}
await nav.close(); serv.close();
