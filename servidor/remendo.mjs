// Completa o que o vídeo não mostrou. O KIRI preenche esses pedaços com um borrão liso.
// Aqui a comida é "desenrolada" como o rótulo de uma lata, o borrão é achado e o desenho continua com um pedaço
// verdadeiro da própria comida, tirado de outro lado. Não espelha: espelho deixa um desenho de borboleta na emenda.
import sharp from 'sharp';

const lim = (x, a, b) => Math.min(b, Math.max(a, x)), PI = Math.PI;

// Média numa janela de raio r (soma acumulada). volta: a imagem emenda dos lados
export function borrar(a, W, H, r, volta = false) {
  const t = new Float32Array(W * H), o = new Float32Array(W * H), n = 2 * r + 1;
  for (let y = 0; y < H; y++) { let s = 0; const v = x => a[y * W + (volta ? (x + W * 4) % W : lim(x, 0, W - 1))]; for (let x = -r; x <= r; x++) s += v(x); for (let x = 0; x < W; x++) { t[y * W + x] = s / n; s += v(x + r + 1) - v(x - r); } }
  for (let x = 0; x < W; x++) { let s = 0; const v = y => t[lim(y, 0, H - 1) * W + x]; for (let y = -r; y <= r; y++) s += v(y); for (let y = 0; y < H; y++) { o[y * W + x] = s / n; s += v(y + r + 1) - v(y - r); } }
  return o;
}

// Malha + cor + quanto detalhe fino cada pedaço da textura tem
export async function ler(doc) {
  const partes = [], tex = new Map();
  for (const no of doc.getRoot().listNodes()) {
    if (!no.getMesh()) continue; const m = no.getWorldMatrix();
    for (const p of no.getMesh().listPrimitives()) {
      const pos = p.getAttribute('POSITION'), uv = p.getAttribute('TEXCOORD_0'), t = p.getMaterial()?.getBaseColorTexture(); if (!pos || !uv || !t || !p.getIndices()) continue;
      if (!tex.has(t)) {
        const { data: d, info: { width: w, height: h } } = await sharp(t.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true }), g = new Float32Array(w * h), l = new Float32Array(w * h);
        for (let i = 0; i < w * h; i++) g[i] = d[i * 3] * .3 + d[i * 3 + 1] * .59 + d[i * 3 + 2] * .11;
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; l[i] = Math.min(30, Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w])); }
        // o que já foi completado por nós conta como bom
        tex.set(t, { d, w, h, fino: p.getMaterial().getName() === 'remendo' ? new Float32Array(w * h).fill(30) : borrar(l, w, h, Math.max(3, Math.round(w / 200))) });
      }
      const n = pos.getCount(), P = new Float32Array(n * 3), U = new Float32Array(n * 2), v = [];
      for (let i = 0; i < n; i++) { pos.getElement(i, v); for (let k = 0; k < 3; k++) P[i * 3 + k] = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]; uv.getElement(i, v); U[i * 2] = v[0]; U[i * 2 + 1] = v[1]; }
      partes.push({ prim: p, M: m, P, U, I: p.getIndices().getArray(), t: tex.get(t) });
    }
  }
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; for (const { P } of partes) for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < min[k]) min[k] = P[i]; if (P[i] > max[k]) max[k] = P[i]; }
  return { partes, min, max };
}

// Desenha a malha num mapa plano. leva(x,y,z) -> [coluna, linha, altura]; fica o que está mais para fora
export function mapear(partes, W, H, leva, volta, raioDe) {
  const cor = new Float32Array(W * H * 3), alto = new Float32Array(W * H).fill(-1), fino = new Float32Array(W * H), q = [0, 0, 0];
  for (const { P, U, I, t } of partes) {
    const n = P.length / 3, S = new Float32Array(n * 3); for (let i = 0; i < n; i++) { leva(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], q); S.set(q, i * 3); }
    for (let k = 0; k < I.length; k += 3) {
      const A = I[k], B = I[k + 1], C = I[k + 2]; let x0 = S[A * 3], x1 = S[B * 3], x2 = S[C * 3]; const y0 = S[A * 3 + 1], y1 = S[B * 3 + 1], y2 = S[C * 3 + 1];
      if (volta) { if (x1 - x0 > W / 2) x1 -= W; else if (x0 - x1 > W / 2) x1 += W; if (x2 - x0 > W / 2) x2 -= W; else if (x0 - x2 > W / 2) x2 += W; }
      const mx = Math.min(x0, x1, x2), Mx = Math.max(x0, x1, x2); if (Mx - mx > W * .4) continue;
      const ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(ar) < 1e-9) continue;
      const X0 = volta ? Math.floor(mx) : Math.max(0, Math.floor(mx)), X1 = volta ? Math.ceil(Mx) : Math.min(W - 1, Math.ceil(Mx)), Y0 = Math.max(0, Math.floor(Math.min(y0, y1, y2))), Y1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        const u = ((x1 - x) * (y2 - y) - (x2 - x) * (y1 - y)) / ar, v = ((x2 - x) * (y0 - y) - (x0 - x) * (y2 - y)) / ar, w = 1 - u - v; if (u < -1e-3 || v < -1e-3 || w < -1e-3) continue;
        const r = raioDe ? raioDe(u * P[A * 3] + v * P[B * 3] + w * P[C * 3], u * P[A * 3 + 1] + v * P[B * 3 + 1] + w * P[C * 3 + 1], u * P[A * 3 + 2] + v * P[B * 3 + 2] + w * P[C * 3 + 2]) : u * S[A * 3 + 2] + v * S[B * 3 + 2] + w * S[C * 3 + 2], o = y * W + (volta ? (x + W) % W : x); if (r <= alto[o]) continue; alto[o] = r;
        let s = u * U[A * 2] + v * U[B * 2] + w * U[C * 2], z = u * U[A * 2 + 1] + v * U[B * 2 + 1] + w * U[C * 2 + 1]; s = (s - Math.floor(s)) * t.w - .5; z = (z - Math.floor(z)) * t.h - .5;
        const a = lim(Math.floor(s), 0, t.w - 2), b = lim(Math.floor(z), 0, t.h - 2), f = lim(s - a, 0, 1), g = lim(z - b, 0, 1), i = b * t.w + a;
        for (let c = 0; c < 3; c++) cor[o * 3 + c] = (t.d[i * 3 + c] * (1 - f) + t.d[i * 3 + 3 + c] * f) * (1 - g) + (t.d[(i + t.w) * 3 + c] * (1 - f) + t.d[(i + t.w) * 3 + 3 + c] * f) * g;
        fino[o] = t.fino[i];
      }
    }
  }
  // tapa furinhos de 1 ou 2 pontos entre triângulos
  for (let vez = 0; vez < 2; vez++) { const a = Float32Array.from(alto); for (let y = 1; y < H - 1; y++) for (let x = volta ? 0 : 1; x < (volta ? W : W - 1); x++) { const o = y * W + x; if (a[o] > 0) continue; const n = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].map(([i, j]) => (y + j) * W + (x + i + W) % W).filter(i => a[i] > 0); if (n.length < 5) continue; alto[o] = n.reduce((t, i) => t + a[i], 0) / n.length; fino[o] = fino[n[0]]; for (let c = 0; c < 3; c++) cor[o * 3 + c] = n.reduce((t, i) => t + cor[i * 3 + c], 0) / n.length; } }
  return { W, H, cor, alto, fino };
}

