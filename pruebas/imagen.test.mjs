import test from 'node:test';
import assert from 'node:assert/strict';
import { planos, poseRecta, huellaCruda, armarBase, abrirBase, buscarImagen, decidir } from '../site/js/imagen.js';

// Ilustraciones inventadas: manchas de colores distintas para cada carta.
function pintar(id, w, h, dx = 0, luz = 1) {
  let s = id * 7919;
  const azar = Array.from({ length: 5 * 7 * 3 }, () => ((s = (s * 48271) % 2147483647) % 256));
  const o = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const col = Math.max(0, Math.min(4, Math.floor(((x - dx) * 5) / w))), fila = Math.floor((y * 7) / h);
    for (let z = 0; z < 3; z++) o[(y * w + x) * 4 + z] = luz * azar[(fila * 5 + col) * 3 + z];
  }
  return planos(o, w, h);
}
const W = 96, H = 134, ids = Array.from({ length: 40 }, (_, i) => i + 1);
const bytes = armarBase(ids.map((id) => ({ id, huella: huellaCruda(pintar(id, W, H), poseRecta(W / 2, H / 2, W, H)) })));
const base = abrirBase(bytes.buffer);

test('encuentra la carta corrida y con otra luz', () => {
  for (const id of [3, 17, 38]) {
    const [r] = decidir(buscarImagen(pintar(id, W, H, 3, 0.6), { cx: W / 2, cy: H / 2, an: W, al: H }, base), String);
    assert.equal(r?.nombre, String(id));
    assert.ok(r.segura);
  }
});
test('no da por segura una imagen lisa', () => {
  const lisa = planos(new Uint8ClampedArray(W * H * 4).fill(120), W, H);
  assert.ok(!decidir(buscarImagen(lisa, { cx: W / 2, cy: H / 2, an: W, al: H }, base), String)[0]?.segura);
});
