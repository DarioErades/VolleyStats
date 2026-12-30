import { aEquipo, dentro, dePista, distancia, ladoDe, RED, rival } from './geometria.js';
import { CRITERIO, valorPorZona } from './criterio.js';
import { esDelantero } from './formaciones.js';
import { colocar, enPista } from './partido.js';

export const FUNDAMENTOS = {
  S: 'Saque', R: 'Recepción', E: 'Colocación', A: 'Ataque', B: 'Bloqueo', D: 'Defensa', F: 'Free ball'
};
export const VALORES = ['#', '+', '!', '-', '/', '='];
export const VALORES_DE = { S: VALORES, R: VALORES, E: ['#', '+', '-', '='], A: VALORES, B: VALORES, D: VALORES, F: VALORES };
export const NOMBRE_VALOR = {
  '#': 'doble positiva', '+': 'positiva', '!': 'exclamativa', '-': 'negativa', '/': 'barra', '=': 'error'
};
const PUNTO_DIRECTO = 'SAB';

export const TIPOS_SAQUE = { M: 'Flotante en salto', Q: 'Potente en salto', H: 'Flotante de pie', T: 'Potente de pie' };
export const TEMPOS = { Q: 'Primer tiempo', T: 'Rápida', M: 'Media', H: 'Alta', N: 'Slide', U: 'Súper', O: 'Otra' };
export const GOLPES = { H: 'Fuerte', P: 'Colocado', T: 'Finta' };

export const COMBINACIONES = {
  X1: { zona: 3, tempo: 'Q', destino: 'C', indice: 4956, texto: 'Corto delante' },
  X2: { zona: 2, tempo: 'Q', destino: 'C', indice: 4868, texto: 'Corto detrás' },
  X7: { zona: 4, tempo: 'Q', destino: 'C', indice: 4932, texto: 'Alma' },
  XC: { zona: 3, tempo: 'Q', destino: 'C', indice: 4947, texto: 'Corto separado' },
  CF: { zona: 2, tempo: 'N', destino: 'C', indice: 4976, texto: 'Slide' },
  X5: { zona: 4, tempo: 'T', destino: 'F', indice: 4912, texto: 'Rápida a 4' },
  V5: { zona: 4, tempo: 'H', destino: 'F', indice: 4912, texto: 'Alta a 4' },
  X9: { zona: 4, tempo: 'M', destino: 'F', indice: 4924, texto: 'Interior de 4' },
  X6: { zona: 2, tempo: 'T', destino: 'B', indice: 4988, texto: 'Rápida a 2' },
  V6: { zona: 2, tempo: 'H', destino: 'B', indice: 4988, texto: 'Alta a 2' },
  X4: { zona: 2, tempo: 'M', destino: 'B', indice: 4976, texto: 'Interior de 2' },
  X3: { zona: 3, tempo: 'M', destino: 'F', indice: 4950, texto: 'Semirrápida en 3' },
  V3: { zona: 3, tempo: 'H', destino: 'F', indice: 4950, texto: 'Alta en 3' },
  X8: { zona: 9, tempo: 'T', destino: 'B', indice: 4186, texto: 'Zaguero rápido por 1', zaguero: true },
  V8: { zona: 9, tempo: 'H', destino: 'B', indice: 4186, texto: 'Zaguero alto por 1', zaguero: true },
  XP: { zona: 8, tempo: 'M', destino: 'P', indice: 4150, texto: 'Pipe', zaguero: true },
  VP: { zona: 8, tempo: 'H', destino: 'P', indice: 4150, texto: 'Pipe alta', zaguero: true },
  V0: { zona: 7, tempo: 'H', destino: 'F', indice: 4114, texto: 'Zaguero alto por 5', zaguero: true },
  PP: { zona: 3, tempo: 'O', destino: 'S', indice: 4964, texto: 'Finta del colocador' },
  P2: { zona: 3, tempo: 'O', destino: '~', indice: 4950, texto: 'Ataque de segundo toque' },
  PR: { zona: 3, tempo: 'O', destino: '~', indice: 4950, texto: 'Penalti' }
};

