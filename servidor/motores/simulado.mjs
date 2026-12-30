// Simulação para testar o fluxo sem gastar crédito.
// Não usa o vídeo: devolve sempre o açaí de exemplo. O painel marca o prato como simulação.
import fs from 'node:fs';
import path from 'node:path';

const exemplo = path.join(import.meta.dirname, '..', '..', 'modelos', 'acai.glb');
const prontos = new Map();
export const LIMITES = { largura: 1920, altura: 1080, segundos: 180 };
export const simulado = true;
export const chave = () => null;
export async function enviar() { const t = 'sim-' + Date.now(); prontos.set(t, Date.now() + 3000); return t; }
export const enviarFotos = enviar;
export async function estado(t) { return Date.now() >= (prontos.get(t) ?? 0) ? { estado: 'pronto' } : { estado: 'esperando' }; }
export async function baixar() { return fs.readFileSync(exemplo); }
