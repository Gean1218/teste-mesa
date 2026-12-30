// Coloca o prato na mesa em tamanho real (WebXR, Chrome no Android)
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
const LIMITE_CHAO = 0.85; // metros entre o celular e a superficie; acima disso deve ser o chao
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
  const s = await navigator.xr.requestSession('immersive-ar', {requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors'], domOverlay: {root: ui.raiz}});
  let fonte = null, fixo = false, mesa = false, inicio = 0, alturas = [], pos = new T.Vector3(), fim = false, girando = null, ultimo = '', fontePonto = null, prender = false, preso = null, ancora = null, desvio = null, yawAncora = 0, geracao = 0, jaMudou = false, estavel = 0, antes = 0;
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
  const fixar = sim => { solta1(); fixo = sim; prender = sim; anel.visible = !fixo; alturas = []; estavel = 0; estado(); diz(fixo ? ehFoto(url) ? 'Tamanho real. Olhe de frente e depois de cima.' : 'Prato em tamanho real. Ande em volta ou arraste para girar.' : 'Aponte para o lugar onde quer o prato.'); };
  ui.botao.onclick = () => { jaMudou = true; fixar(!fixo); };
  diz('Mova o celular devagar sobre a mesa.');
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
  const yawDe = x => Math.atan2(-x.elements[2], x.elements[0]);
  r.setAnimationLoop((t, quadro) => {
    if (!quadro || fim) return; inicio ||= t; const dt = Math.min(.1, (t - antes) / 1000); antes = t;
    if ((!fixo || prender) && fonte) {
      const ref = r.xr.getReferenceSpace(), v = quadro.getViewerPose(ref); let melhor = null, toqueMesa = null, firme = false;
      if (v) { olhoPos.set(v.transform.position.x, v.transform.position.y, v.transform.position.z);
        // fica com a superficie deitada mais alta: a mesa esta sempre acima do chao
        for (const f of [fonte, fontePonto]) if (f && !melhor) for (const h of quadro.getHitTestResults(f)) { const p = h.getPose(ref); if (!p) continue; m.fromArray(p.transform.matrix); m.decompose(pos, q, e3); cima.set(0, 1, 0).applyQuaternion(q); if (cima.y < .8 || olhoPos.y - pos.y < .08) continue; if (!melhor || pos.y > melhor.y) { melhor = pos.clone(); toqueMesa = h; firme = f === fonte; } } }
      if (prender) {
        prender = false; preso = base.position.clone(); const n = geracao;
        const guarda = a => { if (n !== geracao || fim) { try { a.delete(); } catch (e) {} } else ancora = a; };
        const solto = () => quadro.createAnchor?.(new XRRigidTransform({x: preso.x, y: preso.y, z: preso.z}), ref);
        try { (toqueMesa?.createAnchor && firme && melhor.distanceTo(preso) < .15 ? toqueMesa.createAnchor() : solto())?.then(guarda, () => {}); } catch (e) {}
      } else
      if (melhor) {
        alturas.push(melhor.y); if (alturas.length > 30) alturas.shift(); const y = [...alturas].sort((a, b) => a - b)[alturas.length >> 1];
        if (!base.visible) { base.position.set(melhor.x, y, melhor.z); base.rotation.set(0, Math.atan2(olhoPos.x - melhor.x, olhoPos.z - melhor.z), 0); }
        base.visible = true; const pulo = base.position.distanceTo(e3.set(melhor.x, y, melhor.z)); base.position.lerp(e3, .35); mesa = !ehChao(olhoPos.y - y); anel.material.color.set(mesa ? '#ffffff' : '#ff8a1f'); ui.botao.hidden = false; estado();
        diz(mesa ? 'Achei a mesa! Segure firme ou toque em Colocar aqui.' : 'Isso parece o chão. Chegue o celular a uns 40 cm da mesa.');
        // mira parada numa mesa de altura ja confirmada: fixa sozinho na primeira vez
        estavel = firme && mesa && alturas.length > 20 && Math.max(...alturas) - Math.min(...alturas) < .015 && pulo < .03 ? estavel + dt : 0;
        if (estavel > 1.2 && !jaMudou) fixar(true);
      } else if (t - inicio > 6000 && !base.visible) diz('Mesa muito lisa? Coloque um papel ou o cardápio sobre ela e aponte para ele.');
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
