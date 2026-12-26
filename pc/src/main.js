import { app, BrowserWindow, protocol } from 'electron';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import http from 'node:http';
import fs from 'node:fs';
import { initDatabase, initDatabasePista, flushAllDatabases } from './database.js';
import './ipc-handlers.js';
import './ipc-handlers-pista.js';
import './ipc-handlers-ia-playa.js';
import { iniciarNube, sincronizarAlSalir } from './nube.js';
import { iniciarRetransmision } from './retransmision.js';
// pa manejar shortcuts en Windows al instalar/desinstalar
if (started) {
  app.quit();
}

// Migra los datos de la carpeta heredada si aún no existe la de VolleyStats.
const carpetaDatos = path.join(app.getPath('appData'), 'volleystats');
const carpetaHeredada = path.join(app.getPath('appData'), 'bvscouter');
if (!fs.existsSync(carpetaDatos) && fs.existsSync(carpetaHeredada)) {
  try {
    fs.cpSync(carpetaHeredada, carpetaDatos, { recursive: true });
  } catch (error) {
    console.error('No se pudieron migrar los datos previos:', error);
  }
}
app.setPath('userData', carpetaDatos);

app.commandLine.appendSwitch('enable-features', 'PlatformHEVCDecoderSupport');

// Forzamos un User-Agent de Chrome estándar de Linux para que YouTube no detecte "Electron" y bloquee el reproductor
app.userAgentFallback = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

const PUERTO_APP = 47831;

// una sola instancia: una segunda no encontraría libre el puerto fijo y perdería las preferencias
if (!app.requestSingleInstanceLock()) {
  app.quit();
}

app.on('second-instance', () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    // mínimos por debajo de pantallas de portátil (1366x768, 1440x810 con escalado) para que la ventana no se salga
    minWidth: 1024,
    minHeight: 640,
    title: 'VolleyStats - Scouting de voleibol',
    // menú siempre oculto (con «auto-ocultar» la tecla Alt lo mostraría, y Alt se usa en el scouting)
    autoHideMenuBar: false,
    icon: app.isPackaged ? path.join(process.resourcesPath, 'icon.png') : path.join(__dirname, '../../src/assets/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.setMenuBarVisibility(false);

  mainWindow.maximize();

  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[RENDERER CONSOLE] (${level}) ${message} at ${sourceId}:${line}`);
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    // Levantamos un servidor local HTTP en produccion para servir los archivos de la app
    // Esto es necesario para que la API del reproductor de YouTube no de errores de CORS/postMessage (Error 152-4)
    const server = http.createServer((req, res) => {
      let filePath = path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}`, req.url === '/' ? 'index.html' : req.url.split('?')[0]);
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404);
          res.end('Not Found');
          return;
        }
        const ext = path.extname(filePath);
        const contentType = {
          '.html': 'text/html',
          '.js': 'application/javascript',
          '.css': 'text/css',
          '.png': 'image/png',
          '.jpg': 'image/jpeg',
          '.gif': 'image/gif',
          '.svg': 'image/svg+xml',
          '.ico': 'image/x-icon',
          '.json': 'application/json',
          '.woff': 'font/woff',
          '.woff2': 'font/woff2',
          '.ttf': 'font/ttf',
        }[ext] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': contentType });
        res.end(data);
      });
    });
    // Puerto fijo: localStorage (preferencias y diseño de ventanas) va ligado al origen con su puerto,
    // y con uno aleatorio cada arranque empezaba con todo por defecto. Si está ocupado, se usa uno libre.
    const cargar = () => mainWindow.loadURL(`http://localhost:${server.address().port}/`);
    server.once('error', () => server.listen(0, '127.0.0.1', cargar));
    server.listen(PUERTO_APP, '127.0.0.1', cargar);
  }

};

import { Readable } from 'node:stream';

protocol.registerSchemesAsPrivileged([
  { scheme: 'local-video', privileges: { standard: true, secure: true, bypassCSP: true, supportFetchAPI: true, stream: true, corsEnabled: true } }
]);

app.whenReady().then(async () => {
  protocol.handle('local-video', async (request) => {
    try {
      const parsedUrl = new URL(request.url);
      const filePath = parsedUrl.searchParams.get('path');
      if (!filePath || !fs.existsSync(filePath)) {
        return new Response('File not found', { status: 404 });
      }

      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const rangeHeader = request.headers.get('range') || request.headers.get('Range');

      if (rangeHeader) {
        const parts = rangeHeader.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        let end = parts[1] && parts[1].trim() !== '' ? parseInt(parts[1], 10) : fileSize - 1;

        if (isNaN(start)) {
          return new Response('Invalid Range', { status: 416 });
        }

        if (end >= fileSize) end = fileSize - 1;
        if (start > end) {
          return new Response('Requested Range Not Satisfiable', {
            status: 416,
            headers: { 'Content-Range': `bytes */${fileSize}` }
          });
        }

        const chunkSize = (end - start) + 1;
        const stream = fs.createReadStream(filePath, { start, end });

        return new Response(Readable.toWeb(stream), {
          status: 206,
          statusText: 'Partial Content',
          headers: {
            'Content-Type': 'video/mp4',
            'Accept-Ranges': 'bytes',
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Content-Length': chunkSize.toString(),
            'Access-Control-Allow-Origin': '*'
          }
        });
      }

      // Respuesta inicial 200 OK completa para carga de metadatos del vídeo
      const stream = fs.createReadStream(filePath);
      return new Response(Readable.toWeb(stream), {
        status: 200,
        statusText: 'OK',
        headers: {
          'Content-Type': 'video/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Length': fileSize.toString(),
          'Access-Control-Allow-Origin': '*'
        }
      });
    } catch (e) {
      console.error('Error handling local-video protocol:', e);
      return new Response('Internal error', { status: 500 });
    }
  });

  await initDatabase();
  await initDatabasePista();
  iniciarNube();
  iniciarRetransmision();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Antes de salir se suben a la nube los últimos cambios (como mucho unos segundos).
let subidaFinalHecha = false;
app.on('before-quit', (e) => {
  if (subidaFinalHecha) return;
  subidaFinalHecha = true;
  e.preventDefault();
  flushAllDatabases();
  sincronizarAlSalir().finally(() => {
    flushAllDatabases();
    app.quit();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
