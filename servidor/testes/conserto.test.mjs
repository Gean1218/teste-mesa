import test from 'node:test';
import assert from 'node:assert/strict';
import { Document } from '@gltf-transform/core';
import sharp from 'sharp';
import { consertar } from '../modelo.mjs';
import * as vistas from '../vistas.mjs';

// Cilindro com textura cheia de detalhe e, se pedido, uma faixa lisa (o lado que o video nao mostrou)
async function lata(borrao) {
  const L = 512, px = Buffer.alloc(L * L * 3); let s = 7; for (let i = 0; i < L * L; i++) { const x = i % L, liso = borrao && x > 200 && x < 300; s = s * 16807 % 2147483647; px.fill(liso ? 120 : s % 256, i * 3, i * 3 + 3); }
  const doc = new Document(), b = doc.createBuffer(), N = 72, P = [], U = [], I = [];
  for (let i = 0; i <= N; i++) for (const y of [0, .08]) { const a = i / N * 2 * Math.PI; P.push(Math.sin(a) * .05, y, Math.cos(a) * .05); U.push(i / N, y / .08); if (i < N && y === 0) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
  const t = doc.createTexture().setMimeType('image/png').setImage(await sharp(px, { raw: { width: L, height: L, channels: 3 } }).png().toBuffer());
  const p = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(P)).setBuffer(b)).setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(U)).setBuffer(b)).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(I)).setBuffer(b)).setMaterial(doc.createMaterial().setBaseColorTexture(t));
  doc.createScene().addChild(doc.createNode().setMesh(doc.createMesh().addPrimitive(p))); return doc;
}
test('acha e conserta o lado que saiu borrado', async () => {
  const doc = await lata(true), r = await consertar(doc, { largura: .1 }); assert.ok(r, 'devia achar o borrao');
  const d = vistas.detalhes(await vistas.abrir(doc)); assert.ok(Math.min(...d) > Math.max(...d) * .5, 'ainda ha lado liso');
});
test('nao mexe em prato bom', async () => assert.equal(await consertar(await lata(false), { largura: .1 }), null));
