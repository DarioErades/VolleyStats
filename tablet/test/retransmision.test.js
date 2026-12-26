import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import * as E from '../www/js/engine.js';
import { partidoParaMarcador } from '../www/js/partido-marcador.js';
import { exportPayload, exportTodo } from '../www/js/stats.js';
import * as store from '../www/js/store.js';
import { sincronizar } from '../www/js/nube.js';
import { conexion, escucharPartidos, retransmision } from '../www/js/retransmision.js';

const nuevoPartido = (bestOf = 5) => {
  const roster = [1, 2, 3, 4, 5, 6].map((n) => ({ id: `j${n}`, dorsal: String(n), name: `J${n}`, pos: n === 1 ? 'S' : 'OH' }));
  const m = E.newMatch({ team: 'CV Dos', rival: 'CV Uno', date: '2026-12-26', bestOf, roster });
  empezarSet(m);
  return m;
};
const empezarSet = (m) => E.startSet(m, { 1: 'j1', 2: 'j2', 3: 'j3', 4: 'j4', 5: 'j5', 6: 'j6' }, 'local');
const puntos = (m, equipo, n) => { for (let i = 0; i < n; i++) E.manualPoint(m, equipo); };
const estado = (m, invertido = false) => partidoParaMarcador(m, E, invertido);

test('convierte local y rival, también con los equipos invertidos', () => {
  const m = nuevoPartido();
  puntos(m, 'local', 3);
  puntos(m, 'rival', 1);
  E.recordTimeout(m, 'local');
  assert.deepEqual(estado(m), { puntos: [3, 1], sets: [], saque: 1, tiempos: [1, 0], tiempoEnCurso: 0, reglas: { mejorDe: 5, puntosSet: 25, puntosTie: 15 } });
  assert.deepEqual(estado(m, true), { puntos: [1, 3], sets: [], saque: 0, tiempos: [0, 1], tiempoEnCurso: 1, reglas: { mejorDe: 5, puntosSet: 25, puntosTie: 15 } });
});

test('un set ganado no se da por cerrado hasta confirmarlo, y se puede deshacer', () => {
  const m = nuevoPartido();
  puntos(m, 'local', 25);
  assert.deepEqual([estado(m).puntos, estado(m).sets], [[25, 0], []]);
  E.endSet(m);
  assert.deepEqual([estado(m).puntos, estado(m).sets, estado(m).saque], [[0, 0], [[25, 0]], null]);
  assert.deepEqual(estado(m, true).sets, [[0, 25]]);
  E.undo(m);
  assert.deepEqual([estado(m).puntos, estado(m).sets], [[25, 0], []]);
});

test('al terminar el partido el último set no cuenta dos veces', () => {
  const m = nuevoPartido(3);
  puntos(m, 'local', 25);
  E.endSet(m);
  empezarSet(m);
  E.recordTimeout(m, 'rival');
  puntos(m, 'local', 25);
  assert.equal(E.endSet(m), 'done');
  assert.deepEqual(estado(m), { puntos: [0, 0], sets: [[25, 0], [25, 0]], saque: null, tiempos: [0, 0], tiempoEnCurso: null, reglas: { mejorDe: 3, puntosSet: 25, puntosTie: 15 } });
});

test('el tiempo muerto está en curso hasta el siguiente punto y se puede deshacer', () => {
  const m = nuevoPartido();
  puntos(m, 'local', 1);
  E.recordTimeout(m, 'rival');
  assert.deepEqual([estado(m).tiempos, estado(m).tiempoEnCurso], [[0, 1], 1]);
  E.substitute(m, 2, 'j2');
  assert.equal(estado(m).tiempoEnCurso, 1);
  E.undo(m);
  E.undo(m);
  assert.deepEqual([estado(m).tiempos, estado(m).tiempoEnCurso], [[0, 0], null]);
  E.recordTimeout(m, 'rival');
  puntos(m, 'rival', 1);
  assert.deepEqual([estado(m).tiempos, estado(m).tiempoEnCurso], [[0, 1], null]);
});

test('guardar el partido envía su marcador, y ni el vínculo ni el código salen del dispositivo', async (t) => {
  const enviados = [];
  const subidas = [];
  const respuesta = (datos) => ({ ok: true, status: 200, json: async () => datos });
  t.mock.method(globalThis, 'fetch', async (url, { body } = {}) => {
    if (String(url).startsWith('https://marcador.prueba')) {
      if (!body) return respuesta({ marcadores: [] });
      enviados.push(JSON.parse(body));
      return respuesta({ ok: true, estado: {} });
    }
    const texto = !body ? '' : typeof body === 'string' ? body : gunzipSync(body).toString();
    subidas.push(texto);
    if (!texto) return respuesta({ equipos: [], partidos: [], cursor: 1 });
    const { partidos = [], equipos = [] } = JSON.parse(texto);
    return respuesta({ partidos, equipos, rechazados: { partidos: [], equipos: [] } });
  });
  const tick = () => new Promise((r) => setTimeout(r, 5));

  const m = nuevoPartido();
  store.saveMatch(m);
  const antes = JSON.stringify(m);
  escucharPartidos();
  await conexion.conectar({ direccion: 'https://marcador.prueba/', codigo: 'abcde-fgh23' });
  retransmision.vincular(m.id, { marcadorId: 'P7kW18aZ', nombre: 'Jornada secreta', equipos: ['CV Uno', 'CV Dos'], invertido: true });
  await tick();
  assert.equal(JSON.stringify(m), antes);
  puntos(m, 'local', 2);
  store.saveMatch(m);
  await tick();
  assert.deepEqual(enviados.map((e) => e.puntos), [[0, 0], [0, 2]]);

  // la nube trae otra versión del partido: se envía lo que ha llegado
  const remoto = JSON.parse(JSON.stringify(m));
  remoto.live.score = { l: 7, r: 4 };
  store.ponerRemoto('partido', remoto);
  retransmision.volver();
  retransmision.avisar(m.id);
  await tick();
  assert.deepEqual(enviados.at(-1).puntos, [4, 7]);

  store.setNube({ servidor: 'https://nube.prueba', token: 't', clubId: 1 });
  store.saveMatch(store.getMatch(m.id));
  await sincronizar();
  const fuera = [...subidas, JSON.stringify(exportPayload(m)), JSON.stringify(exportTodo([m], []))].join('');
  assert.ok(subidas.join('').includes(m.id));
  for (const privado of ['P7kW18aZ', 'Jornada secreta', 'ABCDEFGH23', 'marcador.prueba']) assert.ok(!fuera.includes(privado), privado);

  store.deleteMatch(m.id);
  assert.equal(retransmision.estado(m.id).vinculo, null);
});
