import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getFfmpegPath } from '../src/utils/ffmpeg-helper.js';
import { llamarGenerateContent } from '../src/utils/ia-gemini.js';
import { analizarVideo } from '../src/utils/estadisticas-video-motor.js';

const sinFfmpeg = spawnSync(getFfmpegPath(), ['-version']).status !== 0;
const respuesta = (datos, finishReason = 'STOP') => new Response(JSON.stringify({
  candidates: [{ finishReason, content: { parts: [{ text: typeof datos === 'string' ? datos : JSON.stringify(datos) }] } }], usageMetadata: { totalTokenCount: 100 }
}));
const errorGemini = (status, details, message = 'error') => new Response(JSON.stringify({ error: { message, details } }), { status });
const punto = (inicio) => ({ inicio, fin: inicio + 5, saca: 'A', gana: 'A', motivo: 'ataque', marcador_a: -1, marcador_b: -1, completo: true, confianza: 90, acciones: [] });

function conFetch(t, responder) {
  const original = globalThis.fetch;
  const peticiones = [];
  globalThis.fetch = async (url, opciones) => {
    const cuerpo = JSON.parse(opciones.body);
    peticiones.push(cuerpo);
    return responder(peticiones.length, cuerpo);
  };
  t.after(() => { globalThis.fetch = original; });
  return peticiones;
}

function prepararVideo(t, segundos) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vs-ev-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const video = path.join(dir, 'partido.mp4');
  const r = spawnSync(getFfmpegPath(), ['-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=320x180:rate=10:duration=${segundos}`, '-c:v', 'libx264', '-preset', 'ultrafast', video]);
  assert.equal(r.status, 0, String(r.stderr));
  return video;
}
const nuevo = (tramos) => ({ deporte: 'pista', nivel: 'rapido', local: { color: 'azul' }, rival: { color: 'rojo' }, tramos: tramos.map(([desde, hasta]) => ({ desde, hasta, estado: 'pendiente' })) });
const comun = { apiKey: 'clave', modelo: 'gemini-3.8-flash' };

test('analiza cada tramo y coloca los puntos en su sitio del vídeo', { skip: sinFfmpeg }, async (t) => {
  const videoPath = prepararVideo(t, 60);
  const analisis = nuevo([[0, 30], [30, 60]]);
  const peticiones = conFetch(t, () => respuesta({ puntos: [punto(10)], fines_de_set: [] }));
  let cambios = 0;
  await analizarVideo({ ...comun, analisis, videoPath, onCambio: () => { cambios++; } });
  assert.deepEqual(analisis.tramos.map((x) => [x.estado, x.puntos[0].inicio]), [['listo', 10], ['listo', 36]]);
  assert.equal(cambios, 2);
  assert.equal(analisis.tokens, 200);
  const [parte] = peticiones[0].contents[0].parts;
  assert.equal(parte.videoMetadata.fps, 2);
  assert.equal(Buffer.from(parte.inlineData.data, 'base64').subarray(4, 8).toString(), 'ftyp');
});

test('al acabarse la cuota del día se guarda lo hecho y luego se sigue por donde iba', { skip: sinFfmpeg }, async (t) => {
  const videoPath = prepararVideo(t, 90);
  const analisis = nuevo([[0, 30], [30, 60], [60, 90]]);
  let agotada = true;
  const peticiones = conFetch(t, (n) => (agotada && n > 1
    ? errorGemini(429, [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }]) : respuesta({ puntos: [punto(5)], fines_de_set: [] })));
  await assert.rejects(analizarVideo({ ...comun, analisis, videoPath }), (err) => err.cuotaDiaria === true);
  assert.equal(analisis.tramos.filter((x) => x.estado === 'listo').length, 1);
  agotada = false;
  const antes = peticiones.length;
  await analizarVideo({ ...comun, analisis, videoPath });
  assert.equal(peticiones.length - antes, 2);
  assert.ok(analisis.tramos.every((x) => x.estado === 'listo'));
});

test('si la respuesta no cabe parte el tramo en dos', { skip: sinFfmpeg }, async (t) => {
  const videoPath = prepararVideo(t, 120);
  const analisis = nuevo([[0, 120]]);
  conFetch(t, (n) => (n === 1 ? respuesta('{"puntos":[', 'MAX_TOKENS') : respuesta({ puntos: [punto(20)], fines_de_set: [] })));
  await analizarVideo({ ...comun, analisis, videoPath });
  assert.deepEqual(analisis.tramos.map((x) => [x.desde, x.hasta, x.puntos[0].inicio]), [[0, 60, 20], [60, 120, 76]]);
});

test('un tramo que falla no tira los demás, y se puede parar', { skip: sinFfmpeg }, async (t) => {
  const videoPath = prepararVideo(t, 60);
  const analisis = nuevo([[0, 30], [30, 60]]);
  conFetch(t, (n) => (n === 1 ? respuesta('', 'SAFETY') : respuesta({ puntos: [], fines_de_set: [] })));
  await analizarVideo({ ...comun, analisis, videoPath });
  assert.deepEqual(analisis.tramos.map((x) => x.estado).sort(), ['error', 'listo']);
  const control = new AbortController();
  control.abort();
  await analizarVideo({ ...comun, analisis, videoPath, signal: control.signal });
  assert.ok(analisis.tramos.some((x) => x.estado === 'error'));
});

test('un modelo que no admite los ajustes de razonamiento se vuelve a probar sin ellos', { skip: sinFfmpeg }, async (t) => {
  const videoPath = prepararVideo(t, 20);
  const analisis = nuevo([[0, 20]]);
  const peticiones = conFetch(t, (n) => (n === 1 ? errorGemini(400, [], 'Thinking level is not supported') : respuesta({ puntos: [], fines_de_set: [] })));
  await analizarVideo({ ...comun, analisis, videoPath });
  assert.equal(peticiones[1].generationConfig.thinkingConfig, undefined);
  assert.equal(analisis.tramos[0].estado, 'listo');
});

test('con la cuota por minuto agotada espera y reintenta', async (t) => {
  conFetch(t, (n) => (n === 1 ? errorGemini(429, [{ retryDelay: '0.1s' }]) : respuesta('OK')));
  const r = await llamarGenerateContent({ ...comun, body: {} });
  assert.equal(r.candidates[0].content.parts[0].text, 'OK');
});
