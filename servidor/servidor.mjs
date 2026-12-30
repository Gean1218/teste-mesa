// Servidor do cardápio em realidade aumentada.
// Serve o app e recebe o vídeo do prato pelo painel (enviar.html).
// Fluxo: vídeo -> ajuste (ffmpeg) -> fotogrametria (KIRI Engine) -> GLB -> posição, tamanho real e otimização -> cardápio
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { preparar } from './modelo.mjs';
import * as video from './video.mjs';
import * as kiri from './motores/kiri.mjs';
import * as simulado from './motores/simulado.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const DADOS = path.join(RAIZ, 'dados'), VIDEOS = path.join(DADOS, 'videos'), BRUTOS = path.join(DADOS, 'brutos');
const PUBLICO = path.join(RAIZ, 'modelos', 'enviados'), CATALOGO = path.join(DADOS, 'pratos.json');
const PORTA = Number(process.env.PORTA ?? 8790), HOST = process.env.HOST ?? '127.0.0.1';
const MAX_VIDEO = 1024 ** 3, ESPERA = Number(process.env.ESPERA_MS ?? 20000), PRAZO = 4 * 3600 * 1000;
const motor = process.env.MOTOR === 'simulado' || (!process.env.MOTOR && !kiri.chave()) ? simulado : kiri;

for (const d of [VIDEOS, BRUTOS, PUBLICO]) fs.mkdirSync(d, { recursive: true });

// ---------- catálogo ----------
let pratos = [];
try { pratos = JSON.parse(fs.readFileSync(CATALOGO, 'utf8')); } catch {}
let gravando = Promise.resolve();
function salvar() {
  const texto = JSON.stringify(pratos, null, 1);
  gravando = gravando.then(async () => { await fsp.writeFile(CATALOGO + '.tmp', texto); await fsp.rename(CATALOGO + '.tmp', CATALOGO); });
  return gravando;
}
const achar = id => pratos.find(p => p.id === id);
function mudar(p, campos) { Object.assign(p, campos, { atualizado: Date.now() }); return salvar(); }

// ---------- fila ----------
const fila = [];
let ocupado = false;
function enfileirar(id) { if (!fila.includes(id)) fila.push(id); proximo(); }
async function proximo() {
  if (ocupado || !fila.length) return;
  ocupado = true;
  const p = achar(fila.shift());
  try { if (p) await processar(p); } catch (e) { if (p) await mudar(p, { estado: 'falhou', erro: e.message }); console.error(p?.id, e); }
  ocupado = false; proximo();
}

const dormir = ms => new Promise(r => setTimeout(r, ms));

async function processar(p) {
  const original = path.join(VIDEOS, p.id + '.original'), pronto = path.join(VIDEOS, p.id + '.mp4');
  if (!p.tarefa) {
    await mudar(p, { estado: 'conferindo', erro: null });
    let enviar = original;
    if (await video.temFfmpeg()) {
      const m = await video.medir(original), problema = video.conferir(m);
      if (problema) return mudar(p, { estado: 'falhou', erro: problema });
      await video.capa(original, path.join(PUBLICO, p.id + '.jpg'), m.segundos).then(() => mudar(p, { capa: `modelos/enviados/${p.id}.jpg` })).catch(() => {});
      await video.ajustar(original, pronto, m, motor.LIMITES);
      enviar = pronto;
    }
    await mudar(p, { estado: 'enviando' });
    const tarefa = await motor.enviar(enviar);
    await mudar(p, { estado: 'montando', tarefa, enviado: Date.now() });
  }
  await acompanhar(p);
}

async function acompanhar(p) {
  for (;;) {
    if (!achar(p.id)) return; // apagado no meio
    if (Date.now() - (p.enviado ?? Date.now()) > PRAZO) return mudar(p, { estado: 'falhou', erro: 'Passou de 4 horas sem resposta da fotogrametria.', tarefa: null });
    let r;
    try { r = await motor.estado(p.tarefa); } catch (e) { console.error(p.id, e.message); await dormir(ESPERA); continue; }
    if (r.estado === 'falhou') return mudar(p, { estado: 'falhou', erro: r.erro, tarefa: null });
    if (r.estado === 'pronto') break;
    if (p.estado !== (r.fila ? 'na fila' : 'montando')) await mudar(p, { estado: r.fila ? 'na fila' : 'montando' });
    await dormir(ESPERA);
  }
  await mudar(p, { estado: 'baixando' });
  await fsp.writeFile(path.join(BRUTOS, p.id + '.glb'), await motor.baixar(p.tarefa));
  await gerar(p);
}

