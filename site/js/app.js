import { crearIndice, buscarTexto, otrasVersiones, nombreBase } from './codigo.js';
import { prepararLector, lectorListo, porcentaje, leerMarco, leerPose, leerFoto } from './lector.js';
import { decidir, ANCHO_CARTA } from './imagen.js';
import * as coleccion from './coleccion.js';

const $ = (id) => document.getElementById(id);
const vista = $('vista'), video = $('video');
const NOMBRES = { Normal: 'Normal', Foil: 'Foil' };
const dinero = (n) => (n == null ? 'Sin precio' : 'US$ ' + n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
let datos = null, indice = null, huellas = false, porId = new Map();

// el('p', { class: 'x' }, 'texto', otroElemento): arma HTML sin interpretar texto ajeno.
function el(tipo, atributos = {}, ...hijos) {
  const e = document.createElement(tipo);
  for (const [k, v] of Object.entries(atributos)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...hijos.filter((h) => h != null && h !== false));
  return e;
}
const imagen = (c, clase, alt = '') => {
  const vacia = () => el('span', { class: 'sin-imagen ' + clase, 'aria-hidden': 'true' });
  if (!c.imagen.startsWith('https://')) return vacia();
  const i = el('img', { class: clase, alt, loading: 'lazy', onerror: () => i.replaceWith(vacia()) });
  i.src = c.imagen;
  return i;
};
const codigo = (c) => `${c.set} ${c.numero}`;
const versiones = (c) => (Object.keys(c.precios).length ? Object.keys(c.precios) : ['Normal']).sort((a, b) => (a === 'Normal' ? -1 : b === 'Normal' ? 1 : 0));
const mercado = (c, v) => c?.precios[v]?.[0] ?? null;
function itemCarta(c, version = versiones(c)[0], detalle = codigo(c), monto = mercado(c, version)) {
  return el('a', { class: 'item', href: `#carta/${c.id}` }, imagen(c, 'mini'), el('span', {}, el('strong', {}, c.nombre), el('small', {}, detalle)), el('b', {}, dinero(monto)));
}

/* ---------- Escáner ---------- */
let flujo = null, turno = 0, horizontal = false, leyendoFoto = false, esperandoLector = false;
const estado = (t) => { if ($('estado').textContent !== t) $('estado').textContent = t; };
const AYUDA = 'Centrá la carta en el marco, sin reflejos y con buena luz.';

// Prepara el lector y, si la pantalla lo está esperando, muestra cuánto falta.
function mostrarAvance() {
  if (!esperandoLector) return;
  const p = porcentaje();
  estado(p == null ? 'Preparando el lector…' : `Descargando el lector: ${p}%. Es solo la primera vez.`);
}
async function esperarLector() {
  esperandoLector = true;
  const listo = prepararLector(mostrarAvance);
  mostrarAvance();
  try { await listo; } finally { esperandoLector = false; }
}
function acomodarMarco() {
  const caja = $('escaner').getBoundingClientRect(), libre = caja.height - $('barra-escaner').offsetHeight;
  const razon = horizontal ? 88 / 63 : 63 / 88;
  const w = Math.min(caja.width * 0.9, (libre - 32) * razon), h = w / razon;
  Object.assign($('marco').style, { width: w + 'px', height: h + 'px', left: (caja.width - w) / 2 + 'px', top: Math.max(8, (libre - h) / 2) + 'px' });
}
function marcoEnVideo() {
  const v = video.getBoundingClientRect(), m = $('marco').getBoundingClientRect();
  const k = Math.max(v.width / video.videoWidth, v.height / video.videoHeight);
  const dx = (video.videoWidth * k - v.width) / 2, dy = (video.videoHeight * k - v.height) / 2;
  return { x: (m.left - v.left + dx) / k, y: (m.top - v.top + dy) / k, w: m.width / k, h: m.height / k };
}
function apagarCamara() {
  turno++;
  esperandoLector = false;
  flujo?.getTracks().forEach((t) => t.stop());
  flujo = null; video.srcObject = null;
  $('linterna').hidden = true; $('linterna').setAttribute('aria-pressed', 'false');
}
// Deja quieta la última imagen para comparar la carta con el resultado.
function congelarImagen() {
  if (!video.videoWidth) return;
  const c = document.createElement('canvas');
  c.width = 720; c.height = Math.round((720 * video.videoHeight) / video.videoWidth);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  video.poster = c.toDataURL('image/jpeg', 0.8);
}
async function encenderCamara() {
  video.removeAttribute('poster');
  apagarCamara();
  const mio = turno;
  $('hallada').hidden = true; $('reintentar').hidden = true;
  acomodarMarco();
  if (!navigator.mediaDevices?.getUserMedia) return estado('Este navegador no da acceso a la cámara. Abrí la app con https o usá una foto.');
  estado('Abriendo la cámara…');
  let nuevo;
  try {
    nuevo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } } });
  } catch (e) {
    if (mio !== turno) return;
    $('reintentar').hidden = false;
    estado(e.name === 'NotAllowedError' ? 'La cámara está bloqueada. Permitila en los ajustes del navegador, o usá una foto.' : 'No pude abrir la cámara. Cerrá otras apps que la usen, o usá una foto.');
    return acomodarMarco();
  }
  if (mio !== turno) return nuevo.getTracks().forEach((t) => t.stop());
  flujo = nuevo;
  video.srcObject = nuevo;
  const pista = nuevo.getVideoTracks()[0], puede = pista.getCapabilities?.() ?? {};
  if (puede.focusMode?.includes('continuous')) pista.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  $('linterna').hidden = !puede.torch;
  try { await video.play(); } catch { /* cambió de pantalla mientras abría */ }
  if (mio === turno) escanear(mio);
}
const nuevoLienzo = (w = 1, h = 1) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const cuadro = nuevoLienzo(), chico = nuevoLienzo();
const obrero = { w: null, n: 0, espera: new Map() };
function pedir(mensaje, transferir = []) {
  return new Promise((ok, mal) => { const n = ++obrero.n; obrero.espera.set(n, [ok, mal]); obrero.w.postMessage({ n, ...mensaje }, transferir); });
}
function copiarCuadro(fuente, w, h) {
  cuadro.width = w; cuadro.height = h;
  cuadro.getContext('2d', { willReadFrequently: true }).drawImage(fuente, 0, 0, w, h);
}
// Busca en `cuadro` la carta que se espera en el marco m. Devuelve las candidatas de decidir().
async function buscarEnCuadro(m, { invertida = false, foto = false } = {}) {
  const corto = Math.min(m.w, m.h), largo = Math.max(m.w, m.h), k = (foto ? 128 : ANCHO_CARTA) / corto, borde = foto ? 0 : 0.15 * largo;
  const x = Math.max(0, m.x - borde), y = Math.max(0, m.y - borde), x1 = Math.min(cuadro.width, m.x + m.w + borde), y1 = Math.min(cuadro.height, m.y + m.h + borde);
  chico.width = Math.round((x1 - x) * k); chico.height = Math.round((y1 - y) * k);
  const g = chico.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(cuadro, x, y, x1 - x, y1 - y, 0, 0, chico.width, chico.height);
  const { data } = g.getImageData(0, 0, chico.width, chico.height);
  const marco = { cx: (m.x + m.w / 2 - x) * k, cy: (m.y + m.h / 2 - y) * k, an: corto * k, al: largo * k, giro: (horizontal ? Math.PI / 2 : 0) + (invertida ? Math.PI : 0) };
  const lista = decidir(await pedir({ data, w: chico.width, h: chico.height, marco, foto }, [data.buffer]), (id) => nombreBase(porId.get(id)));
  for (const v of lista) {
    const P = v.pose;
    v.pose = { cx: P.cx / k + x, cy: P.cy / k + y, ux: P.ux / k, uy: P.uy / k, vx: P.vx / k, vy: P.vy / k, p: P.p, q: P.q };
  }
  return lista;
}
// Primero las que más se parecen; después, las demás versiones con el mismo nombre.
const versionesDe = (v) => [...new Set([...v.ids.map((id) => porId.get(id)), ...datos.cartas.filter((c) => nombreBase(c) === v.nombre)])];

