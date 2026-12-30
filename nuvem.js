// Endereco do banco (Supabase). Os dois valores sao publicos: quem protege os dados sao as regras em banco/banco.sql.
// Nunca coloque aqui a chave secreta (sb_secret_... ou service_role).
export const URL_BANCO = 'https://rmaoucceuurxpnwznlpr.supabase.co';
export const CHAVE_PUBLICA = 'sb_publishable_03tH-O437dIEF9z2Yc6kJQ_yvFJcv_t';
export const RESTAURANTE = ''; // slug do restaurante que aparece quando o endereco nao diz qual (?r=slug)
export const ligado = !!(URL_BANCO && CHAVE_PUBLICA);
const pedir = async (caminho, op) => { const r = await fetch(URL_BANCO + '/rest/v1/' + caminho, {...op, headers: {apikey: CHAVE_PUBLICA, 'Content-Type': 'application/json'}}); if (!r.ok) throw Error('Banco respondeu ' + r.status); return r.json(); };
export const cardapio = slug => pedir(`cardapio?slug=eq.${encodeURIComponent(slug)}&order=criado.desc`);
export const prova = id => pedir('rpc/prova', {method: 'POST', body: JSON.stringify({p: id})});
export const arquivo = caminho => `${URL_BANCO}/storage/v1/object/public/modelos/${caminho}`;
