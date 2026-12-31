// Deixa o modelo 3D pronto para realidade aumentada:
// em pé, no tamanho real, encostado na mesa e leve para abrir no celular.
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, meshopt, transformPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { KHRMaterialsClearcoat, KHRMaterialsSpecular } from '@gltf-transform/extensions';
import fs from 'node:fs/promises';
import * as cores from '../cores.js';
import { acharComida } from '../recorte.js';
import * as vistas from './vistas.mjs';
import { remendar } from './remendo.mjs';

// Até 80 mil triângulos e textura de 4096 px: os ingredientes ficam nítidos de perto.
// A malha sai comprimida com Meshopt e as texturas em WebP. O app abre esse formato
// no visor 3D, na câmera (WebXR, Android) e no Quick Look (iPhone, USDZ gerado na hora).
export const LIMITES = { textura: 4096, triangulos: 80000 };

const io = async () => {
  await MeshoptDecoder.ready;
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
};

const triangulos = doc => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())
  .reduce((n, p) => n + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0) / 3, 0);

// giros: lista de [eixo, graus], ex.: [['x', 90]], aplicada na ordem
export function quaternioDe(giros = []) {
  let q = [0, 0, 0, 1];
  for (const [eixo, graus] of giros) {
    const a = (graus * Math.PI) / 360, s = Math.sin(a), c = Math.cos(a);
    const g = eixo === 'x' ? [s, 0, 0, c] : eixo === 'y' ? [0, s, 0, c] : [0, 0, s, c];
    // g * q: o giro novo vale sobre o resultado dos anteriores
    const [x1, y1, z1, w1] = g, [x2, y2, z2, w2] = q;
    q = [w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2, w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2, w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2];
  }
  return q;
}

// largura: maior medida do prato vista de cima, em metros
export function posicionar(doc, { largura, giros = [] }) {
  const root = doc.getRoot(), cena = root.getDefaultScene() ?? root.listScenes()[0];
  if (!cena) throw new Error('O arquivo não tem nenhuma cena 3D.');
  const prato = doc.createNode('prato');
  for (const filho of cena.listChildren()) { cena.removeChild(filho); prato.addChild(filho); }
  cena.addChild(prato);
  prato.setRotation(quaternioDe(giros));
  const { min, max } = getBounds(cena), dx = max[0] - min[0], dz = max[2] - min[2];
  if (!(Math.max(dx, dz) > 0)) throw new Error('O modelo veio vazio.');
  const s = largura ? largura / Math.max(dx, dz) : 1;
  prato.setScale([s, s, s]);
  prato.setTranslation([-s * (min[0] + max[0]) / 2, -s * min[1], -s * (min[2] + max[2]) / 2]);
  const b = getBounds(cena);
  return { largura: Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]), altura: b.max[1] - b.min[1] };
}

// Espelha a metade boa do prato por cima da metade ruim.
// lado: 'z+' guarda a frente (z >= 0) e copia para trás; 'z-', 'x+' e 'x-' do mesmo jeito.
// Serve para prato quase simétrico (hambúrguer, bolo, pizza) com um lado que saiu mal no escaneamento.
export async function espelhar(doc, lado) {
  const eixo = lado[0] === 'x' ? 0 : 2, sinal = lado[1] === '-' ? -1 : 1;
  // Leva a malha para as coordenadas finais (já girada e no tamanho real) para espelhar no plano certo
  const comMalha = doc.getRoot().listNodes().filter(no => no.getMesh());
  for (const no of comMalha) {
    const m = no.getWorldMatrix();
    for (const prim of no.getMesh().listPrimitives()) transformPrimitive(prim, m);
    no.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  }
  for (const no of doc.getRoot().listNodes()) if (!no.getMesh()) no.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  for (const prim of doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())) {
    const ind = prim.getIndices(), pos = prim.getAttribute('POSITION');
    if (!ind || !pos) continue;
    const I = ind.getArray(), P = pos.getArray(), novo = new Map(), tri = [];
    const usar = v => { if (!novo.has(v)) novo.set(v, novo.size); return novo.get(v); };
    for (let t = 0; t < I.length; t += 3) {
      // guarda todo triângulo que encosta no lado bom; a parte que passa do meio é achatada no plano
      const c = Math.max(P[I[t] * 3 + eixo] * sinal, P[I[t + 1] * 3 + eixo] * sinal, P[I[t + 2] * 3 + eixo] * sinal);
      if (c >= 0) tri.push(usar(I[t]), usar(I[t + 1]), usar(I[t + 2]));
    }
    const n = novo.size, velhos = [...novo.keys()];
    for (const nome of prim.listSemantics()) {
      const a = prim.getAttribute(nome), k = a.getElementSize(), A = a.getArray(), B = new A.constructor(n * 2 * k);
      velhos.forEach((v, i) => { for (let j = 0; j < k; j++) { B[i * k + j] = A[v * k + j]; B[(i + n) * k + j] = A[v * k + j]; } });
      // a cópia vai para o outro lado: inverte a coordenada (posição, normal e tangente)
      if (['POSITION', 'NORMAL', 'TANGENT'].includes(nome)) for (let i = n; i < n * 2; i++) B[i * k + eixo] *= -1;
      // fecha a emenda: o que passou do meio encosta no plano, e a cópia encosta do outro lado
      if (nome === 'POSITION') for (let i = 0; i < n; i++) if (B[i * k + eixo] * sinal < 0) { B[i * k + eixo] = 0; B[(i + n) * k + eixo] = 0; }
      a.setArray(B);
    }
    const J = new Uint32Array(tri.length * 2);
    J.set(tri);
    for (let t = 0; t < tri.length; t += 3) { J[tri.length + t] = tri[t] + n; J[tri.length + t + 1] = tri[t + 2] + n; J[tri.length + t + 2] = tri[t + 1] + n; }
    ind.setArray(J);
  }
}

