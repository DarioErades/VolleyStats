import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ESQUINAS_POR_DEFECTO,
  crearTransformacionPista
} from '../src/utils/ia-pista-geometria.js';
import {
  guardarConfigGemini,
  leerConfigGemini,
  resumenConfigGemini,
  filtrarModelosGemini,
  construirPromptAtaqueGemini,
  parsearRespuestaGemini,
  parsearRespuestaColocacionGemini,
  parsearRespuestaSaqueGemini,
  parsearRespuestaTiempoGemini,
  fusionarTrayectoriaConBalon
} from '../src/utils/ia-gemini.js';

test('guarda, lee y enmascara la config de Gemini', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-gem-'));
  try {
    const res = guardarConfigGemini(dir, { apiKey: 'AIzaSy1234567890ABCD', modelo: 'gemini-3.8-flash' });
    assert.equal(res.tieneApiKey, true);
    assert.equal(res.apiKeyMask, 'AIza…ABCD');
    assert.equal(res.modelo, 'gemini-3.8-flash');

    const leida = leerConfigGemini(dir);
    assert.equal(leida.apiKey, 'AIzaSy1234567890ABCD');
    assert.equal(leida.modelo, 'gemini-3.8-flash');
    assert.equal(resumenConfigGemini({ apiKey: '' }).tieneApiKey, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('filtrarModelosGemini prioriza modelos Gemini recientes con generateContent', () => {
  const lista = filtrarModelosGemini([
    { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.0-pro', displayName: 'Gemini 3.0 Pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-tts', displayName: 'TTS', supportedGenerationMethods: ['generateContent'] }
  ]);
  assert.deepEqual(lista.map((m) => m.id), ['gemini-3.8-flash', 'gemini-3.0-pro', 'gemini-2.5-flash']);
});

test('construirPromptAtaqueGemini incluye mapa de zonas rival si hay calibración', () => {
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const prompt = construirPromptAtaqueGemini({
    ladoEquipo: 'lejos',
    zonaOrigenConocida: 4,
    resultadoAccion: '#',
    duracion: 5.5,
    tRefRel: 4.5,
    equipoNombre: 'Fabraquer',
    HPistaAVideo: tf.HPistaAVideo
  });

  assert.match(prompt, /campo LEJANO/);
  assert.match(prompt, /zona Z4/);
  assert.match(prompt, /Z1:/);
  assert.match(prompt, /Z5:/);
  assert.match(prompt, /SIN subzona/);
});

test('parsearRespuestaGemini devuelve zona sin subzona y tiempo corregido', () => {
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const res = parsearRespuestaGemini({
    detectado: true,
    segundo_golpeo: 2.8,
    segundo_impacto: 3.4,
    zona_origen: 4,
    zona_destino: 5,
    golpeo_x: 640,
    golpeo_y: 230,
    destino_x: 320,
    destino_y: 720,
    trayectoria_colocacion: [
      { segundo: 1.9, x: 480, y: 360 },
      { segundo: 2.3, x: 560, y: 210 },
      { segundo: 2.8, x: 640, y: 230 }
    ],
    trayectoria_ataque: [
      { segundo: 2.8, x: 640, y: 230 },
      { segundo: 3.1, x: 480, y: 470 },
      { segundo: 3.4, x: 320, y: 720 }
    ],
    confianza: 92,
    motivo: 'Remate Z4 diagonal a Z5'
  }, {
    tInicio: 100,
    duracion: 5.5,
    HVideoAPista: tf.HVideoAPista,
    ladoEquipo: 'lejos',
    zonaOrigenConocida: 4,
    direccionModo: 'zonas'
  });

  assert.equal(res.detectado, true);
  assert.equal(res.motor, 'gemini-api');
  assert.equal(res.zonaOrigen, 4);
  assert.equal(res.zonaDestino, 5);
  assert.equal(res.subzonaDestino, '');
  assert.equal(res.tiempoColocacion, 101.9);
  assert.equal(res.tiempoGolpeo, 102.8);
  assert.equal(res.tiempoImpacto, 103.4);
  assert.equal(res.confianza, 92);
  assert.equal(res.trayectoriaColocacion.length, 3);
  assert.equal(res.trayectoria.length, 3);
});

test('parsearRespuestaGemini corrige puntoDestino en la grada y fusiona rastro real VballNet', () => {
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const res = parsearRespuestaGemini({
    detectado: true,
    segundo_colocacion: 1.8,
    segundo_golpeo: 2.8,
    segundo_impacto: 3.4,
    zona_origen: 4,
    zona_destino: 2,
    golpeo_x: 550,
    golpeo_y: 350,
    destino_x: 350,
    destino_y: 120,
    trayectoria_colocacion: [],
    trayectoria_ataque: [],
    confianza: 80,
    motivo: 'Remate Z4 a Z2'
  }, {
    tInicio: 100,
    duracion: 5.5,
    HVideoAPista: tf.HVideoAPista,
    HPistaAVideo: tf.HPistaAVideo,
    ladoEquipo: 'cerca',
    zonaOrigenConocida: 4,
    resultadoAccion: '+',
    direccionModo: 'zonas'
  });

  assert.equal(res.detectado, true);
  assert.equal(res.zonaDestino, 2);
  assert.ok(res.puntoDestino.v > 0.25, `puntoDestino no debe quedar en la grada: v=${res.puntoDestino.v}`);

  const balonReal = [
    { t: 101.85, u: 0.45, v: 0.40 },
    { t: 102.2, u: 0.50, v: 0.28 },
    { t: 102.5, u: 0.53, v: 0.30 },
    { t: 102.8, u: 0.55, v: 0.35 },
    { t: 103.0, u: 0.48, v: 0.40 },
    { t: 103.2, u: 0.40, v: 0.45 },
    { t: 103.4, u: 0.34, v: 0.50 }
  ];
  const fusion = fusionarTrayectoriaConBalon(res, balonReal);
  assert.ok(fusion.trayectoriaColocacion.length >= 3);
  assert.ok(fusion.trayectoria.length >= 3);
});

test('parsearRespuestaGemini maneja detectado=false', () => {
  const res = parsearRespuestaGemini({ detectado: false, confianza: 10, motivo: 'Sin ataque visible' });
  assert.equal(res.detectado, false);
  assert.equal(res.motor, 'gemini-api');
  assert.match(res.motivo, /Sin ataque/);
});

test('parsearRespuestaColocacionGemini calcula tiempo de vuelo y clasifica velocidad', () => {
  const res = parsearRespuestaColocacionGemini({
    detectado: true,
    segundo_colocacion: 1.5,
    segundo_golpeo: 3.0,
    trayectoria_colocacion: [
      { segundo: 1.5, x: 500, y: 400 },
      { segundo: 2.2, x: 350, y: 180 },
      { segundo: 3.0, x: 220, y: 260 }
    ],
    confianza: 88,
    motivo: 'Bola alta a Z4'
  }, { tInicio: 50, duracion: 5.5, umbralRapida: 0.85, umbralAlta: 1.35 });

  assert.equal(res.detectado, true);
  assert.equal(res.tiempoVuelo, 1.5);
  assert.equal(res.velocidadColocacion, 'alta');
  assert.equal(res.trayectoriaColocacion.length, 3);
  assert.equal(res.tiempoGolpeo, 53);
});

test('parsearRespuestaSaqueGemini usa estrictamente 6 zonas sin zonas del medio ni subzonas', () => {
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const res = parsearRespuestaSaqueGemini({
    detectado: true,
    segundo_golpeo: 2.1,
    segundo_impacto: 3.2,
    zona_origen: 1,
    zona_destino: 8,
    golpeo_x: 780,
    golpeo_y: 860,
    destino_x: 500,
    destino_y: 350,
    trayectoria_saque: [
      { segundo: 2.1, x: 780, y: 860 },
      { segundo: 2.6, x: 640, y: 450 },
      { segundo: 3.2, x: 500, y: 350 }
    ],
    confianza: 90,
    motivo: 'Saque desde Z1 a Z6'
  }, { tInicio: 20, duracion: 5.5, HVideoAPista: tf.HVideoAPista, HPistaAVideo: tf.HPistaAVideo, ladoEquipo: 'cerca' });

  assert.equal(res.detectado, true);
  assert.equal(res.zonaOrigen, 1);
  assert.equal(res.zonaDestino, 6);
  assert.equal(res.subzonaDestino, '');
  assert.equal(res.trayectoria.length, 3);
});

test('parsearRespuestaTiempoGemini corrige el instante de contacto', () => {
  const res = parsearRespuestaTiempoGemini({ detectado: true, segundo_golpeo: 2.45, confianza: 91, motivo: 'Golpeo claro' }, { tInicio: 100, duracion: 5.5 });
  assert.equal(res.detectado, true);
  assert.equal(res.tiempoGolpeo, 102.45);
});
