/* Gera em Jogos/assets/naopare/: capela-v1.glb, cenario-v1.glb (lápide, cruz,
   cupinzeiro) e carro-v2.glb (o carro com a pintura de pintar-carro.py e as
   peças soltas). Uso, na pasta de trabalho com three@0.187, playwright, sharp,
   @gltf-transform/core, extensions e functions:
     CHROME=<chrome> node assar-modelos.mjs <pasta naopare> <pasta com cor.png e mr.png>
   Trocou o resultado? Suba o número no nome (o celular guarda em cache). */
import { chromium } from 'playwright'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { textureCompress, quantize, prune, dedup, mergeDocuments, unpartition } from '@gltf-transform/functions';
const [, , DEST, TINTA] = process.argv, io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const serv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = u === '/carro.glb' ? `${DEST}/carro-v1.glb` : path.join(process.cwd(), u); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': f.endsWith('.html') ? 'text/html' : f.endsWith('.glb') ? 'model/gltf-binary' : 'text/javascript' }); fs.createReadStream(f).pipe(r); }).listen(4182);
const nav = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pag = await nav.newPage();
pag.on('pageerror', e => console.log('erro', e.message)); await pag.goto('http://localhost:4182/modelos.html'); await pag.waitForFunction(() => window.pronto, null, { timeout: 60000 });
const pega = async (q, u) => { const r = await pag.evaluate(a => exportar(...a), [q, u]); console.log(q, r.tri, 'triângulos', r.sonda ? JSON.stringify(r.sonda) : ''); return io.readBinary(new Uint8Array(Buffer.from(r.b64, 'base64'))); };
const grava = async (d, n) => { await d.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 82 }), quantize(), unpartition()); await io.write(`${DEST}/${n}`, d); console.log(n, Math.round(fs.statSync(`${DEST}/${n}`).size / 1024), 'KB'); };
await grava(await pega('capela'), 'capela-v1.glb'); await grava(await pega('cenario'), 'cenario-v1.glb');
const carro = await io.read(`${DEST}/carro-v1.glb`), pec = await pega('pecas', '/carro.glb');
for (const t of carro.getRoot().listTextures()) { const q = /baseColor/.test(t.getName()) ? 'cor' : /metallic/.test(t.getName()) ? 'mr' : null; if (q) t.setImage(new Uint8Array(await sharp(`${TINTA}/${q}.png`).webp({ quality: q === 'cor' ? 86 : 80 }).toBuffer())).setMimeType('image/webp'); }
for (const m of carro.getRoot().listMaterials()) m.setRoughnessFactor(1).setMetallicFactor(1);
mergeDocuments(carro, pec); const cenas = carro.getRoot().listScenes(); for (const n of cenas[1].listChildren()) cenas[0].addChild(n); cenas[1].dispose();
await grava(carro, 'carro-v2.glb'); await nav.close(); serv.close();
