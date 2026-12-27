// Servidor de VolleyStats Nube: cuentas, clubes, sincronización de partidos/equipos entre
// dispositivos (escritorio y tablet) y la web de estadísticas (carpeta web/).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { abrirDB, siguienteSeq, enTransaccion } from './db.js';
import { hashPassword, comprobarPassword, nuevoToken, hashToken, codigoAleatorio, limitar, superado } from './auth.js';
import { partidoDesdeEscritorio, partidoDesdeTablet, equipoNormalizado, UID_VALIDO } from './documentos.js';
import { crearDirecto } from './directo.js';
import { cambiarDorsalPartido, unificarNombresPartido, completaNombre, sinBajas, mejorNombre, nombreCompleto, nombresCompatibles, sugerirDuplicados } from './jugadores.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WEB = path.join(RAIZ, 'web');
const PUERTO = Number(process.env.PORT) || 3000;
const REGISTRO_ABIERTO = process.env.REGISTRO_ABIERTO !== '0';
const db = abrirDB(process.env.DATOS || path.join(RAIZ, 'datos'));

class ErrorHttp extends Error {
  constructor(status, mensaje) { super(mensaje); this.status = status; }
}
const fallo = (status, mensaje) => { throw new ErrorHttp(status, mensaje); };

// ---------- utilidades HTTP ----------
function enviar(req, res, status, cuerpo, tipo = 'application/json; charset=utf-8') {
  let datos = Buffer.isBuffer(cuerpo) ? cuerpo : Buffer.from(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo));
  const cabeceras = { 'Content-Type': tipo, 'X-Content-Type-Options': 'nosniff' };
  if (datos.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    datos = zlib.gzipSync(datos, { level: 6 });
    cabeceras['Content-Encoding'] = 'gzip';
    cabeceras.Vary = 'Accept-Encoding';
  }
  cabeceras['Content-Length'] = datos.length;
  res.writeHead(status, { ...res._extra, ...cabeceras });
  res.end(datos);
}

function leerCuerpo(req, max = 60 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let flujo = req;
    if ((req.headers['content-encoding'] || '').includes('gzip')) flujo = req.pipe(zlib.createGunzip());
    const trozos = []; let total = 0;
    flujo.on('data', (c) => {
      total += c.length;
      if (total > max) { reject(new ErrorHttp(413, 'Demasiados datos')); req.destroy(); return; }
      trozos.push(c);
    });
    flujo.on('end', () => {
      if (!total) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(trozos).toString('utf8'))); } catch { reject(new ErrorHttp(400, 'JSON no válido')); }
    });
    flujo.on('error', () => reject(new ErrorHttp(400, 'Cuerpo no válido')));
  });
}

const ipDe = (req) => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const texto = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ahora = () => Date.now();

// ---------- sesión ----------
function usuarioDe(req) {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
  if (!m) fallo(401, 'Inicia sesión');
  const s = db.prepare(`SELECT s.id AS sesion_id, s.visto, u.id, u.email, u.nombre FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id WHERE s.token_hash = ?`).get(hashToken(m[1]));
  if (!s) fallo(401, 'La sesión ha caducado: vuelve a iniciar sesión');
  if (ahora() - s.visto > 60_000) db.prepare('UPDATE sesiones SET visto = ? WHERE id = ?').run(ahora(), s.sesion_id);
  return s;
}

function crearSesion(usuarioId, cuerpo) {
  const token = nuevoToken();
  const tipo = ['web', 'escritorio', 'tablet'].includes(cuerpo.tipo) ? cuerpo.tipo : 'web';
  db.prepare('INSERT INTO sesiones (token_hash, usuario_id, dispositivo, tipo, creado, visto) VALUES (?, ?, ?, ?, ?, ?)')
    .run(hashToken(token), usuarioId, texto(cuerpo.dispositivo, 120) || tipo, tipo, ahora(), ahora());
  return token;
}

function miembro(usuario, clubId, soloAdmin = false) {
  const m = db.prepare('SELECT c.id, c.nombre, c.codigo, m.rol FROM miembros m JOIN clubs c ON c.id = m.club_id WHERE m.club_id = ? AND m.usuario_id = ?').get(Number(clubId), usuario.id);
  if (!m) fallo(404, 'No perteneces a ese club');
  if (soloAdmin && m.rol !== 'admin') fallo(403, 'Solo los administradores del club pueden hacer eso');
  return m;
}

const datosUsuario = (u) => ({ id: u.id, email: u.email, nombre: u.nombre });
const clubsDe = (u) => db.prepare('SELECT c.id, c.nombre, c.codigo, m.rol, (SELECT COUNT(*) FROM partidos p WHERE p.club_id = c.id AND p.borrado = 0) AS partidos FROM miembros m JOIN clubs c ON c.id = m.club_id WHERE m.usuario_id = ? ORDER BY c.nombre').all(u.id)
  .map((c) => ({ ...c, codigo: c.rol === 'admin' ? c.codigo : undefined }));

function nuevoCodigoClub() {
  for (;;) { const c = codigoAleatorio(8); if (!db.prepare('SELECT 1 FROM clubs WHERE codigo = ?').get(c)) return c; }
}

// ---------- sincronización ----------
const resumenPartido = (r) => ({
  uid: r.uid, seq: r.seq, actualizado: r.actualizado, origen: r.origen, fecha: r.fecha, equipo_uid: r.equipo_uid,
  equipo_nombre: r.equipo_nombre, rival: r.rival, torneo: r.torneo, resultado: r.resultado, parciales: r.parciales, n_acciones: r.n_acciones
});

// ---------- equipos: el mismo equipo creado en varios dispositivos se une en uno ----------
const normalizarNombre = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Sigue los alias hasta el equipo que queda (el canónico).
function canonico(clubId, uid) {
  let actual = uid;
  for (let i = 0; i < 10 && actual; i++) {
    const f = db.prepare('SELECT fusionado_en FROM equipos WHERE club_id = ? AND uid = ?').get(clubId, actual);
    if (!f?.fusionado_en) return actual;
    actual = f.fusionado_en;
  }
  return actual;
}

