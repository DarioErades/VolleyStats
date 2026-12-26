import { zonaAPuntoPista, zona6APuntoPista, puntoPistaAZona, puntoPistaAZona6 } from './ia-pista-geometria.js';
import { crearCamara, ajustarVuelos, dividirEnArcos, posicionEnVuelo, proyectar3D, tiempoHastaAltura } from './ia-fisica.js';

export const DEPORTES = {
  pista: { ancho: 9, largo: 18, golpeoAtaque: 2.95, golpeoSaque: 2.7, red: 2.2 },
  playa: { ancho: 8, largo: 16, golpeoAtaque: 2.75, golpeoSaque: 2.6, red: 2.2 }
};

const ALTURA_SUELO = 0.11;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const cuadrado = (x) => x * x;
const redondear = (n) => Math.round(n * 100) / 100;

function evaluar(camara, grupo, vecinos, ctx) {
  const { tipo, dep, lado, resultado, tReferencia, retraso } = ctx;
  const primero = grupo[0];
  const ultimo = grupo[grupo.length - 1];
  const tIni = primero.tIni;
  const tFin = ultimo.tFin;
  const duracion = tFin - tIni;
  const puntos = grupo.flatMap((a) => a.puntos);
  const esSaque = tipo === 'saque';
  if (puntos.length < 4 || duracion < 0.12 || duracion > (esSaque ? 2.4 : 2)) return null;

  const red = dep.largo / 2;
  const signo = lado === 'cerca' ? -1 : 1;
  const aSuelo = resultado === '#' || resultado === '=';
  const bloqueado = resultado === '/';
  const pistas = [
    { t: tIni, eje: 2, valor: esSaque ? dep.golpeoSaque : dep.golpeoAtaque, sigma: esSaque ? 0.5 : 0.35 },
    { t: tIni, eje: 0, valor: dep.ancho / 2, sigma: dep.ancho * 0.45 },
    { t: tIni, eje: 1, valor: red - signo * (esSaque ? red + 0.2 : 1.6), sigma: esSaque ? 1 : 1.7 }
  ];
  const cortado = !ultimo.toqueFin;
  const caida = esSaque ? 0.8 : aSuelo ? ALTURA_SUELO : 0.6;
  if (bloqueado) pistas.push({ t: tFin, eje: 1, valor: red, sigma: 0.8 }, { t: tFin, eje: 2, valor: 2.6, sigma: 0.5 });
  else if (cortado) {
    pistas.push({ t: tFin, eje: 2, valor: caida + 0.4, sigma: 1 });
    if (!esSaque) pistas.push({ t: tFin, eje: 1, valor: red + signo * 3, sigma: 2.2 });
  }
  else if (aSuelo && !esSaque) pistas.push({ t: tFin, eje: 2, valor: 0.3, sigma: 0.4 });
  else pistas.push({ t: tFin, eje: 2, valor: esSaque ? 0.8 : 0.6, sigma: 0.5 });
  if (ctx.origen) {
    pistas.push({ t: tIni, eje: 0, valor: ctx.origen.x, sigma: 1.3 }, { t: tIni, eje: 1, valor: ctx.origen.y, sigma: 1.6 });
  }

  const tramos = [{ tIni, tFin, puntos }];
  if (vecinos.antes) tramos.unshift(vecinos.antes);
  if (vecinos.despues) tramos.push(vecinos.despues);
  const propio = vecinos.antes ? 1 : 0;
  for (const p of pistas) p.tramo = propio;
  if (vecinos.antes) pistas.push({ t: vecinos.antes.tIni, tramo: 0, eje: 2, valor: 1.6, sigma: 0.9 });
  if (vecinos.despues) pistas.push({ t: vecinos.despues.tFin, tramo: tramos.length - 1, eje: 2, valor: 1.5, sigma: 1.3 });
  const vuelos = ajustarVuelos(camara, tramos, { pistas });
  if (!vuelos) return null;
  const vuelo = vuelos[propio];
  const ini = vuelo.p0;
  let fin = posicionEnVuelo(vuelo, tFin);
  let tImpacto = tFin;
  if (cortado && !bloqueado && fin[2] > caida + 0.2) {
    const tCae = tiempoHastaAltura(vuelo, caida, { desde: tFin, maximo: 0.7 });
    if (tCae) { tImpacto = tCae; fin = posicionEnVuelo(vuelo, tCae); }
  }

  const avance = signo * (fin[1] - ini[1]);
  const pasaRed = signo * (fin[1] - red);
  const salePropio = -signo * (ini[1] - red);
  const rapidez = Math.hypot(...vuelo.v0);
  if (rapidez < (esSaque ? 6 : 2) || rapidez > 42) return null;
  if (!bloqueado && (avance < 1 || pasaRed < 0.2)) return null;
  if (salePropio < -1 || Math.abs(ini[0] - dep.ancho / 2) > dep.ancho / 2 + 2.5) return null;

  let coste = 0;
  for (const p of pistas) {
    if (p.tramo !== propio) continue;
    const X = p.t === tIni ? ini : posicionEnVuelo(vuelo, p.t);
    coste += cuadrado((X[p.eje] - p.valor) / p.sigma);
  }
  coste += cuadrado(vuelo.error / 0.0035);
  if (!bloqueado) {
    const tRed = tIni + (tImpacto - tIni) * clamp((red - ini[1]) / ((fin[1] - ini[1]) || 1), 0, 1);
    const zRed = posicionEnVuelo(vuelo, tRed)[2];
    if (zRed < dep.red) coste += cuadrado((dep.red - zRed) / 0.25);
  }
  const fueraX = Math.max(0, -fin[0], fin[0] - dep.ancho);
  const fueraY = Math.max(0, -fin[1], fin[1] - dep.largo);
  coste += cuadrado(Math.hypot(fueraX, fueraY) / (resultado === '=' ? 2.5 : 0.8));
  if (bloqueado) coste += cuadrado(Math.max(0, duracion - 0.3) / 0.15);
  if (!esSaque && rapidez < 8) coste += cuadrado((8 - rapidez) / 3);
  if (tReferencia > 0) {
    const tToque = ctx.esRecepcion ? tFin : tIni;
    coste += cuadrado((tReferencia - tToque - retraso.media) / retraso.sigma);
  }
  coste += primero.toqueIni ? 0 : 2.5;
  coste += ultimo.toqueFin ? 0 : 1;
  coste += (grupo.length - 1) * 1.5;
  coste -= Math.min(puntos.length, 24) * 0.12;

  return { vuelo, ini, fin, tIni, tFin, tImpacto, puntos, coste, grupo, rapidez };
}

