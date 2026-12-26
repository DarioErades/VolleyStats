import test from 'node:test';
import assert from 'node:assert/strict';
import { crearTransformacionPista, ESQUINAS_POR_DEFECTO } from '../src/utils/ia-pista-geometria.js';
import { crearCamara, dividirEnArcos, proyectar3D } from '../src/utils/ia-fisica.js';
import { detectarVuelo } from '../src/utils/ia-vuelos.js';
import { crearJugada } from './ayuda-vuelos.js';

const cerca = (a, b, margen, que) => assert.ok(Math.abs(a - b) <= margen, `${que}: ${a} esperado ${b}`);

test('la cámara reconstruida deja el suelo donde lo pone la homografía', () => {
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const camara = crearCamara(tf.HPistaAVideo, { relacionAspecto: 16 / 9, ancho: 9, largo: 18 });
  const esquinas = [[0, 0], [9, 0], [9, 18], [0, 18]];
  esquinas.forEach(([x, y], i) => {
    const p = proyectar3D(camara, [x, y, 0]);
    cerca(p.u, ESQUINAS_POR_DEFECTO[i].u, 0.02, 'u');
    cerca(p.v, ESQUINAS_POR_DEFECTO[i].v, 0.02, 'v');
  });
  const suelo = proyectar3D(camara, [4.5, 9, 0]);
  const alto = proyectar3D(camara, [4.5, 9, 2.43]);
  assert.ok(alto.v < suelo.v);
});

test('dividirEnArcos corta en los toques y no en mitad del vuelo', () => {
  const j = crearJugada([
    { desde: [6, 10.5, 2.1], hasta: [1.5, 10.2, 2.9], duracion: 1.2 },
    { desde: [1.5, 10.2, 2.9], hasta: [7, 3, 0.4], duracion: 0.55 },
    { desde: [7, 3, 0.4], hasta: [5, 6, 2.2], duracion: 1.1 }
  ], { tInicio: 10 });
  const arcos = dividirEnArcos(j.balon);
  assert.equal(arcos.length, 3);
  cerca(arcos[1].tIni, j.toques[1], 0.04, 'golpeo');
  cerca(arcos[1].tFin, j.toques[2], 0.04, 'defensa');
});

for (const [deporte, ancho, largo] of [['pista', 9, 18], ['playa', 8, 16]]) {
  test(`ataque en ${deporte}: saca zona, metros y tiempo del golpeo`, () => {
    const red = largo / 2;
    const j = crearJugada([
      { desde: [5.5, red + 1.5, 2.1], hasta: [1.5, red + 1.1, 2.85], duracion: 1.1 },
      { desde: [1.5, red + 1.1, 2.85], hasta: [ancho - 1.2, 1.8, 0.5], duracion: 0.6 },
      { desde: [ancho - 1.2, 1.8, 0.5], hasta: [4, 5, 2.4], duracion: 1.2 }
    ], { tInicio: 40, ancho, largo });
    const r = detectarVuelo([j.balon], {
      tipo: 'ataque', HPistaAVideo: j.tf.HPistaAVideo, relacionAspecto: 16 / 9, deporte, lado: 'cerca', tReferencia: j.toques[1] + 1.4
    });
    cerca(r.tiempoGolpeo, j.toques[1], 0.05, 'golpeo');
    cerca(r.tiempoColocacion, j.toques[0], 0.05, 'colocación');
    cerca(r.destinoPista.x * ancho / 9, ancho - 1.2, 0.8, 'x');
    cerca(r.destinoPista.y * largo / 18, 1.8, 1.2, 'y');
    assert.equal(r.zonaOrigen, 4);
    assert.equal(r.zonaDestino, 5);
    assert.ok(r.confianza >= 60, `confianza ${r.confianza}`);
  });
}

test('un saque desde lejos se separa de la recepción', () => {
  const j = crearJugada([
    { desde: [2, -0.3, 2.7], hasta: [4.5, 14.5, 0.8], duracion: 1.25 },
    { desde: [4.5, 14.5, 0.8], hasta: [6, 10.5, 2.2], duracion: 1.4 }
  ], { tInicio: 5 });
  const r = detectarVuelo([j.balon], {
    tipo: 'saque', HPistaAVideo: j.tf.HPistaAVideo, relacionAspecto: 16 / 9, lado: 'lejos', tReferencia: j.toques[0] + 1.5
  });
  cerca(r.tiempoGolpeo, j.toques[0], 0.05, 'saque');
  cerca(r.tiempoImpacto, j.toques[1], 0.05, 'recepción');
  assert.equal(r.zonaOrigen, 1);
  assert.equal(r.zonaDestino, 6);
});

test('sin balón o sin pista no inventa nada', () => {
  assert.equal(detectarVuelo([], { HPistaAVideo: crearTransformacionPista(ESQUINAS_POR_DEFECTO).HPistaAVideo }), null);
  assert.equal(detectarVuelo([], { HPistaAVideo: null }), null);
});
