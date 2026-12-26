import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paraPista, paraPlaya } from '../src/utils/partido-marcador.js';

const punto = (set, l, r) => ({ tipo_accion: 'ataque', set_numero: set, marcador_local: l, marcador_rival: r });
const tiempo = (set, l, r, equipo) => ({ tipo_accion: 'tiempo_muerto', subtipo: `Solicitado por ${equipo}`, set_numero: set, marcador_local: l, marcador_rival: r });
const finSet = (set, l, r) => ({ tipo_accion: 'fin_set', subtipo: 'Ganador Set', set_numero: set, marcador_local: String(l), marcador_rival: String(r) });
const estado = (acciones, setActual, marcadorLocal, marcadorRival, equipoAlSaque = 'local') => ({ acciones, setActual, marcadorLocal, marcadorRival, equipoAlSaque });

test('pista: local y rival, normales e invertidos', () => {
  const e = estado([finSet(1, 25, 20), tiempo(1, 3, 4, 'Local'), punto(2, 12, 10), tiempo(2, 12, 10, 'Rival')], 2, 12, 10);
  assert.deepEqual(paraPista(e, false), { puntos: [12, 10], sets: [[25, 20]], saque: 0, tiempos: [0, 1], tiempoEnCurso: 1, reglas: { puntosSet: 25, puntosTie: 15 } });
  assert.deepEqual(paraPista(e, true), { puntos: [10, 12], sets: [[20, 25]], saque: 1, tiempos: [1, 0], tiempoEnCurso: 0, reglas: { puntosSet: 25, puntosTie: 15 } });
});

test('pista: set ganado sin confirmar, confirmado y deshecho', () => {
  const jugado = [punto(1, 25, 20)];
  const sinConfirmar = paraPista(estado(jugado, 1, 25, 20), false);
  assert.deepEqual([sinConfirmar.puntos, sinConfirmar.sets], [[25, 20], []]);
  const cerrado = paraPista(estado([...jugado, finSet(1, 25, 20)], 2, 0, 0, 'rival'), false);
  assert.deepEqual([cerrado.puntos, cerrado.sets, cerrado.tiempoEnCurso], [[0, 0], [[25, 20]], null]);
  assert.deepEqual(paraPista(estado(jugado, 1, 25, 20), false), sinConfirmar);
});

test('pista: el tiempo deja de estar en curso con el siguiente punto, sumado con acción o a mano', () => {
  const acciones = [punto(1, 5, 4), tiempo(1, 5, 4, 'Local')];
  assert.equal(paraPista(estado(acciones, 1, 5, 4), false).tiempoEnCurso, 0);
  assert.equal(paraPista(estado([...acciones, { tipo_accion: 'cambio', set_numero: 1 }], 1, 5, 4), false).tiempoEnCurso, 0);
  assert.equal(paraPista(estado(acciones, 1, 6, 4), false).tiempoEnCurso, null);
  const jugado = paraPista(estado([...acciones, punto(1, 5, 5)], 1, 5, 5), false);
  assert.deepEqual([jugado.tiempos, jugado.tiempoEnCurso], [[1, 0], null]);
  const deshecho = paraPista(estado(acciones.slice(0, 1), 1, 5, 4), false);
  assert.deepEqual([deshecho.tiempos, deshecho.tiempoEnCurso], [[0, 0], null]);
});

test('playa: no toca los tiempos del marcador y lleva las reglas de los ajustes', () => {
  const e = estado([finSet(1, 21, 18), punto(2, 3, 2)], 2, 3, 2, 'rival');
  assert.deepEqual(paraPlaya(e, false, { puntosSet: 21, puntosSetDecisivo: 15 }), { puntos: [3, 2], sets: [[21, 18]], saque: 1, reglas: { mejorDe: 3, puntosSet: 21, puntosTie: 15 } });
});

test('la tablet lleva la misma copia del enviador y de la sección que el PC', () => {
  for (const archivo of ['retransmision-nucleo.js', 'retransmision-ui.js']) {
    const leer = (carpeta) => readFileSync(new URL(`../../${carpeta}/${archivo}`, import.meta.url), 'utf8');
    assert.equal(leer('pc/src/utils'), leer('tablet/www/js'), archivo);
  }
});
