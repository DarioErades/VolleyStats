import { COMBINACIONES_ATAQUE_DV, LETRA_TIPO_DV, LLAMADAS_COLOCADOR_DV, TEMPOS_DV, TIPOS_GOLPE_DV } from './codigos-pista.js';
import { FORMATO_PARTIDO_PISTA } from './partido-transfer.js';

const ROL_DV = {
  '1': 'Líbero',
  '2': 'Receptor',
  '3': 'Opuesto',
  '4': 'Central',
  '5': 'Colocador'
};

export function decodificarDVW(entrada) {
  if (typeof entrada === 'string') return entrada.replace(/\0/g, '');
  const bytes = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
  let limpio = bytes;
  let fin = bytes.length;
  while (fin > 0 && bytes[fin - 1] === 0) fin--;
  if (fin !== bytes.length) limpio = bytes.subarray(0, fin);

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(limpio).replace(/\0/g, '');
  } catch {
    try {
      return new TextDecoder('windows-1252').decode(limpio).replace(/\0/g, '');
    } catch {
      return Buffer.from(limpio).toString('latin1').replace(/\0/g, '');
    }
  }
}

export function esContenidoDVW(texto) {
  const s = String(texto || '');
  return s.includes('[3DATAVOLLEYSCOUT]') || (s.includes('[3MATCH]') && s.includes('[3SCOUT]'));
}

function dividirSecciones(texto) {
  const secciones = {};
  let actual = null;
  for (const linea of String(texto || '').split(/\r?\n/)) {
    const t = linea.trim();
    if (/^\[[^\]]+\]$/.test(t)) {
      actual = t.toUpperCase();
      if (!secciones[actual]) secciones[actual] = [];
      continue;
    }
    if (actual && t) secciones[actual].push(linea);
  }
  return secciones;
}

