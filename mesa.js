// Coloca o prato na mesa em tamanho real (WebXR, Chrome no Android)
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
const LIMITE_CHAO = 1.05; // metros entre o celular e a superficie; acima disso deve ser o chao
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), cache = {}; // modelos comprimidos com Meshopt
const ehFoto = url => url.includes('.foto');
export const carregar = url => cache[url] ??= ehFoto(url) ? import('./foto.js?v=7').then(f => f.montar(url)) : loader.loadAsync(url).then(g => g.scene);
export const ehChao = queda => queda > LIMITE_CHAO;
let ambientePadrao, r, cena, cam, base, prato, sombra, anel, cm = '';
function preparar() {
  if (r) return;
  r = new T.WebGLRenderer({antialias: true, alpha: true});
  r.toneMapping = T.NoToneMapping; r.xr.enabled = true; r.xr.setReferenceSpaceType('local');
  cena = new T.Scene(); cam = new T.PerspectiveCamera();
  cena.environment = ambientePadrao = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture;
  base = new T.Group(); base.visible = false; cena.add(base);
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 18, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(.55, 'rgba(0,0,0,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  sombra = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({map: new T.CanvasTexture(c), transparent: true, depthWrite: false}));
  anel = new T.Mesh(new T.RingGeometry(.47, .5, 64).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({color: '#fff'})); base.add(sombra, anel);
}
// ui: {raiz, msg, botao}. Resolve quando a pessoa fecha.
export async function abrir(url, ui) {
  preparar();
  const s = await navigator.xr.requestSession('immersive-ar', {requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors', 'depth-sensing'], domOverlay: {root: ui.raiz}, depthSensing: {usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32', 'unsigned-short'], depthTypeRequest: ['raw', 'smooth']}});
  let fonte = null, fixo = false, mesa = false, inicio = 0, alturas = [], pos = new T.Vector3(), fim = false, girando = null, ultimo = '', fontePonto = null, prender = false, preso = null, ancora = null, desvio = null, yawAncora = 0, geracao = 0, jaMudou = false, provas = [], destino = null, chao = null, olho0 = new T.Vector3(), abaixo = null, perdido = 0, medido = false, presoEm = 0;
  const diz = t => { if (t !== ultimo) ui.msg.textContent = ultimo = t; };
  const estado = () => { ui.botao.textContent = fixo ? 'Mudar de lugar' : mesa ? 'Colocar aqui' : 'É aqui mesmo'; };
  // um dedo so gira a comida. Tamanho e lugar o cliente nao muda com os dedos
  let inicioToque = 0;
  const toque = e => { if (e.target.closest('button') || !fixo) return; girando = girando === null ? inicioToque = e.clientX : null; };
  const move = e => { if (girando === null) return; if (inicioToque !== null) { if (Math.abs(e.clientX - inicioToque) < 14) return; inicioToque = null; girando = e.clientX; } base.rotation.y += (e.clientX - girando) * .01; girando = e.clientX; };
  const solta = () => { girando = null; };
  const olhoAgora = new T.Vector3(), soltaAncora = () => { try { ancora?.delete(); } catch (e) {} ancora = null; desvio = null; geracao++; };
  ui.raiz.addEventListener('pointerdown', toque); ui.raiz.addEventListener('pointermove', move); ui.raiz.addEventListener('pointerup', solta); ui.raiz.addEventListener('pointercancel', solta);
  const semToqueDuplo = e => e.preventDefault(); ui.raiz.addEventListener('beforexrselect', semToqueDuplo);
  ui.botao.hidden = true; const solta1 = () => { soltaAncora(); preso = null; prender = false; try { abaixo?.cancel(); } catch (e) {} abaixo = null; };
  // ao fixar, o quadro seguinte cria uma ancora: o ARCore passa a corrigir a posicao do prato junto com a da mesa
  const fixar = sim => { solta1(); fixo = sim; prender = sim; anel.visible = !fixo; alturas = []; provas = []; destino = null; olho0.copy(olhoAgora); estado(); if (fixo) vigiar(); else medido = false; };
  // raio de cima para baixo no lugar da comida: continua medindo a mesa embaixo dela, para onde quer que a camera aponte
  const vigiar = () => { const n = geracao, p = base.position; try { s.requestHitTestSource({space: r.xr.getReferenceSpace(), entityTypes: ['plane'], offsetRay: new XRRay({x: p.x, y: p.y + .6, z: p.z, w: 1}, {x: 0, y: -1, z: 0, w: 0})}).then(f => { if (fixo && !fim && !abaixo) abaixo = f; else f.cancel(); }, () => {}); } catch (e) {} };
  ui.botao.onclick = () => { jaMudou = true; presoEm = performance.now(); fixar(!fixo); if (!fixo) { base.visible = false; ui.botao.hidden = true; diz('Aponte para o novo lugar na mesa.'); } };
  diz('Aponte para a mesa.');
  const pronto = new Promise(ok => s.addEventListener('end', () => { fim = true; r.setAnimationLoop(null); fonte?.cancel?.(); fontePonto?.cancel?.(); solta1(); ui.aoFechar?.(prato, cena); base.visible = false; for (const [n, f] of [['pointerdown', toque], ['pointermove', move], ['pointerup', solta], ['pointercancel', solta], ['beforexrselect', semToqueDuplo]]) ui.raiz.removeEventListener(n, f); ok(); }));
  try {
    await r.xr.setSession(s);
    const olho = await s.requestReferenceSpace('viewer');
    // planos sao firmes; pontos soltos so servem de reserva
    fonte = await s.requestHitTestSource({space: olho, entityTypes: ['plane']}).catch(() => s.requestHitTestSource({space: olho})); fontePonto = await s.requestHitTestSource({space: olho, entityTypes: ['point']}).catch(() => null);
    // ui.objeto, ui.ambiente e ui.largura sao opcionais (usados pelo laboratorio)
    if (ui.ambiente) cena.environment = await ui.ambiente(r); else cena.environment = ambientePadrao;
    const molde = ui.objeto ? await ui.objeto(r, cena) : await carregar(url), foto = ehFoto(url), novo = foto || ui.objeto ? molde : molde.clone(); if (prato) base.remove(prato); prato = novo; base.add(prato);
    const cx = foto ? null : new T.Box3().setFromObject(prato).getSize(new T.Vector3()), d = ui.largura ? ui.largura : foto ? prato.userData.largura : Math.max(cx.x, cx.z); sombra.visible = !foto; sombra.scale.setScalar(d * 1.45); sombra.position.y = .001; anel.scale.setScalar(d * 1.12); anel.position.y = .002; anel.visible = true; base.scale.setScalar(1); cm = String(Math.round(d * 100));
  } catch (e) { if (!fim) await s.end().catch(() => {}); throw e; }
  const m = new T.Matrix4(), q = new T.Quaternion(), e3 = new T.Vector3(), cima = new T.Vector3(), olhoPos = new T.Vector3(), vistaDe = new T.Vector3(), am = new T.Matrix4(), alvo = new T.Vector3();
  const yawDe = x => Math.atan2(-x.elements[2], x.elements[0]), frente = new T.Vector3(), sai = new T.Vector3(), proj = new T.Matrix4(), queda = y => olhoPos.y - y;
  // Altura da mesa pelo mapa de distancias inteiro, nao so pelo centro: um tampo liso quase nao da medida no meio, mas a borda e os
  // objetos em cima dele dao. Junta as alturas dos pedacos deitados em faixas de 1 cm, vistos de varias posicoes do celular
  const FX = 160, faixas = new Float32Array(FX), CX = 14, CY = 24, grade = Array.from({length: CX * CY}, () => new T.Vector3()), tem = new Uint8Array(CX * CY), lado = new T.Vector3(), desce = new T.Vector3(), passeio = []; let conta = 0;
  const pontoDe = (x, y, z, P) => P.set((2 * x - 1 + proj.elements[8]) / proj.elements[0] * z, (1 - 2 * y + proj.elements[9]) / proj.elements[5] * z, -z).applyMatrix4(m);
  function lerMapa(quadro, v) {
    if (s.depthUsage !== 'cpu-optimized' || conta++ % 3) return; const vista = v.views[0]; let d = null; try { d = quadro.getDepthInformation(vista); } catch (e) {} if (!d) return;
    proj.fromArray(vista.projectionMatrix); m.fromArray(vista.transform.matrix); for (let i = 0; i < FX; i++) faixas[i] *= .97;
    for (let j = 0; j < CY; j++) for (let i = 0; i < CX; i++) { const x = (i + .5) / CX, y = (j + .5) / CY, z = d.getDepthInMeters(x, y); if (tem[j * CX + i] = z > .15 && z < 2.5 ? 1 : 0) pontoDe(x, y, z, grade[j * CX + i]); }
    for (let j = 0; j < CY - 1; j++) for (let i = 0; i < CX - 1; i++) { const k = j * CX + i; if (!tem[k] || !tem[k + 1] || !tem[k + CX]) continue; const A = grade[k]; lado.subVectors(grade[k + 1], A); desce.subVectors(grade[k + CX], A); if (lado.lengthSq() > .04 || desce.lengthSq() > .09) continue; cima.crossVectors(lado, desce).normalize(); if (Math.abs(cima.y) < .93) continue; const f = Math.floor((A.y - chaoRef) * 100); if (f >= 0 && f < FX) faixas[f] += 1; }
    if (!passeio.length || passeio.at(-1).distanceTo(olhoPos) > .01) { passeio.push(olhoPos.clone()); if (passeio.length > 60) passeio.shift(); }
  }
  let chaoRef = 0; // zero das faixas: 1,3 m abaixo de onde a camera abriu
  function mesaDoMapa() {
    let b = -1, bv = 0; for (let i = 1; i < FX - 1; i++) { const y = chaoRef + (i + .5) / 100, d = queda(y); if (d < .08 || ehChao(d)) continue; const u = faixas[i - 1] + faixas[i] + faixas[i + 1]; if (u > bv) { bv = u; b = i; } } if (b < 0 || bv < 60) return null;
    let borda = 0; for (const [a, z] of [[b - 6, b - 3], [b + 3, b + 6]]) for (let i = Math.max(0, a); i <= Math.min(FX - 1, z); i++) borda += faixas[i]; if (borda > bv * .8) return null; // alturas espalhadas: ainda nao da para confiar
    if (Math.max(0, ...passeio.map(p => p.distanceTo(olhoPos))) < .05) return null; // precisa ver de mais de uma posicao
    const n = faixas[b - 1] + faixas[b] + faixas[b + 1]; return chaoRef + ((b - .5) * faixas[b - 1] + (b + .5) * faixas[b] + (b + 1.5) * faixas[b + 1]) / n / 100;
  }
  // Mesa na mira. qual: 3 = plano reconhecido pelo celular, 2 = altura medida pelo mapa. Sem medida nao mostra nada: nunca chuta
  function superficie(quadro, ref, v) {
    let plano = null, ponto = null;
    for (const f of [fonte, fontePonto]) if (f) for (const h of quadro.getHitTestResults(f)) {
      const p = h.getPose(ref); if (!p) continue; m.fromArray(p.transform.matrix); m.decompose(pos, q, e3); cima.set(0, 1, 0).applyQuaternion(q); if (cima.y < .9 && f === fonte || queda(pos.y) < .08 || ehChao(queda(pos.y))) continue;
      if (f === fontePonto) ponto ??= pos.clone(); else if (!plano || pos.y > plano.pos.y) plano = {pos: pos.clone(), qual: 3, toque: h};
    }
    if (plano) return plano; const y = mesaDoMapa(); if (y === null || frente.y > -.1) return null;
    const k = (y - olhoPos.y) / frente.y; if (!(k > .1 && k < 2.2)) return null; const P = olhoPos.clone().addScaledVector(frente, k);
    // o que a camera enxerga na mira tem que estar nessa altura; senao a mira esta na lateral, numa prateleira ou no chao
    if (ponto && Math.abs(ponto.y - y) > .05) return null; const vista = v.views[0]; let d = null; try { d = quadro.getDepthInformation(vista); } catch (e) {} if (d) { proj.fromArray(vista.projectionMatrix); m.fromArray(vista.transform.matrix); const z = d.getDepthInMeters(.5, .5); if (z > .15 && Math.abs(pontoDe(.5, .5, z, pos).y - y) > .06) return null; }
    return {pos: P, qual: 2};
  }
  function confirmada(a) { // a mesma altura varias vezes seguidas
    if (provas.length && provas[0].qual !== a.qual) provas = []; provas.push({y: a.pos.y, qual: a.qual}); if (provas.length > 12) provas.shift(); if (provas.length < (a.qual === 3 ? 6 : 12)) return null;
    const ys = provas.map(x => x.y).sort((x, z) => x - z); return ys.at(-1) - ys[0] < .012 ? ys[ys.length >> 1] : null;
  }
  const alturasBaixo = [];
  r.setAnimationLoop((t, quadro) => {
    if (!quadro || fim) return; const ref = r.xr.getReferenceSpace(), v = quadro.getViewerPose(ref);
    if (!v || v.emulatedPosition) { perdido ||= t; if (t - perdido > 400) { base.visible = false; diz('Perdi a mesa de vista. Aponte para ela de novo.'); } } // sem rastreio a comida andaria junto com o celular
    else {
      perdido = 0; olhoPos.copy(v.transform.position); olhoAgora.copy(olhoPos); if (!inicio) { inicio = t; chaoRef = olhoPos.y - 1.3; } frente.set(0, 0, -1).applyQuaternion(q.copy(v.transform.orientation)); if (fixo) base.visible = true;
      if (!fixo || !medido) lerMapa(quadro, v); const a = !fixo || prender ? superficie(quadro, ref, v) : null;
      if (prender) {
        prender = false; preso = base.position.clone(); const n = geracao, guarda = x => { if (n !== geracao || fim) { try { x.delete(); } catch (e) {} } else ancora = x; };
        try { (a?.toque?.createAnchor && a.pos.distanceTo(preso) < .15 ? a.toque.createAnchor() : quadro.createAnchor?.(new XRRigidTransform({x: preso.x, y: preso.y, z: preso.z}), ref))?.then(guarda, () => {}); } catch (e) {}
      } else if (!fixo) {
        const y = a ? confirmada(a) : (provas = [], null);
        if (y !== null) { // achou a mesa: a comida aparece ali, em tamanho real, e fica
          base.position.copy(a.pos).setY(y); if (!base.visible) base.rotation.set(0, Math.atan2(olhoPos.x - a.pos.x, olhoPos.z - a.pos.z), 0); base.visible = true; ui.botao.hidden = false; mesa = true;
          if (!jaMudou) { medido = a.qual === 3; presoEm = t; fixar(true); } else { estado(); diz('Aponte para o lugar e toque em Colocar aqui.'); }
        } else if (!base.visible) diz(frente.y > -.12 ? 'Aponte para a mesa.' : t - inicio > 7000 ? 'Esta mesa é lisa demais para o celular medir. Mostre a borda dela ou ponha o cardápio em cima.' : 'Procurando a mesa. Passe o celular devagar sobre ela.');
      } else if (abaixo && t - presoEm < 12000) {
        // nos primeiros segundos corrige a altura pela linha do olho de quando a comida foi colocada. Depois nao mexe mais
        let y = null; for (const h of quadro.getHitTestResults(abaixo)) { const p = h.getPose(ref)?.transform.position; if (p && !ehChao(olho0.y - p.y) && Math.abs(p.y - base.position.y) < .15 && (y === null || p.y > y)) y = p.y; }
        if (y !== null) { alturasBaixo.push(y); if (alturasBaixo.length > 20) { const o = [...alturasBaixo].sort((x, z) => x - z); alturasBaixo.length = 0; const c = o[10], k = (c - olho0.y) / (base.position.y - olho0.y); if (o.at(-1) - o[0] < .012) { medido = true; if (Math.abs(c - base.position.y) > .01 && k > .5 && k < 2) destino = olho0.clone().add(sai.subVectors(base.position, olho0).multiplyScalar(k)); } } }
      }
      if (fixo && destino) { soltaAncora(); base.position.lerp(destino, .25); if (base.position.distanceTo(destino) < .002) { base.position.copy(destino); destino = null; prender = true; } }
      if (fixo) diz(`Tamanho real: ${cm} cm de largura.`);
    }
    if (fixo && ancora && quadro.trackedAnchors?.has(ancora)) {
      const a = quadro.getPose(ancora.anchorSpace, r.xr.getReferenceSpace());
      if (a) { am.fromArray(a.transform.matrix); const yaw = yawDe(am);
        if (!desvio) { desvio = preso.clone().applyMatrix4(am.clone().invert()); yawAncora = yaw; }
        alvo.copy(desvio).applyMatrix4(am); if (base.position.distanceTo(alvo) > .25) base.position.copy(alvo); else base.position.lerp(alvo, .3);
        base.rotation.y += Math.atan2(Math.sin(yaw - yawAncora), Math.cos(yaw - yawAncora)); yawAncora = yaw; }
    }
    const p0 = quadro.getViewerPose(r.xr.getReferenceSpace())?.transform.position;
    if (p0 && base.visible && prato?.userData.olhar) { base.updateMatrixWorld(true); prato.userData.olhar(vistaDe.set(p0.x, p0.y, p0.z)); }
    r.render(cena, cam);
  });
  return pronto;
}
export const fechar = () => r?.xr.getSession()?.end();
