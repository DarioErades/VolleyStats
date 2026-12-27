// Exportación e importación de partidos completos (pista y playa) para continuar el scouting
// en otro ordenador, y resumen de marcador (sets + puntos) para la lista de partidos.
import { normalizarInicio } from './minuto-partido.js';
import { esFinSet, estadoTrasAcciones, setsGanados } from './marcador-playa.js';

export const FORMATO_PARTIDO_PISTA = 'volleystats-partido-pista';
export const FORMATO_PARTIDO_PLAYA = 'volleystats-partido-playa';

const CAMPOS_PARTIDO_PISTA = [
  'fecha', 'torneo', 'fase', 'equipo_nombre', 'rival_nombre',
  'video_tipo', 'video_url', 'video_inicio', 'resultado', 'resultado_parciales',
  'notas', 'finalizado', 'llevar_rotaciones', 'rotaciones_iniciales',
  'calidad_ignorados', 'origen_uid', 'tiempo_jugado',
  'modo_scouting', 'rival_roster', 'rotaciones_rival', 'ia_config'
];

const CAMPOS_ACCION_PISTA = [
  'dorsal', 'rotacion', 'tipo_accion', 'subtipo', 'resultado', 'set_numero',
  'marcador_local', 'marcador_rival', 'marcador_pre_local', 'marcador_pre_rival',
  'equipo_al_saque', 'punto_num', 'saque_inicio', 'scouting_version',
  'video_timestamp', 'zona_origen', 'zona_destino', 'subzona_destino',
  'cono_destino', 'es_favorito', 'equipo', 'codigo', 'rotacion_rival',
  'tiempo_vuelo', 'velocidad_colocacion', 'trayectoria_colocacion'
];

const CAMPOS_PARTIDO_PLAYA = [
  'fecha', 'torneo', 'fase', 'jugador1_nombre', 'jugador2_nombre', 'jugador1_lado',
  'video_tipo', 'video_url', 'video_inicio', 'resultado', 'notas', 'finalizado', 'ia_config'
];

const CAMPOS_ACCION_PLAYA = [
  'jugador_nombre', 'complejo', 'tipo_accion', 'subtipo', 'resultado',
  'set_numero', 'marcador_local', 'marcador_rival', 'marcador_pre_local', 'marcador_pre_rival',
  'equipo_al_saque', 'scouting_version', 'video_timestamp', 'zona_campo',
  'tipo_saque', 'detalle', 'es_favorito'
];

const esVideoPublico = (tipo, url) => tipo === 'youtube' || /^https?:\/\//i.test(url || '');

export const esPartidoPistaExportado = (x) => Boolean(
  x?.format === FORMATO_PARTIDO_PISTA
  && x.partido && typeof x.partido === 'object'
  && Array.isArray(x.roster)
  && Array.isArray(x.acciones)
);

export const esPartidoPlayaExportado = (x) => Boolean(
  x?.format === FORMATO_PARTIDO_PLAYA
  && x.partido && typeof x.partido === 'object'
  && Array.isArray(x.acciones)
);

function parsearMarcador(texto) {
  const m = String(texto || '').trim().match(/^(\d+)\s*-\s*(\d+)$/);
  return m ? { local: Number(m[1]), rival: Number(m[2]) } : null;
}

function parsearParciales(texto) {
  return String(texto || '')
    .split(',')
    .map((s) => s.trim())
    .map(parsearMarcador)
    .filter(Boolean);
}

