import {
  REJILLA_ZONAS_PROPIA,
  REJILLA_ZONAS_RIVAL,
  CUADRANTES_SUBZONA_PROPIA,
  CUADRANTES_SUBZONA_RIVAL
} from './mapas-zonas-pista.js';

export const ANCHO_PISTA = 9;
export const LARGO_PISTA = 18;
export const Y_RED = 9;

export const ESQUINAS_POR_DEFECTO = [
  { u: 0.24, v: 0.28 },
  { u: 0.76, v: 0.28 },
  { u: 0.92, v: 0.88 },
  { u: 0.08, v: 0.88 }
];

const DESTINO_CONO_IZQ = {
  1: { x: 0.28, y: 1.65 }, 2: { x: 0.28, y: 0.35 }, 3: { x: 0.95, y: 0.35 }, 4: { x: 1.55, y: 0.4 },
  5: { x: 2.68, y: 0.4 }, 6: { x: 2.65, y: 1.35 }, 7: { x: 2.65, y: 2.35 }, 8: { x: 2.1, y: 2.55 }
};
const DESTINO_CONO_CENTRO = {
  1: { x: 0.3, y: 2.2 }, 2: { x: 0.35, y: 1.3 }, 3: { x: 0.45, y: 0.4 }, 4: { x: 1.15, y: 0.4 },
  5: { x: 1.85, y: 0.4 }, 6: { x: 2.55, y: 0.4 }, 7: { x: 2.65, y: 1.3 }, 8: { x: 2.7, y: 2.2 }
};

const POS_ZONA_LOCAL = {
  4: { col: 0, fila: 0 }, 3: { col: 1, fila: 0 }, 2: { col: 2, fila: 0 },
  7: { col: 0, fila: 1 }, 8: { col: 1, fila: 1 }, 9: { col: 2, fila: 1 },
  5: { col: 0, fila: 2 }, 6: { col: 1, fila: 2 }, 1: { col: 2, fila: 2 }
};

const OFFSET_SUBZONA = {
  D: { dx: -0.25, dyRed: 0.25 },
  A: { dx: 0.25, dyRed: 0.25 },
  C: { dx: -0.25, dyRed: -0.25 },
  B: { dx: 0.25, dyRed: -0.25 }
};

const ESQUINAS_PISTA_METROS = [
  { x: 0, y: 0 },
  { x: ANCHO_PISTA, y: 0 },
  { x: ANCHO_PISTA, y: LARGO_PISTA },
  { x: 0, y: LARGO_PISTA }
];

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function generarLadosAlternos(ladoSet1 = 'cerca') {
  const a = ladoSet1 === 'lejos' ? 'lejos' : 'cerca';
  const b = a === 'cerca' ? 'lejos' : 'cerca';
  return { 1: a, 2: b, 3: a, 4: b, 5: a };
}

export function normalizarIaConfig(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw || '{}');
    } catch {
      obj = {};
    }
  }
  if (!obj || typeof obj !== 'object') obj = {};

  const alternos = generarLadosAlternos(obj.ladoSet?.[1] === 'lejos' ? 'lejos' : 'cerca');
  const ladoSet = {};
  for (let s = 1; s <= 5; s++) {
    const val = obj.ladoSet?.[s];
    ladoSet[s] = val === 'lejos' || val === 'cerca' ? val : alternos[s];
  }

  const puntoCambioRaw = Number(obj.cambioSet5?.puntoCambio);
  const cambioSet5 = {
    activo: obj.cambioSet5?.activo !== false,
    puntoCambio: Number.isFinite(puntoCambioRaw) && puntoCambioRaw >= 1 && puntoCambioRaw <= 14 ? Math.round(puntoCambioRaw) : 8
  };

  const calibracionesRaw = [];
  if (Array.isArray(obj.calibraciones)) {
    for (const c of obj.calibraciones) {
      if (!c || !Array.isArray(c.esquinas) || c.esquinas.length !== 4) continue;
      const limpias = c.esquinas.map((p) => ({ u: Number(p?.u), v: Number(p?.v) }));
      if (!validarEsquinas(limpias).valido) continue;
      const desde = Math.max(0, Math.round((Number(c.desde) || 0) * 100) / 100);
      const etiqueta = String(c.etiqueta || '').trim().slice(0, 40);
      calibracionesRaw.push({ desde, esquinas: limpias, etiqueta });
    }
  }

  calibracionesRaw.sort((a, b) => a.desde - b.desde);
  const calibraciones = [];
  for (const c of calibracionesRaw) {
    const ultima = calibraciones[calibraciones.length - 1];
    if (ultima && Math.abs(ultima.desde - c.desde) < 0.05) {
      calibraciones[calibraciones.length - 1] = c;
    } else {
      calibraciones.push(c);
    }
  }

  if (!calibraciones.length && Array.isArray(obj.esquinas) && obj.esquinas.length === 4) {
    const limpias = obj.esquinas.map((p) => ({ u: Number(p?.u), v: Number(p?.v) }));
    if (validarEsquinas(limpias).valido) {
      calibraciones.push({ desde: 0, esquinas: limpias, etiqueta: '' });
    }
  }

  return {
    esquinas: calibraciones[0]?.esquinas || null,
    calibraciones,
    ladoSet,
    cambioSet5,
    mostrarMalla: Boolean(obj.mostrarMalla)
  };
}