// Lado da comida desenrolado: coluna = direção em volta, linha = de cima para baixo (ângulo visto do meio da comida)
export function lados({ partes, min, max }, W = 2048) {
  const H = W / 2, c = [(min[0] + max[0]) / 2, min[1] + (max[1] - min[1]) * .45, (min[2] + max[2]) / 2], e = Math.max(max[0] - min[0], max[2] - min[2]) / (max[1] - min[1]);
  const leva = (x, y, z, q) => { x -= c[0]; y = (y - c[1]) * e; z -= c[2]; const r = Math.hypot(x, z); q[0] = (Math.atan2(x, z) / (2 * PI) + .5) * W; q[1] = (.5 - Math.atan2(y, r) / PI) * H; q[2] = Math.hypot(r, y); };
  return { ...mapear(partes, W, H, leva, true, (x, y, z) => Math.hypot(x - c[0], (y - c[1]) * e, z - c[2])), c, e, leva, volta: (col, lin, r, q) => { const a = (col / W - .5) * 2 * PI, b = (.5 - lin / H) * PI, h = r * Math.cos(b); q[0] = c[0] + h * Math.sin(a); q[1] = c[1] + r * Math.sin(b) / e; q[2] = c[2] + h * Math.cos(a); return q; } };
}
export const ver = (m, extra) => { const b = Buffer.alloc(m.W * m.H * 3); for (let i = 0; i < b.length; i++) b[i] = lim(Math.round(m.cor[i]), 0, 255); if (extra) for (let i = 0; i < m.W * m.H; i++) if (extra[i]) { b[i * 3] = 255; b[i * 3 + 2] = 255; } return sharp(b, { raw: { width: m.W, height: m.H, channels: 3 } }); };

// ---------- contas de imagem ----------
const amostra = (a, W, H, x, y, k, n, volta) => { const x0 = Math.floor(x), y0 = lim(Math.floor(y), 0, H - 1), y1 = Math.min(H - 1, y0 + 1), f = x - x0, g = lim(y - y0, 0, 1), c0 = volta ? ((x0 % W) + W) % W : lim(x0, 0, W - 1), c1 = volta ? (c0 + 1) % W : lim(x0 + 1, 0, W - 1); return (a[(y0 * W + c0) * n + k] * (1 - f) + a[(y0 * W + c1) * n + k] * f) * (1 - g) + (a[(y1 * W + c0) * n + k] * (1 - f) + a[(y1 * W + c1) * n + k] * f) * g; };
// Cresce (ou encolhe, se r < 0) a máscara
export function crescer(m, W, H, r, volta) { const f = new Float32Array(W * H), d = r < 0; for (let i = 0; i < f.length; i++) f[i] = m[i] ? 1 : 0; const b = borrar(f, W, H, Math.abs(r), volta), o = new Uint8Array(W * H); for (let i = 0; i < o.length; i++) o[i] = d ? b[i] > .999 : b[i] > .001; return o; }
// Pedaços ligados, do maior para o menor: [{n, x0, x1, y0, y1, id}]. Quem dá a volta na emenda pode ter x1 >= W
function pedacos(m, W, H, volta) {
  const id = new Int32Array(W * H), l = [], pilha = []; let c = 0;
  for (let i = 0; i < m.length; i++) { if (!m[i] || id[i]) continue; const p = { id: ++c, n: 0, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 }; pilha.push(i % W, (i / W) | 0); id[i] = c;
    while (pilha.length) { const y = pilha.pop(), x = pilha.pop(); p.n++; if (x < p.x0) p.x0 = x; if (x > p.x1) p.x1 = x; if (y < p.y0) p.y0 = y; if (y > p.y1) p.y1 = y; for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) { if (b < 0 || b >= H || (!volta && (a < 0 || a >= W))) continue; const o = b * W + ((a % W) + W) % W; if (m[o] && !id[o]) { id[o] = c; pilha.push(a, b); } } } l.push(p); }
  return { l: l.sort((a, b) => b.n - a.n), id };
}
// Espalha para dentro a diferença que existe na borda, perdendo força com a distância (alcance em pixels)
function espalhar(v, fixo, W, H, alcance, voltas = 400) { const k = 4 + 1 / alcance ** 2, a = Float32Array.from(v); for (let t = 0; t < voltas; t++) { let m = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (fixo[i]) continue; const n = (a[x ? i - 1 : i] + a[x < W - 1 ? i + 1 : i] + a[y ? i - W : i] + a[y < H - 1 ? i + W : i]) / k, d = (n - a[i]) * 1.8; a[i] += d; if (Math.abs(d) > m) m = Math.abs(d); } if (m < .02) break; } return a; }