export const cruza = (t) => ladoDe(t.fin) !== t.eq;
const enLaRed = (p) => Math.abs(p.x - RED) < 0.8;

// Toques que lleva la posesión actual, sin contar el bloqueo, y quién dio el último
export function posesion(toques) {
  if (!toques.length) return null;
  const ultimo = toques.at(-1);
  // Ataque al bloqueo: si se sigue jugando es un rejuego y defiende el que atacó
  if (esperaBloqueo(toques)) return { eq: ultimo.eq, contactos: 0, ultimo };
  const eq = ladoDe(ultimo.fin);
  let contactos = 0;
  for (let i = toques.length - 1; i >= 0; i--) {
    const t = toques[i];
    if (t.eq !== eq || t.f === 'B' || (i < toques.length - 1 && cruza(t))) break;
    if (t.f === 'S') break;
    contactos++;
  }
  if (ultimo.eq !== eq || ultimo.f === 'B') contactos = 0;
  return { eq, contactos, ultimo };
}

export const esperaBloqueo = (toques) => {
  const t = toques.at(-1);
  return Boolean(t && t.f === 'A' && enLaRed(t.fin));
};

function faseDe(toques, eq, estado) {
  if (!toques.length) return estado.saca === eq ? 'saque' : 'recepcion';
  const p = posesion(toques);
  if (p.ultimo.f === 'S') return p.ultimo.eq === eq ? 'defensa' : 'recepcion';
  if (p.eq !== eq) return 'defensa';
  return p.contactos ? 'ataque' : 'defensa';
}

// Dónde está cada jugador en este momento de la jugada
export function situar(partido, estado, toques = [], fija = null) {
  const salida = { L: [], V: [] };
  for (const eq of ['L', 'V']) {
    const fase = fija || faseDe(toques, eq, estado);
    const sirve = !fija && !toques.length && estado.saca === eq;
    const quienes = enPista(partido, eq, estado.campo[eq], estado.saca === eq);
    const primerAtaque = fase === 'ataque' && !toques.some((t) => t.f === 'A');
    const sitios = colocar(partido, eq, estado.campo[eq], { fase: fase === 'saque' ? 'defensa' : fase, sirve, primerAtaque });
    salida[eq] = quienes.map((j) => ({
      ...j, eq, delantero: esDelantero(j.pos), colocador: j.dorsal === estado.campo[eq].colocador,
      p: dePista(sitios[j.pos], eq)
    }));
  }
  moverAlBalon(salida, toques);
  return salida;
}

function moverAlBalon(salida, toques) {
  const p = posesion(toques);
  if (!p) return;
  const { ultimo, eq, contactos } = p;
  if (ultimo.f !== 'S') {
    const quien = ultimo.implicito ? toques.at(-2) : ultimo;
    const llevar = (t) => {
      const autor = salida[t.eq].find((j) => j.dorsal === t.j);
      if (autor) autor.p = { ...t.ini };
    };
    llevar(quien);
    if (ultimo.f === 'B' && toques.at(-2)?.f === 'A') llevar(toques.at(-2));
  }
  if (contactos === 1 && ultimo.eq === eq && dentro(ultimo.fin, 3)) {
    const colocador = salida[eq].find((j) => j.colocador && j.dorsal !== ultimo.j);
    const relevo = colocador || cercano(salida[eq].filter((j) => j.dorsal !== ultimo.j), ultimo.fin);
    if (relevo) relevo.p = { ...ultimo.fin };
  }
}

export const cercano = (jugadores, punto) =>
  jugadores.reduce((mejor, j) => (!mejor || distancia(j.p, punto) < distancia(mejor.p, punto) ? j : mejor), null);

