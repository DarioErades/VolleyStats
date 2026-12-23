import test from 'node:test';
import assert from 'node:assert/strict';
import { aplicarCambios, cambiosDeCampo, resumenSets, estadoTrasAcciones, resultadoPartido, saqueTrasAcciones, setTerminado } from '../src/utils/marcador-playa.js';

// Crea acciones encadenadas: [resultado, tipo] y, para sumar a mano antes de una acción, { local, rival }.
function partido(...pasos) {
  const acciones = [];
  let set = 1, local = 0, rival = 0, saque = 'local';
  pasos.forEach((paso) => {
    if (!Array.isArray(paso)) { local += paso.local || 0; rival += paso.rival || 0; return; }
    const [resultado, tipo_accion = 'ataque'] = paso;
    acciones.push({ id: acciones.length + 1, tipo_accion, resultado, set_numero: set, marcador_local: String(local), marcador_rival: String(rival), complejo: saque === 'rival' ? 'K1' : 'K2' });
    if (tipo_accion === 'fin_set') { set++; local = 0; rival = 0; return; }
    if (resultado === 'punto') { local++; saque = 'local'; }
    if (['error', 'bloqueado'].includes(resultado)) { rival++; saque = 'rival'; }
  });
  return { acciones, actual: { set, local, rival } };
}
const marcadores = (acciones) => acciones.map(a => `${a.marcador_local}-${a.marcador_rival}`);

test('borrar un punto del medio resta en el marcador y en las acciones siguientes', () => {
  const { acciones, actual } = partido(['punto'], ['punto'], ['error'], ['punto']);
  const r = aplicarCambios(acciones, actual, { borrar: [2] });
  assert.deepEqual(r.estado, { set: 1, local: 2, rival: 1 });
  assert.deepEqual(marcadores(r.acciones), ['0-0', '1-0', '1-1']);
  assert.deepEqual(r.modificadas.map(m => m.id), [3, 4]);
});

test('editar un resultado mueve el punto al otro equipo', () => {
  const { acciones, actual } = partido(['punto'], ['punto'], ['continuidad']);
  const r = aplicarCambios(acciones, actual, { cambios: { 1: { resultado: 'error' } } });
  assert.deepEqual(r.estado, { set: 1, local: 1, rival: 1 });
  assert.deepEqual(marcadores(r.acciones), ['0-0', '0-1', '1-1']);
  assert.equal(acciones[0].resultado, 'punto', 'no muta la entrada');
});

test('los puntos sumados a mano se conservan', () => {
  const { acciones, actual } = partido(['punto'], { rival: 2 }, ['punto'], ['punto'], { local: 1 });
  const r = aplicarCambios(acciones, actual, { borrar: [2] });
  assert.deepEqual(marcadores(r.acciones), ['0-0', '1-2']);
  assert.deepEqual(r.estado, { set: 1, local: 3, rival: 2 });
});

test('una corrección a mano negativa también se conserva', () => {
  const { acciones, actual } = partido(['punto'], { local: -1 }, ['punto'], ['error']);
  const r = aplicarCambios(acciones, actual, { borrar: [3] });
  assert.deepEqual(r.estado, { set: 1, local: 1, rival: 0 });
});

test('deshacer el fin de set vuelve al set y al marcador anteriores', () => {
  const { acciones, actual } = partido(['punto'], ['punto'], ['local', 'fin_set']);
  const r = aplicarCambios(acciones, actual, { borrar: [3] });
  assert.deepEqual(r.estado, { set: 1, local: 2, rival: 0 });
});

test('al deshacer el fin de set se conserva lo sumado a mano antes de cerrarlo', () => {
  const { acciones, actual } = partido(['punto'], { local: 12 }, ['local', 'fin_set']);
  assert.deepEqual(aplicarCambios(acciones, actual, { borrar: [2] }).estado, { set: 1, local: 13, rival: 0 });
});

test('corregir el primer set no toca el marcador del segundo y actualiza quién lo ganó', () => {
  const { acciones, actual } = partido(['punto'], ['local', 'fin_set'], ['error'], ['error']);
  const r = aplicarCambios(acciones, actual, { cambios: { 1: { resultado: 'error' } } });
  assert.deepEqual(r.estado, { set: 2, local: 0, rival: 2 });
  assert.equal(r.acciones[1].resultado, 'rival');
  assert.equal(r.acciones[1].marcador_rival, '1');
  assert.deepEqual(r.modificadas.map(m => m.id), [1, 2]);
});

