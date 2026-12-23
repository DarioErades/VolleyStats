import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import {
  FORMATO_PARTIDO_PISTA,
  FORMATO_PARTIDO_PLAYA,
  esPartidoPistaExportado,
  esPartidoPlayaExportado,
  importarPartidoPista,
  importarPartidoPlaya,
  resumenMarcadorPista,
  resumenMarcadorPlaya,
  serializarPartidoPista,
  serializarPartidoPlaya
} from '../src/utils/partido-transfer.js';

function envolverSqlJs(rawDb) {
  const normalizar = (args) => {
    if (args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
      return Object.fromEntries(Object.entries(args[0]).map(([k, v]) => [`@${k}`, v === undefined ? null : v]));
    }
    return args.map((v) => (v === undefined ? null : v));
  };
  return {
    exec: (sql) => rawDb.run(sql),
    prepare: (sql) => ({
      run: (...args) => {
        const stmt = rawDb.prepare(sql);
        try {
          if (args.length) stmt.bind(normalizar(args));
          stmt.step();
        } finally {
          stmt.free();
        }
        const row = rawDb.exec('SELECT last_insert_rowid()')[0];
        return { lastInsertRowid: row ? Number(row.values[0][0]) : 0 };
      },
      get: (...args) => {
        const stmt = rawDb.prepare(sql);
        try {
          if (args.length) stmt.bind(normalizar(args));
          return stmt.step() ? stmt.getAsObject() : undefined;
        } finally {
          stmt.free();
        }
      },
      all: (...args) => {
        const stmt = rawDb.prepare(sql);
        const rows = [];
        try {
          if (args.length) stmt.bind(normalizar(args));
          while (stmt.step()) rows.push(stmt.getAsObject());
        } finally {
          stmt.free();
        }
        return rows;
      }
    })
  };
}

function crearEsquemaPista(db) {
  db.exec(`
    CREATE TABLE equipos_pista (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL);
    CREATE TABLE jugadores_pista (id INTEGER PRIMARY KEY AUTOINCREMENT, equipo_id INTEGER NOT NULL, dorsal INTEGER NOT NULL, nombre TEXT DEFAULT '', apellidos TEXT DEFAULT '', posicion TEXT DEFAULT '', es_libero INTEGER DEFAULT 0);
    CREATE TABLE partidos_pista (
      id INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT NOT NULL, torneo TEXT DEFAULT '', fase TEXT DEFAULT '',
      equipo_id INTEGER, equipo_nombre TEXT NOT NULL DEFAULT '', rival_nombre TEXT NOT NULL DEFAULT '',
      video_tipo TEXT DEFAULT 'local', video_url TEXT DEFAULT '', resultado TEXT DEFAULT '', resultado_parciales TEXT DEFAULT '',
      notas TEXT DEFAULT '', finalizado INTEGER DEFAULT 0, carpeta_id INTEGER, llevar_rotaciones INTEGER DEFAULT 0,
      rotaciones_iniciales TEXT DEFAULT '{}', calidad_ignorados TEXT DEFAULT '[]', origen_uid TEXT, tiempo_jugado TEXT,
      modo_scouting TEXT DEFAULT 'simple', rival_equipo_id INTEGER, rival_roster TEXT DEFAULT '[]', rotaciones_rival TEXT DEFAULT '{}'
    );
    CREATE TABLE roster_partido (
      id INTEGER PRIMARY KEY AUTOINCREMENT, partido_id INTEGER NOT NULL, dorsal INTEGER NOT NULL,
      nombre TEXT DEFAULT '', apellidos TEXT DEFAULT '', posicion TEXT DEFAULT '', es_libero INTEGER DEFAULT 0, jugador_pista_id INTEGER
    );
    CREATE TABLE acciones_pista (
      id INTEGER PRIMARY KEY AUTOINCREMENT, partido_id INTEGER NOT NULL, dorsal INTEGER NOT NULL, rotacion INTEGER DEFAULT 1,
      tipo_accion TEXT NOT NULL, subtipo TEXT DEFAULT '', resultado TEXT NOT NULL DEFAULT '#', set_numero INTEGER DEFAULT 1,
      marcador_local TEXT DEFAULT '0', marcador_rival TEXT DEFAULT '0', marcador_pre_local TEXT DEFAULT '0', marcador_pre_rival TEXT DEFAULT '0',
      equipo_al_saque TEXT DEFAULT 'local', punto_num INTEGER, saque_inicio TEXT, scouting_version INTEGER DEFAULT 0,
      video_timestamp REAL DEFAULT 0, zona_origen INTEGER DEFAULT 0, zona_destino INTEGER DEFAULT 0, subzona_destino TEXT DEFAULT '',
      cono_destino INTEGER DEFAULT 0, es_favorito INTEGER DEFAULT 0, equipo TEXT DEFAULT 'local', codigo TEXT DEFAULT '', rotacion_rival INTEGER
    );
  `);
}

