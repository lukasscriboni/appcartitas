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

// Promedia cada celda de un rectángulo con centro (cx, cy), tamaño (an, al) y giro en radianes.
export function huellaCruda(img, cx, cy, an, al, giro = 0) {
  const v = new Float32Array(LARGO), cos = Math.cos(giro), sen = Math.sin(giro), { w, h, c } = img;
  for (let f = 0, k = 0; f < FILAS; f++) for (let q = 0; q < COLS; q++, k++) {
    let y = 0, a = 0, b = 0;
    for (const pf of PUNTOS) for (const pq of PUNTOS) {
      const u = ((q + 0.5 + pq) / COLS - 0.5) * an, t = ((f + 0.5 + pf) / FILAS - 0.5) * al;
      let px = Math.round(cx + u * cos - t * sen - 0.5), py = Math.round(cy + u * sen + t * cos - 0.5);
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
  const inv = new Float32Array(n);
  for (let k = 0; k < n; k++) { let s = 0; for (let i = k * LARGO; i < (k + 1) * LARGO; i++) s += datos[i] * datos[i]; inv[k] = 1 / Math.sqrt(s); }
  return { n, ids, media, datos, inv };
}

const parecido = (base, k, v) => { let s = 0; const { datos } = base; for (let i = 0, j = k * LARGO; i < LARGO; i++, j++) s += datos[j] * v[i]; return s * base.inv[k]; };

export const BUSQUEDA_MARCO = [];
for (const e of [0.86, 0.94, 1.02]) for (const x of [-0.05, 0, 0.05]) for (const y of [-0.04, 0, 0.04]) BUSQUEDA_MARCO.push([x, y, e]);

// Foto suelta: la carta puede estar corrida o más chica.
export const BUSQUEDA_FOTO = [];
for (const e of [1, 0.9, 0.8, 0.7, 0.6, 0.5]) for (const x of [-0.24, -0.16, -0.08, 0, 0.08, 0.16, 0.24]) for (const y of [-0.24, -0.16, -0.08, 0, 0.08, 0.16, 0.24]) BUSQUEDA_FOTO.push([x, y, e]);

// marco: { cx, cy, an, al, giro } de la carta en la imagen (an = lado corto; giro en radianes).
// Devuelve [{ id, parecido }] de mayor a menor.
export function buscarImagen(img, marco, base, { posiciones = BUSQUEDA_MARCO, omitir = null, finalistas = 14 } = {}) {
  const mirar = (p) => centrar(huellaCruda(img, marco.cx + p[0] * marco.an, marco.cy + p[1] * marco.al, marco.an * p[2], marco.al * p[2] * (p[4] ?? 1), (marco.giro ?? 0) + (p[3] ?? 0)), base.media);
  const mejor = new Float32Array(base.n).fill(-1), donde = new Int32Array(base.n);
  posiciones.forEach((p, q) => {
    const v = mirar(p);
    for (let k = 0; k < base.n; k++) {
      const s = parecido(base, k, v);
      if (s > mejor[k]) { mejor[k] = s; donde[k] = q; }
    }
  });
  let orden = [...mejor.keys()].filter((k) => mejor[k] > 0 && !(omitir && omitir(base.ids[k])));
  orden = orden.sort((a, b) => mejor[b] - mejor[a]).slice(0, finalistas);
  // Ajuste fino de posición, tamaño y giro para cada finalista.
  const res = orden.map((k) => {
    let p = [...posiciones[donde[k]], 0, 1], s = mejor[k];
    for (const paso of [[0.025, 0.02, 0.04, 0.045, 0.03], [0.012, 0.01, 0.02, 0.02, 0.015]]) for (let vuelta = 0; vuelta < 2; vuelta++) for (let e = 0; e < 5; e++) for (const signo of [-1, 1]) {
      const otra = p.slice(); otra[e] += signo * paso[e];
      const t = parecido(base, k, mirar(otra));
      if (t > s) { s = t; p = otra; }
    }
    return { id: base.ids[k], parecido: s };
  });
  return res.sort((a, b) => b.parecido - a.parecido);
}

// Decide si el resultado es confiable: tiene que parecerse y sacarle ventaja a las cartas de otro nombre.
export function decidir(res, nombre) {
  if (!res.length || res[0].parecido < 0.6) return null;
  const n = nombre(res[0].id), otra = res.find((r) => nombre(r.id) !== n);
  if (res[0].parecido - (otra?.parecido ?? 0) < 0.12) return null;
  return { nombre: n, ids: res.filter((r) => nombre(r.id) === n).map((r) => r.id) };
}