// Refaz o GLB público a partir do bruto, com o giro e o tamanho atuais
async function gerar(p) {
  await mudar(p, { estado: 'otimizando' });
  const bruto = await fsp.readFile(path.join(BRUTOS, p.id + '.glb'));
  const r = await preparar(bruto, { largura: p.largura / 100, giros: p.giros, semLuz: p.luz !== 'visor', espelhar: p.espelhar || null });
  await fsp.writeFile(path.join(PUBLICO, p.id + '.glb'), r.glb);
  await mudar(p, { estado: 'pronto', modelo: `modelos/enviados/${p.id}.glb`, versao: (p.versao ?? 0) + 1, altura: Math.round(r.medidas.altura * 1000) / 10, bytes: r.glb.length, triangulos: r.triangulos.depois });
}

// ---------- HTTP ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary', '.usdz': 'model/vnd.usdz+zip', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.md': 'text/plain; charset=utf-8' };
// Só isso é público: nada de vídeos, modelos brutos ou código do servidor
const PERMITIDO = /^\/(?:index\.html|enviar\.html|[\w-]+\.js|modelos\/(?:enviados\/)?[\w.-]+\.(?:glb|usdz|png|jpg|webp)|dados\/pratos\.json)$/;

function responder(res, status, corpo) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(corpo));
}

async function estatico(req, res, url) {
  const rota = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
  if (!PERMITIDO.test(rota)) return responder(res, 404, { erro: 'Não encontrado.' });
  const arquivo = path.join(RAIZ, rota);
  try {
    const info = await fsp.stat(arquivo);
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] ?? 'application/octet-stream', 'Content-Length': info.size, 'Cache-Control': rota.endsWith('.json') ? 'no-cache' : 'public, max-age=300' });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(arquivo).pipe(res);
  } catch { responder(res, 404, { erro: 'Não encontrado.' }); }
}

async function lerJson(req) {
  let t = '';
  for await (const c of req) { t += c; if (t.length > 10000) throw new Error('Pedido grande demais.'); }
  return t ? JSON.parse(t) : {};
}

const publico = p => ({ ...p, tarefa: undefined });
const numero = (v, min, max) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n >= min && n <= max ? n : null; };
const texto = (v, max) => String(v ?? '').trim().slice(0, max);

