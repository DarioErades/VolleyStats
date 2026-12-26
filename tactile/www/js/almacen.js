const ALMACENES = ['partidos', 'equipos', 'ajustes'];
const datos = { partidos: new Map(), equipos: new Map(), ajustes: { id: 'ajustes', finAutomatico: true, tolerancia: 1 } };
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
  partidos.forEach((p) => datos.partidos.set(p.id, p));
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

export function guardarPartido(p) {
  p.modificado = Date.now();
  datos.partidos.set(p.id, p);
  return escribir('partidos', p);
}
export function borrarPartido(id) {
  datos.partidos.delete(id);
  return quitar('partidos', id);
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