function tempoAtaque(partido, toques, eq, jugador, ini) {
  const primero = [...toques].reverse().find((t) => t.eq === eq && 'RDF'.includes(t.f));
  const valor = primero && (primero.evm || valorPorZona(primero.fin, eq, partido.criterio, primero.f));
  if (valor === '-') return 'H';
  if (jugador.delantero && jugador.rol === 'Central') return 'Q';
  const comodo = ['#', '+'].includes(valor);
  if (!comodo) return 'H';
  const { u, d } = aEquipo(ini, eq);
  return d > 3 && u > 2.8 && u < 6.4 ? 'M' : 'T';
}

export function combinacion({ ini, eq, tempo, zaguero, desdeColocador }) {
  const { u } = aEquipo(ini, eq);
  const alta = tempo === 'H';
  if (tempo === 'Q' || tempo === 'N') {
    const separacion = desdeColocador == null ? 1 : desdeColocador - u;
    if (tempo === 'N' || separacion < -1.8) return 'CF';
    if (separacion < 0) return 'X2';
    return separacion > 2.2 ? 'X7' : 'X1';
  }
  if (zaguero) {
    if (u < 2.8) return 'V0';
    if (u < 6.4) return alta ? 'VP' : 'XP';
    return alta ? 'V8' : 'X8';
  }
  if (u < 3) return alta ? 'V5' : 'X5';
  if (u < 6) return alta ? 'V3' : 'X3';
  return alta ? 'V6' : 'X6';
}

export const ultimoSaque = (partido, eq, dorsal) => {
  for (let i = partido.eventos.length - 1; i >= 0; i--) {
    const s = partido.eventos[i].toques?.[0];
    if (s?.f === 'S' && s.eq === eq && s.j === dorsal) return s.tempo;
  }
  return 'M';
};

const recortar = (p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });

// Llamadas del central: K1 corta delante, K2 corta atrás, K7 alma y KE si no entra a nada
export const CENTRAL = { K7: 'Alma', K1: 'Corta delante', K2: 'Corta atrás', KE: 'No entra' };
const COMBINACION_DE = { K1: 'X1', K2: 'X2', K7: 'X7' };
const SEPARACION = { K7: 2.7, K1: 1.15, K2: -1.15 };

export const esperaCentral = (toques) => {
  const p = posesion(toques);
  return p && (p.contactos === 1 || (p.contactos === 2 && p.ultimo.f === 'E')) ? p : null;
};
const colocadorEn = ({ ultimo, contactos, eq }) => aEquipo(contactos === 1 ? ultimo.fin : ultimo.ini, eq).u;

export function sitiosCentral(toques) {
  const p = esperaCentral(toques);
  if (!p) return [];
  const u = colocadorEn(p);
  return Object.entries(SEPARACION).map(([llamada, s]) => ({
    llamada, p: dePista({ u: Math.max(-0.5, Math.min(9.5, u - s)), d: 0.55 }, p.eq), si: p.ultimo.llamada === llamada
  }));
}

export function llamadaEn(toques, punto) {
  const p = esperaCentral(toques);
  if (!p || ladoDe(punto) !== p.eq) return null;
  const { u, d } = aEquipo(punto, p.eq);
  if (d > 4.5) return null;
  const separacion = colocadorEn(p) - u;
  if (separacion < 0) return 'K2';
  return separacion < 1.95 ? 'K1' : 'K7';
}

