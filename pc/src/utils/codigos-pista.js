// Modo complejo (estilo DataVolley): cada punto se escribe como una serie de códigos.
//
//   [*]<dorsal><Acción>[subtipo][resultado]      p. ej. 24Sj  ·  *21R#  ·  9A/
//
// `*` delante = equipo rival. Los códigos se separan con `.` (el siguiente es del otro equipo)
// o con espacio (mismo equipo). `p` / `*p` da el punto a un equipo sin acción concreta.
// Si a un código le falta el resultado se deduce del siguiente (o del anterior) del rival:
// recepción # o + → saque -, recepción - o / → saque +, recepción = → saque #, etc.
// Sin subtipo se usa el de por defecto de esa acción (ajustes: { saque: 'j', ... }).
import { SUBTIPOS_PISTA, RESULTADOS_POR_ACCION } from './constants-pista.js';
import { resolverPunto } from './scoring-pista.js';

export const LETRA_TIPO = { S: 'saque', R: 'recepcion', C: 'colocacion', A: 'ataque', B: 'bloqueo', D: 'defensa', F: 'freeball' };
export const TIPO_LETRA = Object.fromEntries(Object.entries(LETRA_TIPO).map(([l, t]) => [t, l]));
export const RESULTADOS_CODIGO = ['#', '+', '!', '-', '/', '='];

