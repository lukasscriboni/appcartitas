// Compara imágenes en segundo plano para que la cámara no se trabe.
import { planos, abrirBase, buscarImagen, BUSQUEDA_FOTO } from './imagen.js';

let base = null;
onmessage = ({ data: m }) => {
  try {
    if (m.base) { base = abrirBase(m.base); return postMessage({ n: m.n, res: Array.from(base.ids) }); }
    const opciones = m.foto ? { posiciones: BUSQUEDA_FOTO, finalistas: 200 } : { finalistas: 40 };
    const res = buscarImagen(planos(m.data, m.w, m.h), m.marco, base, opciones);
    postMessage({ n: m.n, res: res.slice(0, 40).map(({ id, parecido, pose }) => ({ id, parecido, pose })) });
  } catch (e) { postMessage({ n: m.n, error: e.message }); }
};
