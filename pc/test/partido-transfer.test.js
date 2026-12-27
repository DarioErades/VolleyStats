import test from 'node:test';
import assert from 'node:assert/strict';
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

// Base de datos en memoria sin dependencias externas (los tests en CI corren sin npm install).
function crearDbMemoria() {
  const tablas = {
    equipos_pista: [],
    jugadores_pista: [],
    partidos_pista: [],
    roster_partido: [],
    acciones_pista: [],
    partidos: [],
    acciones: []
  };
  const seq = Object.fromEntries(Object.keys(tablas).map((k) => [k, 0]));

  const insertar = (tabla, fila) => {
    const id = ++seq[tabla];
    const registro = { id, ...fila };
    tablas[tabla].push(registro);
    return { lastInsertRowid: id };
  };

  return {
    tablas,
    insertar,
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      return {
        run(arg) {
          const ins = q.match(/^INSERT INTO (\w+)\s*\(([^)]+)\)/i);
          if (!ins) throw new Error(`SQL no soportado en mock run(): ${q}`);
          const tabla = ins[1];
          const cols = ins[2].split(',').map((c) => c.trim());
          const fila = {};
          if (arg && typeof arg === 'object' && !Array.isArray(arg)) {
            cols.forEach((c) => { fila[c] = c in arg ? arg[c] : null; });
          } else {
            cols.forEach((c, i) => { fila[c] = arguments[i] ?? null; });
          }
          return insertar(tabla, fila);
        },
        get(id) {
          const m = q.match(/^SELECT \* FROM (\w+) WHERE id = \?/i);
          if (!m) throw new Error(`SQL no soportado en mock get(): ${q}`);
          return tablas[m[1]].find((r) => r.id === id);
        },
        all(id) {
          const m = q.match(/^SELECT .+ FROM (\w+) WHERE (\w+) = \?/i);
          if (!m) throw new Error(`SQL no soportado en mock all(): ${q}`);
          const [, tabla, col] = m;
          return tablas[tabla].filter((r) => r[col] === id).map((r) => ({ ...r }));
        }
      };
    }
  };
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

test('exportar e importar un partido de pista a mitad de scout conserva todo el estado', () => {
  const dbOrigen = crearDbMemoria();
  const dbDestino = crearDbMemoria();

  const equipoId = dbOrigen.insertar('equipos_pista', { nombre: 'CV Local' }).lastInsertRowid;
  const partidoId = dbOrigen.insertar('partidos_pista', {
    fecha: '2026-12-23', torneo: 'Liga', fase: 'J5', equipo_id: equipoId,
    equipo_nombre: 'CV Local', rival_nombre: 'CV Rival',
    video_tipo: 'local', video_url: 'C:\\videos\\partido.mp4', video_inicio: 61.5,
    resultado: '14-12', resultado_parciales: '', notas: 'Nota en curso', finalizado: 0,
    llevar_rotaciones: 1, rotaciones_iniciales: JSON.stringify({ 1: { 1: 7, 2: 12 }, 2: { 1: 12, 2: 7 } }),
    calidad_ignorados: '[]', origen_uid: null, tiempo_jugado: null,
    modo_scouting: 'complejo', rival_equipo_id: null,
    rival_roster: JSON.stringify([{ dorsal: 4, nombre: 'Ana' }]),
    rotaciones_rival: JSON.stringify({ 1: { 1: 4 } })
  }).lastInsertRowid;

  dbOrigen.insertar('roster_partido', { partido_id: partidoId, dorsal: 7, nombre: 'Laura', apellidos: '', posicion: 'Colocadora', es_libero: 0 });
  dbOrigen.insertar('roster_partido', { partido_id: partidoId, dorsal: 12, nombre: 'Marta', apellidos: '', posicion: 'Líbero', es_libero: 1 });

  dbOrigen.insertar('acciones_pista', {
    partido_id: partidoId, dorsal: 7, rotacion: 1, tipo_accion: 'fin_set', subtipo: 'Ganador Set',
    resultado: 'local', set_numero: 1, marcador_local: '25', marcador_rival: '20',
    marcador_pre_local: '25', marcador_pre_rival: '20', equipo_al_saque: 'local',
    punto_num: null, saque_inicio: null, scouting_version: 2, video_timestamp: 1200,
    zona_origen: 0, zona_destino: 0, subzona_destino: '', cono_destino: 0,
    es_favorito: 0, equipo: 'local', codigo: '', rotacion_rival: null
  });
  dbOrigen.insertar('acciones_pista', {
    partido_id: partidoId, dorsal: 7, rotacion: 2, tipo_accion: 'saque', subtipo: 'Flotante',
    resultado: '#', set_numero: 2, marcador_local: '14', marcador_rival: '12',
    marcador_pre_local: '13', marcador_pre_rival: '12', equipo_al_saque: 'local',
    punto_num: 26, saque_inicio: 'local', scouting_version: 2, video_timestamp: 1845.5,
    zona_origen: 1, zona_destino: 5, subzona_destino: 'B', cono_destino: 0,
    es_favorito: 1, equipo: 'local', codigo: '*7SM#', rotacion_rival: 3
  });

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
  assert.equal(pDest.video_inicio, 61.5);
  assert.equal(pDest.modo_scouting, 'complejo');
  assert.equal(pDest.llevar_rotaciones, 1);

  const rosterDest = dbDestino.tablas.roster_partido.filter((r) => r.partido_id === imp.partidoId);
  assert.equal(rosterDest.length, 2);
  assert.equal(rosterDest[1].es_libero, 1);

  const accDest = dbDestino.tablas.acciones_pista.filter((a) => a.partido_id === imp.partidoId);
  assert.equal(accDest.length, 2);
  assert.equal(accDest[1].codigo, '*7SM#');
  assert.equal(accDest[1].video_timestamp, 1845.5);
});

