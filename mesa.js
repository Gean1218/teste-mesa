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
let r, cena, cam, base, prato, sombra, anel;
function preparar() {
  if (r) return;
  r = new T.WebGLRenderer({antialias: true, alpha: true});
  r.toneMapping = T.NoToneMapping; r.xr.enabled = true; r.xr.setReferenceSpaceType('local');
  cena = new T.Scene(); cam = new T.PerspectiveCamera();
  cena.environment = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture;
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
  let fonte = null, fixo = false, mesa = false, inicio = 0, alturas = [], pos = new T.Vector3(), fim = false, girando = null, ultimo = '';
  const diz = t => { if (t !== ultimo) ui.msg.textContent = ultimo = t; };
  const estado = () => { ui.botao.textContent = fixo ? 'Mudar de lugar' : mesa ? 'Colocar aqui' : 'É aqui mesmo'; };
  const toque = e => { if (e.target.closest('button') || !fixo) return; girando = e.clientX; };
  const move = e => { if (girando === null) return; base.rotation.y += (e.clientX - girando) * .01; girando = e.clientX; };
  const solta = () => girando = null;
  ui.raiz.addEventListener('pointerdown', toque); ui.raiz.addEventListener('pointermove', move); ui.raiz.addEventListener('pointerup', solta); ui.raiz.addEventListener('pointercancel', solta);
  const semToqueDuplo = e => e.preventDefault(); ui.raiz.addEventListener('beforexrselect', semToqueDuplo);
  ui.botao.hidden = true; ui.botao.onclick = () => { fixo = !fixo; anel.visible = !fixo; alturas = []; estado(); diz(fixo ? ehFoto(url) ? 'Tamanho real. Olhe de frente e depois de cima.' : 'Prato em tamanho real. Ande em volta ou arraste para girar.' : 'Aponte para o lugar onde quer o prato.'); };
  diz('Mova o celular devagar sobre a mesa.');
  const pronto = new Promise(ok => s.addEventListener('end', () => { fim = true; r.setAnimationLoop(null); fonte?.cancel?.(); base.visible = false; for (const [n, f] of [['pointerdown', toque], ['pointermove', move], ['pointerup', solta], ['pointercancel', solta], ['beforexrselect', semToqueDuplo]]) ui.raiz.removeEventListener(n, f); ok(); }));
  try {
    await r.xr.setSession(s);
    const olho = await s.requestReferenceSpace('viewer');
    fonte = await s.requestHitTestSource({space: olho, entityTypes: ['plane', 'point']}).catch(() => s.requestHitTestSource({space: olho}));
    const molde = await carregar(url), foto = ehFoto(url), novo = foto ? molde : molde.clone(); if (prato) base.remove(prato); prato = novo; base.add(prato);
    const cx = foto ? null : new T.Box3().setFromObject(prato).getSize(new T.Vector3()), d = foto ? prato.userData.largura : Math.max(cx.x, cx.z); sombra.visible = !foto; sombra.scale.setScalar(d * 1.45); sombra.position.y = .001; anel.scale.setScalar(d * 1.12); anel.position.y = .002; anel.visible = true; base.scale.setScalar(1); 
  } catch (e) { if (!fim) await s.end().catch(() => {}); throw e; }
  const m = new T.Matrix4(), q = new T.Quaternion(), e3 = new T.Vector3(), cima = new T.Vector3(), olhoPos = new T.Vector3(), vistaDe = new T.Vector3();
  r.setAnimationLoop((t, quadro) => {
    if (!quadro || fim) return; inicio ||= t;
    if (!fixo && fonte) {
      const ref = r.xr.getReferenceSpace(), v = quadro.getViewerPose(ref); let melhor = null;
      if (v) { olhoPos.set(v.transform.position.x, v.transform.position.y, v.transform.position.z);
        // fica com a superficie deitada mais alta: a mesa esta sempre acima do chao
        for (const h of quadro.getHitTestResults(fonte)) { const p = h.getPose(ref); if (!p) continue; m.fromArray(p.transform.matrix); m.decompose(pos, q, e3); cima.set(0, 1, 0).applyQuaternion(q); if (cima.y < .8 || olhoPos.y - pos.y < .08) continue; if (!melhor || pos.y > melhor.y) melhor = pos.clone(); } }
      if (melhor) {
        alturas.push(melhor.y); if (alturas.length > 15) alturas.shift(); const y = [...alturas].sort((a, b) => a - b)[alturas.length >> 1];
        if (!base.visible) { base.position.set(melhor.x, y, melhor.z); base.rotation.set(0, Math.atan2(olhoPos.x - melhor.x, olhoPos.z - melhor.z), 0); }
        base.visible = true; base.position.lerp(e3.set(melhor.x, y, melhor.z), .35); mesa = !ehChao(olhoPos.y - y); anel.material.color.set(mesa ? '#ffffff' : '#ff8a1f'); ui.botao.hidden = false; estado();
        diz(mesa ? 'Achei a mesa! Toque em Colocar aqui.' : 'Isso parece o chão. Chegue o celular a uns 40 cm da mesa.');
      } else if (t - inicio > 6000 && !base.visible) diz('Mesa muito lisa? Coloque um papel ou o cardápio sobre ela e aponte para ele.');
    }
    const p0 = quadro.getViewerPose(r.xr.getReferenceSpace())?.transform.position;
    if (p0 && base.visible && prato?.userData.olhar) { base.updateMatrixWorld(true); prato.userData.olhar(vistaDe.set(p0.x, p0.y, p0.z)); }
    r.render(cena, cam);
  });
  return pronto;
}
export const fechar = () => r?.xr.getSession()?.end();
