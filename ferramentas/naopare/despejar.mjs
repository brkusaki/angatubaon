// node despejar.mjs modelo.glb saida.json : malhas (posição no espaço do modelo, uv, normal, índice) + textura de cor
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { dequantize } from '@gltf-transform/functions'; import fs from 'fs';
const d = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(process.argv[2]); await d.transform(dequantize());
const out = [];
for (const n of d.getRoot().listNodes()) { const m = n.getMesh(); if (!m) continue; const w = n.getSkin() ? [1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1] : n.getWorldMatrix();
  for (const p of m.listPrimitives()) { const g = k => Array.from(p.getAttribute(k).getArray()); out.push({ nome: n.getName(), m: w, p: g('POSITION'), u: g('TEXCOORD_0'), n: g('NORMAL'), i: Array.from(p.getIndices().getArray()), mat: p.getMaterial().getName() }); } }
fs.writeFileSync(process.argv[3], JSON.stringify(out));
