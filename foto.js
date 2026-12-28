// Prato feito so com fotos recortadas: uma de frente e uma de cima, em tamanho real, sempre viradas para quem olha
import * as T from 'three';
// ppm = pixels por metro; ax, ay = ponto da foto onde o prato encosta na mesa; el = angulo em que a foto foi tirada
const V = '?v=7';
export const FICHA = {'burger.foto': {papel: .19, largura: .19, sombra: .15,
  frente: {src: 'modelos/burger-frente.webp', ppm: 6040, ax: 372, ay: 958, el: 8},
  cima: {src: 'modelos/burger-cima.webp', ppm: 5200, ax: 356, ay: 640, el: 62}}};
const ld = new T.TextureLoader(), tex = u => ld.loadAsync(u + V).then(t => { t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; });
const graus = Math.PI / 180, lim = (x, a, b) => Math.min(b, Math.max(a, x));
function recorte(t, f) {
  const w = t.image.width, h = t.image.height, p = f.ppm, g = new T.BufferGeometry(), x0 = -f.ax / p, x1 = (w - f.ax) / p, y1 = f.ay / p, y0 = -(h - f.ay) / p, vm = 1 - f.ay / h;
  g.setAttribute('position', new T.Float32BufferAttribute([x0, y0, 0, x1, y0, 0, x0, 0, 0, x1, 0, 0, x0, y1, 0, x1, y1, 0], 3));
  g.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, vm, 1, vm, 0, 1, 1, 1], 2)); g.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 5, 2, 5, 4]);
  const m = new T.Mesh(g, new T.MeshBasicMaterial({map: t, transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide})); m.frustumCulled = false;
  m.userData = {alto: y1, baixo: -y0, estica(a, b) { const q = g.attributes.position; q.setY(0, y0 * b); q.setY(1, y0 * b); q.setY(4, y1 * a); q.setY(5, y1 * a); q.needsUpdate = true; }}; return m;
}
function mancha(raio, forca) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, `rgba(28,16,8,${forca})`); g.addColorStop(.62, `rgba(28,16,8,${forca * .8})`); g.addColorStop(.8, `rgba(28,16,8,${forca * .3})`); g.addColorStop(1, 'rgba(28,16,8,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new T.Mesh(new T.PlaneGeometry(raio * 2, raio * 2).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({map: new T.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false}));
}
export async function montar(url) {
  const f = FICHA[url.split('/').pop().split('?')[0]], [a, b, p] = await Promise.all([tex(f.frente.src), tex(f.cima.src), tex('modelos/papel.webp')]);
  const g = new T.Group(), F = recorte(a, f.frente), C = recorte(b, f.cima), vira = new T.Group();
  const papel = new T.Mesh(new T.PlaneGeometry(f.papel, f.papel).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({map: p, transparent: true, depthTest: false, depthWrite: false})); papel.rotation.y = .42;
  const s1 = mancha(f.papel * .72, .34), s2 = mancha(f.sombra * .68, .42), s3 = mancha(f.sombra * .5, .85); s2.position.set(.008, 0, .012);
  [s1, papel, s2, s3, F, C].forEach((o, i) => o.renderOrder = i + 1); vira.add(F, C); g.add(s1, papel, s2, s3, vira);
  let mistura = null, deCima = false, antes = 0; const o = new T.Vector3(), d = new T.Vector3(), q = new T.Quaternion(), qp = new T.Quaternion(), m = new T.Matrix4(), cima = new T.Vector3(0, 1, 0);
  g.userData.largura = f.largura; g.userData.semSombra = true;
  // olho = posicao da camera no mundo. Vira a foto para ela e escolhe a de frente ou a de cima
  g.userData.olhar = olho => {
    vira.getWorldPosition(o); d.subVectors(olho, o); const el = Math.atan2(d.y, Math.hypot(d.x, d.z)) / graus;
    m.lookAt(olho, o, cima); q.setFromRotationMatrix(m); g.getWorldQuaternion(qp).invert(); vira.quaternion.copy(qp.multiply(q));
    deCima = deCima ? el > 31 : el > 36; const t = performance.now(), alvo = deCima ? 1 : 0;
    if (mistura === null) mistura = alvo; else { const passo = Math.min(.1, (t - antes) / 1000) / .28; mistura = lim(mistura + lim(alvo - mistura, -passo, passo), 0, 1); } antes = t;
    // as duas fotos chegam a mesma altura na hora da troca
    const k = lim((el - f.frente.el) / (f.cima.el - f.frente.el), 0, 1), A = T.MathUtils.lerp(F.userData.alto, C.userData.alto, k), B = T.MathUtils.lerp(F.userData.baixo, C.userData.baixo, k);
    for (const x of [F, C]) x.userData.estica(A / x.userData.alto, lim(B / x.userData.baixo, .6, 1.5));
    F.material.opacity = lim(2 - mistura * 2, 0, 1); C.material.opacity = lim(mistura * 2, 0, 1); F.visible = F.material.opacity > 0; C.visible = C.material.opacity > 0;
  };
  return g;
}
// Mostra o prato na propria pagina, com troca entre de frente e de cima
export async function visor(caixa) {
  const r = new T.WebGLRenderer({antialias: true, alpha: true}); r.setClearColor(0, 0); r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.toneMapping = T.NoToneMapping;
  const c = r.domElement; c.className = 'visor'; c.setAttribute('role', 'img');
  const cena = new T.Scene(), cam = new T.PerspectiveCamera(28, 1, .01, 10), calmo = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let prato = null, el = 50, alvo = 50, zoom = 1, ligado = false, camera = false, dedos = new Map(), dist0 = 1, sensor = false;
  const tamanho = () => { const w = caixa.clientWidth, h = caixa.clientHeight; if (!w || !h) return; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  new ResizeObserver(tamanho).observe(caixa);
  const afasta = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  c.addEventListener('pointerdown', e => { if (!camera && e.pointerType !== 'mouse') return; dedos.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); if (dedos.size === 2) dist0 = afasta() / zoom; });
  c.addEventListener('pointermove', e => { const d = dedos.get(e.pointerId); if (!d) return; const y = e.clientY - d[1]; dedos.set(e.pointerId, [e.clientX, e.clientY]); if (dedos.size === 2) zoom = lim(afasta() / dist0, .4, 3); else if (!sensor) alvo = lim(alvo + y * .4, 6, 75); });
  for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, e => dedos.delete(e.pointerId));
  // no modo camera simples a inclinacao do celular escolhe a foto
  const inclina = e => { if (e.beta === null) return; sensor = true; alvo = lim(90 - Math.abs(e.beta), 6, 75); };
  const quadro = () => {
    if (!ligado) return; requestAnimationFrame(quadro); if (document.hidden || !prato) return;
    el = calmo ? alvo : el + (alvo - el) * .12; const R = (camera ? .62 : .54) / zoom * Math.max(1, .95 / cam.aspect), a = el * graus, y = .066 - .046 * lim((el - 8) / 54, 0, 1);
    cam.position.set(0, y + Math.sin(a) * R, Math.cos(a) * R); cam.lookAt(0, y, 0); cam.updateMatrixWorld(); prato.userData.olhar(cam.position); r.render(cena, cam);
  };
  const v = {
    async abrir(url, nome) { const novo = await montar(url); if (prato) cena.remove(prato); prato = novo; cena.add(prato); c.setAttribute('aria-label', 'Foto de ' + nome); caixa.prepend(c); tamanho(); v.ligar(true); },
    ligar(s) { if (s && !ligado) { ligado = true; requestAnimationFrame(quadro); } else if (!s) ligado = false; c.hidden = !s; },
    angulo(g) { alvo = g; },
    camera(s) { camera = s; zoom = 1; sensor = false; if (s) alvo = 45; else alvo = 50; c.style.touchAction = s ? 'none' : 'pan-y'; (s ? addEventListener : removeEventListener)('deviceorientation', inclina); }
  };
  v.camera(false); return v;
}
