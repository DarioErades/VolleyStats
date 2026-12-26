import test from 'node:test';
import assert from 'node:assert/strict';
import { decodificarSalidaVballNet, combinarDeteccionesEnsemble } from '../src/utils/ia-modelo-onnx.js';

function ponerPicoGauss(data, offset, w, h, cx, cy, amp = 0.92, sigma = 1.6) {
  const x0 = Math.max(0, Math.floor(cx - 5));
  const x1 = Math.min(w - 1, Math.ceil(cx + 5));
  const y0 = Math.max(0, Math.floor(cy - 5));
  const y1 = Math.min(h - 1, Math.ceil(cy + 5));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      data[offset + y * w + x] = amp * Math.exp(-d2 / (2 * sigma * sigma));
    }
  }
}

test('decodifica heatmap 2 planos (VballNetV4c) con centroide y radio', () => {
  const seq = 9;
  const w = 128;
  const h = 72;
  const area = w * h;
  const data = new Float32Array(seq * 2 * area);

  ponerPicoGauss(data, 0 * area, w, h, 82, 18, 0.95);
  data[(seq + 0) * area + 18 * w + 82] = 0.018;

  ponerPicoGauss(data, 3 * area, w, h, 40, 50, 0.80);
  data[(seq + 3) * area + 50 * w + 40] = 0.025;

  const preds = decodificarSalidaVballNet(data, [1, seq * 2, h, w], { seq, umbral: 0.4 });
  assert.equal(preds.length, seq);

  assert.equal(preds[0].visible, true);
  assert.ok(Math.abs(preds[0].u - 82.5 / w) < 0.01, `u=${preds[0].u}`);
  assert.ok(Math.abs(preds[0].v - 18.5 / h) < 0.015, `v=${preds[0].v}`);
  assert.ok(preds[0].score > 0.9);
  assert.ok(Math.abs(preds[0].radioNorm - 0.018) < 1e-4);

  assert.equal(preds[1].visible, false);
  assert.equal(preds[3].visible, true);
  assert.ok(Math.abs(preds[3].radioNorm - 0.025) < 1e-4);
});

test('decodifica heatmap 1 plano sin radio', () => {
  const seq = 3;
  const w = 128;
  const h = 72;
  const area = w * h;
  const data = new Float32Array(seq * area);
  ponerPicoGauss(data, 1 * area, w, h, 64, 36, 0.72);

  const preds = decodificarSalidaVballNet(data, [1, seq, h, w], { seq, umbral: 0.4 });
  assert.equal(preds.length, seq);
  assert.equal(preds[0].visible, false);
  assert.equal(preds[1].visible, true);
  assert.equal(preds[1].radioNorm, 0);
  assert.ok(Math.abs(preds[1].u - 64.5 / w) < 0.01);
});

test('decodifica salida grid de 4 planos (VballNetGridV2b)', () => {
  const seq = 2;
  const rows = 27;
  const cols = 48;
  const gridArea = rows * cols;
  const data = new Float32Array(seq * 4 * gridArea);

  const base0 = 0;
  const cell = 10 * cols + 20;
  data[base0 + cell] = 0.88;
  data[base0 + gridArea + cell] = 0.5;
  data[base0 + 2 * gridArea + cell] = 0.25;
  data[base0 + 3 * gridArea + cell] = 0.021;

  const preds = decodificarSalidaVballNet(data, [1, seq * 4, rows, cols], { seq, umbral: 0.4 });
  assert.equal(preds.length, seq);
  assert.equal(preds[0].visible, true);
  assert.ok(Math.abs(preds[0].u - 20.5 / cols) < 1e-4);
  assert.ok(Math.abs(preds[0].v - 10.25 / rows) < 1e-4);
  assert.ok(Math.abs(preds[0].radioNorm - 0.021) < 1e-4);
  assert.equal(preds[1].visible, false);
});

test('combinarDeteccionesEnsemble refuerza consenso y recupera detecciones únicas fuertes', () => {
  const detsA = [
    { frame: 0, t: 0, visible: true, u: 0.50, v: 0.30, score: 0.70, radioNorm: 0.015 },
    { frame: 1, t: 0.03, visible: false, u: 0, v: 0, score: 0.1, radioNorm: 0 },
    { frame: 2, t: 0.06, visible: true, u: 0.10, v: 0.10, score: 0.30, radioNorm: 0 }
  ];
  const detsB = [
    { frame: 0, t: 0, visible: true, u: 0.51, v: 0.31, score: 0.75, radioNorm: 0 },
    { frame: 1, t: 0.03, visible: true, u: 0.54, v: 0.34, score: 0.65, radioNorm: 0 },
    { frame: 2, t: 0.06, visible: false, u: 0, v: 0, score: 0.05, radioNorm: 0 }
  ];
  const out = combinarDeteccionesEnsemble(detsA, detsB);
  assert.equal(out[0].visible, true);
  assert.equal(out[0].consenso, true);
  assert.ok(out[0].score > 0.85);
  assert.equal(out[1].visible, true);
  assert.equal(out[1].consenso, false);
  assert.equal(out[2].visible, false);
});

test('guarda también los otros picos del mapa, del más claro al menos', () => {
  const w = 128;
  const h = 72;
  const data = new Float32Array(w * h);
  ponerPicoGauss(data, 0, w, h, 30, 20, 0.7);
  ponerPicoGauss(data, 0, w, h, 100, 50, 0.9);
  const [p] = decodificarSalidaVballNet(data, [1, 1, h, w], { seq: 1, umbral: 0.4 });
  assert.ok(Math.abs(p.u - 100.5 / w) < 0.01);
  assert.equal(p.otros.length, 1);
  assert.ok(Math.abs(p.otros[0].u - 30.5 / w) < 0.01);
});
