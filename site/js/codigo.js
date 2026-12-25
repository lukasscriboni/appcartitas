// Convierte lo que leyó la cámara en una carta de la base.
const NUM = { O: '0', Q: '0', D: '0', I: '1', L: '1', S: '5', B: '8', Z: '2' };
const aDigitos = (s) => s.replace(/[OQDILSBZ]/g, (c) => NUM[c]);
const quitarTildes = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// "027a/298" -> { base: "27/298", variante: "a" }    "R02a" -> { base: "R2", variante: "a" }
export function separarNumero(numero) {
  const m = /^([A-Z]{0,3})0*(\d+)([a-z*]*)(?:\/0*(\d+))?$/i.exec(numero.replace(/\s/g, ''));
  if (!m) return null;
  const [, letras, n, variante, total] = m;
  return { base: letras.toUpperCase() + n + (total ? '/' + total : ''), variante: variante.toLowerCase() };
}

export function crearIndice(cartas) {
  const porBase = new Map();
  for (const c of cartas) {
    const s = separarNumero(c.numero);
    if (!s) continue;
    if (!porBase.has(s.base)) porBase.set(s.base, []);
    porBase.get(s.base).push({ carta: c, variante: s.variante });
  }
  return { porBase, sets: new Set(cartas.map((c) => c.set)) };
}

// Las tres letras del set, aunque una esté mal leída (0GN, UNI...). null si no está claro.
function reconocerSet(letras, sets) {
  if (!letras) return null;
  const norm = (s) => aDigitos(s);
  const iguales = [...sets].filter((s) => norm(s) === norm(letras));
  return iguales.length === 1 ? iguales[0] : null;
}

// Devuelve { clave, cartas } con la mejor coincidencia primero, o null.
export function buscarCodigo(texto, indice) {
  const t = texto.toUpperCase().replace(/[|\\]/g, '/').replace(/[’'"°]/g, '*');
  const D = '[0-9OQDILSBZ]';
  const conTotal = new RegExp(`(?:([A-Z0-9]{3})[^A-Z0-9/]{1,4})?(SP|R|T)?(${D}{1,3})\\s?([^\\s/])?\\s?/\\s?(${D}{3})(?![0-9])`, 'g');
  for (let m; (m = conTotal.exec(t));) {
    const [, letras, prefijo = '', n, signo = '', total] = m, num = Number(aDigitos(n)), de = Number(aDigitos(total));
    let variante = /[A-C*]/.test(signo) ? signo : '';
    // El asterisco de las firmadas es diminuto y suele leerse como otro signo (194*/166 -> 1947/166).
    // Solo hay firmadas por encima del total del set, así que ahí cualquier signo de más es el asterisco.
    if (signo && !/[A-C]/.test(signo) && num > de) variante = '*';
    const r = (!signo || variante) && elegir(indice, `${prefijo}${num}/${de}`, variante.toLowerCase(), reconocerSet(letras, indice.sets));
    if (r) return r;
    conTotal.lastIndex = m.index + 1;
  }
  // Las runas no llevan total (RAD R02): solo se aceptan con el set bien leído.
  for (const m of t.matchAll(/([A-Z0-9]{3})[^A-Z0-9/]{1,4}R([0-9O]{2})([A-C])?(?![A-Z0-9])/g)) {
    const set = reconocerSet(m[1], indice.sets);
    const r = set && elegir(indice, 'R' + Number(aDigitos(m[2])), (m[3] ?? '').toLowerCase(), set);
    if (r) return r;
  }
  return null;
}

// Cuando la ilustración ya dijo qué carta es, el set y el número alcanzan aunque el total salga borroso.
// versiones: las cartas posibles. Devuelve lo mismo que buscarCodigo.
export function confirmarCodigo(texto, versiones, indice) {
  const exacto = buscarCodigo(texto, indice);
  if (exacto && versiones.includes(exacto.cartas[0])) return exacto;
  const t = texto.toUpperCase().replace(/[|\\]/g, '/').replace(/[’'"°]/g, '*'), sets = new Set(versiones.map((c) => c.set));
  for (const m of t.matchAll(/([A-Z0-9]{3})[^A-Z0-9/]{1,4}([0-9OQDILSBZ]{3})([^\s/])?\s?\//g)) {
    const set = reconocerSet(m[1], sets), num = Number(aDigitos(m[2]));
    for (const c of versiones) {
      const s = separarNumero(c.numero), [, n, de] = /^[A-Z]*(\d+)\/?(\d*)$/.exec(s?.base ?? '') ?? [];
      if (c.set !== set || Number(n) !== num) continue;
      const signo = m[3] ?? '', variante = /[A-C]/.test(signo) ? signo.toLowerCase() : signo && num > Number(de) ? '*' : '';
      if (signo && !variante) continue;
      return elegir(indice, s.base, variante, set);
    }
  }
  return null;
}

function elegir(indice, base, variante, set) {
  const todas = indice.porBase.get(base);
  if (!todas) return null;
  const delSet = set ? todas.filter((x) => x.carta.set === set) : [];
  const opciones = delSet.length ? delSet.concat(todas.filter((x) => !delSet.includes(x))) : todas.slice();
  const puntos = (x) => (x.variante === variante ? 2 : x.variante === '' ? 1 : 0) + (delSet.includes(x) ? 4 : 0);
  opciones.sort((a, b) => puntos(b) - puntos(a));
  const cartas = opciones.map((x) => x.carta);
  return { clave: String(cartas[0].id), cartas };
}

// "Jinx, Rebel (Signature)" -> "Jinx, Rebel"
export const nombreBase = (c) => c.nombre.replace(/\s*\(.*$/, '');

// Las otras impresiones que comparten número (alternativa, firmada, promo).
export function otrasVersiones(carta, indice) {
  const s = separarNumero(carta.numero);
  // R02 existe en varios sets y no es la misma carta impresa: ahí se limita al set.
  return (s && indice.porBase.get(s.base) || []).map((x) => x.carta)
    .filter((c) => c.id !== carta.id && (s.base.includes('/') || c.set === carta.set));
}

export function buscarTexto(consulta, cartas, indice, max = 60) {
  const q = quitarTildes(consulta).toLowerCase().trim();
  if (q.length < 2) return [];
  const exacta = indice && buscarCodigo(consulta, indice);
  if (exacta) return exacta.cartas;
  const partes = q.split(/[\s\-·•]+/).filter(Boolean);
  const res = [];
  for (const c of cartas) {
    const donde = quitarTildes(`${c.nombre} ${c.set} ${c.numero}`).toLowerCase();
    if (partes.every((p) => donde.includes(p))) res.push(c);
    if (res.length === max) break;
  }
  return res;
}
