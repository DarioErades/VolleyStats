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
  V5: { codigo: 'V5', tempo: 'H', origen: 4, label: 'Alta Z4 (V5)' },
  V6: { codigo: 'V6', tempo: 'H', origen: 2, label: 'Alta Z2 (V6)' },
  V8: { codigo: 'V8', tempo: 'H', origen: 1, label: 'Alta Z1 Zag. (V8)', zaguero: true },
  VP: { codigo: 'VP', tempo: 'H', origen: 6, label: 'Pipe alta Z6 (VP)', zaguero: true },
  V0: { codigo: 'V0', tempo: 'H', origen: 5, label: 'Alta Z5 Zag. (V0)', zaguero: true },
  V3: { codigo: 'V3', tempo: 'H', origen: 3, label: 'Alta Z3 (V3)' },
  X5: { codigo: 'X5', tempo: 'T', origen: 4, label: 'Rápida Z4 (X5)' },
  X6: { codigo: 'X6', tempo: 'T', origen: 2, label: 'Rápida Z2 (X6)' },
  X8: { codigo: 'X8', tempo: 'T', origen: 1, label: 'Rápida Z1 Zag. (X8)', zaguero: true },
  XP: { codigo: 'XP', tempo: 'T', origen: 6, label: 'Pipe rápida Z6 (XP)', zaguero: true },
  X0: { codigo: 'X0', tempo: 'T', origen: 5, label: 'Rápida Z5 Zag. (X0)', zaguero: true },
  X1: { codigo: 'X1', tempo: 'Q', origen: 3, label: '1er tiempo delante (X1)' },
  X2: { codigo: 'X2', tempo: 'Q', origen: 3, label: '1er tiempo detrás (X2)' },
  X7: { codigo: 'X7', tempo: 'Q', origen: 3, label: 'Corta 31 / hueco (X7)' },
  X3: { codigo: 'X3', tempo: 'M', origen: 3, label: 'Semirrápida Z3 (X3)' },
  X4: { codigo: 'X4', tempo: 'Q', origen: 2, label: 'Corta en Z2 (X4)' },
  X9: { codigo: 'X9', tempo: 'M', origen: 4, label: 'Semirrápida int. Z4 (X9)' },
  CF: { codigo: 'CF', tempo: 'N', origen: 2, label: 'Fast corta Z2 (CF)' },
  CD: { codigo: 'CD', tempo: 'N', origen: 2, label: 'Fast larga Z2 (CD)' },
  CB: { codigo: 'CB', tempo: 'N', origen: 3, label: 'Fast detrás Z3 (CB)' },
  PP: { codigo: 'PP', tempo: 'O', origen: 3, label: '2º toque colocador (PP)' },
  PR: { codigo: 'PR', tempo: 'O', origen: 3, label: '1er toque / vendida (PR)' }
};

