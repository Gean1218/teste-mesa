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
let ambientePadrao, r, cena, cam, base, prato, sombra, anel;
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
  const s = await navigator.xr.requestSession('immersive-ar', {requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors', 'depth-sensing'], domOverlay: {root: ui.raiz}, depthSensing: {usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32', 'unsigned-short']}});
  let fonte = null, fixo = false, mesa = false, inicio = 0, alturas = [], pos = new T.Vector3(), fim = false, girando = null, ultimo = '', fontePonto = null, prender = false, preso = null, ancora = null, desvio = null, yawAncora = 0, geracao = 0, jaMudou = false, qual = 0, fixoEm = 0, provas = [], destino = null, chao = null;
  const diz = t => { if (t !== ultimo) ui.msg.textContent = ultimo = t; };
  const estado = () => { ui.botao.textContent = fixo ? 'Mudar de lugar' : mesa ? 'Colocar aqui' : 'É aqui mesmo'; };
  const toque = e => { if (e.target.closest('button') || !fixo) return; girando = inicioToque = e.clientX; };
  let inicioToque = 0;
  const move = e => { if (girando === null) return; if (inicioToque !== null) { if (Math.abs(e.clientX - inicioToque) < 14) return; inicioToque = null; girando = e.clientX; } base.rotation.y += (e.clientX - girando) * .01; girando = e.clientX; };
  const solta = () => girando = null;
  ui.raiz.addEventListener('pointerdown', toque); ui.raiz.addEventListener('pointermove', move); ui.raiz.addEventListener('pointerup', solta); ui.raiz.addEventListener('pointercancel', solta);
  const semToqueDuplo = e => e.preventDefault(); ui.raiz.addEventListener('beforexrselect', semToqueDuplo);
  ui.botao.hidden = true; const solta1 = () => { try { ancora?.delete(); } catch (e) {} ancora = null; desvio = null; preso = null; prender = false; geracao++; };
  // ao fixar, o quadro seguinte cria uma ancora: o ARCore passa a corrigir a posicao do prato junto com a da mesa
  const fixar = sim => { solta1(); fixo = sim; prender = sim; anel.visible = !fixo; alturas = []; provas = []; destino = null; estado(); diz(fixo ? ehFoto(url) ? 'Tamanho real. Olhe de frente e depois de cima.' : 'Prato em tamanho real. Ande em volta ou arraste para girar.' : 'Aponte para o lugar onde quer o prato.'); };
  ui.botao.onclick = () => { jaMudou = true; fixar(!fixo); fixoEm = performance.now(); };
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
    const cx = foto ? null : new T.Box3().setFromObject(prato).getSize(new T.Vector3()), d = ui.largura ? ui.largura : foto ? prato.userData.largura : Math.max(cx.x, cx.z); sombra.visible = !foto; sombra.scale.setScalar(d * 1.45); sombra.position.y = .001; anel.scale.setScalar(d * 1.12); anel.position.y = .002; anel.visible = true; base.scale.setScalar(1); 
  } catch (e) { if (!fim) await s.end().catch(() => {}); throw e; }
  const m = new T.Matrix4(), q = new T.Quaternion(), e3 = new T.Vector3(), cima = new T.Vector3(), olhoPos = new T.Vector3(), vistaDe = new T.Vector3(), am = new T.Matrix4(), alvo = new T.Vector3();
  const yawDe = x => Math.atan2(-x.elements[2], x.elements[0]), frente = new T.Vector3(), sai = new T.Vector3(), proj = new T.Matrix4(), queda = y => olhoPos.y - y;
  // Superficie na mira. qual: 3 = plano reconhecido, 2 = distancia medida (mesa lisa, vidro fosco, madeira sem desenho), 1 = estimativa
  function superficie(quadro, ref, v, t) {
    let plano = null, medida = null;
    for (const f of [fonte, fontePonto]) if (f) for (const h of quadro.getHitTestResults(f)) {
      const p = h.getPose(ref); if (!p) continue; m.fromArray(p.transform.matrix); m.decompose(pos, q, e3); cima.set(0, 1, 0).applyQuaternion(q); if (cima.y < .8 || queda(pos.y) < .08) continue;
      if (f === fontePonto) { if (!ehChao(queda(pos.y)) && !medida) medida = {pos: pos.clone(), qual: 2}; }
      else if (ehChao(queda(pos.y))) chao = pos.y; else if (!plano || pos.y > plano.pos.y) plano = {pos: pos.clone(), qual: 3, toque: h};
    }
    if (plano) return plano;
    // sensor de profundidade: 5 pontos em volta da mira precisam formar uma superficie deitada
    const vista = v.views[0]; let d = null; if (s.depthUsage === 'cpu-optimized') try { d = quadro.getDepthInformation(vista); } catch (e) {}
    if (d) {
      proj.fromArray(vista.projectionMatrix); m.fromArray(vista.transform.matrix); const ys = []; let centro = null;
      for (const [x, y] of [[.5, .5], [.42, .5], [.58, .5], [.5, .44], [.5, .56]]) { const z = d.getDepthInMeters(x, y); if (!(z > .12 && z < 4)) continue; const P = new T.Vector3((2 * x - 1 + proj.elements[8]) / proj.elements[0] * z, (1 - 2 * y + proj.elements[9]) / proj.elements[5] * z, -z).applyMatrix4(m); ys.push(P.y); centro ??= x === .5 && y === .5 ? P : null; }
      if (centro && ys.length === 5 && Math.max(...ys) - Math.min(...ys) < .05 + .03 * olhoPos.distanceTo(centro)) { centro.y = [...ys].sort((a, b) => a - b)[2]; if (ehChao(queda(centro.y))) chao = centro.y; else if (queda(centro.y) > .08) return {pos: centro, qual: 2}; }
    }
    if (medida) return medida;
    // nada para medir ainda: usa a altura comum de mesa (75 cm do chao, ou 45 cm abaixo do celular de quem esta sentado)
    if (t - inicio < 1200 || frente.y > -.12) return null; const y = chao !== null && queda(chao + .75) > .15 ? chao + .75 : olhoPos.y - .45, k = Math.min((y - olhoPos.y) / frente.y, 2.2);
    return {pos: olhoPos.clone().addScaledVector(frente, k).setY(y), qual: 1};
  }
  r.setAnimationLoop((t, quadro) => {
    if (!quadro || fim) return; const ref = r.xr.getReferenceSpace(), v = quadro.getViewerPose(ref);
    if (v && !v.emulatedPosition) {
      inicio ||= t; olhoPos.copy(v.transform.position); frente.set(0, 0, -1).applyQuaternion(q.copy(v.transform.orientation));
      const procura = !fixo || prender || qual < 3 && t - fixoEm < 30000, a = procura ? superficie(quadro, ref, v, t) : null;
      if (prender) {
        prender = false; preso = base.position.clone(); const n = geracao, guarda = x => { if (n !== geracao || fim) { try { x.delete(); } catch (e) {} } else ancora = x; };
        try { (a?.toque?.createAnchor && a.pos.distanceTo(preso) < .15 ? a.toque.createAnchor() : quadro.createAnchor?.(new XRRigidTransform({x: preso.x, y: preso.y, z: preso.z}), ref))?.then(guarda, () => {}); } catch (e) {}
      } else if (a && !fixo) {
        alturas.push(a.pos.y); if (alturas.length > 20) alturas.shift(); const y = [...alturas].sort((x, z) => x - z)[alturas.length >> 1]; e3.copy(a.pos).setY(y); mesa = true; qual = a.qual;
        if (!base.visible) { base.position.copy(e3); base.rotation.set(0, Math.atan2(olhoPos.x - e3.x, olhoPos.z - e3.z), 0); base.visible = true; } else base.position.lerp(e3, .35);
        ui.botao.hidden = false; estado(); anel.material.color.set('#ffffff');
        if (jaMudou) diz('Aponte para o lugar e toque em Colocar aqui.'); else { fixar(true); fixoEm = t; } // achou a mesa: a comida aparece e ja fica no lugar
      } else if (a && a.qual > qual) {
        // ja esta na mesa e chegou uma medida melhor: acerta a altura pela linha do olho, sem a comida sair do lugar na tela
        provas.push(a.pos.y); if (provas.length >= 8) { const y = provas.sort((x, z) => x - z)[4]; qual = a.qual; provas = []; const k = (y - olhoPos.y) / (base.position.y - olhoPos.y); if (Math.abs(y - base.position.y) > .008 && k > .4 && k < 2.5) destino = olhoPos.clone().add(sai.subVectors(base.position, olhoPos).multiplyScalar(k)); }
      }
      if (fixo && destino) { base.position.lerp(destino, .2); if (base.position.distanceTo(destino) < .002) { base.position.copy(destino); solta1(); prender = true; } else { try { ancora?.delete(); } catch (e) {} ancora = null; desvio = null; geracao++; } if (prender) destino = null; }
      if (!base.visible && t - inicio > 2500) diz('Incline o celular para baixo, na direção da mesa.');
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