async function escanear(mio) {
  if (!indice) return estado('Todavía no hay datos de cartas.');
  let fallo = false;
  esperandoLector = true;
  mostrarAvance();
  prepararLector(mostrarAvance).catch(() => { fallo = true; }).finally(() => { if (mio === turno) esperandoLector = false; });
  let codigoAnterior = null, vista = null, vecesVista = 0, intentos = 0, vacias = 0;
  for (let vuelta = 0; mio === turno; vuelta++) {
    await new Promise((ok) => setTimeout(ok, 80));
    if (mio !== turno) return;
    if (fallo && !huellas) { estado('No pude descargar el lector. Revisá la conexión y probá de nuevo.'); $('reintentar').hidden = false; return; }
    if (!video.videoWidth) continue;
    copiarCuadro(video, video.videoWidth, video.videoHeight);
    const m = marcoEnVideo();
    let v = null, posible = null;
    // 1. La ilustración dice qué carta es. Una de cada tres vueltas la prueba cabeza abajo.
    if (huellas) {
      try { [posible = null] = await buscarEnCuadro(m, { invertida: vuelta % 3 === 2 }); } catch (e) { console.error(e); }
      if (mio !== turno) return;
      if (posible?.segura) v = posible;
      if (v && v.nombre === vista?.nombre) { vista = v; vecesVista++; } else if (v) { vista = v; vecesVista = 1; intentos = 0; }
      else if (vuelta % 3 !== 2 && --vecesVista < 0) { vista = null; vecesVista = 0; }
    }
    const segura = vecesVista >= 2 ? vista : null;
    if (segura) {
      const opciones = versionesDe(segura);
      if (opciones.length === 1 || !lectorListo() || intentos >= 4) return mostrarHallada(opciones, true);
      estado(`Es ${segura.nombre}. Leyendo el código para saber la versión…`);
    }
    // 2. El código dice qué versión es.
    if (!lectorListo()) continue;
    let r = null;
    try { r = posible?.parecido > 0.6 ? await leerPose(cuadro, posible.pose, versionesDe(posible), indice) : await leerMarco(cuadro, cuadro.width, cuadro.height, m, indice); } catch (e) { console.error(e); }
    if (mio !== turno) return;
    if (segura && v) intentos++;
    // Ilustración y código, por separado, dicen lo mismo: no hace falta más.
    if (r && [vista?.nombre, posible?.nombre].includes(nombreBase(r.cartas[0]))) return mostrarHallada(r.cartas);
    if (r && segura) r = null; // el código contradice la ilustración: fue mal leído
    // Sin apoyo de la ilustración, dos lecturas iguales: un dígito mal leído es otra carta.
    if (r && r.clave === codigoAnterior) return mostrarHallada(r.cartas);
    if (r) { codigoAnterior = r.clave; vacias = 0; estado('Leyendo… no muevas el teléfono.'); }
    else if (!segura && ++vacias > 2) { codigoAnterior = null; estado(vacias > 14 ? 'No logro reconocerla. Buscá más luz, evitá el reflejo o escribí el nombre en Buscar.' : AYUDA); }
  }
}
function mostrarHallada(cartas, porImagen = false) {
  congelarImagen();
  apagarCamara();
  navigator.vibrate?.(60);
  const [c, ...resto] = cartas;
  const hayFirmada = cartas.some((x) => x.numero.includes('*'));
  const caja = $('hallada');
  caja.replaceChildren(el('div', { class: 'pila' },
    el('p', { class: 'suave', role: 'status' }, 'Carta encontrada'), itemCarta(c),
    resto.length > 0 && el('div', {}, el('p', { class: 'suave' }, porImagen ? 'La reconocí por la ilustración. Si la tuya es otra versión, elegila:' : 'Comparten el número. Compará la ilustración:'), el('ul', { class: 'lista' }, ...resto.map((x) => el('li', {}, itemCarta(x))))),
    hayFirmada && resto.length > 0 && el('p', { class: 'aviso' }, 'Hay una versión firmada con otro precio: lleva la firma del artista y un * en el número.'),
    el('div', { class: 'fila' },
      el('button', { type: 'button', onclick: encenderCamara }, 'Escanear otra'),
      el('a', { class: 'boton principal', href: `#carta/${c.id}` }, 'Ver ficha'))));
  caja.hidden = false;
  caja.scrollTop = 0;
}
$('girar').onclick = () => { horizontal = !horizontal; $('girar').setAttribute('aria-pressed', horizontal); acomodarMarco(); };
$('reintentar').onclick = encenderCamara;
$('linterna').onclick = async () => {
  const b = $('linterna'), on = b.getAttribute('aria-pressed') !== 'true';
  try { await flujo.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); b.setAttribute('aria-pressed', on); } catch { b.hidden = true; }
};
$('foto').onchange = async (ev) => {
  const archivo = ev.target.files[0];
  ev.target.value = '';
  if (!archivo) return;
  if (!indice) return estado('Todavía no hay datos de cartas.');
  apagarCamara();
  const mio = turno;
  $('hallada').hidden = true;
  leyendoFoto = true;
  try {
    const foto = await createImageBitmap(archivo);
    let candidatas = [], r = null;
    if (huellas) {
      estado('Mirando la foto…');
      const e = Math.min(1, 3200 / Math.max(foto.width, foto.height)), razon = horizontal ? 88 / 63 : 63 / 88;
      copiarCuadro(foto, Math.round(foto.width * e), Math.round(foto.height * e));
      const w = Math.min(cuadro.width, cuadro.height * razon), h = w / razon, m = { x: (cuadro.width - w) / 2, y: (cuadro.height - h) / 2, w, h };
      candidatas = await buscarEnCuadro(m, { foto: true });
      if (mio !== turno) return;
      if (candidatas[0]?.segura && versionesDe(candidatas[0]).length === 1) return mostrarHallada(versionesDe(candidatas[0]), true);
    }
    try {
      await esperarLector();
      if (mio !== turno) return;
      estado('Leyendo el código…');
      for (const c of candidatas) {
        const leido = await leerPose(cuadro, c.pose, versionesDe(c), indice);
        if (mio !== turno) return;
        if (leido && nombreBase(leido.cartas[0]) === c.nombre) return mostrarHallada(leido.cartas);
      }
      if (!candidatas[0]?.segura) r = await leerFoto(foto, foto.width, foto.height, indice);
    } catch (e) { if (!candidatas[0]?.segura) throw e; }
    foto.close();
    if (mio !== turno) return;
    if (r) return mostrarHallada(r.cartas);
    if (candidatas[0]?.segura) return mostrarHallada(versionesDe(candidatas[0]), true);
    estado('No reconocí la carta en la foto. Probá con una más cercana y derecha.');
  } catch { if (mio !== turno) return; estado('No pude leer esa foto. Probá con otra o revisá la conexión.'); }
  finally { leyendoFoto = false; }
  $('reintentar').hidden = false;
};

