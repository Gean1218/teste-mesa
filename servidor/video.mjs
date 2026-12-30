// Confere e ajusta o vídeo antes de mandar para a fotogrametria
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const rodar = promisify(execFile);

export async function temFfmpeg() {
  try { await rodar('ffmpeg', ['-version']); await rodar('ffprobe', ['-version']); return true; } catch { return false; }
}

export async function medir(arquivo) {
  const { stdout } = await rodar('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation:format=duration', '-of', 'json', arquivo]);
  const j = JSON.parse(stdout), s = j.streams?.[0];
  if (!s) throw new Error('Esse arquivo não tem vídeo.');
  const giro = Math.abs(Number(s.side_data_list?.find(d => 'rotation' in d)?.rotation ?? 0)) % 180 === 90;
  return { largura: giro ? s.height : s.width, altura: giro ? s.width : s.height, segundos: Number(j.format?.duration ?? 0) };
}

// Problemas que estragam o modelo ou gastam crédito à toa
export function conferir({ largura, altura, segundos }) {
  if (segundos < 10) return 'O vídeo tem menos de 10 segundos. Dê pelo menos uma volta inteira devagar em volta do prato.';
  if (Math.min(largura, altura) < 720) return `O vídeo está em ${largura}x${altura}. Grave em 1080p ou 4K.`;
  return null;
}

// Reduz para caber no limite do motor (deitado ou em pé), tira o áudio e corta o excesso
export async function ajustar(entrada, saida, { largura, altura, segundos }, lim) {
  const deitado = largura >= altura, maxL = deitado ? lim.largura : lim.altura, maxA = deitado ? lim.altura : lim.largura;
  const escala = `scale='min(${maxL},iw)':'min(${maxA},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;
  await rodar('ffmpeg', ['-v', 'error', '-y', '-i', entrada, '-t', String(Math.min(segundos, lim.segundos)), '-vf', escala, '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', saida], { timeout: 20 * 60000 });
}

// Quadros espalhados pelo vídeo, para servir de referência de cor
export async function quadros(entrada, segundos, n = 4) {
  const lista = [];
  for (let i = 0; i < n; i++) {
    const { stdout } = await rodar('ffmpeg', ['-v', 'error', '-ss', String(segundos * (i + .5) / n), '-i', entrada, '-frames:v', '1', '-vf', "scale=900:900:force_original_aspect_ratio=decrease", '-f', 'image2pipe', '-c:v', 'png', '-'], { timeout: 60000, encoding: 'buffer', maxBuffer: 32 * 1024 ** 2 });
    if (stdout.length) lista.push(stdout);
  }
  return lista;
}

export async function capa(entrada, saida, segundos) {
  await rodar('ffmpeg', ['-v', 'error', '-y', '-ss', String(segundos * 0.3), '-i', entrada, '-frames:v', '1', '-vf', "scale=512:512:force_original_aspect_ratio=increase,crop=512:512", '-q:v', '4', saida], { timeout: 60000 });
}
