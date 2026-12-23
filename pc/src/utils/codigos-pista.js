// Análisis y generación de códigos de scouting para vóley pista.
// Soporta dos sistemas configurables en Ajustes:
//   - 'volleystats': [*]<dorsal><Acción:SRCABDF>[subtipo][resultado][zonas]  (* = rival)
//   - 'datavolley':  [*|a]<dorsal>[Acción:SREABDF|Combinación][tempo][resultado][zonas][golpe]  (a = rival, * = local)
import { SUBTIPOS_PISTA, RESULTADOS_POR_ACCION } from './constants-pista.js';
import { resolverPunto } from './scoring-pista.js';

export const LETRA_TIPO = { S: 'saque', R: 'recepcion', C: 'colocacion', A: 'ataque', B: 'bloqueo', D: 'defensa', F: 'freeball' };
export const TIPO_LETRA = Object.fromEntries(Object.entries(LETRA_TIPO).map(([l, t]) => [t, l]));

export const LETRA_TIPO_DV = { S: 'saque', R: 'recepcion', E: 'colocacion', A: 'ataque', B: 'bloqueo', D: 'defensa', F: 'freeball' };
export const TIPO_LETRA_DV = Object.fromEntries(Object.entries(LETRA_TIPO_DV).map(([l, t]) => [t, l]));

export const RESULTADOS_CODIGO = ['#', '+', '!', '-', '/', '='];
export const SUBZONAS_VALIDAS = ['A', 'B', 'C', 'D'];

const TEMPOS_SAQUE_DV = [
  { key: 'Q', label: 'Potente salto (Q)' },
  { key: 'M', label: 'Flotante salto (M)' },
  { key: 'H', label: 'Flotante pie (H)' },
  { key: 'T', label: 'Topspin (T)' },
  { key: 'O', label: 'Otro (O)' }
];
const TEMPOS_JUEGO_DV = [
  { key: 'H', label: 'Alta (H)' },
  { key: 'M', label: 'Media (M)' },
  { key: 'Q', label: 'Primer tiempo (Q)' },
  { key: 'T', label: 'Rápida / Tensada (T)' },
  { key: 'U', label: 'Súper (U)' },
  { key: 'N', label: 'Fast / Slide (N)' },
  { key: 'O', label: 'Otro / 2º toque (O)' }
];
export const TEMPOS_DV = {
  saque: TEMPOS_SAQUE_DV,
  recepcion: TEMPOS_SAQUE_DV,
  colocacion: TEMPOS_JUEGO_DV,
  ataque: TEMPOS_JUEGO_DV,
  bloqueo: TEMPOS_JUEGO_DV,
  defensa: TEMPOS_JUEGO_DV,
  freeball: TEMPOS_JUEGO_DV
};

export const COMBINACIONES_ATAQUE_DV = {
  // Central
  X1: { codigo: 'X1', grupo: 'Central', tempo: 'Q', tipo: 'Quick', destino: 'Center', origen: 3, subzonaOrigen: 'B', label: 'Corto delante (X1)' },
  X2: { codigo: 'X2', grupo: 'Central', tempo: 'Q', tipo: 'Quick', destino: 'Center', origen: 2, subzonaOrigen: 'C', label: 'Corto detrás (X2)' },
  XC: { codigo: 'XC', grupo: 'Central', tempo: 'Q', tipo: 'Quick', destino: 'Center', origen: 3, subzonaOrigen: 'C', label: 'Gancho/Doble Gancho (XC)' },
  X7: { codigo: 'X7', grupo: 'Central', tempo: 'Q', tipo: 'Quick', destino: 'Center', origen: 4, subzonaOrigen: 'B', label: 'Alma (X7)' },
  CD: { codigo: 'CD', grupo: 'Central', tempo: 'N', tipo: 'Fast', destino: 'Center', origen: 2, subzonaOrigen: 'B', label: 'Slide Antena (CD)' },
  CF: { codigo: 'CF', grupo: 'Central', tempo: 'N', tipo: 'Fast', destino: 'Center', origen: 2, subzonaOrigen: 'C', label: 'Slide entre Antena y Colocador (CF)' },
  CB: { codigo: 'CB', grupo: 'Central', tempo: 'N', tipo: 'Fast', destino: 'Center', origen: 3, subzonaOrigen: 'B', label: 'Slide cerca colocador (CB)' },
  // Puntas
  X5: { codigo: 'X5', grupo: 'Puntas', tempo: 'T', tipo: 'Fast', destino: 'Front', origen: 4, subzonaOrigen: 'C', label: 'Rápida 4 (X5)' },
  V5: { codigo: 'V5', grupo: 'Puntas', tempo: 'H', tipo: 'High', destino: 'Front', origen: 4, subzonaOrigen: 'C', label: 'Alta 4 (V5)' },
  X6: { codigo: 'X6', grupo: 'Puntas', tempo: 'T', tipo: 'Fast', destino: 'Back', origen: 2, subzonaOrigen: 'B', label: 'Rápida 2 (X6)' },
  V6: { codigo: 'V6', grupo: 'Puntas', tempo: 'H', tipo: 'High', destino: 'Back', origen: 2, subzonaOrigen: 'B', label: 'Alta 2 (V6)' },
  X8: { codigo: 'X8', grupo: 'Puntas', tempo: 'T', tipo: 'Tense', destino: 'Back', origen: 9, subzonaOrigen: 'B', zaguero: true, label: 'Rápida 1 (X8)' },
  V8: { codigo: 'V8', grupo: 'Puntas', tempo: 'H', tipo: 'High', destino: 'Back', origen: 9, subzonaOrigen: 'B', zaguero: true, label: 'Alta 1 (V8)' },
  X0: { codigo: 'X0', grupo: 'Puntas', tempo: 'T', tipo: 'Tense', destino: 'Back', origen: 9, subzonaOrigen: 'C', zaguero: true, label: 'Interior 1 (X0)' },
  X9: { codigo: 'X9', grupo: 'Puntas', tempo: 'T', tipo: 'Fast', destino: 'Front', origen: 4, subzonaOrigen: 'B', label: '4 interior (X9)' },
  X4: { codigo: 'X4', grupo: 'Puntas', tempo: 'T', tipo: 'Fast', destino: 'Back', origen: 2, subzonaOrigen: 'C', label: '2 interior (X4)' },
  // Pipe
  XP: { codigo: 'XP', grupo: 'Pipe', tempo: 'M', tipo: 'Medium', destino: 'Pipe', origen: 8, subzonaOrigen: '', zaguero: true, label: 'Pipe centro (XP)' },
  XB: { codigo: 'XB', grupo: 'Pipe', tempo: 'M', tipo: 'Medium', destino: 'Pipe', origen: 8, subzonaOrigen: '', zaguero: true, label: 'Pipe 8/9 (XB)' },
  XR: { codigo: 'XR', grupo: 'Pipe', tempo: 'M', tipo: 'Medium', destino: 'Pipe', origen: 8, subzonaOrigen: '', zaguero: true, label: 'Pipe 8/7 (XR)' },
  VP: { codigo: 'VP', grupo: 'Pipe', tempo: 'H', tipo: 'High', destino: 'Pipe', origen: 8, subzonaOrigen: '', zaguero: true, label: 'Pipe Alta (VP)' },
  // Otros
  PR: { codigo: 'PR', grupo: 'Otros', tempo: 'O', tipo: 'Other', destino: '', origen: 3, subzonaOrigen: '', label: 'Penalty (PR)' },
  P2: { codigo: 'P2', grupo: 'Otros', tempo: 'O', tipo: 'Other', destino: '', origen: 3, subzonaOrigen: '', label: 'Ataque 2º toque (P2)' },
  PP: { codigo: 'PP', grupo: 'Otros', tempo: 'O', tipo: 'Other', destino: '', origen: 3, subzonaOrigen: '', label: 'Finta colocador (PP)' },
  V3: { codigo: 'V3', grupo: 'Otros', tempo: 'H', tipo: 'Other', destino: '', origen: 3, subzonaOrigen: '', label: 'Alta en medio (V3)' },
  V0: { codigo: 'V0', grupo: 'Otros', tempo: 'H', tipo: 'High', destino: 'Front', origen: 5, subzonaOrigen: '', zaguero: true, label: 'Alta Z5 Zag. (V0)' },
  X3: { codigo: 'X3', grupo: 'Otros', tempo: 'M', tipo: 'Medium', destino: 'Center', origen: 3, subzonaOrigen: '', label: 'Semirrápida Z3 (X3)' }
};