test('exportar e importar un partido de playa conserva acciones, youtube y devuelve lastAccionId', () => {
  const dbOrigen = crearDbMemoria();
  const dbDestino = crearDbMemoria();

  const partidoId = dbOrigen.insertar('partidos', {
    fecha: '2026-12-23', torneo: 'Open', fase: 'Semis',
    jugador1_nombre: 'Ana', jugador2_nombre: 'Bea', jugador1_lado: '2',
    video_tipo: 'youtube', video_url: 'https://youtu.be/abc123', video_inicio: 754,
    resultado: '1-0', notas: 'Vamos bien', finalizado: 0
  }).lastInsertRowid;

  dbOrigen.insertar('acciones', {
    partido_id: partidoId, jugador_nombre: 'Ana', complejo: 'K1', tipo_accion: 'fin_set',
    subtipo: '', resultado: 'local', set_numero: 1, marcador_local: '21', marcador_rival: '18',
    marcador_pre_local: '21', marcador_pre_rival: '18', equipo_al_saque: 'local',
    scouting_version: 0, video_timestamp: 900, zona_campo: '', tipo_saque: '', detalle: '', es_favorito: 0
  });
  dbOrigen.insertar('acciones', {
    partido_id: partidoId, jugador_nombre: 'Bea', complejo: 'K2', tipo_accion: 'ataque',
    subtipo: 'Diagonal', resultado: 'punto', set_numero: 2, marcador_local: '5', marcador_rival: '4',
    marcador_pre_local: '5', marcador_pre_rival: '4', equipo_al_saque: 'local',
    scouting_version: 0, video_timestamp: 1050.2, zona_campo: '', tipo_saque: '', detalle: 'En sistema', es_favorito: 0
  });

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
  assert.equal(pDest.video_inicio, 754);
  assert.equal(pDest.jugador1_lado, '2');

  const accDest = dbDestino.tablas.acciones.filter((a) => a.partido_id === imp.partidoId);
  assert.equal(accDest.length, 2);
  assert.equal(accDest[1].id, imp.lastAccionId);
  assert.equal(accDest[1].detalle, 'En sistema');
});