function crearEsquemaPlaya(db) {
  db.exec(`
    CREATE TABLE partidos (
      id INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT NOT NULL, torneo TEXT DEFAULT '', fase TEXT DEFAULT '',
      jugador1_nombre TEXT NOT NULL, jugador2_nombre TEXT NOT NULL, jugador1_lado TEXT DEFAULT '',
      video_tipo TEXT DEFAULT 'local', video_url TEXT DEFAULT '', resultado TEXT DEFAULT '', notas TEXT DEFAULT '',
      finalizado INTEGER DEFAULT 0, carpeta_id INTEGER
    );
    CREATE TABLE acciones (
      id INTEGER PRIMARY KEY AUTOINCREMENT, partido_id INTEGER NOT NULL, jugador_nombre TEXT NOT NULL,
      complejo TEXT NOT NULL DEFAULT 'K1', tipo_accion TEXT NOT NULL, subtipo TEXT DEFAULT '',
      resultado TEXT DEFAULT 'continuidad', set_numero INTEGER DEFAULT 1, marcador_local TEXT DEFAULT '0', marcador_rival TEXT DEFAULT '0',
      marcador_pre_local TEXT DEFAULT '0', marcador_pre_rival TEXT DEFAULT '0', equipo_al_saque TEXT DEFAULT 'local',
      scouting_version INTEGER DEFAULT 0, video_timestamp REAL DEFAULT 0, zona_campo TEXT DEFAULT '',
      tipo_saque TEXT DEFAULT '', detalle TEXT DEFAULT '', es_favorito INTEGER DEFAULT 0
    );
  `);
}

test('resumenMarcadorPista muestra sets y puntos en un partido a mitad del set 2', () => {
  const partido = { resultado: '14-12', finalizado: 0 };
  const acciones = [
    { tipo_accion: 'ataque', resultado: '#', set_numero: 1, marcador_local: '25', marcador_rival: '20' },
    { tipo_accion: 'fin_set', resultado: 'local', set_numero: 1, marcador_local: '25', marcador_rival: '20' },
    { tipo_accion: 'saque', resultado: '#', set_numero: 2, marcador_local: '14', marcador_rival: '12' }
  ];
  const r = resumenMarcadorPista(partido, acciones);
  assert.equal(r.sets_local, 1);
  assert.equal(r.sets_rival, 0);
  assert.equal(r.puntos_local, 14);
  assert.equal(r.puntos_rival, 12);
  assert.equal(r.set_actual, 2);
  assert.deepEqual(r.parciales, ['25-20']);
  assert.equal(r.set_en_curso, true);
  assert.equal(r.tiene_datos, true);
});

test('resumenMarcadorPista al empezar set 2 en 0-0 conserva el 1-0 en sets', () => {
  const partido = { resultado: '0-0', finalizado: 0 };
  const acciones = [
    { tipo_accion: 'fin_set', resultado: 'local', set_numero: 1, marcador_local: '25', marcador_rival: '19' }
  ];
  const r = resumenMarcadorPista(partido, acciones);
  assert.equal(r.sets_local, 1);
  assert.equal(r.sets_rival, 0);
  assert.equal(r.puntos_local, 0);
  assert.equal(r.puntos_rival, 0);
  assert.equal(r.set_actual, 2);
  assert.equal(r.set_en_curso, true);
});