function parsearFechaDVW(raw) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (!m) return new Date().toISOString().slice(0, 10);
  let a = Number(m[1]);
  let b = Number(m[2]);
  let anio = Number(m[3]);
  if (anio < 100) anio += 2000;
  let mes = a;
  let dia = b;
  if (a > 12 && b <= 12) {
    dia = a;
    mes = b;
  }
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return new Date().toISOString().slice(0, 10);
  return `${String(anio).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function parsearJugadores(lineas) {
  const roster = [];
  const rotaciones = {};
  const liberos = [];

  for (const linea of lineas || []) {
    const c = linea.split(';');
    const dorsal = parseInt(c[1], 10);
    if (!Number.isInteger(dorsal) || dorsal < 0 || dorsal > 99) continue;

    const apellidos = (c[9] || '').trim();
    const nombre = (c[10] || '').trim() || (!apellidos ? (c[11] || '').trim() : '');
    const rolEsp = (c[12] || '').trim().toUpperCase();
    const rolNum = (c[13] || '').trim();
    const esLibero = rolEsp === 'L' || rolNum === '1' ? 1 : 0;
    const posicion = esLibero ? 'Líbero' : (ROL_DV[rolNum] || '');

    roster.push({ dorsal, nombre, apellidos, posicion, es_libero: esLibero });
    if (esLibero) liberos.push(dorsal);

    for (let s = 1; s <= 5; s++) {
      const pos = parseInt((c[2 + s] || '').trim(), 10);
      if (pos >= 1 && pos <= 6) {
        if (!rotaciones[s]) rotaciones[s] = {};
        rotaciones[s][pos] = dorsal;
      }
    }
  }

  return { roster, rotaciones, liberos };
}

function parsearCombinaciones(lineas) {
  const mapa = { ...COMBINACIONES_ATAQUE_DV };
  for (const linea of lineas || []) {
    const c = linea.split(';');
    const code = (c[0] || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2}$/.test(code)) continue;
    const desc = (c[4] || '').trim();
    const origen = parseInt(c[1], 10) || mapa[code]?.origen || 0;
    mapa[code] = {
      ...(mapa[code] || {}),
      codigo: code,
      origen,
      label: desc ? `${desc} (${code})` : (mapa[code]?.label || code)
    };
  }
  return mapa;
}

function parsearLlamadas(lineas) {
  const mapa = { ...LLAMADAS_COLOCADOR_DV };
  for (const linea of lineas || []) {
    const c = linea.split(';');
    const code = (c[0] || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2}$/.test(code)) continue;
    const desc = (c[2] || '').trim();
    if (desc) mapa[code] = desc;
  }
  return mapa;
}

function parsearParcialesSet(lineas) {
  const parciales = [];
  for (const linea of lineas || []) {
    const c = linea.split(';');
    if (String(c[0] || '').trim().toLowerCase() !== 'true') continue;
    const raw = (c[4] || '').replace(/\s+/g, '');
    const m = raw.match(/^(\d+)-(\d+)$/);
    if (m) parciales.push({ local: Number(m[1]), rival: Number(m[2]) });
  }
  return parciales;
}

function subtipoDesdeDVW(tipo, tempo, comb, golpe, combMap, llamadasMap) {
  const partes = [];
  if (tipo === 'ataque' && comb) {
    partes.push(combMap[comb]?.label || comb);
  } else if (tipo === 'colocacion' && comb) {
    const desc = llamadasMap[comb];
    partes.push(desc ? `${comb} · ${desc}` : comb);
  } else if (tempo) {
    const found = (TEMPOS_DV[tipo] || []).find((t) => t.key === tempo);
    partes.push(found ? found.label : tempo);
  }
  if (tipo === 'ataque' && golpe && TIPOS_GOLPE_DV[golpe]) {
    partes.push(TIPOS_GOLPE_DV[golpe]);
  }
  return partes.join(' · ');
}

function ganadorDeAccion(a) {
  const otro = a.equipo === 'rival' ? 'local' : 'rival';
  if (a.resultado === '=') return otro;
  if (a.resultado === '/' && a.tipo_accion === 'ataque') return otro;
  if (a.resultado === '#' && (a.tipo_accion === 'saque' || a.tipo_accion === 'ataque' || a.tipo_accion === 'bloqueo')) {
    return a.equipo;
  }
  return null;
}

function rellenarRotacionDesdeFila(rotaciones, setNum, cols, offset) {
  if (rotaciones[setNum] && Object.keys(rotaciones[setNum]).length === 6) return;
  const fila = {};
  for (let pos = 1; pos <= 6; pos++) {
    const d = parseInt(cols[offset + pos - 1], 10);
    if (Number.isInteger(d) && d > 0) fila[pos] = d;
  }
  if (Object.keys(fila).length === 6) rotaciones[setNum] = fila;
}

export function parsearDVW(entrada) {
  const texto = decodificarDVW(entrada);
  if (!esContenidoDVW(texto)) {
    throw new Error('Ese archivo no parece un archivo DataVolley (.dvw) válido.');
  }

  const sec = dividirSecciones(texto);
  const matchCols = (sec['[3MATCH]']?.[0] || '').split(';');
  const fecha = parsearFechaDVW(matchCols[0]);
  const torneo = (matchCols[3] || '').trim();
  const fase = (matchCols[4] || '').trim();

  const teamH = (sec['[3TEAMS]']?.[0] || '').split(';');
  const teamV = (sec['[3TEAMS]']?.[1] || '').split(';');
  const equipoNombre = (teamH[1] || '').trim() || 'Local';
  const rivalNombre = (teamV[1] || '').trim() || 'Rival';

  const comentarios = (sec['[3COMMENTS]'] || [])
    .map((l) => l.trim())
    .filter((l) => l && l.toLowerCase() !== 'no comments')
    .join('\n');

  const home = parsearJugadores(sec['[3PLAYERS-H]']);
  const away = parsearJugadores(sec['[3PLAYERS-V]']);
  const combMap = parsearCombinaciones(sec['[3ATTACKCOMBINATION]']);
  const llamadasMap = parsearLlamadas(sec['[3SETTERCALL]']);
  const parcialesHeader = parsearParcialesSet(sec['[3SET]']);

  const acciones = [];
  const saquesIniciales = {};
  let setActual = 1;
  let scoreL = 0;
  let scoreR = 0;
  let puntoNum = 1;
  let saquePrevio = null;
  let rotLocal = 1;
  let rotRival = 1;
  let rally = [];
  const setsCerrados = [];

  const cerrarRally = (ganador, newL, newR, videoTs) => {
    const preL = scoreL;
    const preR = scoreR;
    const saqueDelRally = rally.find((a) => a.tipo_accion === 'saque')?.equipo
      || saquePrevio
      || ganador;

    if (!saquesIniciales[setActual]) saquesIniciales[setActual] = saqueDelRally;

    let cierre = rally.findIndex((a) => a.equipo === ganador && ganadorDeAccion(a) === ganador);
    if (cierre < 0) cierre = rally.findIndex((a) => ganadorDeAccion(a) === ganador);
    const filas = [...rally];
    if (cierre < 0) {
      cierre = filas.length;
      filas.push({
        set_numero: setActual,
        rotacion: rotLocal,
        rotacion_rival: rotRival,
        equipo: 'local',
        dorsal: 0,
        tipo_accion: 'rival',
        subtipo: ganador === 'rival' ? 'Acierto Rival' : 'Error Rival',
        resultado: ganador === 'rival' ? '#' : '=',
        zona_origen: 0,
        zona_destino: 0,
        subzona_destino: '',
        cono_destino: 0,
        codigo: ganador === 'rival' ? 'ap' : '*p',
        video_timestamp: videoTs || 0
      });
    }

    filas.forEach((f, i) => {
      const antesL = i <= cierre ? preL : newL;
      const antesR = i <= cierre ? preR : newR;
      const despL = i < cierre ? preL : newL;
      const despR = i < cierre ? preR : newR;
      acciones.push({
        ...f,
        set_numero: f.set_numero || setActual,
        marcador_pre_local: String(antesL),
        marcador_pre_rival: String(antesR),
        marcador_local: String(despL),
        marcador_rival: String(despR),
        equipo_al_saque: i < cierre ? saqueDelRally : ganador,
        punto_num: puntoNum,
        saque_inicio: saqueDelRally,
        scouting_version: 2,
        es_favorito: 0
      });
    });

    scoreL = newL;
    scoreR = newR;
    saquePrevio = ganador;
    puntoNum++;
    rally = [];
  };

  for (const linea of sec['[3SCOUT]'] || []) {
    const cols = linea.split(';');
    const code = (cols[0] || '').trim();
    if (!code) continue;

    const colSet = parseInt(cols[8], 10);
    const colRotL = parseInt(cols[9], 10);
    const colRotR = parseInt(cols[10], 10);
    if (colRotL >= 1 && colRotL <= 6) rotLocal = colRotL;
    if (colRotR >= 1 && colRotR <= 6) rotRival = colRotR;
    const videoTs = Number(cols[12]) || 0;

    // fin de set (**1set, **2set...)
    const mSet = code.match(/^\*\*(\d+)set$/i);
    if (mSet) {
      const numSet = parseInt(mSet[1], 10) || setActual;
      if (scoreL > 0 || scoreR > 0) {
        acciones.push({
          dorsal: 0,
          rotacion: rotLocal,
          rotacion_rival: rotRival,
          tipo_accion: 'fin_set',
          subtipo: 'Ganador Set',
          resultado: scoreL >= scoreR ? 'local' : 'rival',
          set_numero: numSet,
          marcador_local: String(scoreL),
          marcador_rival: String(scoreR),
          marcador_pre_local: String(scoreL),
          marcador_pre_rival: String(scoreR),
          equipo_al_saque: saquePrevio || 'local',
          punto_num: null,
          saque_inicio: null,
          scouting_version: 2,
          video_timestamp: videoTs,
          zona_origen: 0,
          zona_destino: 0,
          subzona_destino: '',
          cono_destino: 0,
          es_favorito: 0,
          equipo: 'local',
          codigo: code
        });
        setsCerrados.push({ local: scoreL, rival: scoreR });
      }
      setActual = numSet + 1;
      scoreL = 0;
      scoreR = 0;
      puntoNum = 1;
      saquePrevio = null;
      rally = [];
      continue;
    }

    if (colSet >= 1 && colSet <= 5) {
      setActual = colSet;
      rellenarRotacionDesdeFila(home.rotaciones, setActual, cols, 14);
      rellenarRotacionDesdeFila(away.rotaciones, setActual, cols, 20);
    }

    const mPunto = code.match(/^([*a])p(\d+):(\d+)$/);
    if (mPunto) {
      const ganador = mPunto[1] === '*' ? 'local' : 'rival';
      cerrarRally(ganador, parseInt(mPunto[2], 10), parseInt(mPunto[3], 10), videoTs);
      continue;
    }

    const mTm = code.match(/^([*a])T$/);
    if (mTm) {
      const esLocal = mTm[1] === '*';
      acciones.push({
        dorsal: 0,
        rotacion: rotLocal,
        rotacion_rival: rotRival,
        tipo_accion: 'tiempo_muerto',
        subtipo: esLocal ? 'Solicitado por Local' : 'Solicitado por Rival',
        resultado: '+',
        set_numero: setActual,
        marcador_local: String(scoreL),
        marcador_rival: String(scoreR),
        marcador_pre_local: String(scoreL),
        marcador_pre_rival: String(scoreR),
        equipo_al_saque: saquePrevio || 'local',
        punto_num: null,
        saque_inicio: null,
        scouting_version: 2,
        video_timestamp: videoTs,
        zona_origen: 0,
        zona_destino: 0,
        subzona_destino: '',
        cono_destino: 0,
        es_favorito: 0,
        equipo: 'local',
        codigo: code
      });
      continue;
    }

    const mCambio = code.match(/^([*a])c(\d{1,2}):(\d{1,2})$/);
    if (mCambio) {
      const equipo = mCambio[1] === '*' ? 'local' : 'rival';
      const sale = parseInt(mCambio[2], 10);
      const entra = parseInt(mCambio[3], 10);
      acciones.push({
        dorsal: entra,
        rotacion: rotLocal,
        rotacion_rival: rotRival,
        tipo_accion: 'cambio',
        subtipo: `🔄 Entra #${entra}, Sale #${sale}`,
        resultado: '+',
        set_numero: setActual,
        marcador_local: String(scoreL),
        marcador_rival: String(scoreR),
        marcador_pre_local: String(scoreL),
        marcador_pre_rival: String(scoreR),
        equipo_al_saque: saquePrevio || 'local',
        punto_num: null,
        saque_inicio: null,
        scouting_version: 2,
        video_timestamp: videoTs,
        zona_origen: 0,
        zona_destino: 0,
        subzona_destino: '',
        cono_destino: 0,
        es_favorito: 0,
        equipo,
        codigo: code
      });
      continue;
    }

    // marcadores internos de DataVolley ($$, rotacion, colocador)
    if (/^[*a](?:\$\$|[Pz])/i.test(code)) continue;

    const mAcc = code.match(/^([*a])(\d{2})([SREABDF])([HMQTUNO~])([#+!\-/=])(.*)$/);
    if (!mAcc) continue;

    const equipo = mAcc[1] === '*' ? 'local' : 'rival';
    const dorsal = parseInt(mAcc[2], 10);
    const tipo = LETRA_TIPO_DV[mAcc[3]];
    const tempo = mAcc[4] === '~' ? '' : mAcc[4];
    const resultado = mAcc[5];
    const extra = mAcc[6] || '';

    const combRaw = extra.slice(0, 2).toUpperCase();
    const comb = /^[A-Z0-9]{2}$/.test(combRaw) ? combRaw : '';
    const oriChar = extra[3] || '';
    const dstChar = extra[4] || '';
    const subDstChar = (extra[5] || '').toUpperCase();
    const golpeChar = (extra[6] || '').toUpperCase();

    const zonaOrigen = /^[1-9]$/.test(oriChar) ? Number(oriChar) : (comb && combMap[comb]?.origen ? combMap[comb].origen : 0);
    const zonaDestino = /^[1-9]$/.test(dstChar) ? Number(dstChar) : 0;
    const subzonaDestino = /^[A-D]$/.test(subDstChar) ? subDstChar : '';
    const subtipo = subtipoDesdeDVW(tipo, tempo, comb, golpeChar, combMap, llamadasMap);

    rally.push({
      set_numero: setActual,
      rotacion: rotLocal,
      rotacion_rival: rotRival,
      equipo,
      dorsal,
      tipo_accion: tipo,
      subtipo,
      resultado,
      zona_origen: zonaOrigen,
      zona_destino: zonaDestino,
      subzona_destino: subzonaDestino,
      cono_destino: 0,
      codigo: code,
      video_timestamp: videoTs
    });
  }

  const parciales = setsCerrados.length ? setsCerrados : parcialesHeader;
  const setsLocal = parciales.filter((s) => s.local > s.rival).length;
  const setsRival = parciales.filter((s) => s.rival > s.local).length;
  const finalizado = (setsLocal > 0 || setsRival > 0) && scoreL === 0 && scoreR === 0 ? 1 : 0;
  const resultado = finalizado
    ? `${setsLocal}-${setsRival}`
    : (scoreL > 0 || scoreR > 0 ? `${scoreL}-${scoreR}` : (parciales.length ? `${setsLocal}-${setsRival}` : ''));

  const estadoScouting = {
    liberos: home.liberos.length ? { activo: home.liberos[0], recepcion: home.liberos[0], defensa: home.liberos[0] } : null,
    liberosRival: away.liberos.length ? { activo: away.liberos[0] } : null,
    saquesIniciales: Object.keys(saquesIniciales).length ? saquesIniciales : null
  };

  return {
    format: FORMATO_PARTIDO_PISTA,
    version: 1,
    exportedAt: new Date().toISOString(),
    partido: {
      fecha,
      torneo,
      fase,
      equipo_nombre: equipoNombre,
      rival_nombre: rivalNombre,
      video_tipo: 'ninguno',
      video_url: '',
      resultado,
      resultado_parciales: parciales.map((s) => `${s.local}-${s.rival}`).join(', '),
      notas: comentarios || 'Importado desde DataVolley (.dvw).',
      finalizado,
      llevar_rotaciones: 1,
      rotaciones_iniciales: JSON.stringify(home.rotaciones),
      calidad_ignorados: '[]',
      origen_uid: null,
      tiempo_jugado: null,
      modo_scouting: 'complejo',
      rival_roster: JSON.stringify(away.roster),
      rotaciones_rival: JSON.stringify(away.rotaciones)
    },
    roster: home.roster,
    acciones,
    estadoScouting
  };
}
