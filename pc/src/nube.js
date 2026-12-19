// VolleyStats Nube en la app de escritorio: vinculación, configuración y sincronización automática.
import { app, ipcMain, safeStorage, BrowserWindow } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getDBPista } from './database.js';
import { crearSincronizador, prepararTablas } from './utils/nube-core.js';

export const SERVIDOR_POR_DEFECTO = '';
const INTERVALO_MS = 2 * 60 * 1000;

const rutaConfig = () => path.join(app.getPath('userData'), 'nube.json');
let cfg = null;

function leerConfig() {
  if (cfg) return cfg;
  try {
    const crudo = JSON.parse(fs.readFileSync(rutaConfig(), 'utf8'));
    let token = '';
    if (crudo.tokenCifrado && safeStorage.isEncryptionAvailable()) token = safeStorage.decryptString(Buffer.from(crudo.tokenCifrado, 'base64'));
    else if (crudo.token) token = crudo.token;
    cfg = { ...crudo, token };
  } catch {
    cfg = { servidor: SERVIDOR_POR_DEFECTO, auto: true };
  }
  return cfg;
}

function guardarConfig(cambios) {
  cfg = { ...leerConfig(), ...cambios };
  const { token, tokenCifrado: _descartado, ...resto } = cfg;
  const disco = { ...resto };
  if (token) {
    if (safeStorage.isEncryptionAvailable()) disco.tokenCifrado = safeStorage.encryptString(token).toString('base64');
    else disco.token = token;
  }
  cfg = { ...resto, token: token || '' };
  fs.writeFileSync(rutaConfig(), JSON.stringify(disco, null, 2));
}

const avisar = (canal, datos) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send(canal, datos));

let sinc = null;
function sincronizador() {
  if (!sinc) {
    sinc = crearSincronizador({
      db: getDBPista(), fetch: (...a) => fetch(...a), config: leerConfig, guardarConfig,
      alCambiar: (r) => avisar('nube:cambios', r)
    });
  }
  return sinc;
}

function estadoPublico() {
  const c = leerConfig();
  return {
    servidor: c.servidor || SERVIDOR_POR_DEFECTO, vinculado: !!c.token, usuario: c.usuario || null,
    clubId: c.clubId || null, clubNombre: c.clubNombre || '', clubs: c.clubs || [], auto: c.auto !== false,
    ultimaSync: c.ultimaSync || null, ultimoError: c.ultimoError || '', ultimoResumen: c.ultimoResumen || null, sincronizando
  };
}

let sincronizando = false;
async function sincronizarAhora() {
  sincronizando = true;
  avisar('nube:estado', estadoPublico());
  try {
    const r = await sincronizador().sincronizar();
    guardarConfig({ ultimaSync: Date.now(), ultimoError: '', ultimoResumen: r });
    return r;
  } catch (e) {
    const mensaje = e.status === 401 ? 'La sesión ya no es válida: vuelve a vincular este ordenador.' : (e.cause?.code === 'ENOTFOUND' || e.cause?.code === 'ECONNREFUSED' || /fetch failed/.test(e.message)) ? 'Sin conexión con el servidor' : e.message;
    guardarConfig({ ultimoError: mensaje });
    if (e.status === 401) guardarConfig({ token: '' });
    throw new Error(mensaje);
  } finally {
    sincronizando = false;
    avisar('nube:estado', estadoPublico());
  }
}

let temporizador = null;
function programar() {
  clearInterval(temporizador);
  const c = leerConfig();
  if (!c.token || !c.clubId || c.auto === false) return;
  temporizador = setInterval(() => sincronizarAhora().catch(() => {}), INTERVALO_MS);
}

async function peticion(servidor, ruta, cuerpo) {
  const r = await fetch(`${servidor.replace(/\/+$/, '')}${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d;
}

function trasVincular(servidor, r) {
  const clubId = r.club_id || (r.clubs.length === 1 ? r.clubs[0].id : null);
  const club = r.clubs.find((c) => c.id === clubId);
  if (leerConfig().clubId !== clubId || leerConfig().servidor !== servidor) {
    sincronizador().olvidarEstado();
    guardarConfig({ cursor: 0 });
  }
  guardarConfig({ servidor, token: r.token, usuario: r.usuario, clubs: r.clubs.map((c) => ({ id: c.id, nombre: c.nombre })), clubId, clubNombre: club?.nombre || '', ultimoError: '' });
  programar();
  if (clubId) sincronizarAhora().catch(() => {});
  return estadoPublico();
}

const nombreEquipo = () => `Escritorio · ${os.hostname()}`;

let iniciada = false;
export function iniciarNube() {
  iniciada = true;
  prepararTablas(getDBPista());
  ipcMain.handle('nube:estado', () => estadoPublico());
  ipcMain.handle('nube:login', async (_e, { servidor, email, password }) => {
    const s = (servidor || SERVIDOR_POR_DEFECTO).trim();
    if (!s) throw new Error('Indica la URL de tu servidor de VolleyStats Nube.');
    return trasVincular(s, await peticion(s, '/api/login', { email, password, tipo: 'escritorio', dispositivo: nombreEquipo() }));
  });
  ipcMain.handle('nube:vincular', async (_e, { servidor, codigo }) => {
    const s = (servidor || SERVIDOR_POR_DEFECTO).trim();
    if (!s) throw new Error('Indica la URL de tu servidor de VolleyStats Nube.');
    return trasVincular(s, await peticion(s, '/api/vincular', { codigo, tipo: 'escritorio', dispositivo: nombreEquipo() }));
  });
  ipcMain.handle('nube:elegirClub', async (_e, clubId) => {
    const c = leerConfig();
    const club = (c.clubs || []).find((x) => x.id === clubId);
    if (!club) throw new Error('Club no encontrado');
    if (c.clubId !== clubId) { sincronizador().olvidarEstado(); guardarConfig({ cursor: 0 }); }
    guardarConfig({ clubId, clubNombre: club.nombre });
    programar();
    sincronizarAhora().catch(() => {});
    return estadoPublico();
  });
  ipcMain.handle('nube:sincronizar', () => sincronizarAhora());
  ipcMain.handle('nube:auto', (_e, auto) => { guardarConfig({ auto: !!auto }); programar(); return estadoPublico(); });
  ipcMain.handle('nube:desvincular', async () => {
    const c = leerConfig();
    try { if (c.token) await fetch(`${c.servidor}/api/logout`, { method: 'POST', headers: { Authorization: `Bearer ${c.token}` } }); } catch { /* sin conexión: da igual */ }
    guardarConfig({ token: '', clubId: null, clubNombre: '', clubs: [], usuario: null, cursor: 0 });
    sincronizador().olvidarEstado();
    clearInterval(temporizador);
    return estadoPublico();
  });

  programar();
  // Primera sincronización poco después de arrancar, sin retrasar la ventana.
  const c = leerConfig();
  if (c.token && c.clubId && c.auto !== false) setTimeout(() => sincronizarAhora().catch(() => {}), 8000);
}

// Al cerrar la app se intenta subir lo último (sin bloquear más de unos segundos).
export async function sincronizarAlSalir() {
  if (!iniciada) return;
  const c = leerConfig();
  if (!c.token || !c.clubId || c.auto === false) return;
  await Promise.race([sincronizarAhora().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
}
