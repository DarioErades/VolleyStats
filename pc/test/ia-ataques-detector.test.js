import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESQUINAS_POR_DEFECTO,
  crearTransformacionPista,
  proyectarPunto,
  zonaAPuntoPista
} from '../src/utils/ia-pista-geometria.js';
import { detectarAtaqueEnVentana, detectarAtaqueDesdeBalon, detectarSaqueDesdeBalon, trazasDeBalon } from '../src/utils/ia-ataques-detector.js';
import { crearJugada } from './ayuda-vuelos.js';

function pintarCirculo(buf, ancho, alto, cx, cy, radio, r, g, b) {
  const x0 = Math.max(0, Math.floor(cx - radio - 1));
  const x1 = Math.min(ancho - 1, Math.ceil(cx + radio + 1));
  const y0 = Math.max(0, Math.floor(cy - radio - 1));
  const y1 = Math.min(alto - 1, Math.ceil(cy + radio + 1));
  const r2 = radio * radio;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r2) {
        const i = (y * ancho + x) * 3;
        buf[i] = r;
        buf[i + 1] = g;
        buf[i + 2] = b;
      }
    }
  }
}

function pintarRectangulo(buf, ancho, alto, cx, cy, w, h, r, g, b) {
  const x0 = Math.max(0, Math.floor(cx - w / 2));
  const x1 = Math.min(ancho - 1, Math.ceil(cx + w / 2));
  const y0 = Math.max(0, Math.floor(cy - h / 2));
  const y1 = Math.min(alto - 1, Math.ceil(cy + h / 2));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * ancho + x) * 3;
      buf[i] = r;
      buf[i + 1] = g;
      buf[i + 2] = b;
    }
  }
}

function generarEscenaAtaque({ tf, ancho, alto, fps, nFrames, oriPista, dstPista, frameGolpe, frameImpacto }) {
  const frames = [];
  const pIniV = proyectarPunto(tf.HPistaAVideo, oriPista.x, oriPista.y);
  const pFinV = proyectarPunto(tf.HPistaAVideo, dstPista.x, dstPista.y);
  const pIniPx = { x: pIniV.x * ancho, y: pIniV.y * alto - 14 };
  const pFinPx = { x: pFinV.x * ancho, y: pFinV.y * alto };

  for (let f = 0; f < nFrames; f++) {
    const buf = Buffer.alloc(ancho * alto * 3, 45);
    pintarRectangulo(buf, ancho, alto, ancho * 0.52 + f * 0.35, alto * 0.65, 22, 46, 170, 50, 50);

    if (f >= frameGolpe && f <= frameImpacto) {
      const t = (f - frameGolpe) / (frameImpacto - frameGolpe);
      const bx = pIniPx.x + (pFinPx.x - pIniPx.x) * t;
      const by = pIniPx.y + (pFinPx.y - pIniPx.y) * t - 10 * Math.sin(Math.PI * t);
      pintarCirculo(buf, ancho, alto, bx, by, 2.2, 245, 230, 80);
    } else if (f > frameImpacto && f <= frameImpacto + 10) {
      const t = (f - frameImpacto) / 10;
      const bx = pFinPx.x + (pFinPx.x - pIniPx.x) * 0.25 * t;
      const by = pFinPx.y - 16 * t + 10 * t * t;
      pintarCirculo(buf, ancho, alto, bx, by, 2.2, 245, 230, 80);
    }

    frames.push(buf);
  }
  return frames;
}

test('detecta ataque diagonal Z4 -> Z5 en campo cerca con rebote e ignora jugador distractor', () => {
  const ancho = 240;
  const alto = 135;
  const fps = 25;
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const ori = zonaAPuntoPista(4, { mitad: 'propia', ladoEquipo: 'cerca' });
  const dst = zonaAPuntoPista(5, { mitad: 'rival', ladoEquipo: 'cerca' });

  const frames = generarEscenaAtaque({
    tf, ancho, alto, fps, nFrames: 50, oriPista: ori, dstPista: dst, frameGolpe: 12, frameImpacto: 28
  });

  const res = detectarAtaqueEnVentana(frames, { ancho, alto, fps, tInicio: 10 }, {
    HVideoAPista: tf.HVideoAPista,
    HPistaAVideo: tf.HPistaAVideo,
    ladoEquipo: 'cerca',
    zonaOrigenConocida: 4,
    tReferencia: 10.8
  });

  assert.equal(res.detectado, true);
  assert.ok(res.confianza >= 50, `confianza=${res.confianza}`);
  assert.equal(res.zonaDestino, 5);
  assert.ok(Math.abs(res.tiempoGolpeo - (10 + 12 / fps)) <= 0.2, `golpeo=${res.tiempoGolpeo}`);
  assert.ok(Math.abs(res.tiempoImpacto - (10 + 28 / fps)) <= 0.2, `impacto=${res.tiempoImpacto}`);
});

