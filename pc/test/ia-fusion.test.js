import test from 'node:test';
import assert from 'node:assert/strict';
import { afinarConBalon, referenciaDesdeGemini, toqueMasCercano } from '../src/utils/ia-fusion.js';
import { alinearAFotograma, fpsDeAnalisis } from '../src/utils/ia-ataques-video.js';
import { crearJugada } from './ayuda-vuelos.js';

const gemini = {
  detectado: true, motor: 'gemini-api', confianza: 80, zonaOrigen: 4, zonaDestino: 5, conoDestino: 0,
  tiempoColocacion: 11.2, tiempoGolpeo: 12.25, tiempoImpacto: 12.75
};
const balon = {
  detectado: true, motor: 'vballnet-onnx', confianza: 85, zonaOrigen: 4, zonaDestino: 5, conoDestino: 0,
  tiempoColocacion: 11.31, tiempoGolpeo: 12.43, tiempoImpacto: 13.02, puntoDestino: { u: 0.2, v: 0.3 },
  trayectoria: [{ t: 12.43, u: 0.5, v: 0.4 }], trayectoriaColocacion: [{ t: 11.31, u: 0.4, v: 0.5 }, { t: 12.4, u: 0.5, v: 0.4 }]
};

test('los tiempos salen del balón cuando Gemini y el rastreo ven la misma jugada', () => {
  const r = afinarConBalon(gemini, balon);
  assert.equal(r.tiempoGolpeo, 12.43);
  assert.equal(r.tiempoColocacion, 11.31);
  assert.equal(r.zonaDestino, 5);
  assert.equal(r.confianza, 85);
});

test('si no coinciden en la zona manda el balón solo cuando está seguro', () => {
  assert.equal(afinarConBalon(gemini, { ...balon, zonaDestino: 1 }).zonaDestino, 1);
  const duda = afinarConBalon(gemini, { ...balon, zonaDestino: 1, confianza: 40 });
  assert.equal(duda.zonaDestino, 5);
  assert.equal(duda.confianza, 55);
  assert.equal(duda.tiempoGolpeo, 12.43);
});

test('si Gemini no ve la acción se usa el balón solo con confianza alta', () => {
  const nada = { detectado: false, confianza: 0 };
  assert.equal(afinarConBalon(nada, balon).detectado, true);
  assert.equal(afinarConBalon(nada, { ...balon, confianza: 45 }).detectado, false);
  assert.equal(afinarConBalon(nada, null).detectado, false);
});

test('sin pista calibrada el tiempo se engancha al toque más cercano', () => {
  const j = crearJugada([
    { desde: [5, 10.5, 2.1], hasta: [1.5, 10.2, 2.9], duracion: 1.1 },
    { desde: [1.5, 10.2, 2.9], hasta: [7, 3, 0.4], duracion: 0.55 }
  ], { tInicio: 20 });
  const r = afinarConBalon({ detectado: true, tiempoGolpeo: 21.3, confianza: 80 }, null, [j.balon]);
  assert.ok(Math.abs(r.tiempoGolpeo - j.toques[1]) <= 0.04, `${r.tiempoGolpeo}`);
  assert.equal(toqueMasCercano([j.balon], 25), null);
});

test('la referencia de Gemini usa la recepción cuando la acción es una recepción', () => {
  assert.equal(referenciaDesdeGemini(gemini).tReferencia, 12.25);
  assert.equal(referenciaDesdeGemini(gemini, { esRecepcion: true }).tReferencia, 12.75);
  assert.deepEqual(referenciaDesdeGemini({ detectado: false }, { tReferencia: 9 }), { tReferencia: 9 });
});

test('fpsDeAnalisis respeta el ritmo del vídeo sin pasar de unos 30 por segundo', () => {
  assert.equal(fpsDeAnalisis(25), 25);
  assert.equal(fpsDeAnalisis(50), 25);
  assert.equal(fpsDeAnalisis(60), 30);
  assert.equal(fpsDeAnalisis(29.97), 29.97);
  assert.equal(fpsDeAnalisis(null), 30);
});

test('alinearAFotograma arranca justo antes de un fotograma real', () => {
  const { tiempo, salto } = alinearAFotograma(15.41, 25);
  assert.equal(tiempo, 15.4);
  assert.ok(salto < tiempo && tiempo - salto < 1 / 25);
  assert.deepEqual(alinearAFotograma(0, 30), { tiempo: 0, salto: 0 });
});