async function api(req, res, url) {
  // O painel só aceita pedidos dele mesmo (evita que outro site mande vídeos ou apague pratos)
  if (req.method !== 'GET' && req.headers['x-mesa'] !== 'painel') return responder(res, 403, { erro: 'Pedido recusado.' });
  const partes = url.pathname.split('/').filter(Boolean); // api, pratos, id, ação
  if (partes[1] === 'motor' && req.method === 'GET') return responder(res, 200, { simulado: !!motor.simulado, ffmpeg: await video.temFfmpeg(), creditos: motor.saldo ? await motor.saldo().catch(() => null) : null });
  if (partes[1] !== 'pratos') return responder(res, 404, { erro: 'Não encontrado.' });

  if (partes.length === 2 && req.method === 'GET') return responder(res, 200, pratos.map(publico));

  if (partes.length === 2 && req.method === 'POST') {
    const q = url.searchParams, largura = numero(q.get('largura'), 3, 80), nome = texto(q.get('nome'), 80);
    if (!nome) return responder(res, 400, { erro: 'Dê um nome ao prato.' });
    if (!largura) return responder(res, 400, { erro: 'Informe a largura do prato em centímetros (de 3 a 80).' });
    if (!String(req.headers['content-type'] ?? '').startsWith('video/')) return responder(res, 400, { erro: 'Envie um arquivo de vídeo.' });
    if (Number(req.headers['content-length'] ?? 0) > MAX_VIDEO) return responder(res, 413, { erro: 'O vídeo passa de 1 GB.' });
    const id = crypto.randomBytes(6).toString('hex'), destino = path.join(VIDEOS, id + '.original');
    let recebido = 0;
    req.on('data', c => { recebido += c.length; if (recebido > MAX_VIDEO) req.destroy(new Error('O vídeo passa de 1 GB.')); });
    try { await pipeline(req, fs.createWriteStream(destino)); }
    catch (e) { await fsp.rm(destino, { force: true }); return responder(res, 400, { erro: e.message }); }
    const p = { id, nome, preco: texto(q.get('preco'), 20), desc: texto(q.get('desc'), 300), largura, giros: [], estado: 'na fila', simulado: !!motor.simulado, criado: Date.now(), atualizado: Date.now() };
    pratos.unshift(p); await salvar(); enfileirar(id);
    return responder(res, 202, publico(p));
  }

  const p = achar(partes[2]);
  if (!p) return responder(res, 404, { erro: 'Prato não encontrado.' });

  if (partes.length === 3 && req.method === 'DELETE') {
    pratos = pratos.filter(x => x !== p); await salvar();
    for (const f of [path.join(VIDEOS, p.id + '.original'), path.join(VIDEOS, p.id + '.mp4'), path.join(BRUTOS, p.id + '.glb'), path.join(PUBLICO, p.id + '.glb'), path.join(PUBLICO, p.id + '.jpg')]) await fsp.rm(f, { force: true });
    return responder(res, 200, { ok: true });
  }

  if (partes[3] === 'tentar' && req.method === 'POST') {
    if (p.estado !== 'falhou') return responder(res, 409, { erro: 'Esse prato não falhou.' });
    if (!fs.existsSync(path.join(VIDEOS, p.id + '.original'))) return responder(res, 409, { erro: 'O vídeo original não está mais aqui. Envie de novo.' });
    await mudar(p, { estado: 'na fila', erro: null }); enfileirar(p.id);
    return responder(res, 200, publico(p));
  }

  // Ajustes depois de pronto: girar, mudar o tamanho e os textos
  if (partes[3] === 'ajustar' && req.method === 'POST') {
    if (p.estado !== 'pronto') return responder(res, 409, { erro: 'Espere o prato ficar pronto.' });
    const b = await lerJson(req), campos = {};
    if (b.girar) {
      if (!['x', 'y', 'z'].includes(b.girar.eixo) || ![90, -90, 180].includes(b.girar.graus)) return responder(res, 400, { erro: 'Giro inválido.' });
      campos.giros = [...p.giros, [b.girar.eixo, b.girar.graus]].slice(-12);
    }
    if (b.desfazer) { campos.giros = []; campos.espelhar = null; }
    if (b.espelhar !== undefined) {
      if (b.espelhar !== null && !['z+', 'z-', 'x+', 'x-'].includes(b.espelhar)) return responder(res, 400, { erro: 'Espelho inválido.' });
      campos.espelhar = b.espelhar;
    }
    if (b.largura !== undefined) { const l = numero(b.largura, 3, 80); if (!l) return responder(res, 400, { erro: 'Largura de 3 a 80 cm.' }); campos.largura = l; }
    for (const [k, max] of [['nome', 80], ['preco', 20], ['desc', 300]]) if (b[k] !== undefined) campos[k] = texto(b[k], max);
    if (campos.nome === '') return responder(res, 400, { erro: 'O nome não pode ficar vazio.' });
    Object.assign(p, campos);
    if (campos.giros || campos.largura || 'espelhar' in campos) await gerar(p); else await mudar(p, {});
    return responder(res, 200, publico(p));
  }
  responder(res, 404, { erro: 'Não encontrado.' });
}

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local');
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return responder(res, 405, { erro: 'Método não permitido.' });
    await estatico(req, res, url);
  } catch (e) { console.error(e); if (!res.headersSent) responder(res, 500, { erro: e.message }); else res.destroy(); }
});

// Retoma o que parou quando o servidor caiu
for (const p of pratos) {
  if (p.estado === 'pronto' || p.estado === 'falhou') continue;
  if (p.tarefa && p.simulado === !!motor.simulado) enfileirar(p.id);
  else if (p.estado === 'na fila' && !p.tarefa) enfileirar(p.id);
  else { p.estado = 'falhou'; p.erro = 'O servidor parou no meio. Toque em "Tentar de novo".'; }
}
salvar();

servidor.listen(PORTA, HOST, () => {
  console.log(`Cardápio: http://${HOST}:${PORTA}/  •  Painel: http://${HOST}:${PORTA}/enviar.html`);
  console.log(motor.simulado ? 'Modo SIMULAÇÃO: sem chave do KIRI Engine, os pratos usam o açaí de exemplo.' : 'Fotogrametria: KIRI Engine');
});