// Calcula sets ganados, puntos del set actual y parciales para un partido de pista.
export function resumenMarcadorPista(partido, acciones = []) {
  const finSets = acciones.filter((a) => a.tipo_accion === 'fin_set');
  let setsLocal = finSets.filter((a) => a.resultado === 'local').length;
  let setsRival = finSets.filter((a) => a.resultado === 'rival').length;
  let parciales = [];

  if (finSets.length > 0) {
    parciales = [...finSets]
      .sort((a, b) => Number(a.set_numero) - Number(b.set_numero))
      .map((f) => `${Number(f.marcador_local) || 0}-${Number(f.marcador_rival) || 0}`);
  } else if (partido?.resultado_parciales) {
    const pares = parsearParciales(partido.resultado_parciales);
    parciales = pares.map(({ local, rival }) => `${local}-${rival}`);
    if (pares.length > 0) {
      setsLocal = pares.filter(({ local, rival }) => local > rival).length;
      setsRival = pares.filter(({ local, rival }) => rival > local).length;
    }
  }

  const ultima = acciones[acciones.length - 1] || null;
  const setActual = ultima
    ? (ultima.tipo_accion === 'fin_set' ? Number(ultima.set_numero) + 1 : Number(ultima.set_numero))
    : 1;

  const resParsed = parsearMarcador(partido?.resultado);
  const esResultadoSets = Boolean(
    resParsed
    && (setsLocal > 0 || setsRival > 0)
    && resParsed.local === setsLocal
    && resParsed.rival === setsRival
    && (!ultima || ultima.tipo_accion === 'fin_set')
  );

  let puntosLocal = 0;
  let puntosRival = 0;
  if (ultima && ultima.tipo_accion !== 'fin_set') {
    if (resParsed && !partido?.finalizado) {
      puntosLocal = resParsed.local;
      puntosRival = resParsed.rival;
    } else {
      puntosLocal = Number(ultima.marcador_local) || 0;
      puntosRival = Number(ultima.marcador_rival) || 0;
    }
  } else if (ultima && ultima.tipo_accion === 'fin_set') {
    if (!partido?.finalizado && resParsed && !esResultadoSets) {
      puntosLocal = resParsed.local;
      puntosRival = resParsed.rival;
    }
  } else if (resParsed && !esResultadoSets) {
    puntosLocal = resParsed.local;
    puntosRival = resParsed.rival;
  }

  const tieneDatos = Boolean(acciones.length > 0 || partido?.resultado || partido?.resultado_parciales);
  const setEnCurso = Boolean(!partido?.finalizado || !ultima || ultima.tipo_accion !== 'fin_set' || puntosLocal > 0 || puntosRival > 0);

  return {
    sets_local: setsLocal,
    sets_rival: setsRival,
    puntos_local: puntosLocal,
    puntos_rival: puntosRival,
    set_actual: setActual,
    parciales,
    set_en_curso: setEnCurso,
    tiene_datos: tieneDatos
  };
}

// Calcula sets ganados, puntos del set actual y parciales para un partido de playa.
export function resumenMarcadorPlaya(partido, acciones = []) {
  const finSets = acciones.filter(esFinSet);
  const sets = setsGanados(acciones);
  const parciales = [...finSets]
    .sort((a, b) => Number(a.set_numero) - Number(b.set_numero))
    .map((f) => `${Number(f.marcador_local) || 0}-${Number(f.marcador_rival) || 0}`);

  const estado = estadoTrasAcciones(acciones);
  const resParsed = parsearMarcador(partido?.resultado);

  let puntosLocal = estado.local;
  let puntosRival = estado.rival;
  if (finSets.length === 0 && resParsed) {
    puntosLocal = resParsed.local;
    puntosRival = resParsed.rival;
  }

  const ultima = acciones[acciones.length - 1] || null;
  const tieneDatos = Boolean(acciones.length > 0 || partido?.resultado);
  const setEnCurso = Boolean(!partido?.finalizado || !ultima || !esFinSet(ultima) || puntosLocal > 0 || puntosRival > 0);

  return {
    sets_local: sets.local,
    sets_rival: sets.rival,
    puntos_local: puntosLocal,
    puntos_rival: puntosRival,
    set_actual: estado.set,
    parciales,
    set_en_curso: setEnCurso,
    tiene_datos: tieneDatos
  };
}

function resolverVideoImportado(videoTipo, videoUrl, videoExiste) {
  const tipo = String(videoTipo || '');
  const url = String(videoUrl || '');
  if (!url) return { video_tipo: '', video_url: '', videoDesconectado: false };
  if (esVideoPublico(tipo, url)) return { video_tipo: tipo || 'youtube', video_url: url, videoDesconectado: false };
  if (tipo === 'local' && videoExiste(url)) return { video_tipo: 'local', video_url: url, videoDesconectado: false };
  return { video_tipo: '', video_url: '', videoDesconectado: true };
}