// Convierte un trazo en un toque de balón, o en un aviso si no encaja con la jugada
export function interpretar(partido, estado, toques, ini, fin, hora = Date.now()) {
  ini = recortar(ini);
  fin = recortar(fin);
  const sitio = situar(partido, estado, toques);

  if (!toques.length) {
    const eq = estado.saca;
    if (ladoDe(ini) !== eq) return { error: 'saque' };
    const j = sitio[eq].find((x) => x.pos === 1).dorsal;
    return { toque: { eq, j, f: 'S', ini, fin, tempo: ultimoSaque(partido, eq, j), hora } };
  }

  const { eq: ladoBalon, contactos, ultimo } = posesion(toques);

  if (esperaBloqueo(toques)) {
    const eq = rival(ultimo.eq);
    const j = cercano(sitio[eq].filter((x) => x.delantero), ultimo.fin).dorsal;
    const bloqueo = { eq, j, f: 'B', ini: ultimo.fin, fin, tempo: ultimo.tempo, hora };
    // desde la red se dibuja el rebote; desde cualquier otro sitio el bloqueo se da por hecho
    if (distancia(ini, ultimo.fin) < 1.2 && distancia(ini, ultimo.fin) < distancia(ini, ultimo.ini)) return { toque: bloqueo };
    const previo = { ...bloqueo, fin: enLaRed(ini) ? ultimo.ini : ini, hora: ultimo.hora, implicito: true };
    return { ...interpretar(partido, estado, [...toques, previo], ini, fin, hora), previo };
  }

  const eq = ladoBalon;
  if (ladoDe(ini) !== eq && !enLaRed(ini)) return { error: 'lado', eq };

  const libres = sitio[eq].filter((x) => !contactos || x.dorsal !== ultimo.j);
  const jugador = cercano(libres, ini);
  const sale = ladoDe(fin) !== eq;
  const base = { eq, j: jugador.dorsal, ini, fin, hora };

  if (contactos === 0) {
    const regalo = ultimo.f !== 'A' && ultimo.f !== 'B' && ultimo.f !== 'S';
    if (regalo && sale && aEquipo(ini, eq).d < 3) return { toque: { ...base, f: 'A', tempo: 'O', comb: 'PR', golpe: 'H' } };
    const f = ultimo.f === 'S' ? 'R' : regalo ? 'F' : 'D';
    return { toque: { ...base, f, tempo: f === 'F' ? 'H' : ultimo.tempo, ...(ultimo.f === 'B' && ultimo.eq !== eq ? { cobertura: true } : {}) } };
  }
  if (contactos === 1 && !sale) return { toque: { ...base, f: 'E', tempo: 'H' } };
  if (contactos === 1) {
    return { toque: { ...base, f: 'A', tempo: 'O', comb: jugador.colocador ? 'PP' : 'P2', golpe: jugador.colocador ? 'T' : 'H' } };
  }

  const tempo = tempoAtaque(partido, toques, eq, jugador, ini);
  const colocacion = ultimo.f === 'E' ? ultimo : null;
  const comb = (tempo === 'Q' && COMBINACION_DE[colocacion?.llamada]) || combinacion({
    ini, eq, tempo, zaguero: !jugador.delantero,
    desdeColocador: colocacion ? aEquipo(colocacion.ini, eq).u : null
  });
  return { toque: { ...base, f: 'A', tempo, comb, golpe: 'H' } };
}

const ATAQUE_SEGUN_BLOQUEO = { '#': '/', '+': '-', '!': '!', '-': '-', '/': '#', '=': '#' };

const pierdeCon = (t, v) => v === '=' || (v === '/' && 'AB'.includes(t.f));

export function ganadorPorValor(t, v) {
  if (v === '#' && PUNTO_DIRECTO.includes(t.f)) return t.eq;
  return pierdeCon(t, v) ? rival(t.eq) : null;
}

// Símbolo de cada toque según lo que pasó después. Lo que se corrige a mano (evm) manda siempre
export function valorar(toques, gana = null, criterio = CRITERIO) {
  const v = new Array(toques.length);
  for (let i = toques.length - 1; i >= 0; i--) {
    const t = toques[i];
    const sig = toques[i + 1];
    v[i] = t.evm || automatico(t, sig, v[i + 1], toques, v, i, gana, criterio);
  }
  return v;
}

