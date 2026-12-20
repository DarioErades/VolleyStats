// Base de datos del servidor (SQLite integrado en Node, sin dependencias nativas).
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export function abrirDB(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'nube.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      nombre TEXT NOT NULL DEFAULT '',
      hash TEXT NOT NULL,
      creado INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sesiones (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      dispositivo TEXT NOT NULL DEFAULT '',
      tipo TEXT NOT NULL DEFAULT 'web',
      creado INTEGER NOT NULL,
      visto INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS clubs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      codigo TEXT NOT NULL UNIQUE,
      creado INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS miembros (
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      rol TEXT NOT NULL DEFAULT 'miembro',
      creado INTEGER NOT NULL,
      PRIMARY KEY (club_id, usuario_id)
    );

    CREATE TABLE IF NOT EXISTS codigos_vinculo (
      codigo TEXT PRIMARY KEY,
      usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      expira INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS equipos (
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      uid TEXT NOT NULL,
      seq INTEGER NOT NULL,
      actualizado INTEGER NOT NULL,
      borrado INTEGER NOT NULL DEFAULT 0,
      nombre TEXT NOT NULL DEFAULT '',
      doc TEXT NOT NULL,
      PRIMARY KEY (club_id, uid)
    );

    CREATE TABLE IF NOT EXISTS partidos (
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      uid TEXT NOT NULL,
      seq INTEGER NOT NULL,
      actualizado INTEGER NOT NULL,
      borrado INTEGER NOT NULL DEFAULT 0,
      origen TEXT NOT NULL DEFAULT 'escritorio',
      fecha TEXT NOT NULL DEFAULT '',
      equipo_uid TEXT NOT NULL DEFAULT '',
      equipo_nombre TEXT NOT NULL DEFAULT '',
      rival TEXT NOT NULL DEFAULT '',
      torneo TEXT NOT NULL DEFAULT '',
      resultado TEXT NOT NULL DEFAULT '',
      parciales TEXT NOT NULL DEFAULT '',
      n_acciones INTEGER NOT NULL DEFAULT 0,
      subido_por INTEGER,
      doc TEXT NOT NULL,
      tablet TEXT,
      tablet_actualizado INTEGER,
      PRIMARY KEY (club_id, uid)
    );

    CREATE INDEX IF NOT EXISTS idx_equipos_seq ON equipos(club_id, seq);
    CREATE INDEX IF NOT EXISTS idx_partidos_seq ON partidos(club_id, seq);

    CREATE TABLE IF NOT EXISTS meta (clave TEXT PRIMARY KEY, valor INTEGER NOT NULL);
    INSERT OR IGNORE INTO meta (clave, valor) VALUES ('seq', 0);

    CREATE TABLE IF NOT EXISTS enlaces_compartidos (
      token TEXT PRIMARY KEY,
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      tipo TEXT NOT NULL,
      objetivo TEXT NOT NULL,
      creado_por INTEGER,
      creado INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_enlaces_club ON enlaces_compartidos(club_id, tipo, objetivo);
  `);
  // Equipo fusionado en otro (mismo equipo creado en varios dispositivos): sus partidos pasan al otro.
  if (!db.prepare('PRAGMA table_info(equipos)').all().some((c) => c.name === 'fusionado_en')) {
    db.exec('ALTER TABLE equipos ADD COLUMN fusionado_en TEXT');
  }
  return db;
}

// Número de cambio global y creciente: los dispositivos piden "lo que haya después de N".
export function siguienteSeq(db) {
  return db.prepare("UPDATE meta SET valor = valor + 1 WHERE clave = 'seq' RETURNING valor").get().valor;
}

export function enTransaccion(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