test('resumenMarcadorPista en partido finalizado de tablet muestra sets y parciales', () => {
  const partido = { resultado: '3-1', resultado_parciales: '25-20, 22-25, 25-18, 25-21', finalizado: 1 };
  const acciones = [
    { tipo_accion: 'fin_set', resultado: 'local', set_numero: 1, marcador_local: '25', marcador_rival: '20' },
    { tipo_accion: 'fin_set', resultado: 'rival', set_numero: 2, marcador_local: '22', marcador_rival: '25' },
    { tipo_accion: 'fin_set', resultado: 'local', set_numero: 3, marcador_local: '25', marcador_rival: '18' },
    { tipo_accion: 'fin_set', resultado: 'local', set_numero: 4, marcador_local: '25', marcador_rival: '21' }
  ];
  const r = resumenMarcadorPista(partido, acciones);
  assert.equal(r.sets_local, 3);
  assert.equal(r.sets_rival, 1);
  assert.deepEqual(r.parciales, ['25-20', '22-25', '25-18', '25-21']);
  assert.equal(r.set_en_curso, false);
});

test('resumenMarcadorPlaya devuelve sets y puntos del set en curso', () => {
  const partido = { resultado: '1-0', finalizado: 0 };
  const acciones = [
    { tipo_accion: 'fin_set', resultado: 'local', set_numero: 1, marcador_local: '21', marcador_rival: '17' },
    { tipo_accion: 'ataque', resultado: 'punto', set_numero: 2, marcador_local: '9', marcador_rival: '8' }
  ];
  const r = resumenMarcadorPlaya(partido, acciones);
  assert.equal(r.sets_local, 1);
  assert.equal(r.sets_rival, 0);
  assert.equal(r.puntos_local, 10);
  assert.equal(r.puntos_rival, 8);
  assert.equal(r.set_actual, 2);
  assert.equal(r.set_en_curso, true);
});

