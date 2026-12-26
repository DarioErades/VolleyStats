import { crearCamara, proyectar3D } from '../src/utils/ia-fisica.js';
import { crearTransformacionPista } from '../src/utils/ia-pista-geometria.js';

export const ESQUINAS_GRADA = [
  { u: 0.36, v: 0.58 },
  { u: 0.58, v: 0.58 },
  { u: 0.88, v: 0.86 },
  { u: 0.1, v: 0.87 }
];

const G = 9.81;
const ROZAMIENTO = 0.036;

function lanzar(desde, hasta, duracion) {
  const paso = 0.002;
  const simular = (v0, guardar) => {
    let p = [...desde];
    let v = [...v0];
    const puntos = [[...p]];
    for (let t = 0; t < duracion - 1e-9; t += paso) {
      const rapidez = Math.hypot(...v);
      const a = [-ROZAMIENTO * rapidez * v[0], -ROZAMIENTO * rapidez * v[1], -G - ROZAMIENTO * rapidez * v[2]];
      p = p.map((x, i) => x + v[i] * paso + 0.5 * a[i] * paso * paso);
      v = v.map((x, i) => x + a[i] * paso);
      if (guardar) puntos.push([...p]);
    }
    return guardar ? puntos : p;
  };
  let v0 = desde.map((x, i) => (hasta[i] - x) / duracion);
  v0[2] += 0.5 * G * duracion;
  for (let i = 0; i < 25; i++) {
    const fin = simular(v0, false);
    v0 = v0.map((v, k) => v + (hasta[k] - fin[k]) / duracion);
  }
  const puntos = simular(v0, true);
  return (t) => puntos[Math.min(puntos.length - 1, Math.max(0, Math.round(t / paso)))];
}

export function crearJugada(tramos, { tInicio = 0, fps = 30, ancho = 9, largo = 18, huecos = [], esquinas = ESQUINAS_GRADA } = {}) {
  const tf = crearTransformacionPista(esquinas);
  const camara = crearCamara(tf.HPistaAVideo, { relacionAspecto: 16 / 9, ancho, largo });
  let acumulado = 0;
  const vuelos = tramos.map((tramo) => {
    const vuelo = { ini: acumulado, fin: acumulado + tramo.duracion, pos: lanzar(tramo.desde, tramo.hasta, tramo.duracion) };
    acumulado = vuelo.fin;
    return vuelo;
  });
  const balon = [];
  for (let f = 0; f / fps <= acumulado + 1e-9; f++) {
    if (huecos.includes(f)) continue;
    const t = f / fps;
    const vuelo = vuelos.find((v) => t <= v.fin + 1e-9);
    const p = proyectar3D(camara, vuelo.pos(t - vuelo.ini));
    balon.push({ frame: f, t: tInicio + t, visible: true, u: p.u, v: p.v, score: 0.9 });
  }
  return { tf, balon, toques: vuelos.map((v) => tInicio + v.ini), fin: tInicio + acumulado };
}
