// Sincronización de la base de datos de pista con VolleyStats Nube (servidor-nube/).
//
// Cada equipo y cada partido tiene un uid en la nube (tabla nube_estado). Unos disparadores
// marcan en nube_sucio lo que cambia aquí; al sincronizar:
//   1. se bajan los cambios del servidor desde el último cursor y se aplican (salvo los que se
//      han cambiado también aquí, que mandan los de aquí),
//   2. se suben los equipos y partidos nuevos o cambiados, y los borrados.
// No depende de Electron: recibe la base de datos (envoltorio de database.js) y una función fetch.
import { createHash, randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { normalizarTexto, nombresCompatibles } from './equipos-vinculo-pista.js';

const CAMPOS_ACCION = ['dorsal', 'rotacion', 'tipo_accion', 'subtipo', 'resultado', 'set_numero', 'marcador_local', 'marcador_rival',
  'marcador_pre_local', 'marcador_pre_rival', 'equipo_al_saque', 'punto_num', 'saque_inicio', 'scouting_version', 'video_timestamp',
  'zona_origen', 'zona_destino', 'subzona_destino', 'cono_destino', 'es_favorito', 'equipo', 'codigo', 'rotacion_rival'];
const CAMPOS_PARTIDO = ['fecha', 'torneo', 'fase', 'equipo_nombre', 'rival_nombre', 'resultado', 'resultado_parciales', 'notas', 'finalizado',
  'llevar_rotaciones', 'rotaciones_iniciales', 'calidad_ignorados', 'tiempo_jugado', 'modo_scouting', 'rival_roster', 'rotaciones_rival', 'origen_uid'];
const LOTE = 15;

export function prepararTablas(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS nube_estado (
      tipo TEXT NOT NULL, uid TEXT NOT NULL, local_id INTEGER NOT NULL, hash TEXT, seq INTEGER DEFAULT 0,
      PRIMARY KEY (tipo, uid)
    );
    CREATE INDEX IF NOT EXISTS idx_nube_estado_local ON nube_estado(tipo, local_id);
    CREATE TABLE IF NOT EXISTS nube_sucio (tipo TEXT NOT NULL, local_id INTEGER NOT NULL, actualizado INTEGER DEFAULT 0, PRIMARY KEY (tipo, local_id));
  `);
  const cols = db.prepare('PRAGMA table_info(nube_sucio)').all();
  if (!cols.some((c) => c.name === 'actualizado')) {
    db.exec('ALTER TABLE nube_sucio ADD COLUMN actualizado INTEGER DEFAULT 0;');
  }
  const ts = "CAST(strftime('%s','now') AS INTEGER) * 1000";
  db.exec(`
    DROP TRIGGER IF EXISTS nube_acc_i; DROP TRIGGER IF EXISTS nube_acc_u; DROP TRIGGER IF EXISTS nube_acc_d;
    DROP TRIGGER IF EXISTS nube_ros_i; DROP TRIGGER IF EXISTS nube_ros_u; DROP TRIGGER IF EXISTS nube_ros_d;
    DROP TRIGGER IF EXISTS nube_par_u; DROP TRIGGER IF EXISTS nube_equ_u;
    DROP TRIGGER IF EXISTS nube_jug_i; DROP TRIGGER IF EXISTS nube_jug_u; DROP TRIGGER IF EXISTS nube_jug_d;
    CREATE TRIGGER nube_acc_i AFTER INSERT ON acciones_pista BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('partido', NEW.partido_id, ${ts}); END;
    CREATE TRIGGER nube_acc_u AFTER UPDATE ON acciones_pista BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('partido', NEW.partido_id, ${ts}); END;
    CREATE TRIGGER nube_acc_d AFTER DELETE ON acciones_pista BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('partido', OLD.partido_id, ${ts}); END;
    CREATE TRIGGER nube_ros_i AFTER INSERT ON roster_partido BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('partido', NEW.partido_id, ${ts}); END;
    CREATE TRIGGER nube_ros_u AFTER UPDATE ON roster_partido BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('partido', NEW.partido_id, ${ts}); END;
    CREATE TRIGGER nube_ros_d AFTER DELETE ON roster_partido BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('partido', OLD.partido_id, ${ts}); END;
    CREATE TRIGGER nube_par_u AFTER UPDATE ON partidos_pista BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('partido', NEW.id, ${ts}); END;
    CREATE TRIGGER nube_equ_u AFTER UPDATE ON equipos_pista BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('equipo', NEW.id, ${ts}); END;
    CREATE TRIGGER nube_jug_i AFTER INSERT ON jugadores_pista BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('equipo', NEW.equipo_id, ${ts}); END;
    CREATE TRIGGER nube_jug_u AFTER UPDATE ON jugadores_pista BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('equipo', NEW.equipo_id, ${ts}); END;
    CREATE TRIGGER nube_jug_d AFTER DELETE ON jugadores_pista BEGIN INSERT OR REPLACE INTO nube_sucio (tipo, local_id, actualizado) VALUES ('equipo', OLD.equipo_id, ${ts}); END;
  `);
}

const huella = (doc) => createHash('sha1').update(JSON.stringify(doc)).digest('hex');
const esVideoPublico = (url) => /^https?:\/\//i.test(url || '');

// ---------- documentos a partir de la base de datos local ----------
function docEquipo(db, id) {
  const e = db.prepare('SELECT * FROM equipos_pista WHERE id = ?').get(id);
  if (!e) return null;
  const jugadores = db.prepare('SELECT dorsal, nombre, apellidos, posicion, es_libero, activo FROM jugadores_pista WHERE equipo_id = ? ORDER BY dorsal').all(id)
    .map((j) => ({ dorsal: Number(j.dorsal), nombre: j.nombre || '', apellidos: j.apellidos || '', posicion: j.posicion || '', es_libero: j.es_libero ? 1 : 0, activo: j.activo === 0 ? 0 : 1 }));
  return { nombre: e.nombre || '', abreviatura: e.abreviatura || '', notas: e.notas || '', jugadores };
}

function docPartido(db, id, uidEquipo) {
  const p = db.prepare('SELECT * FROM partidos_pista WHERE id = ?').get(id);
  if (!p) return null;
  const partido = Object.fromEntries(CAMPOS_PARTIDO.map((k) => [k, p[k] ?? null]));
  partido.equipo_uid = p.equipo_id ? uidEquipo(p.equipo_id) : '';
  // Los vídeos locales son rutas de este ordenador: solo se comparten enlaces públicos (YouTube...).
  partido.video_tipo = esVideoPublico(p.video_url) ? p.video_tipo : '';
  partido.video_url = esVideoPublico(p.video_url) ? p.video_url : '';
  const roster = db.prepare('SELECT dorsal, nombre, apellidos, posicion, es_libero FROM roster_partido WHERE partido_id = ? ORDER BY id').all(id)
    .map((j) => ({ dorsal: Number(j.dorsal), nombre: j.nombre || '', apellidos: j.apellidos || '', posicion: j.posicion || '', es_libero: j.es_libero ? 1 : 0 }));
  const acciones = db.prepare('SELECT * FROM acciones_pista WHERE partido_id = ? ORDER BY id').all(id)
    .map((a) => Object.fromEntries(CAMPOS_ACCION.map((k) => [k, a[k] ?? null])));
  return { partido, roster, acciones };
}

// ---------- sincronizador ----------
export function crearSincronizador({ db, fetch: hacerFetch, config, guardarConfig, alCambiar = () => {} }) {
  const estadoDe = (tipo, uid) => db.prepare('SELECT * FROM nube_estado WHERE tipo = ? AND uid = ?').get(tipo, uid);
  const estadoLocal = (tipo, id) => db.prepare('SELECT * FROM nube_estado WHERE tipo = ? AND local_id = ?').get(tipo, id);
  const ponerEstado = (tipo, uid, localId, hash, seq) => db.prepare(`INSERT INTO nube_estado (tipo, uid, local_id, hash, seq) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (tipo, uid) DO UPDATE SET local_id = excluded.local_id, hash = excluded.hash, seq = excluded.seq`).run(tipo, uid, localId, hash, seq || 0);
  const limpiarSucio = (tipo, id) => db.prepare('DELETE FROM nube_sucio WHERE tipo = ? AND local_id = ?').run(tipo, id);

  // uid de un equipo en la nube: el que ya tenga, el primer vínculo que conozca (p. ej. el de la tablet) o uno nuevo.
  function uidEquipo(id) {
    const e = estadoLocal('equipo', id);
    if (e) return e.uid;
    const v = db.prepare('SELECT uid FROM equipos_vinculos_pista WHERE equipo_id = ? ORDER BY rowid LIMIT 1').get(id);
    if (v) return v.uid;
    const uid = `pc-${randomUUID()}`;
    db.prepare('INSERT INTO equipos_vinculos_pista (uid, equipo_id) VALUES (?, ?)').run(uid, id);
    return uid;
  }
  function uidPartido(id) {
    const e = estadoLocal('partido', id);
    if (e) return e.uid;
    const p = db.prepare('SELECT origen_uid FROM partidos_pista WHERE id = ?').get(id);
    if (p?.origen_uid) return p.origen_uid;
    return `pc-${randomUUID()}`;
  }

  async function api(metodo, ruta, cuerpo) {
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${config().token}` };
    let body;
    if (cuerpo) {
      const json = JSON.stringify(cuerpo);
      if (json.length > 2048) {
        body = gzipSync(Buffer.from(json, 'utf8'));
        headers['Content-Encoding'] = 'gzip';
      } else {
        body = json;
      }
    }
    const r = await hacerFetch(`${config().servidor.replace(/\/+$/, '')}${ruta}`, { method: metodo, headers, body });
    let datos = null;
    try { datos = await r.json(); } catch { /* vacío */ }
    if (!r.ok) {
      const err = new Error(datos?.error || `Error ${r.status} del servidor`);
      err.status = r.status;
      throw err;
    }
    return datos;
  }

  // ---------- aplicar lo que llega de la nube ----------
  const vincular = (uid, equipoId) => { if (uid) db.prepare('INSERT OR IGNORE INTO equipos_vinculos_pista (uid, equipo_id) VALUES (?, ?)').run(uid, equipoId); };
  const estaSucio = (tipo, id) => !!db.prepare('SELECT 1 FROM nube_sucio WHERE tipo = ? AND local_id = ?').get(tipo, id);

  // Con la nube solo se reconoce un equipo por su id (estado o vínculo) o por tener el mismo nombre
  // y no estar aún enlazado; equipos con otro nombre se unen a mano desde la web.
  function localDeEquipo(doc) {
    const id = idLocalDe(doc.uid);
    if (id) return id;
    const nombre = normalizarTexto(doc.nombre || doc.equipo_nombre);
    if (!nombre) return null;
    return db.prepare("SELECT id, nombre FROM equipos_pista WHERE id NOT IN (SELECT local_id FROM nube_estado WHERE tipo = 'equipo')").all()
      .find((e) => normalizarTexto(e.nombre) === nombre)?.id ?? null;
  }

  // Equipo local que corresponde a un uid de la nube (por su estado o por un vínculo), o null.
  function idLocalDe(uid) {
    const e = estadoDe('equipo', uid);
    if (e && db.prepare('SELECT 1 FROM equipos_pista WHERE id = ?').get(e.local_id)) return e.local_id;
    return db.prepare('SELECT v.equipo_id FROM equipos_vinculos_pista v JOIN equipos_pista e ON e.id = v.equipo_id WHERE v.uid = ?').get(uid)?.equipo_id ?? null;
  }

  // Pasa todo lo de un equipo local a otro (partidos, jugadores que falten, vínculos) y borra el primero.
  function fusionarLocal(desde, hacia) {
    const nombre = db.prepare('SELECT nombre FROM equipos_pista WHERE id = ?').get(hacia).nombre;
    db.prepare('UPDATE partidos_pista SET equipo_id = ?, equipo_nombre = ? WHERE equipo_id = ?').run(hacia, nombre, desde);
    const destino = new Map(db.prepare('SELECT id, dorsal FROM jugadores_pista WHERE equipo_id = ?').all(hacia).map((j) => [Number(j.dorsal), j.id]));
    db.prepare('SELECT id, dorsal FROM jugadores_pista WHERE equipo_id = ?').all(desde).forEach((j) => {
      const otro = destino.get(Number(j.dorsal));
      if (otro) db.prepare('UPDATE roster_partido SET jugador_pista_id = ? WHERE jugador_pista_id = ?').run(otro, j.id);
      else db.prepare('UPDATE jugadores_pista SET equipo_id = ? WHERE id = ?').run(hacia, j.id);
    });
    db.prepare('UPDATE equipos_vinculos_pista SET equipo_id = ? WHERE equipo_id = ?').run(hacia, desde);
    db.prepare("DELETE FROM nube_estado WHERE tipo = 'equipo' AND local_id = ?").run(desde);
    db.prepare('DELETE FROM equipos_pista WHERE id = ?').run(desde);
    limpiarSucio('equipo', desde);
  }

  // Añade los jugadores que falten (por dorsal) sin quitar ni cambiar los de aquí.
  function unirJugadores(id, jugadores) {
    const hay = new Set(db.prepare('SELECT dorsal FROM jugadores_pista WHERE equipo_id = ?').all(id).map((j) => Number(j.dorsal)));
    (jugadores || []).forEach((j) => {
      const dorsal = Number(j.dorsal);
      if (!Number.isInteger(dorsal) || dorsal < 0 || dorsal > 99 || hay.has(dorsal)) return;
      hay.add(dorsal);
      db.prepare('INSERT INTO jugadores_pista (equipo_id, dorsal, nombre, apellidos, posicion, es_libero, activo) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, dorsal, j.nombre || '', j.apellidos || '', j.posicion || '', j.es_libero ? 1 : 0, j.activo === 0 ? 0 : 1);
    });
  }

  // Jugadores unidos con otro dorsal en la nube (duplicados): se quitan de la plantilla de aquí y sus
  // apariciones en plantillas de partidos pasan al jugador que queda.
  function aplicarBajas(id, bajas) {
    (bajas || []).forEach((b) => {
      const j = db.prepare('SELECT id, nombre, apellidos FROM jugadores_pista WHERE equipo_id = ? AND dorsal = ?').get(id, Number(b.dorsal));
      if (!j || !nombresCompatibles([j.nombre, j.apellidos].filter(Boolean).join(' '), b.nombre)) return;
      const destino = b.en != null ? db.prepare('SELECT id FROM jugadores_pista WHERE equipo_id = ? AND dorsal = ?').get(id, Number(b.en)) : null;
      db.prepare('UPDATE roster_partido SET jugador_pista_id = ? WHERE jugador_pista_id = ?').run(destino?.id ?? null, j.id);
      db.prepare('DELETE FROM jugadores_pista WHERE id = ?').run(j.id);
    });
  }

  function aplicarEquipo(doc) {
    // En la nube se unió este equipo con otro: aquí también.
    if (doc.fusionadoEn) {
      const de = idLocalDe(doc.uid);
      const en = idLocalDe(doc.fusionadoEn);
      if (de && en && de !== en) fusionarLocal(de, en);
      const destino = en || de;
      db.prepare("DELETE FROM nube_estado WHERE tipo = 'equipo' AND uid = ?").run(doc.uid);
      if (destino) {
        vincular(doc.uid, destino);
        vincular(doc.fusionadoEn, destino);
        if (!estadoDe('equipo', doc.fusionadoEn)) ponerEstado('equipo', doc.fusionadoEn, destino, huella(docEquipo(db, destino)), 0);
        limpiarSucio('equipo', destino);
      }
      return de ? 1 : 0;
    }
    let id = localDeEquipo(doc);
    // Primera vez que este equipo local se enlaza con el de la nube (otro dispositivo lo subió antes):
    // se unen las plantillas sin quitar nada de aquí y luego se sube la unión.
    if (id && !estadoDe('equipo', doc.uid) && !doc.borrado) {
      unirJugadores(id, doc.jugadores);
      aplicarBajas(id, doc.bajas);
      vincular(doc.uid, id);
      db.prepare("DELETE FROM nube_estado WHERE tipo = 'equipo' AND local_id = ?").run(id);
      ponerEstado('equipo', doc.uid, id, '', doc.seq);
      return 1;
    }
    if (doc.borrado) {
      if (id && !estaSucio('equipo', id) && estadoDe('equipo', doc.uid)) db.prepare('DELETE FROM equipos_pista WHERE id = ?').run(id);
      db.prepare("DELETE FROM nube_estado WHERE tipo = 'equipo' AND uid = ?").run(doc.uid);
      return 0;
    }
    // Ya conocido y cambiado aquí desde la última vez: gana lo de aquí (se subirá después).
    const previo = estadoDe('equipo', doc.uid);
    if (id && previo && estaSucio('equipo', id) && huella(docEquipo(db, id)) !== previo.hash) return 0;
    if (!id) {
      id = db.prepare('INSERT INTO equipos_pista (nombre, abreviatura, notas) VALUES (?, ?, ?)').run(doc.nombre || 'Equipo', doc.abreviatura || '', doc.notas || '').lastInsertRowid;
    } else {
      db.prepare('UPDATE equipos_pista SET nombre = ?, abreviatura = ?, notas = ? WHERE id = ?').run(doc.nombre || 'Equipo', doc.abreviatura || '', doc.notas || '', id);
    }
    vincular(doc.uid, id);
    const existentes = new Map(db.prepare('SELECT id, dorsal FROM jugadores_pista WHERE equipo_id = ?').all(id).map((j) => [Number(j.dorsal), j.id]));
    const llegan = new Set();
    (doc.jugadores || []).forEach((j) => {
      const dorsal = Number(j.dorsal);
      if (!Number.isInteger(dorsal) || dorsal < 0 || dorsal > 99 || llegan.has(dorsal)) return;
      llegan.add(dorsal);
      const datos = [j.nombre || '', j.apellidos || '', j.posicion || '', j.es_libero ? 1 : 0, j.activo === 0 ? 0 : 1];
      if (existentes.has(dorsal)) db.prepare('UPDATE jugadores_pista SET nombre = ?, apellidos = ?, posicion = ?, es_libero = ?, activo = ? WHERE id = ?').run(...datos, existentes.get(dorsal));
      else db.prepare('INSERT INTO jugadores_pista (equipo_id, dorsal, nombre, apellidos, posicion, es_libero, activo) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, dorsal, ...datos);
    });
    // No se borran jugadores de aquí que no vengan (en la nube las plantillas solo se suman), salvo los
    // que se unieron con otro dorsal.
    aplicarBajas(id, doc.bajas);
    ponerEstado('equipo', doc.uid, id, huella(docEquipo(db, id)), doc.seq);
    limpiarSucio('equipo', id);
    return 1;
  }

  function equipoParaPartido(p) {
    const id = (p.equipo_uid && idLocalDe(p.equipo_uid))
      || db.prepare('SELECT id, nombre FROM equipos_pista').all().find((e) => normalizarTexto(e.nombre) === normalizarTexto(p.equipo_nombre))?.id
      || db.prepare('INSERT INTO equipos_pista (nombre) VALUES (?)').run(p.equipo_nombre || 'Mi equipo').lastInsertRowid;
    vincular(p.equipo_uid, id);
    return id;
  }

  function aplicarPartido(doc) {
    const previo = estadoDe('partido', doc.uid);
    let id = previo && db.prepare('SELECT 1 FROM partidos_pista WHERE id = ?').get(previo.local_id) ? previo.local_id : null;
    if (!id && doc.uid) id = db.prepare('SELECT id FROM partidos_pista WHERE origen_uid = ?').get(doc.uid)?.id ?? null;
    if (doc.borrado) {
      if (id && previo && !estaSucio('partido', id)) {
        db.prepare('DELETE FROM acciones_pista WHERE partido_id = ?').run(id);
        db.prepare('DELETE FROM roster_partido WHERE partido_id = ?').run(id);
        db.prepare('DELETE FROM partidos_pista WHERE id = ?').run(id);
        limpiarSucio('partido', id);
      }
      db.prepare("DELETE FROM nube_estado WHERE tipo = 'partido' AND uid = ?").run(doc.uid);
      return 0;
    }
    if (id && previo && estaSucio('partido', id) && huella(docPartido(db, id, uidEquipo)) !== previo.hash) return 0;
    // Ya lo teníamos aquí (p. ej. importado de la tablet con un archivo) y es la primera vez que se
    // enlaza: manda la versión de aquí, que puede tener vídeo, notas o correcciones. Se subirá luego.
    if (id && !previo) { ponerEstado('partido', doc.uid, id, '', doc.seq); return 0; }

    const p = doc.partido || {};
    const roster = doc.roster || [];
    const actual = id ? db.prepare('SELECT * FROM partidos_pista WHERE id = ?').get(id) : null;
    const equipoId = (actual?.equipo_id && (!p.equipo_uid || uidEquipo(actual.equipo_id) === p.equipo_uid)) ? actual.equipo_id : equipoParaPartido(p);
    const fila = Object.fromEntries(CAMPOS_PARTIDO.map((k) => [k, p[k] ?? null]));
    fila.fecha = fila.fecha || new Date().toISOString().slice(0, 10);
    fila.equipo_nombre = fila.equipo_nombre || '';
    fila.rival_nombre = fila.rival_nombre || '';
    fila.origen_uid = fila.origen_uid || (actual?.origen_uid ?? null);
    // Si en la nube no hay vídeo, se conserva el vídeo local de este ordenador.
    const video = esVideoPublico(p.video_url) ? { video_tipo: p.video_tipo || 'youtube', video_url: p.video_url } : { video_tipo: actual?.video_tipo || 'ninguno', video_url: actual?.video_url || '' };
    const valores = { ...fila, ...video, equipo_id: equipoId };
    const columnas = Object.keys(valores);
    if (id) {
      db.prepare(`UPDATE partidos_pista SET ${columnas.map((c) => `${c} = @${c}`).join(', ')} WHERE id = @id`).run({ ...valores, id });
      db.prepare('DELETE FROM acciones_pista WHERE partido_id = ?').run(id);
      db.prepare('DELETE FROM roster_partido WHERE partido_id = ?').run(id);
    } else {
      id = db.prepare(`INSERT INTO partidos_pista (${columnas.join(', ')}) VALUES (${columnas.map((c) => `@${c}`).join(', ')})`).run(valores).lastInsertRowid;
    }
    const porDorsal = new Map(db.prepare('SELECT id, dorsal, nombre FROM jugadores_pista WHERE equipo_id = ?').all(equipoId).map((j) => [Number(j.dorsal), j]));
    const insRoster = db.prepare('INSERT INTO roster_partido (partido_id, dorsal, nombre, apellidos, posicion, es_libero, jugador_pista_id) VALUES (?, ?, ?, ?, ?, ?, ?)');
    roster.forEach((j) => {
      const dorsal = Number(j.dorsal);
      if (!Number.isInteger(dorsal) || dorsal < 0 || dorsal > 99) return;
      let jug = porDorsal.get(dorsal);
      if (!jug) {
        const jid = db.prepare('INSERT INTO jugadores_pista (equipo_id, dorsal, nombre, apellidos, posicion, es_libero) VALUES (?, ?, ?, ?, ?, ?)').run(equipoId, dorsal, j.nombre || '', j.apellidos || '', j.posicion || '', j.es_libero ? 1 : 0).lastInsertRowid;
        jug = { id: jid, dorsal, nombre: j.nombre };
        porDorsal.set(dorsal, jug);
      }
      insRoster.run(id, dorsal, j.nombre || '', j.apellidos || '', j.posicion || '', j.es_libero ? 1 : 0, jug.id);
    });
    const insAccion = db.prepare(`INSERT INTO acciones_pista (partido_id, ${CAMPOS_ACCION.join(', ')}) VALUES (@partido_id, ${CAMPOS_ACCION.map((c) => `@${c}`).join(', ')})`);
    (doc.acciones || []).forEach((a) => {
      const v = Object.fromEntries(CAMPOS_ACCION.map((k) => [k, a[k] ?? null]));
      insAccion.run({
        ...v, partido_id: id, dorsal: Number(v.dorsal) || 0, tipo_accion: v.tipo_accion || 'rival', resultado: v.resultado ?? '#',
        subtipo: v.subtipo ?? '', set_numero: v.set_numero ?? 1, rotacion: v.rotacion ?? 1, marcador_local: v.marcador_local ?? '0', marcador_rival: v.marcador_rival ?? '0',
        es_favorito: v.es_favorito ? 1 : 0, equipo: v.equipo || 'local', codigo: v.codigo ?? '', video_timestamp: v.video_timestamp ?? 0,
        zona_origen: v.zona_origen ?? 0, zona_destino: v.zona_destino ?? 0,
        subzona_destino: v.subzona_destino ?? '', cono_destino: v.cono_destino ?? 0,
        scouting_version: v.scouting_version ?? 2,
        equipo_al_saque: v.equipo_al_saque || 'local', marcador_pre_local: v.marcador_pre_local ?? v.marcador_local ?? '0', marcador_pre_rival: v.marcador_pre_rival ?? v.marcador_rival ?? '0'
      });
    });
    ponerEstado('partido', doc.uid, id, huella(docPartido(db, id, uidEquipo)), doc.seq);
    limpiarSucio('partido', id);
    return 1;
  }

  // ---------- bajar ----------
  async function bajar(resumen) {
    let cursor = config().cursor || 0;
    for (let vueltas = 0; vueltas < 500; vueltas++) {
      const r = await api('GET', `/api/clubs/${config().clubId}/cambios?desde=${cursor}`);
      db.transaction(() => {
        r.equipos.forEach((d) => {
          const e = estadoDe('equipo', d.uid);
          if (e && e.seq === d.seq) return; // es nuestro propio cambio que vuelve
          resumen.equiposBajados += aplicarEquipo(d);
        });
        r.partidos.forEach((d) => {
          const e = estadoDe('partido', d.uid);
          if (e && e.seq === d.seq) return;
          resumen.partidosBajados += aplicarPartido(d);
        });
      })();
      cursor = r.cursor;
      guardarConfig({ cursor });
      if (!r.mas) break;
    }
  }

  // ---------- subir ----------
  function pendientes(tipo, tabla) {
    const ids = new Set([
      ...db.prepare('SELECT local_id FROM nube_sucio WHERE tipo = ?').all(tipo).map((x) => x.local_id),
      ...db.prepare(`SELECT id FROM ${tabla} WHERE id NOT IN (SELECT local_id FROM nube_estado WHERE tipo = ?)`).all(tipo).map((x) => x.id),
      // enlazados por primera vez con la nube: hay que subir la versión de aquí
      ...db.prepare("SELECT local_id FROM nube_estado WHERE tipo = ? AND (hash IS NULL OR hash = '')").all(tipo).map((x) => x.local_id)
    ]);
    const borrados = db.prepare(`SELECT uid, local_id FROM nube_estado WHERE tipo = ? AND local_id NOT IN (SELECT id FROM ${tabla})`).all(tipo);
    return { ids: [...ids], borrados };
  }

  async function subirLote(tipo, items, resumen) {
    if (!items.length) return;
    const cuerpo = tipo === 'equipo' ? { equipos: items.map((x) => x.envio) } : { partidos: items.map((x) => x.envio) };
    const r = await api('POST', `/api/clubs/${config().clubId}/cambios`, cuerpo);
    const aceptados = new Map((tipo === 'equipo' ? r.equipos : r.partidos).map((x) => [x.uid, x.seq]));
    const canonicos = new Map((tipo === 'equipo' ? r.equipos : []).filter((x) => x.canonico && x.canonico !== x.uid).map((x) => [x.uid, x.canonico]));
    db.transaction(() => {
      items.forEach((x) => {
        if (!aceptados.has(x.envio.uid)) return;
        if (canonicos.has(x.envio.uid)) {
          // La nube ya tenía este equipo (otro dispositivo lo subió con otro id): se usa el suyo.
          const canon = canonicos.get(x.envio.uid);
          const otro = idLocalDe(canon);
          if (otro && otro !== x.localId) fusionarLocal(x.localId, otro);
          const destino = otro || x.localId;
          db.prepare("DELETE FROM nube_estado WHERE tipo = 'equipo' AND uid = ?").run(x.envio.uid);
          vincular(canon, destino);
          ponerEstado('equipo', canon, destino, huella(docEquipo(db, destino)), 0); // la plantilla unida se baja en la próxima vuelta
          limpiarSucio('equipo', destino);
          resumen.equiposSubidos++;
          return;
        }
        if (x.envio.borrado) db.prepare('DELETE FROM nube_estado WHERE tipo = ? AND uid = ?').run(tipo, x.envio.uid);
        else { ponerEstado(tipo, x.envio.uid, x.localId, x.hash, aceptados.get(x.envio.uid)); limpiarSucio(tipo, x.localId); }
        resumen[tipo === 'equipo' ? 'equiposSubidos' : 'partidosSubidos']++;
      });
      // En la nube hay una versión más nueva: se aplica aquí.
      (tipo === 'equipo' ? r.rechazados.equipos : r.rechazados.partidos).forEach((d) => {
        if (tipo === 'equipo') { limpiarSucio('equipo', estadoDe('equipo', d.uid)?.local_id ?? -1); resumen.equiposBajados += aplicarEquipo(d); } else { limpiarSucio('partido', estadoDe('partido', d.uid)?.local_id ?? -1); resumen.partidosBajados += aplicarPartido(d); }
      });
    })();
    r.errores?.forEach((e) => resumen.errores.push(`${e.uid}: ${e.error}`));
  }

  async function subir(tipo, resumen) {
    const tabla = tipo === 'equipo' ? 'equipos_pista' : 'partidos_pista';
    const { ids, borrados } = pendientes(tipo, tabla);
    const ahora = Date.now();
    let lote = [];
    for (const id of ids) {
      const doc = tipo === 'equipo' ? docEquipo(db, id) : docPartido(db, id, uidEquipo);
      if (!doc) { limpiarSucio(tipo, id); continue; }
      const hash = huella(doc);
      const previo = estadoLocal(tipo, id);
      if (previo && previo.hash === hash) { limpiarSucio(tipo, id); continue; }
      const uid = previo?.uid || (tipo === 'equipo' ? uidEquipo(id) : uidPartido(id));
      const tsSucio = db.prepare('SELECT actualizado FROM nube_sucio WHERE tipo = ? AND local_id = ?').get(tipo, id)?.actualizado || 0;
      lote.push({ localId: id, hash, envio: { uid, actualizado: tsSucio > 0 ? tsSucio : ahora, ...doc } });
      if (lote.length >= LOTE) { await subirLote(tipo, lote, resumen); lote = []; }
    }
    lote.push(...borrados.map((b) => ({ localId: b.local_id, envio: { uid: b.uid, actualizado: ahora, borrado: true } })));
    for (let i = 0; i < lote.length; i += LOTE) await subirLote(tipo, lote.slice(i, i + LOTE), resumen);
  }

  let enCurso = null;
  async function sincronizar() {
    if (enCurso) return enCurso;
    const c = config();
    if (!c.token || !c.clubId || !c.servidor) throw new Error('Vincula primero este ordenador con un club de VolleyStats Nube.');
    enCurso = (async () => {
      const resumen = { partidosBajados: 0, equiposBajados: 0, partidosSubidos: 0, equiposSubidos: 0, errores: [] };
      prepararTablas(db);
      await bajar(resumen);
      await subir('equipo', resumen);
      await subir('partido', resumen);
      if (resumen.partidosBajados || resumen.equiposBajados) alCambiar(resumen);
      return resumen;
    })();
    try { return await enCurso; } finally { enCurso = null; }
  }

  // Al cambiar de club se empieza de cero: todo se considera nuevo para el club nuevo.
  function olvidarEstado() {
    prepararTablas(db);
    db.exec('DELETE FROM nube_estado; DELETE FROM nube_sucio;');
  }

  return { sincronizar, olvidarEstado, api };
}
