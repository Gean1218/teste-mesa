// Aproxima as cores do prato 3D das cores de uma foto, ingrediente por ingrediente.
// Roda igual no navegador (cores.html) e no servidor (servidor/modelo.mjs): recebe e devolve pixels RGBA.
const lin = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4, srgb = c => c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055;
const LIN = Float32Array.from({length: 256}, (_, i) => lin(i / 255)), lim = (x, a, b) => Math.min(b, Math.max(a, x));
function lab(r, g, b) { // OKLab: distancias parecidas com as que o olho percebe
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
}
function deLab(L, a, b) {
  const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.7076147010 * s];
}
const hex = h => lab(...[1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16) / 255)));
// Familias de cor de comida, cada uma com alguns tons de exemplo. molhado: quanto reflete (0 seco, 1 molhado). fixo: nunca muda
export const FAMILIAS = [
  {id: 'carne', nome: 'carne e tostado', c: ['#46291e', '#2e1a14', '#5c3a2c'], molhado: .8}, {id: 'neutro', nome: 'preto e cinza', c: ['#181717', '#3c3b3a', '#6b6a68', '#9a9996'], molhado: .12, fixo: true},
  {id: 'assado', nome: 'pão e massa', c: ['#8a5630', '#b06a34', '#c98545', '#d9a062', '#e2c090', '#cf8a30', '#dd9b4a', '#e6b48e', '#d99c78'], molhado: .08}, {id: 'amarelo', nome: 'queijo e amarelo', c: ['#eeb02c', '#f3c04a', '#f8d860', '#dca21c'], molhado: .95},
  {id: 'vermelho', nome: 'molho e vermelho', c: ['#b52a1b', '#7e1c14', '#d8452c'], molhado: 1}, {id: 'rosado', nome: 'rosado', c: ['#d88a80', '#e8a69e', '#b86a66'], molhado: .85},
  {id: 'verde', nome: 'folha e verde', c: ['#73983a', '#4c7426', '#a3bf62'], molhado: .4}, {id: 'branco', nome: 'branco e creme', c: ['#efe9da', '#d9d2c2', '#f3e6c4'], molhado: .4}
].map(f => ({...f, c: f.c.map(hex)}));
const S2 = .0032, dist = (p, c) => .45 * (p[0] - c[0]) ** 2 + 1.5 * ((p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2);
function pesos(p, w) { // quanto a cor pertence a cada familia (soma 1), com passagem suave entre vizinhas
  let m = 9, s = 0; for (let k = 0; k < FAMILIAS.length; k++) { let d = 9; for (const c of FAMILIAS[k].c) d = Math.min(d, dist(p, c)); w[k] = d; m = Math.min(m, d); }
  for (let k = 0; k < w.length; k++) s += w[k] = Math.exp((m - w[k]) / S2); for (let k = 0; k < w.length; k++) w[k] /= s; return w;
}
// pontos: [L,a,b,...]. Em cada familia guarda a claridade (escuro, medio, claro), o matiz e a intensidade que dominam.
// Cor viva pesa mais: assim a casca do pao nao se mistura com sombra, molho e restos da mesa
export function paleta(pontos) {
  const n = pontos.length / 3, w = new Float64Array(FAMILIAS.length), g = FAMILIAS.map(() => []);
  for (let i = 0; i < pontos.length; i += 3) { const p = [pontos[i], pontos[i + 1], pontos[i + 2]], c = Math.hypot(p[1], p[2]); pesos(p, w); for (let k = 0; k < w.length; k++) if (w[k] > .3) g[k].push({l: p[0], c, h: Math.atan2(p[2], p[1]), y: w[k], z: w[k] * Math.min(4, (c / .08) ** 2 + .05)}); }
  return g.map(v => { const T = v.reduce((s, x) => s + x.y, 0), Z = v.reduce((s, x) => s + x.z, 0); if (!v.length) return {peso: 0, L: [0, 0, 0], h: 0, c: 0};
    // matiz: pico do histograma de 5 em 5 graus, refinado em volta
    const H = new Float64Array(72); for (const x of v) H[Math.floor((x.h + Math.PI) / (2 * Math.PI) * 71.99)] += x.z; let b = 0, bv = -1; for (let i = 0; i < 72; i++) { const y = H[i] + .6 * (H[(i + 1) % 72] + H[(i + 71) % 72]); if (y > bv) { bv = y; b = i; } }
    let h = (b + .5) / 72 * 2 * Math.PI - Math.PI, c = 0; const dif = x => Math.atan2(Math.sin(x - h), Math.cos(x - h));
    for (let i = 0; i < 6; i++) { let q = 0, s = 0, u = 0; for (const x of v) { const e = dif(x.h), y = x.z * Math.exp(-e * e / (2 * .14 ** 2)); q += y; s += y * e; u += y * x.c; } h += s / q; c = u / q; }
    v.sort((x, y) => x.l - y.l); const t = [[0, 0], [0, 0], [0, 0]]; let s = 0; for (const x of v) { const q = t[Math.min(2, Math.floor(s / Z * 3))]; s += x.z; q[0] += x.z * x.l; q[1] += x.z; }
    return {peso: T / n, L: t.map(q => q[0] / (q[1] || 1)), h, c}; });
}
const tomDe = p => [p.L[1], p.c * Math.cos(p.h), p.c * Math.sin(p.h)];
// Pixels da comida na foto. masc: mascara de recorte.js (320x320). Sem ela usa a moldura recorte {x,y,w,h} de 0 a 1 e tira a cor do fundo
export function pontosDaFoto(px, W, H, recorte, masc) {
  if (masc) { const s = [], passo = Math.max(1, Math.round(Math.sqrt(W * H / 60000))), N = Math.sqrt(masc.length); for (let y = 0; y < H; y += passo) for (let x = 0; x < W; x += passo) { if (masc[Math.floor(y / H * N) * N + Math.floor(x / W * N)] < 170) continue; const i = (y * W + x) * 4; s.push(...lab(LIN[px[i]], LIN[px[i + 1]], LIN[px[i + 2]])); } if (s.length > 900) return s; }
  const R = recorte ?? {x: .05, y: .05, w: .9, h: .9}, dentro = [], fora = [], passo = Math.max(1, Math.round(Math.sqrt(W * H / 60000)));
  for (let y = 0; y < H; y += passo) for (let x = 0; x < W; x += passo) {
    const i = (y * W + x) * 4; if (px[i + 3] < 128) continue; const u = ((x / W - R.x) / R.w - .5) * 2, v = ((y / H - R.y) / R.h - .5) * 2, e = Math.abs(u) ** 2.6 + Math.abs(v) ** 2.6, p = lab(LIN[px[i]], LIN[px[i + 1]], LIN[px[i + 2]]);
    if (e < 1) dentro.push([p, e]); else if (Math.abs(u) > 1.04 || Math.abs(v) > 1.04 || e > 1.7) fora.push(p);
  }
  // fundo: 5 cores principais do lado de fora
  let c = []; if (fora.length > 200) { c = [.1, .3, .5, .7, .9].map(q => [...fora[Math.floor(q * fora.length)]]); for (let v = 0; v < 8; v++) { const a = c.map(() => [0, 0, 0, 0]); for (const p of fora) { let b = 0, bd = 9; c.forEach((q, k) => { const d = dist(p, q); if (d < bd) { bd = d; b = k; } }); a[b][3]++; for (let j = 0; j < 3; j++) a[b][j] += p[j]; } c = a.map((x, k) => x[3] ? x.slice(0, 3).map(y => y / x[3]) : c[k]); } }
  const s = []; for (const [p, e] of dentro) if (e < .45 || !c.some(q => dist(p, q) < .045 ** 2)) s.push(...p); return s.length > 900 ? s : dentro.flatMap(d => d[0]);
}
// Pixels da textura que aparecem no prato. uso: mascara opcional (Uint8, lado M) feita por usoDaTextura
export function pontosDaTextura(px, W, H, uso, M) {
  const s = [], passo = Math.max(1, Math.round(Math.sqrt(W * H / 60000)));
  for (let y = 0; y < H; y += passo) for (let x = 0; x < W; x += passo) { if (uso && !uso[Math.floor(y / H * M) * M + Math.floor(x / W * M)]) continue; const i = (y * W + x) * 4; s.push(...lab(LIN[px[i]], LIN[px[i + 1]], LIN[px[i + 2]])); } return s;
}
// uv(i) -> [u,v]; ind: indices dos triangulos. Marca so as partes da textura usadas pela malha
export function usoDaTextura(uv, ind, M = 256, m = new Uint8Array(M * M)) {
  for (let t = 0; t < ind.length; t += 3) { const [a, b, c] = [uv(ind[t]), uv(ind[t + 1]), uv(ind[t + 2])].map(p => [(p[0] - Math.floor(p[0])) * M, (p[1] - Math.floor(p[1])) * M]);
    const x0 = Math.floor(Math.min(a[0], b[0], c[0])), x1 = Math.min(M - 1, Math.floor(Math.max(a[0], b[0], c[0]))), y0 = Math.floor(Math.min(a[1], b[1], c[1])), y1 = Math.min(M - 1, Math.floor(Math.max(a[1], b[1], c[1])));
    const d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { if (d) { const X = x + .5, Y = y + .5, l = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d, n = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d; if ((l < 0 || n < 0 || l + n > 1) && (x1 - x0 > 1 || y1 - y0 > 1)) continue; } m[y * M + x] = 1; } } return m;
}
// Quanto cada familia tem de mudar para chegar na foto: claridade, giro do matiz e intensidade
export function comparar(modelo, foto) {
  const MIN = .01; let L = 0, n = 0;
  const f = FAMILIAS.map((F, k) => { const m = modelo[k], p = foto[k], ok = !F.fixo && m.peso > MIN && p.peso > MIN, x = {id: F.id, nome: F.nome, ok, peso: m.peso, L: m.L, dL: [0, 0, 0], dh: 0, kc: 1, antes: 0};
    if (!ok) return x; x.dL = m.L.map((y, i) => lim(p.L[i] - y, -.12, .1)); x.dh = lim(Math.atan2(Math.sin(p.h - m.h), Math.cos(p.h - m.h)), -.42, .42); x.kc = lim(p.c / Math.max(.01, m.c), .8, 1.5);
    const a = tomDe(m), b = tomDe(p); x.antes = Math.sqrt(dist(a, b)); x.de = a; x.para = [a[0] + x.dL[1], m.c * x.kc * Math.cos(m.h + x.dh), m.c * x.kc * Math.sin(m.h + x.dh)]; L += x.dL[1] * m.peso; n += m.peso; return x; });
  const g = n ? L / n * .5 : 0; f.forEach((x, k) => { if (!x.ok && !FAMILIAS[k].fixo) x.dL = [g, g, g]; }); return f; // sem par na foto: so acompanha a claridade
}
// Tabela de cor 33x33x33: rapida e sem degraus
export function tabela(f, forca = 1) {
  const N = 33, t = new Float32Array(N ** 3 * 3), w = new Float64Array(f.length); let o = 0;
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const p = lab(lin(r / 32), lin(g / 32), lin(b / 32)); pesos(p, w); let L = 0, h = 0, k = 0;
    f.forEach((x, i) => { if (w[i] < 1e-4) return; const y = p[0] < x.L[1] ? 0 : 1, u = lim((p[0] - x.L[y]) / Math.max(.02, x.L[y + 1] - x.L[y]), 0, 1); L += w[i] * (x.dL[y] * (1 - u) + x.dL[y + 1] * u); h += w[i] * x.dh; k += w[i] * Math.log(x.kc); });
    // preto continua preto (clarear quase nao mexe no escuro) e branco puro continua branco
    const e = (L > 0 ? lim((p[0] - .12) / .4, 0, 1) : lim(p[0] / .12, 0, 1)) * lim((1 - p[0]) / .12, 0, 1), c = Math.cos(h * forca), s = Math.sin(h * forca), q = Math.exp(k * forca), v = deLab(lim(p[0] + L * forca * e, 0, 1), (p[1] * c - p[2] * s) * q, (p[1] * s + p[2] * c) * q);
    for (const y of v) t[o++] = srgb(lim(y, 0, 1)) * 255;
  } return t;
}
export function aplicar(px, t, saida = new Uint8ClampedArray(px.length)) {
  const N = 33, e = 32 / 255;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] * e, g = px[i + 1] * e, b = px[i + 2] * e, r0 = Math.min(31, r | 0), g0 = Math.min(31, g | 0), b0 = Math.min(31, b | 0), u = r - r0, v = g - g0, z = b - b0, k = ((b0 * N + g0) * N + r0) * 3, G = N * 3, B = N * N * 3;
    for (let j = 0; j < 3; j++) { const q = k + j, a = t[q] * (1 - u) + t[q + 3] * u, c = t[q + G] * (1 - u) + t[q + G + 3] * u, d = t[q + B] * (1 - u) + t[q + B + 3] * u, h = t[q + B + G] * (1 - u) + t[q + B + G + 3] * u; saida[i + j] = (a * (1 - v) + c * v) * (1 - z) + (d * (1 - v) + h * v) * z; }
    saida[i + 3] = px[i + 3];
  } return saida;
}
// Quanto a comida brilha na foto (0 a 1): pontos bem mais claros que a vizinhanca
export function brilhoDaFoto(px, W, H, recorte) {
  const R = recorte ?? {x: .05, y: .05, w: .9, h: .9}, p = Math.max(2, Math.round(R.w * W / 110)); let n = 0, b = 0; const L = (x, y) => { const i = (lim(y, 0, H - 1) * W + lim(x, 0, W - 1)) * 4; return lab(LIN[px[i]], LIN[px[i + 1]], LIN[px[i + 2]])[0]; };
  for (let y = Math.round((R.y + R.h * .12) * H); y < (R.y + R.h * .88) * H; y += p >> 1) for (let x = Math.round((R.x + R.w * .12) * W); x < (R.x + R.w * .88) * W; x += p >> 1) { n++; const c = L(x, y), v = (L(x - 2 * p, y) + L(x + 2 * p, y) + L(x, y - 2 * p) + L(x, y + 2 * p)) / 4; if (c > .72 && c - v > .13) b++; }
  return Math.round(lim(.25 + b / (n || 1) * 9, .25, .85) * 100) / 100;
}
// Mapa de brilho: R = molhado (clearcoat), G = rugosidade, B = metal (0), A = reflexo (specular)
export function mapaBrilho(px, W, H, brilho, saida = new Uint8ClampedArray(px.length)) {
  const w = new Float64Array(FAMILIAS.length), R0 = .62 - .34 * brilho;
  for (let i = 0; i < px.length; i += 4) { pesos(lab(LIN[px[i]], LIN[px[i + 1]], LIN[px[i + 2]]), w); let m = 0; for (let k = 0; k < w.length; k++) m += w[k] * FAMILIAS[k].molhado; saida[i] = m * 255; saida[i + 1] = (.9 + (R0 - .9) * m) * 255; saida[i + 2] = 0; saida[i + 3] = (.04 + .96 * m) * 255; } return saida;
}
export const material = b => ({especular: b, verniz: Math.max(.001, b * .55), rugosidadeVerniz: .24 - .1 * b});
// Resumo para mostrar na tela
export function resumo(f) { const v = f.filter(x => x.ok), n = v.reduce((s, x) => s + x.peso, 0), m = v.reduce((s, x) => s + x.antes * x.peso, 0) / (n || 1); return {familias: v.map(x => x.nome), distancia: Math.round(m * 1000) / 10, coberto: Math.round(n * 100), parecido: v.length > 1 && n / (f.filter(x => x.id !== 'neutro').reduce((s, x) => s + x.peso, 0) || 1) > .5}; }
export const corDe = p => deLab(...p).map(y => Math.round(srgb(lim(y, 0, 1)) * 255));
