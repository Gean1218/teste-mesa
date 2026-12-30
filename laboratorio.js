// Laboratorio de luz e brilho: compara o prato em malha 3D com o mesmo prato em Gaussian Splatting
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {carregar} from './mesa.js?v=9';
const MALHA = 'modelos/enviados/f65d1e62e840.glb?v=5', SPLAT = 'modelos/laboratorio/pizza.spz?v=1', LARGURA = .47;
const $ = i => document.getElementById(i);
export const RECEITAS = {
  original: {nome: 'Original', luz: 1, brilho: 0, relevo: 0, calor: 0, cor: 1, contraste: 1, aces: 0, estudio: 0, ambiente: 'estudio'},
  apetitoso: {nome: 'Apetitoso', luz: 1.12, brilho: .5, relevo: .35, calor: .16, cor: 1.12, contraste: 1.05, aces: .3, estudio: .12, ambiente: 'estudio'},
  derretido: {nome: 'Saindo do forno', luz: 1.15, brilho: .9, relevo: .5, calor: .32, cor: 1.18, contraste: 1.08, aces: .45, estudio: .15, ambiente: 'restaurante'},
  janela: {nome: 'Luz de janela', luz: 1.15, brilho: .4, relevo: .4, calor: -.05, cor: 1.06, contraste: 1.02, aces: .2, estudio: .25, ambiente: 'janela'}
};
const CONTROLES = [['luz', 'Luz', .5, 1.8, 'Clareia ou escurece o prato'], ['brilho', 'Brilho do queijo e da gordura', 0, 1, 'Reflexos molhados. A borda continua seca'], ['relevo', 'Relevo', 0, 1, 'Realça as dobras e bolhas nos reflexos'], ['calor', 'Calor', -.5, .8, 'Mais frio ou mais dourado'], ['cor', 'Força da cor', .5, 1.6, 'Saturação'], ['contraste', 'Contraste', .8, 1.3, 'Diferença entre claro e escuro'], ['aces', 'Tom de cinema (ACES)', 0, 1, 'Segura os brilhos e escurece as sombras'], ['estudio', 'Luz do ambiente (HDR)', 0, 1, 'Troca a luz do vídeo pela luz do ambiente. Muito alto dá cara de massinha']];
const SO_MALHA = ['brilho', 'relevo', 'estudio'];
let a = {...RECEITAS.apetitoso}; try { const s = JSON.parse(localStorage.getItem('lab')); if (s && RECEITAS.original.luz && typeof s.luz === 'number') a = {...a, ...s}; } catch (e) {}
// --- tom: igual para malha e splat, em luz linear
const tomU = {tLuz: {value: 1}, tCalor: {value: 0}, tCor: {value: 1}, tContraste: {value: 1}, tAces: {value: 0}};
const TOM = `uniform float tLuz,tCalor,tCor,tContraste,tAces;
vec3 tom(vec3 c){c=max(c,0.)*tLuz*vec3(1.+.28*tCalor,1.+.03*tCalor,1.-.34*tCalor);float l=dot(c,vec3(.2126,.7152,.0722));c=max(mix(vec3(l),c,tCor),0.);c=.18*pow(c/.18,vec3(tContraste));
vec3 x=c*.72,f=clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);return mix(c,f,tAces);}`;
// --- ambientes HDR feitos de paineis de luz (valores bem acima de 1)
function ambiente(r, tipo) {
  const c = new T.Scene(), painel = (cor, f, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({color: new T.Color(cor).multiplyScalar(f), side: T.DoubleSide})); m.position.set(x, y, z); m.lookAt(0, 0, 0); c.add(m); };
  const sala = (cor, f) => c.add(new T.Mesh(new T.SphereGeometry(20, 24, 16), new T.MeshBasicMaterial({color: new T.Color(cor).multiplyScalar(f), side: T.BackSide})));
  if (tipo === 'restaurante') { sala('#7a4a28', .35); for (const [x, z] of [[-3, -4], [2, -5], [5, 1], [-5, 2], [0, 4]]) painel('#ffc27a', 26, x, 5, z, 1.3, 1.3); painel('#ffd9a8', 5, 0, 7, -3, 6, 2); }
  else if (tipo === 'janela') { sala('#8d97a3', .4); painel('#eaf3ff', 13, -6, 4, -3, 3, 5); painel('#eaf3ff', 13, -4, 4, -6.5, 3, 5); painel('#fff1dd', 1.5, 6, 3, 2, 5, 5); }
  else { sala('#85807a', .45); painel('#ffffff', 11, 0, 6, -5, 6, 2.2); painel('#fff2e2', 7, -6, 4, 1, 2, 4); painel('#fff2e2', 5, 6, 3, 2, 2, 4); }
  const p = new T.PMREMGenerator(r), t = p.fromScene(c, .015).texture; p.dispose(); return t;
}
// --- malha: a cor do video fica intacta e a luz HDR entra so como reflexo
let malha = null; const mats = [];
async function abrirMalha() {
  malha = (await carregar(MALHA)).clone();
  malha.traverse(o => { if (!o.isMesh) return; const map = o.material.map, pizza = o.material.name === 'pizza'; map.anisotropy = 8;
    const m = new T.MeshPhysicalMaterial({map, emissiveMap: map, emissive: '#fff', side: T.DoubleSide, bumpMap: pizza ? map : null, metalness: pizza ? 0 : .35, toneMapped: false}); m.name = o.material.name;
    m.onBeforeCompile = s => { Object.assign(s.uniforms, tomU);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj=position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;\n' + TOM).replace('#include <opaque_fragment>', 'outgoingLight=tom(outgoingLight);\n#include <opaque_fragment>');
      // molhado: miolo da pizza, mais forte em queijo, gordura e carne; a massa da borda fica fosca
      if (pizza) s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nfloat molhado=(1.-smoothstep(.80,.88,length(vObj.xz)))*smoothstep(.03,.30,diffuseReal.r);roughnessFactor=mix(.9,roughnessFactor,molhado);')
        .replace('#include <map_fragment>', '#include <map_fragment>\nvec3 diffuseReal=texture2D(map,vMapUv).rgb;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat*=molhado;\n#endif\nmaterial.specularColor*=mix(.1,1.,molhado);'); };
    m.customProgramCacheKey = () => 'lab' + m.name; o.material = m; mats.push(m); });
  return malha;
}
// --- splat
let Spark = null, dados = null;
async function abrirSplat() { [Spark, dados] = await Promise.all([Spark || import('@sparkjsdev/spark'), dados || fetch(SPLAT).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); })]); }
async function novoSplat(r) {
  await abrirSplat(); const sp = new Spark.SparkRenderer({renderer: r}), m = sp.material;
  Object.assign(m.uniforms, tomU); const antes = m.fragmentShader;
  m.fragmentShader = antes.replace('void main()', TOM + '\nvec3 _lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}\nvec3 _srgb(vec3 c){c=clamp(c,0.,1.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}\nvoid main()').replace('if (encodeLinear)', 'rgba.rgb=_srgb(tom(_lin(clamp(rgba.rgb,0.,1.))));\n    if (encodeLinear)');
  if (m.fragmentShader.indexOf('_srgb(tom') < 0) console.warn('Tom nao aplicado ao splat'); m.needsUpdate = true;
  const s = new Spark.SplatMesh({fileBytes: dados.slice(0), fileType: 'spz'}); await s.initialized; const g = new T.Group(); g.add(s); g.userData.spark = sp; return g;
}
function aplicar() {
  tomU.tLuz.value = a.luz; tomU.tCalor.value = a.calor; tomU.tCor.value = a.cor; tomU.tContraste.value = a.contraste; tomU.tAces.value = a.aces;
  for (const m of mats) { const p = m.name === 'pizza', b = a.brilho; m.color.setScalar(a.estudio); m.emissive.setScalar(1 - a.estudio);
    m.roughness = p ? .62 - .34 * b : .5; m.specularIntensity = p ? b : b * .6; m.clearcoat = p ? Math.max(.001, b * .55) : 0; m.clearcoatRoughness = .24 - .1 * b; m.bumpScale = a.relevo * 5; m.envMapIntensity = 1; if (!p) m.metalness = .35 * Math.min(1, a.estudio * 2); }
  if (a.ambiente !== ambAtual && r) { ambAtual = a.ambiente; cena.environment?.dispose(); cena.environment = ambiente(r, ambAtual); }
}
// --- pagina
let r, cena, cam, ctl, splat = null, modo = 'malha', ambAtual = '', trocando = 0;
const caixa = $('palco'), diz = t => $('aviso').textContent = t;
function tela() { const w = caixa.clientWidth, h = caixa.clientHeight; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); const d = .78 * Math.max(1, 1.25 / cam.aspect); cam.position.setLength(d); ctl.maxDistance = d * 1.6; }
function desenharControles() {
  $('controles').innerHTML = CONTROLES.map(([k, n, x, y, d]) => `<label data-k="${k}"><span>${n}<output id="v-${k}"></output></span><input type="range" id="c-${k}" min="${x}" max="${y}" step=".01"><small>${d}</small></label>`).join('');
  $('receitas').innerHTML = Object.entries(RECEITAS).map(([k, p]) => `<button data-r="${k}">${p.nome}</button>`).join('');
}
function mostrar() {
  for (const [k, , x, y] of CONTROLES) { $('c-' + k).value = a[k]; $('v-' + k).textContent = Math.round((a[k] - x) / (y - x) * 100) + '%'; const off = modo === 'splat' && SO_MALHA.includes(k); $('c-' + k).disabled = off; $('c-' + k).closest('label').classList.toggle('off', off); }
  for (const b of $('receitas').children) { const p = RECEITAS[b.dataset.r]; b.setAttribute('aria-pressed', Object.keys(p).every(k => k === 'nome' || p[k] === a[k])); }
  $('ambiente').value = a.ambiente; $('ambiente').disabled = modo === 'splat';
  for (const b of $('modos').children) b.setAttribute('aria-pressed', b.dataset.m === modo);
}
function mudou() { aplicar(); mostrar(); const {nome, ...s} = a; try { localStorage.setItem('lab', JSON.stringify(s)); } catch (e) {} }
async function trocar(m) {
  const n = ++trocando; modo = m; mostrar(); $('mesa').disabled = true;
  try {
    if (m === 'splat' && !splat) { diz('Carregando o Gaussian Splatting (uns 10 MB na primeira vez)…'); const s = await novoSplat(r); s.visible = false; splat = s; cena.add(s.userData.spark, s); }
    if (n !== trocando) return; malha.visible = m === 'malha'; if (splat) splat.visible = m === 'splat';
    diz(m === 'splat' ? 'Gaussian Splatting: nuvem de manchas de cor treinada com os quadros do seu vídeo. O brilho já vem gravado, por isso 3 controles ficam desligados.' : 'Malha 3D: a que está no cardápio hoje, agora com reflexo e luz ajustáveis.'); $('mesa').disabled = false;
  } catch (e) { console.error(e); if (n === trocando) { diz('Não consegui abrir o Gaussian Splatting neste aparelho. Voltei para a malha 3D.'); modo = 'malha'; malha.visible = true; mostrar(); $('mesa').disabled = false; } }
}
async function naMesa() {
  let ok = false; try { ok = !!(await navigator.xr?.isSessionSupported('immersive-ar')); } catch (e) {}
  if (!ok) return diz('Este aparelho não abre a mesa por aqui. No Android, use o Chrome com o Google Play Services para RA instalado.');
  const u = $('xrui'), m = await import('./mesa.js?v=9'); u.className = 'on'; r.setAnimationLoop(null);
  try {
    await m.abrir(MALHA, {raiz: u, msg: $('xrmsg'), botao: $('xrgo'), largura: LARGURA,
      objeto: (r2, c2) => modo === 'splat' ? novoSplat(r2).then(g => { c2.add(g.userData.spark); return g; }) : malha.clone(),
      ambiente: r2 => ambiente(r2, a.ambiente), aoFechar: (o, c2) => { if (o?.userData.spark) c2.remove(o.userData.spark); }});
  } catch (e) { console.error(e); diz('Não consegui abrir a câmera. Tente de novo ou use a malha 3D.'); }
  u.className = ''; r.setAnimationLoop(quadro);
}
function quadro() { if (document.hidden) return; ctl.update(); r.render(cena, cam); }
(async () => {
  r = new T.WebGLRenderer({antialias: true, alpha: true}); r.setClearColor(0, 0); r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.toneMapping = T.NoToneMapping;
  cena = new T.Scene(); cam = new T.PerspectiveCamera(32, 1, .02, 10); cam.position.set(.1, .5, .62); caixa.prepend(r.domElement);
  ctl = new OrbitControls(cam, r.domElement); ctl.enablePan = false; ctl.enableDamping = true; ctl.minDistance = .22; ctl.maxPolarAngle = 1.5; ctl.autoRotate = !matchMedia('(prefers-reduced-motion:reduce)').matches; ctl.autoRotateSpeed = .8; ctl.addEventListener('start', () => ctl.autoRotate = false);
  desenharControles(); mostrar(); new ResizeObserver(tela).observe(caixa); tela();
  $('controles').oninput = e => { const k = e.target.id.slice(2); a[k] = +e.target.value; mudou(); };
  $('receitas').onclick = e => { const b = e.target.closest('button'); if (b) { a = {...RECEITAS[b.dataset.r]}; mudou(); } };
  $('ambiente').onchange = e => { a.ambiente = e.target.value; mudou(); };
  $('modos').onclick = e => { const b = e.target.closest('button'); if (b && b.dataset.m !== modo) trocar(b.dataset.m); };
  const seg = $('comparar'); let guarda = null; const ini = e => { e.preventDefault(); if (!guarda) { guarda = a; a = {...RECEITAS.original, ambiente: a.ambiente}; aplicar(); } }, fim = () => { if (guarda) { a = guarda; guarda = null; aplicar(); } };
  seg.onpointerdown = ini; for (const n of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) seg.addEventListener(n, fim); seg.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') ini(e); }; seg.onkeyup = fim; seg.oncontextmenu = e => e.preventDefault();
  $('copiar').onclick = async () => { const {nome, ...s} = a, t = 'Ajustes da pizza: ' + JSON.stringify(s); try { await navigator.clipboard.writeText(t); $('copiar').textContent = 'Copiado!'; setTimeout(() => $('copiar').textContent = 'Copiar ajustes', 1800); } catch (e) { diz(t); } };
  $('mesa').onclick = naMesa; $('xrclose').onclick = () => import('./mesa.js?v=9').then(m => m.fechar());
  try { cena.add(await abrirMalha()); aplicar(); diz('Arraste para girar. Use dois dedos para chegar perto.'); $('mesa').disabled = false; } catch (e) { console.error(e); diz('A pizza não carregou. Confira a internet e abra de novo.'); }
  r.setAnimationLoop(quadro);
  if (new URLSearchParams(location.search).has('splat')) trocar('splat');
})();
