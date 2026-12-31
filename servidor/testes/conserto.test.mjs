import test from 'node:test';
import assert from 'node:assert/strict';
import { Document } from '@gltf-transform/core';
import sharp from 'sharp';
import { remendar, ler, lados, borrao } from '../remendo.mjs';

// Cilindro com textura cheia de detalhe e, se pedido, uma faixa lisa (o lado que o video nao mostrou)
async function lata(borrao) {
  const L = 512, px = Buffer.alloc(L * L * 3); let s = 7; for (let i = 0; i < L * L; i++) { const x = i % L, liso = borrao && x > 200 && x < 300; s = s * 16807 % 2147483647; px.fill(liso ? 120 : s % 256, i * 3, i * 3 + 3); }
  const doc = new Document(), b = doc.createBuffer(), N = 72, P = [], U = [], I = [];
  for (let i = 0; i <= N; i++) for (const y of [0, .08]) { const a = i / N * 2 * Math.PI; P.push(Math.sin(a) * .05, y, Math.cos(a) * .05); U.push(i / N, y / .08); if (i < N && y === 0) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
  const t = doc.createTexture().setMimeType('image/png').setImage(await sharp(px, { raw: { width: L, height: L, channels: 3 } }).png().toBuffer());
  const p = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(b)).setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(U)).setBuffer(b)).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(I)).setBuffer(b)).setMaterial(doc.createMaterial().setBaseColorTexture(t));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(p))); return doc;
}
test('acha e completa o lado que saiu borrado', async () => {
  const doc = await lata(true), liso = async () => { const m = await ler(doc), p = lados(m, 1024), b = borrao(p, m.min, m.max); let n = 0, k = 0; for (let y = b.topo + 12; y < b.pe - 12; y += 4) for (let x = 0; x < p.W; x += 4) { let u = 255, v = 0; for (let c = -8; c <= 8; c++) { const g = p.cor[(y * p.W + (x + c + p.W) % p.W) * 3]; u = Math.min(u, g); v = Math.max(v, g); } k++; n += v - u < 20; } return n / k; }; // cor quase igual em volta = liso
  const antes = await liso(), r = await remendar(doc), depois = await liso(); assert.ok(r?.graus > 30, 'devia achar o borrao'); assert.ok(antes > .1 && depois < antes * .2, `ainda ha lado liso: ${antes} -> ${depois}`);
});
test('nao mexe em prato bom', async () => assert.equal((await remendar(await lata(false)))?.graus ?? 0, 0));
