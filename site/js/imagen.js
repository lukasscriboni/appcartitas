// Reconoce la carta por su ilustración: compara una "huella" (la imagen reducida a una grilla
// de colores) con la de todas las cartas. Lo usan la app y scripts/bajar-huellas.mjs.
export const COLS = 12, FILAS = 16;
const CELDAS = COLS * FILAS;
export const LARGO = CELDAS * 3;
export const ANCHO_CARTA = 96; // píxeles de ancho de la carta en la imagen que se compara
const PUNTOS = [-0.33, 0, 0.33];

// RGBA -> brillo y dos canales de color separados.
export function planos(rgba, w, h) {
  const n = w * h, Y = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = rgba[j], g = rgba[j + 1], b = rgba[j + 2];
    Y[i] = 0.3 * r + 0.59 * g + 0.11 * b; A[i] = r - g; B[i] = b - (r + g) / 2;
  }
  return { w, h, c: [Y, A, B] };
}

// Una pose dice dónde está la carta: centro (cx, cy), vector del ancho (ux, uy), vector del alto
// (vx, vy) y perspectiva (p, q). Con u y v entre -0.5 y 0.5 recorre toda la carta.
export function punto(P, u, v) {
  const d = 1 + P.p * u + P.q * v;
  return [P.cx + (u * P.ux + v * P.vx) / d, P.cy + (u * P.uy + v * P.vy) / d];
}
export const poseRecta = (cx, cy, an, al, giro = 0) => ({ cx, cy, ux: an * Math.cos(giro), uy: an * Math.sin(giro), vx: -al * Math.sin(giro), vy: al * Math.cos(giro), p: 0, q: 0 });

const US = [], VS = [];
for (let f = 0; f < FILAS; f++) for (let c = 0; c < COLS; c++) for (const pf of PUNTOS) for (const pc of PUNTOS) { US.push((c + 0.5 + pc) / COLS - 0.5); VS.push((f + 0.5 + pf) / FILAS - 0.5); }

export function huellaCruda({ w, h, c }, P) {
  const v = new Float32Array(LARGO);
  for (let k = 0, s = 0; k < CELDAS; k++) {
    let y = 0, a = 0, b = 0;
    for (let z = 0; z < 9; z++, s++) {
      const u = US[s], t = VS[s], d = 1 + P.p * u + P.q * t;
      let px = Math.round(P.cx + (u * P.ux + t * P.vx) / d - 0.5), py = Math.round(P.cy + (u * P.uy + t * P.vy) / d - 0.5);
      px = px < 0 ? 0 : px >= w ? w - 1 : px; py = py < 0 ? 0 : py >= h ? h - 1 : py;
      const i = py * w + px;
      y += c[0][i]; a += c[1][i]; b += c[2][i];
    }
    v[k] = y; v[CELDAS + k] = a; v[2 * CELDAS + k] = b;
  }
  // Quitar promedio y escala vuelve la huella insensible al brillo y al tono de la luz.
  const norma = (d, n) => { let s = 0; for (let i = d; i < d + n; i++) s += v[i] * v[i]; return Math.sqrt(s); };
  for (let p = 0; p < 3; p++) {
    let m = 0;
    for (let i = p * CELDAS; i < (p + 1) * CELDAS; i++) m += v[i];
    m /= CELDAS;
    for (let i = p * CELDAS; i < (p + 1) * CELDAS; i++) v[i] -= m;
  }
  const ny = norma(0, CELDAS) || 1, nc = Math.max(norma(CELDAS, 2 * CELDAS), 0.2 * ny);
  for (let i = 0; i < CELDAS; i++) v[i] /= ny;
  for (let i = CELDAS; i < LARGO; i++) v[i] = (0.8 * v[i]) / nc;
  return v;
}

function centrar(v, media) {
  let s = 0;
  for (let i = 0; i < LARGO; i++) { v[i] -= media[i]; s += v[i] * v[i]; }
  s = Math.sqrt(s) || 1;
  for (let i = 0; i < LARGO; i++) v[i] /= s;
  return v;
}

