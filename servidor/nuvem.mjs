// Montagem na nuvem: pega os videos enviados pelo painel.html, manda para o KIRI, prepara o 3D e devolve ao banco.
// Roda no GitHub Actions (.github/workflows/montar.yml). Precisa de SUPABASE_URL, SUPABASE_SECRET_KEY e KIRI_API_KEY.
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import { preparar } from './modelo.mjs';
import * as video from './video.mjs';
import * as kiri from './motores/kiri.mjs';
import * as simulado from './motores/simulado.mjs';

const { SUPABASE_URL, SUPABASE_SECRET_KEY, MOTOR } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) { console.log('Banco ainda nao configurado: falta SUPABASE_SECRET_KEY nos segredos do GitHub.'); process.exit(0); }
const motor = MOTOR === 'simulado' ? simulado : kiri, OCIOSO = Number(process.env.OCIOSO_MS ?? 240000), PASSO = Number(process.env.PASSO_MS ?? 15000), FIM = Date.now() + Number(process.env.MAX_MS ?? 5 * 3600e3), PRAZO = 4 * 3600e3;
const banco = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const certo = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
const mudar = async (p, campos) => { Object.assign(p, campos); certo(await banco.from('pratos').update(campos).eq('id', p.id)); };
const baixar = async (balde, arq) => Buffer.from(await certo(await banco.storage.from(balde).download(arq)).arrayBuffer());
const subir = async (balde, arq, corpo, tipo, cache = '3600') => certo(await banco.storage.from(balde).upload(arq, corpo, { contentType: tipo, upsert: true, cacheControl: cache }));
const tirar = async (balde, arqs) => { if (arqs.length) await banco.storage.from(balde).remove(arqs); };
const pasta = p => `${p.restaurante}/${p.id}`, partes = p => Array.from({ length: p.partes }, (_, i) => p.modo === 'fotos' ? `${pasta(p)}/foto-${String(i).padStart(3, '0')}.jpg` : `${pasta(p)}/video-${String(i).padStart(2, '0')}`);
class Recusado extends Error {} // problema do video, antes de gastar no KIRI

async function novo(p) {
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'prato-')), original = path.join(tmp, 'original'), pronto = path.join(tmp, 'pronto.mp4');
  try {
    if (motor === kiri && !kiri.chave()) throw new Recusado('A montagem ainda não está ligada: falta a chave do KIRI. Avise o administrador.');
    await mudar(p, { estado: 'conferindo' });
    if (p.modo === 'fotos') return await novoFotos(p, tmp);
    await fsp.writeFile(original, ''); for (const a of partes(p)) await fsp.appendFile(original, await baixar('videos', a));
    let m; try { m = await video.medir(original); } catch { throw new Recusado('Não consegui abrir esse vídeo. Grave de novo ou envie em MP4.'); }
    const problema = video.conferir(m); if (problema) throw new Recusado(problema);
    // foto de capa e referencias de cor ficam guardadas: o video e apagado depois
    const refs = await video.quadros(original, m.segundos); for (let i = 0; i < refs.length; i++) await subir('brutos', `${pasta(p)}/ref-${i}.jpg`, await sharp(refs[i]).jpeg({ quality: 92 }).toBuffer(), 'image/jpeg');
    if (p.tem_foto) await subir('brutos', `${pasta(p)}/foto.jpg`, await sharp(await baixar('videos', `${pasta(p)}/foto`)).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer().catch(() => { throw new Recusado('Não consegui abrir a foto. Use JPG, PNG ou WebP.'); }), 'image/jpeg');
    const capa = path.join(tmp, 'capa.jpg'); await video.capa(original, capa, m.segundos); await subir('modelos', `${pasta(p)}/capa.jpg`, await fsp.readFile(capa), 'image/jpeg'); await mudar(p, { capa: `${pasta(p)}/capa.jpg` });
    await video.ajustar(original, pronto, m, motor.LIMITES);
    const tarefa = await motor.enviar(pronto); await mudar(p, { estado: 'montando', tarefa, enviado: new Date().toISOString() });
  } catch (e) {
    if (!p.tarefa) certo(await banco.rpc('devolver_credito', { r: p.restaurante }));
    await mudar(p, { estado: 'falhou', erro: e instanceof Recusado || /KIRI/.test(e.message) ? e.message : 'Algo deu errado na montagem. Tente de novo.' }); console.error(p.id, e);
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
}