export const LLAMADAS_COLOCADOR_DV = {
  K1: 'Corto delante',
  K2: 'Corto detrás',
  K7: 'Alma',
  KC: 'Gancho/doble gancho',
  KM: 'R! Movida a zona 2',
  KP: 'R! Movida a zona 4',
  KE: 'No hay primer tiempo',
  K0: 'Slide',
  KN: 'R! En zona 8'
};

export const DESTINOS_COLOCACION_DV = {
  F: 'Delante (F)',
  B: 'Detrás (B)',
  C: 'Centro (C)',
  P: 'Pipe (P)',
  S: 'Colocador (S)'
};

export function obtenerLlamadasDV(custom) {
  if (!custom || typeof custom !== 'object' || !Object.keys(custom).length) return LLAMADAS_COLOCADOR_DV;
  const out = {};
  for (const [k, v] of Object.entries(custom)) {
    const code = String(k || '').trim().toUpperCase();
    if (/^[A-Z][0-9A-Z]$/.test(code) && v) out[code] = String(v).trim();
  }
  return Object.keys(out).length ? out : LLAMADAS_COLOCADOR_DV;
}

export function obtenerCombinacionesDV(custom) {
  if (!custom || typeof custom !== 'object' || !Object.keys(custom).length) return COMBINACIONES_ATAQUE_DV;
  const out = {};
  for (const [k, v] of Object.entries(custom)) {
    const code = String(k || '').trim().toUpperCase();
    if (!/^[A-Z][0-9A-Z]$/.test(code) || !v) continue;
    const base = COMBINACIONES_ATAQUE_DV[code] || {};
    out[code] = {
      codigo: code,
      grupo: v.grupo || base.grupo || 'Otros',
      tempo: String(v.tempo || base.tempo || 'H').toUpperCase(),
      tipo: v.tipo || base.tipo || '',
      destino: v.destino ?? base.destino ?? '',
      origen: Number(v.origen ?? base.origen) || 0,
      subzonaOrigen: String(v.subzonaOrigen ?? base.subzonaOrigen ?? '').toUpperCase(),
      zaguero: Boolean(v.zaguero ?? base.zaguero),
      label: String(v.label || base.label || code).trim()
    };
  }
  return Object.keys(out).length ? out : COMBINACIONES_ATAQUE_DV;
}

export const TIPOS_GOLPE_DV = { H: 'Fuerte', P: 'Colocado', T: 'Finta/Tip' };

const otro = (equipo) => (equipo === 'rival' ? 'local' : 'rival');

const PRIMERO_DESDE_SEGUNDO_VS = {
  'saque>recepcion': { '#': '-', '+': '-', '!': '+', '-': '+', '/': '+', '=': '#' },
  'ataque>defensa': { '#': '-', '+': '-', '!': '!', '-': '+', '/': '+', '=': '#' },
  'ataque>bloqueo': { '#': '/', '+': '-', '!': '!', '-': '+', '/': '+', '=': '#' },
  'freeball>recepcion': { '#': '-', '+': '-', '!': '+', '-': '+', '/': '+', '=': '#' },
  'freeball>defensa': { '#': '-', '+': '-', '!': '+', '-': '+', '/': '+', '=': '#' }
};
const SEGUNDO_DESDE_PRIMERO_VS = {
  'saque>recepcion': { '#': '=', '+': '-', '-': '+' },
  'ataque>defensa': { '#': '=', '+': '-', '!': '!', '-': '+' },
  'ataque>bloqueo': { '#': '=', '/': '#', '-': '+', '+': '-' },
  'freeball>recepcion': { '+': '-', '-': '+' },
  'freeball>defensa': { '+': '-', '-': '+' }
};

const PRIMERO_DESDE_SEGUNDO_DV = {
  'saque>recepcion': { '#': '-', '+': '-', '!': '!', '-': '+', '/': '/', '=': '#' },
  'ataque>defensa': { '#': '-', '+': '-', '!': '!', '-': '+', '/': '+', '=': '#' },
  'ataque>bloqueo': { '#': '/', '+': '-', '!': '!', '-': '+', '/': '#', '=': '#' },
  'freeball>recepcion': { '#': '-', '+': '-', '!': '!', '-': '+', '/': '/', '=': '#' },
  'freeball>defensa': { '#': '-', '+': '-', '!': '!', '-': '+', '/': '+', '=': '#' }
};
const SEGUNDO_DESDE_PRIMERO_DV = {
  'saque>recepcion': { '#': '=', '/': '/', '+': '-', '!': '!', '-': '+' },
  'ataque>defensa': { '#': '=', '+': '-', '!': '!', '-': '+' },
  'ataque>bloqueo': { '#': '=', '/': '#', '!': '!', '-': '+', '+': '-' },
  'freeball>recepcion': { '/': '/', '+': '-', '!': '!', '-': '+' },
  'freeball>defensa': { '+': '-', '!': '!', '-': '+' }
};

// Teclas antiguas que siguen leyéndose en códigos ya guardados («p» es ahora el vídeo a 3×).
export const TECLAS_ANTIGUAS = { saque: { p: 'r' }, ataque: { p: 'i' }, defensa: { p: 'c' }, error_general: { p: 'o' } };

function subtipoDeTecla(tipo, tecla) {
  const lista = SUBTIPOS_PISTA[tipo] || [];
  return lista.find((s) => s.key === tecla) || lista.find((s) => s.key === TECLAS_ANTIGUAS[tipo]?.[tecla]) || null;
}

function tempoDeTeclaDV(tipo, tecla) {
  if (!tecla) return null;
  const k = String(tecla).toUpperCase();
  return (TEMPOS_DV[tipo] || []).find((s) => s.key === k) || null;
}

function normalizarOpciones(porDefecto, opciones) {
  if (porDefecto && typeof porDefecto === 'object' && ('sistema' in porDefecto || 'modo' in porDefecto || 'porDefecto' in porDefecto)) {
    return {
      porDefecto: porDefecto.porDefecto || {},
      sistema: porDefecto.sistema === 'datavolley' ? 'datavolley' : 'volleystats',
      modo: porDefecto.modo || 'complejo',
      direccionAtaque: porDefecto.direccionAtaque === 'conos' ? 'conos' : 'zonas',
      colocadores: porDefecto.colocadores || {},
      origenesAtaque: porDefecto.origenesAtaque || {},
      llamadasColocador: porDefecto.llamadasColocador || null,
      combinacionesAtaque: porDefecto.combinacionesAtaque || null
    };
  }
  return {
    porDefecto: porDefecto || {},
    sistema: opciones?.sistema === 'datavolley' ? 'datavolley' : 'volleystats',
    modo: opciones?.modo || 'complejo',
    direccionAtaque: opciones?.direccionAtaque === 'conos' ? 'conos' : 'zonas',
    colocadores: opciones?.colocadores || {},
    origenesAtaque: opciones?.origenesAtaque || {},
    llamadasColocador: opciones?.llamadasColocador || null,
    combinacionesAtaque: opciones?.combinacionesAtaque || null
  };
}

