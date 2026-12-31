// API do cardapio: a unica porta entre o site, o montador do GitHub e o banco. Roda no Supabase (Edge Function "api").
// A chave secreta do banco existe so aqui dentro, posta pelo proprio Supabase. Nunca vai para o site nem para o GitHub.
import { createClient } from 'npm:@supabase/supabase-js@2.121.0';
import { createRemoteJWKSet, jwtVerify } from 'npm:jose@6.1.0';

const URL_BANCO = Deno.env.get('SUPABASE_URL')!;
const SECRETA = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const banco = createClient(URL_BANCO, SECRETA, { auth: { persistSession: false, autoRefreshToken: false } });

const ORIGENS = ['https://gean1218.github.io']; // sites que podem chamar a API pelo navegador
// Quem monta os pratos: so este robo, deste repositorio, na main. O cracha e assinado pelo GitHub e vale poucos minutos
const GITHUB = 'https://token.actions.githubusercontent.com';
const ROBO = { repository: 'Gean1218/teste-mesa', repository_id: '1513931075', ref: 'refs/heads/main', job_workflow_ref: 'Gean1218/teste-mesa/.github/workflows/montar.yml@refs/heads/main' };
const crachas = createRemoteJWKSet(new URL(GITHUB + '/.well-known/jwks'));

class Erro extends Error { constructor(public status: number, msg: string) { super(msg); } }
type Dados = Record<string, unknown>;
// Mensagem escrita por nos no banco (P0001) vai para a pessoa. O resto fica so no registro, sem vazar detalhe
// deno-lint-ignore no-explicit-any
const certo = ({ data, error }: { data: any; error: any }) => {
  if (!error) return data;
  if (error.code === 'P0001') throw new Erro(/não encontrado/.test(error.message) ? 404 : 409, error.message);
  if (/^(22|23)/.test(error.code ?? '')) throw new Erro(400, 'Algum dado não foi aceito. Confira os campos.');
  throw new Error(`banco ${error.code ?? ''}: ${error.message}`);
};
const rpc = async (f: string, d: Dados = {}) => certo(await banco.rpc(f, d));

