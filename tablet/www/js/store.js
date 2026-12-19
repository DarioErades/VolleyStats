// Persistencia local (localStorage dentro del WebView de Android).
import { uid } from './engine.js';

const KEY = 'volleystats.tablet.v1';
const vacio = () => ({ matches: [], teams: [], ultimoModo: 'complejo', ultimoEquipoId: '' });

function leer() {
  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)) || vacio(); } catch (e) { return vacio(); }
  if (!db.teams) db.teams = [];
  // Compatibilidad con versiones antiguas (una sola plantilla "recordada", sin equipos guardados).
  if (!db.teams.length && db.lastTeam) {
    const t = { id: uid(), name: db.lastTeam, roster: db.lastRoster || [] };
    db.teams.push(t);
    db.ultimoEquipoId = t.id;
  }
  if (!db.ultimoModo) db.ultimoModo = db.lastModo || 'complejo';
  return db;
}
let db = leer();

function escribir() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('No se pudo guardar', e); }
}

// Avisos de cambios (la sincronización con la nube se programa al cambiar algo).
const oyentes = new Set();
export const alCambiar = (f) => { oyentes.add(f); return () => oyentes.delete(f); };
const cambiado = () => oyentes.forEach((f) => { try { f(); } catch (e) { /* nada */ } });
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
  cambiado();
}

export function deleteMatch(id) {
  db.matches = db.matches.filter((m) => m.id !== id);
  marcarBorrado('partido', id);
  escribir();
  cambiado();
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
// El equipo `viejo` pasa a llamarse `nuevo` (el id que tiene en la nube); si ya existe `nuevo`,
// se queda ese con la plantilla unida. Los partidos y el último equipo elegido se actualizan.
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

// Vista de la pantalla en directo: 'filas' (una fila por jugador) o 'campo' (jugadores en la pista).
export const getVistaLive = () => (db.vistaLive === 'campo' ? 'campo' : 'filas');
export function setVistaLive(v) {
  db.vistaLive = v === 'campo' ? 'campo' : 'filas';
  escribir();
}
