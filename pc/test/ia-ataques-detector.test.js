import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESQUINAS_POR_DEFECTO,
  crearTransformacionPista,
  proyectarPunto,
  zonaAPuntoPista
} from '../src/utils/ia-pista-geometria.js';
import { detectarAtaqueEnVentana } from '../src/utils/ia-ataques-detector.js';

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