/* ---------- Pantallas ---------- */
let consulta = '';
const LIMITE = 60;
function pantallaBuscar() {
  const lista = el('ul', { class: 'lista' }), aviso = el('p', { class: 'suave', role: 'status' });
  const pintar = () => {
    const r = buscarTexto(consulta, datos.cartas, indice, LIMITE);
    lista.replaceChildren(...r.map((c) => el('li', {}, itemCarta(c))));
    aviso.textContent = consulta.trim().length < 2 ? 'Escribí al menos dos letras o números.'
      : !r.length ? 'No hay cartas con ese nombre o código.'
      : r.length === LIMITE ? `Primeras ${LIMITE} cartas. Escribí más para afinar.` : `${r.length} ${r.length === 1 ? 'carta' : 'cartas'}`;
  };
  const campo = el('input', { id: 'q', type: 'search', placeholder: 'Jinx o 030/298', autocomplete: 'off', oninput: (e) => { consulta = e.target.value; pintar(); } });
  campo.value = consulta;
  vista.replaceChildren(el('div', { class: 'pila' }, el('h1', {}, 'Buscar una carta'), el('label', { for: 'q' }, 'Nombre o código'), campo, aviso, lista));
  pintar();
}

function pantallaCarta(id, elegida) {
  const c = porId.get(id);
  if (!c) return vista.replaceChildren(el('h1', {}, 'No encontré esa carta'));
  const vs = versiones(c), v = vs.includes(elegida) ? elegida : vs[0];
  const [mer, bajo] = c.precios[v] ?? [null, null], tengo = coleccion.cantidad(c.id, v), otras = otrasVersiones(c, indice);
  const cambiar = (n) => { if (!coleccion.sumar(c, v, n)) alert('No pude guardar: el navegador no tiene espacio o está en modo privado.'); pantallaCarta(id, v); };
  const campos = [['Tipo', c.tipo], ['Dominio', c.dominio], ['Rareza', c.rareza], ['Energía', c.energia], ['Poder', c.poder], ['Might', c.might]].filter(([, x]) => x !== '');
  vista.replaceChildren(el('div', { class: 'pila' },
    el('a', { href: '#escanear' }, 'Volver a escanear'),
    el('div', { class: 'cabeza' }, imagen(c, '', `Carta ${c.nombre}`), el('div', {}, el('h1', {}, c.nombre), el('p', { class: 'suave' }, codigo(c)), el('p', { class: 'suave' }, c.setNombre))),
    vs.length > 1 && el('div', { class: 'fila', role: 'group', 'aria-label': 'Acabado' }, ...vs.map((x) => el('button', { type: 'button', 'aria-pressed': String(x === v), onclick: () => pantallaCarta(id, x) }, NOMBRES[x] ?? x))),
    el('div', { class: 'precio' }, `Precio de mercado en TCGplayer${vs.length > 1 ? '' : `, ${NOMBRES[v] ?? v}`}`, el('strong', {}, dinero(mer)), el('p', {}, `Oferta más baja: ${dinero(bajo)}`), el('p', { class: 'suave' }, `Precios del ${fecha()}`)),
    tengo ? el('div', { class: 'fila', style: 'align-items:center;justify-content:space-between' }, 'En tu colección', cantidad(tengo, cambiar)) : el('button', { type: 'button', class: 'principal', onclick: () => cambiar(1) }, 'Guardar en mi colección'),
    c.url.startsWith('https://www.tcgplayer.com/') && el('a', { class: 'boton', href: c.url, target: '_blank', rel: 'noopener' }, 'Abrir en TCGplayer'),
    el('dl', {}, ...campos.map(([k, x]) => el('div', {}, el('dt', {}, k), el('dd', {}, x)))),
    c.texto && el('p', { class: 'texto' }, c.texto),
    otras.length > 0 && el('div', {}, el('h2', {}, 'Otras versiones con el mismo número'), el('ul', { class: 'lista' }, ...otras.map((x) => el('li', {}, itemCarta(x)))))));
}
const cantidad = (n, cambiar) => el('div', { class: 'cantidad' }, el('button', { type: 'button', 'aria-label': 'Quitar una', onclick: () => cambiar(-1) }, '−'), el('span', {}, String(n)), el('button', { type: 'button', 'aria-label': 'Agregar una', onclick: () => cambiar(1) }, '+'));
const fecha = () => { const d = new Date(datos.actualizado.replace(/([+-]\d{2})(\d{2})$/, '$1:$2')); return isNaN(d) ? datos.actualizado : d.toLocaleDateString('es-AR'); };