// items: [{ id, huella }]. Restar la media quita lo que todas las cartas comparten (marco, caja de texto).
export function armarBase(items) {
  const media = new Float32Array(LARGO), n = items.length;
  for (const it of items) for (let i = 0; i < LARGO; i++) media[i] += it.huella[i] / n;
  const cabeza = new Int32Array([n, LARGO]), ids = Int32Array.from(items, (i) => i.id);
  const datos = new Int8Array(n * LARGO);
  items.forEach((it, k) => {
    const v = centrar(Float32Array.from(it.huella), media);
    let max = 0;
    for (const x of v) max = Math.max(max, Math.abs(x));
    for (let i = 0; i < LARGO; i++) datos[k * LARGO + i] = Math.round((v[i] / max) * 127);
  });
  const partes = [cabeza, ids, media, datos].map((a) => new Uint8Array(a.buffer));
  const todo = new Uint8Array(partes.reduce((t, p) => t + p.length, 0));
  let d = 0;
  for (const p of partes) { todo.set(p, d); d += p.length; }
  return todo;
}

export function abrirBase(buffer) {
  const [n, largo] = new Int32Array(buffer, 0, 2);
  if (largo !== LARGO) throw new Error('Huellas de otra versión');
  const ids = new Int32Array(buffer, 8, n), media = new Float32Array(buffer, 8 + 4 * n, LARGO);
  const d = 8 + 4 * n + 4 * LARGO, datos = new Int8Array(buffer, d, n * LARGO);
  const inv = new Float32Array(n), chicas = new Float32Array(n * LARGO_CHICO);
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let i = k * LARGO; i < (k + 1) * LARGO; i++) s += datos[i] * datos[i];
    inv[k] = 1 / Math.sqrt(s);
    chicas.set(achicar(datos.subarray(k * LARGO, (k + 1) * LARGO)), k * LARGO_CHICO);
  }
  return { n, ids, media, datos, inv, chicas };
}

// Versión de 6 x 8 celdas: más rápida y tolerante, para la primera pasada.
const LARGO_CHICO = LARGO / 4;
function achicar(v) {
  const r = new Float32Array(LARGO_CHICO);
  let s = 0, k = 0;
  for (let z = 0; z < 3; z++) for (let f = 0; f < FILAS; f += 2) for (let c = 0; c < COLS; c += 2, k++) {
    const i = z * CELDAS + f * COLS + c;
    r[k] = v[i] + v[i + 1] + v[i + COLS] + v[i + COLS + 1]; s += r[k] * r[k];
  }
  s = Math.sqrt(s) || 1;
  for (let i = 0; i < LARGO_CHICO; i++) r[i] /= s;
  return r;
}
const parecido = (base, k, v) => { let s = 0; const { datos } = base; for (let i = 0, j = k * LARGO; i < LARGO; i++, j++) s += datos[j] * v[i]; return s * base.inv[k]; };

// Combinaciones a probar: corrimiento, tamaño e inclinación de los bordes (en grados).
function combinar(xs, ys, tamanos, angulos, diferencia) {
  const r = [];
  for (const e of tamanos) for (const x of xs) for (const y of ys) for (const a of angulos) for (const b of angulos) if (Math.abs(a - b) <= diferencia) r.push([x, y, e, (a * Math.PI) / 180, (b * Math.PI) / 180]);
  return r;
}
export const BUSQUEDA_MARCO = combinar([-0.06, 0, 0.06], [-0.05, 0, 0.05], [0.82, 0.93, 1.03], [-9, 0, 9], 9);
// En una foto suelta la carta puede estar corrida, chica o vista de costado. Cuanto más chica, más finos los pasos.
export const BUSQUEDA_FOTO = [0.96, 0.8, 0.66, 0.54, 0.44].flatMap((e) => {
  const paso = 0.13 * e, n = Math.round(Math.min(0.24, (1 - e) / 2 + 0.06) / paso), xs = [];
  for (let i = -n; i <= n; i++) xs.push(i * paso);
  return combinar(xs, xs, [e], [-24, -12, 0, 12, 24], 12);
});