function calcularConfianza(c, segundo, zonaDe) {
  const s = c.vuelo.incertidumbre(c.tImpacto);
  let dentro = 0;
  let total = 0;
  const zona = zonaDe(c.fin[0], c.fin[1]);
  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      const w = Math.exp(-(i * i + j * j) / 2);
      total += w;
      if (zonaDe(c.fin[0] + i * Math.max(0.25, s[0]), c.fin[1] + j * Math.max(0.25, s[1])) === zona) dentro += w;
    }
  }
  const claridad = segundo ? 1 / (1 + Math.exp(-(segundo.coste - c.coste) / 2)) : 1;
  const encaje = Math.exp(-Math.max(0, c.coste - 2) / 14);
  return Math.round(clamp(100 * (0.25 + 0.75 * (dentro / total)) * claridad * encaje, 1, 99));
}

function retrasarInicio(arco, espera) {
  const puntos = arco.puntos.filter((p) => p.t >= arco.tIni + espera);
  return puntos.length ? { ...arco, puntos, tIni: puntos[0].t } : arco;
}

function adelantarInicio(arco, antes, espera) {
  const previos = antes.puntos.filter((p) => p.t >= arco.tIni - espera && p.t < arco.puntos[0].t);
  return previos.length ? { ...arco, puntos: [...previos, ...arco.puntos], tIni: previos[0].t } : arco;
}

function recortarFinal(arco, espera) {
  const limite = arco.tFin - espera;
  const puntos = arco.puntos.filter((p) => p.t <= limite);
  return puntos.length >= 4 ? { ...arco, puntos, tFin: limite } : arco;
}

function recortarArco(arco, duracion) {
  const puntos = arco.puntos.filter((p) => p.t <= arco.tIni + duracion);
  return { ...arco, puntos, tFin: puntos.length ? puntos[puntos.length - 1].t : arco.tIni, toqueFin: false };
}

const aTrazo = (puntos) => puntos.map((p) => ({ t: redondear(p.t), u: p.u, v: p.v }));