// ---------- conferencia do que chega ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const codigo = (v: unknown) => { if (typeof v !== 'string' || !UUID.test(v)) throw new Erro(400, 'Código inválido.'); return v; };
const texto = (v: unknown, max: number, nome: string, min = 0) => { const t = typeof v === 'string' ? v.trim() : null; if (t === null || t.length < min || t.length > max) throw new Erro(400, `Confira o campo ${nome}.`); return t; };
const numero = (v: unknown, a: number, b: number, nome: string) => { if (typeof v !== 'number' || !(v >= a && v <= b)) throw new Erro(400, `${nome} precisa estar entre ${a} e ${b}.`); return v; };
const REGRAS: Record<string, (v: unknown) => unknown> = {
  nome: v => texto(v, 80, 'nome', 1), preco: v => texto(v, 20, 'preço'), descricao: v => texto(v, 300, 'descrição'), largura: v => numero(v, 3, 80, 'A largura (cm)'),
  forca: v => numero(v, 0, 1, 'A força da cor'), brilho: v => v === null ? null : numero(v, 0, 1, 'O brilho'), espelhar: v => { if (v !== null && !['z+', 'z-', 'x+', 'x-'].includes(v as string)) throw new Erro(400, 'Ajuste inválido.'); return v; },
  giros: v => { if (!Array.isArray(v) || v.length > 12 || v.some(g => !Array.isArray(g) || g.length !== 2 || !['x', 'y', 'z'].includes(g[0]) || ![90, 180, 270, -90].includes(g[1]))) throw new Erro(400, 'Giro inválido.'); return v; },
  conserto: v => { if (typeof v !== 'boolean') throw new Erro(400, 'Ajuste inválido.'); return v; },
};
const so = (d: Dados, campos: string[]) => { const r: Dados = {}; for (const c of Object.keys(d)) { if (!campos.includes(c)) throw new Erro(400, `Campo não aceito: ${c.slice(0, 30)}.`); r[c] = REGRAS[c](d[c]); } if (!Object.keys(r).length) throw new Erro(400, 'Nada para mudar.'); return r; };
async function corpo(req: Request): Promise<Dados> {
  if (Number(req.headers.get('content-length') ?? 0) > 20000) throw new Erro(413, 'Pedido grande demais.');
  const t = await req.text(); if (t.length > 20000) throw new Erro(413, 'Pedido grande demais.');
  let d; try { d = JSON.parse(t || '{}'); } catch { throw new Erro(400, 'Pedido inválido.'); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Erro(400, 'Pedido inválido.'); return d;
}

// ---------- quem esta chamando ----------
const token = (req: Request) => req.headers.get('authorization')?.match(/^Bearer (\S+)$/)?.[1] ?? '';
async function limite(chave: string, max: number, seg: number) { if (!await rpc('pode', { c: chave, maximo: max, segundos: seg })) throw new Erro(429, 'Muitos pedidos seguidos. Espere um pouco e tente de novo.'); }
async function visitante(req: Request) {
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? '?';
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(SECRETA + ip))); await limite('v:' + Array.from(h.slice(0, 12), b => b.toString(16).padStart(2, '0')).join(''), 300, 60);
}
async function pessoa(req: Request): Promise<string> {
  const t = token(req); if (!t) throw new Erro(401, 'Entre na sua conta.');
  const { data, error } = await banco.auth.getUser(t); if (error || !data.user) throw new Erro(401, 'Sua sessão acabou. Entre de novo.');
  await limite('u:' + data.user.id, 400, 60); return data.user.id;
}
async function robo(req: Request) {
  try { const { payload: p } = await jwtVerify(token(req), crachas, { issuer: GITHUB, audience: 'cardapio-3d', algorithms: ['RS256'] });
    if (Object.entries(ROBO).some(([k, v]) => String(p[k]) !== v) || !['schedule', 'workflow_dispatch'].includes(String(p.event_name))) throw 0;
  } catch { throw new Erro(401, 'Acesso negado.'); }
}

// ---------- arquivos: a API da um link que so serve para aquele arquivo e vence sozinho ----------
const linkEnvio = async (balde: string, caminho: string) => certo(await banco.storage.from(balde).createSignedUploadUrl(caminho, { upsert: true })).signedUrl as string;
const caminhoBom = (balde: unknown, c: unknown) => {
  if (!['videos', 'brutos', 'modelos'].includes(balde as string) || typeof c !== 'string' || !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[a-z0-9-]{1,40}(\.(jpg|glb))?$/.test(c)) throw new Erro(400, 'Arquivo inválido.');
  c.split('/').slice(0, 2).forEach(codigo); return [balde as string, c] as const;
};
const nomes = (modo: unknown, n: number, foto: boolean) => [...Array.from({ length: n }, (_, i) => modo === 'fotos' ? `foto-${String(i).padStart(3, '0')}.jpg` : `video-${String(i).padStart(2, '0')}`), ...(foto ? ['foto'] : [])];
const listar = async (balde: string, dir: string) => (certo(await banco.storage.from(balde).list(dir, { limit: 1000 })) ?? []).map((x: { name: string }) => x.name) as string[];