function equipoPorNombre(clubId, nombre, excepto = '') {
  const n = normalizarNombre(nombre);
  if (!n) return null;
  return db.prepare('SELECT uid, nombre FROM equipos WHERE club_id = ? AND borrado = 0 AND fusionado_en IS NULL AND uid <> ?').all(clubId, excepto)
    .find((e) => normalizarNombre(e.nombre) === n) || null;
}

// Añade a la plantilla del equipo los jugadores que no tenga (por dorsal) y completa nombres vacíos.
function unirPlantilla(clubId, uid, jugadores) {
  const fila = db.prepare('SELECT doc, actualizado FROM equipos WHERE club_id = ? AND uid = ?').get(clubId, uid);
  if (!fila) return;
  const doc = JSON.parse(fila.doc || '{}');
  const lista = Array.isArray(doc.jugadores) ? doc.jugadores : [];
  const porDorsal = new Map(lista.map((j) => [Number(j.dorsal), j]));
  let cambia = false;
  sinBajas(jugadores || [], doc.bajas).forEach((j) => {
    const x = porDorsal.get(Number(j.dorsal));
    if (!x) { lista.push(j); porDorsal.set(Number(j.dorsal), j); cambia = true; } else if (!x.nombre && j.nombre) { Object.assign(x, { nombre: j.nombre, apellidos: j.apellidos || x.apellidos }); cambia = true; }
  });
  if (!cambia) return;
  doc.jugadores = lista.sort((a, b) => a.dorsal - b.dorsal);
  db.prepare('UPDATE equipos SET doc = ?, seq = ?, actualizado = ? WHERE club_id = ? AND uid = ?')
    .run(JSON.stringify(doc), siguienteSeq(db), Math.max(ahora(), fila.actualizado + 1), clubId, uid);
}

function guardarEquipo(clubId, e) {
  const uid = texto(e.uid, 80);
  if (!UID_VALIDO.test(uid)) return { error: 'uid no válido' };
  const actualizado = Number(e.actualizado) || ahora();
  const previo = db.prepare('SELECT actualizado, fusionado_en FROM equipos WHERE club_id = ? AND uid = ?').get(clubId, uid);
  // Ya es un alias: lo que llegue se une al equipo que queda.
  if (previo?.fusionado_en) {
    const canon = canonico(clubId, uid);
    if (!e.borrado) unirPlantilla(clubId, canon, equipoNormalizado(e).jugadores);
    return { uid, seq: db.prepare('SELECT seq FROM equipos WHERE club_id = ? AND uid = ?').get(clubId, uid).seq, canonico: canon };
  }
  // Equipo nuevo con el nombre de uno que ya está en el club: es el mismo, se une a él.
  if (!previo && !e.borrado) {
    const mismo = equipoPorNombre(clubId, e.nombre);
    if (mismo) {
      const seq = siguienteSeq(db);
      db.prepare("INSERT INTO equipos (club_id, uid, seq, actualizado, borrado, nombre, doc, fusionado_en) VALUES (?, ?, ?, ?, 0, ?, '{}', ?)")
        .run(clubId, uid, seq, actualizado, texto(e.nombre, 160), mismo.uid);
      unirPlantilla(clubId, mismo.uid, equipoNormalizado(e).jugadores);
      return { uid, seq, canonico: mismo.uid };
    }
  }
  if (previo && previo.actualizado > actualizado) return { rechazado: true, uid };
  const seq = siguienteSeq(db);
  const doc = e.borrado ? null : equipoNormalizado(e);
  // Las plantillas se suman: lo que llega manda en sus dorsales y los demás jugadores se conservan,
  // así un dispositivo con la plantilla incompleta nunca quita jugadores a los demás.
  const anterior = previo ? db.prepare('SELECT nombre, doc, borrado FROM equipos WHERE club_id = ? AND uid = ?').get(clubId, uid) : null;
  if (doc && anterior && !anterior.borrado) {
    const docAnterior = JSON.parse(anterior.doc || '{}');
    const bajas = [...(docAnterior.bajas || [])];
    if (Array.isArray(e.bajas)) {
      e.bajas.forEach((b) => {
        const d = Number(b?.dorsal ?? b);
        if (Number.isFinite(d) && !bajas.some((x) => Number(x.dorsal) === d)) bajas.push({ dorsal: d, nombre: texto(b?.nombre, 120) });
      });
    }
    doc.jugadores = sinBajas(doc.jugadores, bajas);
    if (bajas.length) doc.bajas = bajas;
    const llegan = new Set(doc.jugadores.map((j) => Number(j.dorsal)));
    const previosFiltrados = sinBajas(docAnterior.jugadores || [], bajas).filter((j) => !llegan.has(Number(j.dorsal)));
    doc.jugadores = [...doc.jugadores, ...previosFiltrados].sort((a, b) => a.dorsal - b.dorsal);
    if (normalizarNombre(doc.nombre) === normalizarNombre(anterior.nombre)) doc.nombre = anterior.nombre;
  }
  db.prepare(`INSERT INTO equipos (club_id, uid, seq, actualizado, borrado, nombre, doc) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (club_id, uid) DO UPDATE SET seq = excluded.seq, actualizado = excluded.actualizado, borrado = excluded.borrado, nombre = excluded.nombre, doc = excluded.doc`)
    .run(clubId, uid, seq, actualizado, e.borrado ? 1 : 0, doc?.nombre || '', JSON.stringify(doc || {}));
  return { uid, seq };
}

