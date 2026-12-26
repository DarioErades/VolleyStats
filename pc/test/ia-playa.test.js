import test from 'node:test';
import assert from 'node:assert/strict';
import { accionesParaIA, adaptarAccionPlaya, ladoParejaPlaya, subtipoDesdeVuelo, tiempoParaGuardar } from '../src/utils/ia-playa.js';
import { subtiposEditables } from '../src/utils/modos-playa.js';
import { detectarAtaqueDesdeBalon } from '../src/utils/ia-ataques-detector.js';
import { crearJugada } from './ayuda-vuelos.js';

const cfg = { ladoSet: { 1: 'cerca', 2: 'lejos', 3: 'cerca' } };
const metros = (x, y) => ({ x: x * 9 / 8, y: y * 18 / 16 });
const vuelo = (o, d, velocidadKmh = 60) => ({ origenPista: metros(...o), destinoPista: metros(...d), velocidadKmh });
const ataque = (subtipo = '') => ({ tipo_accion: 'ataque', subtipo });

test('la pareja cambia de campo cada 7 puntos, y cada 5 en el tercer set', () => {
  const lado = (set_numero, marcador_local, marcador_rival) => ladoParejaPlaya(cfg, { set_numero, marcador_local, marcador_rival });
  assert.equal(lado(1, '3', '3'), 'cerca');
  assert.equal(lado(1, '4', '3'), 'lejos');
  assert.equal(lado(1, '7', '7'), 'cerca');
  assert.equal(lado(2, '4', '3'), 'cerca');
  assert.equal(lado(3, '3', '2'), 'lejos');
});

test('línea, diagonal y medio según la banda desde la que se ataca', () => {
  const con = (o, d, s) => subtipoDesdeVuelo(ataque(s), vuelo(o, d), { modo: 'avanzado', ladoPareja: 'cerca' });
  assert.equal(con([1, 9], [1, 2]), 'Ataque - Línea');
  assert.equal(con([1, 9], [7, 2]), 'Ataque - Diagonal');
  assert.equal(con([7, 9], [7, 2]), 'Ataque - Línea');
  assert.equal(con([7, 9], [4, 2]), 'Ataque - Medio');
  assert.equal(con([1, 9], [1, 6], 'Toque'), 'Toque - Línea Corta');
  assert.equal(con([1, 9], [7, 1], 'Toque'), 'Toque - Rainbow');
  assert.equal(con([1, 9], [7, 6], 'Pokey (2º Toque)'), 'Pokey - Diago Corta (2º Toque)');
});

test('desde el otro campo y en defensa se mira con los ojos del que ataca', () => {
  assert.equal(subtipoDesdeVuelo(ataque(), vuelo([1, 7], [1, 14]), { modo: 'avanzado', ladoPareja: 'lejos' }), 'Ataque - Línea');
  assert.equal(subtipoDesdeVuelo({ tipo_accion: 'defensa', subtipo: '' }, vuelo([1, 7], [7, 14]), { modo: 'avanzado', ladoPareja: 'cerca' }), 'Ataque - Diagonal');
});

test('todo lo que propone existe en el editor de acciones', () => {
  const validos = subtiposEditables('ataque');
  for (const modo of ['simple', 'avanzado']) {
    for (const golpe of modo === 'simple' ? ['', 'Toque'] : ['', 'Ataque', 'Toque', 'Acelerada', 'Pokey']) {
      for (const x of [1, 4, 7]) {
        for (const y of [1, 6]) {
          for (const v of [30, 70]) {
            const s = subtipoDesdeVuelo(ataque(golpe), vuelo([1, 9], [x, y], v), { modo, ladoPareja: 'cerca' });
            assert.ok(validos.includes(s), `${modo}: ${s}`);
          }
        }
      }
    }
  }
});

test('elige las acciones que tocan y no pisa lo ya apuntado', () => {
  const a = (id, tipo_accion, subtipo = '', video_timestamp = 5) => ({ id, tipo_accion, subtipo, video_timestamp, set_numero: 1 });
  const lista = [a(1, 'ataque'), a(2, 'ataque', 'Toque - Línea'), a(3, 'ataque', 'Rejuego'), a(4, 'defensa'), a(5, 'saque', '', 0), a(6, 'recepcion')];
  const ids = (o) => accionesParaIA(lista, o).map((x) => x.id);
  assert.deepEqual(ids({ modo: 'direcciones', soloPendientes: true }), [1]);
  assert.deepEqual(ids({ modo: 'direcciones', avanzado: true }), [1, 2, 4]);
  assert.deepEqual(ids({ modo: 'tiempos' }), [1, 2, 3, 4, 6]);
});

test('una defensa se analiza como ataque del rival y se guarda en el contacto', () => {
  const j = crearJugada([
    { desde: [4, 6.2, 2.1], hasta: [6.8, 6.6, 2.8], duracion: 1 },
    { desde: [6.8, 6.6, 2.8], hasta: [1.5, 13.5, 0.5], duracion: 0.6 },
    { desde: [1.5, 13.5, 0.5], hasta: [4, 10, 2.5], duracion: 1.1 }
  ], { tInicio: 30, ancho: 8, largo: 16 });
  const det = detectarAtaqueDesdeBalon(j.balon, { fps: 30 }, {
    HPistaAVideo: j.tf.HPistaAVideo, relacionAspecto: 16 / 9, deporte: 'playa', ladoEquipo: 'lejos', esRecepcion: true, tReferencia: j.toques[2] + 1.3
  });
  assert.equal(det.detectado, true);
  assert.ok(Math.abs(tiempoParaGuardar('defensa', det) - j.toques[2]) <= 0.05);
  assert.equal(subtipoDesdeVuelo({ tipo_accion: 'defensa' }, det, { ladoPareja: 'cerca' }), 'Ataque - Diagonal');
});

test('traduce el resultado de playa al que entiende el motor', () => {
  const r = (resultado, detalle = '') => adaptarAccionPlaya({ id: 1, set_numero: 1, resultado, detalle }, cfg).resultado;
  assert.deepEqual([r('punto'), r('error'), r('bloqueado'), r('continuidad'), r('continuidad', 'Bloqueado y sigue')], ['#', '=', '/', '+', '/']);
});