const DO_ROBO = ['estado', 'erro', 'capa', 'tarefa', 'enviado', 'modelo', 'iphone', 'luz', 'cor', 'altura', 'bytes', 'versao', 'refazer'];
type Rota = [string, RegExp, 'todos' | 'pessoa' | 'robo', (x: { req: Request; q: URLSearchParams; a: string[]; u: string }) => Promise<unknown>];
const ROTAS: Rota[] = [
  // visitante do cardapio
  ['GET', /^\/saude$/, 'todos', async () => ({ ok: true })],
  ['GET', /^\/cardapio\/([a-z0-9-]{2,60})$/, 'todos', async ({ a }) => certo(await banco.from('cardapio').select('id,nome,preco,descricao,largura,substitui,capa,modelo,iphone,luz,versao').eq('slug', a[0]).order('criado', { ascending: false }).limit(200))],
  ['GET', /^\/prova\/([^/]+)$/, 'todos', async ({ a }) => rpc('prova', { p: codigo(a[0]) })],
  // dono do restaurante
  ['GET', /^\/restaurantes$/, 'pessoa', async ({ u }) => rpc('meus_restaurantes', { u })],
  ['POST', /^\/restaurantes$/, 'pessoa', async ({ u, req }) => ({ id: await rpc('criar_restaurante', { u, nome_r: texto((await corpo(req)).nome, 80, 'nome', 1) }) })],
  ['GET', /^\/restaurantes\/([^/]+)\/pratos$/, 'pessoa', async ({ u, a }) => rpc('meus_pratos', { u, r: codigo(a[0]) })],
  ['POST', /^\/restaurantes\/([^/]+)\/pratos$/, 'pessoa', async ({ u, a, req }) => {
    const { substitui, ...d } = await corpo(req), limpo = so(d, ['nome', 'preco', 'descricao', 'largura']); REGRAS.nome(limpo.nome); REGRAS.largura(limpo.largura);
    if (substitui != null && !(typeof substitui === 'string' && /^[0-9a-z-]{1,40}$/.test(substitui))) throw new Erro(400, 'Prato para trocar inválido.');
    return { id: await rpc('criar_prato', { u, r: codigo(a[0]), d: { ...limpo, substitui: substitui ?? null } }) };
  }],
  ['POST', /^\/pratos\/([^/]+)\/arquivo$/, 'pessoa', async ({ u, a, req }) => {
    const { nome } = await corpo(req); if (typeof nome !== 'string' || !/^(video-(0\d|1[01])|foto-(0\d\d|1[0-4]\d)\.jpg|foto)$/.test(nome)) throw new Erro(400, 'Arquivo inválido.');
    return { url: await linkEnvio('videos', `${await rpc('pasta_envio', { u, p: codigo(a[0]) })}/${nome}`) };
  }],
  ['POST', /^\/pratos\/([^/]+)\/enviar$/, 'pessoa', async ({ u, a, req }) => {
    const { partes, foto, modo } = await corpo(req), p = codigo(a[0]); if (!Number.isInteger(partes) || (partes as number) < 1 || (partes as number) > 150 || typeof foto !== 'boolean' || !['video', 'fotos'].includes(modo as string)) throw new Erro(400, 'Envio inválido.');
    const dono = certo(await banco.rpc('prato_de', { u, p })), tem = new Set(await listar('videos', `${dono.restaurante}/${p}`));
    if (nomes(modo, partes as number, foto).some(n => !tem.has(n))) throw new Erro(409, 'Faltou uma parte do envio. Envie de novo.');
    await rpc('enviar_prato', { u, p, n_partes: partes, foto, modo_envio: modo }); return { ok: true };
  }],
  ['PATCH', /^\/pratos\/([^/]+)$/, 'pessoa', async ({ u, a, req }) => { await rpc('mudar_prato', { u, p: codigo(a[0]), d: so(await corpo(req), Object.keys(REGRAS)) }); return { ok: true }; }],
  ['POST', /^\/pratos\/([^/]+)\/publicar$/, 'pessoa', async ({ u, a, req }) => { const { no_ar } = await corpo(req); if (typeof no_ar !== 'boolean') throw new Erro(400, 'Pedido inválido.'); await rpc('publicar_prato', { u, p: codigo(a[0]), no_ar }); return { ok: true }; }],
  ['DELETE', /^\/pratos\/([^/]+)$/, 'pessoa', async ({ u, a, q }) => { await rpc('apagar_prato', { u, p: codigo(a[0]), so_envio: q.get('so') === 'envio' }); return { ok: true }; }],
  // robo que monta os pratos
  ['GET', /^\/montador\/fila$/, 'robo', async () => { await rpc('limpar_abandonados'); return { pratos: certo(await banco.from('pratos').select('*').or('estado.in.("na fila",conferindo,montando,otimizando),refazer.is.true').order('criado').limit(20)), lixo: certo(await banco.from('lixo').select('prato').limit(1)).length }; }],
  ['PATCH', /^\/montador\/pratos\/([^/]+)$/, 'robo', async ({ a, req }) => { const d = await corpo(req); if (!Object.keys(d).length || Object.keys(d).some(k => !DO_ROBO.includes(k))) throw new Erro(400, 'Campo não aceito.'); return certo(await banco.from('pratos').update(d).eq('id', codigo(a[0])).select('*').maybeSingle()); }],
  ['POST', /^\/montador\/pratos\/([^/]+)\/falhar$/, 'robo', async ({ a, req }) => { await rpc('falhar_prato', { p: codigo(a[0]), motivo: texto((await corpo(req)).erro, 300, 'erro', 1) }); return { ok: true }; }],
  ['POST', /^\/montador\/arquivos\/(baixar|enviar|apagar)$/, 'robo', async ({ a, req }) => {
    const d = await corpo(req);
    if (a[0] === 'apagar') { if (!Array.isArray(d.caminhos) || d.caminhos.length > 200) throw new Erro(400, 'Lista inválida.'); const l = d.caminhos.map(c => caminhoBom(d.balde, c)[1]); if (l.length) certo(await banco.storage.from(d.balde as string).remove(l)); return { ok: true }; }
    const [b, c] = caminhoBom(d.balde, d.caminho); return { url: a[0] === 'enviar' ? await linkEnvio(b, c) : certo(await banco.storage.from(b).createSignedUrl(c, 600)).signedUrl };
  }],
  ['POST', /^\/montador\/limpar$/, 'robo', async () => {
    const l = certo(await banco.from('lixo').select('*').limit(10));
    for (const x of l) { for (const b of ['videos', 'brutos', 'modelos']) { const dir = `${x.restaurante}/${x.prato}`, itens = await listar(b, dir); if (itens.length) certo(await banco.storage.from(b).remove(itens.map(n => `${dir}/${n}`))); } certo(await banco.from('lixo').delete().eq('prato', x.prato)); }
    return { limpos: l.length };
  }],
];

