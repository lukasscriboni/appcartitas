// Lee el código impreso con Tesseract (corre en el teléfono: las fotos no salen de ahí).
import { buscarCodigo, confirmarCodigo } from './codigo.js';
import { punto, enderezar } from './imagen.js';

const SCRIPT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const NUCLEO = 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1';
const IDIOMA = 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int';
const YA_BAJADO = 'escaner-cartas.lector-5.1.1';
const BLOQUE = '6', DISPERSO = '11';
let preparando = null;
let cola = Promise.resolve();
let avance = null; // porcentaje de la primera descarga; null si no hay que descargar

let listo = false;

export const porcentaje = () => avance;
export const lectorListo = () => listo;

// Mismo control que hace Tesseract.js para elegir la variante rápida (SIMD).
const conSimd = () => WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));

// Tesseract.js no informa cuánto lleva descargado. La primera vez se bajan antes las dos piezas
// grandes contando los bytes; después las toma de la memoria del navegador.
async function bajarPiezas(alAvanzar) {
  const piezas = [[`${NUCLEO}/tesseract-core${conSimd() ? '-simd' : ''}-lstm.wasm.js`, 3938657], [`${IDIOMA}/eng.traineddata.gz`, 2952873]];
  const total = piezas.reduce((t, [, n]) => t + n, 0);
  let bajado = 0;
  await Promise.all(piezas.map(async ([url]) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const lector = r.body.getReader();
    for (let p; !(p = await lector.read()).done;) {
      bajado += p.value.length;
      avance = Math.min(99, Math.floor((bajado * 100) / total));
      alAvanzar();
    }
  }));
}

function cargarScript() {
  if (globalThis.Tesseract) return Promise.resolve();
  return new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.onload = ok;
    s.onerror = () => { s.remove(); mal(new Error('No se pudo descargar el lector')); };
    document.head.append(s);
  });
}

export function prepararLector(alAvanzar = () => {}) {
  preparando ??= (async () => {
    let nuevo = true;
    try { nuevo = !localStorage.getItem(YA_BAJADO); } catch { /* modo privado */ }
    if (nuevo) avance = 0;
    // Si falla la descarga con porcentaje, Tesseract.js la intenta por su cuenta.
    await Promise.all([cargarScript(), nuevo && bajarPiezas(alAvanzar).catch(() => {})]);
    avance = null;
    alAvanzar();
    const w = await globalThis.Tesseract.createWorker('eng', 1, { corePath: NUCLEO, langPath: IDIOMA });
    await w.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabc0123456789/*-• ' });
    try { localStorage.setItem(YA_BAJADO, '1'); } catch { /* modo privado */ }
    listo = true;
    return w;
  })().catch((e) => { preparando = null; avance = null; throw e; });
  return preparando;
}

function reconocer(lienzo, modo) {
  const turno = cola.then(async () => {
    const w = await prepararLector();
    await w.setParameters({ tessedit_pageseg_mode: modo });
    return (await w.recognize(lienzo)).data.text;
  });
  cola = turno.catch(() => {});
  return turno;
}

// Recorta, agranda, pasa a grises y estira el contraste. invertir = letra clara sobre fondo oscuro.
export function preparar(fuente, r, anchoFinal, invertir) {
  const c = document.createElement('canvas');
  c.width = Math.round(anchoFinal);
  c.height = Math.max(1, Math.round((anchoFinal * r.h) / r.w));
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(fuente, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  const img = g.getImageData(0, 0, c.width, c.height), p = img.data;
  const histo = new Uint32Array(256), total = p.length / 4;
  for (let i = 0; i < p.length; i += 4) {
    const v = (p[i] * 77 + p[i + 1] * 150 + p[i + 2] * 29) >> 8;
    p[i] = v; histo[v]++;
  }
  let min = 0, max = 255, suma = 0;
  while (min < 254 && (suma += histo[min]) < total * 0.01) min++;
  suma = 0;
  while (max > min + 1 && (suma += histo[max]) < total * 0.01) max--;
  for (let i = 0; i < p.length; i += 4) {
    let v = Math.max(0, Math.min(255, ((p[i] - min) * 255) / (max - min)));
    if (invertir) v = 255 - v;
    p[i] = p[i + 1] = p[i + 2] = v;
  }
  g.putImageData(img, 0, 0);
  return c;
}

async function leerTira(fuente, r, interpretar) {
  for (const invertir of [true, false]) {
    const hallado = interpretar(await reconocer(preparar(fuente, r, 1100, invertir), BLOQUE));
    if (hallado) return hallado;
  }
  return null;
}

// marco = rectángulo de la carta en píxeles de la fuente. El código va abajo a la izquierda.
export async function leerMarco(fuente, ancho, alto, marco, indice) {
  const x = Math.max(0, marco.x - marco.w * 0.02), y = Math.max(0, marco.y + marco.h * 0.9);
  const r = { x, y, w: Math.min(ancho - x, marco.w * 0.56), h: Math.min(alto - y, marco.h * 0.125) };
  return r.w < 20 || r.h < 8 ? null : leerTira(fuente, r, (t) => buscarCodigo(t, indice));
}

// Igual, pero sabiendo la pose exacta de la carta: endereza la tira del código antes de leerla.
export async function leerPose(lienzo, pose, versiones, indice) {
  const zona = [-0.03, 0.905, 0.55, 1.02], an = 1100, al = Math.round((an * (zona[3] - zona[1]) * 88) / ((zona[2] - zona[0]) * 63));
  const esquinas = [[0, 1], [2, 1], [2, 3], [0, 3]].map(([a, b]) => punto(pose, zona[a] - 0.5, zona[b] - 0.5));
  const xs = esquinas.map((e) => e[0]), ys = esquinas.map((e) => e[1]);
  const x = Math.max(0, Math.floor(Math.min(...xs)) - 2), y = Math.max(0, Math.floor(Math.min(...ys)) - 2);
  const w = Math.min(lienzo.width, Math.ceil(Math.max(...xs)) + 2) - x, h = Math.min(lienzo.height, Math.ceil(Math.max(...ys)) + 2) - y;
  if (w < 20 || h < 8) return null;
  const { data } = lienzo.getContext('2d', { willReadFrequently: true }).getImageData(x, y, w, h);
  const tira = document.createElement('canvas');
  tira.width = an; tira.height = al;
  tira.getContext('2d').putImageData(new ImageData(enderezar({ data, w, h }, { ...pose, cx: pose.cx - x, cy: pose.cy - y }, zona, an, al), an, al), 0, 0);
  return leerTira(tira, { x: 0, y: 0, w: an, h: al }, (t) => confirmarCodigo(t, versiones, indice) ?? buscarCodigo(t, indice));
}

// Foto suelta: no se sabe dónde quedó la carta, así que se recorre por zonas.
export async function leerFoto(fuente, w, h, indice) {
  const zonas = [
    { x: 0, y: h * 0.5, w: w * 0.6, h: h * 0.5 }, { x: 0, y: 0, w, h },
    { x: 0, y: h * 0.75, w: w * 0.5, h: h * 0.25 }, { x: w * 0.1, y: h * 0.55, w: w * 0.45, h: h * 0.3 },
  ];
  for (const z of zonas) for (const invertir of [true, false]) {
    const escala = Math.min(2600 / z.w, 2600 / z.h, 3);
    const hallado = buscarCodigo(await reconocer(preparar(fuente, z, z.w * escala, invertir), DISPERSO), indice);
    if (hallado) return hallado;
  }
  return null;
}