// Zona de salida automática de un ataque en DataVolley cuando solo se indica el destino (ej. 4AT5#).
export function zonaOrigenAtaquePorRol(rol, esZaguero = false) {
  const r = String(rol || '').trim().toLowerCase();
  if (r.includes('receptor')) return esZaguero ? 6 : 4;
  if (r.includes('opuesto') || r.includes('colocador')) return esZaguero ? 1 : 2;
  if (r.includes('central')) return esZaguero ? 5 : 3;
  return 0;
}

export function trocearCodigos(texto) {
  const piezas = [];
  let actual = '';
  let separador = null;
  let pendiente = null;
  for (const ch of String(texto || '')) {
    if (ch === '.' || /\s/.test(ch)) {
      if (actual) { piezas.push({ texto: actual, separador }); actual = ''; separador = null; }
      pendiente = ch === '.' || pendiente === '.' ? '.' : ' ';
      continue;
    }
    if (!actual) { separador = piezas.length ? pendiente : null; pendiente = null; }
    actual += ch;
  }
  if (actual) piezas.push({ texto: actual, separador });
  return { piezas, separadorFinal: pendiente };
}

export function tiempoCodigo(inicio, fin) {
  if (!Number.isFinite(fin)) return inicio;
  const duracion = fin - inicio;
  if (duracion >= 0 && duracion <= 3) return (inicio + fin) / 2;
  return Math.max(0, fin - 0.5);
}

export function fueraDeCampo(dorsal, enCampo, liberos = []) {
  const lista = (enCampo || []).map(Number).filter(Number.isFinite);
  if (!lista.length || !Number(dorsal)) return false;
  return !lista.includes(Number(dorsal)) && !(liberos || []).map(Number).includes(Number(dorsal));
}

function extraerResultadoUnico(cadena) {
  let resultado = null;
  let resto = '';
  for (const ch of cadena) {
    if (RESULTADOS_CODIGO.includes(ch)) {
      if (resultado) return { error: 'Más de un símbolo de resultado' };
      resultado = ch;
    } else {
      resto += ch;
    }
  }
  return { resultado, resto };
}

// Interpreta sufijos espaciales: zonas 1-9, subzonas A-D (origen y destino), omisión con ~ y conos ^1..^8 (o modo conos).
function interpretarZonas(cola, { tipo, origenDefecto = 0, esSaquePrevioPunto = false, direccionAtaque = 'zonas' } = {}) {
  const limpia = String(cola || '').replace(/~00$/, '').replace(/~+/g, '~');
  if (!limpia || limpia === '~') {
    return { valido: true, zonaOrigen: origenDefecto, subzonaOrigen: '', zonaDestino: 0, subzonaDestino: '', conoDestino: 0 };
  }
  let m = /^\^([1-8])$/.exec(limpia);
  if (m) return { valido: true, zonaOrigen: origenDefecto, subzonaOrigen: '', zonaDestino: 0, subzonaDestino: '', conoDestino: Number(m[1]) };

  m = /^([1-9])([A-Da-d])?\^([1-8])$/.exec(limpia);
  if (m) return { valido: true, zonaOrigen: Number(m[1]), subzonaOrigen: (m[2] || '').toUpperCase(), zonaDestino: 0, subzonaDestino: '', conoDestino: Number(m[3]) };

  m = /^~([1-9])([A-Da-d])?$/.exec(limpia);
  if (m) {
    const z = Number(m[1]);
    const sub = (m[2] || '').toUpperCase();
    if (tipo === 'ataque' && direccionAtaque === 'conos' && !sub) {
      if (z > 8) return { valido: false, error: 'Los conos de ataque van del 1 al 8' };
      return { valido: true, zonaOrigen: origenDefecto, subzonaOrigen: '', zonaDestino: 0, subzonaDestino: '', conoDestino: z };
    }
    return { valido: true, zonaOrigen: origenDefecto, subzonaOrigen: '', zonaDestino: z, subzonaDestino: sub, conoDestino: 0 };
  }

  m = /^([1-9])([A-Da-d])?~$/.exec(limpia);
  if (m) return { valido: true, zonaOrigen: Number(m[1]), subzonaOrigen: (m[2] || '').toUpperCase(), zonaDestino: 0, subzonaDestino: '', conoDestino: 0 };

  m = /^~?([1-9])([A-Da-d])?~?([1-9])([A-Da-d])?~?$/.exec(limpia);
  if (m) {
    const ori = Number(m[1]);
    const subOri = (m[2] || '').toUpperCase();
    const dst = Number(m[3]);
    const sub = (m[4] || '').toUpperCase();
    if (tipo === 'ataque' && direccionAtaque === 'conos' && !sub) {
      if (dst > 8) return { valido: false, error: 'Los conos de ataque van del 1 al 8' };
      return { valido: true, zonaOrigen: ori, subzonaOrigen: subOri, zonaDestino: 0, subzonaDestino: '', conoDestino: dst };
    }
    return { valido: true, zonaOrigen: ori, subzonaOrigen: subOri, zonaDestino: dst, subzonaDestino: sub, conoDestino: 0 };
  }

  m = /^([1-9])([A-Da-d])?~?$/.exec(limpia);
  if (m) {
    const z = Number(m[1]);
    const sub = (m[2] || '').toUpperCase();
    if ((tipo === 'saque' && esSaquePrevioPunto && !sub) || tipo === 'colocacion') {
      return { valido: true, zonaOrigen: z, subzonaOrigen: sub, zonaDestino: 0, subzonaDestino: '', conoDestino: 0 };
    }
    if (tipo === 'ataque' && direccionAtaque === 'conos' && !sub) {
      if (z > 8) return { valido: false, error: 'Los conos de ataque van del 1 al 8' };
      return { valido: true, zonaOrigen: origenDefecto, subzonaOrigen: '', zonaDestino: 0, subzonaDestino: '', conoDestino: z };
    }
    return { valido: true, zonaOrigen: origenDefecto, subzonaOrigen: '', zonaDestino: z, subzonaDestino: sub, conoDestino: 0 };
  }

  return { valido: false, error: `Zona no válida «${cola}»` };
}