test('detecta ataque en línea Z4 -> Z1 cuando el equipo está en campo lejos', () => {
  const ancho = 240;
  const alto = 135;
  const fps = 25;
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const ori = zonaAPuntoPista(4, { mitad: 'propia', ladoEquipo: 'lejos' });
  const dst = zonaAPuntoPista(1, { mitad: 'rival', ladoEquipo: 'lejos' });

  const frames = generarEscenaAtaque({
    tf, ancho, alto, fps, nFrames: 50, oriPista: ori, dstPista: dst, frameGolpe: 10, frameImpacto: 26
  });

  const res = detectarAtaqueEnVentana(frames, { ancho, alto, fps, tInicio: 20 }, {
    HVideoAPista: tf.HVideoAPista,
    HPistaAVideo: tf.HPistaAVideo,
    ladoEquipo: 'lejos',
    zonaOrigenConocida: 4,
    tReferencia: 20.7
  });

  assert.equal(res.detectado, true);
  assert.ok(res.confianza >= 50, `confianza=${res.confianza}`);
  assert.equal(res.zonaDestino, 1);
});

test('devuelve detectado=false si no hay balón en movimiento', () => {
  const ancho = 160;
  const alto = 90;
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const frames = Array.from({ length: 15 }, () => Buffer.alloc(ancho * alto * 3, 40));

  const res = detectarAtaqueEnVentana(frames, { ancho, alto, fps: 25, tInicio: 0 }, {
    HVideoAPista: tf.HVideoAPista,
    HPistaAVideo: tf.HPistaAVideo,
    ladoEquipo: 'cerca'
  });

  assert.equal(res.detectado, false);
  assert.equal(res.confianza, 0);
});

test('con retraso al escribir (1.5s tarde) encuentra el ataque real e ignora movimiento posterior', () => {
  const ancho = 240;
  const alto = 135;
  const fps = 30;
  const tInicio = 8.5;
  const nFrames = 125;
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const ori = zonaAPuntoPista(4, { mitad: 'propia', ladoEquipo: 'cerca' });
  const dst = zonaAPuntoPista(5, { mitad: 'rival', ladoEquipo: 'cerca' });

  const frames = [];
  const pIniV = proyectarPunto(tf.HPistaAVideo, ori.x, ori.y);
  const pFinV = proyectarPunto(tf.HPistaAVideo, dst.x, dst.y);
  const pIniPx = { x: pIniV.x * ancho, y: pIniV.y * alto - 14 };
  const pFinPx = { x: pFinV.x * ancho, y: pFinV.y * alto };

  const fGolpe = Math.round((10.6 - tInicio) * fps);
  const fImpacto = Math.round((11.2 - tInicio) * fps);
  const fDistIni = Math.round((12.0 - tInicio) * fps);
  const fDistFin = Math.round((12.6 - tInicio) * fps);

  for (let f = 0; f < nFrames; f++) {
    const buf = Buffer.alloc(ancho * alto * 3, 45);
    if (f >= fGolpe && f <= fImpacto) {
      const t = (f - fGolpe) / (fImpacto - fGolpe);
      const bx = pIniPx.x + (pFinPx.x - pIniPx.x) * t;
      const by = pIniPx.y + (pFinPx.y - pIniPx.y) * t - 8 * Math.sin(Math.PI * t);
      pintarCirculo(buf, ancho, alto, bx, by, 2.2, 245, 230, 80);
    }
    if (f >= fDistIni && f <= fDistFin) {
      const t = (f - fDistIni) / (fDistFin - fDistIni);
      pintarCirculo(buf, ancho, alto, ancho * (0.35 + 0.18 * t), alto * (0.65 - 0.25 * t), 2.2, 230, 230, 230);
    }
    frames.push(buf);
  }

  const res = detectarAtaqueEnVentana(frames, { ancho, alto, fps, tInicio }, {
    HVideoAPista: tf.HVideoAPista,
    HPistaAVideo: tf.HPistaAVideo,
    ladoEquipo: 'cerca',
    zonaOrigenConocida: 4,
    tReferencia: 12.1
  });

  assert.equal(res.detectado, true);
  assert.equal(res.zonaDestino, 5);
  assert.ok(Math.abs(res.tiempoGolpeo - 10.6) <= 0.25, `tiempoGolpeo=${res.tiempoGolpeo}`);
});

const opciones = (jugada, extra) => ({
  HPistaAVideo: jugada.tf.HPistaAVideo,
  relacionAspecto: 16 / 9,
  ...extra
});

