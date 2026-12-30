// KIRI Engine: fotogrametria a partir de vídeo, com recorte automático do prato.
// Documentação: https://docs.kiriengine.app (1 crédito por modelo, cerca de US$ 1)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { unzipSync } from 'fflate';

const API = 'https://api.kiriengine.app/api/v1/open';
export const LIMITES = { largura: 1920, altura: 1080, segundos: 180 };

export function chave() {
  if (process.env.KIRI_API_KEY) return process.env.KIRI_API_KEY.trim();
  const arquivo = path.join(os.homedir(), '.config', 'teste-mesa', 'kiri.key');
  try { return fs.readFileSync(arquivo, 'utf8').trim() || null; } catch { return null; }
}

async function chamar(caminho, opcoes = {}) {
  const k = chave();
  if (!k) throw new Error('Falta a chave do KIRI Engine. Veja o README.');
  const r = await fetch(API + caminho, { ...opcoes, headers: { Authorization: 'Bearer ' + k, ...opcoes.headers }, signal: AbortSignal.timeout(opcoes.tempo ?? 60000) });
  const corpo = await r.json().catch(() => null);
  if (r.status === 401) throw new Error('A chave do KIRI Engine foi recusada.');
  if (r.status === 403) throw new Error('Acabaram os créditos do KIRI Engine.');
  // A documentação mostra code 0, mas a API real responde code 200 quando dá certo
  if (!r.ok || !corpo?.ok || ![0, 200].includes(corpo.code)) throw new Error(`KIRI Engine respondeu ${r.status}: ${corpo?.msg ?? 'sem detalhes'}`);
  return corpo.data;
}

const QUALIDADE = { ultra: 3, alta: 0, media: 1, baixa: 2 };

// Devolve o código da tarefa no KIRI
export async function enviar(video) {
  const f = new FormData();
  f.append('videoFile', await fs.openAsBlob(video, { type: 'video/mp4' }), 'prato.mp4');
  f.append('modelQuality', String(QUALIDADE[process.env.KIRI_QUALIDADE] ?? QUALIDADE.alta));
  f.append('textureQuality', '0'); // 4K: o servidor mantém em 4096 px
  f.append('fileFormat', 'glb');
  f.append('isMask', '1'); // recorta o prato e tira a mesa e o fundo
  f.append('textureSmoothing', '0'); // mantém a textura fiel, sem suavizar
  const d = await chamar('/photo/video', { method: 'POST', body: f, tempo: 15 * 60000 });
  return d.serialize;
}

// Fotos de varios angulos: a API pede de 20 a 300 imagens JPG ou PNG
export async function enviarFotos(arquivos) {
  const f = new FormData();
  for (const [i, a] of arquivos.entries()) f.append('imagesFiles', await fs.openAsBlob(a, { type: 'image/jpeg' }), `foto-${String(i).padStart(3, '0')}.jpg`);
  f.append('modelQuality', String(QUALIDADE[process.env.KIRI_QUALIDADE] ?? QUALIDADE.alta));
  f.append('textureQuality', '0'); f.append('fileFormat', 'glb'); f.append('isMask', '1'); f.append('textureSmoothing', '0');
  return (await chamar('/photo/image', { method: 'POST', body: f, tempo: 15 * 60000 })).serialize;
}

// Gaussian Splatting: em vez de casca de triângulos, milhões de pontos de cor (parece foto).
// Sai um arquivo PLY especial. 1 crédito, igual à fotogrametria.
export async function enviar3dgs(video) {
  const f = new FormData();
  f.append('videoFile', await fs.openAsBlob(video, { type: 'video/mp4' }), 'prato.mp4');
  f.append('isMask', '1'); // recorta o prato do fundo
  f.append('isMesh', '0');
  const d = await chamar('/3dgs/video', { method: 'POST', body: f, tempo: 15 * 60000 });
  return d.serialize;
}

export function arquivosDoZip(zip) { return unzipSync(zip); }

export async function baixarZip(tarefa) {
  const d = await chamar('/model/getModelZip?serialize=' + encodeURIComponent(tarefa));
  const r = await fetch(d.modelUrl, { signal: AbortSignal.timeout(10 * 60000) });
  if (!r.ok) throw new Error('Não consegui baixar o modelo do KIRI Engine: ' + r.status);
  return new Uint8Array(await r.arrayBuffer());
}

// esperando | pronto | falhou
export async function estado(tarefa) {
  const d = await chamar('/model/getStatus?serialize=' + encodeURIComponent(tarefa));
  if (d.status === 2) return { estado: 'pronto' };
  if (d.status === 1) return { estado: 'falhou', erro: 'O KIRI Engine não conseguiu montar o prato. Grave de novo seguindo as dicas.' };
  if (d.status === 4) return { estado: 'falhou', erro: 'O modelo expirou no KIRI Engine antes de ser baixado.' };
  return { estado: 'esperando', fila: d.status === 3 };
}

export function glbDoZip(zip) {
  const arquivos = unzipSync(zip);
  const nome = Object.keys(arquivos).find(n => n.toLowerCase().endsWith('.glb') && !n.startsWith('__MACOSX'));
  if (!nome) throw new Error('O pacote do KIRI Engine veio sem GLB: ' + Object.keys(arquivos).join(', '));
  return Buffer.from(arquivos[nome]);
}

export async function saldo() {
  return (await chamar('/balance')).balance;
}

export async function baixar(tarefa) {
  const d = await chamar('/model/getModelZip?serialize=' + encodeURIComponent(tarefa));
  const r = await fetch(d.modelUrl, { signal: AbortSignal.timeout(10 * 60000) });
  if (!r.ok) throw new Error('Não consegui baixar o modelo do KIRI Engine: ' + r.status);
  return glbDoZip(new Uint8Array(await r.arrayBuffer()));
}
