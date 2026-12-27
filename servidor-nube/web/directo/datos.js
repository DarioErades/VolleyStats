import { CRITERIO } from '../lib/tactile/criterio.js';
import { codigosJugada, sinHuecos } from '../lib/tactile/dvw.js';
import { cuenta, filaNueva, porcentaje, sumar } from '../lib/tactile/estadisticas.js';
import { ladoDe, rival, zona } from '../lib/tactile/geometria.js';
import { valorar } from '../lib/tactile/jugada.js';
import { calcularEstado, posicionColocador } from '../lib/tactile/partido.js';

export const SIN_FILTROS = {
  sets: [], jugadores: [], fundamentos: [], valores: [], rot: [], rotRival: [], fase: [], tramo: [], resultado: [],
  tras: [], origen: [], combos: [], tempos: [], salida: [], llegada: []
};

const CALIDAD = { '#': 'buena', '+': 'buena', '!': 'regular', '-': 'mala', '/': 'mala', '=': 'mala' };
const zonaEn = (p) => zona(p, ladoDe(p));

// El primer contacto de la posesión en la que está el toque i: de él depende con qué balón se coloca y se ataca
function primerContacto(toques, i) {
  for (let k = i - 1; k >= 0; k--) {
    if (toques[k].eq !== toques[i].eq) return null;
    if ('RDF'.includes(toques[k].f)) return k;
  }
  return null;
}

export const conCriterio = (doc) => ({ ...doc.ficha, criterio: doc.ficha.criterio || CRITERIO, eventos: doc.eventos, enCurso: doc.enCurso || [] });

export function aplanar(partido) {
  const puntos = [];
  partido.eventos.forEach((ev, i) => {
    if (ev.t !== 'punto') return;
    const e = calcularEstado(partido, i);
    if (!e.campo || e.setTerminado) return;
    const v = valorar(ev.toques, ev.gana, partido.criterio);
    const codigos = codigosJugada(ev.toques, ev.gana, partido.criterio).map(sinHuecos);
    const punto = {
      n: puntos.length, set: e.set, gana: ev.gana, saca: e.saca, antes: { ...e.puntos },
      despues: { ...e.puntos, [ev.gana]: e.puntos[ev.gana] + 1 },
      rot: { L: posicionColocador(e.campo.L), V: posicionColocador(e.campo.V) }
    };
    punto.acciones = ev.toques.map((t, k) => {
      const primero = 'EA'.includes(t.f) ? primerContacto(ev.toques, k) : null;
      return {
        ...t, v: v[k], codigo: codigos[k], punto, salida: zonaEn(t.ini), llegada: zonaEn(t.fin),
        tras: primero === null ? '' : CALIDAD[v[primero]],
        origen: primero === null ? '' : ev.toques[primero].f === 'R' ? 'recepcion' : 'contra'
      };
    });
    puntos.push(punto);
  });
  return puntos;
}

const vale = (lista, valor) => !lista.length || lista.includes(valor);
const TRAMOS = {
  final: (p) => Math.max(p.antes.L, p.antes.V) >= 20,
  igualado: (p) => Math.abs(p.antes.L - p.antes.V) <= 2
};

export function filtrarPuntos(puntos, eq, f) {
  let lista = puntos.filter((p) => vale(f.sets, p.set));
  const ultimos = f.tramo.includes('ultimos10') ? 10 : f.tramo.includes('ultimos20') ? 20 : 0;
  if (ultimos) lista = lista.slice(-ultimos);
  return lista.filter((p) => vale(f.rot, p.rot[eq]) && vale(f.rotRival, p.rot[rival(eq)])
    && vale(f.fase, p.saca === eq ? 'saca' : 'recibe') && vale(f.resultado, p.gana === eq ? 'gana' : 'pierde')
    && f.tramo.every((t) => !TRAMOS[t] || TRAMOS[t](p)));
}