export function serializarPartidoPista(db, partidoId, { estadoScouting = null, uidEquipoFn = null } = {}) {
  const p = db.prepare('SELECT * FROM partidos_pista WHERE id = ?').get(partidoId);
  if (!p) throw new Error('Partido no encontrado');

  const partido = Object.fromEntries(CAMPOS_PARTIDO_PISTA.map((k) => [k, p[k] ?? null]));
  if (uidEquipoFn) {
    partido.equipo_uid = p.equipo_id ? uidEquipoFn(p.equipo_id) : '';
    partido.rival_equipo_uid = p.rival_equipo_id ? uidEquipoFn(p.rival_equipo_id) : '';
  }

  const roster = db.prepare('SELECT dorsal, nombre, apellidos, posicion, es_libero FROM roster_partido WHERE partido_id = ? ORDER BY dorsal, id').all(partidoId)
    .map((j) => ({
      dorsal: Number(j.dorsal),
      nombre: j.nombre || '',
      apellidos: j.apellidos || '',
      posicion: j.posicion || '',
      es_libero: j.es_libero ? 1 : 0
    }));

  const acciones = db.prepare('SELECT * FROM acciones_pista WHERE partido_id = ? ORDER BY id').all(partidoId)
    .map((a) => Object.fromEntries(CAMPOS_ACCION_PISTA.map((k) => [k, a[k] ?? null])));

  return {
    format: FORMATO_PARTIDO_PISTA,
    version: 1,
    exportedAt: new Date().toISOString(),
    partido,
    roster,
    acciones,
    estadoScouting: estadoScouting && typeof estadoScouting === 'object' ? estadoScouting : null
  };
}