export function esquinasEnTiempo(iaConfig, tiempo = 0) {
  const cfg = normalizarIaConfig(iaConfig);
  if (!cfg.calibraciones.length) return null;
  const t = Math.max(0, Number(tiempo) || 0);
  let indice = 0;
  for (let i = 0; i < cfg.calibraciones.length; i++) {
    if (cfg.calibraciones[i].desde <= t + 0.05) indice = i;
    else break;
  }
  const c = cfg.calibraciones[indice];
  return { indice, desde: c.desde, esquinas: c.esquinas, etiqueta: c.etiqueta };
}

export function upsertCalibracion(iaConfig, { desde = 0, esquinas, etiqueta = '', indiceEditar = null } = {}) {
  const limpias = Array.isArray(esquinas) ? esquinas.map((p) => ({ u: Number(p?.u), v: Number(p?.v) })) : [];
  const val = validarEsquinas(limpias);
  if (!val.valido) throw new Error(val.error);
  const cfg = normalizarIaConfig(iaConfig);
  const t = Math.max(0, Math.round((Number(desde) || 0) * 100) / 100);
  const etq = String(etiqueta || '').trim().slice(0, 40);
  const lista = cfg.calibraciones.map((c) => ({ ...c, esquinas: c.esquinas.map((p) => ({ ...p })) }));
  if (Number.isInteger(indiceEditar) && indiceEditar >= 0 && indiceEditar < lista.length) {
    lista[indiceEditar] = { desde: t, esquinas: limpias, etiqueta: etq };
  } else {
    const posMismo = lista.findIndex((c) => Math.abs(c.desde - t) < 0.05);
    if (posMismo >= 0) lista[posMismo] = { desde: t, esquinas: limpias, etiqueta: etq };
    else lista.push({ desde: t, esquinas: limpias, etiqueta: etq });
  }
  return normalizarIaConfig({ ...cfg, calibraciones: lista, esquinas: null });
}

export function eliminarCalibracion(iaConfig, indice) {
  const cfg = normalizarIaConfig(iaConfig);
  const lista = cfg.calibraciones.filter((_, i) => i !== Number(indice));
  return normalizarIaConfig({ ...cfg, calibraciones: lista, esquinas: null });
}

function productoCruz(a, b, c) {
  return (b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u);
}

export function validarEsquinas(esquinas) {
  if (!Array.isArray(esquinas) || esquinas.length !== 4) {
    return { valido: false, error: 'Se necesitan exactamente 4 esquinas' };
  }
  for (const p of esquinas) {
    if (!p || !Number.isFinite(Number(p.u)) || !Number.isFinite(Number(p.v))) {
      return { valido: false, error: 'Coordenadas de esquina no válidas' };
    }
    if (p.u < 0 || p.u > 1 || p.v < 0 || p.v > 1) {
      return { valido: false, error: 'Las esquinas deben estar dentro del fotograma' };
    }
  }
  let signo = 0;
  for (let i = 0; i < 4; i++) {
    const c = productoCruz(esquinas[i], esquinas[(i + 1) % 4], esquinas[(i + 2) % 4]);
    if (Math.abs(c) < 1e-6) return { valido: false, error: 'Las esquinas no pueden estar alineadas' };
    const s = Math.sign(c);
    if (signo === 0) signo = s;
    else if (s !== signo) return { valido: false, error: 'El cuadrilátero debe ser convexo y no cruzarse' };
  }
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const a = esquinas[i];
    const b = esquinas[(i + 1) % 4];
    area += a.u * b.v - b.u * a.v;
  }
  area = Math.abs(area) / 2;
  if (area <= 0.005) return { valido: false, error: 'El área de la pista calibrada es demasiado pequeña' };
  return { valido: true, area };
}

