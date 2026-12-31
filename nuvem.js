// Enderecos da nuvem. Os valores daqui sao publicos. Nunca coloque aqui a chave secreta (sb_secret_... ou service_role).
// O site so fala com a API (supabase/functions/api). O banco nao aceita pedido direto do navegador.
const URL_BANCO = 'https://rmaoucceuurxpnwznlpr.supabase.co';
export const API = URL_BANCO + '/functions/v1/api';
export const LOGIN = [URL_BANCO, 'sb_publishable_03tH-O437dIEF9z2Yc6kJQ_yvFJcv_t']; // usado so para entrar na conta
export const RESTAURANTE = 'teste'; // slug do restaurante que aparece quando o endereco nao diz qual (?r=slug)
export async function api(metodo, caminho, dados, token) {
  const r = await fetch(API + caminho, {method: metodo, headers: {...(dados && {'Content-Type': 'application/json'}), ...(token && {Authorization: 'Bearer ' + token})}, body: dados && JSON.stringify(dados), signal: AbortSignal.timeout(30000)}), d = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(Error(d?.erro ?? `O servidor respondeu ${r.status}. Tente de novo.`), {status: r.status}); return d;
}
export const cardapio = slug => api('GET', '/cardapio/' + encodeURIComponent(slug));
export const prova = id => api('GET', '/prova/' + encodeURIComponent(id));
export const arquivo = caminho => `${URL_BANCO}/storage/v1/object/public/modelos/${caminho}`; // fotos e modelos do cardapio, que sao publicos