// O recorte arredonda o fundo e a comida parece flutuar. Corta esse biquinho para ela assentar na mesa
export function assentar(doc) {
  const prims = doc.getRoot().listNodes().filter(no => no.getMesh()).flatMap(no => { const m = no.getWorldMatrix(); return no.getMesh().listPrimitives().map(p => ({ a: p.getAttribute('POSITION'), m })); }), v = [], pts = [];
  for (const { a, m } of prims) for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); pts.push([0, 1, 2].map(k => m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k])); }
  let y0 = 1e9, y1 = -1e9; for (const p of pts) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } const h = y1 - y0;
  const larg = y => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const p of pts) if (p[1] <= y) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; if (p[2] < c) c = p[2]; if (p[2] > d) d = p[2]; } return b < a ? 0 : Math.min(b - a, d - c); }, total = larg(y1); let corte = 0;
  while (corte < .1 && larg(y0 + h * (corte + .005)) < total * .6) corte += .01; if (!corte) return 0;
  const yc = y0 + h * corte; let i = 0; for (const { a, m } of prims) for (let k = 0; k < a.getCount(); k++) { const p = pts[i++]; if (p[1] >= yc) continue; a.getElement(k, v); const dy = yc - p[1], s2 = m[4] ** 2 + m[5] ** 2 + m[6] ** 2; const q = [m[1], m[5], m[9]]; for (let j = 0; j < 3; j++) v[j] += q[j] * dy / s2; a.setElement(k, v); }
  return corte;
}

// semLuz: o escaneamento já traz a luz real "pintada" na textura. Sem isso o visor ilumina
// de novo por cima e o prato fica com cara de plástico ou massinha.
function materiais(doc, semLuz) {
  const unlit = semLuz ? doc.createExtension(KHRMaterialsUnlit).createUnlit() : null;
  for (const m of doc.getRoot().listMaterials()) {
    if (unlit) m.setExtension('KHR_materials_unlit', unlit);
    // Sem textura de metal, o padrão do glTF é "metal total" e o prato fica escuro
    if (!m.getMetallicRoughnessTexture() && m.getMetallicFactor() === 1) { m.setMetallicFactor(0); m.setRoughnessFactor(Math.max(m.getRoughnessFactor(), 0.85)); }
  }
}

export async function otimizar(doc, { triangulos: alvo = LIMITES.triangulos, textura = LIMITES.textura, comprimir = true, semLuz = false } = {}) {
  await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
  const antes = triangulos(doc);
  await doc.transform(dedup(), prune(), weld());
  // Começa com erro mínimo (0,1% do tamanho) e só aceita mais erro se não chegar no limite
  for (let erro = 0.001; triangulos(doc) > alvo * 1.05 && erro <= 0.032; erro *= 2)
    await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: alvo / triangulos(doc), error: erro }));
  // A cor fica em resolução cheia; relevo e rugosidade em metade, onde o olho não percebe a diferença
  await doc.transform(
    textureCompress({ encoder: sharp, slots: /^baseColor/, resize: [textura, textura], quality: 90, targetFormat: 'webp' }),
    textureCompress({ encoder: sharp, slots: /^(?!baseColor)/, resize: [textura / 2, textura / 2], quality: 85, targetFormat: 'webp' }),
    prune());
  materiais(doc, semLuz);
  if (comprimir) await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  return { antes: Math.round(antes), depois: Math.round(triangulos(doc)) };
}