test('exportar e importar un partido de pista a mitad de scout conserva todo el estado', async () => {
  const SQL = await initSqlJs();
  const dbOrigen = envolverSqlJs(new SQL.Database());
  const dbDestino = envolverSqlJs(new SQL.Database());
  crearEsquemaPista(dbOrigen);
  crearEsquemaPista(dbDestino);

  const equipoId = dbOrigen.prepare('INSERT INTO equipos_pista (nombre) VALUES (?)').run('CV Local').lastInsertRowid;
  const partidoId = dbOrigen.prepare(`
    INSERT INTO partidos_pista (
      fecha, torneo, fase, equipo_id, equipo_nombre, rival_nombre, video_tipo, video_url,
      resultado, notas, finalizado, llevar_rotaciones, rotaciones_iniciales, modo_scouting, rival_roster, rotaciones_rival
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    '2026-12-23', 'Liga', 'J5', equipoId, 'CV Local', 'CV Rival',
    'local', 'C:\\videos\\partido.mp4', '14-12', 'Nota en curso', 0, 1,
    JSON.stringify({ 1: { 1: 7, 2: 12 }, 2: { 1: 12, 2: 7 } }),
    'complejo', JSON.stringify([{ dorsal: 4, nombre: 'Ana' }]), JSON.stringify({ 1: { 1: 4 } })
  ).lastInsertRowid;

  dbOrigen.prepare('INSERT INTO roster_partido (partido_id, dorsal, nombre, posicion, es_libero) VALUES (?, ?, ?, ?, ?)')
    .run(partidoId, 7, 'Laura', 'Colocadora', 0);
  dbOrigen.prepare('INSERT INTO roster_partido (partido_id, dorsal, nombre, posicion, es_libero) VALUES (?, ?, ?, ?, ?)')
    .run(partidoId, 12, 'Marta', 'Líbero', 1);

  dbOrigen.prepare(`
    INSERT INTO acciones_pista (partido_id, dorsal, rotacion, tipo_accion, subtipo, resultado, set_numero, marcador_local, marcador_rival, equipo_al_saque, punto_num, saque_inicio, video_timestamp, equipo, codigo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(partidoId, 7, 1, 'fin_set', 'Ganador Set', 'local', 1, '25', '20', 'local', null, null, 1200, 'local', '');
  dbOrigen.prepare(`
    INSERT INTO acciones_pista (partido_id, dorsal, rotacion, tipo_accion, subtipo, resultado, set_numero, marcador_local, marcador_rival, equipo_al_saque, punto_num, saque_inicio, video_timestamp, equipo, codigo)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(partidoId, 7, 2, 'saque', 'Flotante', '#', 2, '14', '12', 'local', 26, 'local', 1845.5, 'local', '*7SM#');

  const estado = {
    liberos: { activo: 12, defensa: 12, recepcion: 12 },
    liberosRival: { activo: 4 },
    saquesIniciales: { 1: 'local', 2: 'rival' }
  };
  const payload = serializarPartidoPista(dbOrigen, partidoId, {
    estadoScouting: estado,
    uidEquipoFn: () => 'uid-cv-local'
  });

  assert.equal(payload.format, FORMATO_PARTIDO_PISTA);
  assert.equal(esPartidoPistaExportado(payload), true);

  const imp = importarPartidoPista(dbDestino, payload, { videoExiste: () => false });
  assert.equal(imp.finalizado, false);
  assert.equal(imp.videoDesconectado, true);
  assert.deepEqual(imp.estadoScouting, estado);

  const pDest = dbDestino.prepare('SELECT * FROM partidos_pista WHERE id = ?').get(imp.partidoId);
  assert.equal(pDest.finalizado, 0);
  assert.equal(pDest.resultado, '14-12');
  assert.equal(pDest.video_url, '');
  assert.equal(pDest.modo_scouting, 'complejo');
  assert.equal(pDest.llevar_rotaciones, 1);

  const rosterDest = dbDestino.prepare('SELECT * FROM roster_partido WHERE partido_id = ? ORDER BY dorsal').all(imp.partidoId);
  assert.equal(rosterDest.length, 2);
  assert.equal(rosterDest[1].es_libero, 1);

  const accDest = dbDestino.prepare('SELECT * FROM acciones_pista WHERE partido_id = ? ORDER BY id').all(imp.partidoId);
  assert.equal(accDest.length, 2);
  assert.equal(accDest[1].codigo, '*7SM#');
  assert.equal(accDest[1].video_timestamp, 1845.5);
});

test('exportar e importar un partido de playa conserva acciones, youtube y devuelve lastAccionId', async () => {
  const SQL = await initSqlJs();
  const dbOrigen = envolverSqlJs(new SQL.Database());
  const dbDestino = envolverSqlJs(new SQL.Database());
  crearEsquemaPlaya(dbOrigen);
  crearEsquemaPlaya(dbDestino);

  const partidoId = dbOrigen.prepare(`
    INSERT INTO partidos (fecha, torneo, fase, jugador1_nombre, jugador2_nombre, jugador1_lado, video_tipo, video_url, resultado, notas, finalizado)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('2026-12-23', 'Open', 'Semis', 'Ana', 'Bea', '2', 'youtube', 'https://youtu.be/abc123', '1-0', 'Vamos bien', 0).lastInsertRowid;

  dbOrigen.prepare(`
    INSERT INTO acciones (partido_id, jugador_nombre, complejo, tipo_accion, subtipo, resultado, set_numero, marcador_local, marcador_rival, video_timestamp, detalle)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(partidoId, 'Ana', 'K1', 'fin_set', '', 'local', 1, '21', '18', 900, '');
  dbOrigen.prepare(`
    INSERT INTO acciones (partido_id, jugador_nombre, complejo, tipo_accion, subtipo, resultado, set_numero, marcador_local, marcador_rival, video_timestamp, detalle)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(partidoId, 'Bea', 'K2', 'ataque', 'Diagonal', 'punto', 2, '5', '4', 1050.2, 'En sistema');

  const payload = serializarPartidoPlaya(dbOrigen, partidoId, {
    estadoScouting: { marcador: { set: 2, local: 6, rival: 4, saque: 'local', ultima: 2 } }
  });

  assert.equal(payload.format, FORMATO_PARTIDO_PLAYA);
  assert.equal(esPartidoPlayaExportado(payload), true);

  const imp = importarPartidoPlaya(dbDestino, payload);
  assert.equal(imp.finalizado, false);
  assert.equal(imp.videoDesconectado, false);
  assert.ok(imp.lastAccionId > 0);

  const pDest = dbDestino.prepare('SELECT * FROM partidos WHERE id = ?').get(imp.partidoId);
  assert.equal(pDest.video_tipo, 'youtube');
  assert.equal(pDest.video_url, 'https://youtu.be/abc123');
  assert.equal(pDest.jugador1_lado, '2');

  const accDest = dbDestino.prepare('SELECT * FROM acciones WHERE partido_id = ? ORDER BY id').all(imp.partidoId);
  assert.equal(accDest.length, 2);
  assert.equal(accDest[1].id, imp.lastAccionId);
  assert.equal(accDest[1].detalle, 'En sistema');
});