export function detectarVuelo(trazas, {
  tipo = 'ataque',
  HPistaAVideo,
  relacionAspecto,
  deporte = 'pista',
  lado = 'cerca',
  esRecepcion = false,
  zonaOrigenConocida = 0,
  resultado = '+',
  tReferencia = 0,
  retraso = null
}) {
  const dep = DEPORTES[deporte] || DEPORTES.pista;
  const camara = crearCamara(HPistaAVideo, { relacionAspecto, ancho: dep.ancho, largo: dep.largo });
  if (!camara) return null;
  const ex = 9 / dep.ancho;
  const ey = 18 / dep.largo;
  const zonaBase = Number(zonaOrigenConocida) || 0;
  const pOrigen = tipo === 'ataque' && zonaBase
    ? zonaAPuntoPista(zonaBase, { mitad: 'propia', ladoEquipo: lado })
    : null;
  const ctx = {
    tipo, dep, lado, resultado, esRecepcion,
    tReferencia: Number(tReferencia) || 0,
    retraso: retraso || { media: 1.4, sigma: 1.3 },
    origen: pOrigen ? { x: pOrigen.x / ex, y: pOrigen.y / ey } : null
  };

  const candidatos = [];
  for (const traza of trazas) {
    const arcos = dividirEnArcos(traza);
    for (let i = 0; i < arcos.length; i++) {
      for (let j = i; j < Math.min(arcos.length, i + 4); j++) {
        const antes = i > 0 && arcos[i].toqueIni ? arcos[i - 1] : null;
        const despues = arcos[j].toqueFin ? arcos[j + 1] : null;
        const c = evaluar(camara, arcos.slice(i, j + 1), { antes, despues }, ctx);
        if (c) candidatos.push({ ...c, anterior: antes });
        if (antes) {
          const pronto = evaluar(camara, [adelantarInicio(arcos[i], antes, 0.07), ...arcos.slice(i + 1, j + 1)], { antes: recortarFinal(antes, 0.07), despues }, ctx);
          if (pronto) candidatos.push({ ...pronto, coste: pronto.coste + 1, anterior: antes });
        }
        if (j === i) continue;
        const tarde = evaluar(camara, [retrasarInicio(arcos[i], 0.07), ...arcos.slice(i + 1, j + 1)], { antes, despues }, ctx);
        if (tarde) candidatos.push({ ...tarde, anterior: antes });
      }
      if (resultado === '/') {
        const antes = i > 0 && arcos[i].toqueIni ? arcos[i - 1] : null;
        const c = evaluar(camara, [recortarArco(arcos[i], 0.22)], { antes, despues: null }, ctx);
        if (c) candidatos.push({ ...c, anterior: antes });
      }
    }
  }
  if (!candidatos.length) return null;
  candidatos.sort((a, b) => a.coste - b.coste);
  const mejor = candidatos[0];
  const segundo = candidatos.find((c) => Math.abs(c.tIni - mejor.tIni) > 0.15);

  const zonaFn = tipo === 'saque' ? puntoPistaAZona6 : puntoPistaAZona;
  const zonaDe = (mitad) => (x, y) => zonaFn(x * ex, y * ey, lado, { mitadForzada: mitad }).zona;
  const destino = zonaFn(mejor.fin[0] * ex, mejor.fin[1] * ey, lado, { mitadForzada: 'rival' });
  const suelo = (X) => {
    const p = proyectar3D(camara, [X[0], X[1], 0]);
    return p ? { u: p.u, v: p.v } : null;
  };
  const enAire = (X) => {
    const p = proyectar3D(camara, X);
    return p ? { u: p.u, v: p.v } : null;
  };

  return {
    confianza: calcularConfianza(mejor, segundo, zonaDe('rival')),
    coste: mejor.coste,
    zonaOrigen: zonaDe('propia')(mejor.ini[0], mejor.ini[1]),
    zonaDestino: destino.zona,
    fueraDePista: destino.fueraDePista,
    origenPista: { x: mejor.ini[0] * ex, y: mejor.ini[1] * ey },
    destinoPista: { x: mejor.fin[0] * ex, y: mejor.fin[1] * ey },
    alturaGolpeo: redondear(mejor.ini[2]),
    velocidadKmh: Math.round(mejor.rapidez * 3.6),
    tiempoGolpeo: redondear(mejor.tIni),
    tiempoImpacto: redondear(mejor.tImpacto),
    puntoOrigen: suelo(mejor.ini),
    puntoGolpeo: enAire(mejor.ini),
    puntoDestino: suelo(mejor.fin),
    trayectoria: aTrazo(mejor.puntos),
    trayectoriaColocacion: mejor.anterior ? aTrazo(mejor.anterior.puntos) : [],
    tiempoColocacion: mejor.anterior ? redondear(mejor.anterior.tIni) : 0
  };
}
