// Modo simples: para celular sem AR completa. O giroscopio segura o prato no lugar quando a pessoa vira o celular
// e o tamanho sai da distancia ate a mesa (45 cm, ajustavel com dois dedos) e do angulo da camera.
import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {carregar, molduraCartao} from './mesa.js?v=12';
import {ambiente} from './ambiente.js?v=1';
const ALTURA = .38, ANGULO = 63 * Math.PI / 180; // celular acima da mesa (m); abertura do lado maior da camera traseira
const ambientes = {};
const lim = (x, a, b) => Math.min(b, Math.max(a, x));
// angulo vertical do que aparece na tela, com o video cortado para preencher (object-fit: cover)
export function abertura(vw, vh, w, h) { const f = Math.max(vw, vh) / 2 / Math.tan(ANGULO / 2), e = Math.max(w / vw, h / vh); return 2 * Math.atan(h / e / 2 / f); }
const eixo = new T.Vector3(0, 0, 1), deitar = new T.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), eul = new T.Euler(), giraTela = new T.Quaternion();
export function direcao(e, tela, q) { const g = Math.PI / 180; eul.set(e.beta * g, (e.alpha || 0) * g, -(e.gamma || 0) * g, 'YXZ'); return q.setFromEuler(eul).multiply(deitar).multiply(giraTela.setFromAxisAngle(eixo, -tela * g)); }
let ambientePadrao, r, cena, cam, base;
function preparar() {
  if (r) return;
  r = new T.WebGLRenderer({antialias: true, alpha: true}); r.setClearColor(0, 0); r.toneMapping = T.NoToneMapping; r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  r.domElement.className = 'visor'; r.domElement.style.touchAction = 'none';
  cena = new T.Scene(); cam = new T.PerspectiveCamera(60, 1, .01, 20); ambientePadrao = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), .04).texture;
  base = new T.Group(); cena.add(base);
}
// Devolve {fechar} ou null se o aparelho nao tem giroscopio
export async function abrir(url, {caixa, video, diz, luz, botaoCartao}) {
  let leitura = null; const sensor = e => { if (e.beta !== null) leitura = e; }; addEventListener('deviceorientation', sensor);
  const espera = new Promise(ok => { const t0 = performance.now(), v = () => leitura || performance.now() - t0 > 1500 ? ok() : setTimeout(v, 50); v(); });
  let molde; try { [molde] = await Promise.all([carregar(url), espera]); } catch (e) { removeEventListener('deviceorientation', sensor); throw e; }
  if (!leitura) { removeEventListener('deviceorientation', sensor); return null; }
  preparar(); cena.environment = luz ? ambientes[luz] ??= ambiente(r, luz) : ambientePadrao; base.clear(); base.rotation.y = 0;
  const prato = molde.clone(), t = new T.Box3().setFromObject(prato).getSize(new T.Vector3());
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 18, 64, 64, 64);
  g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(.55, 'rgba(0,0,0,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const sombra = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({map: new T.CanvasTexture(c), transparent: true, depthWrite: false})); sombra.scale.setScalar(Math.max(t.x, t.z) * 1.3);
  const cartao = molduraCartao(), larg = Math.max(t.x, t.z); cartao.position.set(larg / 2 + .06, .003, .02); base.add(sombra, prato, cartao);
  const conta = () => diz(cartao.visible ? 'Ponha um cartão de banco na moldura e abra ou feche dois dedos até encaixar.' : `Modo simples: fique parado. ${Math.round(larg * 100)} cm de largura, celular a ${Math.round(altura * lugar.length() * 100)} cm.`);
  if (botaoCartao) botaoCartao.onclick = () => { cartao.visible = !cartao.visible; botaoCartao.setAttribute('aria-pressed', cartao.visible); conta(); };
  const el = r.domElement, q = new T.Quaternion(), qAntes = new T.Quaternion(), raio = new T.Vector3(); caixa.append(el);
  let vivo = true, fixo = false, altura = ALTURA, parado = 0, antes = 0, primeiro = true; const lugar = new T.Vector3(), dedos = new Map(); let d0 = 0;
  const longe = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  const desce = e => { dedos.set(e.pointerId, [e.clientX, e.clientY]); if (dedos.size === 2) d0 = longe() * altura; };
  const move = e => { const d = dedos.get(e.pointerId); if (!d) return; const dx = e.clientX - d[0]; dedos.set(e.pointerId, [e.clientX, e.clientY]); if (dedos.size === 2) { altura = lim(d0 / longe(), .15, .9); conta(); } else base.rotation.y += dx * .01; };
  const sobe = e => dedos.delete(e.pointerId);
  const ouvir = [['pointerdown', desce], ['pointermove', move], ['pointerup', sobe], ['pointercancel', sobe]]; for (const [n, f] of ouvir) el.addEventListener(n, f);
  diz('Aponte para a mesa.');
  r.setAnimationLoop(agora => {
    if (!vivo) return; const w = caixa.clientWidth, h = caixa.clientHeight, dt = Math.min(.1, (agora - antes) / 1000); antes = agora;
    if (el.width !== Math.floor(w * r.getPixelRatio()) || el.height !== Math.floor(h * r.getPixelRatio())) r.setSize(w, h, false);
    cam.aspect = w / h; cam.fov = abertura(video.videoWidth || 16, video.videoHeight || 9, w, h) * 180 / Math.PI; cam.updateProjectionMatrix();
    direcao(leitura, screen.orientation?.angle ?? window.orientation ?? 0, q); if (primeiro) { cam.quaternion.copy(q); qAntes.copy(q); primeiro = false; } else cam.quaternion.slerp(q, .4);
    if (!fixo) {
      // onde o centro da tela encosta na mesa, em alturas (1 = distancia do celular ate a mesa)
      raio.set(0, 0, -1).applyQuaternion(cam.quaternion); const mira = raio.y < -.35;
      if (mira) lugar.set(raio.x / -raio.y, -1, raio.z / -raio.y);
      base.visible = mira || base.visible;
      parado = mira && qAntes.angleTo(cam.quaternion) < .2 ? parado + dt : 0; if (!parado) qAntes.copy(cam.quaternion);
      if (parado > .35) { fixo = true; conta(); }
    }
    base.position.copy(lugar).multiplyScalar(altura); r.render(cena, cam);
  });
  return {estado: () => ({fixo, altura, tela: base.position.clone().project(cam).toArray()}), fechar() { vivo = false; r.setAnimationLoop(null); removeEventListener('deviceorientation', sensor); for (const [n, f] of ouvir) el.removeEventListener(n, f); el.remove(); }};
}
