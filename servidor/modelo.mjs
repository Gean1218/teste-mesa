// Deixa o modelo 3D pronto para realidade aumentada:
// em pé, no tamanho real, encostado na mesa e leve para abrir no celular.
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRMaterialsUnlit } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, meshopt, transformPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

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

// Lê o GLB bruto, posiciona, otimiza e devolve o GLB pronto
export async function preparar(bruto, opcoes = {}) {
  const leitor = await io(), doc = await leitor.readBinary(bruto);
  const medidas = opcoes.manterTamanho ? posicionar(doc, { giros: opcoes.giros }) : posicionar(doc, opcoes);
  if (opcoes.espelhar) await espelhar(doc, opcoes.espelhar);
  const tri = await otimizar(doc, opcoes);
  const glb = await leitor.writeBinary(doc);
  return { glb, medidas, triangulos: tri };
}
