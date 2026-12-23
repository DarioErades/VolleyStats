import test from 'node:test';
import assert from 'node:assert/strict';
import { pasoAsistente, prepararAcciones, subtiposEditables, leerGolpe } from '../src/utils/modos-playa.js';
import { calcularStats } from '../src/utils/stats-calculator.js';

const base = { jugador_nombre: 'Ana', set_numero: 1, marcador_local: '0', marcador_rival: '0', complejo: 'K2' };
const ataque = (subtipo, resultado = 'continuidad', detalle = '') => ({ ...base, tipo_accion: 'ataque', subtipo, resultado, detalle });
const etiquetas = (paso) => paso.opciones.map(o => o.label);

test('cada golpe del modo avanzado tiene sus direcciones', () => {
  const direcciones = (golpe) => etiquetas(pasoAsistente('ataque', 'avanzado', { golpe }));
  assert.deepEqual(direcciones('Ataque'), ['Línea', 'Diagonal', 'Medio']);
  assert.deepEqual(direcciones('Toque'), ['Línea Larga', 'Línea Corta', 'Rainbow', 'Diago Corta']);
  assert.deepEqual(direcciones('Acelerada'), ['Línea', 'Diago Larga', 'Diago Corta', 'Medio']);
  assert.deepEqual(direcciones('Pokey'), ['Línea Larga', 'Línea Corta', 'Diago Larga', 'Diago Corta']);
});

test('el modo simple pregunta como mucho dos cosas', () => {
  assert.deepEqual(etiquetas(pasoAsistente('ataque', 'simple')), ['Ataque línea', 'Ataque diagonal', 'Toque línea', 'Toque diagonal']);
  const final = pasoAsistente('ataque', 'simple', { subtipo: 'Toque - Línea' });
  assert.deepEqual(final.opciones.map(o => o.resultado), ['punto', 'error', 'continuidad', 'bloqueado']);
  for (const tipo of ['saque', 'colocacion', 'defensa', 'bloqueo']) {
    assert.ok(pasoAsistente(tipo, 'simple').opciones.every(o => o.resultado), tipo);
  }
});

test('las tres continuidades del ataque se distinguen', () => {
  const { opciones } = pasoAsistente('ataque', 'avanzado', { golpe: 'Pokey', subtipo: 'Pokey - Línea Corta' });
  assert.equal(new Set(opciones.filter(o => o.resultado === 'continuidad').map(o => o.detalle)).size, 3);
  const { golpes } = calcularStats([
    ataque('Pokey - Línea Corta', 'punto'), ataque('Pokey - Línea Corta', 'continuidad', 'En sistema'),
    ataque('Pokey - Línea Corta', 'continuidad', 'Fuera de sistema'), ataque('Pokey - Diago Larga', 'continuidad', 'Bloqueado y sigue')
  ], 'Ana', 'Bea').jugador1.golpes;
  assert.equal(golpes.length, 1);
  const { total, puntos, enSistema, fueraSistema, bloqueadoSigue, direcciones } = golpes[0];
  assert.deepEqual([total, puntos, enSistema, fueraSistema, bloqueadoSigue], [4, 1, 1, 1, 1]);
  assert.deepEqual(direcciones.map(d => [d.nombre, d.total]), [['Línea Corta', 3], ['Diago Larga', 1]]);
});

test('no quedan dos opciones con la misma tecla en un paso', () => {
  for (const golpe of ['Ataque', 'Toque', 'Acelerada', 'Pokey', 'Lucha']) {
    const teclas = pasoAsistente('ataque', 'avanzado', { golpe }).opciones.map(o => o.key);
    assert.equal(new Set(teclas).size, teclas.length, golpe);
  }
});

test('los partidos antiguos se leen con los nombres nuevos', () => {
  const antiguas = [ataque('Toque - Diago Larga'), ataque('Acelerada - Línea Corta (2º Toque)'), ataque('Ataque - Centro / Medio'),
    { ...base, tipo_accion: 'recepcion', subtipo: 'Mala (1)' }];
  assert.deepEqual(prepararAcciones(antiguas).map(a => a.subtipo),
    ['Toque - Rainbow', 'Acelerada - Línea (2º Toque)', 'Ataque - Medio', 'Fuera de sistema (1)']);
  assert.equal(antiguas[0].subtipo, 'Toque - Diago Larga');
});