// Fotos de varios angulos no lugar do video
async function novoFotos(p, tmp) {
  const nomes = [], ref = new Set([0, 1, 2, 3].map(i => Math.floor((i + .5) / 4 * p.partes))); let r = 0;
  for (const [i, a] of partes(p).entries()) {
    const corpo = await baixar('videos', a), m = await sharp(corpo).metadata().catch(() => null); if (!m) throw new Recusado(`A foto ${i + 1} não abriu. Envie as fotos de novo.`);
    if (Math.min(m.width, m.height) < 700) throw new Recusado(`A foto ${i + 1} é pequena demais. Use as fotos originais da câmera, não as recebidas pelo WhatsApp.`);
    const arq = path.join(tmp, `${i}.jpg`); await fsp.writeFile(arq, corpo); nomes.push(arq);
    if (ref.has(i)) await subir('brutos', `${pasta(p)}/ref-${r++}.jpg`, await sharp(corpo).rotate().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 92 }).toBuffer(), 'image/jpeg');
  }
  await subir('modelos', `${pasta(p)}/capa.jpg`, await sharp(nomes[0]).rotate().resize(512, 512, { fit: 'cover' }).jpeg({ quality: 85 }).toBuffer(), 'image/jpeg'); await mudar(p, { capa: `${pasta(p)}/capa.jpg` });
  const tarefa = await motor.enviarFotos(nomes); await mudar(p, { estado: 'montando', tarefa, enviado: new Date().toISOString() });
}

async function acompanhar(p) {
  let r; try { r = await motor.estado(p.tarefa); } catch (e) { console.error(p.id, e.message); r = { estado: 'esperando' }; }
  if (r.estado === 'esperando') { if (Date.now() - new Date(p.enviado) > PRAZO) await mudar(p, { estado: 'falhou', erro: 'O KIRI não respondeu em 4 horas.' }); return false; }
  if (r.estado === 'falhou') { await mudar(p, { estado: 'falhou', erro: r.erro }); return true; }
  await mudar(p, { estado: 'otimizando' });
  try { await subir('brutos', `${pasta(p)}/bruto.glb`, await motor.baixar(p.tarefa), 'model/gltf-binary'); await gerar(p); await tirar('videos', [...partes(p), `${pasta(p)}/foto`]); }
  catch (e) { console.error(p.id, e); await mudar(p, { estado: 'falhou', erro: 'O 3D ficou pronto, mas não consegui preparar o arquivo. Avise o administrador.' }); }
  return true;
}

// Gera o arquivo do cardapio a partir do modelo bruto, com tamanho, giro e cor atuais
async function gerar(p) {
  const bruto = await baixar('brutos', `${pasta(p)}/bruto.glb`), imagens = [];
  if (!motor.simulado) { if (p.tem_foto) imagens.push(await baixar('brutos', `${pasta(p)}/foto.jpg`)); else for (let i = 0; i < 4; i++) { try { imagens.push(await baixar('brutos', `${pasta(p)}/ref-${i}.jpg`)); } catch { break; } } }
  const r = await preparar(bruto, { largura: Number(p.largura) / 100, giros: p.giros, semLuz: true, espelhar: p.espelhar, visual: imagens.length ? { imagens, forca: Number(p.forca), brilho: p.brilho === null ? null : Number(p.brilho) } : null });
  const v = p.versao + 1, arq = `${pasta(p)}/v${v}.glb`, fone = r.iphone ? `${pasta(p)}/v${v}-iphone.glb` : null, velhos = [p.modelo, p.iphone].filter(Boolean);
  await subir('modelos', arq, r.glb, 'model/gltf-binary', '31536000'); if (fone) await subir('modelos', fone, r.iphone, 'model/gltf-binary', '31536000');
  await mudar(p, { estado: 'pronto', erro: null, modelo: arq, iphone: fone, luz: r.analise ? 'estudio' : null, cor: r.analise ? { ...r.analise, origem: p.tem_foto || p.modo === 'fotos' ? 'foto' : 'video' } : null, altura: Math.round(r.medidas.altura * 1000) / 10, bytes: r.glb.length, versao: v });
  await tirar('modelos', velhos);
}

async function limpar() {
  for (const l of certo(await banco.from('lixo').select('*').limit(20))) {
    for (const balde of ['videos', 'brutos', 'modelos']) { const dir = `${l.restaurante}/${l.prato}`, itens = certo(await banco.storage.from(balde).list(dir, { limit: 1000 })); await tirar(balde, (itens ?? []).map(x => `${dir}/${x.name}`)); }
    certo(await banco.from('lixo').delete().eq('prato', l.prato));
  }
}

let parado = Date.now(); console.log(motor.simulado ? 'Motor: simulacao' : 'Motor: KIRI Engine');
for (;;) {
  let fez = false; const lista = certo(await banco.from('pratos').select('*').or('estado.in.("na fila",conferindo,montando,otimizando),refazer.is.true').order('criado').limit(20));
  for (const p of lista) {
    if (p.estado === 'na fila' || p.estado === 'conferindo') { await novo(p); fez = true; }
    else if (p.estado === 'montando' || p.estado === 'otimizando') fez = await acompanhar(p) || fez;
    else if (p.refazer) { await mudar(p, { refazer: false }); try { await gerar(certo(await banco.from('pratos').select('*').eq('id', p.id).single())); } catch (e) { console.error(p.id, e); await mudar(p, { erro: 'Não consegui aplicar o ajuste. O prato que estava pronto continua valendo.' }); } fez = true; }
  }
  await limpar(); if (fez) parado = Date.now();
  if (Date.now() > FIM || Date.now() - parado > (lista.some(p => p.estado === 'montando') ? OCIOSO * 10 : OCIOSO)) break;
  await new Promise(r => setTimeout(r, PASSO));
}
console.log('Sem mais trabalho.');