export function importarPartidoPista(db, payload, { resolverEquipo, insertarAccion, videoExiste = () => false } = {}) {
  if (!esPartidoPistaExportado(payload)) {
    throw new Error('Ese archivo no es un partido de pista exportado desde VolleyStats.');
  }
  const p = payload.partido;
  const roster = payload.roster || [];
  const acciones = payload.acciones || [];

  const equipoLocal = resolverEquipo
    ? resolverEquipo({ nombre: p.equipo_nombre || 'Equipo importado', uid: p.equipo_uid || '', roster })
    : { id: null, nombre: p.equipo_nombre || 'Equipo importado' };

  let rivalEquipoId = null;
  if (p.modo_scouting === 'complejo' && p.rival_nombre && resolverEquipo) {
    let rivalRoster = [];
    try { rivalRoster = JSON.parse(p.rival_roster || '[]'); } catch { rivalRoster = []; }
    const rival = resolverEquipo({
      nombre: p.rival_nombre,
      uid: p.rival_equipo_uid || '',
      roster: Array.isArray(rivalRoster) ? rivalRoster : [],
      soloExistente: true
    });
    if (rival?.id) rivalEquipoId = rival.id;
  }

  const { video_tipo, video_url, videoDesconectado } = resolverVideoImportado(p.video_tipo, p.video_url, videoExiste);

  const partidoId = db.prepare(`
    INSERT INTO partidos_pista (
      fecha, torneo, fase, equipo_id, equipo_nombre, rival_nombre,
      video_tipo, video_url, video_inicio, resultado, resultado_parciales, notas, finalizado,
      carpeta_id, llevar_rotaciones, rotaciones_iniciales, calidad_ignorados,
      origen_uid, tiempo_jugado, modo_scouting, rival_equipo_id, rival_roster, rotaciones_rival, ia_config
    ) VALUES (
      @fecha, @torneo, @fase, @equipo_id, @equipo_nombre, @rival_nombre,
      @video_tipo, @video_url, @video_inicio, @resultado, @resultado_parciales, @notas, @finalizado,
      NULL, @llevar_rotaciones, @rotaciones_iniciales, @calidad_ignorados,
      @origen_uid, @tiempo_jugado, @modo_scouting, @rival_equipo_id, @rival_roster, @rotaciones_rival, @ia_config
    )
  `).run({
    fecha: String(p.fecha || new Date().toISOString().slice(0, 10)),
    torneo: String(p.torneo || ''),
    fase: String(p.fase || ''),
    equipo_id: equipoLocal?.id ?? null,
    equipo_nombre: equipoLocal?.nombre || String(p.equipo_nombre || 'Equipo'),
    rival_nombre: String(p.rival_nombre || 'Rival'),
    video_tipo,
    video_url,
    video_inicio: normalizarInicio(p.video_inicio),
    resultado: String(p.resultado || ''),
    resultado_parciales: String(p.resultado_parciales || ''),
    notas: String(p.notas || ''),
    finalizado: p.finalizado ? 1 : 0,
    llevar_rotaciones: p.llevar_rotaciones ? 1 : 0,
    rotaciones_iniciales: typeof p.rotaciones_iniciales === 'string' ? p.rotaciones_iniciales : JSON.stringify(p.rotaciones_iniciales || {}),
    calidad_ignorados: typeof p.calidad_ignorados === 'string' ? p.calidad_ignorados : JSON.stringify(p.calidad_ignorados || []),
    origen_uid: p.origen_uid || null,
    tiempo_jugado: p.tiempo_jugado || null,
    modo_scouting: ['avanzado', 'complejo'].includes(p.modo_scouting) ? p.modo_scouting : 'simple',
    rival_equipo_id: rivalEquipoId,
    rival_roster: typeof p.rival_roster === 'string' ? p.rival_roster : JSON.stringify(p.rival_roster || []),
    rotaciones_rival: typeof p.rotaciones_rival === 'string' ? p.rotaciones_rival : JSON.stringify(p.rotaciones_rival || {}),
    ia_config: typeof p.ia_config === 'string' ? p.ia_config : JSON.stringify(p.ia_config || {})
  }).lastInsertRowid;

  const jugadoresEquipo = equipoLocal?.id
    ? new Map(db.prepare('SELECT id, dorsal FROM jugadores_pista WHERE equipo_id = ?').all(equipoLocal.id).map((j) => [Number(j.dorsal), j.id]))
    : new Map();

  const insRoster = db.prepare(`
    INSERT INTO roster_partido (partido_id, dorsal, nombre, apellidos, posicion, es_libero, jugador_pista_id)
    VALUES (@partido_id, @dorsal, @nombre, @apellidos, @posicion, @es_libero, @jugador_pista_id)
  `);
  roster.forEach((j) => {
    const dorsal = Number(j.dorsal);
    if (!Number.isInteger(dorsal) || dorsal < 0 || dorsal > 99) return;
    insRoster.run({
      partido_id: partidoId,
      dorsal,
      nombre: String(j.nombre || ''),
      apellidos: String(j.apellidos || ''),
      posicion: String(j.posicion || ''),
      es_libero: j.es_libero ? 1 : 0,
      jugador_pista_id: jugadoresEquipo.get(dorsal) ?? null
    });
  });

  acciones.forEach((a) => {
    const fila = { ...a, partido_id: partidoId };
    if (insertarAccion) {
      insertarAccion(db, fila);
    } else {
      db.prepare(`
        INSERT INTO acciones_pista (
          partido_id, dorsal, rotacion, tipo_accion, subtipo, resultado, set_numero,
          marcador_local, marcador_rival, marcador_pre_local, marcador_pre_rival,
          equipo_al_saque, punto_num, saque_inicio, scouting_version, video_timestamp,
          zona_origen, zona_destino, subzona_destino, cono_destino, es_favorito,
          equipo, codigo, rotacion_rival, tiempo_vuelo, velocidad_colocacion, trayectoria_colocacion
        ) VALUES (
          @partido_id, @dorsal, @rotacion, @tipo_accion, @subtipo, @resultado, @set_numero,
          @marcador_local, @marcador_rival, @marcador_pre_local, @marcador_pre_rival,
          @equipo_al_saque, @punto_num, @saque_inicio, @scouting_version, @video_timestamp,
          @zona_origen, @zona_destino, @subzona_destino, @cono_destino, @es_favorito,
          @equipo, @codigo, @rotacion_rival, @tiempo_vuelo, @velocidad_colocacion, @trayectoria_colocacion
        )
      `).run({
        dorsal: 0, rotacion: 1, tipo_accion: '', subtipo: '', resultado: '#', set_numero: 1,
        marcador_local: '0', marcador_rival: '0', marcador_pre_local: '0', marcador_pre_rival: '0',
        equipo_al_saque: 'local', punto_num: null, saque_inicio: null, scouting_version: 2,
        video_timestamp: 0, zona_origen: 0, zona_destino: 0, subzona_destino: '', cono_destino: 0,
        es_favorito: 0, equipo: 'local', codigo: '', rotacion_rival: null,
        tiempo_vuelo: 0, velocidad_colocacion: '', trayectoria_colocacion: '',
        ...fila,
        es_favorito: fila.es_favorito ? 1 : 0
      });
    }
  });

  return {
    partidoId,
    finalizado: Boolean(p.finalizado),
    videoDesconectado,
    estadoScouting: payload.estadoScouting || null
  };
}