// ---------- lados ----------
// Onde está o borrão. Devolve a máscara e a linha onde a comida encosta na mesa
export function borrao(p, min, max) {
  const { W, H, alto, fino } = p, v = [], pes = []; let topo = Math.round(H * .13);
  // começa onde a comida existe em quase toda a volta
  for (; topo < H / 2; topo += 4) { let k = 0; for (let x = 0; x < W; x += 8) if (alto[topo * W + x] > 0) k++; if (k > W / 8 * .6) break; }
  // a borda de baixo é onde a comida para de ser larga e começa o fundo
  const raio = (x, y) => { const r = alto[y * W + x]; return r > 0 ? r * Math.cos((.5 - y / H) * PI) : 0; };
  const pes1 = new Float32Array(W); for (let x = 0; x < W; x++) { let m = 0, u = 0; for (let y = H >> 1; y < H; y++) { const l = raio(x, y); if (l > m) m = l; if (l > m * .92) u = y; } pes1[x] = u; if (u) pes.push(u); } pes.sort((x, y) => x - y); const meioPe = pes[Math.floor(pes.length * .5)] ?? Math.round(H * .7);
  for (let y = topo; y < meioPe; y += 2) for (let x = 0; x < W; x += 2) { const i = y * W + x; if (alto[i] > 0) v.push(fino[i]); } v.sort((x, y) => x - y); const corte = (v[Math.floor(v.length * .7)] || 0) * .33, f = borrar(fino, W, H, Math.round(W / 170), true);
  // cada direção tem a sua altura de base. Onde a base é borrão, segue a dos vizinhos bons
  const bom = new Uint8Array(W); for (let x = 0; x < W; x++) { let k = 0, t = 0; for (let y = Math.round(pes1[x] - H * .05); y < pes1[x] - 3; y++) { t++; k += alto[y * W + x] > 0 && f[y * W + x] >= corte; } const chao = Math.min(H - 1, Math.round(pes1[x] + H * .012)); bom[x] = Math.abs(pes1[x] - meioPe) < H * .06 && k > t * .6 && alto[chao * W + x] > 0; } // sem fundo embaixo = buraco, não é base
  // a base é reta: em volta, a altura dela forma uma onda suave. Ajusta a onda e ignora o que foge do padrão
  const PE = new Float32Array(W).fill(meioPe), cs = []; for (let x = 0; x < W; x += 4) if (bom[x]) cs.push([x / W * 2 * PI, pes1[x]]);
  if (cs.length > W / 4 * .2) { let usa = cs, k = [meioPe, 0, 0]; for (let vez = 0; vez < 6; vez++) { const S = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; for (const [t, y] of usa) { const v = [1, Math.cos(t), Math.sin(t)]; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) S[i][j] += v[i] * v[j]; S[i][3] += v[i] * y; } } S[1][1] += usa.length * .02; S[2][2] += usa.length * .02; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (j !== i) { const q = S[j][i] / S[i][i]; for (let l = i; l < 4; l++) S[j][l] -= q * S[i][l]; } k = S.map((l, i) => l[3] / l[i]); const erro = ([t, y]) => Math.abs(k[0] + k[1] * Math.cos(t) + k[2] * Math.sin(t) - y), es = cs.map(erro).sort((p, q) => p - q), lm = Math.max(4, es[Math.floor(es.length * .6)] * 1.6); usa = cs.filter(c => erro(c) < lm); }
    for (let x = 0; x < W; x++) { const t = x / W * 2 * PI; PE[x] = k[0] + lim(k[1] * Math.cos(t) + k[2] * Math.sin(t), -H * .06, H * .06); } }
  const pe = Math.round(PE.reduce((x, y) => Math.max(x, y), 0));
  let m = new Uint8Array(W * H); for (let y = topo; y <= pe; y++) for (let x = 0; x < W; x++) { const i = y * W + x; m[i] = y <= PE[x] && (alto[i] <= 0 || f[i] < corte); }
  m = crescer(crescer(crescer(m, W, H, Math.round(W / 130), true), W, H, -Math.round(W / 80), true), W, H, Math.round(W / 70), true); for (let i = 0; i < m.length; i++) if (i < topo * W || (i / W | 0) > PE[i % W]) m[i] = 0;
  const { l, id } = pedacos(m, W, H, true), fica = new Set(l.filter(x => x.n > W * (pe - topo) * .006).map(x => x.id)); for (let i = 0; i < m.length; i++) if (m[i] && !fica.has(id[i])) m[i] = 0;
  return { m, pe, PE, topo, corte };
}
// Casa as camadas de duas colunas (pão com pão, carne com carne): para cada linha, quantas linhas subir ou descer
function casar(A, B, n, J) {
  const L = 2 * J + 1, c = new Float32Array(n * L), de = new Int8Array(n * L); const e = (y, j) => { const b = y + j; if (b >= n) return 9000; let s = 0; for (let k = 0; k < 4; k++) { const d = A[(y + J) * 4 + k] - B[(b + J) * 4 + k]; s += d * d; } return Math.min(9000, s); };
  for (let y = 0; y < n; y++) for (let j = 0; j < L; j++) { let m = 1e12, t = 0; if (!y) m = 0; else for (let k = y % 2 ? 0 : -1; k <= (y % 2 ? 0 : 1); k++) { const i = j + k; if (i < 0 || i >= L) continue; const w = c[(y - 1) * L + i] + Math.abs(k) * 1200; if (w < m) { m = w; t = k; } } c[y * L + j] = m + e(y, j - J) + Math.abs(j - J) * (y > n * .93 ? 3000 : 45); de[y * L + j] = t; }
  let b = 0; for (let j = 1; j < L; j++) if (c[(n - 1) * L + j] < c[(n - 1) * L + b]) b = j; const custo = c[(n - 1) * L + b] / n, r = new Float32Array(n); for (let y = n - 1; y >= 0; y--) { r[y] = b - J; b += de[y * L + b]; }
  return { custo, r: borrar(borrar(r, 1, n, 3), 1, n, 3) };
}
const curva = (a, y) => { const i = lim(Math.floor(y), 0, a.length - 2), f = lim(y - i, 0, 1); return a[i] * (1 - f) + a[i + 1] * f; };

