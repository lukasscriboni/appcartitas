import { readFile } from 'node:fs/promises'; import sharp from 'sharp';
import { planos, abrirBase, buscarImagen, decidir, BUSQUEDA_FOTO, ANCHO_CARTA } from '../site/js/imagen.js'; import { bajarImagen } from '../scripts/bajar-huellas.mjs';
const { cartas } = JSON.parse(await readFile('site/datos/cartas.json')); const b = await readFile('site/datos/huellas.bin');
const base = abrirBase(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); const P = new Map(cartas.map(c => [c.id, c])); const nom = id => P.get(id).nombre.replace(/\s*\(.*/, '');
let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), r = (a, b) => a + (b - a) * rnd();
const tam = {}; const hor = new Set(); 
const niveles = { normal: [.5, .8, 0], dificil: [1, 1.6, .5], extremo: [1.4, 2.4, .8] }; const muestra = [...base.ids].sort(() => rnd() - .5).slice(0, 260);
const seg = r => { const [d] = decidir(r, nom); return d?.segura ? d : null; }; const R = {}; let ms = 0, nq = 0;
for (const id of muestra) {
  const h = hor.has(id), by = await bajarImagen(P.get(id).imagen), W = h ? 280 : 200, H = h ? 200 : 280, px = await sharp(by).resize(W, H, { fit: 'fill' }).ensureAlpha().raw().toBuffer(); const m = await sharp(by).metadata(); if (m.width > m.height) continue; tam[m.width + 'x' + m.height] = (tam[m.width + 'x' + m.height] ?? 0) + 1;
  const an = h ? ANCHO_CARTA * 88 / 63 : ANCHO_CARTA, al = h ? ANCHO_CARTA : ANCHO_CARTA * 88 / 63, w = Math.round(an * 1.3), hh = Math.round(al * 1.3);
  for (const [nv, [g, bl, refl]] of Object.entries(niveles)) {
    const e = r(1 - .1 * g, 1 + .03 * g), dx = r(-.04, .04) * g * an, dy = r(-.03, .03) * g * al, a = r(-.05, .05) * g, kx = r(-.05, .05) * g, ky = r(-.05, .05) * g, luz = r(.5, 1.1), gam = r(.8, 1.3), tr = r(.85, 1.1), tb = r(.75, 1.1), gx = r(-.4, .4) * an, gy = r(-.4, .4) * al, gr = r(.12, .3) * al, bg = [r(20, 230), r(20, 230), r(20, 230)];
    const o = new Uint8ClampedArray(w * hh * 4), off = [-.35, .35].flatMap(i => [-.35, .35].map(j => [i, j]));
    for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const c = [0, 0, 0];
      for (const [i, j] of off) { const X = x + i * bl - w / 2 - dx, Y = y + j * bl - hh / 2 - dy; let u = (X * Math.cos(a) + Y * Math.sin(a)) / an / e, v = (-X * Math.sin(a) + Y * Math.cos(a)) / al / e; const k = 1 + kx * u + ky * v; u = u / k + .5; v = v / k + .5; const q = u >= 0 && u < 1 && v >= 0 && v < 1 ? ((v * H) | 0) * W + ((u * W) | 0) : -1; for (let z = 0; z < 3; z++) c[z] += (q < 0 ? bg[z] : px[q * 4 + z]) / 4 }
      const G = refl * 230 * Math.exp(-((x - w / 2 - gx) ** 2 + (y - hh / 2 - gy) ** 2) / gr / gr); const n = r(-9, 9); const T = [tr, 1, tb]; for (let z = 0; z < 3; z++) o[(y * w + x) * 4 + z] = 255 * (c[z] / 255) ** gam * luz * T[z] + G + n }
    const im = planos(o, w, hh), M = { cx: w / 2, cy: hh / 2, an, al, giro: 0 }, t = performance.now(), q = buscarImagen(im, M, base, { finalistas: 40 }); ms += performance.now() - t; nq++;
    const f = buscarImagen(im, M, base, { finalistas: 40, omitir: i => nom(i) === nom(id) });
    const mar = L => L[0].parecido - (L.find(x => nom(x.id) !== nom(L[0].id))?.parecido ?? 0);
    const D = seg(q), F = seg(f), foto = nv === 'normal' ? seg(buscarImagen(im, { ...M, an: w, al: w * 88 / 63 }, base, { posiciones: BUSQUEDA_FOTO, finalistas: 200 })) : null; (R[nv] ??= []).push({ D: D && D.nombre === nom(id), DM: D && D.nombre !== nom(id), F: !!F, FO: foto && foto.nombre === nom(id), FM: foto && foto.nombre !== nom(id), ok: nom(q[0].id) === nom(id), exacta: q[0].id === id, s: q[0].parecido, m: mar(q), fs: f[0].parecido, fm: mar(f), id, d: P.get(q[0].id).nombre });
  } }
console.log('tamaños', JSON.stringify(tam), 'ms por búsqueda', (ms / nq).toFixed(0), 'cartas', base.n);
for (const [nv, L] of Object.entries(R)) { const c = f => (100 * L.filter(f).length / L.length).toFixed(1) + '%', so = k => L.map(x => x[k]).sort((a, b) => a - b), pc = (k, p) => so(k)[Math.floor(p * (L.length - 1))].toFixed(2);
  console.log(`== ${nv}: nombre ${c(x => x.ok)} exacta ${c(x => x.exacta)} | parecido p5 ${pc('s', .05)} p50 ${pc('s', .5)} | margen p5 ${pc('m', .05)} p50 ${pc('m', .5)} | sin la carta: parecido p95 ${pc('fs', .95)} max ${pc('fs', 1)} margen p95 ${pc('fm', .95)} max ${pc('fm', 1)}`);
  console.log(`   parecido APP: bien ${c(x => x.D)} mal ${c(x => x.DM)} ausente ${c(x => x.F)} | foto bien ${c(x => x.FO)} mal ${c(x => x.FM)}`);
  if (0) for (const [a, b] of [[.5, .08], [.55, .1], [.6, .1], [.6, .15], [.65, .12], [.7, .15]]) console.log(`   parecido>${a} margen>${b}: acepta bien ${c(x => x.ok && x.s > a && x.m > b)} acepta mal ${c(x => !x.ok && x.s > a && x.m > b)} | carta ausente aceptada ${c(x => x.fs > a && x.fm > b)}`);
  console.log('   fallas:', L.filter(x => !x.ok).slice(0, 5).map(x => P.get(x.id).nombre + ' -> ' + x.d + ' ' + x.s.toFixed(2)).join(' | ')) }
