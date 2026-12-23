import test from 'node:test';
import assert from 'node:assert/strict';
import {
  esAccionFinalizadora,
  aplicarDesfasesAlGuardar,
  calcularDesplazamientoLote,
  alinearSaquesConSilbatos
} from '../src/utils/ajustes-tiempo-pista.js';

const accionBase = (extra = {}) => ({
  id: 1,
  set_numero: 1,
  tipo_accion: 'ataque',
  resultado: '+',
  scouting_version: 2,
  marcador_pre_local: 0,
  marcador_pre_rival: 0,
  marcador_local: 0,
  marcador_rival: 0,
  video_timestamp: 10,
  ...extra
});

test('aplicarDesfasesAlGuardar respeta activo, tipos y límite inferior 0', () => {
  const filas = [
    accionBase({ id: 1, tipo_accion: 'saque', video_timestamp: 10 }),
    accionBase({ id: 2, tipo_accion: 'ataque', video_timestamp: 14, resultado: '#' , marcador_local: 1 }),
    accionBase({ id: 3, tipo_accion: 'bloqueo', video_timestamp: 20, resultado: '#', marcador_local: 1 }),
    accionBase({ id: 4, tipo_accion: 'rival', video_timestamp: 0.5, resultado: '#', marcador_rival: 1 }),
    accionBase({ id: 5, tipo_accion: 'recepcion', video_timestamp: 12, resultado: '+' })
  ];

  const sinCambio = aplicarDesfasesAlGuardar(filas, { activo: false, saque: -2, ataque: -1, finalizador: -1.5 });
  assert.deepEqual(sinCambio.map((f) => f.video_timestamp), [10, 14, 20, 0.5, 12]);

  const ajustadas = aplicarDesfasesAlGuardar(filas, { activo: true, saque: -2, ataque: -1, finalizador: -1.5 });
  assert.deepEqual(ajustadas.map((f) => f.video_timestamp), [8, 13, 18.5, 0, 12]);
  assert.equal(filas[0].video_timestamp, 10);

  const soloFin = aplicarDesfasesAlGuardar(
    [accionBase({ tipo_accion: 'saque', resultado: '=', marcador_rival: 1, video_timestamp: 10 })],
    { activo: true, saque: 0, ataque: 0, finalizador: -2 }
  );
  assert.equal(soloFin[0].video_timestamp, 8);
});

test('calcularDesplazamientoLote filtra por alcance y tipo sin mutar', () => {
  const acciones = [
    accionBase({ id: 1, set_numero: 1, tipo_accion: 'saque', video_timestamp: 10 }),
    accionBase({ id: 2, set_numero: 1, tipo_accion: 'recepcion', resultado: '=', marcador_rival: 1, video_timestamp: 12 }),
    accionBase({ id: 3, set_numero: 1, tipo_accion: 'ataque', resultado: '+', video_timestamp: 15 }),
    accionBase({ id: 4, set_numero: 2, tipo_accion: 'saque', video_timestamp: 30 }),
    accionBase({ id: 5, set_numero: 2, tipo_accion: 'rival', resultado: '#', marcador_rival: 1, video_timestamp: 34 }),
    accionBase({ id: 6, set_numero: 1, tipo_accion: 'fin_set', video_timestamp: 25 })
  ];

  assert.equal(esAccionFinalizadora(acciones[1]), true);
  assert.equal(esAccionFinalizadora(acciones[2]), false);
  assert.equal(esAccionFinalizadora(acciones[5]), false);

  const finSet1 = calcularDesplazamientoLote(acciones, { alcance: 'set', setNumero: 1, tipoFiltro: 'finalizadoras', deltaSegundos: -1.5 });
  assert.deepEqual(finSet1.cambios.map((c) => [c.id, c.nuevo]), [[2, 10.5]]);

  const saquesPartido = calcularDesplazamientoLote(acciones, { alcance: 'partido', tipoFiltro: 'saques', deltaSegundos: -2 });
  assert.deepEqual(saquesPartido.cambios.map((c) => [c.id, c.nuevo]), [[1, 8], [4, 28]]);

  const ataquesSet1 = calcularDesplazamientoLote(acciones, { alcance: 'set', setNumero: 1, tipoFiltro: 'ataques', deltaSegundos: 0.5 });
  assert.deepEqual(ataquesSet1.cambios.map((c) => [c.id, c.nuevo]), [[3, 15.5]]);

  const todasPartido = calcularDesplazamientoLote(acciones, { alcance: 'partido', tipoFiltro: 'todas', deltaSegundos: 1 });
  assert.equal(todasPartido.totalAfectadas, 5);
});

test('alinearSaquesConSilbatos elige el silbato previo correcto y respeta margen y ventana', () => {
  const acciones = [
    accionBase({ id: 1, set_numero: 1, tipo_accion: 'saque', video_timestamp: 20 }),
    accionBase({ id: 2, set_numero: 1, tipo_accion: 'saque', video_timestamp: 50 }),
    accionBase({ id: 3, set_numero: 2, tipo_accion: 'saque', video_timestamp: 100 }),
    accionBase({ id: 4, set_numero: 1, tipo_accion: 'saque', video_timestamp: 200 })
  ];
  const silbatos = [10, 16.5, 48.2, 51, 99.0];
  const res = alinearSaquesConSilbatos(acciones, silbatos, { alcance: 'partido', margenTrasSilbato: 1.5, maxAntes: 8, maxDespues: 2 });
  assert.equal(res.sinCoincidencia, 1);
  assert.deepEqual(res.cambios.map((c) => [c.id, c.silbato, c.nuevo]), [
    [1, 16.5, 18],
    [2, 48.2, 49.7],
    [3, 99, 100.5]
  ]);
});
