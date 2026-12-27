// Partidos en directo: la tablet que anota manda solo lo que cambia y se reparte al momento a las pantallas del entrenador.
import { codigoAleatorio } from './auth.js';

const CODIGO = /^[A-Z2-9]{8}$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const VALOR = /^[#+!/=-]$/;
const EQUIPOS = ['L', 'V'];
const MAX_EVENTOS = 3000;
const MAX_TOQUES = 200;
const MAX_PANTALLAS = 60;

const esObjeto = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const entero = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n < 1000 ? n : 0; };
const texto = (v, max) => String(v ?? '').slice(0, max);
const dorsal = (v) => Number.isInteger(v) && v >= 0 && v < 1000;
const punto = (p) => esObjeto(p) && Number.isFinite(p.x) && Number.isFinite(p.y);

const toqueBueno = (t) => esObjeto(t) && EQUIPOS.includes(t.eq) && /^[SREABDF]$/.test(t.f) && dorsal(t.j) && punto(t.ini) && punto(t.fin)
  && ['tempo', 'comb', 'golpe', 'llamada'].every((k) => t[k] == null || /^[\w~]{0,3}$/.test(t[k])) && (t.evm == null || VALOR.test(t.evm));
const toquesBuenos = (l) => Array.isArray(l) && l.length <= MAX_TOQUES && l.every(toqueBueno);
const alineacionBuena = (a) => esObjeto(a) && Array.isArray(a.jugadores) && a.jugadores.length === 6 && a.jugadores.every(dorsal);

const EVENTOS = {
  set: (e) => EQUIPOS.includes(e.saca) && alineacionBuena(e.L) && alineacionBuena(e.V),
  punto: (e) => EQUIPOS.includes(e.gana) && toquesBuenos(e.toques),
  cambio: (e) => EQUIPOS.includes(e.eq) && dorsal(e.sale) && dorsal(e.entra),
  tiempo: (e) => EQUIPOS.includes(e.eq),
  libero: (e) => EQUIPOS.includes(e.eq) && (e.dorsal == null || dorsal(e.dorsal)),
  rotar: (e) => EQUIPOS.includes(e.eq),
  puesto: (e) => EQUIPOS.includes(e.eq) && dorsal(e.dorsal) && typeof e.rol === 'string' && e.rol.length < 20,
  orden: (e) => EQUIPOS.includes(e.eq) && alineacionBuena(e) && dorsal(e.colocador),
  saque: (e) => EQUIPOS.includes(e.eq)
};
const eventoBueno = (e) => esObjeto(e) && Object.hasOwn(EVENTOS, e.t) && EVENTOS[e.t](e);

