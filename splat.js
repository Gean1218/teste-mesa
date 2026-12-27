// Mostra na tela um prato em Gaussian Splatting (feito a partir de foto real)
import * as T from 'three';
import {SplatMesh, SparkRenderer} from '@sparkjsdev/spark';
// Cada arquivo tem a escala (metros por unidade), a altura da base e o lado que fica de frente
export const FICHA = {'burger.spz': {escala: .2, base: -.306, frente: -Math.PI / 4, largura: .196}};
export const ficha = url => FICHA[url.split('/').pop().split('?')[0]];
export async function montar(url) {
  const f = ficha(url), m = new SplatMesh({url}); await m.initialized;
  m.rotation.x = -Math.PI / 2; m.position.y = -f.base * f.escala; m.scale.setScalar(f.escala);
  const g = new T.Group(); g.add(m); g.rotation.y = f.frente; const fora = new T.Group(); fora.add(g); fora.userData.largura = f.largura; return fora;
}
export async function visor(caixa) {
  const r = new T.WebGLRenderer({antialias: false, alpha: true}); r.setClearColor(0, 0); r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  r.domElement.className = 'visor'; r.domElement.setAttribute('role', 'img');
  const cena = new T.Scene(), cam = new T.PerspectiveCamera(30, 1, .01, 10), calmo = matchMedia('(prefers-reduced-motion:reduce)').matches;
  cena.add(new SparkRenderer({renderer: r}));
  let prato = null, az = 0, el = .42, zoom = 1, dedos = new Map(), ligado = false, camera = false, antes = 0, parado = 0, dist0 = 0;
  const tamanho = () => { const w = caixa.clientWidth, h = caixa.clientHeight; if (!w || !h) return; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  new ResizeObserver(tamanho).observe(caixa);
  const c = r.domElement, afasta = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  c.addEventListener('pointerdown', e => { dedos.set(e.pointerId, [e.clientX, e.clientY]); c.setPointerCapture(e.pointerId); if (dedos.size === 2) dist0 = afasta() / zoom; });
  c.addEventListener('pointermove', e => { const d = dedos.get(e.pointerId); if (!d) return; const x = e.clientX - d[0], y = e.clientY - d[1]; dedos.set(e.pointerId, [e.clientX, e.clientY]); parado = performance.now();
    if (dedos.size === 2) zoom = Math.min(3, Math.max(.4, afasta() / dist0)); else { az -= x * .011; el = Math.min(1.45, Math.max(.04, el + y * .008)); } });
  for (const n of ['pointerup', 'pointercancel']) c.addEventListener(n, e => dedos.delete(e.pointerId));
  const quadro = t => {
    if (!ligado) return; requestAnimationFrame(quadro); const d = Math.min(50, t - antes); antes = t; if (document.hidden) return;
    if (!calmo && !camera && !dedos.size && performance.now() - parado > 1200) az += d * .0003;
    const R = (camera ? .75 : .5) / zoom * Math.max(1, 1 / cam.aspect), y = .055; cam.position.set(Math.sin(az) * Math.cos(el) * R, y + Math.sin(el) * R, Math.cos(az) * Math.cos(el) * R); cam.lookAt(0, y, 0); r.render(cena, cam);
  };
  const v = {
    async abrir(url, nome) { const novo = await montar(url); if (prato) cena.remove(prato); prato = novo; cena.add(prato); c.setAttribute('aria-label', nome + ' em 3D'); caixa.prepend(c); tamanho(); v.ligar(true); },
    ligar(s) { if (s && !ligado) { ligado = true; requestAnimationFrame(quadro); } else if (!s) ligado = false; c.hidden = !s; },
    camera(s) { camera = s; zoom = 1; if (s) { az = 0; el = .6; } c.style.touchAction = s ? 'none' : 'pan-y'; }
  };
  v.camera(false); return v;
}
export {SparkRenderer};