const RE_ACCION = /^(\*)?(\d{1,2})([SRCABDF])([^#+!\-/=])?([#+!\-/=])?$/;
const RE_PUNTO = /^(\*)?p$/;

const otro = (equipo) => (equipo === 'rival' ? 'local' : 'rival');

// Primer código según el resultado del código del rival que le sigue.
const PRIMERO_DESDE_SEGUNDO = {
  'saque>recepcion': { '#': '-', '+': '-', '!': '+', '-': '+', '/': '+', '=': '#' },
  'ataque>defensa': { '#': '-', '+': '-', '!': '!', '-': '+', '/': '+', '=': '#' },
  'ataque>bloqueo': { '#': '/', '+': '-', '!': '!', '-': '+', '/': '+', '=': '#' },
  'freeball>recepcion': { '#': '-', '+': '-', '!': '+', '-': '+', '/': '+', '=': '#' },
  'freeball>defensa': { '#': '-', '+': '-', '!': '+', '-': '+', '/': '+', '=': '#' }
};
// Segundo código según el resultado del primero.
const SEGUNDO_DESDE_PRIMERO = {
  'saque>recepcion': { '#': '=', '+': '-', '-': '+' },
  'ataque>defensa': { '#': '=', '+': '-', '!': '!', '-': '+' },
  'ataque>bloqueo': { '#': '=', '/': '#', '-': '+', '+': '-' },
  'freeball>recepcion': { '+': '-', '-': '+' },
  'freeball>defensa': { '+': '-', '-': '+' }
};

// Teclas antiguas que siguen leyéndose en códigos ya guardados («p» es ahora el vídeo a 3×).
export const TECLAS_ANTIGUAS = { saque: { p: 'r' }, ataque: { p: 'i' }, defensa: { p: 'c' }, error_general: { p: 'o' } };

function subtipoDeTecla(tipo, tecla) {
  const lista = SUBTIPOS_PISTA[tipo] || [];
  return lista.find((s) => s.key === tecla) || lista.find((s) => s.key === TECLAS_ANTIGUAS[tipo]?.[tecla]) || null;
}

// Separa el texto en códigos conservando el separador que va delante de cada uno.
export function trocearCodigos(texto) {
  const piezas = [];
  let actual = '';
  let separador = null;
  let pendiente = null;
  for (const ch of String(texto || '')) {
    if (ch === '.' || /\s/.test(ch)) {
      if (actual) { piezas.push({ texto: actual, separador }); actual = ''; separador = null; }
      // un punto manda sobre los espacios que lo rodean
      pendiente = ch === '.' || pendiente === '.' ? '.' : ' ';
      continue;
    }
    if (!actual) { separador = piezas.length ? pendiente : null; pendiente = null; }
    actual += ch;
  }
  if (actual) piezas.push({ texto: actual, separador });
  return { piezas, separadorFinal: pendiente };
}

// Momento del vídeo de un código: el punto medio entre su primer y su último carácter; si se
// tardó más de 3 s en escribirlo (o se movió el vídeo hacia atrás), el final menos medio segundo.
export function tiempoCodigo(inicio, fin) {
  if (!Number.isFinite(fin)) return inicio;
  const duracion = fin - inicio;
  if (duracion >= 0 && duracion <= 3) return (inicio + fin) / 2;
  return Math.max(0, fin - 0.5);
}

// Un jugador está fuera si no es de los seis en pista ni líbero. Sin alineación conocida no se comprueba.
export function fueraDeCampo(dorsal, enCampo, liberos = []) {
  const lista = (enCampo || []).map(Number).filter(Number.isFinite);
  if (!lista.length || !Number(dorsal)) return false;
  return !lista.includes(Number(dorsal)) && !(liberos || []).map(Number).includes(Number(dorsal));
}

export function parsearCodigo(texto, porDefecto = {}) {
  const punto = RE_PUNTO.exec(texto);
  if (punto) return { texto, valido: true, punto: punto[1] ? 'rival' : 'local', equipo: punto[1] ? 'rival' : 'local' };
  const m = RE_ACCION.exec(texto);
  if (!m) return { texto, valido: false, error: 'Código no reconocido', equipo: texto.startsWith('*') ? 'rival' : 'local' };
  const [, asterisco, dorsal, letra, subKey, resultado] = m;
  const tipo = LETRA_TIPO[letra];
  // el subtipo vale en mayúscula o minúscula (24Sj = 24SJ)
  const sub = subKey
    ? (subtipoDeTecla(tipo, subKey) || subtipoDeTecla(tipo, subKey.toLowerCase()))
    : (porDefecto?.[tipo] && subtipoDeTecla(tipo, porDefecto[tipo])) || null;
  if (subKey && !sub) return { texto, valido: false, error: `«${subKey}» no es un subtipo de ${tipo}`, equipo: asterisco ? 'rival' : 'local' };
  if (resultado && !(RESULTADOS_POR_ACCION[tipo] || []).includes(resultado)) {
    return { texto, valido: false, error: `«${resultado}» no es un resultado válido para ${tipo}`, equipo: asterisco ? 'rival' : 'local' };
  }
  return {
    texto, valido: true, equipo: asterisco ? 'rival' : 'local', dorsal: Number(dorsal), letra, tipo,
    subKey: sub?.key || '', subtipo: sub?.label || '', subtipoDefecto: !subKey && !!sub, resultado: resultado || null
  };
}

export function parsearCodigos(texto, porDefecto) {
  return trocearCodigos(texto).piezas.map((p) => ({ ...parsearCodigo(p.texto, porDefecto), separador: p.separador }));
}

// Rellena los resultados que faltan mirando al código del otro equipo que va al lado.
export function deducirResultados(codigos) {
  const lista = codigos.map((c) => ({ ...c, deducido: false }));
  const acciones = lista.filter((c) => c.valido && c.tipo);
  const par = (a, b) => (a.equipo !== b.equipo ? `${a.tipo}>${b.tipo}` : null);
  for (let i = acciones.length - 2; i >= 0; i--) {
    const a = acciones[i]; const b = acciones[i + 1];
    const mapa = PRIMERO_DESDE_SEGUNDO[par(a, b)];
    if (!a.resultado && b.resultado && mapa?.[b.resultado]) { a.resultado = mapa[b.resultado]; a.deducido = true; }
  }
  for (let i = 0; i < acciones.length - 1; i++) {
    const a = acciones[i]; const b = acciones[i + 1];
    const mapa = SEGUNDO_DESDE_PRIMERO[par(a, b)];
    if (!b.resultado && a.resultado && mapa?.[a.resultado]) { b.resultado = mapa[a.resultado]; b.deducido = true; }
  }
  acciones.forEach((c) => {
    const permitidos = RESULTADOS_POR_ACCION[c.tipo] || [];
    if (c.resultado && !permitidos.includes(c.resultado)) c.resultado = null;
    if (!c.resultado) { c.resultado = permitidos.includes('+') ? '+' : permitidos[0]; c.deducido = true; }
  });
  return lista;
}

// Quién gana el punto con un código, visto desde su propio equipo.
export function ganadorCodigo(c) {
  if (!c?.valido) return null;
  if (c.punto) return c.punto;
  const { anota } = resolverPunto(c.tipo, c.resultado, c.subtipo);
  if (!anota) return null;
  return c.equipo === 'local' ? anota : otro(anota);
}

// Analiza un punto completo: códigos con resultado, quién lo gana y qué código lo cierra.
export function analizarPunto(texto, porDefecto) {
  const codigos = deducirResultados(parsearCodigos(texto, porDefecto));
  const avisos = codigos.filter((c) => !c.valido).map((c) => `${c.texto}: ${c.error}`);
  let ganador = null;
  let cierre = -1;
  codigos.forEach((c, i) => {
    if (ganador) return;
    const g = ganadorCodigo(c);
    if (g) { ganador = g; cierre = i; }
  });
  if (cierre >= 0 && codigos.slice(cierre + 1).some((c) => c.valido && c.tipo)) {
    avisos.push('Hay acciones después de la que cierra el punto');
  }
  const primera = codigos.find((c) => c.valido && c.tipo);
  let saque = null;
  if (primera?.tipo === 'saque') saque = primera.equipo;
  else if (primera?.tipo === 'recepcion') saque = otro(primera.equipo);
  return { codigos, ganador, cierre, avisos, saque };
}

// Qué se está escribiendo justo antes del cursor: el código en curso, su fase y de qué equipo es.
export function estadoEscritura(textoAntes) {
  const { piezas, separadorFinal } = trocearCodigos(textoAntes);
  const terminaEnSeparador = separadorFinal !== null || !textoAntes;
  const enCurso = terminaEnSeparador ? '' : piezas[piezas.length - 1].texto;
  const previas = terminaEnSeparador ? piezas : piezas.slice(0, -1);
  const anterior = previas[previas.length - 1];
  const separador = terminaEnSeparador ? separadorFinal : piezas[piezas.length - 1].separador;
  let equipo = 'local';
  if (enCurso.startsWith('*')) equipo = 'rival';
  else if (enCurso && /^\d/.test(enCurso)) equipo = 'local';
  else if (anterior) {
    const eqAnterior = anterior.texto.startsWith('*') ? 'rival' : 'local';
    equipo = separador === '.' ? otro(eqAnterior) : eqAnterior;
  }
  let fase = 'inicio';
  if (/^\*?\d{1,2}$/.test(enCurso)) fase = 'dorsal';
  else if (/^\*?\d{1,2}[SRCABDF]$/.test(enCurso)) fase = 'accion';
  else if (/^\*?\d{1,2}[SRCABDF][^#+!\-/=]$/.test(enCurso)) fase = 'subtipo';
  else if (/^\*?\d{1,2}[SRCABDF][^#+!\-/=]?[#+!\-/=]$/.test(enCurso)) fase = 'fin';
  else if (enCurso && enCurso !== '*') fase = 'otro';
  const letra = /^\*?\d{1,2}([SRCABDF])/.exec(enCurso)?.[1];
  return { enCurso, fase, equipo, tipo: letra ? LETRA_TIPO[letra] : null };
}

// Texto de un código a partir de una acción guardada.
export function codigoDeAccion(a) {
  if (a.codigo) return a.codigo;
  const letra = TIPO_LETRA[a.tipo_accion];
  if (!letra) return '';
  const etiqueta = String(a.subtipo || '').split('·')[0].trim(); // sin la marca «· Zaguero»
  const sub = (SUBTIPOS_PISTA[a.tipo_accion] || []).find((s) => s.label === etiqueta)?.key || '';
  return `${a.equipo === 'rival' ? '*' : ''}${a.dorsal}${letra}${sub}${a.resultado || ''}`;
}

// ---- Rotaciones del 5-1 ----

// Contando desde el colocador hacia P+1: receptor, central, opuesto, receptor, central.
export const ROLES_DESDE_COLOCADOR = ['colocador', 'receptor', 'central', 'opuesto', 'receptor', 'central'];
// 1/2 = colocador u opuesto (zaguero/delantero), 3/4 = central/receptor delantero,
// 5/6 = central/receptor zaguero, 7 = líbero.
export const TECLAS_POSICION = {
  1: { roles: ['colocador', 'opuesto'], zaguero: true },
  2: { roles: ['colocador', 'opuesto'], zaguero: false },
  3: { roles: ['central'], zaguero: false },
  4: { roles: ['receptor'], zaguero: false },
  5: { roles: ['central'], zaguero: true },
  6: { roles: ['receptor'], zaguero: true }
};
const ES_ZAGUERO = (pos) => pos === 1 || pos === 5 || pos === 6;

// Posiciones actuales tras `giros` rotaciones desde la colocación inicial ({1..6: dorsal}).
export function lineupTrasGiros(inicial, giros) {
  const actual = {};
  for (let p = 1; p <= 6; p++) {
    const d = inicial?.[((p - 1 + giros) % 6) + 1];
    if (d !== undefined && d !== null && d !== '') actual[p] = Number(d);
  }
  return actual;
}

export function rolesEnPista(lineup, colocador) {
  const posCol = Object.keys(lineup).map(Number).find((p) => Number(lineup[p]) === Number(colocador));
  if (!posCol) return {};
  const roles = {};
  for (let p = 1; p <= 6; p++) roles[p] = ROLES_DESDE_COLOCADOR[(p - posCol + 6) % 6];
  return roles;
}

// Dorsal que corresponde a una tecla de posición (1-7). Con líbero, el central zaguero lo
// cambia el líbero salvo cuando le toca sacar.
export function dorsalPorTecla(n, { lineup, colocador, liberos = [], sacando = false }) {
  const libero = liberos.find((l) => l !== null && l !== undefined && l !== '');
  if (n === 7) return libero ?? null;
  const def = TECLAS_POSICION[n];
  if (!def) return null;
  const roles = rolesEnPista(lineup, colocador);
  for (let p = 1; p <= 6; p++) {
    if (ES_ZAGUERO(p) === def.zaguero && def.roles.includes(roles[p])) {
      if (n === 5 && libero != null && !(p === 1 && sacando)) return Number(libero);
      return lineup[p] ?? null;
    }
  }
  return null;
}

// Posición (R1..R6) del colocador: la «rotación» con la que se guardan las acciones.
export function rotacionDeColocador(lineup, colocador) {
  const p = Object.keys(lineup).map(Number).find((pos) => Number(lineup[pos]) === Number(colocador));
  return p || null;
}

// Plantilla del rival guardada en el partido (equipo elegido o dorsales sueltos).
export function leerRosterRival(partido) {
  let lista = [];
  try { lista = JSON.parse(partido?.rival_roster || '[]'); } catch { lista = []; }
  return (Array.isArray(lista) ? lista : []).map((j) => ({
    dorsal: Number(j.dorsal), nombre: j.nombre || '', apellidos: j.apellidos || '',
    posicion: j.posicion || '', es_libero: j.es_libero ? 1 : 0
  })).filter((j) => Number.isFinite(j.dorsal));
}

export function rosterRivalDesdeJugadores(jugadores) {
  return JSON.stringify((jugadores || []).filter((j) => j.activo !== 0).map((j) => ({
    dorsal: j.dorsal, nombre: j.nombre || '', apellidos: j.apellidos || '', posicion: j.posicion || '',
    es_libero: j.es_libero || /l[ií]bero/i.test(j.posicion || '') ? 1 : 0
  })));
}
