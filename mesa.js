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
let ambientePadrao, r, cena, cam, base, prato, sombra, anel, cartao, cm = '';
// moldura do tamanho de um cartao de banco (8,56 x 5,4 cm) para conferir o tamanho real
export function molduraCartao() { const f = new T.Shape().moveTo(-.0310, -.0468).lineTo(.0310, -.0468).lineTo(.0310, .0468).lineTo(-.0310, .0468), h = new T.Path().moveTo(-.02699, -.0428).lineTo(.02699, -.0428).lineTo(.02699, .0428).lineTo(-.02699, .0428); f.holes.push(h); const m = new T.Mesh(new T.ShapeGeometry(f).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({color: '#ff5a1f'})); m.visible = false; return m; }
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
  anel = new T.Mesh(new T.RingGeometry(.47, .5, 64).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({color: '#fff'})); cartao = molduraCartao(); base.add(sombra, anel, cartao);
}
// ui: {raiz, msg, botao}. Resolve quando a pessoa fecha.
export async function abrir(url, ui) {
  preparar();
  const s = await navigator.xr.requestSession('immersive-ar', {requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors', 'depth-sensing'], domOverlay: {root: ui.raiz}, depthSensing: {usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32', 'unsigned-short']}});
  let fonte = null, fixo = false, mesa = false, inicio = 0, alturas = [], pos = new T.Vector3(), fim = false, girando = null, ultimo = '', fontePonto = null, prender = false, preso = null, ancora = null, desvio = null, yawAncora = 0, geracao = 0, jaMudou = false, provas = [], destino = null, chao = null, olho0 = new T.Vector3(), abaixo = null, manual = false, perdido = 0, dedos = new Map(), pinca = null, medido = false;
  const diz = t => { if (t !== ultimo) ui.msg.textContent = ultimo = t; };
  const estado = () => { ui.botao.textContent = fixo ? 'Mudar de lugar' : mesa ? 'Colocar aqui' : 'É aqui mesmo'; };
  // um dedo gira; dois dedos acertam a distancia da mesa (o tamanho em cm nunca muda)
  let inicioToque = 0; const abertura = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const toque = e => { if (e.target.closest('button') || !fixo) return; dedos.set(e.pointerId, [e.clientX, e.clientY]); if (dedos.size === 2) { girando = null; pinca = {d: abertura(), pos: base.position.clone(), olho: olhoAgora.clone()}; } else { girando = inicioToque = e.clientX; } };
  const move = e => {
    if (dedos.has(e.pointerId)) dedos.set(e.pointerId, [e.clientX, e.clientY]);
    if (pinca && dedos.size === 2) { const k = Math.min(2.5, Math.max(.4, pinca.d / abertura())); manual = medido = true; soltaAncora(); destino = null; base.position.copy(pinca.pos).sub(pinca.olho).multiplyScalar(k).add(pinca.olho); return; }
    if (girando === null) return; if (inicioToque !== null) { if (Math.abs(e.clientX - inicioToque) < 14) return; inicioToque = null; girando = e.clientX; } base.rotation.y += (e.clientX - girando) * .01; girando = e.clientX; };
  const solta = e => { dedos.delete(e.pointerId); girando = null; if (pinca && dedos.size < 2) { pinca = null; prender = true; } };
  const olhoAgora = new T.Vector3(), soltaAncora = () => { try { ancora?.delete(); } catch (e) {} ancora = null; desvio = null; geracao++; };
  ui.raiz.addEventListener('pointerdown', toque); ui.raiz.addEventListener('pointermove', move); ui.raiz.addEventListener('pointerup', solta); ui.raiz.addEventListener('pointercancel', solta);
  const semToqueDuplo = e => e.preventDefault(); ui.raiz.addEventListener('beforexrselect', semToqueDuplo);
  ui.botao.hidden = true; const solta1 = () => { soltaAncora(); preso = null; prender = false; try { abaixo?.cancel(); } catch (e) {} abaixo = null; };
  // ao fixar, o quadro seguinte cria uma ancora: o ARCore passa a corrigir a posicao do prato junto com a da mesa
  const fixar = sim => { solta1(); fixo = sim; prender = sim; anel.visible = !fixo; alturas = []; provas = []; destino = null; manual = false; olho0.copy(olhoAgora); estado(); if (fixo) vigiar(); else medido = false; };
  // raio de cima para baixo no lugar da comida: continua medindo a mesa embaixo dela, para onde quer que a camera aponte
  const vigiar = () => { const n = geracao, p = base.position; try { s.requestHitTestSource({space: r.xr.getReferenceSpace(), entityTypes: ['plane'], offsetRay: new XRRay({x: p.x, y: p.y + .6, z: p.z, w: 1}, {x: 0, y: -1, z: 0, w: 0})}).then(f => { if (fixo && !fim && !abaixo) abaixo = f; else f.cancel(); }, () => {}); } catch (e) {} };
  if (ui.cartao) ui.cartao.onclick = () => { cartao.visible = !cartao.visible; ui.cartao.setAttribute('aria-pressed', cartao.visible); };
  ui.botao.onclick = () => { jaMudou = true; fixar(!fixo); };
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
    const cx = foto ? null : new T.Box3().setFromObject(prato).getSize(new T.Vector3()), d = ui.largura ? ui.largura : foto ? prato.userData.largura : Math.max(cx.x, cx.z); sombra.visible = !foto; sombra.scale.setScalar(d * 1.45); sombra.position.y = .001; anel.scale.setScalar(d * 1.12); anel.position.y = .002; anel.visible = true; base.scale.setScalar(1); cm = String(Math.round(d * 100)); cartao.position.set(d / 2 + .06, .003, .02); cartao.visible = false; ui.cartao?.setAttribute('aria-pressed', false);
  } catch (e) { if (!fim) await s.end().catch(() => {}); throw e; }
  const m = new T.Matrix4(), q = new T.Quaternion(), e3 = new T.Vector3(), cima = new T.Vector3(), olhoPos = new T.Vector3(), vistaDe = new T.Vector3(), am = new T.Matrix4(), alvo = new T.Vector3();
  const yawDe = x => Math.atan2(-x.elements[2], x.elements[0]), frente = new T.Vector3(), sai = new T.Vector3(), proj = new T.Matrix4(), queda = y => olhoPos.y - y;
  // Superficie na mira. qual: 3 = plano reconhecido, 2 = distancia medida (mesa lisa, vidro fosco, madeira sem desenho), 1 = estimativa
  function superficie(quadro, ref, v) {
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
    // nada para medir ainda: usa a altura comum de mesa (75 cm do chao, ou 38 cm abaixo do celular de quem esta sentado)
    if (frente.y > -.12) return null; const y = chao !== null && queda(chao + .75) > .15 ? chao + .75 : olhoPos.y - .38, k = Math.min((y - olhoPos.y) / frente.y, 2.2);
    return {pos: olhoPos.clone().addScaledVector(frente, k).setY(y), qual: 1};
  }
  // So confia na altura quando ela se repete. Medida sem plano ainda precisa bater vista de posicoes diferentes do celular:
  // distancia errada muda de altura quando a pessoa se mexe, distancia certa nao
  function confirmada(a) {
    if (a.qual < 2) return null; if (provas.length && provas[0].qual !== a.qual) provas = []; provas.push({y: a.pos.y, qual: a.qual, olho: olhoPos.clone()}); const min = a.qual === 3 ? 6 : 14; if (provas.length > 40) provas.shift(); if (provas.length < min) return null;
    const u = provas.slice(-min), ys = u.map(x => x.y).sort((x, z) => x - z), folga = ys.at(-1) - ys[0]; if (folga > (a.qual === 3 ? .012 : .02)) return null;
    if (a.qual === 2 && Math.max(...provas.map(x => x.olho.distanceTo(olhoPos))) < .03) return null; return ys[min >> 1];
  }
  const alturasBaixo = [];
  r.setAnimationLoop((t, quadro) => {
    if (!quadro || fim) return; const ref = r.xr.getReferenceSpace(), v = quadro.getViewerPose(ref);
    if (!v || v.emulatedPosition) { perdido ||= t; if (t - perdido > 700) diz('Perdi a mesa de vista. Aponte para ela de novo.'); }
    else {
      perdido = 0; inicio ||= t; olhoPos.copy(v.transform.position); olhoAgora.copy(olhoPos); frente.set(0, 0, -1).applyQuaternion(q.copy(v.transform.orientation));
      const a = !fixo || prender || !medido ? superficie(quadro, ref, v) : null;
      if (prender) {
        prender = false; preso = base.position.clone(); const n = geracao, guarda = x => { if (n !== geracao || fim) { try { x.delete(); } catch (e) {} } else ancora = x; };
        try { (a?.toque?.createAnchor && a.pos.distanceTo(preso) < .15 ? a.toque.createAnchor() : quadro.createAnchor?.(new XRRigidTransform({x: preso.x, y: preso.y, z: preso.z}), ref))?.then(guarda, () => {}); } catch (e) {}
      } else if (a && !fixo) {
        const y = confirmada(a); alturas.push(a.pos.y); if (alturas.length > 12) alturas.shift(); e3.copy(a.pos).setY(y ?? [...alturas].sort((x, z) => x - z)[alturas.length >> 1]); mesa = true;
        if (!base.visible) { base.position.copy(e3); base.rotation.set(0, Math.atan2(olhoPos.x - e3.x, olhoPos.z - e3.z), 0); base.visible = true; } else base.position.lerp(e3, y !== null ? 1 : .35);
        ui.botao.hidden = false; anel.material.color.set(y !== null ? '#ffffff' : '#ffd27a'); estado();
        if (y !== null && !jaMudou) { fixar(true); medido = a.qual === 3; } // distancia conferida: a comida fica no lugar
        else diz(jaMudou ? 'Aponte para o lugar e toque em Colocar aqui.' : t - inicio > 1500 ? 'Medindo a mesa. Mexa o celular um pouco para os lados.' : 'Medindo a mesa…');
      } else if (fixo && !manual && abaixo) {
        // corrige a altura pela linha do olho do momento em que a comida foi colocada: o ponto escolhido na mesa nao muda
        let y = null; for (const h of quadro.getHitTestResults(abaixo)) { const p = h.getPose(ref)?.transform.position; if (p && !ehChao(queda(p.y)) && Math.abs(p.y - base.position.y) < .35 && (y === null || p.y > y)) y = p.y; }
        if (y !== null) { alturasBaixo.push(y); if (alturasBaixo.length > 20) { const o = [...alturasBaixo].sort((x, z) => x - z); alturasBaixo.length = 0; const c = o[10], k = (c - olho0.y) / (base.position.y - olho0.y); if (o.at(-1) - o[0] < .012) { medido = true; if (Math.abs(c - base.position.y) > .006 && k > .4 && k < 2.5) destino = olho0.clone().add(sai.subVectors(base.position, olho0).multiplyScalar(k)); } } }
      }
      if (fixo && !manual && !medido && !destino && a) {
        // mesa lisa: o sensor melhora com o movimento, entao segue conferindo ate um plano confirmar
        const y = confirmada(a); if (y !== null) { if (a.qual === 3) medido = true; const k = (y - olho0.y) / (base.position.y - olho0.y); if (Math.abs(y - base.position.y) > (a.qual === 3 ? .006 : .015) && k > .4 && k < 2.5) destino = olho0.clone().add(sai.subVectors(base.position, olho0).multiplyScalar(k)); provas = []; }
      }
      if (fixo && destino) { soltaAncora(); base.position.lerp(destino, .25); if (base.position.distanceTo(destino) < .002) { base.position.copy(destino); destino = null; prender = true; } }
      if (fixo) diz(cartao.visible ? 'Ponha um cartão de banco na moldura. Se não encaixar, abra ou feche dois dedos.' : `Tamanho real: ${cm} cm de largura. Celular a ${Math.round(olhoPos.distanceTo(base.position) * 100)} cm.${medido ? '' : ' Distância estimada.'}`);
      else if (!base.visible && t - inicio > 2500) diz('Incline o celular para baixo, na direção da mesa.');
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