Deno.serve(async req => {
  const u = new URL(req.url), caminho = u.pathname.replace(/^\/api(?=\/|$)/, '') || '/', origem = req.headers.get('origin');
  const cab: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', Vary: 'Origin' };
  if (origem && ORIGENS.includes(origem)) Object.assign(cab, { 'Access-Control-Allow-Origin': origem, 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE', 'Access-Control-Max-Age': '3600' });
  const responder = (s: number, d: unknown) => new Response(JSON.stringify(d), { status: s, headers: cab });
  try {
    if (origem && !ORIGENS.includes(origem)) throw new Erro(403, 'Site não autorizado.');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cab });
    const achou = ROTAS.filter(r => r[1].test(caminho)), rota = achou.find(r => r[0] === req.method); if (!rota) throw new Erro(achou.length ? 405 : 404, 'Endereço não existe.');
    let quem = ''; if (rota[2] === 'pessoa') quem = await pessoa(req); else if (rota[2] === 'robo') await robo(req); else if (caminho !== '/saude') await visitante(req);
    const r = await rota[3]({ req, q: u.searchParams, a: caminho.match(rota[1])!.slice(1), u: quem }); if (caminho.startsWith('/cardapio/')) cab['Cache-Control'] = 'public, max-age=30';
    return responder(200, r);
  } catch (e) {
    if (e instanceof Erro) return responder(e.status, { erro: e.message });
    console.error(req.method, caminho, e); return responder(500, { erro: 'Algo deu errado aqui. Tente de novo em instantes.' });
  }
});