function parsearCodigoVS(texto, porDefecto = {}, ctx = {}) {
  if (/^(\*)?p$/.test(texto)) {
    const eq = texto.startsWith('*') ? 'rival' : 'local';
    return { texto, valido: true, punto: eq, equipo: eq };
  }
  const m = /^(\*)?(\d{1,2})([SRCABDF])(.*)$/.exec(texto);
  const equipoTentativo = texto.startsWith('*') ? 'rival' : 'local';
  if (!m) return { texto, valido: false, error: 'Código no reconocido', equipo: equipoTentativo };

  const [, asterisco, dorsal, letra, colaOriginal] = m;
  const equipo = asterisco ? 'rival' : 'local';
  if (ctx.modo === 'avanzado' && equipo === 'rival') {
    return { texto, valido: false, error: 'Modo avanzado (1 equipo): usa *p para punto rival', equipo };
  }
  const tipo = LETRA_TIPO[letra];

  const posEval = [...colaOriginal].findIndex((c) => RESULTADOS_CODIGO.includes(c));
  const antesEval = posEval >= 0 ? colaOriginal.slice(0, posEval) : colaOriginal;
  const desdeEval = posEval >= 0 ? colaOriginal.slice(posEval) : '';
  const ext = extraerResultadoUnico(desdeEval);
  if (ext.error) return { texto, valido: false, error: ext.error, equipo };
  const resultado = ext.resultado;
  const despuesEval = ext.resto;

  let subKey = '';
  let sub = null;
  let colaZonas = '';

  if (!antesEval) {
    sub = (porDefecto?.[tipo] && subtipoDeTecla(tipo, porDefecto[tipo])) || null;
    colaZonas = despuesEval;
  } else {
    const ch0 = antesEval[0];
    const candidatoSub = subtipoDeTecla(tipo, ch0) || subtipoDeTecla(tipo, ch0.toLowerCase());
    const restoAntes = antesEval.slice(1);
    const ch0EsDigito = /^\d$/.test(ch0);
    if (candidatoSub && (!ch0EsDigito || !restoAntes || restoAntes.startsWith('~') || restoAntes.startsWith('^'))) {
      subKey = ch0;
      sub = candidatoSub;
      if (restoAntes && despuesEval) return { texto, valido: false, error: 'Zonas duplicadas en el código', equipo };
      colaZonas = restoAntes || despuesEval;
    } else if (/^[1-9~^]/.test(antesEval) && !despuesEval) {
      sub = (porDefecto?.[tipo] && subtipoDeTecla(tipo, porDefecto[tipo])) || null;
      colaZonas = antesEval;
    } else {
      return { texto, valido: false, error: `«${ch0}» no es un subtipo de ${tipo}`, equipo };
    }
  }

  if (resultado && !(RESULTADOS_POR_ACCION[tipo] || []).includes(resultado)) {
    return { texto, valido: false, error: `«${resultado}» no es un resultado válido para ${tipo}`, equipo };
  }

  const zonas = interpretarZonas(colaZonas, {
    tipo,
    origenDefecto: sub?.key === 'i' && tipo === 'ataque' ? 6 : 0,
    esSaquePrevioPunto: ctx.siguienteSeparador === '.'
  });
  if (!zonas.valido) return { texto, valido: false, error: zonas.error, equipo };

  return {
    texto, valido: true, sistema: 'volleystats', equipo, dorsal: Number(dorsal), letra, tipo,
    subKey: sub?.key || '', subtipo: sub?.label || '', subtipoDefecto: !subKey && !!sub,
    resultado: resultado || null,
    zonaOrigen: zonas.zonaOrigen, zonaDestino: zonas.zonaDestino,
    subzonaDestino: zonas.subzonaDestino, conoDestino: zonas.conoDestino
  };
}

function formatearSubtipoColocacionDV({ llamada, tempo, destinoColocacion, llamadasMap }) {
  const partes = [];
  if (llamada) {
    const desc = llamadasMap?.[llamada] || LLAMADAS_COLOCADOR_DV[llamada] || '';
    partes.push(desc ? `${llamada} · ${desc}` : llamada);
  } else if (tempo) {
    partes.push(tempoDeTeclaDV('colocacion', tempo)?.label || tempo);
  }
  if (destinoColocacion && DESTINOS_COLOCACION_DV[destinoColocacion]) {
    partes.push(DESTINOS_COLOCACION_DV[destinoColocacion]);
  }
  return partes.join(' · ');
}

function intentarLlamadaSinDorsal(resto, llamadasMap) {
  const ext = extraerResultadoUnico(resto);
  if (ext.error) return null;
  const limpia = ext.resto.replace(/~00$/, '');
  let rem = limpia;
  let zonaOrigen = 0;
  let subzonaOrigen = '';
  const mPre = /^([1-9])([A-Da-d])?(.+)$/.exec(rem);
  if (mPre && llamadasMap[mPre[3].slice(0, 2).toUpperCase()]) {
    zonaOrigen = Number(mPre[1]);
    subzonaOrigen = (mPre[2] || '').toUpperCase();
    rem = mPre[3];
  }
  const cand = rem.slice(0, 2).toUpperCase();
  if (!llamadasMap[cand]) return null;
  rem = rem.slice(2);
  if (!zonaOrigen) {
    const mPost = /^([1-9])([A-Da-d])?(.*)$/.exec(rem);
    if (mPost) {
      zonaOrigen = Number(mPost[1]);
      subzonaOrigen = (mPost[2] || '').toUpperCase();
      rem = mPost[3];
    }
  }
  let destinoColocacion = '';
  if (/^[FCBPS]$/i.test(rem)) {
    destinoColocacion = rem.toUpperCase();
    rem = '';
  }
  if (rem) return null;
  return { llamada: cand, zonaOrigen, subzonaOrigen, destinoColocacion, resultado: ext.resultado || null };
}

function parsearColaColocacionDV(cola, llamadasMap, tempoInicial = '') {
  const ext = extraerResultadoUnico(cola);
  if (ext.error) return { valido: false, error: ext.error };
  let rem = ext.resto.replace(/~00$/, '');
  let tempo = tempoInicial;
  if (!tempo && /^[HMQTUNO]/i.test(rem) && !llamadasMap[rem.slice(0, 2).toUpperCase()]) {
    tempo = rem[0].toUpperCase();
    rem = rem.slice(1);
  }
  let zonaOrigen = 0;
  let subzonaOrigen = '';
  let zonaDestino = 0;
  let subzonaDestino = '';
  let llamada = '';
  let destinoColocacion = '';

  const mZonaYCall = /^([1-9])([A-Da-d])?(.+)$/.exec(rem);
  if (mZonaYCall && llamadasMap[mZonaYCall[3].slice(0, 2).toUpperCase()]) {
    zonaOrigen = Number(mZonaYCall[1]);
    subzonaOrigen = (mZonaYCall[2] || '').toUpperCase();
    llamada = mZonaYCall[3].slice(0, 2).toUpperCase();
    rem = mZonaYCall[3].slice(2);
  } else if (llamadasMap[rem.slice(0, 2).toUpperCase()]) {
    llamada = rem.slice(0, 2).toUpperCase();
    rem = rem.slice(2);
    const mZonaPost = /^([1-9])([A-Da-d])?(.*)$/.exec(rem);
    if (mZonaPost) {
      zonaOrigen = Number(mZonaPost[1]);
      subzonaOrigen = (mZonaPost[2] || '').toUpperCase();
      rem = mZonaPost[3];
    }
  }

  if (llamada) {
    if (/^[FCBPS]$/i.test(rem)) {
      destinoColocacion = rem.toUpperCase();
      rem = '';
    }
    if (rem) return { valido: false, error: `Sufijo no válido en colocación «${rem}»` };
  } else if (rem) {
    if (/[FPS]$/i.test(rem) && /^[1-9]/.test(rem)) {
      destinoColocacion = rem.slice(-1).toUpperCase();
      rem = rem.slice(0, -1);
    }
    const z = interpretarZonas(rem, { tipo: 'colocacion' });
    if (!z.valido) return { valido: false, error: z.error };
    zonaOrigen = z.zonaOrigen;
    subzonaOrigen = z.subzonaOrigen;
    zonaDestino = z.zonaDestino;
    subzonaDestino = z.subzonaDestino;
  }

  return {
    valido: true,
    tempo,
    llamada,
    destinoColocacion,
    resultado: ext.resultado || null,
    zonaOrigen,
    subzonaOrigen,
    zonaDestino,
    subzonaDestino
  };
}

