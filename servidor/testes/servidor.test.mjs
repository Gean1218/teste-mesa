import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { preparar, quaternioDe } from '../modelo.mjs';
import { conferir } from '../video.mjs';
import * as kiri from '../motores/kiri.mjs';

const acai = fs.readFileSync(path.join(import.meta.dirname, '..', '..', 'modelos', 'originais', 'acai.glb'));

test('coloca o prato no tamanho real, centrado e encostado na mesa', async () => {
  const r = await preparar(acai, { largura: 0.26 });
  assert.ok(Math.abs(r.medidas.largura - 0.26) < 1e-4);
  const { MeshoptDecoder } = await import('meshoptimizer'); await MeshoptDecoder.ready;
  const doc = await new NodeIO().registerExtensions((await import('@gltf-transform/extensions')).ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder }).readBinary(r.glb);
  const { min, max } = getBounds(doc.getRoot().listScenes()[0]);
  assert.ok(Math.abs(min[1]) < 1e-4, 'fundo do prato na altura da mesa');
  assert.ok(Math.abs(min[0] + max[0]) < 1e-3 && Math.abs(min[2] + max[2]) < 1e-3, 'centrado');
  assert.ok(r.glb.length < acai.length / 2, 'ficou mais leve');
});

test('giro de 90° em X troca altura e profundidade', async () => {
  const q = quaternioDe([['x', 90]]);
  assert.ok(Math.abs(q[0] - Math.SQRT1_2) < 1e-9 && Math.abs(q[3] - Math.SQRT1_2) < 1e-9);
  assert.deepEqual(quaternioDe([['x', 180], ['x', 180]]).map(v => Math.round(Math.abs(v))), [0, 0, 0, 1]);
});

test('simplifica malha grande até o limite', async () => {
  const r = await preparar(acai, { largura: 0.2, triangulos: 5000 });
  assert.ok(r.triangulos.depois <= 5500, `ficou com ${r.triangulos.depois}`);
});

test('recusa vídeo curto ou de baixa resolução', () => {
  assert.match(conferir({ largura: 1920, altura: 1080, segundos: 5 }), /10 segundos/);
  assert.match(conferir({ largura: 640, altura: 360, segundos: 40 }), /1080p/);
  assert.equal(conferir({ largura: 1080, altura: 1920, segundos: 40 }), null);
});

test('KIRI: envia, acompanha e baixa o GLB do zip', async t => {
  process.env.KIRI_API_KEY = 'teste';
  const pedidos = [], original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; delete process.env.KIRI_API_KEY; });
  const zip = zipSync({ 'modelo/prato.glb': new Uint8Array(acai), 'modelo/leia.txt': new Uint8Array([65]) });
  globalThis.fetch = async (url, op = {}) => {
    pedidos.push({ url: String(url), op });
    // a API real responde code 200 (a documentação diz 0)
    const json = d => new Response(JSON.stringify({ code: 200, msg: 'success', ok: true, data: d }), { status: 200 });
    if (String(url).endsWith('/photo/video')) return json({ serialize: 'abc', calculateType: 1 });
    if (String(url).includes('getStatus')) return json({ serialize: 'abc', status: 2 });
    if (String(url).includes('getModelZip')) return json({ serialize: 'abc', modelUrl: 'https://arquivos.exemplo/abc.zip' });
    return new Response(zip, { status: 200 });
  };
  const video = path.join(import.meta.dirname, 'tmp.mp4'); fs.writeFileSync(video, 'x'); t.after(() => fs.rmSync(video));
  assert.equal(await kiri.enviar(video), 'abc');
  const corpo = pedidos[0].op.body;
  assert.equal(corpo.get('fileFormat'), 'glb'); assert.equal(corpo.get('isMask'), '1'); assert.equal(pedidos[0].op.headers.Authorization, 'Bearer teste');
  assert.deepEqual(await kiri.estado('abc'), { estado: 'pronto' });
  assert.equal((await kiri.baixar('abc')).length, acai.length);
});