// marco: { cx, cy, an, al, giro } (an = lado corto). Devuelve [{ id, parecido, pose }] de mayor a menor.
export function buscarImagen(img, marco, base, { posiciones = BUSQUEDA_MARCO, omitir = null, finalistas = 16 } = {}) {
  const g = marco.giro ?? 0;
  const pose = ([x, y, e, a, b]) => {
    const an = marco.an * e, al = marco.al * e, dx = x * marco.an, dy = y * marco.al;
    return { cx: marco.cx + dx * Math.cos(g) - dy * Math.sin(g), cy: marco.cy + dx * Math.sin(g) + dy * Math.cos(g), ux: an * Math.cos(g + a), uy: an * Math.sin(g + a), vx: -al * Math.sin(g + b), vy: al * Math.cos(g + b), p: 0, q: 0 };
  };
  const mirar = (P) => centrar(huellaCruda(img, P), base.media);
  const mejor = new Float32Array(base.n).fill(-1), donde = new Int32Array(base.n);
  posiciones.forEach((p, q) => {
    const v = achicar(mirar(pose(p))), { chicas } = base;
    for (let k = 0, j = 0; k < base.n; k++) {
      let s = 0;
      for (let i = 0; i < LARGO_CHICO; i++, j++) s += chicas[j] * v[i];
      if (s > mejor[k]) { mejor[k] = s; donde[k] = q; }
    }
  });
  const orden = [...mejor.keys()].filter((k) => mejor[k] > 0 && !(omitir && omitir(base.ids[k]))).sort((a, b) => mejor[b] - mejor[a]);
  // Ajuste fino: mueve, estira e inclina la pose mientras el parecido suba.
  const ajustar = (r, pasos) => {
    const t = Math.hypot(r.pose.vx, r.pose.vy);
    for (const paso of pasos) for (let vuelta = 0, sube = true; sube && vuelta < 3; vuelta++) {
      sube = false;
      for (const e of ['cx', 'cy', 'ux', 'uy', 'vx', 'vy', 'p', 'q']) for (const signo of [-1, 1]) {
        const otra = { ...r.pose, [e]: r.pose[e] + signo * paso * (e === 'p' || e === 'q' ? 2.5 : t) };
        if (Math.abs(otra.p) > 0.5 || Math.abs(otra.q) > 0.5) continue;
        const s = parecido(base, r.k, mirar(otra));
        if (s > r.parecido) { r.parecido = s; r.pose = otra; sube = true; }
      }
    }
    return r;
  };
  const porParecido = (a, b) => b.parecido - a.parecido;
  let res = orden.slice(0, finalistas).map((k) => { const P = pose(posiciones[donde[k]]); return { k, id: base.ids[k], pose: P, parecido: parecido(base, k, mirar(P)) }; });
  res = res.map((r) => ajustar(r, [0.05, 0.025])).sort(porParecido);
  return res.slice(0, 8).map((r) => ajustar(r, [0.012, 0.006])).concat(res.slice(8)).sort(porParecido);
}

// Endereza un pedazo de la carta (u0..u1, v0..v1 van de 0 a 1) y lo devuelve en RGBA.
export function enderezar({ data, w, h }, P, [u0, v0, u1, v1], ancho, alto) {
  const o = new Uint8ClampedArray(ancho * alto * 4);
  for (let y = 0, k = 0; y < alto; y++) for (let x = 0; x < ancho; x++, k += 4) {
    const [px, py] = punto(P, u0 + ((x + 0.5) / ancho) * (u1 - u0) - 0.5, v0 + ((y + 0.5) / alto) * (v1 - v0) - 0.5);
    const fx = Math.max(0, Math.min(w - 1.001, px - 0.5)), fy = Math.max(0, Math.min(h - 1.001, py - 0.5));
    const ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy, i = (iy * w + ix) * 4, j = i + w * 4;
    for (let z = 0; z < 3; z++) o[k + z] = (data[i + z] * (1 - a) + data[i + 4 + z] * a) * (1 - b) + (data[j + z] * (1 - a) + data[j + 4 + z] * a) * b;
    o[k + 3] = 255;
  }
  return o;
}

// Agrupa por nombre y devuelve hasta tres candidatas: [{ nombre, ids, pose, parecido, segura }].
// segura: se parece y le saca ventaja a las demás. Si no, hace falta que el código impreso la confirme.
export function decidir(res, nombre) {
  const grupos = new Map();
  for (const r of res) {
    const n = nombre(r.id);
    if (!grupos.has(n)) grupos.set(n, { nombre: n, ids: [], pose: r.pose, parecido: r.parecido, segura: false });
    grupos.get(n).ids.push(r.id);
  }
  const lista = [...grupos.values()].slice(0, 3).filter((g) => g.parecido > 0.5);
  if (lista.length) lista[0].segura = lista[0].parecido >= 0.6 && lista[0].parecido - (lista[1]?.parecido ?? 0) >= 0.12;
  return lista;
}
