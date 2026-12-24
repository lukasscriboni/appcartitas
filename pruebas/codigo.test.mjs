import test from 'node:test';
import assert from 'node:assert/strict';
import { crearIndice, buscarCodigo, buscarTexto, otrasVersiones } from '../site/js/codigo.js';
import { armarDatos } from '../scripts/transformar.mjs';

const carta = (id, set, numero, nombre = 'Carta ' + id) => ({ id, set, numero, nombre });
const cartas = [
  carta(1, 'OGN', '030/298', 'Jinx, Demolitionist'), carta(2, 'OGN', '030a/298'), carta(3, 'UNL', '229/219'), carta(4, 'UNL', '229*/219'),
  carta(5, 'RAD', 'R02'), carta(6, 'UNL', 'R02'), carta(7, 'RAD', 'SP4/005'), carta(8, 'PR', '036a/298'), carta(9, 'OGN', '036a/298'), carta(10, 'OGN', '036/298'),
];
const indice = crearIndice(cartas);
const primera = (t) => buscarCodigo(t, indice)?.cartas[0].id;

test('lee los formatos impresos', () => {
  assert.equal(primera('OGN • 030/298'), 1);
  assert.equal(primera('OGN-030/298'), 1);
  assert.equal(primera('ruido\nOGN - 030a/298 EN'), 2);
  assert.equal(primera('UNL • 229/219'), 3);
  assert.equal(primera('UNL • 229*/219'), 4);
  assert.equal(primera('RAD • R02'), 5);
  assert.equal(primera('SP4/005'), 7);
});
test('tolera letras y números confundidos', () => {
  assert.equal(primera('0GN • O3O/298'), 1);
  assert.equal(primera('OGN 030 / 2S8'), undefined); // 258 no existe: no inventa
  assert.equal(primera('XXX 030/298'), 1);
});
test('usa el set para desempatar y ofrece las demás', () => {
  assert.equal(primera('OGN • 036a/298'), 9);
  assert.deepEqual(buscarCodigo('OGN • 030/298', indice).cartas.map((c) => c.id), [1, 2]);
  assert.deepEqual(otrasVersiones(cartas[4], indice), []);
});
test('no acepta códigos inexistentes ni runas sin set', () => {
  for (const t of ['', '999/298', 'R02', '12/12/2026', 'hola']) assert.equal(primera(t), undefined, t);
});
test('busca por nombre y por código', () => {
  assert.equal(buscarTexto('jinx', cartas, indice)[0].id, 1);
  assert.equal(buscarTexto('unl 229', cartas, indice).length, 2);
  assert.equal(buscarTexto('030/298', cartas, indice)[0].id, 1);
});
test('transforma los datos de TCGCSV', () => {
  const d = armarDatos([{ codigo: 'OGN', nombre: 'Origins', productos: [
    { productId: 1, name: 'A', extendedData: [{ name: 'Number', value: '001/298' }, { name: 'Description', value: 'Uno<br><em>dos</em> &amp; tres' }, { name: 'Domain', value: 'Fury;Calm' }] },
    { productId: 2, name: 'Caja', extendedData: [] }],
    precios: [{ productId: 1, subTypeName: 'Foil', marketPrice: 2.5, lowPrice: null }] }], '2026-12-24T20:00:00+0000');
  assert.equal(d.cartas.length, 1);
  assert.equal(d.cartas[0].texto, 'Uno\ndos & tres');
  assert.equal(d.cartas[0].dominio, 'Fury, Calm');
  assert.deepEqual(d.cartas[0].precios, { Foil: [2.5, null] });
});