// Completa um trecho [x0, x1] do rótulo. Muda cor e raio no próprio mapa. Devolve o peso do remendo em cada ponto
function completar(p, ruim, x0, x1, y0, pe, PE, passo = 8) {
  const { W, H, cor, alto } = p, w = Math.ceil(W / passo), n = Math.ceil((pe - y0) / passo) + 1, faixa = Math.max(2, Math.round(w * .012)), larg = Math.ceil((x1 - x0) / passo), a0 = Math.floor(x0 / passo), J = Math.round(n * .4);
  // versão pequena do rótulo para procurar rápido
  const C = new Float32Array(w * (n + J) * 4), mau = new Uint8Array(w * (n + J)); let rm = 0, rn = 0; // J linhas a mais em cima, para poder deslizar
  for (let y = 0; y < n + J; y++) for (let x = 0; x < w; x++) { let k = 0, f = 0; const s = [0, 0, 0, 0]; for (let b = 0; b < passo; b += 2) for (let a = 0; a < passo; a += 2) { const X = (x * passo + a) % W, Y = lim(y0 + (y - J) * passo + b, 0, pe), i = Y * W + X; if (ruim[i] || alto[i] <= 0) f++; else { k++; for (let c = 0; c < 3; c++) s[c] += cor[i * 3 + c]; s[3] += alto[i]; } } const o = y * w + x; mau[o] = f > 3; if (k) { for (let c = 0; c < 4; c++) C[o * 4 + c] = s[c] / k; rm += s[3] / k; rn++; } }
  rm /= rn; for (let i = 0; i < w * (n + J); i++) { const [a, b, c] = [C[i * 4], C[i * 4 + 1], C[i * 4 + 2]], l = (a + b + c) / 3 + 12; C[i * 4] = l * .45; C[i * 4 + 1] = (a - b) / l * 110; C[i * 4 + 2] = ((a + b) / 2 - c) / l * 75; C[i * 4 + 3] = C[i * 4 + 3] / rm * 200; } // tom da cor e relevo contam mais que a claridade
  // borda do buraco em cada linha (sem buraco na linha: usa a mais próxima)
  let E = new Float32Array(n).fill(-1), D = new Float32Array(n).fill(-1); for (let y = 0; y < n; y++) for (let x = 0; x <= larg; x++) if (mau[(y + J) * w + (((a0 + x) % w) + w) % w]) { if (E[y] < 0) E[y] = x; D[y] = x; }
  const tapar = v => { let u = -1; for (let y = 0; y < n; y++) if (v[y] >= 0) { if (u < 0) for (let k = 0; k < y; k++) v[k] = v[y]; u = y; } else if (u >= 0) v[y] = v[u]; return borrar(v, 1, n, 2); }; E = tapar(E); D = tapar(D);
  // de onde vem cada coluna do remendo. vira: pedaço virado, só se vier de longe (perto da emenda viraria espelho)
  const onde = (x, d, vira) => a0 + d + (vira ? larg - x : x), pos = x => ((x % w) + w) % w;
  const coluna = (B, d, vira, sinal) => { const r = new Float32Array((n + J) * 4); for (let y = 0; y < n + J; y++) { let k = 0; const x = Math.round(B[Math.max(0, y - J)]) + sinal; for (let j = 0; j < faixa * 3 && k < faixa; j++) { const o = y * w + pos(onde(x + sinal * j, d, vira)); if (mau[o]) continue; k++; for (let c = 0; c < 4; c++) r[y * 4 + c] += C[o * 4 + c]; } if (k) for (let c = 0; c < 4; c++) r[y * 4 + c] /= k; else if (y) for (let c = 0; c < 4; c++) r[y * 4 + c] = r[(y - 1) * 4 + c]; } return r; };
  const esq = coluna(E, 0, false, -1), dir = coluna(D, 0, false, 1);
  let melhor = null; for (const vira of [false, true]) { const margem = Math.round(vira ? w * .08 : faixa); for (let d = larg + margem; d <= w - larg - margem; d++) {
    let mal = 0, k = 0; for (let y = 0; y < n; y++) for (let x = Math.round(E[y]) - faixa; x <= D[y] + faixa; x++) { k++; mal += mau[(y + J) * w + pos(onde(x, d, vira))]; } mal /= k; if (mal > .05) continue;
    const e = casar(esq, coluna(E, d, vira, -1), n, J), g = casar(dir, coluna(D, d, vira, 1), n, J), longe = Math.min(d, w - d) / w, q = e.custo + g.custo + mal * 9000 + Math.max(0, .3 - longe) * 1500; if (!melhor || q < melhor.q) melhor = { q, d, vira, e: e.r, g: g.r };
  } }
  if (!melhor) return null;
  // copia com as camadas alinhadas e acerta a diferença que sobrou nas bordas
  const pena = Math.round(W * .011), X0 = x0 - pena * 3, X1 = x1 + pena * 3, LW = X1 - X0 + 1, Y0 = Math.max(0, y0 - pena * 3), LH = pe - Y0 + 1, N = 4, novo = new Float32Array(LW * LH * N), tem = new Uint8Array(LW * LH);
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const Y = Y0 + y, X = X0 + x, l = (Y - y0) / passo, xe = curva(E, l) * passo + a0 * passo, xd = Math.max(xe + 1, curva(D, l) * passo + a0 * passo), t = lim((X - xe) / (xd - xe), 0, 1), u = t * t * (3 - 2 * t), sx = melhor.vira ? (a0 * 2 + melhor.d + larg + 1) * passo - X : X + melhor.d * passo, cs = ((Math.round(sx) % W) + W) % W, cX = ((X % W) + W) % W, rp = lim((Y - (PE[cX] - (pe - y0) * .3)) / ((pe - y0) * .3), 0, 1), sy = lim(Y + (curva(melhor.e, l) * (1 - u) + curva(melhor.g, l) * u) * passo * (1 - rp ** 4) + (PE[cs] - PE[cX]) * rp * rp, 0, PE[cs] - 1), i = y * LW + x, o = Math.round(sy) * W + ((Math.round(sx) % W) + W) % W; tem[i] = alto[o] > 0 && !ruim[o]; for (let c = 0; c < 3; c++) novo[i * N + c] = amostra(cor, W, H, sx, sy, c, 3, true); novo[i * N + 3] = tem[i] ? alto[o] : 0; }
  // o miolo é todo do remendo; em volta há uma passagem curta
  const m = new Uint8Array(LW * LH); for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) m[y * LW + x] = ruim[(Y0 + y) * W + (((X0 + x) % W) + W) % W];
  const cheio = crescer(m, LW, LH, Math.round(pena * .6)), f = new Float32Array(LW * LH); { const g = new Float32Array(LW * LH); const c2 = crescer(cheio, LW, LH, pena); for (let i = 0; i < g.length; i++) g[i] = c2[i]; const b = borrar(g, LW, LH, pena); for (let i = 0; i < f.length; i++) f[i] = cheio[i] ? 1 : c2[i] ? b[i] ** 1.5 : 0; }
  const s = 8, sw = Math.ceil(LW / s), sh = Math.ceil(LH / s), fixo = new Uint8Array(sw * sh), dif = Array.from({ length: 4 }, () => new Float32Array(sw * sh));
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let k = 0; const t = [0, 0, 0, 0]; for (let b = 0; b < s; b += 2) for (let a = 0; a < s; a += 2) { const xx = x * s + a, yy = y * s + b; if (xx >= LW || yy >= LH) continue; const i = yy * LW + xx, o = (Y0 + yy) * W + (((X0 + xx) % W) + W) % W; if (m[i] || !tem[i] || alto[o] <= 0) continue; k++; for (let c = 0; c < 3; c++) t[c] += cor[o * 3 + c] - novo[i * N + c]; t[3] += alto[o] / novo[i * N + 3] - 1; } const j = y * sw + x; if (k > 3) { fixo[j] = 1; for (let c = 0; c < 4; c++) dif[c][j] = c < 3 ? lim(t[c] / k, -60, 60) : lim(t[c] / k, -.25, .25); } }
  const suave = dif.map((d, c) => espalhar(borrar(d, sw, sh, 1), fixo, sw, sh, W * (c < 3 ? .035 : .06) / s));
  const peso = new Float32Array(W * H);
  for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const i = y * LW + x, a = f[i]; if (!a || !tem[i]) continue; const col = (((X0 + x) % W) + W) % W, o = (Y0 + y) * W + col; if (Y0 + y > PE[col] + 1) continue; const sx = x / s - .5, sy = y / s - .5; for (let c = 0; c < 3; c++) { const v = novo[i * N + c] + amostra(suave[c], sw, sh, sx, sy, 0, 1); cor[o * 3 + c] = alto[o] > 0 && a < 1 ? cor[o * 3 + c] * (1 - a) + v * a : v; } const r = novo[i * N + 3] * (1 + amostra(suave[3], sw, sh, sx, sy, 0, 1)); alto[o] = alto[o] > 0 && a < 1 ? alto[o] * (1 - a) + r * a : r; peso[o] = a; }
  peso.modo = `${melhor.vira ? 'virado' : 'direto'} ${Math.round(melhor.d / w * 360)} graus, encaixe ${Math.round(melhor.q)}`; return peso;
}

