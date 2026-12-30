// Mostra a foto com uma moldura para marcar onde esta o prato. A foto nao sai do aparelho por aqui.
export async function abrirFoto(arquivo, caixa, aoMudar = () => {}, inicial) {
  let img; try { img = await createImageBitmap(arquivo, {imageOrientation: 'from-image'}); } catch (e) { throw Error('Não consegui abrir essa foto. Use JPG, PNG ou WebP.'); }
  const k = Math.min(1, 900 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(img, 0, 0, c.width, c.height); img.close();
  const px = x.getImageData(0, 0, c.width, c.height).data, r = inicial ? {...inicial} : {x: .1, y: .1, w: .8, h: .8};
  const v = document.createElement('div'); v.className = 'foto-r'; v.style.cssText = 'position:relative;touch-action:none;user-select:none;overflow:hidden;border-radius:14px;line-height:0;width:fit-content;max-width:100%;margin:auto';
  c.style.cssText = 'display:block;max-width:100%;max-height:46vh;width:auto;height:auto'; const m = document.createElement('div'); m.tabIndex = 0; m.setAttribute('role', 'group'); m.setAttribute('aria-label', 'Moldura do prato. Setas movem, Shift com setas muda o tamanho'); m.style.cssText = 'position:absolute;border:3px solid #fff;border-radius:42%/42%;box-shadow:0 0 0 2000px #0008;cursor:move';
  const cantos = [['x0y0', 'nwse'], ['x1y0', 'nesw'], ['x0y1', 'nesw'], ['x1y1', 'nwse']].map(([id, cur]) => { const a = document.createElement('i'); a.dataset.c = id; a.style.cssText = `position:absolute;width:44px;height:44px;${id[1] === '0' ? 'left' : 'right'}:-12px;${id[3] === '0' ? 'top' : 'bottom'}:-12px;cursor:${cur}-resize;background:radial-gradient(circle,#fff 0 9px,#b8240f 9px 12px,transparent 13px)`; m.append(a); return a; });
  v.append(c, m); caixa.replaceChildren(v);
  const poe = () => { for (const [a, b] of [['left', r.x], ['top', r.y], ['width', r.w], ['height', r.h]]) m.style[a] = b * 100 + '%'; }, L = (a, x, y) => Math.min(y, Math.max(x, a));
  let p = null; v.onpointerdown = e => { p = {q: e.target.dataset.c || 'm', x: e.clientX, y: e.clientY, r: {...r}}; if (e.target === c) return p = null; v.setPointerCapture(e.pointerId); };
  v.onpointermove = e => { if (!p) return; const b = c.getBoundingClientRect(), dx = (e.clientX - p.x) / b.width, dy = (e.clientY - p.y) / b.height, o = p.r;
    if (p.q === 'm') { r.x = L(o.x + dx, 0, 1 - o.w); r.y = L(o.y + dy, 0, 1 - o.h); } else { if (p.q[1] === '0') { r.x = L(o.x + dx, 0, o.x + o.w - .1); r.w = o.x + o.w - r.x; } else r.w = L(o.w + dx, .1, 1 - o.x); if (p.q[3] === '0') { r.y = L(o.y + dy, 0, o.y + o.h - .1); r.h = o.y + o.h - r.y; } else r.h = L(o.h + dy, .1, 1 - o.y); } poe(); };
  v.onpointerup = v.onpointercancel = () => { if (p) { p = null; aoMudar(); } };
  m.onkeydown = e => { const d = {ArrowLeft: [-.02, 0], ArrowRight: [.02, 0], ArrowUp: [0, -.02], ArrowDown: [0, .02]}[e.key]; if (!d) return; e.preventDefault(); if (e.shiftKey) { r.w = L(r.w + d[0], .1, 1 - r.x); r.h = L(r.h + d[1], .1, 1 - r.y); } else { r.x = L(r.x + d[0], 0, 1 - r.w); r.y = L(r.y + d[1], 0, 1 - r.h); } poe(); aoMudar(); };
  poe(); return {mover(n) { Object.assign(r, n); poe(); }, px, w: c.width, h: c.height, recorte: r};
}
