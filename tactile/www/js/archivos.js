import { aBytes, generarDVW, nombreArchivo } from './dvw.js';
import { uid } from './partido.js';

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

const archivoDVW = (p) => [nombreArchivo(p, 'dvw'), aBytes(generarDVW(p))];
export const compartirDVW = (p) => compartir(...archivoDVW(p));
export const guardarDVW = (p) => guardarEnDocumentos(...archivoDVW(p));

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

// Admite una copia de Tactile Stats, una plantilla de VolleyStats o los dos equipos de un .dvw
export function leerArchivo(bytes) {
  const texto = aTexto(bytes);
  if (texto.includes('[3PLAYERS-H]')) return { equipos: equiposDeDVW(texto).map(conId), partidos: [] };
  const json = JSON.parse(texto);
  if (json.formato === 'tactile-stats') return { equipos: json.equipos, partidos: json.partidos };
  if (json.format === 'volleystats-roster') {
    const jugadores = json.roster.map((j) => {
      const [nombre, ...resto] = String(j.name || '').split(' ');
      return { dorsal: Number(j.dorsal), nombre, apellidos: resto.join(' '), rol: ROL_VS[j.pos] || '' };
    });
    return { equipos: [conId({ nombre: json.team, entrenador: '', jugadores })], partidos: [] };
  }
  throw new Error('formato');
}
const conId = (e) => ({ id: uid(), color: '#f4f1ea', ...e, jugadores: e.jugadores.filter((j) => j.dorsal > 0 && j.dorsal < 100) });