const cru = async (img, lado) => { const s = sharp(img).rotate().ensureAlpha(); const { data, info } = await (lado ? s.resize(lado, lado, { fit: 'inside', withoutEnlargement: true }) : s).raw().toBuffer({ resolveWithObject: true }); return [data, info.width, info.height]; };

// Acha a comida na imagem sozinho (recorte.js). Sem o modelo de IA, usa a moldura
let ia = null;
async function achar(px, w, h) {
  try {
    ia ??= (async () => { const ort = await import('onnxruntime-web/wasm'); ort.env.wasm.numThreads = 1; return [ort, await ort.InferenceSession.create(await fs.readFile(new URL('../modelos/ia/u2netp.onnx', import.meta.url)), { executionProviders: ['wasm'] })]; })();
    const [ort, sessao] = await ia, r = await acharComida(ort, sessao, px, w, h); return r.ok ? r : null;
  } catch (e) { console.error('Recorte automático:', e.message); return null; }
}

// Aproxima a cor de cada ingrediente do modelo da cor real do prato
// visual: { imagens [Buffer] (a foto do restaurante ou quadros do próprio vídeo), forca 0 a 1, brilho 0 a 1 ou null (mede nas imagens) }
export async function colorir(doc, { imagens, forca = 1, brilho = null }) {
  const daFoto = [], brilhos = [], pontos = [], texturas = new Map();
  for (const img of imagens) { const [px, w, h] = await cru(img, 900), r = await achar(px, w, h); for (const v of cores.pontosDaFoto(px, w, h, r?.recorte, r?.m)) daFoto.push(v); brilhos.push(cores.brilhoDaFoto(px, w, h, r?.recorte)); }
  const alvo = cores.paleta(daFoto);
  for (const p of doc.getRoot().listMeshes().flatMap(m => m.listPrimitives())) {
    const t = p.getMaterial()?.getBaseColorTexture(), uv = p.getAttribute('TEXCOORD_0'), ind = p.getIndices(); if (!t || !uv) continue;
    if (!texturas.has(t)) texturas.set(t, new Uint8Array(256 * 256));
    cores.usoDaTextura(i => uv.getElement(i, []), ind ? ind.getArray() : Array.from({ length: uv.getCount() }, (_, i) => i), 256, texturas.get(t));
  }
  if (!texturas.size) throw new Error('O modelo não tem textura para colorir.');
  for (const [t, uso] of texturas) { const [d, W, H] = await cru(t.getImage(), 1024); for (const v of cores.pontosDaTextura(d, W, H, uso, 256)) pontos.push(v); }
  const comp = cores.comparar(cores.paleta(pontos), alvo), tabela = cores.tabela(comp, forca);
  for (const t of texturas.keys()) { const [d, W, H] = await cru(t.getImage()), o = cores.aplicar(d, tabela); t.setImage(await sharp(Buffer.from(o.buffer), { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 97 }).toBuffer()).setMimeType('image/webp').setURI(''); }
  return { ...cores.resumo(comp), brilho: brilho ?? Math.round(brilhos.reduce((x, y) => x + y, 0) / brilhos.length * 100) / 100 };
}

