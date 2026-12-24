// Pasa el formato de TCGCSV al formato liviano que usa la app.
const ENTIDADES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ' };
const limpiar = (html = '') => html
  .replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (e) => ENTIDADES[e])
  .replace(/[ \t\r]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim();

export function armarDatos(sets, actualizado) {
  const cartas = [];
  for (const s of sets) {
    const precios = new Map();
    for (const p of s.precios) {
      if (p.marketPrice == null && p.lowPrice == null) continue;
      if (!precios.has(p.productId)) precios.set(p.productId, {});
      precios.get(p.productId)[p.subTypeName] = [p.marketPrice ?? null, p.lowPrice ?? null];
    }
    for (const p of s.productos) {
      const d = Object.fromEntries((p.extendedData ?? []).map((x) => [x.name, x.value]));
      if (!d.Number) continue; // sobres, cajas y mazos no tienen número
      cartas.push({
        id: p.productId, nombre: p.name, set: s.codigo, setNombre: s.nombre, numero: d.Number.trim(),
        rareza: d.Rarity ?? '', tipo: d['Card Type'] ?? '', dominio: (d.Domain ?? '').replaceAll(';', ', '),
        energia: d['Energy Cost'] ?? '', poder: d['Power Cost'] ?? '', might: d.Might ?? '',
        texto: limpiar(d.Description), imagen: p.imageUrl ?? '', url: p.url ?? '',
        precios: precios.get(p.productId) ?? {},
      });
    }
  }
  return { actualizado, cartas };
}