// Fusionar a mano (desde la web) un equipo en otro: sus partidos y jugadores pasan al destino.
function fusionarEquipos(clubId, desde, hacia) {
  const activo = 'SELECT * FROM equipos WHERE club_id = ? AND uid = ? AND borrado = 0 AND fusionado_en IS NULL';
  const a = db.prepare(activo).get(clubId, desde);
  const b = db.prepare(activo).get(clubId, hacia);
  if (!a || !b || desde === hacia) fallo(400, 'Elige dos equipos distintos del club');
  unirPlantilla(clubId, hacia, JSON.parse(a.doc || '{}').jugadores || []);
  db.prepare('UPDATE equipos SET fusionado_en = ?, seq = ?, actualizado = ? WHERE club_id = ? AND uid = ?').run(hacia, siguienteSeq(db), Math.max(ahora(), a.actualizado + 1), clubId, desde);
  db.prepare('UPDATE equipos SET fusionado_en = ? WHERE club_id = ? AND fusionado_en = ?').run(hacia, clubId, desde);
  db.prepare('SELECT * FROM partidos WHERE club_id = ? AND borrado = 0 AND equipo_uid = ?').all(clubId, desde).forEach((p) => {
    const doc = JSON.parse(p.doc);
    doc.partido.equipo_uid = hacia;
    doc.partido.equipo_nombre = b.nombre;
    let tablet = p.tablet;
    if (tablet) { const t = JSON.parse(tablet); t.teamId = hacia; t.team = b.nombre; tablet = JSON.stringify(t); }
    db.prepare('UPDATE partidos SET doc = ?, tablet = ?, equipo_uid = ?, equipo_nombre = ?, seq = ?, actualizado = ? WHERE club_id = ? AND uid = ?')
      .run(JSON.stringify(doc), tablet, hacia, b.nombre, siguienteSeq(db), Math.max(ahora(), p.actualizado + 1), clubId, p.uid);
  });
}

function guardarPartido(clubId, usuarioId, e) {
  const uid = texto(e.uid, 80);
  if (!UID_VALIDO.test(uid)) return { error: 'uid no válido' };
  const actualizado = Number(e.actualizado) || ahora();
  const previo = db.prepare('SELECT actualizado, tablet, tablet_actualizado FROM partidos WHERE club_id = ? AND uid = ?').get(clubId, uid);
  if (previo && previo.actualizado > actualizado) return { rechazado: true, uid };
  const seq = siguienteSeq(db);
  if (e.borrado) {
    db.prepare(`INSERT INTO partidos (club_id, uid, seq, actualizado, borrado, doc) VALUES (?, ?, ?, ?, 1, '{}')
      ON CONFLICT (club_id, uid) DO UPDATE SET seq = excluded.seq, actualizado = excluded.actualizado, borrado = 1, doc = '{}', tablet = NULL`)
      .run(clubId, uid, seq, actualizado);
    return { uid, seq };
  }
  let doc; let tablet = previo?.tablet ?? null; let tabletAct = previo?.tablet_actualizado ?? null; let origen = 'escritorio';
  if (e.tablet) {
    if (e.tablet.format !== 'volleystats-tablet' || !Array.isArray(e.tablet.acciones)) return { error: 'formato de tablet no válido' };
    doc = partidoDesdeTablet(uid, e.tablet);
    tablet = e.tablet.tabletMatch ? JSON.stringify(e.tablet.tabletMatch) : null;
    tabletAct = actualizado;
    origen = 'tablet';
  } else {
    doc = partidoDesdeEscritorio(e);
    if (doc.partido.origen_uid) origen = 'tablet';
  }
  const p = doc.partido;
  p.equipo_uid = (p.equipo_uid && canonico(clubId, p.equipo_uid)) || equipoPorNombre(clubId, p.equipo_nombre)?.uid || p.equipo_uid || '';
  if (tablet) {
    const t = JSON.parse(tablet);
    let tocado = false;
    if (p.equipo_uid && t.teamId !== p.equipo_uid) { t.teamId = p.equipo_uid; tocado = true; }
    if (!e.tablet) {
      if (p.equipo_nombre && t.team !== p.equipo_nombre) { t.team = p.equipo_nombre; tocado = true; }
      if (p.rival_nombre && t.rival !== p.rival_nombre) { t.rival = p.rival_nombre; tocado = true; }
      if (p.fecha && t.date !== p.fecha) { t.date = p.fecha; tocado = true; }
      if (tocado) tabletAct = actualizado;
    }
    if (tocado) tablet = JSON.stringify(t);
  }
  db.prepare(`INSERT INTO partidos (club_id, uid, seq, actualizado, borrado, origen, fecha, equipo_uid, equipo_nombre, rival, torneo, resultado, parciales, n_acciones, subido_por, doc, tablet, tablet_actualizado)
    VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (club_id, uid) DO UPDATE SET seq = excluded.seq, actualizado = excluded.actualizado, borrado = 0, origen = excluded.origen, fecha = excluded.fecha,
      equipo_uid = excluded.equipo_uid, equipo_nombre = excluded.equipo_nombre, rival = excluded.rival, torneo = excluded.torneo, resultado = excluded.resultado,
      parciales = excluded.parciales, n_acciones = excluded.n_acciones, subido_por = excluded.subido_por, doc = excluded.doc, tablet = excluded.tablet, tablet_actualizado = excluded.tablet_actualizado`)
    .run(clubId, uid, seq, actualizado, origen, p.fecha, p.equipo_uid, p.equipo_nombre, p.rival_nombre, p.torneo, p.resultado, p.resultado_parciales,
      doc.acciones.filter((a) => a.tipo_accion !== 'fin_set').length, usuarioId, JSON.stringify(doc), tablet, tabletAct);
  return { uid, seq };
}

function filaEquipo(r) {
  if (r.fusionado_en) return { uid: r.uid, seq: r.seq, actualizado: r.actualizado, borrado: false, nombre: r.nombre, fusionadoEn: canonico(r.club_id, r.uid) };
  return { uid: r.uid, seq: r.seq, actualizado: r.actualizado, borrado: !!r.borrado, ...(r.borrado ? {} : JSON.parse(r.doc)) };
}
function filaPartido(r, conTablet) {
  const x = { uid: r.uid, seq: r.seq, actualizado: r.actualizado, borrado: !!r.borrado, origen: r.origen };
  if (!r.borrado) Object.assign(x, JSON.parse(r.doc));
  if (conTablet && r.tablet) { x.tablet = JSON.parse(r.tablet); x.tablet_actualizado = r.tablet_actualizado; }
  return x;
}


