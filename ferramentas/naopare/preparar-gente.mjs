/* Prepara as pessoas da beira da estrada do Não Pare.
   Fonte: github.com/kayquer/low-poly-characters-rigged-animated (CC0 1.0).
   Uso (pacotes numa pasta à parte, fora do projeto):
     npm i @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions sharp
     node preparar-gente.mjs <pasta models do repositório> <Jogos/assets/naopare/gente>
   O que faz para parecer mais gente e menos boneco: arredonda a malha,
   tira o branco dos olhos, envelhece a roupa, põe poeira de terra vermelha
   nas botas e na barra da calça. Fica só com 3 animações. Trocou o
   resultado? Mude o -v1 do nome (o celular guarda os assets em cache). */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { resample, prune, dedup, weld, quantize } from '@gltf-transform/functions';
import sharp from 'sharp';
import fs from 'node:fs';

const [ORIGEM, DESTINO] = process.argv.slice(2);
const QUEM = {
  'sitiante-v1': 'farmer_bento',
  'dona-lenco-v1': 'crowd_spectator_old_woman_headscarf',
  'lavrador-v1': 'crowd_worker_man_light_blue_shirt',
  'dona-coque-v1': 'crowd_spectator_old_woman_navy_blazer'
};
const CLIPES = ['parado', 'acenar', 'apontar'];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const soma = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vez = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const ponto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return vez(a, 1 / l); };

/* Malha: soldar por posição, alisar de leve (Taubin não encolhe) e recalcular
   as normais, mantendo quina viva onde o ângulo passa de 62°. Sem dividir os
   triângulos: no tamanho da tela não aparece e custaria 4x mais no celular. */
function arredondar(doc) {
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  for (const t of prim.listTargets()) t.dispose();
  doc.getRoot().listMeshes()[0].setWeights([]).setExtras({});
  const ler = nome => { const a = prim.getAttribute(nome); return Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, [])); };
  const P = ler('POSITION'), UV = ler('TEXCOORD_0'), J = ler('JOINTS_0'), W = ler('WEIGHTS_0');
  const ind = Array.from(prim.getIndices().getArray());
  const chave = new Map(), id = P.map(p => { const k = p.map(v => v.toFixed(4)).join(); if (!chave.has(k)) chave.set(k, chave.size); return chave.get(k); });
  let pos = []; P.forEach((p, i) => { pos[id[i]] = p.slice(); });
  const viz = pos.map(() => new Set());
  for (let t = 0; t < ind.length; t += 3) for (let e = 0; e < 3; e++) { const a = id[ind[t + e]], b = id[ind[t + (e + 1) % 3]]; viz[a].add(b); viz[b].add(a); }
  for (let it = 0; it < 4; it++) {
    const k = it % 2 ? -0.53 : 0.5;
    pos = pos.map((p, i) => {
      if (!viz[i].size) return p;
      let m = [0, 0, 0]; for (const j of viz[i]) m = soma(m, pos[j]);
      return soma(p, vez(sub(vez(m, 1 / viz[i].size), p), k));
    });
  }
  const verts = id.map((g, i) => ({ g, p: pos[g], uv: UV[i], j: J[i], w: W[i] }));
  const tri = [];
  for (let t = 0; t < ind.length; t += 3) tri.push([ind[t], ind[t + 1], ind[t + 2]]);
  const nFace = tri.map(([a, b, c]) => cruz(sub(verts[b].p, verts[a].p), sub(verts[c].p, verts[a].p)));
  const faces = new Map();
  tri.forEach((f, i) => f.forEach(v => { const g = verts[v].g; if (!faces.has(g)) faces.set(g, []); faces.get(g).push(i); }));
  const corte = Math.cos(62 * Math.PI / 180);
  const out = { p: [], n: [], uv: [], j: [], w: [] };
  tri.forEach((f, i) => {
    const eu = unit(nFace[i]);
    for (const v of f) {
      const V = verts[v];
      let n = [0, 0, 0];
      for (const q of faces.get(V.g)) if (ponto(unit(nFace[q]), eu) > corte) n = soma(n, nFace[q]);
      out.p.push(...V.p); out.n.push(...unit(n)); out.uv.push(...V.uv); out.j.push(...V.j); out.w.push(...V.w);
    }
  });
  const buf = doc.getRoot().listBuffers()[0];
  const acc = (tipo, arr) => doc.createAccessor().setType(tipo).setArray(arr).setBuffer(buf);
  prim.setAttribute('POSITION', acc('VEC3', new Float32Array(out.p)))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(out.n)))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(out.uv)))
    .setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(out.j)))
    .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(out.w)))
    .setIndices(null);
  return { pos: out.p, uv: out.uv };
}

