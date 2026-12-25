// Calcula la huella de cada ilustración. Guarda solo las huellas, no las imágenes,
// y entre corridas baja únicamente las cartas nuevas.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { planos, poseRecta, huellaCruda, armarBase, ANCHO_CARTA, LARGO } from '../site/js/imagen.js';

const VERSION = 'v2-' + LARGO;
const cache = new URL('../.cache/', import.meta.url), datos = new URL('../site/datos/', import.meta.url);
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

export async function bajarImagen(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'EscanerDeCartas/1.0.0' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}
export async function huellaDeImagen(bytes) {
  const m = await sharp(bytes).metadata(), horizontal = m.width > m.height;
  // Las imágenes horizontales se giran para que todas las huellas queden verticales.
  const w = horizontal ? Math.round((ANCHO_CARTA * 88) / 63) : ANCHO_CARTA, h = horizontal ? ANCHO_CARTA : Math.round((ANCHO_CARTA * 88) / 63);
  const px = await sharp(bytes).resize(w, h, { fit: 'fill' }).flatten({ background: '#000' }).ensureAlpha().raw().toBuffer();
  return huellaCruda(planos(px, w, h), poseRecta(w / 2, h / 2, Math.min(w, h), Math.max(w, h), horizontal ? Math.PI / 2 : 0));
}

async function principal() {
  const { cartas } = JSON.parse(await readFile(new URL('cartas.json', datos)));
  let previas = {};
  try { const p = JSON.parse(await readFile(new URL('huellas.json', cache))); if (p.version === VERSION) previas = p.huellas; } catch { /* primera vez */ }
  const huellas = {}, pendientes = [];
  for (const c of cartas) {
    if (previas[c.id]?.url === c.imagen) huellas[c.id] = previas[c.id];
    else if (c.imagen) pendientes.push(c);
  }
  console.log(`${Object.keys(huellas).length} huellas guardadas, ${pendientes.length} por bajar`);
  let fallas = 0;
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let c; (c = pendientes.shift());) {
      try {
        const huella = await huellaDeImagen(await bajarImagen(c.imagen));
        huellas[c.id] = { url: c.imagen, huella: Array.from(huella, (x) => Math.round(x * 1e4) / 1e4) };
      } catch (e) { if (fallas++ < 5) console.log(`${c.set} ${c.numero}: ${e.message}`); }
      if (fallas > 100 && !Object.keys(huellas).length) return; // el servidor no quiere: no insistir
      await espera(50);
    }
  }));
  const items = Object.entries(huellas).map(([id, h]) => ({ id: Number(id), ...h }));
  console.log(`Listo: ${items.length} huellas, ${fallas} sin imagen`);
  if (!items.length) return; // la app sigue funcionando con el código
  await mkdir(cache, { recursive: true });
  await writeFile(new URL('huellas.json', cache), JSON.stringify({ version: VERSION, huellas }));
  await writeFile(new URL('huellas.bin', datos), armarBase(items));
}
if (import.meta.url === `file://${process.argv[1]}`) await principal();