// ---------- jugadores duplicados ----------
function equipoActivo(clubId, uid) {
  const e = db.prepare('SELECT * FROM equipos WHERE club_id = ? AND uid = ? AND borrado = 0 AND fusionado_en IS NULL').get(clubId, canonico(clubId, uid));
  if (!e) fallo(404, 'Equipo no encontrado');
  return e;
}
const partidosDe = (clubId, uid) => db.prepare('SELECT * FROM partidos WHERE club_id = ? AND borrado = 0 AND equipo_uid = ? ORDER BY fecha').all(clubId, uid)
  .map((r) => ({ fila: r, uid: r.uid, doc: JSON.parse(r.doc), tablet: r.tablet ? JSON.parse(r.tablet) : null }));

function guardarPartidoEditado(clubId, p) {
  db.prepare('UPDATE partidos SET doc = ?, tablet = ?, seq = ?, actualizado = ?, tablet_actualizado = CASE WHEN tablet IS NULL THEN tablet_actualizado ELSE ? END WHERE club_id = ? AND uid = ?')
    .run(JSON.stringify(p.doc), p.tablet ? JSON.stringify(p.tablet) : null, siguienteSeq(db), Math.max(ahora(), p.fila.actualizado + 1),
      Math.max(ahora(), (p.fila.tablet_actualizado || 0) + 1), clubId, p.uid);
}

function guardarDocEquipo(clubId, e, doc) {
  db.prepare('UPDATE equipos SET doc = ?, seq = ?, actualizado = ? WHERE club_id = ? AND uid = ?')
    .run(JSON.stringify(doc), siguienteSeq(db), Math.max(ahora(), e.actualizado + 1), clubId, e.uid);
}

// Nombre más completo de cada dorsal (entre la plantilla del equipo y las de sus partidos, siempre de la
// misma persona): se pone en la plantilla del equipo y en las de los partidos. Nunca se acorta un nombre.
function unificarNombres(clubId, e, simular = false) {
  const doc = JSON.parse(e.doc || '{}');
  const partidos = partidosDe(clubId, e.uid);
  const nombres = new Map((doc.jugadores || []).map((j) => [Number(j.dorsal), { nombre: j.nombre || '', apellidos: j.apellidos || '', completo: nombreCompleto(j) }]));
  partidos.forEach((p) => (p.doc.roster || []).forEach((j) => {
    const d = Number(j.dorsal);
    const actual = nombres.get(d);
    if (actual && completaNombre(actual.completo, nombreCompleto(j))) nombres.set(d, { nombre: j.nombre || '', apellidos: j.apellidos || '', completo: nombreCompleto(j) });
  }));
  let equipoCambia = false;
  (doc.jugadores || []).forEach((j) => {
    const bueno = nombres.get(Number(j.dorsal));
    if (bueno && completaNombre(nombreCompleto(j), bueno.completo)) { j.nombre = bueno.nombre; j.apellidos = bueno.apellidos; equipoCambia = true; }
  });
  if (equipoCambia && !simular) guardarDocEquipo(clubId, e, doc);
  let n = 0;
  partidos.forEach((p) => {
    if (!unificarNombresPartido(p.doc, p.tablet, nombres)) return;
    n++;
    if (!simular) guardarPartidoEditado(clubId, p);
  });
  return n + (equipoCambia ? 1 : 0);
}

// Une el dorsal `de` en `en`: cambia el número en los partidos donde se puede y deja uno en la plantilla.
function fusionarJugadores(clubId, uidEquipo, de, en, nombre, simular) {
  if (!Number.isInteger(de) || !Number.isInteger(en) || de === en || de < 0 || en < 0 || de > 99 || en > 99) fallo(400, 'Dorsales no válidos');
  const e = equipoActivo(clubId, uidEquipo);
  const doc = JSON.parse(e.doc || '{}');
  const jugadores = doc.jugadores || [];
  const jDe = jugadores.find((j) => Number(j.dorsal) === de);
  const jEn = jugadores.find((j) => Number(j.dorsal) === en);
  const persona = texto(nombre, 160) || nombreCompleto(jDe) || nombreCompleto(jEn);
  const partidos = partidosDe(clubId, e.uid).map((p) => {
    const r = cambiarDorsalPartido(p.doc, p.tablet, de, en, persona);
    if (r.cambia && !simular) guardarPartidoEditado(clubId, p);
    return { uid: p.uid, fecha: p.doc.partido?.fecha, rival: p.doc.partido?.rival_nombre, ...r };
  });
  const quitaDePlantilla = jDe && nombresCompatibles(nombreCompleto(jDe), persona);
  if (!simular) {
    if (quitaDePlantilla) {
      const base = jEn || jDe;
      const mejor = jEn ? mejorNombre(jDe, jEn) : jDe;
      doc.jugadores = jugadores.filter((j) => j !== jDe && j !== jEn)
        .concat([{ ...base, dorsal: en, nombre: mejor.nombre, apellidos: mejor.apellidos || '' }])
        .sort((a, b) => a.dorsal - b.dorsal);
    }
    doc.bajas = [...(doc.bajas || []).filter((b) => !(Number(b.dorsal) === de && nombresCompatibles(b.nombre, persona))), { dorsal: de, nombre: persona, en }];
    guardarDocEquipo(clubId, e, doc);
    unificarNombres(clubId, db.prepare('SELECT * FROM equipos WHERE club_id = ? AND uid = ?').get(clubId, e.uid));
  }
  return { de, en, nombre: persona, plantilla: !!quitaDePlantilla, partidos: partidos.filter((p) => p.cambia).length, sinCambiar: partidos.filter((p) => !p.cambia && p.motivo !== 'no juega con ese dorsal') };
}

