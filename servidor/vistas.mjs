// Fotografa o modelo 3D em volta, sem placa de vídeo. Serve para medir a cor como o cliente vê e para conferir o resultado.
import sharp from 'sharp';

// Junta a malha em coordenadas finais, com a cor de cada textura
export async function abrir(doc, lado = 2048) {
  const partes = [], tex = new Map();
  for (const no of doc.getRoot().listNodes()) {
    if (!no.getMesh()) continue; const m = no.getWorldMatrix();
    for (const p of no.getMesh().listPrimitives()) {
      const pos = p.getAttribute('POSITION'), uv = p.getAttribute('TEXCOORD_0'), mat = p.getMaterial(), t = mat?.getEmissiveTexture() ?? mat?.getBaseColorTexture(); if (!pos || !uv || !t) continue;
      if (!tex.has(t)) { const { data, info } = await sharp(t.getImage()).resize(lado, lado, { fit: 'inside', withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true }); tex.set(t, { d: data, w: info.width, h: info.height }); }
      const n = pos.getCount(), P = new Float32Array(n * 3), U = new Float32Array(n * 2), v = [];
      for (let i = 0; i < n; i++) { pos.getElement(i, v); for (let k = 0; k < 3; k++) P[i * 3 + k] = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]; uv.getElement(i, v); U[i * 2] = v[0]; U[i * 2 + 1] = v[1]; }
      partes.push({ P, U, I: p.getIndices()?.getArray() ?? Uint32Array.from({ length: n }, (_, i) => i), t: tex.get(t) });
    }
  }
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; for (const { P } of partes) for (let i = 0; i < P.length; i++) { const k = i % 3; if (P[i] < min[k]) min[k] = P[i]; if (P[i] > max[k]) max[k] = P[i]; }
  return { partes, min, max };
}

// Uma foto. volta: graus em volta (0 = de frente, z+); alto: graus de cima
export function foto({ partes, min, max }, volta, alto, L) {
  const a = volta * Math.PI / 180, b = alto * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), c = min.map((v, i) => (v + max[i]) / 2);
  const raio = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2, e = L / 2 / raio, px = new Uint8Array(L * L * 3).fill(235), z = new Float32Array(L * L).fill(-1e9), cheio = new Uint8Array(L * L);
  for (const { P, U, I, t } of partes) {
    const n = P.length / 3, S = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const x = P[i * 3] - c[0], y = P[i * 3 + 1] - c[1], w = P[i * 3 + 2] - c[2], x1 = x * ca - w * sa, f = x * sa + w * ca; S[i * 3] = L / 2 + x1 * e; S[i * 3 + 1] = L / 2 - (y * cb - f * sb) * e; S[i * 3 + 2] = f * cb + y * sb; }
    for (let k = 0; k < I.length; k += 3) {
      const A = I[k], B = I[k + 1], C = I[k + 2], x0 = S[A * 3], y0 = S[A * 3 + 1], x1 = S[B * 3], y1 = S[B * 3 + 1], x2 = S[C * 3], y2 = S[C * 3 + 1], ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(ar) < 1e-9) continue;
      const X0 = Math.max(0, Math.floor(Math.min(x0, x1, x2))), X1 = Math.min(L - 1, Math.ceil(Math.max(x0, x1, x2))), Y0 = Math.max(0, Math.floor(Math.min(y0, y1, y2))), Y1 = Math.min(L - 1, Math.ceil(Math.max(y0, y1, y2)));
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        const u = ((x1 - x) * (y2 - y) - (x2 - x) * (y1 - y)) / ar, v = ((x2 - x) * (y0 - y) - (x0 - x) * (y2 - y)) / ar, w = 1 - u - v; if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
        const q = u * S[A * 3 + 2] + v * S[B * 3 + 2] + w * S[C * 3 + 2], o = y * L + x; if (q <= z[o]) continue; z[o] = q; cheio[o] = 1;
        const s = u * U[A * 2] + v * U[B * 2] + w * U[C * 2], r = u * U[A * 2 + 1] + v * U[B * 2 + 1] + w * U[C * 2 + 1], sx = Math.max(0, Math.min(t.w - 1.001, (s - Math.floor(s)) * t.w - .5)), sy = Math.max(0, Math.min(t.h - 1.001, (r - Math.floor(r)) * t.h - .5)), a = sx | 0, b2 = sy | 0, f = sx - a, g = sy - b2, j = (b2 * t.w + a) * 3, l = t.w * 3;
        for (let k2 = 0; k2 < 3; k2++) px[o * 3 + k2] = (t.d[j + k2] * (1 - f) + t.d[j + 3 + k2] * f) * (1 - g) + (t.d[j + l + k2] * (1 - f) + t.d[j + l + 3 + k2] * f) * g;
      }
    }
  }
  return { px, cheio, L };
}

// Folha de conferência: 8 lados, de cima, e as imagens de referência do restaurante para comparar a cor
export const folha = async (m, refs = [], L = 640) => {
  const v = [...Array.from({ length: 8 }, (_, i) => foto(m, i * 45, 14, L)), foto(m, 0, 88, L), foto(m, 200, 50, L)].map((f, i) => ({ input: Buffer.from(f.px), raw: { width: L, height: L, channels: 3 }, left: (i % 4) * L, top: (i >> 2) * L }));
  for (const [i, r] of refs.slice(0, 2).entries()) v.push({ input: await sharp(r).rotate().resize(L, L, { fit: 'cover' }).toBuffer(), left: (2 + i) * L, top: 2 * L });
  return sharp({ create: { width: L * 4, height: L * 3, channels: 3, background: '#ebebeb' } }).composite(v).jpeg({ quality: 88 }).toBuffer();
};
