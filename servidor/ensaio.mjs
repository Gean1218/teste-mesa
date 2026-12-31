// Ensaio: olha um prato de perto sem mudar nada nele. Roda pelo montar.yml com os campos "ensaio" e "prato"
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { baixar, subir } from './api.mjs';
import { posicionar } from './modelo.mjs';
import * as vistas from './vistas.mjs';

const pasta = process.env.PRATO; if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}$/.test(pasta ?? '')) throw new Error('Diga o prato: restaurante/prato');
const grade = async (fs, col, L) => sharp({ create: { width: col * L, height: Math.ceil(fs.length / col) * L, channels: 3, background: '#ebebeb' } }).composite(await Promise.all(fs.map(async (f, i) => ({ ...(f.px ? { input: Buffer.from(f.px), raw: { width: L, height: L, channels: 3 } } : { input: await sharp(f).rotate().resize(L, L, { fit: 'contain', background: '#222' }).toBuffer() }), left: (i % col) * L, top: Math.floor(i / col) * L })))).jpeg({ quality: 88 }).toBuffer();
const refs = []; for (const n of ['foto.jpg', 'ref-0.jpg', 'ref-1.jpg', 'ref-2.jpg', 'ref-3.jpg']) await baixar('brutos', `${pasta}/${n}`).then(x => refs.push(x), () => {});
for (const r of refs) { const m = await sharp(r).metadata(); console.log('referencia', m.width, m.height); }
if (refs.length) await subir('modelos', `${pasta}/ensaio-1.jpg`, await grade(refs, 3, 620), 'image/jpeg', '0');
const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(await baixar('brutos', `${pasta}/bruto.glb`)); posicionar(doc, { largura: .13 });
for (const t of doc.getRoot().listTextures()) console.log('textura', t.getSize(), t.getMimeType()); for (const p of doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())) console.log('triangulos', p.getIndices()?.getCount() / 3);
const m = await vistas.abrir(doc, 4096), L = 620;
await subir('modelos', `${pasta}/ensaio-2.jpg`, await grade(Array.from({ length: 6 }, (_, i) => vistas.foto(m, i * 30, 15, L)), 3, L), 'image/jpeg', '0');
await subir('modelos', `${pasta}/ensaio-3.jpg`, await grade(Array.from({ length: 6 }, (_, i) => vistas.foto(m, 180 + i * 30, 15, L)), 3, L), 'image/jpeg', '0');
await subir('modelos', `${pasta}/ensaio-4.jpg`, await grade([vistas.foto(m, 0, 89, L), vistas.foto(m, 0, 50, L), vistas.foto(m, 180, 50, L)], 3, L), 'image/jpeg', '0');
console.log('Ensaio pronto.');