// ---------- rutas ----------
const rutas = [];
const ruta = (metodo, patron, fn) => rutas.push({ metodo, re: new RegExp(`^${patron.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn });

ruta('GET', '/api/salud', () => ({ ok: true, version: 1 }));

ruta('POST', '/api/registro', async (req) => {
  if (!REGISTRO_ABIERTO) fallo(403, 'El registro está cerrado');
  if (!limitar(`reg:${ipDe(req)}`, 10)) fallo(429, 'Demasiados intentos, espera unos minutos');
  const c = await leerCuerpo(req);
  const email = texto(c.email, 200).toLowerCase();
  const password = typeof c.password === 'string' ? c.password : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fallo(400, 'Email no válido');
  if (password.length < 8) fallo(400, 'La contraseña debe tener al menos 8 caracteres');
  if (db.prepare('SELECT 1 FROM usuarios WHERE email = ?').get(email)) fallo(409, 'Ya existe una cuenta con ese email');
  const id = db.prepare('INSERT INTO usuarios (email, nombre, hash, creado) VALUES (?, ?, ?, ?)').run(email, texto(c.nombre, 120) || email.split('@')[0], hashPassword(password), ahora()).lastInsertRowid;
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id);
  return { token: crearSesion(u.id, c), usuario: datosUsuario(u), clubs: [] };
});

ruta('POST', '/api/login', async (req) => {
  if (!limitar(`login:${ipDe(req)}`, 20)) fallo(429, 'Demasiados intentos, espera unos minutos');
  const c = await leerCuerpo(req);
  const u = db.prepare('SELECT * FROM usuarios WHERE email = ?').get(texto(c.email, 200).toLowerCase());
  if (!u || !comprobarPassword(String(c.password || ''), u.hash)) fallo(401, 'Email o contraseña incorrectos');
  return { token: crearSesion(u.id, c), usuario: datosUsuario(u), clubs: clubsDe(u) };
});

// Vincular un dispositivo con un código generado desde la web (sin escribir la contraseña en la tablet).
ruta('POST', '/api/vincular', async (req) => {
  if (!limitar(`vinc:${ipDe(req)}`, 20)) fallo(429, 'Demasiados intentos, espera unos minutos');
  const c = await leerCuerpo(req);
  const codigo = texto(c.codigo, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const v = db.prepare('SELECT * FROM codigos_vinculo WHERE codigo = ?').get(codigo);
  if (!v || v.expira < ahora()) fallo(400, 'Código no válido o caducado');
  db.prepare('DELETE FROM codigos_vinculo WHERE codigo = ?').run(codigo);
  const u = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(v.usuario_id);
  return { token: crearSesion(u.id, c), usuario: datosUsuario(u), clubs: clubsDe(u), club_id: v.club_id };
});

ruta('POST', '/api/logout', (req) => {
  const u = usuarioDe(req);
  db.prepare('DELETE FROM sesiones WHERE id = ?').run(u.sesion_id);
  return { ok: true };
});

ruta('GET', '/api/yo', (req) => { const u = usuarioDe(req); return { usuario: datosUsuario(u), clubs: clubsDe(u) }; });

ruta('POST', '/api/password', async (req) => {
  const u = usuarioDe(req);
  const c = await leerCuerpo(req);
  const fila = db.prepare('SELECT hash FROM usuarios WHERE id = ?').get(u.id);
  if (!comprobarPassword(String(c.actual || ''), fila.hash)) fallo(400, 'La contraseña actual no es correcta');
  if (String(c.nueva || '').length < 8) fallo(400, 'La nueva contraseña debe tener al menos 8 caracteres');
  db.prepare('UPDATE usuarios SET hash = ? WHERE id = ?').run(hashPassword(c.nueva), u.id);
  db.prepare('DELETE FROM sesiones WHERE usuario_id = ? AND id <> ?').run(u.id, u.sesion_id);
  return { ok: true };
});

ruta('GET', '/api/sesiones', (req) => {
  const u = usuarioDe(req);
  return db.prepare('SELECT id, dispositivo, tipo, creado, visto FROM sesiones WHERE usuario_id = ? ORDER BY visto DESC').all(u.id)
    .map((s) => ({ ...s, actual: s.id === u.sesion_id }));
});
ruta('DELETE', '/api/sesiones/:id', (req, { id }) => {
  const u = usuarioDe(req);
  db.prepare('DELETE FROM sesiones WHERE id = ? AND usuario_id = ?').run(Number(id), u.id);
  return { ok: true };
});

ruta('POST', '/api/clubs', async (req) => {
  const u = usuarioDe(req);
  const c = await leerCuerpo(req);
  const nombre = texto(c.nombre, 120);
  if (!nombre) fallo(400, 'Pon un nombre al club');
  const id = enTransaccion(db, () => {
    const cid = db.prepare('INSERT INTO clubs (nombre, codigo, creado) VALUES (?, ?, ?)').run(nombre, nuevoCodigoClub(), ahora()).lastInsertRowid;
    db.prepare("INSERT INTO miembros (club_id, usuario_id, rol, creado) VALUES (?, ?, 'admin', ?)").run(cid, u.id, ahora());
    return cid;
  });
  return clubsDe(u).find((x) => x.id === Number(id));
});

ruta('POST', '/api/clubs/unirse', async (req) => {
  const u = usuarioDe(req);
  if (!limitar(`unirse:${ipDe(req)}`, 20)) fallo(429, 'Demasiados intentos, espera unos minutos');
  const c = await leerCuerpo(req);
  const club = db.prepare('SELECT id FROM clubs WHERE codigo = ?').get(texto(c.codigo, 20).toUpperCase().replace(/[^A-Z0-9]/g, ''));
  if (!club) fallo(404, 'No hay ningún club con ese código');
  db.prepare("INSERT OR IGNORE INTO miembros (club_id, usuario_id, rol, creado) VALUES (?, ?, 'miembro', ?)").run(club.id, u.id, ahora());
  return clubsDe(u).find((x) => x.id === club.id);
});

ruta('GET', '/api/clubs/:id', (req, { id }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const miembros = db.prepare('SELECT u.id, u.nombre, u.email, m.rol FROM miembros m JOIN usuarios u ON u.id = m.usuario_id WHERE m.club_id = ? ORDER BY u.nombre').all(m.id);
  return { id: m.id, nombre: m.nombre, rol: m.rol, codigo: m.rol === 'admin' ? m.codigo : undefined, miembros };
});

ruta('PATCH', '/api/clubs/:id', async (req, { id }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id, true);
  const c = await leerCuerpo(req);
  if (texto(c.nombre, 120)) db.prepare('UPDATE clubs SET nombre = ? WHERE id = ?').run(texto(c.nombre, 120), m.id);
  if (c.nuevoCodigo) db.prepare('UPDATE clubs SET codigo = ? WHERE id = ?').run(nuevoCodigoClub(), m.id);
  return clubsDe(u).find((x) => x.id === m.id);
});

ruta('POST', '/api/clubs/:id/miembros/:uid', async (req, { id, uid }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id, true);
  const c = await leerCuerpo(req);
  if (Number(uid) === u.id) fallo(400, 'No puedes cambiar tu propio rol');
  if (c.quitar) db.prepare('DELETE FROM miembros WHERE club_id = ? AND usuario_id = ?').run(m.id, Number(uid));
  else if (['admin', 'entrenador', 'scout', 'jugador', 'miembro'].includes(c.rol)) db.prepare('UPDATE miembros SET rol = ? WHERE club_id = ? AND usuario_id = ?').run(c.rol, m.id, Number(uid));
  return { ok: true };
});

ruta('POST', '/api/clubs/:id/salir', (req, { id }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const admins = db.prepare("SELECT COUNT(*) AS n FROM miembros WHERE club_id = ? AND rol = 'admin'").get(m.id).n;
  const total = db.prepare('SELECT COUNT(*) AS n FROM miembros WHERE club_id = ?').get(m.id).n;
  if (m.rol === 'admin' && admins === 1 && total > 1) fallo(400, 'Nombra a otro administrador antes de salir');
  db.prepare('DELETE FROM miembros WHERE club_id = ? AND usuario_id = ?').run(m.id, u.id);
  if (total === 1) db.prepare('DELETE FROM clubs WHERE id = ?').run(m.id);
  return { ok: true };
});

ruta('POST', '/api/clubs/:id/codigo-dispositivo', (req, { id }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  db.prepare('DELETE FROM codigos_vinculo WHERE expira < ?').run(ahora());
  const codigo = codigoAleatorio(6);
  const expira = ahora() + 15 * 60 * 1000;
  db.prepare('INSERT INTO codigos_vinculo (codigo, usuario_id, club_id, expira) VALUES (?, ?, ?, ?)').run(codigo, u.id, m.id, expira);
  return { codigo, expira };
});

// Cambios desde un número de secuencia (los dispositivos guardan el último que han visto).
ruta('GET', '/api/clubs/:id/cambios', (req, { id }, url) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const desde = Number(url.searchParams.get('desde')) || 0;
  const conTablet = url.searchParams.get('tablet') === '1';
  const LIMITE = 100;
  const eq = db.prepare('SELECT * FROM equipos WHERE club_id = ? AND seq > ? ORDER BY seq LIMIT ?').all(m.id, desde, LIMITE);
  const pa = db.prepare('SELECT * FROM partidos WHERE club_id = ? AND seq > ? ORDER BY seq LIMIT ?').all(m.id, desde, LIMITE);
  const todos = [...eq.map((r) => ['e', r]), ...pa.map((r) => ['p', r])].sort((a, b) => a[1].seq - b[1].seq).slice(0, LIMITE);
  const cursor = todos.length ? todos[todos.length - 1][1].seq : desde;
  return {
    equipos: todos.filter(([t]) => t === 'e').map(([, r]) => filaEquipo(r)),
    partidos: todos.filter(([t]) => t === 'p').map(([, r]) => filaPartido(r, conTablet)),
    cursor,
    mas: eq.length + pa.length > todos.length || todos.length === LIMITE
  };
});

ruta('POST', '/api/clubs/:id/cambios', async (req, { id }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const c = await leerCuerpo(req);
  const equipos = Array.isArray(c.equipos) ? c.equipos : [];
  const partidos = Array.isArray(c.partidos) ? c.partidos : [];
  return enTransaccion(db, () => {
    const r = { equipos: [], partidos: [], rechazados: { equipos: [], partidos: [] }, errores: [] };
    equipos.forEach((e) => {
      const x = guardarEquipo(m.id, e);
      if (x.error) r.errores.push({ uid: e?.uid, error: x.error });
      else if (x.rechazado) r.rechazados.equipos.push(filaEquipo(db.prepare('SELECT * FROM equipos WHERE club_id = ? AND uid = ?').get(m.id, x.uid)));
      else r.equipos.push(x);
    });
    partidos.forEach((e) => {
      const x = guardarPartido(m.id, u.id, e);
      if (x.error) r.errores.push({ uid: e?.uid, error: x.error });
      else if (x.rechazado) r.rechazados.partidos.push(filaPartido(db.prepare('SELECT * FROM partidos WHERE club_id = ? AND uid = ?').get(m.id, x.uid), !!c.tablet));
      else r.partidos.push(x);
    });
    return r;
  });
});

// ---------- lectura para la web ----------
ruta('GET', '/api/clubs/:id/resumen', (req, { id }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const equipos = db.prepare('SELECT * FROM equipos WHERE club_id = ? AND borrado = 0 AND fusionado_en IS NULL ORDER BY nombre').all(m.id).map(filaEquipo);
  const partidos = db.prepare('SELECT * FROM partidos WHERE club_id = ? AND borrado = 0 ORDER BY fecha DESC, seq DESC').all(m.id).map(resumenPartido);
  return { equipos, partidos };
});

// Todos los partidos completos (con acciones) para el análisis en la web. Filtro opcional por equipo.
ruta('GET', '/api/clubs/:id/datos', (req, { id }, url, res) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const uids = (url.searchParams.get('partidos') || '').split(',').filter(Boolean);
  if (!uids.length) {
    const metaClub = db.prepare('SELECT COALESCE(MAX(seq), 0) AS s, COUNT(*) AS n FROM partidos WHERE club_id = ?').get(m.id);
    const etag = `"c${m.id}-s${metaClub.s}-n${metaClub.n}"`;
    res._extra = { ...res._extra, ETag: etag, 'Cache-Control': 'no-cache' };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, res._extra); res.end(); return null; }
  }
  const filas = uids.length
    ? db.prepare(`SELECT * FROM partidos WHERE club_id = ? AND borrado = 0 AND uid IN (${uids.map(() => '?').join(',')})`).all(m.id, ...uids)
    : db.prepare('SELECT * FROM partidos WHERE club_id = ? AND borrado = 0').all(m.id);
  return filas.map((r) => ({ ...filaPartido(r, false), ...resumenPartido(r) }));
});

// ---------- enlaces compartibles de solo lectura y marcador en directo (OBS / En la Red) ----------
function marcadorEnDirecto(r) {
  if (!r) return null;
  const doc = JSON.parse(r.doc || '{}');
  const p = doc.partido || {};
  const acc = doc.acciones || [];
  const finSets = acc.filter((a) => a.tipo_accion === 'fin_set');
  const setsLocal = finSets.filter((a) => a.resultado === 'local').length;
  const setsRival = finSets.length - setsLocal;
  const ultima = [...acc].reverse().find((a) => a.tipo_accion !== 'fin_set');
  const tabletLive = r.tablet ? (() => { try { return JSON.parse(r.tablet)?.live; } catch { return null; } })() : null;
  return {
    uid: r.uid,
    equipo: p.equipo_nombre || r.equipo_nombre || '',
    rival: p.rival_nombre || r.rival || '',
    set: tabletLive?.set ?? (ultima ? Number(ultima.set_numero) : finSets.length + 1),
    setsLocal,
    setsRival,
    puntosLocal: tabletLive?.score?.l ?? (ultima ? Number(ultima.marcador_local) || 0 : 0),
    puntosRival: tabletLive?.score?.r ?? (ultima ? Number(ultima.marcador_rival) || 0 : 0),
    saque: tabletLive?.serving ?? ultima?.equipo_al_saque ?? 'local',
    rotacion: tabletLive?.rotFijada ?? (ultima ? Number(ultima.rotacion) || 1 : 1),
    enVivo: !p.finalizado,
    actualizado: r.actualizado
  };
}

ruta('GET', '/api/clubs/:id/en-directo', (req, { id }, url) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const uid = url.searchParams.get('partido');
  const fila = uid
    ? db.prepare('SELECT * FROM partidos WHERE club_id = ? AND uid = ? AND borrado = 0').get(m.id, uid)
    : db.prepare('SELECT * FROM partidos WHERE club_id = ? AND borrado = 0 ORDER BY actualizado DESC LIMIT 1').get(m.id);
  return marcadorEnDirecto(fila) || { enVivo: false };
});

ruta('GET', '/api/clubs/:id/enlaces', (req, { id }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  return db.prepare('SELECT token, tipo, objetivo, creado FROM enlaces_compartidos WHERE club_id = ? ORDER BY creado DESC').all(m.id);
});

ruta('POST', '/api/clubs/:id/enlaces', async (req, { id }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const c = await leerCuerpo(req);
  const tipo = ['partido'].includes(c.tipo) ? c.tipo : 'partido';
  const objetivo = texto(c.objetivo, 80);
  if (!objetivo) fallo(400, 'Falta indicar qué compartir');
  const existente = db.prepare('SELECT token, tipo, objetivo, creado FROM enlaces_compartidos WHERE club_id = ? AND tipo = ? AND objetivo = ?').get(m.id, tipo, objetivo);
  if (existente) return existente;
  const token = `${nuevoCodigoClub()}${nuevoCodigoClub()}`.toLowerCase();
  const creado = ahora();
  db.prepare('INSERT INTO enlaces_compartidos (token, club_id, tipo, objetivo, creado_por, creado) VALUES (?, ?, ?, ?, ?, ?)').run(token, m.id, tipo, objetivo, u.id, creado);
  return { token, tipo, objetivo, creado };
});

ruta('DELETE', '/api/clubs/:id/enlaces/:token', (req, { id, token }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  db.prepare('DELETE FROM enlaces_compartidos WHERE club_id = ? AND token = ?').run(m.id, texto(token, 60));
  return { ok: true };
});

ruta('GET', '/api/compartir/:token', (_req, { token }) => {
  const e = db.prepare('SELECT e.*, c.nombre AS club_nombre FROM enlaces_compartidos e JOIN clubs c ON c.id = e.club_id WHERE e.token = ?').get(texto(token, 60));
  if (!e) fallo(404, 'Enlace no válido o revocado');
  const fila = db.prepare('SELECT * FROM partidos WHERE club_id = ? AND uid = ? AND borrado = 0').get(e.club_id, e.objetivo);
  if (!fila) fallo(404, 'Partido no encontrado');
  return { tipo: e.tipo, club: e.club_nombre, partido: { ...filaPartido(fila, false), ...resumenPartido(fila) } };
});

ruta('GET', '/api/compartir/:token/en-directo', (_req, { token }) => {
  const e = db.prepare('SELECT * FROM enlaces_compartidos WHERE token = ?').get(texto(token, 60));
  if (!e) fallo(404, 'Enlace no válido o revocado');
  const fila = db.prepare('SELECT * FROM partidos WHERE club_id = ? AND uid = ? AND borrado = 0').get(e.club_id, e.objetivo);
  return marcadorEnDirecto(fila) || { enVivo: false };
});

ruta('GET', '/api/clubs/:id/equipos/:uid/duplicados', (req, { id, uid }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const e = equipoActivo(m.id, decodeURIComponent(uid));
  return { grupos: sugerirDuplicados(JSON.parse(e.doc || '{}'), partidosDe(m.id, e.uid)), nombresPorUnificar: unificarNombres(m.id, e, true) };
});

ruta('POST', '/api/clubs/:id/equipos/:uid/fusionar-jugadores', async (req, { id, uid }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id, true);
  const c = await leerCuerpo(req);
  return enTransaccion(db, () => fusionarJugadores(m.id, decodeURIComponent(uid), Number(c.de), Number(c.en), c.nombre, !!c.simular));
});

ruta('POST', '/api/clubs/:id/equipos/:uid/unificar-nombres', (req, { id, uid }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id, true);
  return { partidos: enTransaccion(db, () => unificarNombres(m.id, equipoActivo(m.id, decodeURIComponent(uid)))) };
});

ruta('POST', '/api/clubs/:id/equipos/:uid/fusionar', async (req, { id, uid }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id, true);
  const c = await leerCuerpo(req);
  enTransaccion(db, () => fusionarEquipos(m.id, decodeURIComponent(uid), texto(c.en, 80)));
  return { ok: true };
});

ruta('GET', '/api/clubs/:id/partidos/:uid', (req, { id, uid }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id);
  const r = db.prepare('SELECT * FROM partidos WHERE club_id = ? AND uid = ? AND borrado = 0').get(m.id, decodeURIComponent(uid));
  if (!r) fallo(404, 'Partido no encontrado');
  return { ...filaPartido(r, false), ...resumenPartido(r) };
});

ruta('DELETE', '/api/clubs/:id/partidos/:uid', (req, { id, uid }) => {
  const u = usuarioDe(req);
  const m = miembro(u, id, true);
  enTransaccion(db, () => guardarPartido(m.id, u.id, { uid: decodeURIComponent(uid), actualizado: ahora(), borrado: true }));
  return { ok: true };
});

// ---------- partidos en directo ----------
const directo = crearDirecto({ db, fallo, ahora });
const uidDirecto = (uid) => (UID_VALIDO.test(uid) ? uid : fallo(400, 'Partido no válido'));

// Solo cuentan los fallos: una pantalla que se reconecta con su código bueno no se bloquea nunca
function tabletPorCodigo(req, codigo) {
  const clave = `directo:${ipDe(req)}`;
  if (superado(clave, 30)) fallo(429, 'Demasiados intentos, espera unos minutos');
  try { return directo.tabletConCodigo(codigo); } catch (e) { limitar(clave, 30); throw e; }
}
const tabletDe = (req) => directo.tabletDe(/^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]);

ruta('POST', '/api/directo', (req) => {
  if (!limitar(`directo-alta:${ipDe(req)}`, 20)) fallo(429, 'Demasiados intentos, espera unos minutos');
  return directo.alta();
});

ruta('POST', '/api/directo/codigo', (req) => directo.cambiarCodigo(tabletDe(req)));

ruta('POST', '/api/directo/partidos/:uid', async (req, { uid }) => {
  const tablet = tabletDe(req);
  return directo.publicar(tablet, uidDirecto(uid), await leerCuerpo(req, 6 * 1024 * 1024));
});

ruta('DELETE', '/api/directo/partidos/:uid', (req, { uid }) => directo.borrar(tabletDe(req), uidDirecto(uid)));

ruta('GET', '/api/directo/:codigo/flujo', (req, { codigo }, _url, res) => directo.abrirFlujo(req, res, tabletPorCodigo(req, codigo)));

ruta('GET', '/api/directo/:codigo/partidos/:uid', (req, { codigo, uid }) => directo.partido(tabletPorCodigo(req, codigo), uidDirecto(uid)));

// ---------- estáticos ----------
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function estatico(req, res, pathname) {
  let ruta = path.normalize(path.join(WEB, decodeURIComponent(pathname)));
  if (!ruta.startsWith(WEB)) return enviar(req, res, 404, 'No encontrado', 'text/plain');
  if (pathname.replace(/\/$/, '') === '/directo') ruta = path.join(WEB, 'directo', 'index.html');
  if (!fs.existsSync(ruta) || fs.statSync(ruta).isDirectory()) ruta = path.join(WEB, 'index.html');
  const ext = path.extname(ruta);
  res._extra = { 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300' };
  enviar(req, res, 200, fs.readFileSync(ruta), TIPOS[ext] || 'application/octet-stream');
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  // Las apps (tablet con Capacitor, escritorio) llaman desde otros orígenes; la autenticación va en
  // la cabecera Authorization (no hay cookies), así que se puede abrir CORS.
  res._extra = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Content-Encoding',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Max-Age': '86400'
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, res._extra); return res.end(); }
  try {
    if (!url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') fallo(405, 'Método no permitido');
      return estatico(req, res, url.pathname);
    }
    for (const r of rutas) {
      if (r.metodo !== req.method) continue;
      const m = r.re.exec(url.pathname);
      if (!m) continue;
      const out = await r.fn(req, m.groups || {}, url, res);
      if (res.headersSent) return;
      return enviar(req, res, 200, out);
    }
    fallo(404, 'Ruta no encontrada');
  } catch (e) {
    if (!(e instanceof ErrorHttp)) console.error(new Date().toISOString(), req.method, url.pathname, e);
    if (!res.headersSent) enviar(req, res, e.status || 500, { error: e instanceof ErrorHttp ? e.message : 'Error interno del servidor' });
  }
});

servidor.listen(PUERTO, () => console.log(`VolleyStats Nube escuchando en :${PUERTO}`));
const cerrar = () => {
  directo.cerrar();
  servidor.close(() => {
    try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch { /* noop */ }
    db.close();
    process.exit(0);
  });
};
process.on('SIGTERM', cerrar);
process.on('SIGINT', cerrar);
