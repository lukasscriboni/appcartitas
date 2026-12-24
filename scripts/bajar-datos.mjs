// Baja cartas y precios de Riftbound desde TCGCSV y los guarda en site/datos/cartas.json.
// Uso: node scripts/bajar-datos.mjs   (una vez por día alcanza)
import { mkdir, writeFile } from 'node:fs/promises';
import { armarDatos } from './transformar.mjs';

const BASE = process.env.TCGCSV_BASE ?? 'https://tcgcsv.com';
const MINIMO = Number(process.env.MINIMO_CARTAS ?? 500);
const RIFTBOUND = 89; // categoría de Riftbound en TCGplayer
const HEADERS = { 'User-Agent': 'EscanerDeCartas/1.0.0' }; // TCGCSV pide identificarse
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function bajar(ruta, leer = 'json') {
  for (let intento = 1; ; intento++) {
    try {
      const r = await fetch(BASE + ruta, { headers: HEADERS, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw Object.assign(new Error(`${ruta}: HTTP ${r.status}`), { status: r.status });
      const cuerpo = await r[leer]();
      await espera(300); // sin apurar al servidor
      return leer === 'json' ? cuerpo.results : cuerpo;
    } catch (e) {
      // 401/403/404 no se arreglan insistiendo
      if (intento === 3 || (e.status >= 400 && e.status < 500 && e.status !== 429)) throw e;
      await espera(3000 * intento);
    }
  }
}

const actualizado = (await bajar('/last-updated.txt', 'text')).trim();
const grupos = await bajar(`/tcgplayer/${RIFTBOUND}/groups`);
const sets = [];
for (const g of grupos) {
  const productos = await bajar(`/tcgplayer/${RIFTBOUND}/${g.groupId}/products`);
  const precios = await bajar(`/tcgplayer/${RIFTBOUND}/${g.groupId}/prices`);
  sets.push({ codigo: g.abbreviation, nombre: g.name, productos, precios });
  console.log(`${g.abbreviation}: ${productos.length} productos`);
}

const datos = armarDatos(sets, actualizado);
const conPrecio = datos.cartas.filter((c) => Object.keys(c.precios).length).length;
// Si algo vino mal, corta acá y la app publicada sigue con los datos de ayer.
if (datos.cartas.length < MINIMO || conPrecio < datos.cartas.length / 2) {
  throw new Error(`Datos incompletos: ${datos.cartas.length} cartas, ${conPrecio} con precio`);
}
const carpeta = new URL('../site/datos/', import.meta.url);
await mkdir(carpeta, { recursive: true });
await writeFile(new URL('cartas.json', carpeta), JSON.stringify(datos));
console.log(`Listo: ${datos.cartas.length} cartas, ${conPrecio} con precio. Precios del ${actualizado}`);
