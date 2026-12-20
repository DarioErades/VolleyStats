// Estado de la web: club elegido, datos descargados, equipos y filtros.
import { api } from './api.js';
import { vistaLocal, vistaRival } from '../lib/rallies-pista.js';
import { analizarEquipo } from '../lib/estadisticas-equipo-pista.js';

const pref = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem(`vs.${k}`)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`vs.${k}`, JSON.stringify(v)); } catch { /* sin almacenamiento */ } }
};

export const estado = {
  yo: null, // { usuario, clubs }
  clubId: pref.get('club'),
  resumen: null, // { equipos, partidos } del club
  datos: null, // Map uid → partido completo
  filtros: pref.get('filtros', {}),
  cargadoClub: null
};

export const club = () => estado.yo?.clubs.find((c) => c.id === estado.clubId) || null;

export function elegirClub(id) {
  estado.clubId = id;
  pref.set('club', id);
  estado.resumen = null; estado.datos = null; estado.cargadoClub = null;
}

export async function cargarYo() {
  estado.yo = await api('GET', '/api/yo');
  if (!club() && estado.yo.clubs.length) elegirClub(estado.yo.clubs[0].id);
  return estado.yo;
}

const normalizar = (s) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

// Partido en la forma que esperan los módulos de estadísticas de la app (id, acciones, roster...).
export function prepararPartido(d) {
  const p = d.partido || {};
  const originales = (d.acciones || []).map((a, i) => ({ ...a, id: i + 1 }));
  return {
    id: d.uid, uid: d.uid, origen: d.origen, actualizado: d.actualizado,
    fecha: p.fecha || d.fecha || '', torneo: p.torneo || '', fase: p.fase || '',
    equipo_nombre: p.equipo_nombre || '', equipo_uid: p.equipo_uid || '',
    rival_nombre: p.rival_nombre || 'Rival', resultado: p.resultado || '', resultado_parciales: p.resultado_parciales || '',
    notas: p.notas || '', modo_scouting: p.modo_scouting || 'simple', finalizado: p.finalizado,
    tiempo_jugado: p.tiempo_jugado || null, rotaciones_iniciales: p.rotaciones_iniciales || '{}',
    origen_uid: p.origen_uid || (d.origen === 'tablet' ? d.uid : null),
    video_url: p.video_url || '', rival_roster: p.rival_roster || '[]',
    roster: d.roster || [],
    accionesOriginales: originales,
    acciones: vistaLocal(originales),
    get accionesRival() { return vistaRival(originales); }
  };
}

export async function cargarClub(forzar = false) {
  if (!estado.clubId) return null;
  if (!forzar && estado.cargadoClub === estado.clubId && estado.datos) return estado;
  const [resumen, datos] = await Promise.all([
    api('GET', `/api/clubs/${estado.clubId}/resumen`),
    api('GET', `/api/clubs/${estado.clubId}/datos`)
  ]);
  estado.resumen = resumen;
  estado.datos = new Map(datos.map((d) => [d.uid, prepararPartido(d)]));
  estado.cargadoClub = estado.clubId;
  cacheAnalisis.clear();
  return estado;
}

const cacheAnalisis = new Map();
export function analizarEquipoCache(clave, partidos, jugadores) {
  const firma = `${clave}|${partidos.map((p) => `${p.uid}:${p.actualizado}`).join(',')}`;
  if (!cacheAnalisis.has(firma)) {
    if (cacheAnalisis.size > 20) cacheAnalisis.clear();
    cacheAnalisis.set(firma, analizarEquipo(partidos, jugadores));
  }
  return cacheAnalisis.get(firma);
}

// Equipos del club: los subidos como equipo y, si hay partidos de un equipo que no se subió, por nombre.
export function equipos() {
  if (!estado.resumen) return [];
  const lista = estado.resumen.equipos.map((e) => ({ clave: e.uid, uid: e.uid, nombre: e.nombre, jugadores: e.jugadores || [], partidos: [] }));
  const porUid = new Map(lista.map((e) => [e.uid, e]));
  const porNombre = new Map(lista.map((e) => [normalizar(e.nombre), e]));
  for (const p of estado.datos.values()) {
    let e = porUid.get(p.equipo_uid) || porNombre.get(normalizar(p.equipo_nombre));
    if (!e) {
      e = { clave: `n:${normalizar(p.equipo_nombre) || 'equipo'}`, uid: '', nombre: p.equipo_nombre || 'Mi equipo', jugadores: [], partidos: [] };
      lista.push(e); porNombre.set(normalizar(p.equipo_nombre), e);
    }
    e.partidos.push(p);
  }
  lista.forEach((e) => e.partidos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0)));
  return lista.sort((a, b) => b.partidos.length - a.partidos.length || a.nombre.localeCompare(b.nombre, 'es'));
}

export const equipoPorClave = (clave) => equipos().find((e) => e.clave === clave) || null;

export function equipoPorDefecto() {
  const lista = equipos();
  const guardado = pref.get(`equipo.${estado.clubId}`);
  return lista.find((e) => e.clave === guardado) || lista[0] || null;
}
export const recordarEquipo = (clave) => pref.set(`equipo.${estado.clubId}`, clave);

// ---------- filtros de partidos ----------
export function filtrosDe(clave) { return estado.filtros[clave] || {}; }
export function ponerFiltros(clave, f) {
  estado.filtros[clave] = f;
  pref.set('filtros', estado.filtros);
}

export function aplicarFiltros(partidos, f = {}) {
  let r = partidos.filter((p) => (!f.desde || p.fecha >= f.desde) && (!f.hasta || p.fecha <= f.hasta)
    && (!f.rival || p.rival_nombre === f.rival) && (!f.torneo || p.torneo === f.torneo)
    && (!f.resultado || (f.resultado === 'v' ? victoria(p) === true : victoria(p) === false)));
  if (f.ultimos) r = r.slice(-Number(f.ultimos));
  return r;
}

export function victoria(p) {
  const sets = p.accionesOriginales.filter((a) => a.tipo_accion === 'fin_set');
  if (!sets.length) {
    const m = /^(\d+)-(\d+)$/.exec(p.resultado || '');
    return m ? Number(m[1]) > Number(m[2]) : null;
  }
  const g = sets.filter((a) => a.resultado === 'local').length;
  return g > sets.length - g;
}