test('KIRI: explica falta de crédito e falha da montagem', async t => {
  process.env.KIRI_API_KEY = 'teste';
  const original = globalThis.fetch; t.after(() => { globalThis.fetch = original; delete process.env.KIRI_API_KEY; });
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 403, ok: false }), { status: 403 });
  await assert.rejects(kiri.estado('abc'), /créditos/);
  globalThis.fetch = async () => new Response(JSON.stringify({ code: 0, ok: true, data: { status: 1 } }));
  assert.equal((await kiri.estado('abc')).estado, 'falhou');
  assert.throws(() => kiri.glbDoZip(zipSync({ 'a.obj': new Uint8Array([1]) })), /sem GLB/);
});

test('espelhar copia a metade boa e deixa o prato simétrico', async () => {
  const r = await preparar(acai, { largura: 0.2, espelhar: 'z+', comprimir: false });
  const doc = await new NodeIO().registerExtensions((await import('@gltf-transform/extensions')).ALL_EXTENSIONS).readBinary(r.glb);
  const { min, max } = getBounds(doc.getRoot().listScenes()[0]);
  assert.ok(Math.abs(min[2] + max[2]) < 1e-4, `frente e trás iguais: ${min[2]} / ${max[2]}`);
});

test('aproxima a cor de cada ingrediente da foto e cria a versão do iPhone', async () => {
  const sharp = (await import('sharp')).default, { FAMILIAS, corDe } = await import('../../cores.js'), pasta = path.join(import.meta.dirname, '..', '..', 'modelos');
  const burger = fs.readFileSync(path.join(pasta, 'laboratorio', 'cheeseburger-original.glb')), foto = await sharp(path.join(pasta, 'enviados', 'd0be093f0454.jpg')).modulate({ brightness: 1.15, hue: 12 }).jpeg().toBuffer();
  const r = await preparar(burger, { largura: 0.13, semLuz: true, visual: { imagens: [foto], forca: 1 } });
  assert.ok(r.analise.familias.includes('pão e massa') && r.analise.familias.includes('queijo e amarelo'));
  assert.ok(r.analise.parecido, 'a foto é do mesmo prato');
  assert.ok(r.analise.brilho >= .25 && r.analise.brilho <= .85); assert.ok(r.iphone.length > 1e5 && r.glb.length > r.iphone.length);
  assert.ok(Math.abs(r.medidas.largura - 0.13) < 1e-4, 'o tamanho não muda'); assert.equal(FAMILIAS.length, 8); assert.equal(corDe([1, 0, 0]).join(), '255,255,255');
});

test('força zero não muda a cor', async () => {
  const c = await import('../../cores.js'), px = new Uint8Array(400).map((_, i) => i % 4 === 3 ? 255 : (i * 53) % 256), p = c.paleta(c.pontosDaTextura(px, 10, 10)), o = c.aplicar(px, c.tabela(c.comparar(p, p), 0));
  for (let i = 0; i < px.length; i++) assert.ok(Math.abs(px[i] - o[i]) <= 2, `${px[i]} virou ${o[i]}`);
});

test('preto continua preto mesmo com foto bem mais clara', async () => {
  const c = await import('../../cores.js'), px = cor => Uint8Array.from({ length: 4000 }, (_, i) => [...cor[(i >> 2) % cor.length], 255][i % 4]);
  const m = px([[70, 41, 30], [176, 106, 52], [20, 18, 17]]), f = px([[92, 58, 44], [226, 192, 144], [200, 190, 180]]), p = x => c.paleta(c.pontosDaTextura(x, 50, 20));
  const o = c.aplicar(Uint8Array.from([20, 18, 17, 255]), c.tabela(c.comparar(p(m), p(f))));
  assert.ok(Math.max(...o.slice(0, 3)) < 36, `preto virou ${[...o]}`);
});