export const filtrarAcciones = (puntos, eq, f, { jugadores = f.jugadores } = {}) => puntos.flatMap((p) => p.acciones.filter((a) =>
  a.eq === eq && vale(jugadores, a.j) && vale(f.fundamentos, a.f) && vale(f.valores, a.v) && vale(f.tras, a.tras) && vale(f.origen, a.origen)
  && vale(f.combos, a.comb) && vale(f.tempos, a.f === 'A' ? a.tempo : null) && vale(f.salida, a.salida) && vale(f.llegada, a.llegada)));

export function filaDe(acciones) {
  const fila = filaNueva();
  acciones.forEach((a) => sumar(fila, a, a.v));
  return fila;
}

export function porJugador(acciones) {
  const mapa = new Map();
  acciones.forEach((a) => {
    if (!mapa.has(a.j)) mapa.set(a.j, []);
    mapa.get(a.j).push(a);
  });
  return [...mapa].map(([dorsal, lista]) => ({ dorsal, fila: filaDe(lista) })).sort((a, b) => a.dorsal - b.dorsal);
}

export function metricas(fila) {
  const { S, R, A, B } = fila;
  return {
    ataque: porcentaje(cuenta(A, '#'), A.total),
    eficacia: A.total ? Math.round((cuenta(A, '#') - cuenta(A, '=', '/')) / A.total * 100) : null,
    positiva: porcentaje(cuenta(R, '#', '+'), R.total),
    perfecta: porcentaje(cuenta(R, '#'), R.total),
    aces: cuenta(S, '#'), fallosSaque: cuenta(S, '='), bloqueos: cuenta(B, '#')
  };
}

export function sideOut(puntos, eq) {
  const recibe = puntos.filter((p) => p.saca !== eq);
  const saca = puntos.filter((p) => p.saca === eq);
  const ganados = (l) => l.filter((p) => p.gana === eq).length;
  return {
    recibe: recibe.length, cambia: ganados(recibe), saca: saca.length, mantiene: ganados(saca),
    so: porcentaje(ganados(recibe), recibe.length), bp: porcentaje(ganados(saca), saca.length),
    saldo: 2 * ganados(puntos) - puntos.length
  };
}

// De dónde salen los puntos de un equipo: lo que hace él y lo que le regalan
export function origenPuntos(puntos, eq) {
  const r = { ataque: 0, saque: 0, bloqueo: 0, regalo: 0 };
  puntos.filter((p) => p.gana === eq).forEach((p) => {
    const propia = [...p.acciones].reverse().find((a) => a.eq === eq && a.v === '#' && 'SAB'.includes(a.f));
    const esBloqueo = propia?.f === 'B';
    r[!propia ? 'regalo' : esBloqueo ? 'bloqueo' : propia.f === 'S' ? 'saque' : 'ataque']++;
  });
  return r;
}

const COLUMNA = { 4: 4, 3: 3, 2: 2, 7: 5, 5: 5, 8: 6, 6: 6, 9: 1, 1: 1 };
export function distribucion(acciones) {
  const ataques = acciones.filter((a) => a.f === 'A');
  const zonas = Object.fromEntries([4, 3, 2, 5, 6, 1].map((z) => [z, { total: 0, punto: 0, fallo: 0 }]));
  ataques.forEach((a) => {
    const z = zonas[COLUMNA[a.salida]];
    z.total++;
    if (a.v === '#') z.punto++;
    if (a.v === '=' || a.v === '/') z.fallo++;
  });
  return { total: ataques.length, zonas };
}

export function racha(puntos) {
  const ultimo = puntos.at(-1);
  if (!ultimo) return null;
  let n = 0;
  for (let i = puntos.length - 1; i >= 0 && puntos[i].gana === ultimo.gana && puntos[i].set === ultimo.set; i--) n++;
  return { eq: ultimo.gana, n };
}

export function aplicarCambio(doc, c) {
  if (c.base !== null && c.base !== doc?.version) return null;
  return {
    uid: c.uid, version: c.version, actualizado: c.actualizado, marcador: c.marcador, ficha: c.ficha || doc.ficha,
    eventos: [...(c.base === null ? [] : doc.eventos.slice(0, c.desde)), ...c.eventos], enCurso: c.enCurso
  };
}