export function remendarLados(p, min, max) {
  const b = borrao(p, min, max), { W, H } = p, tudo = new Float32Array(W * H), { m, pe, PE } = b, faltou = Uint8Array.from(m); let graus = 0; const modos = [];
  for (let vez = 0; vez < 6; vez++) {
    const { l } = pedacos(faltou, W, H, true); if (!l.length || l[0].n < W * 2) break; let { x0, x1, y0 } = l[0]; if (x1 - x0 >= W) x1 = x0 + W - 1; const lado = Math.round(W * .36);
    // buraco muito largo: completa um pedaço de cada vez, a partir da borda boa
    if (x1 - x0 > lado) x1 = x0 + lado;
    const peso = completar(p, faltou, x0, x1, y0, pe, PE); if (!peso) break; graus += (x1 - x0) / W * 360; modos.push(peso.modo); let mexeu = 0; for (let i = 0; i < peso.length; i++) if (peso[i]) { tudo[i] = Math.max(tudo[i], peso[i]); if (faltou[i] && peso[i] > .99) { faltou[i] = 0; mexeu++; } } if (!mexeu) break;
  }
  return { peso: tudo, graus: Math.round(graus), modos, ...b };
}

// ---------- topo ----------
// Vista de cima. Só entra o que está na parte alta da comida
export function topo({ partes, min, max }, W = 1024) {
  const a = Math.max(max[0] - min[0], max[2] - min[2]) * 1.02, cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2, base = min[1];
  const leva = (x, y, z, q) => { q[0] = ((x - cx) / a + .5) * W; q[1] = ((z - cz) / a + .5) * W; q[2] = y - base; }, m = mapear(partes, W, W, leva, false);
  return { ...m, leva, volta: (c, l, alt, q) => { q[0] = cx + (c / W - .5) * a; q[1] = base + alt; q[2] = cz + (l / W - .5) * a; return q; } };
}
export function remendarTopo(p, altura) {
  const { W, H, cor, alto, fino } = p, zona = new Uint8Array(W * H), v = []; for (let i = 0; i < zona.length; i++) zona[i] = alto[i] > altura * .62; const dentro = crescer(zona, W, H, -Math.round(W * .02)); let area = 0;
  for (let i = 0; i < zona.length; i++) if (dentro[i]) { area++; if (i % 3 === 0) v.push(fino[i]); } if (area < W * H * .03) return null; v.sort((a, b) => a - b); const corte = v[Math.floor(v.length * .7)] * .33, f = borrar(fino, W, H, Math.round(W / 130));
  let m = new Uint8Array(W * H); for (let i = 0; i < m.length; i++) m[i] = dentro[i] && f[i] < corte; m = crescer(crescer(crescer(m, W, H, Math.round(W / 100)), W, H, -Math.round(W / 100)), W, H, Math.round(W / 26));
  const { l, id } = pedacos(m, W, H, false), bons = l.filter(x => x.n > area * .003), n = bons.reduce((t, x) => t + x.n, 0); if (!bons.length || n > area * .6) return null; const peso = new Float32Array(W * H);
  // cola um pedaço verdadeiro em cima de um trecho (b). falta: tudo que ainda está borrado e não serve de guia
  const colar = (b, dono, falta, passos, giros, limite) => {
    const pena = Math.round(W * .012), x0 = Math.max(0, b.x0 - pena * 2), x1 = Math.min(W - 1, b.x1 + pena * 2), y0 = Math.max(0, b.y0 - pena * 2), y1 = Math.min(H - 1, b.y1 + pena * 2), w = x1 - x0 + 1, h = y1 - y0 + 1, buraco = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) buraco[y * w + x] = dono((y0 + y) * W + x0 + x);
    // procura o pedaço de cima que combina melhor com a volta do buraco (pode girar)
    const cheio = crescer(buraco, w, h, Math.round(pena * .5)), fora = crescer(cheio, w, h, pena), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, borda = [], miolo = []; for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) { const i = y * w + x; if (fora[i] && !falta[(y0 + y) * W + x0 + x]) borda.push([x + x0 - cx, y + y0 - cy]); if (fora[i]) miolo.push([x + x0 - cx, y + y0 - cy]); }
    let melhor = null; const pega = (X, Y) => X < 0 || Y < 0 || X >= W || Y >= H ? -1 : (Y | 0) * W + (X | 0);
    for (let g = 0; g < giros; g++) { const c = Math.cos(g * 2 * PI / giros), s = Math.sin(g * 2 * PI / giros); for (let Y = 0; Y < H; Y += passos) for (let X = 0; X < W; X += passos) {
      if (!dentro[Y * W + X] || Math.hypot(X - cx, Y - cy) < 12) continue; let ok = true; for (let k = 0; k < miolo.length; k += 5) { const [a, d] = miolo[k], o = pega(X + a * c - d * s, Y + a * s + d * c); if (o < 0 || !zona[o] || m[o]) { ok = false; break; } } if (!ok) continue;
      let q = 0, md = [0, 0, 0], k = 0; for (let t = 0; t < borda.length; t += 2) { const [a, d] = borda[t], o = pega(X + a * c - d * s, Y + a * s + d * c), e = pega(cx + a, cy + d); if (o < 0 || e < 0) { q = 1e9; break; } k++; for (let j = 0; j < 3; j++) { const z = cor[e * 3 + j] - cor[o * 3 + j]; md[j] += z; q += z * z; } } if (!k) continue; const mm = md.reduce((t, z) => t + (z / k) ** 2, 0); q = q / k - mm * .6; if (!melhor || q < melhor.q) melhor = { q, X, Y, c, s }; } }
    if (!melhor || !borda.length) return false;
    const novo = new Float32Array(w * h * 3), s = 4, sw = Math.ceil(w / s), sh = Math.ceil(h / s), fixo = new Uint8Array(sw * sh), dif = [0, 1, 2].map(() => new Float32Array(sw * sh));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = x + x0 - cx, d = y + y0 - cy; for (let j = 0; j < 3; j++) novo[(y * w + x) * 3 + j] = amostra(cor, W, H, melhor.X + a * melhor.c - d * melhor.s, melhor.Y + a * melhor.s + d * melhor.c, j, 3); }
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { let k = 0; const t = [0, 0, 0]; for (let b2 = 0; b2 < s; b2++) for (let a = 0; a < s; a++) { const xx = x * s + a, yy = y * s + b2; if (xx >= w || yy >= h) continue; const i = yy * w + xx, o = (y0 + yy) * W + x0 + xx; if (falta[o] || !zona[o]) continue; k++; for (let j = 0; j < 3; j++) t[j] += cor[o * 3 + j] - novo[i * 3 + j]; } if (k > 4) { fixo[y * sw + x] = 1; for (let j = 0; j < 3; j++) dif[j][y * sw + x] = lim(t[j] / k, -limite, limite); } }
    const suave = dif.map(d => { const b3 = new Float32Array(sw * sh); for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { if (!fixo[y * sw + x]) continue; let t = 0, k = 0; for (let c = -2; c <= 2; c++) for (let e = -2; e <= 2; e++) { const xx = x + e, yy = y + c; if (xx < 0 || yy < 0 || xx >= sw || yy >= sh || !fixo[yy * sw + xx]) continue; t += d[yy * sw + xx]; k++; } b3[y * sw + x] = t / k; } return espalhar(b3, fixo, sw, sh, 60); });
    const g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = fora[i]; const bl = borrar(g, w, h, pena);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = (y0 + y) * W + x0 + x, a = cheio[i] ? 1 : fora[i] ? bl[i] ** 1.5 : 0; if (!a || !zona[o] || (falta[o] && !buraco[i])) continue; for (let j = 0; j < 3; j++) cor[o * 3 + j] = cor[o * 3 + j] * (1 - a) + (novo[i * 3 + j] + amostra(suave[j], sw, sh, x / s - .5, y / s - .5, 0, 1)) * a; peso[o] = Math.max(peso[o], a); }
    return true;
  };
  const falta = Uint8Array.from(m); for (let i = 0; i < m.length; i++) if (m[i] && !dentro[i]) falta[i] = m[i] = 0;
  for (const b of bons.slice(0, 6)) {
    if (colar(b, i => id[i] === b.id && m[i], falta, 8, 12, 60)) { for (let i = 0; i < m.length; i++) if (id[i] === b.id) falta[i] = 0; continue; }
    // borrão grande demais para um pedaço só: completa de fora para dentro, em discos
    const R = Math.round(W * .05); for (let vez = 0; vez < 90; vez++) {
      let pr = null; for (let y = b.y0; y <= b.y1; y += 3) for (let x = b.x0; x <= b.x1; x += 3) { const o = y * W + x; if (!falta[o] || id[o] !== b.id) continue; let k = 0, t = 0; for (let g = 0; g < 16; g++) { const X = Math.round(x + R * Math.cos(g * PI / 8)), Y = Math.round(y + R * Math.sin(g * PI / 8)), q = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; t++; k += !falta[q] && zona[q]; } if (!pr || k > pr.k) pr = { k, x, y }; } if (!pr) break;
      const disco = { x0: Math.max(0, pr.x - R), x1: Math.min(W - 1, pr.x + R), y0: Math.max(0, pr.y - R), y1: Math.min(H - 1, pr.y + R) }, no = i => falta[i] && id[i] === b.id && Math.hypot(i % W - pr.x, (i / W | 0) - pr.y) <= R, lista = []; for (let y = disco.y0; y <= disco.y1; y++) for (let x = disco.x0; x <= disco.x1; x++) if (no(y * W + x)) lista.push(y * W + x);
      colar(disco, no, falta, Math.max(6, Math.round(W / 110)), 8, 24); for (const i of lista) falta[i] = 0;
    }
  }
  // o borrão também deixa um bico no topo: refaz a curva seguindo a comida em volta
  const larga = crescer(m, W, H, Math.round(W * .03)), S = Array.from({ length: 4 }, () => new Float64Array(5)); for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const o = y * W + x; if (!larga[o] || m[o] || !zona[o]) continue; const X = x / W - .5, Y = y / W - .5, v = [1, X, Y, X * X + Y * Y]; for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) S[i][j] += v[i] * v[j]; S[i][4] += v[i] * alto[o]; } }
  for (let i = 0; i < 4; i++) { let k = i; for (let j = i + 1; j < 4; j++) if (Math.abs(S[j][i]) > Math.abs(S[k][i])) k = j; [S[i], S[k]] = [S[k], S[i]]; if (Math.abs(S[i][i]) < 1e-12) return peso; for (let j = 0; j < 4; j++) if (j !== i) { const q = S[j][i] / S[i][i]; for (let l = i; l < 5; l++) S[j][l] -= q * S[i][l]; } } const K = S.map((l, i) => l[4] / l[i]);
  const g = new Float32Array(W * H); for (let i = 0; i < g.length; i++) g[i] = m[i]; const gg = borrar(g, W, H, Math.round(W * .015)); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * W + x; if (peso[o] <= 0) continue; const X = x / W - .5, Y = y / W - .5, c = K[0] + K[1] * X + K[2] * Y + K[3] * (X * X + Y * Y), a = m[o] ? Math.min(1, gg[o] * 1.3) : 0; if (Math.abs(c - alto[o]) < altura * .12) alto[o] = alto[o] * (1 - a) + c * a; }
  return peso;
}