function parsearCodigoDV(texto, porDefecto = {}, ctx = {}) {
  if (/^(\*)?p$/i.test(texto)) return { texto, valido: true, sistema: 'datavolley', punto: 'local', equipo: 'local' };
  if (/^ap$/i.test(texto)) return { texto, valido: true, sistema: 'datavolley', punto: 'rival', equipo: 'rival' };

  const llamadasMap = obtenerLlamadasDV(ctx.llamadasColocador);
  const combinacionesMap = obtenerCombinacionesDV(ctx.combinacionesAtaque);

  let equipo = ctx.equipoImplicito || 'local';
  let prefijoExplicito = false;
  let resto = texto;
  const esPrefijoRival = /^a(?=\d)/i.test(resto) || (/^a/i.test(resto) && Boolean(llamadasMap[resto.slice(1, 3).toUpperCase()]));
  if (esPrefijoRival) {
    equipo = 'rival';
    prefijoExplicito = true;
    resto = resto.slice(1);
  } else if (resto.startsWith('*')) {
    equipo = 'local';
    prefijoExplicito = true;
    resto = resto.slice(1);
  }

  // Llamada del colocador sin dorsal ni E (ej. K1, K1F, 3BK1, 3BK1F, a3BK1F)
  const llamadaSola = intentarLlamadaSinDorsal(resto, llamadasMap);
  if (llamadaSola) {
    const eqLlamada = prefijoExplicito
      ? equipo
      : (ctx.modo === 'avanzado' ? 'local' : (ctx.equipoPosesion || equipo));
    if (ctx.modo === 'avanzado' && eqLlamada === 'rival') {
      return { texto, valido: false, sistema: 'datavolley', error: 'Modo avanzado (1 equipo): usa ap para punto rival', equipo: eqLlamada };
    }
    const subtipo = formatearSubtipoColocacionDV({
      llamada: llamadaSola.llamada,
      destinoColocacion: llamadaSola.destinoColocacion,
      llamadasMap
    });
    return {
      texto, valido: true, sistema: 'datavolley', equipo: eqLlamada,
      dorsal: Number(ctx.colocadores?.[eqLlamada]) || 0,
      letra: 'E', tipo: 'colocacion',
      llamada: llamadaSola.llamada,
      destinoColocacion: llamadaSola.destinoColocacion,
      subKey: llamadaSola.llamada, subtipo, subtipoDefecto: false,
      resultado: llamadaSola.resultado,
      zonaOrigen: llamadaSola.zonaOrigen, subzonaOrigen: llamadaSola.subzonaOrigen,
      zonaDestino: 0, subzonaDestino: '', conoDestino: 0
    };
  }

  if (ctx.modo === 'avanzado' && equipo === 'rival') {
    return { texto, valido: false, sistema: 'datavolley', error: 'Modo avanzado (1 equipo): usa ap para punto rival', equipo };
  }

  const mDorsal = /^(\d{1,2})(.*)$/.exec(resto);
  if (!mDorsal) return { texto, valido: false, sistema: 'datavolley', error: 'Código DataVolley no reconocido', equipo };
  const dorsal = Number(mDorsal[1]);
  const cuerpo = mDorsal[2];
  if (!cuerpo && !ctx.accionImplicita) return { texto, valido: false, sistema: 'datavolley', error: 'Falta fundamento o evaluación', equipo };

  // Colocación explícita con dorsal (ej. 3EK1, a18eh3bk1f, 18E#3BK1F, 3K1)
  const empiezaConE = /^E(.*)$/i.exec(cuerpo);
  const empiezaConLlamada = !empiezaConE && llamadasMap[cuerpo.slice(0, 2).toUpperCase()];
  if (empiezaConE || empiezaConLlamada) {
    const colaCol = empiezaConE ? empiezaConE[1] : cuerpo;
    const col = parsearColaColocacionDV(colaCol, llamadasMap);
    if (!col.valido) return { texto, valido: false, sistema: 'datavolley', error: col.error, equipo };
    let tempoKey = col.tempo;
    let subtipoDefecto = false;
    if (!tempoKey && !col.llamada && porDefecto?.colocacion) {
      const def = tempoDeTeclaDV('colocacion', porDefecto.colocacion);
      if (def) { tempoKey = def.key; subtipoDefecto = true; }
    }
    const subtipo = formatearSubtipoColocacionDV({
      llamada: col.llamada,
      tempo: tempoKey,
      destinoColocacion: col.destinoColocacion,
      llamadasMap
    });
    return {
      texto, valido: true, sistema: 'datavolley', equipo, dorsal,
      letra: 'E', tipo: 'colocacion',
      combinacion: '', llamada: col.llamada, tempo: tempoKey, tipoGolpe: '',
      destinoColocacion: col.destinoColocacion,
      subKey: col.llamada || tempoKey || '', subtipo, subtipoDefecto,
      resultado: col.resultado,
      zonaOrigen: col.zonaOrigen, subzonaOrigen: col.subzonaOrigen,
      zonaDestino: col.zonaDestino, subzonaDestino: col.subzonaDestino, conoDestino: 0
    };
  }

  let letra = '';
  let tipo = '';
  let tempoKey = '';
  let combinacion = '';
  let llamada = '';
  let origenDefecto = 0;
  let cola = '';

  const cuerpoSinA = /^A(?=[A-Z][0-9A-Z])/i.test(cuerpo) ? cuerpo.slice(1) : cuerpo;
  const candComb = cuerpoSinA.slice(0, 2).toUpperCase();
  const infoComb = combinacionesMap[candComb] || null;
  const mAccion = !infoComb && /^([SRABDF])(.*)$/i.exec(cuerpo);

  if (infoComb) {
    letra = 'A';
    tipo = 'ataque';
    combinacion = candComb;
    tempoKey = infoComb.tempo;
    origenDefecto = infoComb.origen;
    cola = cuerpoSinA.slice(2);
  } else if (mAccion) {
    letra = mAccion[1].toUpperCase();
    tipo = LETRA_TIPO_DV[letra];
    cola = mAccion[2];
    const mTempo = /^([HMQTUNO])(.*)$/i.exec(cola);
    if (mTempo && tempoDeTeclaDV(tipo, mTempo[1])) {
      tempoKey = mTempo[1].toUpperCase();
      cola = mTempo[2];
    }
  } else if (ctx.accionImplicita === 'recepcion') {
    letra = 'R';
    tipo = 'recepcion';
    const mTempo = /^([HMQTUNO])(.*)$/i.exec(cuerpo);
    if (mTempo && tempoDeTeclaDV('recepcion', mTempo[1])) {
      tempoKey = mTempo[1].toUpperCase();
      cola = mTempo[2];
    } else {
      tempoKey = ctx.tempoPrevio || '';
      cola = cuerpo;
    }
  } else if (ctx.accionImplicita === 'defensa') {
    letra = 'D';
    tipo = 'defensa';
    const mTempo = /^([HMQTUNO])(.*)$/i.exec(cuerpo);
    if (mTempo && tempoDeTeclaDV('defensa', mTempo[1])) {
      tempoKey = mTempo[1].toUpperCase();
      cola = mTempo[2];
    } else {
      cola = cuerpo;
    }
  } else if (/^[HMQTUNO][#+!\-/=~^1-9]/i.test(cuerpo) || /^[#+!\-/=]/.test(cuerpo)) {
    // En Data Volley el fundamento por defecto cuando se omite la letra es Ataque.
    letra = 'A';
    tipo = 'ataque';
    const mTempo = /^([HMQTUNO])(.*)$/i.exec(cuerpo);
    if (mTempo) {
      tempoKey = mTempo[1].toUpperCase();
      cola = mTempo[2];
    } else {
      cola = cuerpo;
    }
  } else {
    return { texto, valido: false, sistema: 'datavolley', error: `Fundamento DataVolley no válido en «${texto}»`, equipo };
  }

  const ext = extraerResultadoUnico(cola);
  if (ext.error) return { texto, valido: false, sistema: 'datavolley', error: ext.error, equipo };
  const resultado = ext.resultado;
  let colaEspacial = ext.resto.replace(/~00$/, '');

  let tipoGolpe = '';
  if (tipo === 'ataque' && /[HPT]$/i.test(colaEspacial)) {
    tipoGolpe = colaEspacial.slice(-1).toUpperCase();
    colaEspacial = colaEspacial.slice(0, -1);
  }

  const zonas = interpretarZonas(colaEspacial, {
    tipo,
    origenDefecto,
    esSaquePrevioPunto: ctx.siguienteSeparador === '.',
    direccionAtaque: ctx.direccionAtaque
  });
  if (!zonas.valido) return { texto, valido: false, sistema: 'datavolley', error: zonas.error, equipo };

  if (tipo === 'ataque' && !zonas.zonaOrigen && (zonas.zonaDestino || zonas.conoDestino)) {
    const origenRol = Number(ctx.origenesAtaque?.[equipo]?.[dorsal]) || 0;
    if (origenRol) zonas.zonaOrigen = origenRol;
  }

  let subtipoDefecto = false;
  if (!tempoKey && !combinacion && !llamada && porDefecto?.[tipo]) {
    const def = tempoDeTeclaDV(tipo, porDefecto[tipo]);
    if (def) { tempoKey = def.key; subtipoDefecto = true; }
  }

  let subtipo = '';
  if (combinacion) subtipo = combinacionesMap[combinacion].label;
  else if (llamada) subtipo = llamadasMap[llamada];
  else if (tempoKey) subtipo = tempoDeTeclaDV(tipo, tempoKey)?.label || tempoKey;
  if (tipoGolpe && TIPOS_GOLPE_DV[tipoGolpe]) {
    subtipo = subtipo ? `${subtipo} · ${TIPOS_GOLPE_DV[tipoGolpe]}` : TIPOS_GOLPE_DV[tipoGolpe];
  }

  return {
    texto, valido: true, sistema: 'datavolley', equipo, dorsal, letra, tipo,
    combinacion, llamada, tempo: tempoKey, tipoGolpe, destinoColocacion: '',
    subKey: combinacion || llamada || tempoKey || '', subtipo, subtipoDefecto,
    resultado: resultado || null,
    zonaOrigen: zonas.zonaOrigen, subzonaOrigen: zonas.subzonaOrigen || '',
    zonaDestino: zonas.zonaDestino,
    subzonaDestino: zonas.subzonaDestino, conoDestino: zonas.conoDestino
  };
}

export function parsearCodigo(texto, porDefecto = {}, opciones = {}) {
  const cfg = normalizarOpciones(porDefecto, opciones);
  return cfg.sistema === 'datavolley'
    ? parsearCodigoDV(texto, cfg.porDefecto, cfg)
    : parsearCodigoVS(texto, cfg.porDefecto, cfg);
}

function propagarZonasCompuestas(codigos) {
  for (let i = 0; i < codigos.length - 1; i++) {
    const a = codigos[i];
    const b = codigos[i + 1];
    if (!a?.valido || !b?.valido || b.separador !== '.' || a.equipo === b.equipo) continue;
    if ((a.tipo === 'saque' || a.tipo === 'freeball') && (b.tipo === 'recepcion' || b.tipo === 'defensa')) {
      if (a.zonaOrigen && !b.zonaOrigen) b.zonaOrigen = a.zonaOrigen;
      if (b.zonaOrigen && !a.zonaOrigen) a.zonaOrigen = b.zonaOrigen;
      if (a.zonaDestino && !b.zonaDestino) {
        b.zonaDestino = a.zonaDestino;
        b.subzonaDestino = b.subzonaDestino || a.subzonaDestino || '';
      } else if (b.zonaDestino && !a.zonaDestino) {
        a.zonaDestino = b.zonaDestino;
        a.subzonaDestino = a.subzonaDestino || b.subzonaDestino || '';
      } else if (a.zonaDestino === b.zonaDestino) {
        const sub = a.subzonaDestino || b.subzonaDestino || '';
        a.subzonaDestino = sub;
        b.subzonaDestino = sub;
      }
    } else if (a.tipo === 'ataque' && b.tipo === 'defensa') {
      if (a.zonaDestino && !b.zonaDestino) {
        b.zonaDestino = a.zonaDestino;
        b.subzonaDestino = b.subzonaDestino || a.subzonaDestino || '';
      } else if (b.zonaDestino && !a.zonaDestino && !a.conoDestino) {
        a.zonaDestino = b.zonaDestino;
        a.subzonaDestino = a.subzonaDestino || b.subzonaDestino || '';
      }
    }
  }
  return codigos;
}

export function parsearCodigos(texto, porDefecto, opciones) {
  const cfg = normalizarOpciones(porDefecto, opciones);
  const { piezas } = trocearCodigos(texto);
  const resultado = [];
  for (let i = 0; i < piezas.length; i++) {
    const p = piezas[i];
    const previa = resultado[i - 1];
    const siguienteSep = piezas[i + 1]?.separador || null;
    let equipoImplicito = 'local';
    let equipoPosesion = 'local';
    let accionImplicita = null;
    let tempoPrevio = '';

    if (cfg.sistema === 'datavolley' && previa) {
      if (['recepcion', 'defensa', 'freeball', 'colocacion'].includes(previa.tipo)) {
        equipoPosesion = previa.equipo;
      }
      if (p.separador === '.') {
        equipoImplicito = cfg.modo === 'avanzado' ? 'rival' : otro(previa.equipo);
        if (previa.tipo === 'saque') { accionImplicita = 'recepcion'; tempoPrevio = previa.tempo || ''; }
        else if (previa.tipo === 'ataque') accionImplicita = 'defensa';
        else if (previa.tipo === 'freeball') accionImplicita = 'defensa';
      } else {
        equipoImplicito = 'local';
      }
    }

    const parsed = cfg.sistema === 'datavolley'
      ? parsearCodigoDV(p.texto, cfg.porDefecto, { ...cfg, equipoImplicito, equipoPosesion, accionImplicita, tempoPrevio, siguienteSeparador: siguienteSep })
      : parsearCodigoVS(p.texto, cfg.porDefecto, { ...cfg, siguienteSeparador: siguienteSep });

    resultado.push({ ...parsed, separador: p.separador });
  }
  return propagarZonasCompuestas(resultado);
}

export function deducirResultados(codigos, opciones = {}) {
  const esDV = opciones?.sistema === 'datavolley' || codigos.some((c) => c?.sistema === 'datavolley');
  const primeroMap = esDV ? PRIMERO_DESDE_SEGUNDO_DV : PRIMERO_DESDE_SEGUNDO_VS;
  const segundoMap = esDV ? SEGUNDO_DESDE_PRIMERO_DV : SEGUNDO_DESDE_PRIMERO_VS;

  const lista = codigos.map((c) => ({ ...c, deducido: false }));
  const acciones = lista.filter((c) => c.valido && c.tipo);
  const par = (a, b) => (a.equipo !== b.equipo ? `${a.tipo}>${b.tipo}` : null);
  for (let i = acciones.length - 2; i >= 0; i--) {
    const a = acciones[i]; const b = acciones[i + 1];
    const mapa = primeroMap[par(a, b)];
    if (!a.resultado && b.resultado && mapa?.[b.resultado]) { a.resultado = mapa[b.resultado]; a.deducido = true; }
  }
  for (let i = 0; i < acciones.length - 1; i++) {
    const a = acciones[i]; const b = acciones[i + 1];
    const mapa = segundoMap[par(a, b)];
    if (!b.resultado && a.resultado && mapa?.[a.resultado]) { b.resultado = mapa[a.resultado]; b.deducido = true; }
  }
  acciones.forEach((c) => {
    const permitidos = c.sistema === 'datavolley' ? RESULTADOS_CODIGO : (RESULTADOS_POR_ACCION[c.tipo] || []);
    if (c.resultado && !permitidos.includes(c.resultado)) c.resultado = null;
    if (!c.resultado) { c.resultado = permitidos.includes('+') ? '+' : permitidos[0]; c.deducido = true; }
  });
  return lista;
}

export function ganadorCodigo(c) {
  if (!c?.valido) return null;
  if (c.punto) return c.punto;
  const { anota } = resolverPunto(c.tipo, c.resultado, c.subtipo);
  if (!anota) return null;
  return c.equipo === 'local' ? anota : otro(anota);
}

export function analizarPunto(texto, porDefecto, opciones) {
  const cfg = normalizarOpciones(porDefecto, opciones);
  const codigos = deducirResultados(parsearCodigos(texto, cfg), cfg);
  const avisos = codigos.filter((c) => !c.valido).map((c) => `${c.texto}: ${c.error}`);
  let ganador = null;
  let cierre = -1;
  codigos.forEach((c, i) => {
    if (ganador) return;
    const g = ganadorCodigo(c);
    if (g) { ganador = g; cierre = i; }
  });
  const siguiente = cierre >= 0 ? codigos[cierre + 1] : null;
  const cierreCompuesto = Boolean(siguiente?.valido && siguiente.separador === '.' && ganadorCodigo(siguiente) === ganador);
  const indiceUltimoCierre = cierreCompuesto ? cierre + 1 : cierre;
  if (indiceUltimoCierre >= 0 && codigos.slice(indiceUltimoCierre + 1).some((c) => c.valido && c.tipo)) {
    avisos.push('Hay acciones después de la que cierra el punto');
  }
  const primera = codigos.find((c) => c.valido && c.tipo);
  let saque = null;
  if (primera?.tipo === 'saque') saque = primera.equipo;
  else if (primera?.tipo === 'recepcion') saque = otro(primera.equipo);
  return { codigos, ganador, cierre, avisos, saque };
}

export function estadoEscritura(textoAntes, opciones = {}) {
  const sistema = opciones?.sistema === 'datavolley' ? 'datavolley' : 'volleystats';
  const modo = opciones?.modo || 'complejo';
  const { piezas, separadorFinal } = trocearCodigos(textoAntes);
  const terminaEnSeparador = separadorFinal !== null || !textoAntes;
  const enCurso = terminaEnSeparador ? '' : piezas[piezas.length - 1].texto;
  const previas = terminaEnSeparador ? piezas : piezas.slice(0, -1);
  const separador = terminaEnSeparador ? separadorFinal : piezas[piezas.length - 1].separador;

  if (sistema === 'datavolley') {
    const parseadasPrevias = previas.length ? parsearCodigos(previas.map((p, i) => (i === 0 ? p.texto : (p.separador || ' ') + p.texto)).join(''), {}, { sistema: 'datavolley', modo }) : [];
    const ultimaPrevia = parseadasPrevias[parseadasPrevias.length - 1];
    let equipo = 'local';
    if (modo === 'avanzado') {
      equipo = /^ap$/i.test(enCurso) ? 'rival' : 'local';
    } else if (/^a/i.test(enCurso)) {
      equipo = 'rival';
    } else if (enCurso.startsWith('*')) {
      equipo = 'local';
    } else if (enCurso && /^\d/.test(enCurso)) {
      equipo = separador === '.' && ultimaPrevia ? otro(ultimaPrevia.equipo) : 'local';
    } else if (ultimaPrevia) {
      equipo = separador === '.' ? otro(ultimaPrevia.equipo) : ultimaPrevia.equipo;
    }

    let accionImplicita = null;
    if (separador === '.' && ultimaPrevia) {
      if (ultimaPrevia.tipo === 'saque') accionImplicita = 'recepcion';
      else if (ultimaPrevia.tipo === 'ataque') accionImplicita = 'defensa';
      else if (ultimaPrevia.tipo === 'freeball') accionImplicita = 'defensa';
    }

    const llamadasMap = obtenerLlamadasDV(opciones?.llamadasColocador);
    const combinacionesMap = obtenerCombinacionesDV(opciones?.combinacionesAtaque);
    const combKeys = Object.keys(combinacionesMap).join('|');
    const callKeys = Object.keys(llamadasMap).join('|');
    const reComb = combKeys ? new RegExp(`^[a*]?\\d{1,2}A?(?:${combKeys})`, 'i') : null;
    const reCall = callKeys ? new RegExp(`^[a*]?(?:\\d{1,2}E?|[1-9][A-D]?)?(?:${callKeys})`, 'i') : null;
    const reSubtipo = new RegExp(`^[a*]?\\d{1,2}(?:A?(?:${combKeys || 'V5'})|E?(?:${callKeys || 'K1'})|[SREABDF][HMQTUNO])$`, 'i');

    let fase = 'inicio';
    if (enCurso === 'a' || enCurso === 'A' || enCurso === '*') fase = 'prefijo';
    else if (/^[a*]?\d{1,2}$/i.test(enCurso)) fase = 'dorsal';
    else if (/^[a*]?\d{1,2}[SREABDF]$/i.test(enCurso)) fase = 'accion';
    else if (reSubtipo.test(enCurso)) fase = 'subtipo';
    else if (/[#+!\-/=]/.test(enCurso)) fase = 'fin';
    else if (enCurso) fase = 'otro';

    const letraMatch = /^[a*]?\d{1,2}([SREABDF])/i.exec(enCurso)?.[1]?.toUpperCase();
    const esComb = Boolean(reComb?.test(enCurso));
    const esCall = Boolean(reCall?.test(enCurso));
    const tipo = esComb ? 'ataque' : esCall ? 'colocacion' : (letraMatch ? LETRA_TIPO_DV[letraMatch] : accionImplicita);
    return { enCurso, fase, equipo, tipo, separador, accionImplicita, sistema };
  }

  const anterior = previas[previas.length - 1];
  let equipo = 'local';
  if (modo === 'avanzado') {
    equipo = enCurso === '*p' ? 'rival' : 'local';
  } else if (enCurso.startsWith('*')) equipo = 'rival';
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
  return { enCurso, fase, equipo, tipo: letra ? LETRA_TIPO[letra] : null, separador, accionImplicita: null, sistema };
}

export function etiquetaZona(c) {
  const ori = Number(c?.zonaOrigen ?? c?.zona_origen) || 0;
  const subOri = String(c?.subzonaOrigen ?? c?.subzona_origen ?? '').toUpperCase();
  const dst = Number(c?.zonaDestino ?? c?.zona_destino) || 0;
  const sub = String(c?.subzonaDestino ?? c?.subzona_destino ?? '').toUpperCase();
  const cono = Number(c?.conoDestino ?? c?.cono_destino) || 0;
  if (cono) return ori ? `Z${ori}${subOri}→C${cono}` : `Cono ${cono}`;
  if (ori && dst) return `Z${ori}${subOri}→Z${dst}${sub}`;
  if (dst) return `Z${dst}${sub}`;
  if (ori) return `Z${ori}${subOri}`;
  return '';
}

function sufijoZonasCodigo(ori, dst, sub, cono, omitirOrigen = false, subOri = '') {
  const oriTxt = ori ? `${ori}${subOri}` : '';
  if (cono) return ori && !omitirOrigen ? `${oriTxt}^${cono}` : `^${cono}`;
  if (ori && dst) return omitirOrigen ? `${dst}${sub}` : `${oriTxt}${dst}${sub}`;
  if (dst) return `${dst}${sub}`;
  if (ori && !omitirOrigen) return subOri ? oriTxt : `${ori}~`;
  return '';
}

export function formatearCodigoNormalizado(c, opciones = {}) {
  const sistema = c?.sistema || (opciones?.sistema === 'datavolley' ? 'datavolley' : 'volleystats');
  const ori = Number(c?.zonaOrigen) || 0;
  const subOri = String(c?.subzonaOrigen || '').toUpperCase();
  const dst = Number(c?.zonaDestino) || 0;
  const sub = String(c?.subzonaDestino || '').toUpperCase();
  const cono = Number(c?.conoDestino) || 0;

  if (sistema === 'datavolley') {
    if (c.punto) return c.punto === 'rival' ? 'ap' : '*p';
    const pre = c.equipo === 'rival' ? 'a' : '';
    if (c.llamada) {
      const oriTxt = ori ? `${ori}${subOri}` : '';
      const destCol = c.destinoColocacion || '';
      if (c.dorsal) {
        return `${pre}${c.dorsal}E${c.tempo || ''}${oriTxt}${c.llamada}${destCol}${c.resultado || ''}`;
      }
      return `${pre}${oriTxt}${c.llamada}${destCol}${c.resultado || ''}`;
    }
    const cuerpo = c.combinacion
      ? c.combinacion
      : `${c.letra || TIPO_LETRA_DV[c.tipo] || 'A'}${c.tempo || ''}`;
    const combMap = obtenerCombinacionesDV(opciones?.combinacionesAtaque);
    const origenComb = c.combinacion ? combMap[c.combinacion]?.origen : 0;
    const zonas = sufijoZonasCodigo(ori, dst, sub, cono, !!origenComb && ori === origenComb && !subOri, subOri);
    const dorsalTxt = c.dorsal ? String(c.dorsal) : '0';
    return `${pre}${dorsalTxt}${cuerpo}${c.resultado || ''}${zonas}${c.tipoGolpe || ''}`;
  }

  if (c.punto) return c.punto === 'rival' ? '*p' : 'p';
  const pre = c.equipo === 'rival' ? '*' : '';
  const zonas = sufijoZonasCodigo(ori, dst, sub, cono, false, subOri);
  return `${pre}${c.dorsal}${c.letra || TIPO_LETRA[c.tipo] || ''}${c.subKey || ''}${c.resultado || ''}${zonas}`;
}

export function codigoDeAccion(a, opciones = {}) {
  if (a.codigo) return a.codigo;
  const sistema = opciones?.sistema === 'datavolley' ? 'datavolley' : 'volleystats';
  const ori = Number(a.zona_origen) || 0;
  const dst = Number(a.zona_destino) || 0;
  const sub = String(a.subzona_destino || '').toUpperCase();
  const cono = Number(a.cono_destino) || 0;

  if (sistema === 'datavolley') {
    const letra = TIPO_LETRA_DV[a.tipo_accion];
    if (!letra) return '';
    const mComb = /\(([VXCP][0-9PFD B R])\)/.exec(a.subtipo || '');
    const mTempo = /\(([HMQTUNO])\)/.exec(a.subtipo || '');
    return formatearCodigoNormalizado({
      sistema: 'datavolley',
      equipo: a.equipo === 'rival' ? 'rival' : 'local',
      dorsal: a.dorsal,
      tipo: a.tipo_accion,
      letra,
      combinacion: mComb ? mComb[1] : '',
      tempo: mTempo ? mTempo[1] : '',
      resultado: a.resultado || '',
      zonaOrigen: ori, zonaDestino: dst, subzonaDestino: sub, conoDestino: cono
    });
  }

  const letra = TIPO_LETRA[a.tipo_accion];
  if (!letra) return '';
  const etiqueta = String(a.subtipo || '').split('·')[0].trim();
  const subKey = (SUBTIPOS_PISTA[a.tipo_accion] || []).find((s) => s.label === etiqueta)?.key || '';
  return formatearCodigoNormalizado({
    sistema: 'volleystats',
    equipo: a.equipo === 'rival' ? 'rival' : 'local',
    dorsal: a.dorsal,
    tipo: a.tipo_accion,
    letra,
    subKey,
    resultado: a.resultado || '',
    zonaOrigen: ori, zonaDestino: dst, subzonaDestino: sub, conoDestino: cono
  });
}

// ---- Rotaciones del 5-1 ----

export const ROLES_DESDE_COLOCADOR = ['colocador', 'receptor', 'central', 'opuesto', 'receptor', 'central'];
export const TECLAS_POSICION = {
  1: { roles: ['colocador', 'opuesto'], zaguero: true },
  2: { roles: ['colocador', 'opuesto'], zaguero: false },
  3: { roles: ['central'], zaguero: false },
  4: { roles: ['receptor'], zaguero: false },
  5: { roles: ['central'], zaguero: true },
  6: { roles: ['receptor'], zaguero: true }
};
const ES_ZAGUERO = (pos) => pos === 1 || pos === 5 || pos === 6;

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

export function rotacionDeColocador(lineup, colocador) {
  const p = Object.keys(lineup).map(Number).find((pos) => Number(lineup[pos]) === Number(colocador));
  return p || null;
}

export function resolverColocadorEnPista({ lineupActual = {}, roster = [], colocadorActivo = null, rotacionActual = 1 }) {
  const posDe = (d) => {
    const p = Object.keys(lineupActual).map(Number).find((pos) => Number(lineupActual[pos]) === Number(d));
    return p || null;
  };
  const dorsales = Object.values(lineupActual).map(Number).filter(Number.isFinite);
  if (colocadorActivo != null && dorsales.includes(Number(colocadorActivo))) {
    return { dorsal: Number(colocadorActivo), pos: posDe(colocadorActivo), ambiguo: false };
  }
  const colocadores = dorsales.filter((d) => {
    const j = roster.find((r) => Number(r.dorsal) === d);
    return j?.posicion && j.posicion.trim().toLowerCase() === 'colocador';
  });
  if (colocadores.length === 1) {
    return { dorsal: colocadores[0], pos: posDe(colocadores[0]), ambiguo: false };
  }
  const posFallback = Number(rotacionActual) || 1;
  const dorsalFallback = lineupActual[posFallback] != null
    ? Number(lineupActual[posFallback])
    : (colocadores[0] ?? null);
  return { dorsal: dorsalFallback, pos: posFallback, ambiguo: true, colocadores };
}

export function dorsalPorTeclaLocal(n, { lineupActual = {}, roster = [], colocadorActivo = null, rotacionActual = 1 }) {
  const def = TECLAS_POSICION[n];
  if (!def || !Object.keys(lineupActual).length) return null;
  const { pos: posColocador } = resolverColocadorEnPista({ lineupActual, roster, colocadorActivo, rotacionActual });
  if (!posColocador) return null;
  for (let posNum = 1; posNum <= 6; posNum++) {
    const rol = ROLES_DESDE_COLOCADOR[(posNum - posColocador + 6) % 6];
    if (ES_ZAGUERO(posNum) === def.zaguero && def.roles.includes(rol)) {
      return lineupActual[posNum] ?? null;
    }
  }
  return null;
}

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