test('al corregir un punto, el siguiente queda en el complejo que marca su primer toque', () => {
  const { acciones, actual } = partido(['punto'], ['continuidad', 'recepcion'], ['punto']);
  const r = aplicarCambios(acciones, actual, { cambios: { 1: { resultado: 'error' } } });
  assert.deepEqual(r.acciones.map(a => a.complejo), ['K2', 'K1', 'K1']);
});

test('al reabrir se sabe el set, el marcador y el saque', () => {
  const { acciones } = partido(['punto'], ['error'], ['continuidad', 'recepcion']);
  assert.deepEqual(estadoTrasAcciones(acciones), { set: 1, local: 1, rival: 1 });
  assert.equal(saqueTrasAcciones(acciones), 'rival');
  const cerrado = partido(['punto'], ['local', 'fin_set']).acciones;
  assert.deepEqual(estadoTrasAcciones(cerrado), { set: 2, local: 0, rival: 0 });
  assert.equal(saqueTrasAcciones(cerrado), null);
  assert.deepEqual(estadoTrasAcciones([]), { set: 1, local: 0, rival: 0 });
});

test('un set se gana a 21 (15 en el tercero) con dos de ventaja', () => {
  assert.equal(setTerminado({ set: 1, local: 21, rival: 19 }), true);
  assert.equal(setTerminado({ set: 1, local: 21, rival: 20 }), false);
  assert.equal(setTerminado({ set: 2, local: 15, rival: 3 }), false);
  assert.equal(setTerminado({ set: 3, local: 13, rival: 15 }), true);
  assert.equal(setTerminado({ set: 1, local: 15, rival: 3 }, { puntos: 15 }), true);
});

test('el resultado guardado son puntos en el primer set y sets después', () => {
  const uno = partido(['punto'], ['error'], ['error']);
  assert.equal(resultadoPartido(uno.acciones, uno.actual), '1-2');
  const dos = partido(['punto'], ['local', 'fin_set'], ['error']);
  assert.equal(resultadoPartido(dos.acciones, dos.actual), '1-0');
  assert.equal(resultadoPartido(dos.acciones, { set: 2, local: 21, rival: 10 }), '2-0');
});

test('el cambio de campo cae cada 7 puntos y no al acabar el set', () => {
  const { acciones } = partido(...Array(8).fill(['punto']), ...Array(6).fill(['error']), ['punto']);
  assert.deepEqual(cambiosDeCampo(acciones).map(c => [c.tras, c.local, c.rival]), [[7, 7, 0], [14, 8, 6]]);
  const corto = partido(...Array(7).fill(['punto'])).acciones;
  assert.equal(cambiosDeCampo(corto, { puntos: 7 }).length, 0);
});

test('el cambio de campo cuenta los puntos sumados a mano, y en el tercer set es cada 5', () => {
  const mano = partido(...Array(5).fill(['punto']), { rival: 2 }, ['punto']).acciones;
  assert.deepEqual(cambiosDeCampo(mano).map(c => [c.tras, c.local, c.rival]), [[5, 5, 2]]);
  const tercero = partido(...Array(6).fill(['punto'])).acciones.map(a => ({ ...a, set_numero: 3 }));
  assert.deepEqual(cambiosDeCampo(tercero).map(c => c.tras), [5]);
});

test('el resumen de sets reparte los puntos entre los dos campos', () => {
  const { acciones } = partido(...Array(7).fill(['punto']), ...Array(7).fill(['error']), ['punto'], ['local', 'fin_set']);
  const [set] = resumenSets(acciones);
  assert.deepEqual(set.tramos.map(t => t.parcial), [{ local: 7, rival: 0 }, { local: 0, rival: 7 }, { local: 1, rival: 0 }]);
  assert.deepEqual([set.cerrado, set.final, set.campoInicial, set.otroCampo], [true, { local: 8, rival: 7 }, { local: 8, rival: 0 }, { local: 0, rival: 7 }]);
});