/* Textura: a altura de cada pixel no corpo sai dos próprios triângulos, para
   a poeira ficar só embaixo. */
async function envelhecer(png, malha, semente) {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const L = info.width, A = info.height, alt = new Float32Array(L * A).fill(9);
  for (let t = 0; t < malha.uv.length / 2; t += 3) {
    const v = [0, 1, 2].map(k => ({ x: malha.uv[(t + k) * 2] * L, y: malha.uv[(t + k) * 2 + 1] * A, h: malha.pos[(t + k) * 3 + 1] }));
    const det = (v[1].y - v[2].y) * (v[0].x - v[2].x) + (v[2].x - v[1].x) * (v[0].y - v[2].y);
    if (Math.abs(det) < 1e-6) continue;
    for (let y = Math.max(0, Math.floor(Math.min(v[0].y, v[1].y, v[2].y))); y <= Math.min(A - 1, Math.max(v[0].y, v[1].y, v[2].y)); y++)
      for (let x = Math.max(0, Math.floor(Math.min(v[0].x, v[1].x, v[2].x))); x <= Math.min(L - 1, Math.max(v[0].x, v[1].x, v[2].x)); x++) {
        const a = ((v[1].y - v[2].y) * (x + 0.5 - v[2].x) + (v[2].x - v[1].x) * (y + 0.5 - v[2].y)) / det;
        const b = ((v[2].y - v[0].y) * (x + 0.5 - v[2].x) + (v[0].x - v[2].x) * (y + 0.5 - v[2].y)) / det;
        if (a < -0.05 || b < -0.05 || a + b > 1.05) continue;
        alt[y * L + x] = Math.min(alt[y * L + x], a * v[0].h + b * v[1].h + (1 - a - b) * v[2].h);
      }
  }
  let s = semente;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const grade = Array.from({ length: 33 * 65 }, rnd);
  const ruido = (x, y) => {
    const gx = x / 8, gy = y / 8, ix = gx | 0, iy = gy | 0, fx = gx - ix, fy = gy - iy, g = (a, b) => grade[b * 33 + a];
    return (g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx) * (1 - fy) + (g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx) * fy;
  };
  for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) {
    const i = (y * L + x) * 3;
    let c = [data[i], data[i + 1], data[i + 2]];
    // branco dos olhos (metade de baixo, onde fica o rosto) vira sombra de pele
    if (y >= A / 2 && Math.min(...c) > 185) c = [128, 108, 98];
    const lum = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
    const rosto = y >= A / 2;   // no rosto quase sem mancha, senão vira espinha
    const mancha = rosto ? 0.96 + ruido(x, y) * 0.07 : 0.82 + ruido(x, y) * 0.3, grao = rosto ? 0.98 + rnd() * 0.04 : 0.93 + rnd() * 0.14;
    c = c.map(v => (lum + (v - lum) * 0.82) * mancha * grao);
    const h = alt[y * L + x];
    if (h < 0.42 && !rosto) {
      const k = Math.min(1, (0.42 - h) / 0.34) * (0.2 + ruido(x, y) * 0.5);
      c = c.map((v, q) => v + ([112, 68, 48][q] - v) * Math.min(0.55, k));
    }
    for (let q = 0; q < 3; q++) data[i + q] = Math.max(0, Math.min(255, Math.round(c[q])));
  }
  return sharp(data, { raw: { width: L, height: A, channels: 3 } }).webp({ quality: 88 }).toBuffer();
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
let semente = 7;
for (const [nome, origem] of Object.entries(QUEM)) {
  const doc = await io.read(`${ORIGEM}/${origem}.glb`);
  for (const a of doc.getRoot().listAnimations()) if (!CLIPES.includes(a.getName())) {
    for (const c of a.listChannels()) c.dispose();
    for (const s of a.listSamplers()) s.dispose();
    a.dispose();
  }
  const malha = arredondar(doc);
  doc.createExtension(EXTTextureWebP).setRequired(true);
  for (const t of doc.getRoot().listTextures()) t.setImage(await envelhecer(t.getImage(), malha, semente += 101)).setMimeType('image/webp');
  await doc.transform(weld(), resample(), prune(), dedup(), quantize());
  await io.write(`${DESTINO}/${nome}.glb`, doc);
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  console.log(nome, Math.round(fs.statSync(`${DESTINO}/${nome}.glb`).size / 1024), 'KB', prim.getIndices().getCount() / 3, 'triângulos');
}