// ---------- vira 3D ----------
// Tira a malha borrada e põe uma malha nova, com o desenho completo, encostada na antiga
async function encaixar(doc, m, p, peso, { volta, passo, apaga, folga, saia, PE }) {
  const { W, H, cor } = p; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const col = new Uint8Array(W); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (peso[y * W + x] > 0) { col[x] = 1; if (y < y0) y0 = y; if (y > y1) y1 = y; } if (y1 < 0) return;
  // começa no maior vão vazio, para não cortar o remendo na emenda do rótulo
  let ini = 0; if (volta) { let v = 0, mv = -1; for (let x = 0; x < W * 2; x++) { if (col[x % W]) v = 0; else if (++v > mv && v < W) { mv = v; ini = (x + 1) % W; } } } for (let x = 0; x < W; x++) if (col[(x + ini) % W]) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
  const alt = borrar(p.alto, W, H, 1, volta), LW = x1 - x0 + 1, LH = y1 - y0 + 1, px = Buffer.alloc(LW * LH * 3); for (let y = 0; y < LH; y++) for (let x = 0; x < LW; x++) { const o = (y0 + y) * W + (x0 + x + ini) % W; for (let c = 0; c < 3; c++) px[(y * LW + x) * 3 + c] = lim(Math.round(cor[o * 3 + c]), 0, 255); }
  const nx = Math.ceil((LW - 1) / passo) + 1, ny = Math.ceil((LH - 1) / passo) + 1, id = new Int32Array(nx * (ny + 1)).fill(-1), P = [], U = [], I = [], q = [0, 0, 0], em = (x, y) => (y0 + Math.min(LH - 1, y * passo)) * W + (x0 + Math.min(LW - 1, x * passo) + ini) % W;
  const vert = (x, y) => { const k = y * nx + x; if (id[k] >= 0) return id[k]; const c = Math.min(LW - 1, x * passo), l = Math.min(LH - 1, y * passo), o = em(x, y); p.volta((x0 + c + ini) % W, y0 + l, (alt[o] > p.alto[o] * .8 ? alt[o] : p.alto[o]) + folga * Math.min(1, peso[o] * 3), q); P.push(...q); U.push((c + .5) / LW, (l + .5) / LH); return id[k] = P.length / 3 - 1; };
  for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) { const o = [em(x, y), em(x + 1, y), em(x, y + 1), em(x + 1, y + 1)]; if (o.some(i => peso[i] <= 0 || p.alto[i] <= 0)) continue; const [a, b, c, d] = [vert(x, y), vert(x + 1, y), vert(x, y + 1), vert(x + 1, y + 1)]; I.push(a, c, b, b, c, d);
    if (saia !== undefined && y0 + (y + 1) * passo > H * .5 && [em(x, Math.min(ny - 1, y + 2)), em(x + 1, Math.min(ny - 1, y + 2))].some(i => y + 2 > ny - 1 || peso[i] <= 0) && PE && y0 + (y + 3) * passo > PE[(x0 + Math.min(LW - 1, x * passo) + ini) % W]) { const baixo = [c, d].map(k => { const n = P.length / 3; P.push(P[k * 3] * .9 + m.c[0] * .1, P[k * 3 + 1] - saia, P[k * 3 + 2] * .9 + m.c[1] * .1); U.push(U[k * 2], U[k * 2 + 1]); return n; }); I.push(c, baixo[0], d, d, baixo[0], baixo[1]); } }
  if (!I.length) return;
  // apaga da malha antiga o que ficou todo debaixo do remendo
  if (apaga) for (const { prim, P: V, I: J } of m.partes) { const n = V.length / 3, tira = new Uint8Array(n), t = [0, 0, 0]; for (let i = 0; i < n; i++) { p.leva(V[i * 3], V[i * 3 + 1], V[i * 3 + 2], t); const y = Math.round(t[1]); const o = y * W + ((Math.round(t[0]) % W) + W) % W; tira[i] = y >= 0 && y < H && peso[o] > .995 && (volta || t[2] > p.alto[o] * .75); } const fica = []; for (let k = 0; k < J.length; k += 3) if (!(tira[J[k]] && tira[J[k + 1]] && tira[J[k + 2]])) fica.push(J[k], J[k + 1], J[k + 2]); if (fica.length < J.length) prim.getIndices().setArray(new Uint32Array(fica)); }
  const b = doc.getRoot().listBuffers()[0], ac = (tipo, arr) => doc.createAccessor().setType(tipo).setArray(arr).setBuffer(b), N = new Float32Array(P.length);
  for (let k = 0; k < I.length; k += 3) { const [A, B, C] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3], u = [0, 1, 2].map(j => P[B + j] - P[A + j]), v = [0, 1, 2].map(j => P[C + j] - P[A + j]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const o of [A, B, C]) for (let j = 0; j < 3; j++) N[o + j] += n[j]; }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  const tex = doc.createTexture('remendo').setMimeType('image/png').setImage(await sharp(px, { raw: { width: LW, height: LH, channels: 3 } }).png().toBuffer()), mat = doc.createMaterial('remendo').setBaseColorTexture(tex).setMetallicFactor(0).setRoughnessFactor(.9).setDoubleSided(true);
  const prim = doc.createPrimitive().setAttribute('POSITION', ac('VEC3', new Float32Array(P))).setAttribute('NORMAL', ac('VEC3', N)).setAttribute('TEXCOORD_0', ac('VEC2', new Float32Array(U))).setIndices(ac('SCALAR', new Uint32Array(I))).setMaterial(mat);
  (doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]).addChild(doc.createNode('remendo').setMesh(doc.createMesh('remendo').addPrimitive(prim)));
}