export const LLAMADAS_COLOCADOR_DV = {
  K1: 'K1 (1er tiempo delante)',
  K2: 'K2 (1er tiempo detrás)',
  K7: 'K7 (Corta 31 / hueco)',
  KC: 'KC (Fast / Slide)',
  KE: 'KE (Sin primer tiempo)',
  KP: 'KP (Pipe)'
};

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
      origenesAtaque: porDefecto.origenesAtaque || {}
    };
  }
  return {
    porDefecto: porDefecto || {},
    sistema: opciones?.sistema === 'datavolley' ? 'datavolley' : 'volleystats',
    modo: opciones?.modo || 'complejo',
    direccionAtaque: opciones?.direccionAtaque === 'conos' ? 'conos' : 'zonas',
    colocadores: opciones?.colocadores || {},
    origenesAtaque: opciones?.origenesAtaque || {}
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

// Interpreta sufijos espaciales: zonas 1-9, subzonas A-D, omisión con ~ y conos ^1..^8 (o modo conos).
function interpretarZonas(cola, { tipo, origenDefecto = 0, esSaquePrevioPunto = false, direccionAtaque = 'zonas' } = {}) {
  const limpia = String(cola || '').replace(/~00$/, '').replace(/~+/g, '~');
  if (!limpia || limpia === '~') {
    return { valido: true, zonaOrigen: origenDefecto, zonaDestino: 0, subzonaDestino: '', conoDestino: 0 };
  }
  let m = /^\^([1-8])$/.exec(limpia);
  if (m) return { valido: true, zonaOrigen: origenDefecto, zonaDestino: 0, subzonaDestino: '', conoDestino: Number(m[1]) };

  m = /^([1-9])\^([1-8])$/.exec(limpia);
  if (m) return { valido: true, zonaOrigen: Number(m[1]), zonaDestino: 0, subzonaDestino: '', conoDestino: Number(m[2]) };

  m = /^~([1-9])([A-Da-d])?$/.exec(limpia);
  if (m) {
    const z = Number(m[1]);
    const sub = (m[2] || '').toUpperCase();
    if (tipo === 'ataque' && direccionAtaque === 'conos' && !sub) {
      if (z > 8) return { valido: false, error: 'Los conos de ataque van del 1 al 8' };
      return { valido: true, zonaOrigen: origenDefecto, zonaDestino: 0, subzonaDestino: '', conoDestino: z };
    }
    return { valido: true, zonaOrigen: origenDefecto, zonaDestino: z, subzonaDestino: sub, conoDestino: 0 };
  }

  m = /^([1-9])~$/.exec(limpia);
  if (m) return { valido: true, zonaOrigen: Number(m[1]), zonaDestino: 0, subzonaDestino: '', conoDestino: 0 };

  m = /^~?([1-9])~?([1-9])([A-Da-d])?~?$/.exec(limpia);
  if (m) {
    const ori = Number(m[1]);
    const dst = Number(m[2]);
    const sub = (m[3] || '').toUpperCase();
    if (tipo === 'ataque' && direccionAtaque === 'conos' && !sub) {
      if (dst > 8) return { valido: false, error: 'Los conos de ataque van del 1 al 8' };
      return { valido: true, zonaOrigen: ori, zonaDestino: 0, subzonaDestino: '', conoDestino: dst };
    }
    return { valido: true, zonaOrigen: ori, zonaDestino: dst, subzonaDestino: sub, conoDestino: 0 };
  }

  m = /^([1-9])([A-Da-d])?~?$/.exec(limpia);
  if (m) {
    const z = Number(m[1]);
    const sub = (m[2] || '').toUpperCase();
    if (tipo === 'saque' && esSaquePrevioPunto && !sub) {
      return { valido: true, zonaOrigen: z, zonaDestino: 0, subzonaDestino: '', conoDestino: 0 };
    }
    if (tipo === 'ataque' && direccionAtaque === 'conos' && !sub) {
      if (z > 8) return { valido: false, error: 'Los conos de ataque van del 1 al 8' };
      return { valido: true, zonaOrigen: origenDefecto, zonaDestino: 0, subzonaDestino: '', conoDestino: z };
    }
    return { valido: true, zonaOrigen: origenDefecto, zonaDestino: z, subzonaDestino: sub, conoDestino: 0 };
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

function parsearCodigoDV(texto, porDefecto = {}, ctx = {}) {
  if (/^(\*)?p$/i.test(texto)) return { texto, valido: true, sistema: 'datavolley', punto: 'local', equipo: 'local' };
  if (/^ap$/i.test(texto)) return { texto, valido: true, sistema: 'datavolley', punto: 'rival', equipo: 'rival' };

  let equipo = ctx.equipoImplicito || 'local';
  let resto = texto;
  if (/^a(?=\d|k[127cep])/i.test(resto)) {
    equipo = 'rival';
    resto = resto.slice(1);
  } else if (resto.startsWith('*')) {
    equipo = 'local';
    resto = resto.slice(1);
  }

  if (ctx.modo === 'avanzado' && equipo === 'rival') {
    return { texto, valido: false, sistema: 'datavolley', error: 'Modo avanzado (1 equipo): usa ap para punto rival', equipo };
  }

  // Llamada del colocador sin dorsal (K1, K2, K7, KC, KE, KP)
  const mLlamadaSola = /^(K[127CEP])([#+!\-/=])?$/i.exec(resto);
  if (mLlamadaSola) {
    const llamada = mLlamadaSola[1].toUpperCase();
    return {
      texto, valido: true, sistema: 'datavolley', equipo,
      dorsal: Number(ctx.colocadores?.[equipo]) || 0,
      letra: 'E', tipo: 'colocacion', llamada,
      subKey: llamada, subtipo: LLAMADAS_COLOCADOR_DV[llamada], subtipoDefecto: false,
      resultado: mLlamadaSola[2] || null,
      zonaOrigen: 0, zonaDestino: 0, subzonaDestino: '', conoDestino: 0
    };
  }

  const mDorsal = /^(\d{1,2})(.*)$/.exec(resto);
  if (!mDorsal) return { texto, valido: false, sistema: 'datavolley', error: 'Código DataVolley no reconocido', equipo };
  const dorsal = Number(mDorsal[1]);
  const cuerpo = mDorsal[2];
  if (!cuerpo && !ctx.accionImplicita) return { texto, valido: false, sistema: 'datavolley', error: 'Falta fundamento o evaluación', equipo };

  let letra = '';
  let tipo = '';
  let tempoKey = '';
  let combinacion = '';
  let llamada = '';
  let origenDefecto = 0;
  let cola = '';

  const mColocacion = /^E?(K[127CEP])(.*)$/i.exec(cuerpo);
  const mCombinacion = !mColocacion && /^A?(V[568P03]|X[123456789P0]|C[FDB]|P[PR])(.*)$/i.exec(cuerpo);
  const mAccion = !mColocacion && !mCombinacion && /^([SREABDF])(.*)$/i.exec(cuerpo);

  if (mColocacion) {
    letra = 'E';
    tipo = 'colocacion';
    llamada = mColocacion[1].toUpperCase();
    cola = mColocacion[2];
  } else if (mCombinacion) {
    letra = 'A';
    tipo = 'ataque';
    combinacion = mCombinacion[1].toUpperCase();
    const info = COMBINACIONES_ATAQUE_DV[combinacion];
    tempoKey = info.tempo;
    origenDefecto = info.origen;
    cola = mCombinacion[2];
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
  if (combinacion) subtipo = COMBINACIONES_ATAQUE_DV[combinacion].label;
  else if (llamada) subtipo = LLAMADAS_COLOCADOR_DV[llamada];
  else if (tempoKey) subtipo = tempoDeTeclaDV(tipo, tempoKey)?.label || tempoKey;
  if (tipoGolpe && TIPOS_GOLPE_DV[tipoGolpe]) {
    subtipo = subtipo ? `${subtipo} · ${TIPOS_GOLPE_DV[tipoGolpe]}` : TIPOS_GOLPE_DV[tipoGolpe];
  }

  return {
    texto, valido: true, sistema: 'datavolley', equipo, dorsal, letra, tipo,
    combinacion, llamada, tempo: tempoKey, tipoGolpe,
    subKey: combinacion || llamada || tempoKey || '', subtipo, subtipoDefecto,
    resultado: resultado || null,
    zonaOrigen: zonas.zonaOrigen, zonaDestino: zonas.zonaDestino,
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
    let accionImplicita = null;
    let tempoPrevio = '';

    if (cfg.sistema === 'datavolley' && previa) {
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
      ? parsearCodigoDV(p.texto, cfg.porDefecto, { ...cfg, equipoImplicito, accionImplicita, tempoPrevio, siguienteSeparador: siguienteSep })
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
  if (cierre >= 0 && codigos.slice(cierre + 1).some((c) => c.valido && c.tipo)) {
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

    let fase = 'inicio';
    if (enCurso === 'a' || enCurso === 'A' || enCurso === '*') fase = 'prefijo';
    else if (/^[a*]?\d{1,2}$/i.test(enCurso)) fase = 'dorsal';
    else if (/^[a*]?\d{1,2}[SREABDF]$/i.test(enCurso)) fase = 'accion';
    else if (/^[a*]?\d{1,2}(?:A?(?:V[568P03]|X[123456789P0]|C[FDB]|P[PR])|E?K[127CEP]|[SREABDF][HMQTUNO])$/i.test(enCurso)) fase = 'subtipo';
    else if (/[#+!\-/=]/.test(enCurso)) fase = 'fin';
    else if (enCurso) fase = 'otro';

    const letraMatch = /^[a*]?\d{1,2}([SREABDF])/i.exec(enCurso)?.[1]?.toUpperCase();
    const esComb = /^[a*]?\d{1,2}A?(?:V[568P03]|X[123456789P0]|C[FDB]|P[PR])/i.test(enCurso);
    const esCall = /^[a*]?(?:\d{1,2}E?)?K[127CEP]/i.test(enCurso);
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
  const dst = Number(c?.zonaDestino ?? c?.zona_destino) || 0;
  const sub = String(c?.subzonaDestino ?? c?.subzona_destino ?? '').toUpperCase();
  const cono = Number(c?.conoDestino ?? c?.cono_destino) || 0;
  if (cono) return ori ? `Z${ori}→C${cono}` : `Cono ${cono}`;
  if (ori && dst) return `Z${ori}→Z${dst}${sub}`;
  if (dst) return `Z${dst}${sub}`;
  if (ori) return `Z${ori}`;
  return '';
}

function sufijoZonasCodigo(ori, dst, sub, cono, omitirOrigen = false) {
  if (cono) return ori && !omitirOrigen ? `${ori}^${cono}` : `^${cono}`;
  if (ori && dst) return omitirOrigen ? `${dst}${sub}` : `${ori}${dst}${sub}`;
  if (dst) return `${dst}${sub}`;
  if (ori && !omitirOrigen) return `${ori}~`;
  return '';
}

export function formatearCodigoNormalizado(c, opciones = {}) {
  const sistema = c?.sistema || (opciones?.sistema === 'datavolley' ? 'datavolley' : 'volleystats');
  const ori = Number(c?.zonaOrigen) || 0;
  const dst = Number(c?.zonaDestino) || 0;
  const sub = String(c?.subzonaDestino || '').toUpperCase();
  const cono = Number(c?.conoDestino) || 0;

  if (sistema === 'datavolley') {
    if (c.punto) return c.punto === 'rival' ? 'ap' : '*p';
    const pre = c.equipo === 'rival' ? 'a' : '';
    const cuerpo = c.combinacion
      ? c.combinacion
      : c.llamada
        ? (c.dorsal ? `E${c.llamada}` : c.llamada)
        : `${c.letra || TIPO_LETRA_DV[c.tipo] || 'A'}${c.tempo || ''}`;
    const origenComb = c.combinacion ? COMBINACIONES_ATAQUE_DV[c.combinacion]?.origen : 0;
    const zonas = sufijoZonasCodigo(ori, dst, sub, cono, !!origenComb && ori === origenComb);
    const dorsalTxt = c.dorsal ? String(c.dorsal) : (c.llamada ? '' : '0');
    return `${pre}${dorsalTxt}${cuerpo}${c.resultado || ''}${zonas}${c.tipoGolpe || ''}`;
  }

  if (c.punto) return c.punto === 'rival' ? '*p' : 'p';
  const pre = c.equipo === 'rival' ? '*' : '';
  const zonas = sufijoZonasCodigo(ori, dst, sub, cono, false);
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
