// Ambientes de luz HDR usados no laboratorio, na mesa e no modo simples
import * as T from 'three';
export function ambiente(r, tipo) {
  const c = new T.Scene(), painel = (cor, f, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({color: new T.Color(cor).multiplyScalar(f), side: T.DoubleSide})); m.position.set(x, y, z); m.lookAt(0, 0, 0); c.add(m); };
  const sala = (cor, f) => c.add(new T.Mesh(new T.SphereGeometry(20, 24, 16), new T.MeshBasicMaterial({color: new T.Color(cor).multiplyScalar(f), side: T.BackSide})));
  if (tipo === 'restaurante') { sala('#7a4a28', .35); for (const [x, z] of [[-3, -4], [2, -5], [5, 1], [-5, 2], [0, 4]]) painel('#ffc27a', 26, x, 5, z, 1.3, 1.3); painel('#ffd9a8', 5, 0, 7, -3, 6, 2); }
  else if (tipo === 'janela') { sala('#8d97a3', .4); painel('#eaf3ff', 13, -6, 4, -3, 3, 5); painel('#eaf3ff', 13, -4, 4, -6.5, 3, 5); painel('#fff1dd', 1.5, 6, 3, 2, 5, 5); }
  else { sala('#85807a', .45); painel('#ffffff', 11, 0, 6, -5, 6, 2.2); painel('#fff2e2', 7, -6, 4, 1, 2, 4); painel('#fff2e2', 5, 6, 3, 2, 2, 4); }
  const p = new T.PMREMGenerator(r), t = p.fromScene(c, .015).texture; p.dispose(); return t;
}