// Ponta fina que ficou espetada para fora (sobra do escaneamento) volta para junto da comida
function aparar(m, p) {
  const { W, H, alto } = p, v = Float32Array.from(alto, x => Math.max(0, x)), t = Float32Array.from(alto, x => x > 0 ? 1 : 0), R = Math.round(W * .045), a = borrar(v, W, H, R, true), b = borrar(t, W, H, R, true), media = i => b[i] > .3 ? a[i] / b[i] : 1e9, fora = new Uint8Array(W * H);
  for (let i = 0; i < alto.length; i++) fora[i] = alto[i] > media(i) * 1.13; const { l, id } = pedacos(fora, W, H, true), some = new Set(l.filter(x => x.n < W * H * .006 && x.x1 - x.x0 < W * .06).map(x => x.id)); if (!some.size) return 0;
  const zona = new Uint8Array(W * H); for (let i = 0; i < fora.length; i++) zona[i] = fora[i] && some.has(id[i]); const z = crescer(zona, W, H, 3, true), q = [0, 0, 0], w = [0, 0, 0], e = []; let n = 0;
  for (const { prim, P, M } of m.partes) { const pos = prim.getAttribute('POSITION'), s2 = M[0] ** 2 + M[1] ** 2 + M[2] ** 2; for (let i = 0; i < P.length / 3; i++) { p.leva(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], q); const o = lim(Math.round(q[1]), 0, H - 1) * W + ((Math.round(q[0]) % W) + W) % W; if (!z[o] || q[2] <= media(o) * 1.04) continue; n++; p.volta(q[0], q[1], media(o) * 1.04, w); pos.getElement(i, e); const d = [0, 1, 2].map(k => w[k] - P[i * 3 + k]); for (let k = 0; k < 3; k++) e[k] += (M[k * 4] * d[0] + M[k * 4 + 1] * d[1] + M[k * 4 + 2] * d[2]) / s2; pos.setElement(i, e); } }
  return n;
}