export function ladoEquipoEnAccion(iaConfig, setNumero, marcadorPreLocal = 0, marcadorPreRival = 0) {
  const cfg = normalizarIaConfig(iaConfig);
  const s = Math.max(1, Number(setNumero) || 1);
  let lado = cfg.ladoSet[s];
  if (lado !== 'cerca' && lado !== 'lejos') {
    const base = cfg.ladoSet[1] === 'lejos' ? 'lejos' : 'cerca';
    lado = s % 2 === 1 ? base : (base === 'cerca' ? 'lejos' : 'cerca');
  }
  if (s === 5 && cfg.cambioSet5.activo) {
    const maxPts = Math.max(Number(marcadorPreLocal) || 0, Number(marcadorPreRival) || 0);
    if (maxPts >= cfg.cambioSet5.puntoCambio) {
      lado = lado === 'cerca' ? 'lejos' : 'cerca';
    }
  }
  return lado;
}

function resolverSistema8x8(A, b) {
  const n = 8;
  const M = A.map((fila, i) => [...fila, b[i]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let f = col + 1; f < n; f++) {
      if (Math.abs(M[f][col]) > Math.abs(M[piv][col])) piv = f;
    }
    if (Math.abs(M[piv][col]) < 1e-12) return null;
    if (piv !== col) [M[col], M[piv]] = [M[piv], M[col]];
    const diag = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let f = 0; f < n; f++) {
      if (f === col) continue;
      const factor = M[f][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) M[f][j] -= factor * M[col][j];
    }
  }
  return M.map((fila) => fila[n]);
}

export function calcularHomografia(origen4, destino4) {
  if (!Array.isArray(origen4) || origen4.length !== 4 || !Array.isArray(destino4) || destino4.length !== 4) {
    return null;
  }
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const x = Number(origen4[i].x ?? origen4[i].u);
    const y = Number(origen4[i].y ?? origen4[i].v);
    const X = Number(destino4[i].x ?? destino4[i].u);
    const Y = Number(destino4[i].y ?? destino4[i].v);
    if (![x, y, X, Y].every(Number.isFinite)) return null;
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]);
    b.push(Y);
  }
  const h = resolverSistema8x8(A, b);
  if (!h) return null;
  return [...h, 1];
}

export function invertirMatriz3x3(H) {
  if (!Array.isArray(H) || H.length !== 9) return null;
  const [a, b, c, d, e, f, g, h, i] = H;
  const c00 = e * i - f * h;
  const c01 = -(d * i - f * g);
  const c02 = d * h - e * g;
  const c10 = -(b * i - c * h);
  const c11 = a * i - c * g;
  const c12 = -(a * h - b * g);
  const c20 = b * f - c * e;
  const c21 = -(a * f - c * d);
  const c22 = a * e - b * d;
  const det = a * c00 + b * c01 + c * c02;
  if (Math.abs(det) < 1e-12) return null;
  const inv = [
    c00 / det, c10 / det, c20 / det,
    c01 / det, c11 / det, c21 / det,
    c02 / det, c12 / det, c22 / det
  ];
  const esc = Math.abs(inv[8]) > 1e-9 ? inv[8] : 1;
  return inv.map((v) => v / esc);
}

export function proyectarPunto(H, x, y) {
  if (!Array.isArray(H) || H.length !== 9) return null;
  const w = H[6] * x + H[7] * y + H[8];
  if (Math.abs(w) < 1e-9) return null;
  return {
    x: (H[0] * x + H[1] * y + H[2]) / w,
    y: (H[3] * x + H[4] * y + H[5]) / w
  };
}

export function crearTransformacionPista(esquinas) {
  const val = validarEsquinas(esquinas);
  if (!val.valido) return null;
  const HVideoAPista = calcularHomografia(esquinas, ESQUINAS_PISTA_METROS);
  if (!HVideoAPista) return null;
  const HPistaAVideo = invertirMatriz3x3(HVideoAPista);
  if (!HPistaAVideo) return null;
  return { HVideoAPista, HPistaAVideo };
}

export function orientarACampoPropioAbajo(X, Y, ladoEquipo = 'cerca') {
  if (ladoEquipo === 'lejos') return { x: ANCHO_PISTA - X, y: LARGO_PISTA - Y };
  return { x: X, y: Y };
}

