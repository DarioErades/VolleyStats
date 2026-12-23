// Sistema de archivos mínimo para el código de datos del PC: los archivos viven en memoria y los de
// /datos se guardan en IndexedDB. Lo que se escribe en /descargas se entrega al usuario.
import { entregarArchivo } from './archivos.js';

const BD = 'volleystats-movil';
const ALMACEN = 'archivos';
export const CARPETA_DATOS = '/datos';
export const CARPETA_DESCARGAS = '/descargas';

const archivos = new Map();
let conexion = null;
let pendiente = Promise.resolve();
let alFallar = () => {};

const esDato = (ruta) => ruta.startsWith(`${CARPETA_DATOS}/`) && !ruta.endsWith('.tmp');

const abrir = () => new Promise((resolve, reject) => {
    const peticion = indexedDB.open(BD, 1);
    peticion.onupgradeneeded = () => peticion.result.createObjectStore(ALMACEN);
    peticion.onsuccess = () => resolve(peticion.result);
    peticion.onerror = () => reject(peticion.error);
});

const enAlmacen = (modo, usar) => new Promise((resolve, reject) => {
    const transaccion = conexion.transaction(ALMACEN, modo);
    const peticion = usar(transaccion.objectStore(ALMACEN));
    transaccion.oncomplete = () => resolve(peticion?.result);
    transaccion.onerror = transaccion.onabort = () => reject(transaccion.error);
});

// Se escribe en orden, y un fallo no impide los guardados siguientes
function persistir(ruta) {
    if (!esDato(ruta)) return;
    const datos = archivos.get(ruta);
    pendiente = pendiente
        .then(() => enAlmacen('readwrite', a => (datos ? a.put(datos, ruta) : a.delete(ruta))))
        .catch(error => alFallar(error));
}

export async function prepararArchivos({ avisarFallo }) {
    alFallar = avisarFallo;
    conexion = await abrir();
    conexion.onversionchange = () => conexion.close();
    const rutas = await enAlmacen('readonly', a => a.getAllKeys());
    for (const ruta of rutas) archivos.set(ruta, await enAlmacen('readonly', a => a.get(ruta)));
}

export const guardadoCompleto = () => pendiente;

export default {
    existsSync: (ruta) => archivos.has(ruta),
    readFileSync: (ruta) => archivos.get(ruta),
    writeFileSync(ruta, datos) {
        if (ruta.startsWith(`${CARPETA_DESCARGAS}/`)) {
            entregarArchivo(ruta.split('/').pop(), datos);
            return;
        }
        archivos.set(ruta, datos);
        persistir(ruta);
    },
    renameSync(desde, hasta) {
        archivos.set(hasta, archivos.get(desde));
        archivos.delete(desde);
        persistir(desde);
        persistir(hasta);
    },
    unlinkSync(ruta) {
        archivos.delete(ruta);
        persistir(ruta);
    },
    mkdirSync() {},
    readdirSync: () => []
};