const mapaBueno = (m) => (esObjeto(m) ? Object.fromEntries(Object.entries(m).filter(([k, v]) => /^([1-9][A-D]|[#+!/=-])$/.test(k) && VALOR.test(v))) : null);
function criterioBueno(c) {
  const [recepcion, defensa, saque, ataque] = ['recepcion', 'defensa', 'saque', 'ataque'].map((k) => mapaBueno(c?.[k]));
  return recepcion && saque && ataque ? { recepcion, defensa, saque, ataque } : null;
}

function fichaBuena(f) {
  if (!esObjeto(f) || !esObjeto(f.equipos)) return null;
  const equipos = {};
  for (const eq of EQUIPOS) {
    const e = f.equipos[eq];
    if (!esObjeto(e) || !Array.isArray(e.jugadores) || e.jugadores.length > 60) return null;
    equipos[eq] = {
      nombre: texto(e.nombre, 120), color: COLOR.test(e.color) ? e.color : '#8a97ab',
      jugadores: e.jugadores.filter((j) => dorsal(j?.dorsal)).map((j) => ({ dorsal: j.dorsal, nombre: texto(j.nombre, 80), apellidos: texto(j.apellidos, 120), rol: texto(j.rol, 20) }))
    };
  }
  return {
    fecha: /^\d{4}-\d{2}-\d{2}$/.test(f.fecha) ? f.fecha : '', torneo: texto(f.torneo, 160), fase: texto(f.fase, 120),
    mejorDe: entero(f.mejorDe) || 5, puntosSet: entero(f.puntosSet) || 25, puntosUltimo: entero(f.puntosUltimo) || 15,
    criterio: criterioBueno(f.criterio), equipos
  };
}

const par = (x) => ({ L: entero(x?.L), V: entero(x?.V) });
const marcadorBueno = (m) => ({ set: entero(m?.set), puntos: par(m?.puntos), sets: par(m?.sets), terminado: Boolean(m?.terminado) });

export function crearDirecto({ db, fallo, ahora, limpiarCodigo = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '') }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS directos (
      club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
      uid TEXT NOT NULL,
      version INTEGER NOT NULL,
      creado INTEGER NOT NULL,
      actualizado INTEGER NOT NULL,
      marcador TEXT NOT NULL,
      doc TEXT NOT NULL,
      PRIMARY KEY (club_id, uid)
    );
    CREATE TABLE IF NOT EXISTS directo_codigos (
      club_id INTEGER PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
      codigo TEXT NOT NULL UNIQUE,
      creado INTEGER NOT NULL
    );`);

  const pantallas = new Map();
  const leer = (club, uid) => db.prepare('SELECT * FROM directos WHERE club_id = ? AND uid = ?').get(club, uid);

  const ficha = (r) => {
    const { ficha: f } = JSON.parse(r.doc);
    const equipo = (eq) => ({ nombre: f.equipos[eq].nombre, color: f.equipos[eq].color });
    return { uid: r.uid, version: r.version, actualizado: r.actualizado, fecha: f.fecha, torneo: f.torneo, equipos: { L: equipo('L'), V: equipo('V') }, marcador: JSON.parse(r.marcador) };
  };
  const lista = (club) => db.prepare('SELECT * FROM directos WHERE club_id = ? ORDER BY actualizado DESC LIMIT 60').all(club).map(ficha);

  function repartir(club, tipo, datos) {
    const mensaje = `event: ${tipo}\ndata: ${JSON.stringify(datos)}\n\n`;
    pantallas.get(club)?.forEach((res) => res.write(mensaje));
  }

  const latido = setInterval(() => pantallas.forEach((grupo) => grupo.forEach((res) => res.write('event: latido\ndata: 1\n\n'))), 20_000);
  latido.unref();

  function codigoDe(club, nuevo = false) {
    const actual = db.prepare('SELECT codigo FROM directo_codigos WHERE club_id = ?').get(club);
    if (actual && !nuevo) return actual.codigo;
    const codigo = codigoAleatorio(8);
    db.prepare('INSERT INTO directo_codigos (club_id, codigo, creado) VALUES (?, ?, ?) ON CONFLICT (club_id) DO UPDATE SET codigo = excluded.codigo, creado = excluded.creado').run(club, codigo, ahora());
    pantallas.get(club)?.forEach((res) => res.end());
    pantallas.delete(club);
    return codigo;
  }

  function clubDe(codigo) {
    const limpio = limpiarCodigo(codigo);
    const c = CODIGO.test(limpio) && db.prepare('SELECT c.id, c.nombre FROM directo_codigos d JOIN clubs c ON c.id = d.club_id WHERE d.codigo = ?').get(limpio);
    return c || fallo(404, 'Ese código no existe o se ha cambiado');
  }

  // Con version nula llega el partido entero; con número, solo lo que cambia desde esa versión
  function publicar(club, uid, c) {
    const previo = leer(club, uid);
    const completo = c.version == null;
    if (!completo && previo?.version !== c.version) fallo(409, 'Hay que mandar el partido entero');
    const doc = completo ? { eventos: [] } : JSON.parse(previo.doc);
    const desde = completo ? 0 : c.desde;
    if (!Number.isInteger(desde) || desde < 0 || desde > doc.eventos.length) fallo(400, 'Posición no válida');
    if (!Array.isArray(c.eventos) || !c.eventos.every(eventoBueno)) fallo(400, 'Hay acciones que no se entienden');
    if (!toquesBuenos(c.enCurso)) fallo(400, 'La jugada en curso no es válida');
    if (completo || c.ficha) doc.ficha = fichaBuena(c.ficha) || fallo(400, 'Faltan los equipos del partido');
    doc.eventos = [...doc.eventos.slice(0, desde), ...c.eventos];
    if (doc.eventos.length > MAX_EVENTOS) fallo(413, 'Partido demasiado largo');
    doc.enCurso = c.enCurso;
    const marcador = marcadorBueno(c.marcador);
    const version = (previo?.version || 0) + 1;
    const t = ahora();
    db.prepare(`INSERT INTO directos (club_id, uid, version, creado, actualizado, marcador, doc) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (club_id, uid) DO UPDATE SET version = excluded.version, actualizado = excluded.actualizado, marcador = excluded.marcador, doc = excluded.doc`)
      .run(club, uid, version, previo?.creado || t, t, JSON.stringify(marcador), JSON.stringify(doc));
    repartir(club, 'cambio', {
      uid, version, base: completo ? null : previo.version, desde, eventos: c.eventos, enCurso: doc.enCurso, marcador, actualizado: t,
      ...(completo || c.ficha ? { ficha: doc.ficha } : {})
    });
    return { version };
  }

  function partido(club, uid) {
    const r = leer(club, uid) || fallo(404, 'Ese partido ya no está');
    return { uid, version: r.version, actualizado: r.actualizado, marcador: JSON.parse(r.marcador), ...JSON.parse(r.doc) };
  }

  function borrar(club, uid) {
    db.prepare('DELETE FROM directos WHERE club_id = ? AND uid = ?').run(club, uid);
    repartir(club, 'borrado', { uid });
    return { ok: true };
  }

  function abrirFlujo(req, res, club) {
    const grupo = pantallas.get(club.id) || new Set();
    if (grupo.size >= MAX_PANTALLAS) fallo(429, 'Hay demasiadas pantallas abiertas');
    pantallas.set(club.id, grupo.add(res));
    res.writeHead(200, { ...res._extra, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    res.write(`retry: 2000\nevent: lista\ndata: ${JSON.stringify({ club: club.nombre, partidos: lista(club.id) })}\n\n`);
    req.on('close', () => {
      grupo.delete(res);
      if (!grupo.size && pantallas.get(club.id) === grupo) pantallas.delete(club.id);
    });
  }

  const cerrar = () => pantallas.forEach((grupo) => grupo.forEach((res) => res.end()));
  return { abrirFlujo, borrar, cerrar, clubDe, codigoDe, lista, partido, publicar };
}