export function puntoPistaAZona(X, Y, ladoEquipo = 'cerca', { mitadForzada = null } = {}) {
  const { x, y } = orientarACampoPropioAbajo(X, Y, ladoEquipo);
  const fueraX = x < 0 ? -x : (x > ANCHO_PISTA ? x - ANCHO_PISTA : 0);
  const fueraY = y < 0 ? -y : (y > LARGO_PISTA ? y - LARGO_PISTA : 0);
  const fueraDePista = fueraX > 0 || fueraY > 0;
  const margenFuera = Math.hypot(fueraX, fueraY);
  const mitad = mitadForzada === 'rival' || mitadForzada === 'propia'
    ? mitadForzada
    : (y < Y_RED ? 'rival' : 'propia');

  const cx = clamp(x, 0, ANCHO_PISTA - 1e-4);
  if (mitad === 'propia') {
    const cy = clamp(y - Y_RED, 0, 9 - 1e-4);
    const col = Math.floor(cx / 3);
    const fila = Math.floor(cy / 3);
    const subCol = (cx % 3) < 1.5 ? 0 : 1;
    const subFila = (cy % 3) < 1.5 ? 0 : 1;
    return {
      mitad,
      zona: REJILLA_ZONAS_PROPIA[fila][col],
      subzona: CUADRANTES_SUBZONA_PROPIA[subFila][subCol],
      xPista: x,
      yPista: y,
      fueraDePista,
      margenFuera
    };
  }

  const cy = clamp(y, 0, 9 - 1e-4);
  const col = Math.floor(cx / 3);
  const fila = Math.floor(cy / 3);
  const subCol = (cx % 3) < 1.5 ? 0 : 1;
  const subFila = (cy % 3) < 1.5 ? 0 : 1;
  return {
    mitad,
    zona: REJILLA_ZONAS_RIVAL[fila][col],
    subzona: CUADRANTES_SUBZONA_RIVAL[subFila][subCol],
    xPista: x,
    yPista: y,
    fueraDePista,
    margenFuera
  };
}

export function puntoPistaACono(zonaOrigen, X, Y, ladoEquipo = 'cerca') {
  const { x, y } = orientarACampoPropioAbajo(X, Y, ladoEquipo);
  const u = clamp(x / 3, 0, 3);
  const v = clamp(y / 3, 0, 3);
  const ori = Number(zonaOrigen);
  const mapa = [4, 7, 5].includes(ori)
    ? DESTINO_CONO_IZQ
    : [2, 9, 1].includes(ori)
      ? Object.fromEntries(Object.entries(DESTINO_CONO_IZQ).map(([k, p]) => [k, { x: 3 - p.x, y: p.y }]))
      : DESTINO_CONO_CENTRO;

  let mejorCono = 1;
  let mejorDist = Infinity;
  for (let c = 1; c <= 8; c++) {
    const d = Math.hypot(u - mapa[c].x, v - mapa[c].y);
    if (d < mejorDist) {
      mejorDist = d;
      mejorCono = c;
    }
  }
  return mejorCono;
}

export function zonaAPuntoPista(zona, { mitad = 'rival', subzona = '', ladoEquipo = 'cerca' } = {}) {
  const z = Number(zona);
  if (!(z >= 1 && z <= 9)) return null;
  const base = POS_ZONA_LOCAL[z];
  const off = OFFSET_SUBZONA[String(subzona || '').toUpperCase()] || { dx: 0, dyRed: 0 };
  let x;
  let y;
  if (mitad === 'propia') {
    x = (base.col + 0.5 + off.dx) * 3;
    y = Y_RED + (base.fila + 0.5 - off.dyRed) * 3;
  } else {
    x = (2.5 - base.col - off.dx) * 3;
    y = (2.5 - base.fila + off.dyRed) * 3;
  }
  return orientarACampoPropioAbajo(x, y, ladoEquipo);
}

