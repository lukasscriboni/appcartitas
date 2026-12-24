// Colección guardada en este teléfono.
const CLAVE = 'escaner-cartas.coleccion';
let items = leer();

function leer() {
  try { return validar(JSON.parse(localStorage.getItem(CLAVE)) ?? []); } catch { return []; }
}
function validar(lista) {
  if (!Array.isArray(lista)) throw new Error('El archivo no es una copia de la colección');
  return lista.filter((i) => i && Number.isInteger(i.id) && typeof i.version === 'string' && Number.isInteger(i.cantidad) && i.cantidad > 0)
    .map(({ id, version, cantidad, nombre }) => ({ id, version, cantidad, nombre: String(nombre ?? '') }));
}
function guardar() {
  try { localStorage.setItem(CLAVE, JSON.stringify(items)); return true; } catch { return false; }
}
const buscar = (id, version) => items.find((i) => i.id === id && i.version === version);

export const lista = () => items;
export const cantidad = (id, version) => buscar(id, version)?.cantidad ?? 0;
export function sumar(carta, version, n) {
  const i = buscar(carta.id, version);
  if (i) i.cantidad += n;
  else if (n > 0) items.push({ id: carta.id, version, cantidad: n, nombre: carta.nombre });
  items = items.filter((x) => x.cantidad > 0);
  return guardar();
}
export const exportar = () => JSON.stringify({ app: 'escaner-cartas', items }, null, 1);
export function importar(texto) {
  const nuevos = validar(JSON.parse(texto).items);
  if (!nuevos.length) throw new Error('El archivo no tiene cartas');
  items = nuevos;
  return guardar();
}
