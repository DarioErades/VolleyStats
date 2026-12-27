import { CRITERIO } from './criterio.js';
import { calcularEstado } from './partido.js';
import { TEMAS } from './tema.js';

const ALMACENES = ['partidos', 'equipos', 'ajustes'];
const DE_SERIE = {
  id: 'ajustes', trazo: 'soltar', pausa: 250, central: true, marcasCentral: true, restarSegundo: false, animar: true, dobleClic: false, finAutomatico: true, vibrar: true,
  ocultarHuecos: true, rejilla: 'letras', soloUltimos: true, nombres: true, mejorDe: 5, puntosSet: 25, puntosUltimo: 15,
  tema: { id: 'clasico', ...TEMAS.clasico }, temaPropio: null, criterio: CRITERIO
};
const datos = { partidos: new Map(), equipos: new Map(), ajustes: structuredClone(DE_SERIE) };
let base = null;

const pedir = (peticion) => new Promise((ok, mal) => {
  peticion.onsuccess = () => ok(peticion.result);
  peticion.onerror = () => mal(peticion.error);
});

export async function iniciar() {
  const abrir = indexedDB.open('tactile-stats', 1);
  abrir.onupgradeneeded = () => ALMACENES.forEach((n) => abrir.result.createObjectStore(n, { keyPath: 'id' }));
  base = await pedir(abrir);
  const leer = (n) => pedir(base.transaction(n).objectStore(n).getAll());
  const [partidos, equipos, ajustes] = await Promise.all(ALMACENES.map(leer));
  partidos.forEach((p) => datos.partidos.set(p.id, { ...p, criterio: p.criterio || structuredClone(CRITERIO) }));
  equipos.forEach((e) => datos.equipos.set(e.id, e));
  if (ajustes[0]) Object.assign(datos.ajustes, ajustes[0]);
  navigator.storage?.persist?.();
}

const escribir = (almacen, valor) => pedir(base.transaction(almacen, 'readwrite').objectStore(almacen).put(valor));
const quitar = (almacen, id) => pedir(base.transaction(almacen, 'readwrite').objectStore(almacen).delete(id));

export const partidos = () => [...datos.partidos.values()].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.creado - a.creado);
export const partido = (id) => datos.partidos.get(id);
export const equipos = () => [...datos.equipos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
export const equipo = (id) => datos.equipos.get(id);
export const ajustes = () => datos.ajustes;

const oyentes = new Set();
export const alGuardarPartido = (fn) => oyentes.add(fn);

export function guardarPartido(p) {
  p.criterio ||= structuredClone(CRITERIO);
  p.modificado = Date.now();
  datos.partidos.set(p.id, p);
  oyentes.forEach((fn) => fn(p));
  return escribir('partidos', p);
}
export function borrarPartido(id) {
  datos.partidos.delete(id);
  return quitar('partidos', id);
}
// Sin nombre se numera: Equipo 1, Equipo 2...
export function nombreLibre() {
  const usados = new Set([...datos.equipos.values()].map((e) => e.nombre));
  let n = 1;
  while (usados.has(`Equipo ${n}`)) n++;
  return `Equipo ${n}`;
}
export function guardarEquipo(e) {
  datos.equipos.set(e.id, e);
  return escribir('equipos', e);
}
export function borrarEquipo(id) {
  datos.equipos.delete(id);
  return quitar('equipos', id);
}
export function guardarAjustes(cambios) {
  Object.assign(datos.ajustes, cambios);
  return escribir('ajustes', datos.ajustes);
}

export const restablecerCriterio = () => guardarCriterio(structuredClone(CRITERIO));
export const restablecerAjustes = () => guardarAjustes(structuredClone(DE_SERIE)).then(() => guardarCriterio({}));

// Las exigencias nuevas valen para los partidos sin terminar; los terminados conservan las suyas
export async function guardarCriterio(cambios) {
  const criterio = { ...datos.ajustes.criterio, ...cambios };
  const guardado = guardarAjustes({ criterio });
  const abiertos = [...datos.partidos.values()].filter((p) => !calcularEstado(p).terminado);
  await Promise.all([guardado, ...abiertos.map((p) => { p.criterio = structuredClone(criterio); return guardarPartido(p); })]);
}