export function mallaPistaEnVideo(HPistaAVideo, ladoEquipo = 'cerca') {
  const seg = (x1, y1, x2, y2, tipo) => {
    const p1 = proyectarPunto(HPistaAVideo, x1, y1);
    const p2 = proyectarPunto(HPistaAVideo, x2, y2);
    if (!p1 || !p2) return null;
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, tipo };
  };

  const contorno = [
    seg(0, 0, ANCHO_PISTA, 0, 'contorno'),
    seg(ANCHO_PISTA, 0, ANCHO_PISTA, LARGO_PISTA, 'contorno'),
    seg(ANCHO_PISTA, LARGO_PISTA, 0, LARGO_PISTA, 'contorno'),
    seg(0, LARGO_PISTA, 0, 0, 'contorno')
  ].filter(Boolean);

  const red = seg(0, Y_RED, ANCHO_PISTA, Y_RED, 'red');
  const lineas3m = [
    seg(0, 6, ANCHO_PISTA, 6, 'linea3m'),
    seg(0, 12, ANCHO_PISTA, 12, 'linea3m')
  ].filter(Boolean);

  const rejilla = [
    seg(3, 0, 3, LARGO_PISTA, 'rejilla'),
    seg(6, 0, 6, LARGO_PISTA, 'rejilla'),
    seg(0, 3, ANCHO_PISTA, 3, 'rejilla'),
    seg(0, 15, ANCHO_PISTA, 15, 'rejilla')
  ].filter(Boolean);

  const etiquetas = [];
  for (const mitad of ['propia', 'rival']) {
    for (let z = 1; z <= 9; z++) {
      const pM = zonaAPuntoPista(z, { mitad, ladoEquipo });
      const pV = proyectarPunto(HPistaAVideo, pM.x, pM.y);
      if (pV) etiquetas.push({ zona: z, mitad, u: pV.x, v: pV.y });
    }
  }

  const centroPropia = proyectarPunto(HPistaAVideo, 4.5, ladoEquipo === 'cerca' ? 13.5 : 4.5);
  const centroRival = proyectarPunto(HPistaAVideo, 4.5, ladoEquipo === 'cerca' ? 4.5 : 13.5);

  return { contorno, red, lineas3m, rejilla, etiquetas, centroPropia, centroRival };
}

export function escalaBalonEnImagen(HPistaAVideo, X, Y) {
  const radio = 0.105;
  const p1 = proyectarPunto(HPistaAVideo, X - radio, Y);
  const p2 = proyectarPunto(HPistaAVideo, X + radio, Y);
  if (!p1 || !p2) return 0.015;
  return Math.max(0.004, Math.min(0.12, Math.hypot(p2.x - p1.x, p2.y - p1.y)));
}

export function corregirParalajeAltura(HPistaAVideo, HVideoAPista, u, v, alturaMetros = 2.7) {
  const pSuelo = proyectarPunto(HVideoAPista, u, v);
  if (!pSuelo) return { u, v };
  const xC = clamp(pSuelo.x, 0, ANCHO_PISTA);
  const yC = clamp(pSuelo.y, 0, LARGO_PISTA);
  const pBase = proyectarPunto(HPistaAVideo, xC, yC);
  const pPaso = proyectarPunto(HPistaAVideo, xC, clamp(yC + 1, 0, LARGO_PISTA));
  const pPasoAtras = proyectarPunto(HPistaAVideo, xC, clamp(yC - 1, 0, LARGO_PISTA));
  let escalaY = 0;
  if (pBase && pPaso && Math.abs(pPaso.y - pBase.y) > 1e-5) escalaY = Math.abs(pPaso.y - pBase.y);
  else if (pBase && pPasoAtras && Math.abs(pBase.y - pPasoAtras.y) > 1e-5) escalaY = Math.abs(pBase.y - pPasoAtras.y);
  const deltaV = clamp(alturaMetros * (escalaY > 0 ? escalaY * 0.72 : 0.045), 0, 0.22);
  return { u, v: clamp(v + deltaV, 0, 0.999) };
}

const REJILLA_6_PROPIA = [
  [4, 3, 2],
  [5, 6, 1]
];
const REJILLA_6_RIVAL = [
  [1, 6, 5],
  [2, 3, 4]
];
const POS_ZONA6_LOCAL = {
  4: { col: 0, fila: 0 }, 3: { col: 1, fila: 0 }, 2: { col: 2, fila: 0 },
  5: { col: 0, fila: 1 }, 6: { col: 1, fila: 1 }, 1: { col: 2, fila: 1 }
};

