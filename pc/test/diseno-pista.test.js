import test from 'node:test';
import assert from 'node:assert/strict';
import { disenoPorDefecto, normalizarDiseno, moverModulo, anadirModulo, quitarModulo, cambiarModulo, cambiarAncho, estaVisible, modulosDisponibles, ANCHO_MIN } from '../src/utils/diseno-pista.js';

const ids = (d, col) => d.columnas[col].map((m) => m.id);

test('el diseño por defecto depende del modo', () => {
  assert.deepEqual(ids(disenoPorDefecto('simple'), 'izq'), ['campo', 'registro']);
  assert.deepEqual(ids(disenoPorDefecto('avanzado'), 'izq'), ['campo', 'registro', 'ayuda']);
  assert.deepEqual(ids(disenoPorDefecto('complejo'), 'izq'), ['campo', 'registro', 'ayuda']);
  assert.ok(!modulosDisponibles('simple').includes('estadisticasRival'));
  assert.ok(!modulosDisponibles('avanzado').includes('estadisticasRival'));
  assert.ok(!modulosDisponibles('simple').includes('iaAtaques'));
  assert.ok(!modulosDisponibles('complejo').includes('iaAtaques'));
  assert.ok(modulosDisponibles('avanzado').includes('iaAtaques'));
  assert.ok(modulosDisponibles('avanzado').includes('mapaZonas'));
  assert.ok(modulosDisponibles('complejo').includes('estadisticasRival'));
});

test('normalizar quita lo desconocido o repetido y repone los obligatorios', () => {
  // «rival» era el módulo antiguo de la rotación del rival: ahora va dentro del campo
  const guardado = { anchoIzq: 10, columnas: { izq: [{ id: 'video', alto: 'raro' }, { id: 'nada' }], der: [{ id: 'video' }, { id: 'rival' }, { id: 'estadisticasRival' }] } };
  const d = normalizarDiseno(guardado, 'complejo');
  assert.deepEqual(ids(d, 'izq'), ['video', 'registro']); // el registro es obligatorio en modo complejo
  assert.deepEqual(ids(d, 'der'), ['estadisticasRival']);
  assert.equal(d.columnas.izq[0].alto, 'llenar');
  assert.equal(d.anchoIzq, ANCHO_MIN);
  assert.ok(!estaVisible(normalizarDiseno(guardado, 'simple'), 'estadisticasRival'));
  assert.deepEqual(normalizarDiseno(null, 'simple'), disenoPorDefecto('simple'));
});

test('mover entre columnas y dentro de una columna', () => {
  let d = disenoPorDefecto('simple');
  d = moverModulo(d, 'video', 'izq', 0);
  assert.deepEqual(ids(d, 'izq'), ['video', 'campo', 'registro']);
  assert.deepEqual(ids(d, 'der'), ['historial', 'estadisticas']);
  d = moverModulo(d, 'video', 'izq', 3); // al final de su propia columna
  assert.deepEqual(ids(d, 'izq'), ['campo', 'registro', 'video']);
});

test('añadir, quitar, minimizar y anchos', () => {
  let d = anadirModulo(disenoPorDefecto('complejo'), 'notas');
  assert.deepEqual(ids(d, 'izq'), ['campo', 'registro', 'ayuda', 'notas']); // va a la columna con menos ventanas
  d = quitarModulo(d, 'registro', 'complejo');
  assert.ok(estaVisible(d, 'registro'));
  d = quitarModulo(d, 'notas', 'complejo');
  assert.ok(!estaVisible(d, 'notas'));
  d = cambiarModulo(d, 'historial', { alto: 300, min: true });
  assert.deepEqual(d.columnas.der[1], { id: 'historial', alto: 300, min: true });
  assert.equal(cambiarAncho(d, 99999).anchoIzq, 1400);
});
