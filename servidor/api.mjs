// Porta do montador: ele so fala com a API, e prova quem e com o cracha temporario do GitHub (nao existe senha guardada).
const { API_URL, ACTIONS_ID_TOKEN_REQUEST_URL: PEDIR, ACTIONS_ID_TOKEN_REQUEST_TOKEN: SENHA } = process.env;
export const ligada = !!(API_URL && PEDIR && SENHA);
let cracha = null, vence = 0;
async function token() {
  if (Date.now() < vence) return cracha;
  const r = await fetch(PEDIR + '&audience=cardapio-3d', { headers: { Authorization: 'Bearer ' + SENHA }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('GitHub nao deu o cracha: ' + r.status);
  cracha = (await r.json()).value; vence = JSON.parse(Buffer.from(cracha.split('.')[1], 'base64url')).exp * 1000 - 60000; return cracha;
}
const esperar = ms => new Promise(r => setTimeout(r, ms));
// Internet instavel ou servidor ocupado: tenta de novo. Recusa de verdade (4xx): para na hora
async function insistir(f) { for (let t = 0; ; t++) { try { return await f(); } catch (e) { if (e.fim || t >= 4) throw e; await esperar(1500 * 2 ** t); } } }
const conferir = async (r, oque) => { if (r.ok) return r; throw Object.assign(new Error(`${oque}: ${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`), { fim: r.status < 500 && r.status !== 429 }); };
export const pedir = (metodo, caminho, dados) => insistir(async () => (await conferir(await fetch(API_URL + '/montador' + caminho, { method: metodo, headers: { Authorization: 'Bearer ' + await token(), 'Content-Type': 'application/json' }, body: dados && JSON.stringify(dados), signal: AbortSignal.timeout(60000) }), caminho)).json());
export const baixar = async (balde, caminho) => { const { url } = await pedir('POST', '/arquivos/baixar', { balde, caminho }); return insistir(async () => Buffer.from(await (await conferir(await fetch(url, { signal: AbortSignal.timeout(300000) }), caminho)).arrayBuffer())); };
export const subir = async (balde, caminho, corpo, tipo, cache = '3600') => { const { url } = await pedir('POST', '/arquivos/enviar', { balde, caminho }); await insistir(async () => conferir(await fetch(url, { method: 'PUT', headers: { 'Content-Type': tipo, 'Cache-Control': 'max-age=' + cache }, body: corpo, signal: AbortSignal.timeout(300000) }), caminho)); };
export const tirar = (balde, caminhos) => caminhos.length ? pedir('POST', '/arquivos/apagar', { balde, caminhos }) : null;