test('un partido avanzado se agrupa en ataque y toque al verlo en simple', () => {
  const { golpes } = calcularStats([
    ataque('Ataque - Medio', 'punto'), ataque('Ataque - Línea', 'error'), ataque('Pokey - Línea Corta', 'punto'),
    ataque('Acelerada - Diago Corta'), ataque('Toque - Rainbow (2º Toque)', 'bloqueado'), ataque('Lucha', 'punto')
  ], 'Ana', 'Bea', 'simple').jugador1;
  assert.deepEqual(golpes.golpes.map(g => [g.nombre, g.total]), [['Ataque', 2], ['Toque', 3], ['Lucha', 1]]);
  assert.deepEqual(golpes.direcciones.map(d => [d.nombre, d.total]), [['Línea', 2], ['Medio', 1], ['Diagonal', 2]]);
});

test('lo apuntado en simple sale sin detallar en avanzado y la eficacia no cambia', () => {
  const acciones = [ataque('Toque - Línea', 'punto'), ataque('Toque - Diagonal', 'bloqueado'), ataque('Ataque - Línea', 'error'), ataque('Ataque - Línea', 'punto')];
  const avanzado = calcularStats(acciones, 'Ana', 'Bea', 'avanzado').jugador1;
  assert.deepEqual(avanzado.golpes.golpes.map(g => g.nombre), ['Ataque', 'Toque sin detallar']);
  assert.equal(avanzado.eficaciaAtaque, 25);
  assert.equal(calcularStats(acciones, 'Ana', 'Bea', 'simple').jugador1.eficaciaAtaque, 25);
});

test('defensa: cuenta por cómo queda y conserva las notas antiguas aparte', () => {
  const defensa = (subtipo, detalle, resultado = 'continuidad') => ({ ...base, tipo_accion: 'defensa', subtipo, detalle, resultado });
  const { defensa: d, defensaPromedio, defensasPuntuadas, erroresDefensa } = calcularStats([
    defensa('Toque - Línea', 'Buena'), defensa('Toque - Diagonal', 'Fuera de sistema'), defensa('', 'Error', 'error'),
    defensa('Defensa (7)', ''), defensa('Defensa (5)', undefined)
  ], 'Ana', 'Bea').jugador1;
  assert.deepEqual([d.total, d.buenas, d.regulares, d.errores], [3, 1, 1, 1]);
  assert.deepEqual(d.grupos.map(g => [g.nombre, g.total]), [['Toque', 2], ['Sin detallar', 1]]);
  assert.deepEqual([Number(defensaPromedio), defensasPuntuadas, erroresDefensa], [6, 2, 1]);
});

test('recepción en sistema es la suma de perfecta y buena', () => {
  const recepcion = (subtipo) => ({ ...base, tipo_accion: 'recepcion', subtipo, resultado: 'continuidad' });
  const { jugador1 } = calcularStats(['Perfecta (3)', 'Buena (2)', 'Mala (1)', 'Fuera de sistema (1)'].map(recepcion), 'Ana', 'Bea');
  assert.equal(jugador1.recepcionEnSistemaPct, 50);
  assert.equal(jugador1.distribucionRecepcion['Fuera de sistema (1)'], 2);
});

test('todo lo que se puede registrar en ataque se puede elegir al editar', () => {
  const editables = subtiposEditables('ataque');
  for (const golpe of ['Ataque', 'Toque', 'Acelerada', 'Pokey']) {
    for (const { subtipo } of pasoAsistente('ataque', 'avanzado', { golpe }).opciones) assert.ok(editables.includes(subtipo), subtipo);
  }
  assert.deepEqual(leerGolpe('Toque - Rainbow (2º Toque)'), { golpe: 'Toque', direccion: 'Rainbow', segundo: true });
});