function automatico(t, sig, vSig, toques, v, i, gana, criterio) {
  const final = !sig && gana;
  const pierde = final && gana !== t.eq;
  if (t.f === 'S') {
    if (final) return pierde ? '=' : '#';
    return sig?.f === 'R' ? (vSig === '=' ? '#' : criterio.saque[vSig]) : '-';
  }
  if (t.f === 'A') {
    if (final) return pierde ? (enLaRed(t.fin) ? '/' : '=') : '#';
    if (sig?.f === 'B') {
      const defensa = toques[i + 2];
      if (defensa && defensa.eq === sig.eq && v[i + 2] === '=') return '#';
      return ATAQUE_SEGUN_BLOQUEO[vSig];
    }
    return sig ? (vSig === '=' ? '#' : criterio.ataque[vSig]) : '-';
  }
  if (t.f === 'B') {
    if (final) return pierde ? '=' : '#';
    if (!sig) return '+';
    if (sig.eq !== t.eq) return vSig === '=' ? '#' : '!';
    return vSig === '=' ? '-' : '+';
  }
  if (t.f === 'E') {
    if (final) return pierde ? '=' : '#';
    if (!sig) return '+';
    if (sig.f === 'A') return vSig === '#' ? '#' : '+';
    return '-';
  }
  if (final) return pierde ? '=' : (cruza(t) ? '/' : valorPorZona(t.fin, t.eq, criterio, t.f));
  if (t.f === 'F' && cruza(t) && toques[i - 1]?.eq === t.eq) return '+';
  return valorPorZona(t.fin, t.eq, criterio, t.f);
}

// Quién se lleva el punto si la jugada acaba donde cayó el último trazo
export function proponerGanador(toques) {
  const t = toques.at(-1);
  if (!t) return null;
  if (t.evm && ganadorPorValor(t, t.evm)) return ganadorPorValor(t, t.evm);
  if (!dentro(t.fin)) return rival(t.eq);
  if (t.f === 'B') return ladoDe(t.fin) === t.eq ? rival(t.eq) : t.eq;
  if (t.f === 'A' && enLaRed(t.fin)) return rival(t.eq);
  return cruza(t) ? t.eq : rival(t.eq);
}

// Añade lo que Data Volley exige y no se dibuja: la recepción fallada de un ace y el bloqueo punto
export function completar(partido, estado, toques, gana) {
  const t = toques.at(-1);
  if (!t) return toques;
  const v = valorar(toques, gana, partido.criterio).at(-1);
  const otro = rival(t.eq);
  const sitio = situar(partido, estado, toques);
  if (t.f === 'S' && v === '#') {
    const j = cercano(sitio[otro], t.fin).dorsal;
    return [...toques, { eq: otro, j, f: 'R', ini: t.fin, fin: t.fin, tempo: t.tempo, hora: t.hora, auto: true }];
  }
  if (t.f === 'A' && (v === '/' || (v === '#' && enLaRed(t.fin)))) {
    const j = cercano(sitio[otro].filter((x) => x.delantero), t.fin).dorsal;
    return [...toques, { eq: otro, j, f: 'B', ini: t.fin, fin: t.ini, tempo: t.tempo, hora: t.hora, auto: true }];
  }
  return toques;
}

// Ataque y bloqueo van en pareja: al corregir uno, el otro vuelve a salir solo
export function corregirValor(toques, i, valor) {
  const { f } = toques[i];
  const pareja = f === 'B' && toques[i - 1]?.f === 'A' ? i - 1 : f === 'A' && toques[i + 1]?.f === 'B' ? i + 1 : -1;
  return toques.map((t, k) => {
    if (k === i) return { ...t, evm: valor };
    return k === pareja ? { ...t, evm: undefined } : t;
  });
}

export const quitarUltimo = (toques) => {
  const resto = toques.slice(0, -1);
  return resto.at(-1)?.implicito ? resto.slice(0, -1) : resto;
};

// Al cambiar a mano quién gana, se suelta la corrección del último toque si contradice al ganador
export function soltarContradicciones(toques, gana) {
  return toques.map((t, i) => {
    if (i !== toques.length - 1 || !t.evm) return t;
    const g = ganadorPorValor(t, t.evm);
    if (!g || g === gana) return t;
    const { evm, ...resto } = t;
    return resto;
  });
}