export function puntoPistaAZona6(X, Y, ladoEquipo = 'cerca', { mitadForzada = null } = {}) {
  const { x, y } = orientarACampoPropioAbajo(X, Y, ladoEquipo);
  const fueraX = x < 0 ? -x : (x > ANCHO_PISTA ? x - ANCHO_PISTA : 0);
  const fueraY = y < 0 ? -y : (y > LARGO_PISTA ? y - LARGO_PISTA : 0);
  const fueraDePista = fueraX > 0 || fueraY > 0;
  const margenFuera = Math.hypot(fueraX, fueraY);
  const mitad = mitadForzada === 'rival' || mitadForzada === 'propia'
    ? mitadForzada
    : (y < Y_RED ? 'rival' : 'propia');

  const cx = clamp(x, 0, ANCHO_PISTA - 1e-4);
  const col = Math.floor(cx / 3);
  if (mitad === 'propia') {
    const cy = clamp(y - Y_RED, 0, 9 - 1e-4);
    const fila = cy < 4.5 ? 0 : 1;
    return { mitad, zona: REJILLA_6_PROPIA[fila][col], xPista: x, yPista: y, fueraDePista, margenFuera };
  }
  const cy = clamp(y, 0, 9 - 1e-4);
  const fila = cy < 4.5 ? 0 : 1;
  return { mitad, zona: REJILLA_6_RIVAL[fila][col], xPista: x, yPista: y, fueraDePista, margenFuera };
}

export function zona6APuntoPista(zona, { mitad = 'rival', ladoEquipo = 'cerca' } = {}) {
  const z = Number(zona);
  const base = POS_ZONA6_LOCAL[z];
  if (!base) return null;
  const x = mitad === 'propia' ? (base.col + 0.5) * 3 : (2.5 - base.col) * 3;
  const y = mitad === 'propia'
    ? Y_RED + (base.fila === 0 ? 2.25 : 6.75)
    : (base.fila === 0 ? 6.75 : 2.25);
  return orientarACampoPropioAbajo(x, y, ladoEquipo);
}

export function mallaPista6ZonasEnVideo(HPistaAVideo, ladoEquipo = 'cerca') {
  const seg = (x1, y1, x2, y2, tipo) => {
    const p1 = proyectarPunto(HPistaAVideo, x1, y1);
    const p2 = proyectarPunto(HPistaAVideo, x2, y2);
    if (!p1 || !p2) return null;
    return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, tipo };
  };
  const contorno = [
    seg(0, 0, ANCHO_PISTA, 0, 'contorno'),
    seg(ANCHO_PISTA, 0, ANCHO_PISTA, LARGO_PISTA, 'contorno'),
    seg(ANCHO_PISTA, LARGO_PISTA, 0, LARGO_PISTA, 'contorno'),
    seg(0, LARGO_PISTA, 0, 0, 'contorno')
  ].filter(Boolean);
  const red = seg(0, Y_RED, ANCHO_PISTA, Y_RED, 'red');
  const rejilla = [
    seg(3, 0, 3, LARGO_PISTA, 'rejilla'),
    seg(6, 0, 6, LARGO_PISTA, 'rejilla'),
    seg(0, 4.5, ANCHO_PISTA, 4.5, 'rejilla'),
    seg(0, 13.5, ANCHO_PISTA, 13.5, 'rejilla')
  ].filter(Boolean);
  const etiquetas = [];
  for (const mitad of ['propia', 'rival']) {
    for (let z = 1; z <= 6; z++) {
      const pM = zona6APuntoPista(z, { mitad, ladoEquipo });
      const pV = proyectarPunto(HPistaAVideo, pM.x, pM.y);
      if (pV) etiquetas.push({ zona: z, mitad, u: pV.x, v: pV.y });
    }
  }
  const centroPropia = proyectarPunto(HPistaAVideo, 4.5, ladoEquipo === 'cerca' ? 13.5 : 4.5);
  const centroRival = proyectarPunto(HPistaAVideo, 4.5, ladoEquipo === 'cerca' ? 4.5 : 13.5);
  return { contorno, red, lineas3m: [], rejilla, etiquetas, centroPropia, centroRival };
}

export function clasificarVelocidadColocacion(tiempoVuelo, { umbralRapida = 0.85, umbralAlta = 1.35 } = {}) {
  const t = Number(tiempoVuelo);
  if (!Number.isFinite(t) || t <= 0) return '';
  const uRap = Number.isFinite(Number(umbralRapida)) ? Number(umbralRapida) : 0.85;
  const uAlt = Math.max(uRap + 0.05, Number.isFinite(Number(umbralAlta)) ? Number(umbralAlta) : 1.35);
  if (t < uRap) return 'rapida';
  if (t >= uAlt) return 'alta';
  return 'media';
}

export function etiquetaVelocidadColocacion(vel) {
  if (vel === 'rapida') return 'Rápida';
  if (vel === 'media') return 'Media';
  if (vel === 'alta') return 'Bola alta';
  return '—';
}
