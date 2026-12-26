// Persistencia local: memoria rápida sincronizada con IndexedDB (sin guardar snapshots de undo en disco).
import { uid } from './engine.js';
import { toast } from './ui.js';

const KEY = 'volleystats.tablet.v1';
const IDB_NOMBRE = 'volleystats-tablet-db';
const IDB_VERSION = 1;
const vacio = () => ({ matches: [], teams: [], ultimoModo: 'complejo', ultimoEquipoId: '' });

const limpiarPartidoDisco = (m) => ({ ...m, undo: [] });

function leerLocalStorage() {
  let d;
  try { d = JSON.parse(localStorage.getItem(KEY)) || vacio(); } catch { return vacio(); }
  if (!d.teams) d.teams = [];
  if (!d.matches) d.matches = [];
  if (!d.teams.length && d.lastTeam) {
    const t = { id: uid(), name: d.lastTeam, roster: d.lastRoster || [] };
    d.teams.push(t);
    d.ultimoEquipoId = t.id;
  }
  if (!d.ultimoModo) d.ultimoModo = d.lastModo || 'complejo';
  return d;
}

let db = typeof localStorage !== 'undefined' ? leerLocalStorage() : vacio();
let idb = null;
let avisoCuotaMostrado = false;

function abrirIdb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NOMBRE, IDB_VERSION);
      req.onupgradeneeded = () => {
        const b = req.result;
        if (!b.objectStoreNames.contains('meta')) b.createObjectStore('meta', { keyPath: 'k' });
        if (!b.objectStoreNames.contains('matches')) b.createObjectStore('matches', { keyPath: 'id' });
        if (!b.objectStoreNames.contains('teams')) b.createObjectStore('teams', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function leerStoreIdb(b, nombre) {
  return new Promise((resolve) => {
    try {
      const tx = b.transaction(nombre, 'readonly');
      const req = tx.objectStore(nombre).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

function volcarIdb() {
  if (!idb) return;
  try {
    const tx = idb.transaction(['meta', 'matches', 'teams'], 'readwrite');
    const meta = tx.objectStore('meta');
    const stMatches = tx.objectStore('matches');
    const stTeams = tx.objectStore('teams');
    meta.put({
      k: 'estado',
      ultimoModo: db.ultimoModo || 'complejo',
      ultimoEquipoId: db.ultimoEquipoId || '',
      vistaLive: db.vistaLive || 'filas',
      historial: db.historial || 'tarjetas',
      nube: db.nube || {},
      borrados: db.borrados || [],
      retransmision: db.retransmision || {}
    });
    stMatches.clear();
    db.matches.forEach((m) => stMatches.put(limpiarPartidoDisco(m)));
    stTeams.clear();
    db.teams.forEach((t) => stTeams.put(t));
    tx.onerror = () => {
      if (!avisoCuotaMostrado) {
        avisoCuotaMostrado = true;
        toast('Error al guardar en almacenamiento local', 'bad');
      }
    };
  } catch (e) {
    console.warn('No se pudo guardar en IndexedDB', e);
  }
}

export async function iniciarStore() {
  idb = await abrirIdb();
  if (!idb) return;
  const [metas, matches, teams] = await Promise.all([
    leerStoreIdb(idb, 'meta'),
    leerStoreIdb(idb, 'matches'),
    leerStoreIdb(idb, 'teams')
  ]);
  const estado = metas.find((x) => x.k === 'estado');
  if (estado || matches.length || teams.length) {
    db = {
      ...vacio(),
      ...(estado || {}),
      matches: matches.map((m) => ({ ...m, undo: m.undo || [] })),
      teams
    };
  } else if (db.matches.length || db.teams.length || db.nube) {
    // Primera ejecución tras migrar desde localStorage: volcamos a IndexedDB.
    volcarIdb();
  }
}

function escribir() {
  if (idb) {
    volcarIdb();
    return;
  }
  if (typeof localStorage === 'undefined') return;
  try {
    const copia = { ...db, matches: db.matches.map(limpiarPartidoDisco) };
    localStorage.setItem(KEY, JSON.stringify(copia));
  } catch (e) {
    console.warn('No se pudo guardar', e);
    if (!avisoCuotaMostrado) {
      avisoCuotaMostrado = true;
      toast('Almacenamiento lleno: exporta y borra partidos antiguos', 'bad');
    }
  }
}

// Avisos de cambios (la sincronización con la nube se programa al cambiar algo).
const oyentes = new Set();
export const alCambiar = (f) => { oyentes.add(f); return () => oyentes.delete(f); };
const cambiado = (partidoId) => oyentes.forEach((f) => { try { f(partidoId); } catch { /* nada */ } });
const marcarBorrado = (tipo, id) => {
  db.borrados = (db.borrados || []).filter((b) => !(b.tipo === tipo && b.id === id));
  db.borrados.push({ tipo, id, t: Date.now() });
};

export const listMatches = () => [...db.matches].sort((a, b) => b.createdAt - a.createdAt);
export const getMatch = (id) => db.matches.find((m) => m.id === id);

export function saveMatch(m) {
  m.updatedAt = Math.max(Date.now(), (m.updatedAt || 0) + 1);
  const i = db.matches.findIndex((x) => x.id === m.id);
  if (i < 0) db.matches.push(m); else db.matches[i] = m;
  escribir();
  cambiado(m.id);
}

export function deleteMatch(id) {
  db.matches = db.matches.filter((m) => m.id !== id);
  marcarBorrado('partido', id);
  escribir();
  cambiado(id);
}

export const listTeams = () => [...db.teams].sort((a, b) => a.name.localeCompare(b.name, 'es'));
export const getTeam = (id) => db.teams.find((t) => t.id === id);

export function saveTeam(team) {
  const t = { id: team.id || uid(), name: team.name, roster: team.roster, updatedAt: Date.now() };
  const i = db.teams.findIndex((x) => x.id === t.id);
  if (i < 0) db.teams.push(t); else db.teams[i] = t;
  escribir();
  cambiado();
  return t;
}

export function deleteTeam(id) {
  db.teams = db.teams.filter((t) => t.id !== id);
  if (db.ultimoEquipoId === id) db.ultimoEquipoId = '';
  marcarBorrado('equipo', id);
  escribir();
  cambiado();
}

// ---------- nube (los cambios que llegan de fuera no se marcan como cambios locales) ----------
export const getNube = () => db.nube || {};
export function setNube(cambios) {
  db.nube = { ...(db.nube || {}), ...cambios };
  escribir();
}

// Marcador de la retransmisión: solo de este dispositivo, no va en los partidos ni se sube a la nube.
export const getRetransmision = () => db.retransmision || {};
export function setRetransmision(cambios) {
  db.retransmision = { ...getRetransmision(), ...cambios };
  escribir();
}

export const allMatches = () => db.matches;
export const allTeams = () => db.teams;
export const getBorrados = () => db.borrados || [];
export function quitarBorrado(tipo, id) {
  db.borrados = (db.borrados || []).filter((b) => !(b.tipo === tipo && b.id === id));
  escribir();
}
export function ponerRemoto(tipo, obj) {
  const lista = tipo === 'partido' ? db.matches : db.teams;
  const i = lista.findIndex((x) => x.id === obj.id);
  if (i < 0) lista.push(obj); else lista[i] = obj;
  escribir();
}
export function unirEquipoLocal(viejo, nuevo, roster, nombre, updatedAt) {
  const otro = db.teams.find((t) => t.id === nuevo);
  const este = db.teams.find((t) => t.id === viejo);
  if (este && otro && este !== otro) db.teams = db.teams.filter((t) => t !== este);
  const destino = otro || este;
  if (destino) {
    destino.id = nuevo;
    if (roster) destino.roster = roster;
    if (nombre) destino.name = nombre;
    if (updatedAt) destino.updatedAt = updatedAt;
  }
  db.matches.forEach((m) => { if (m.teamId === viejo) m.teamId = nuevo; });
  if (db.ultimoEquipoId === viejo) db.ultimoEquipoId = nuevo;
  escribir();
  return destino;
}

export function quitarRemoto(tipo, id) {
  if (tipo === 'partido') db.matches = db.matches.filter((m) => m.id !== id);
  else db.teams = db.teams.filter((t) => t.id !== id);
  escribir();
}

export const getUltimoModo = () => db.ultimoModo || 'complejo';
export function setUltimoModo(modo) {
  if (modo === 'simple' || modo === 'complejo') { db.ultimoModo = modo; escribir(); }
}

export const getUltimoEquipoId = () => db.ultimoEquipoId || '';
export function setUltimoEquipo(id) {
  db.ultimoEquipoId = id;
  escribir();
}

export const getVistaLive = () => (db.vistaLive === 'campo' ? 'campo' : 'filas');
export function setVistaLive(v) {
  db.vistaLive = v === 'campo' ? 'campo' : 'filas';
  escribir();
}

export const getHistorial = () => (db.historial === 'datavolley' ? 'datavolley' : 'tarjetas');
export function setHistorial(v) {
  db.historial = v === 'datavolley' ? 'datavolley' : 'tarjetas';
  escribir();
}
