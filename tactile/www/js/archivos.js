import { ajustes } from './almacen.js';
import { aBytes, generarDVW, nombreArchivo } from './dvw.js';
import { ROLES_JUGADOR, uid } from './partido.js';

const enTablet = () => Boolean(window.Capacitor?.isNativePlatform?.());
const CARPETA = 'Tactile Stats';

function aBase64(bytes) {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 8192) binario += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binario);
}

function descargar(nombre, bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: nombre });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function compartir(nombre, bytes) {
  if (!enTablet()) return descargar(nombre, bytes);
  const { Filesystem, Share } = window.Capacitor.Plugins;
  await Filesystem.writeFile({ path: nombre, data: aBase64(bytes), directory: 'CACHE' });
  const { uri } = await Filesystem.getUri({ path: nombre, directory: 'CACHE' });
  await Share.share({ title: nombre, files: [uri] }).catch((e) => {
    if (!/cancel/i.test(e?.message || '')) throw e;
  });
}

async function guardarEnDocumentos(nombre, bytes) {
  if (!enTablet()) { descargar(nombre, bytes); return 'Descargas'; }
  const { Filesystem } = window.Capacitor.Plugins;
  await Filesystem.writeFile({ path: `${CARPETA}/${nombre}`, data: aBase64(bytes), directory: 'DOCUMENTS', recursive: true });
  return `Documentos/${CARPETA}`;
}

const archivoDVW = (p) => [nombreArchivo(p, 'dvw'), aBytes(generarDVW(p, { adelanto: ajustes().restarSegundo }))];
export const compartirDVW = (p) => compartir(...archivoDVW(p));
export const guardarDVW = (p) => guardarEnDocumentos(...archivoDVW(p));

export const compartirEquipo = (e) =>
  compartir(`equipo-${e.nombre.normalize('NFD').replace(/[^\w]+/g, '-')}.json`,
    new TextEncoder().encode(JSON.stringify({ formato: 'tactile-stats', version: 1, partidos: [], equipos: [e] })));

export const compartirCopia = (partidos, equipos) =>
  compartir(`tactile-stats-copia-${new Date().toISOString().slice(0, 10)}.json`,
    new TextEncoder().encode(JSON.stringify({ formato: 'tactile-stats', version: 1, partidos, equipos })));

export const elegirArchivo = (acepta) => new Promise((resolver) => {
  const entrada = Object.assign(document.createElement('input'), { type: 'file', accept: acepta });
  entrada.onchange = async () => {
    const f = entrada.files[0];
    resolver(f ? new Uint8Array(await f.arrayBuffer()) : null);
  };
  entrada.oncancel = () => resolver(null);
  entrada.click();
});

function aTexto(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

const ROL_VS = { S: 'Colocador', OH: 'Receptor', MB: 'Central', OP: 'Opuesto', L: 'Líbero' };
const ROL_DV = { 1: 'Líbero', 2: 'Receptor', 3: 'Opuesto', 4: 'Central', 5: 'Colocador' };

function equiposDeDVW(texto) {
  const lineas = texto.split(/\r?\n/);
  const seccion = (nombre) => {
    const i = lineas.indexOf(nombre) + 1;
    if (!i) return [];
    const fin = lineas.findIndex((l, k) => k >= i && l.startsWith('[3'));
    return lineas.slice(i, fin < 0 ? undefined : fin).filter(Boolean).map((l) => l.split(';'));
  };
  const nombres = seccion('[3TEAMS]');
  return ['[3PLAYERS-H]', '[3PLAYERS-V]'].map((s, i) => ({
    nombre: nombres[i]?.[1] || 'Equipo', entrenador: nombres[i]?.[3] || '',
    jugadores: seccion(s).map((c) => ({
      dorsal: Number(c[1]), apellidos: c[9] || '', nombre: c[10] || '',
      rol: c[12] === 'L' ? 'Líbero' : ROL_DV[c[13]] || ''
    }))
  }));
}

// Admite una copia de Tactile Stats, archivos de VolleyStats, los dos equipos de un .dvw o una lista de dorsales
export function leerArchivo(bytes) {
  const texto = aTexto(bytes);
  if (texto.includes('[3PLAYERS-H]')) return { equipos: equiposDeDVW(texto).map(conId), partidos: [] };
  if (!/^\s*[{[]/.test(texto)) return { equipos: [equipoDeLista(texto)], partidos: [] };
  const json = JSON.parse(texto);
  if (json.formato === 'tactile-stats') return { equipos: json.equipos, partidos: json.partidos };
  const deVolleyStats = (nombre, lista) => conId({
    nombre: nombre || 'Equipo', entrenador: '',
    jugadores: lista.map((j) => {
      const [pila, ...resto] = String(j.name || j.nombre || '').split(' ');
      return { dorsal: Number(j.dorsal), nombre: pila, apellidos: resto.join(' '), rol: ROL_VS[j.pos] || '' };
    })
  });
  if (json.format === 'volleystats-roster') return { equipos: [deVolleyStats(json.team, json.roster)], partidos: [] };
  if (json.format === 'volleystats-tablet-bulk') return { equipos: json.equipos.map((e) => deVolleyStats(e.nombre, e.roster)), partidos: [] };
  if (json.format === 'volleystats-partido-pista') {
    const jugador = (j) => ({ dorsal: Number(j.dorsal), nombre: j.nombre || '', apellidos: j.apellidos || '', rol: ROLES_JUGADOR.includes(j.posicion) ? j.posicion : j.es_libero ? 'Líbero' : '' });
    const rivales = typeof json.partido.rival_roster === 'string' ? JSON.parse(json.partido.rival_roster || '[]') : json.partido.rival_roster || [];
    const equipos = [[json.partido.equipo_nombre, json.roster || []], [json.partido.rival_nombre, rivales]]
      .filter(([, lista]) => lista.length)
      .map(([nombre, lista]) => conId({ nombre: nombre || 'Equipo', entrenador: '', jugadores: lista.map(jugador) }));
    if (equipos.length) return { equipos, partidos: [] };
  }
  throw new Error('formato');
}

// Lista de texto o CSV: un jugador por línea, con dorsal, nombre, apellidos y puesto separados por ; , o tabulador
function equipoDeLista(texto) {
  const jugadores = texto.split(/\r?\n/).map((l) => l.split(/[;,\t]/).map((c) => c.trim())).filter((c) => /^\d{1,2}$/.test(c[0])).map((c) => {
    const rol = ROLES_JUGADOR.find((r) => c.slice(1).some((x) => x.toLowerCase() === r.toLowerCase())) || '';
    const [nombre = '', apellidos = ''] = c.slice(1).filter((x) => x.toLowerCase() !== rol.toLowerCase());
    return { dorsal: Number(c[0]), nombre, apellidos, rol };
  });
  if (!jugadores.length) throw new Error('formato');
  return conId({ nombre: 'Equipo importado', entrenador: '', jugadores });
}

const conId = (e) => ({ id: uid(), color: '#f4f1ea', ...e, jugadores: e.jugadores.filter((j) => j.dorsal > 0 && j.dorsal < 100) });
