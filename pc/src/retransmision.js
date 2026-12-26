// Habla con el marcador de la retransmisión desde el proceso principal: la CSP de la ventana no deja
// salir a internet y así el código guardado nunca llega a ella.
import { app, ipcMain, safeStorage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { crearConexion } from './utils/retransmision-nucleo.js';

const ruta = () => path.join(app.getPath('userData'), 'retransmision.json');
let cfg = null;

function leer() {
  if (cfg) return cfg;
  cfg = {};
  try {
    const { direccion, codigoCifrado, codigo } = JSON.parse(fs.readFileSync(ruta(), 'utf8'));
    cfg = { direccion, codigo: codigo || '' };
    if (codigoCifrado && safeStorage.isEncryptionAvailable()) cfg.codigo = safeStorage.decryptString(Buffer.from(codigoCifrado, 'base64'));
  } catch { /* sin configurar, o cifrado en otro equipo: se pide otra vez */ }
  return cfg;
}

function guardar({ direccion, codigo }) {
  cfg = { direccion, codigo };
  const secreto = safeStorage.isEncryptionAvailable() ? { codigoCifrado: safeStorage.encryptString(codigo).toString('base64') } : { codigo };
  fs.writeFileSync(ruta(), JSON.stringify({ direccion, ...secreto }, null, 2), { mode: 0o600 });
}

export function iniciarRetransmision() {
  const conexion = crearConexion({ leer, guardar, fetch: (...a) => fetch(...a) });
  // los errores van como datos: al cruzar por IPC se perdería el código de estado
  const atender = (canal, f) => ipcMain.handle(`retransmision:${canal}`, async (_e, ...args) => {
    try { return { datos: await f(...args) }; } catch (e) { return { error: e.message, status: e.status || 0 }; }
  });
  atender('estado', () => conexion.estado());
  atender('listar', () => conexion.listar());
  atender('conectar', (datos) => conexion.conectar(datos));
  atender('enviar', (marcadorId, estado) => conexion.enviar(marcadorId, estado));
}
