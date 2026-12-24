import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANCHO_PISTA,
  LARGO_PISTA,
  ESQUINAS_POR_DEFECTO,
  generarLadosAlternos,
  normalizarIaConfig,
  validarEsquinas,
  ladoEquipoEnAccion,
  crearTransformacionPista,
  proyectarPunto,
  puntoPistaAZona,
  puntoPistaACono,
  zonaAPuntoPista,
  mallaPistaEnVideo,
  escalaBalonEnImagen,
  esquinasEnTiempo,
  upsertCalibracion,
  eliminarCalibracion,
  puntoPistaAZona6,
  zona6APuntoPista,
  mallaPista6ZonasEnVideo,
  clasificarVelocidadColocacion
} from '../src/utils/ia-pista-geometria.js';

const casiIgual = (a, b, tol = 1e-4) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (tol ${tol})`);

test('homografía es exacta en las 4 esquinas, red y líneas de 3m', () => {
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  assert.ok(tf);
  const esperadas = [
    { x: 0, y: 0 },
    { x: ANCHO_PISTA, y: 0 },
    { x: ANCHO_PISTA, y: LARGO_PISTA },
    { x: 0, y: LARGO_PISTA }
  ];
  ESQUINAS_POR_DEFECTO.forEach((e, i) => {
    const p = proyectarPunto(tf.HVideoAPista, e.u, e.v);
    casiIgual(p.x, esperadas[i].x);
    casiIgual(p.y, esperadas[i].y);
    const inv = proyectarPunto(tf.HPistaAVideo, esperadas[i].x, esperadas[i].y);
    casiIgual(inv.x, e.u);
    casiIgual(inv.y, e.v);
  });

  const redVideo = proyectarPunto(tf.HPistaAVideo, 4.5, 9);
  const redPista = proyectarPunto(tf.HVideoAPista, redVideo.x, redVideo.y);
  casiIgual(redPista.x, 4.5);
  casiIgual(redPista.y, 9);

  for (const y3 of [6, 12]) {
    const pV = proyectarPunto(tf.HPistaAVideo, 2.25, y3);
    const pM = proyectarPunto(tf.HVideoAPista, pV.x, pV.y);
    casiIgual(pM.x, 2.25);
    casiIgual(pM.y, y3);
  }
});

test('validarEsquinas rechaza cuadriláteros cruzados, colineales o minúsculos', () => {
  assert.equal(validarEsquinas(ESQUINAS_POR_DEFECTO).valido, true);
  assert.equal(validarEsquinas([
    { u: 0.2, v: 0.2 }, { u: 0.8, v: 0.8 }, { u: 0.8, v: 0.2 }, { u: 0.2, v: 0.8 }
  ]).valido, false);
  assert.equal(validarEsquinas([
    { u: 0.1, v: 0.1 }, { u: 0.2, v: 0.2 }, { u: 0.3, v: 0.3 }, { u: 0.4, v: 0.4 }
  ]).valido, false);
  assert.equal(validarEsquinas([
    { u: 0.5, v: 0.5 }, { u: 0.51, v: 0.5 }, { u: 0.51, v: 0.51 }, { u: 0.5, v: 0.51 }
  ]).valido, false);
});

test('puntoPistaAZona mapea zonas y subzonas en lado cerca y simetría 180° en lado lejos', () => {
  const z4Propia = puntoPistaAZona(1.5, 10.5, 'cerca');
  assert.equal(z4Propia.mitad, 'propia');
  assert.equal(z4Propia.zona, 4);

  const z5Rival = puntoPistaAZona(7.5, 1.5, 'cerca');
  assert.equal(z5Rival.mitad, 'rival');
  assert.equal(z5Rival.zona, 5);

  const z1Rival = puntoPistaAZona(1.5, 1.5, 'cerca');
  assert.equal(z1Rival.mitad, 'rival');
  assert.equal(z1Rival.zona, 1);

  const z4Lejos = puntoPistaAZona(7.5, 7.5, 'lejos');
  assert.equal(z4Lejos.mitad, 'propia');
  assert.equal(z4Lejos.zona, 4);

  const z1RivalLejos = puntoPistaAZona(7.5, 16.5, 'lejos');
  assert.equal(z1RivalLejos.mitad, 'rival');
  assert.equal(z1RivalLejos.zona, 1);

  const z5RivalLejos = puntoPistaAZona(1.5, 16.5, 'lejos');
  assert.equal(z5RivalLejos.mitad, 'rival');
  assert.equal(z5RivalLejos.zona, 5);

  for (const lado of ['cerca', 'lejos']) {
    for (const mitad of ['propia', 'rival']) {
      for (let z = 1; z <= 9; z++) {
        for (const sub of ['A', 'B', 'C', 'D']) {
          const p = zonaAPuntoPista(z, { mitad, subzona: sub, ladoEquipo: lado });
          const r = puntoPistaAZona(p.x, p.y, lado, { mitadForzada: mitad });
          assert.equal(r.zona, z, `lado=${lado} mitad=${mitad} z=${z} sub=${sub}`);
          assert.equal(r.subzona, sub, `lado=${lado} mitad=${mitad} z=${z} sub=${sub}`);
        }
      }
    }
  }
});

test('alternancia entre sets y cambio de campo en Set 5 al llegar a 8 puntos', () => {
  const alt = generarLadosAlternos('cerca');
  assert.deepEqual(alt, { 1: 'cerca', 2: 'lejos', 3: 'cerca', 4: 'lejos', 5: 'cerca' });

  const cfg = normalizarIaConfig({ ladoSet: alt, cambioSet5: { activo: true, puntoCambio: 8 } });
  assert.equal(ladoEquipoEnAccion(cfg, 1, 0, 0), 'cerca');
  assert.equal(ladoEquipoEnAccion(cfg, 2, 10, 10), 'lejos');
  assert.equal(ladoEquipoEnAccion(cfg, 3, 20, 18), 'cerca');
  assert.equal(ladoEquipoEnAccion(cfg, 4, 5, 12), 'lejos');
  assert.equal(ladoEquipoEnAccion(cfg, 5, 7, 6), 'cerca');
  assert.equal(ladoEquipoEnAccion(cfg, 5, 8, 6), 'lejos');
  assert.equal(ladoEquipoEnAccion(cfg, 5, 5, 8), 'lejos');

  const cfgSinCambio = normalizarIaConfig({ ladoSet: alt, cambioSet5: { activo: false, puntoCambio: 8 } });
  assert.equal(ladoEquipoEnAccion(cfgSinCambio, 5, 12, 10), 'cerca');
});

test('puntoPistaACono asigna conos 1-8 desde zonas 4, 3 y 2', () => {
  const cLineaZ4 = puntoPistaACono(4, 0.8, 1.0, 'cerca');
  assert.equal(cLineaZ4, 2);

  const cDiagZ4 = puntoPistaACono(4, 8.0, 1.2, 'cerca');
  assert.equal(cDiagZ4, 5);

  const cLineaZ2 = puntoPistaACono(2, 8.1, 1.0, 'cerca');
  assert.equal(cLineaZ2, 2);

  const cDiagZ2 = puntoPistaACono(2, 0.9, 1.2, 'cerca');
  assert.equal(cDiagZ2, 5);

  const cCentroZ3 = puntoPistaACono(3, 5.5, 1.2, 'cerca');
  assert.equal(cCentroZ3, 5);
});

test('mallaPistaEnVideo y escalaBalonEnImagen devuelven datos coherentes', () => {
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const malla = mallaPistaEnVideo(tf.HPistaAVideo, 'cerca');
  assert.equal(malla.contorno.length, 4);
  assert.ok(malla.red);
  assert.equal(malla.lineas3m.length, 2);
  assert.equal(malla.rejilla.length, 4);
  assert.equal(malla.etiquetas.length, 18);

  const escLejos = escalaBalonEnImagen(tf.HPistaAVideo, 4.5, 1);
  const escCerca = escalaBalonEnImagen(tf.HPistaAVideo, 4.5, 17);
  assert.ok(escCerca > escLejos);
});

test('calibraciones por tiempo: retrocompatibilidad, selección por segundo, edición y borrado', () => {
  const e2 = [{ u: 0.22, v: 0.30 }, { u: 0.74, v: 0.30 }, { u: 0.90, v: 0.89 }, { u: 0.06, v: 0.89 }];
  const e3 = [{ u: 0.26, v: 0.26 }, { u: 0.78, v: 0.26 }, { u: 0.94, v: 0.86 }, { u: 0.10, v: 0.86 }];

  const retro = normalizarIaConfig({ esquinas: ESQUINAS_POR_DEFECTO });
  assert.equal(retro.calibraciones.length, 1);
  assert.equal(retro.calibraciones[0].desde, 0);
  assert.deepEqual(retro.esquinas, ESQUINAS_POR_DEFECTO);

  let cfg = normalizarIaConfig({});
  cfg = upsertCalibracion(cfg, { desde: 1800, esquinas: e3, etiqueta: 'Set 3' });
  cfg = upsertCalibracion(cfg, { desde: 0, esquinas: ESQUINAS_POR_DEFECTO });
  cfg = upsertCalibracion(cfg, { desde: 600, esquinas: e2 });
  assert.deepEqual(cfg.calibraciones.map((c) => c.desde), [0, 600, 1800]);

  assert.equal(esquinasEnTiempo(cfg, 0).desde, 0);
  assert.equal(esquinasEnTiempo(cfg, 599.9).desde, 0);
  assert.equal(esquinasEnTiempo(cfg, 600).desde, 600);
  assert.equal(esquinasEnTiempo(cfg, 1799).desde, 600);
  assert.equal(esquinasEnTiempo(cfg, 1800).desde, 1800);
  assert.equal(esquinasEnTiempo(cfg, 3000).desde, 1800);

  const editada = upsertCalibracion(cfg, { desde: 900, esquinas: e2, indiceEditar: 1 });
  assert.deepEqual(editada.calibraciones.map((c) => c.desde), [0, 900, 1800]);
  assert.equal(esquinasEnTiempo(editada, 700).desde, 0);
  assert.equal(esquinasEnTiempo(editada, 900).desde, 900);

  const sobrescrita = upsertCalibracion(editada, { desde: 900, esquinas: e3 });
  assert.equal(sobrescrita.calibraciones.length, 3);
  assert.deepEqual(sobrescrita.calibraciones[1].esquinas, e3);

  const sinPrimera = eliminarCalibracion(sobrescrita, 0);
  assert.deepEqual(sinPrimera.calibraciones.map((c) => c.desde), [900, 1800]);
  assert.equal(esquinasEnTiempo(sinPrimera, 10).desde, 900);

  let vacia = eliminarCalibracion(sinPrimera, 0);
  vacia = eliminarCalibracion(vacia, 0);
  assert.equal(vacia.calibraciones.length, 0);
  assert.equal(vacia.esquinas, null);
  assert.equal(esquinasEnTiempo(vacia, 10), null);
});

test('puntoPistaAZona6 y mallaPista6ZonasEnVideo usan solo 6 zonas (1-6) sin zonas del medio', () => {
  for (const lado of ['cerca', 'lejos']) {
    for (const mitad of ['propia', 'rival']) {
      for (let z = 1; z <= 6; z++) {
        const p = zona6APuntoPista(z, { mitad, ladoEquipo: lado });
        const r = puntoPistaAZona6(p.x, p.y, lado, { mitadForzada: mitad });
        assert.equal(r.zona, z, `lado=${lado} mitad=${mitad} z=${z}`);
        assert.ok(r.zona >= 1 && r.zona <= 6);
      }
    }
  }
  const tf = crearTransformacionPista(ESQUINAS_POR_DEFECTO);
  const m6 = mallaPista6ZonasEnVideo(tf.HPistaAVideo, 'cerca');
  assert.equal(m6.etiquetas.length, 12);
  assert.ok(m6.etiquetas.every((e) => e.zona >= 1 && e.zona <= 6));
});

test('clasificarVelocidadColocacion clasifica rápida, media y bola alta según umbrales', () => {
  assert.equal(clasificarVelocidadColocacion(0.65, { umbralRapida: 0.85, umbralAlta: 1.35 }), 'rapida');
  assert.equal(clasificarVelocidadColocacion(1.05, { umbralRapida: 0.85, umbralAlta: 1.35 }), 'media');
  assert.equal(clasificarVelocidadColocacion(1.5, { umbralRapida: 0.85, umbralAlta: 1.35 }), 'alta');
  assert.equal(clasificarVelocidadColocacion(0), '');
});
