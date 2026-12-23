// Las piezas de Electron que usa el código del PC, hechas con el navegador. Los manejadores de
// ipc-handlers.js y las funciones de preload.js funcionan sin cambios: aquí se llaman directamente.
import { CARPETA_DATOS, CARPETA_DESCARGAS } from './fs.js';

const manejadores = new Map();

export const ipcMain = {
    handle: (canal, fn) => manejadores.set(canal, fn)
};

export const ipcRenderer = {
    async invoke(canal, ...args) {
        const fn = manejadores.get(canal);
        if (!fn) throw new Error('Esto solo está en la app del PC');
        return fn({ sender: { send() {} } }, ...args);
    },
    on() {},
    removeAllListeners() {}
};

export const contextBridge = {
    exposeInMainWorld(nombre, api) { window[nombre] = api; }
};

export const app = { getPath: () => CARPETA_DATOS };

export const dialog = {
    showSaveDialog: async ({ defaultPath }) => ({ canceled: false, filePath: `${CARPETA_DESCARGAS}/${defaultPath}` })
};

export const BrowserWindow = { fromWebContents: () => null };
export const shell = {};
