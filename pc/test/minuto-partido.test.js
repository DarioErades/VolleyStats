import test from 'node:test';
import assert from 'node:assert/strict';
import { aSegundosPartido, aSegundosVideo, comprobarInicio, formatoReloj, leerReloj, minutoAccion, minutoPartido, moverAcciones } from '../src/utils/minuto-partido.js';

test('sin inicio marcado se sigue viendo el minuto de vídeo', () => {
  assert.equal(minutoPartido(754, 0), '12:34');
  assert.equal(minutoPartido(754, null), '12:34');
  assert.equal(minutoAccion(0, 0), '00:00');
});

test('con inicio, las acciones van en minuto de partido', () => {
  assert.equal(minutoPartido(754, 754), '00:00:00');
  assert.equal(minutoPartido(754 + 3725, 754), '01:02:05');
  assert.equal(minutoPartido(744, 754), '-00:00:10');
  assert.equal(minutoPartido(753.99, 754), '00:00:00');
  assert.equal(minutoAccion(0, 754), '--:--:--');
});

test('el minuto se puede escribir de varias formas', () => {
  assert.equal(leerReloj('00:12:34'), 754);
  assert.equal(leerReloj('12:34,5'), 754.5);
  assert.equal(leerReloj('754'), 754);
  assert.equal(leerReloj('1:02:03'), 3723);
  ['', 'abc', '12:75', '1:2:3:4', '-5', '1.5:20'].forEach((t) => assert.equal(leerReloj(t), null, t));
  assert.equal(leerReloj(formatoReloj(3599.96, { decimas: true })), 3600);
});

test('editar el tiempo en minuto de partido guarda el del vídeo', () => {
  assert.equal(aSegundosPartido(764.25, 754), '10.25');
  assert.equal(aSegundosVideo('10.25', 754), 764.25);
  assert.equal(aSegundosPartido(0, 754), '');
  assert.equal(aSegundosVideo('', 754), 0);
  assert.equal(aSegundosPartido(764.25, 0), '764.25');
  assert.ok(Number.isNaN(aSegundosVideo('', 0)));
  assert.ok(Number.isNaN(aSegundosVideo('-800', 754)));
});

test('mover las acciones conserva su minuto de partido y respeta las que no tienen tiempo', () => {
  const antes = [{ id: 1, video_timestamp: 10 }, { id: 2, video_timestamp: 0 }];
  const despues = moverAcciones(antes, 90);
  assert.deepEqual(despues.map((a) => a.video_timestamp), [100, 0]);
  assert.equal(minutoAccion(despues[0].video_timestamp, 95), minutoAccion(antes[0].video_timestamp, 5));
});

test('no deja mover acciones antes del principio del vídeo ni pasarse del final', () => {
  const acciones = [{ video_timestamp: 30 }];
  assert.notEqual(comprobarInicio(acciones, 60, 20, { mover: true }), '');
  assert.equal(comprobarInicio(acciones, 60, 20), '');
  assert.equal(comprobarInicio(acciones, 60, 40, { mover: true }), '');
  assert.notEqual(comprobarInicio([], 0, 500, { duracion: 400 }), '');
});
