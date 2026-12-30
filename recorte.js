// Acha a comida na foto sozinho, com o modelo aberto U2-Net (u2netp, licenca Apache 2.0, uso comercial liberado).
// ort: onnxruntime-web, igual no navegador e no servidor. Devolve uma mascara de 320x320 (0 a 255)
export const LADO = 320;
export async function acharComida(ort, sessao, px, W, H) {
  const N = LADO, e = new Float32Array(3 * N * N), M = [.485, .456, .406], D = [.229, .224, .225]; let max = 1; for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i], px[i + 1], px[i + 2]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { // media da area, para nao serrilhar
    const x0 = Math.floor(x * W / N), x1 = Math.max(x0 + 1, Math.floor((x + 1) * W / N)), y0 = Math.floor(y * H / N), y1 = Math.max(y0 + 1, Math.floor((y + 1) * H / N)), s = [0, 0, 0]; let n = 0;
    for (let v = y0; v < y1 && v < H; v++) for (let u = x0; u < x1 && u < W; u++) { const i = (v * W + u) * 4; s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2]; n++; }
    for (let c = 0; c < 3; c++) e[c * N * N + y * N + x] = (s[c] / (n || 1) / max - M[c]) / D[c];
  }
  const r = await sessao.run({[sessao.inputNames[0]]: new ort.Tensor('float32', e, [1, 3, N, N])}), d = r[sessao.outputNames[0]].data; let a = Infinity, b = -Infinity; for (const v of d) { if (v < a) a = v; if (v > b) b = v; }
  const m = Uint8Array.from(d, v => (v - a) / (b - a || 1) * 255); return {m, ...medir(m)};
}
function medir(m) { // tamanho e moldura do que foi achado
  const N = LADO; let n = 0, x0 = N, x1 = 0, y0 = N, y1 = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (m[y * N + x] > 150) { n++; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  const area = n / (N * N); return {area, ok: area > .03 && area < .97, recorte: n ? {x: x0 / N, y: y0 / N, w: (x1 - x0) / N, h: (y1 - y0) / N} : null};
}