// Igual, mas olhando a comida montada como o cliente vê (por todos os lados), e conferindo o resultado: mede, corrige e mede de novo.
// Assim a parte de baixo, sobras da textura e pedaços escondidos não puxam a cor para o lado errado
export async function colorirVisto(doc, { imagens, forca = 1, brilho = null }) {
  const daFoto = [], brilhos = []; for (const img of imagens) { const [px, w, h] = await cru(img, 900), r = await achar(px, w, h); for (const v of cores.pontosDaFoto(px, w, h, r?.recorte, r?.m)) daFoto.push(v); brilhos.push(cores.brilhoDaFoto(px, w, h, r?.recorte)); }
  const alvo = cores.paleta(daFoto), texturas = [...new Set(doc.getRoot().listMaterials().map(m => m.getBaseColorTexture()).filter(Boolean))]; if (!texturas.length) throw new Error('O modelo não tem textura para colorir.');
  const medir = async () => { const m = await vistas.abrir(doc, 1024), p = []; for (let i = 0; i < 8; i++) { const { px, cheio, L } = vistas.foto(m, i * 45, 16, 200), q = new Uint8ClampedArray(L * L * 4); for (let o = 0; o < L * L; o++) { q[o * 4] = px[o * 3]; q[o * 4 + 1] = px[o * 3 + 1]; q[o * 4 + 2] = px[o * 3 + 2]; q[o * 4 + 3] = 255; } for (const v of cores.pontosDaTextura(q, L, L, cheio, L)) p.push(v); } return cores.paleta(p); };
  let primeiro = null, fim = null, melhor = 1e9; const antigas = texturas.map(t => t.getImage()), pixels = await Promise.all(antigas.map(i => cru(i)));
  for (let vez = 0; vez < 3; vez++) {
    const comp = cores.comparar(await medir(), alvo), d = cores.resumo(comp).distancia; primeiro ??= comp; if (d >= melhor * .97) break; melhor = d; fim = d; if (d < .8 || vez === 2) break;
    const t = cores.tabela(comp, vez ? forca * .8 : forca); for (const [i, x] of texturas.entries()) { pixels[i][0] = cores.aplicar(pixels[i][0], t); x.setImage(await sharp(Buffer.from(pixels[i][0].buffer), { raw: { width: pixels[i][1], height: pixels[i][2], channels: 4 } }).webp({ quality: 97 }).toBuffer()).setMimeType('image/webp').setURI(''); }
  }
  return { ...cores.resumo(primeiro), depois: fim, brilho: brilho ?? Math.round(brilhos.reduce((x, y) => x + y, 0) / brilhos.length * 100) / 100 };
}

// Brilho por ingrediente: a cor da foto fica intacta (emissiva) e a luz do ambiente entra só como reflexo
// leve: o vídeo já tem o brilho verdadeiro na textura. Verniz forte por cima vira um véu branco e deixa a carne cinza
async function envernizar(doc, brilho, leve = 1) {
  const f = cores.material(brilho); f.especular *= leve; f.verniz = Math.max(.001, f.verniz * leve);
  for (const m of doc.getRoot().listMaterials()) {
    const t = m.getBaseColorTexture(); if (!t) continue; const [d, W, H] = await cru(t.getImage(), 512);
    const mapa = doc.createTexture('brilho').setMimeType('image/webp').setImage(await sharp(Buffer.from(cores.mapaBrilho(d, W, H, brilho).buffer), { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 90, alphaQuality: 95 }).toBuffer());
    m.setExtension('KHR_materials_unlit', null); m.setBaseColorFactor([0, 0, 0, 1]).setEmissiveTexture(t).setEmissiveFactor([1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(1).setMetallicRoughnessTexture(mapa);
    m.setExtension('KHR_materials_specular', doc.createExtension(KHRMaterialsSpecular).createSpecular().setSpecularFactor(f.especular).setSpecularTexture(mapa));
    m.setExtension('KHR_materials_clearcoat', doc.createExtension(KHRMaterialsClearcoat).createClearcoat().setClearcoatFactor(f.verniz).setClearcoatTexture(mapa).setClearcoatRoughnessFactor(f.rugosidadeVerniz));
  }
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === 'KHR_materials_unlit') e.dispose();
}

// Lê o GLB bruto, posiciona, otimiza e devolve o GLB pronto
export async function preparar(bruto, opcoes = {}) {
  const leitor = await io(), doc = await leitor.readBinary(bruto);
  let medidas = opcoes.manterTamanho ? posicionar(doc, { giros: opcoes.giros }) : posicionar(doc, opcoes);
  let conserto = null;
  if (opcoes.espelhar) await espelhar(doc, opcoes.espelhar);
  // completa os lados e o topo que o vídeo não mostrou (remendo.mjs)
  else if (opcoes.consertar) try { conserto = await remendar(doc); } catch (e) { console.error('Remendo:', e); }
  if (opcoes.consertar) { assentar(doc); medidas = posicionar(doc, { largura: opcoes.largura }); }
  const analise = opcoes.visual?.imagens?.length ? await (opcoes.consertar !== undefined ? colorirVisto : colorir)(doc, opcoes.visual) : null;
  const folha = opcoes.folha ? await vistas.folha(await vistas.abrir(doc), opcoes.refs) : null, tri = await otimizar(doc, opcoes);
  let glb = await leitor.writeBinary(doc), iphone = null;
  // O visor do iPhone tem luz própria: ele recebe só a cor, sem o brilho
  if (analise) { iphone = glb; await envernizar(doc, analise.brilho, opcoes.consertar === undefined ? 1 : opcoes.visual.brilho == null ? .2 : .6); glb = await leitor.writeBinary(doc); }
  return { glb, iphone, medidas, triangulos: tri, analise, conserto, folha };
}
