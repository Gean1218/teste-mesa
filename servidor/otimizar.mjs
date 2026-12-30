// Otimiza os modelos que já vêm com o app (pizza e açaí), sem mudar o tamanho.
// Uso: npm run otimizar  (guarda os originais em modelos/originais/)
import fs from 'node:fs';
import path from 'node:path';
import { preparar } from './modelo.mjs';

const pasta = path.resolve(import.meta.dirname, '..', 'modelos'), guarda = path.join(pasta, 'originais');
fs.mkdirSync(guarda, { recursive: true });
for (const nome of process.argv.slice(2).length ? process.argv.slice(2) : ['pizza.glb', 'acai.glb']) {
  const original = path.join(guarda, nome);
  if (!fs.existsSync(original)) fs.copyFileSync(path.join(pasta, nome), original);
  const bruto = fs.readFileSync(original), r = await preparar(bruto, { manterTamanho: true });
  fs.writeFileSync(path.join(pasta, nome), r.glb);
  console.log(`${nome}: ${(bruto.length / 1024).toFixed(0)} KB -> ${(r.glb.length / 1024).toFixed(0)} KB, ${r.triangulos.depois} triângulos, ${(r.medidas.largura * 100).toFixed(1)} cm de largura`);
}