export function serializarPartidoPlaya(db, partidoId, { estadoScouting = null } = {}) {
  const p = db.prepare('SELECT * FROM partidos WHERE id = ?').get(partidoId);
  if (!p) throw new Error('Partido no encontrado');

  const partido = Object.fromEntries(CAMPOS_PARTIDO_PLAYA.map((k) => [k, p[k] ?? null]));
  const acciones = db.prepare('SELECT * FROM acciones WHERE partido_id = ? ORDER BY id').all(partidoId)
    .map((a) => Object.fromEntries(CAMPOS_ACCION_PLAYA.map((k) => [k, a[k] ?? null])));

  return {
    format: FORMATO_PARTIDO_PLAYA,
    version: 1,
    exportedAt: new Date().toISOString(),
    partido,
    acciones,
    estadoScouting: estadoScouting && typeof estadoScouting === 'object' ? estadoScouting : null
  };
}

export function importarPartidoPlaya(db, payload, { videoExiste = () => false } = {}) {
  if (!esPartidoPlayaExportado(payload)) {
    throw new Error('Ese archivo no es un partido de vóley playa exportado desde VolleyStats.');
  }
  const p = payload.partido;
  const acciones = payload.acciones || [];
  const { video_tipo, video_url, videoDesconectado } = resolverVideoImportado(p.video_tipo, p.video_url, videoExiste);

  const partidoId = db.prepare(`
    INSERT INTO partidos (
      fecha, torneo, fase, jugador1_nombre, jugador2_nombre, jugador1_lado,
      video_tipo, video_url, video_inicio, resultado, notas, finalizado, ia_config, carpeta_id
    ) VALUES (
      @fecha, @torneo, @fase, @jugador1_nombre, @jugador2_nombre, @jugador1_lado,
      @video_tipo, @video_url, @video_inicio, @resultado, @notas, @finalizado, @ia_config, NULL
    )
  `).run({
    fecha: String(p.fecha || new Date().toISOString().slice(0, 10)),
    torneo: String(p.torneo || ''),
    fase: String(p.fase || ''),
    jugador1_nombre: String(p.jugador1_nombre || 'Jugador 1'),
    jugador2_nombre: String(p.jugador2_nombre || 'Jugador 2'),
    jugador1_lado: String(p.jugador1_lado || ''),
    video_tipo,
    video_url,
    video_inicio: normalizarInicio(p.video_inicio),
    resultado: String(p.resultado || ''),
    notas: String(p.notas || ''),
    finalizado: p.finalizado ? 1 : 0,
    ia_config: String(p.ia_config || '')
  }).lastInsertRowid;

  const insAcc = db.prepare(`
    INSERT INTO acciones (
      partido_id, jugador_nombre, complejo, tipo_accion, subtipo, resultado,
      set_numero, marcador_local, marcador_rival, marcador_pre_local, marcador_pre_rival,
      equipo_al_saque, scouting_version, video_timestamp, zona_campo, tipo_saque, detalle, es_favorito
    ) VALUES (
      @partido_id, @jugador_nombre, @complejo, @tipo_accion, @subtipo, @resultado,
      @set_numero, @marcador_local, @marcador_rival, @marcador_pre_local, @marcador_pre_rival,
      @equipo_al_saque, @scouting_version, @video_timestamp, @zona_campo, @tipo_saque, @detalle, @es_favorito
    )
  `);

  let lastAccionId = null;
  acciones.forEach((a) => {
    const res = insAcc.run({
      jugador_nombre: '', complejo: 'K1', tipo_accion: '', subtipo: '', resultado: 'continuidad',
      set_numero: 1, marcador_local: '0', marcador_rival: '0', marcador_pre_local: '0', marcador_pre_rival: '0',
      equipo_al_saque: 'local', scouting_version: 0, video_timestamp: 0, zona_campo: '', tipo_saque: '', detalle: '',
      ...a,
      partido_id: partidoId,
      es_favorito: a.es_favorito ? 1 : 0
    });
    lastAccionId = res.lastInsertRowid;
  });

  return {
    partidoId,
    finalizado: Boolean(p.finalizado),
    videoDesconectado,
    estadoScouting: payload.estadoScouting || null,
    lastAccionId
  };
}