test('ataque desde lejos con colocación previa y falso positivo aislado', () => {
  const dst = zonaAPuntoPista(5, { mitad: 'rival', ladoEquipo: 'lejos' });
  const j = crearJugada([
    { desde: [4.2, 7.4, 2.1], hasta: [7.6, 7.7, 2.9], duracion: 1.1 },
    { desde: [7.6, 7.7, 2.9], hasta: [dst.x, dst.y, 0.2], duracion: 0.6 }
  ], { tInicio: 10 });
  j.balon.push({ frame: 58, t: 10 + 58 / 30, visible: true, u: 0.15, v: 0.85, score: 0.95 });

  const res = detectarAtaqueDesdeBalon(j.balon, { fps: 30, tInicio: 10 }, opciones(j, {
    ladoEquipo: 'lejos', zonaOrigenConocida: 4, resultadoAccion: '#', tReferencia: j.toques[1] + 1.5
  }));

  assert.equal(res.detectado, true);
  assert.equal(res.motor, 'vballnet-onnx');
  assert.equal(res.zonaDestino, 5);
  assert.ok(Math.abs(res.tiempoGolpeo - j.toques[1]) <= 0.05, `tiempoGolpeo=${res.tiempoGolpeo} esperado=${j.toques[1]}`);
  assert.ok(Math.abs(res.tiempoColocacion - j.toques[0]) <= 0.05, `tiempoColocacion=${res.tiempoColocacion}`);
  assert.ok(res.confianza >= 65, `confianza=${res.confianza}`);
});

test('ataque desde cerca con hueco de 2 frames en el bloqueo, en zonas y en conos', () => {
  const dst = zonaAPuntoPista(1, { mitad: 'rival', ladoEquipo: 'cerca' });
  const j = crearJugada([
    { desde: [1.4, 10.2, 2.95], hasta: [dst.x, dst.y, 0.4], duracion: 0.6 }
  ], { tInicio: 5, huecos: [6, 7] });
  const base = opciones(j, { ladoEquipo: 'cerca', zonaOrigenConocida: 4, tReferencia: 6.4 });

  const res = detectarAtaqueDesdeBalon(j.balon, { fps: 30, tInicio: 5 }, base);
  assert.equal(res.detectado, true);
  assert.equal(res.zonaDestino, 1);
  assert.ok(res.confianza >= 55, `confianza=${res.confianza}`);

  const conos = detectarAtaqueDesdeBalon(j.balon, { fps: 30, tInicio: 5 }, { ...base, direccionModo: 'conos' });
  assert.equal(conos.zonaDestino, 0);
  assert.ok(conos.conoDestino >= 1 && conos.conoDestino <= 8);
});

test('ataque bloqueado (resultado "/") aunque no cruce a campo rival', () => {
  const j = crearJugada([
    { desde: [3, 10.6, 2.1], hasta: [7.4, 10.3, 2.95], duracion: 1 },
    { desde: [7.4, 10.3, 2.95], hasta: [7.2, 9.1, 2.7], duracion: 0.17 },
    { desde: [7.2, 9.1, 2.7], hasta: [7, 11.5, 0.2], duracion: 0.5 }
  ], { tInicio: 2 });
  const res = detectarAtaqueDesdeBalon(j.balon, { fps: 30, tInicio: 2 }, opciones(j, {
    ladoEquipo: 'cerca', zonaOrigenConocida: 2, resultadoAccion: '/', tReferencia: 4.4
  }));

  assert.equal(res.detectado, true);
  assert.ok(Math.abs(res.tiempoGolpeo - j.toques[1]) <= 0.1, `tiempoGolpeo=${res.tiempoGolpeo} esperado=${j.toques[1]}`);
});

test('detectarSaqueDesdeBalon: saque rival (recepción) de lejos a cerca en 6 zonas', () => {
  const j = crearJugada([
    { desde: [1.5, -0.3, 2.7], hasta: [4.5, 15.5, 0.8], duracion: 1.3 }
  ], { tInicio: 28 });
  const res = detectarSaqueDesdeBalon(j.balon, { fps: 30, tInicio: 28 }, opciones(j, {
    ladoSacador: 'lejos', esRecepcion: true, tReferencia: 31
  }));

  assert.equal(res.detectado, true);
  assert.equal(res.zonaOrigen, 1);
  assert.equal(res.zonaDestino, 6);
  assert.equal(res.subzonaDestino, '');
});

test('sin calibrar o sin balón devuelve detectado=false con motivo', () => {
  assert.match(detectarAtaqueDesdeBalon([], {}, {}).motivo, /calibrar/);
  assert.equal(detectarSaqueDesdeBalon([], {}, { HPistaAVideo: [1, 0, 0, 0, 1, 0, 0, 0, 1] }).tipoResultado, 'saque');
});

test('un balón parado en la banda no tapa al que está en juego', () => {
  const j = crearJugada([
    { desde: [6, 10.5, 2.1], hasta: [1.5, 10.2, 2.9], duracion: 1.2 },
    { desde: [1.5, 10.2, 2.9], hasta: [7, 3, 0.4], duracion: 0.6 }
  ], { tInicio: 10 });
  const parado = { u: 0.83, v: 0.55, score: 0.6 };
  const dets = j.balon.map((p, i) => (i % 3
    ? { ...p, otros: [parado] }
    : { ...p, ...parado, otros: [{ u: p.u, v: p.v, score: 0.5 }] }));
  const trazas = trazasDeBalon(dets, { fps: 30 });
  assert.equal(trazas.length, 1);
  assert.equal(trazas[0].filter((p) => !p.interpolado).length, j.balon.length);
});