// Completa lados e topo. A comida já precisa estar em pé e no tamanho certo. Devolve null se não havia nada para completar
export async function remendar(doc) {
  let m = await ler(doc), graus = 0, modos = [], cima = false; const larg = Math.max(m.max[0] - m.min[0], m.max[2] - m.min[2]), h = m.max[1] - m.min[1], fina = Math.max(...m.partes.map(p => p.t.w), 0) >= 2048; if (!m.partes.length || !(h > 0)) return null;
  // prato raso (pizza, sushi numa tábua) quase não mostra o lado
  if (h / larg >= .35) { const T = fina ? 3072 : 2048; let p = lados(m, T); if (aparar(m, p)) { m = await ler(doc); p = lados(m, T); } const r = remendarLados(p, m.min, m.max); if (r.graus) { ({ graus, modos } = r); m.c = p.c.filter((_, i) => i !== 1); await encaixar(doc, m, p, r.peso, { volta: true, passo: fina ? 7 : 5, apaga: true, folga: larg * .0012, saia: h * .012, PE: r.PE }); m = await ler(doc); } }
  const t = topo(m, fina ? 1536 : 1024), peso = remendarTopo(t, h); if (peso) { cima = true; await encaixar(doc, m, t, peso, { volta: false, passo: fina ? 9 : 6, apaga: true, folga: larg * .002 }); }
  return graus || cima ? { graus, topo: cima, modos } : null;
}