function pantallaColeccion() {
  const items = coleccion.lista().map((i) => ({ ...i, c: porId.get(i.id) })).map((i) => ({ ...i, monto: mercado(i.c, i.version) }))
    .sort((a, b) => (b.monto ?? 0) * b.cantidad - (a.monto ?? 0) * a.cantidad);
  const total = items.reduce((t, i) => t + (i.monto ?? 0) * i.cantidad, 0), n = items.reduce((t, i) => t + i.cantidad, 0);
  const sinPrecio = items.filter((i) => i.monto == null).length;
  const cambiar = (i) => (d) => { coleccion.sumar(i.c ?? i, i.version, d); pantallaColeccion(); };
  const abrir = el('input', { id: 'copia', class: 'oculto', type: 'file', accept: '.json,application/json', onchange: async (e) => {
    try {
      const texto = await e.target.files[0].text();
      if (n && !confirm('La copia reemplaza la colección actual. ¿Seguir?')) return;
      coleccion.importar(texto); pantallaColeccion();
    } catch { alert('Ese archivo no es una copia válida de la colección.'); }
  } });
  vista.replaceChildren(el('div', { class: 'pila' }, el('h1', {}, 'Mi colección'),
    n ? el('div', { class: 'precio' }, 'Valor de mercado', el('strong', {}, dinero(total)), el('p', {}, `${n} ${n === 1 ? 'carta' : 'cartas'}${sinPrecio ? `, ${sinPrecio} sin precio` : ''}`), el('p', { class: 'suave' }, `Precios del ${fecha()}`))
      : el('p', {}, 'Todavía no guardaste cartas. Escaneá una y tocá «Guardar en mi colección».'),
    el('ul', { class: 'lista ancha' }, ...items.map((i) => el('li', {}, i.c ? itemCarta(i.c, i.version, `${codigo(i.c)}, ${NOMBRES[i.version] ?? i.version}`, i.monto) : el('span', { class: 'item' }, i.nombre), cantidad(i.cantidad, cambiar(i))))),
    el('div', { class: 'fila' }, n > 0 && el('button', { type: 'button', onclick: bajarCopia }, 'Guardar una copia'), abrir, el('label', { class: 'boton', for: 'copia' }, 'Recuperar una copia')),
    el('p', { class: 'suave' }, 'La colección se guarda solo en este teléfono. App no oficial: no está asociada a Riot Games ni a TCGplayer.')));
}
function bajarCopia() {
  const url = URL.createObjectURL(new Blob([coleccion.exportar()], { type: 'application/json' }));
  el('a', { href: url, download: 'mi-coleccion.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/* ---------- Navegación e inicio ---------- */
function navegar() {
  const [ruta, id] = (location.hash.slice(1) || 'escanear').split('/');
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + ruta ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  const enEscaner = ruta === 'escanear' && datos;
  $('escaner').hidden = !enEscaner; vista.hidden = !!enEscaner;
  if (enEscaner) return encenderCamara();
  apagarCamara();
  scrollTo(0, 0);
  if (!datos) return;
  if (ruta === 'buscar') pantallaBuscar();
  else if (ruta === 'carta') pantallaCarta(Number(id));
  else pantallaColeccion();
}
addEventListener('hashchange', navegar);
addEventListener('resize', acomodarMarco);
document.addEventListener('visibilitychange', () => {
  // Al volver de la galería, la cámara no tiene que pisar la foto elegida.
  if (leyendoFoto || $('escaner').hidden || !$('hallada').hidden) return;
  document.hidden ? apagarCamara() : encenderCamara();
});

// Si no están, la app sigue funcionando con el código impreso.
async function cargarHuellas() {
  try {
    const r = await fetch('datos/huellas.bin');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const base = await r.arrayBuffer();
    obrero.w = new Worker('js/obrero.js', { type: 'module' });
    obrero.w.onmessage = ({ data: m }) => { const [ok, mal] = obrero.espera.get(m.n); obrero.espera.delete(m.n); m.error ? mal(new Error(m.error)) : ok(m.res); };
    obrero.w.onerror = () => { huellas = false; for (const [, mal] of obrero.espera.values()) mal(new Error('Falló la comparación')); obrero.espera.clear(); };
    const ids = await pedir({ base }, [base]);
    huellas = ids.every((id) => porId.has(id));
  } catch (e) { console.warn('Sin huellas:', e.message); }
}
async function iniciar() {
  vista.replaceChildren(el('p', { role: 'status' }, 'Cargando cartas…'));
  try {
    const r = await fetch('datos/cartas.json');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    datos = await r.json();
    indice = crearIndice(datos.cartas);
    porId = new Map(datos.cartas.map((c) => [c.id, c]));
    navegar();
    cargarHuellas();
  } catch (e) {
    console.error(e);
    vista.replaceChildren(el('div', { class: 'pila' }, el('h1', {}, 'No pude cargar las cartas'), el('p', {}, 'Revisá la conexión. Si recién publicaste la app, esperá a que termine la primera descarga de datos.'), el('button', { type: 'button', class: 'principal', onclick: iniciar }, 'Reintentar')));
  }
}
iniciar();
prepararLector(mostrarAvance).catch(() => {}); // desde el arranque, sin esperar a la cámara
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
