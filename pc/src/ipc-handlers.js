import { guardarInicioPartido, minutoAccion } from './utils/minuto-partido.js';
import { ipcMain, dialog, BrowserWindow, shell, app } from 'electron';
import { getDB } from './database.js';
import { exec, execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { descargarYtDlp } from './utils/ytdlp-helper.js';
import { getFfmpegPath, tieneAudio } from './utils/ffmpeg-helper.js';
import { detectWhistles, getCachedWhistles } from './utils/whistle-detector.js';
import {
  esPartidoPlayaExportado,
  importarPartidoPlaya,
  resumenMarcadorPlaya,
  serializarPartidoPlaya
} from './utils/partido-transfer.js';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);

const LIMITS = { shortText: 160, notes: 10000, videoUrl: 4096 };
function validId(value) {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1) throw new Error('Identificador no válido');
  return id;
}
function text(value, max = LIMITS.shortText) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}
function pick(data, fields) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Datos no válidos');
  return Object.fromEntries(Object.entries(data).filter(([key]) => fields.includes(key)));
}

function localVideoPath(videoPath) {
  if (typeof videoPath !== 'string' || !videoPath.startsWith('local-video://')) return videoPath;
  try { return decodeURIComponent(new URL(videoPath).searchParams.get('path') || ''); } catch { return ''; }
}


// ---- JUGADORES ----

ipcMain.handle('jugadores:getAll', () => {
  const db = getDB();
  return db.prepare('SELECT * FROM jugadores ORDER BY nombre, apellidos').all();
});

ipcMain.handle('jugadores:create', (_event, data) => {
  const db = getDB();
  const input = pick(data, ['nombre', 'apellidos', 'nacionalidad', 'posicion', 'notas']);
  const completo = { nombre: text(input.nombre), apellidos: text(input.apellidos), nacionalidad: text(input.nacionalidad), posicion: text(input.posicion), notas: text(input.notas, LIMITS.notes) };
  const stmt = db.prepare(`
    INSERT INTO jugadores (nombre, apellidos, nacionalidad, posicion, notas)
    VALUES (@nombre, @apellidos, @nacionalidad, @posicion, @notas)
  `);
  const result = stmt.run(completo);
  return { id: result.lastInsertRowid, ...completo };
});

ipcMain.handle('jugadores:update', (_event, id, data) => {
  const db = getDB();
  id = validId(id);
  const safeData = pick(data, ['nombre', 'apellidos', 'nacionalidad', 'posicion', 'notas']);
  for (const key of Object.keys(safeData)) safeData[key] = text(safeData[key], key === 'notas' ? LIMITS.notes : LIMITS.shortText);
  const campos = Object.keys(safeData);
  if (campos.length === 0) return true;
  const sets = campos.map(c => `${c} = @${c}`).join(', ');
  const stmt = db.prepare(`UPDATE jugadores SET ${sets} WHERE id = @id`);
  return stmt.run({ ...safeData, id });
});

ipcMain.handle('jugadores:delete', (_event, id) => {
  const db = getDB();
  return db.prepare('DELETE FROM jugadores WHERE id = ?').run(id);
});

// ---- CARPETAS ----

ipcMain.handle('carpetas:getAll', () => {
  const db = getDB();
  return db.prepare('SELECT * FROM carpetas ORDER BY nombre').all();
});

ipcMain.handle('carpetas:create', (_event, nombre) => {
  const db = getDB();
  nombre = text(nombre);
  if (!nombre) throw new Error('El nombre de la carpeta es obligatorio');
  const stmt = db.prepare('INSERT INTO carpetas (nombre) VALUES (?)');
  const result = stmt.run(nombre);
  return { id: result.lastInsertRowid, nombre };
});

ipcMain.handle('carpetas:delete', (_event, id) => {
  const db = getDB();
  // Los partidos vuelven a la raíz
  db.prepare('UPDATE partidos SET carpeta_id = NULL WHERE carpeta_id = ?').run(id);
  return db.prepare('DELETE FROM carpetas WHERE id = ?').run(id);
});

// ---- PARTIDOS ----

ipcMain.handle('partidos:getAll', () => {
  const db = getDB();
  const partidos = db.prepare(`
    SELECT *
    FROM partidos
    ORDER BY fecha DESC
  `).all();
  const accionesPorPartido = new Map();
  db.prepare('SELECT partido_id, tipo_accion, resultado, set_numero, marcador_local, marcador_rival FROM acciones ORDER BY id')
    .all()
    .forEach((a) => {
      let lista = accionesPorPartido.get(a.partido_id);
      if (!lista) { lista = []; accionesPorPartido.set(a.partido_id, lista); }
      lista.push(a);
    });
  return partidos.map((p) => ({ ...p, ...resumenMarcadorPlaya(p, accionesPorPartido.get(p.id) || []) }));
});

ipcMain.handle('partidos:getById', (_event, id) => {
  const db = getDB();
  return db.prepare(`
    SELECT *
    FROM partidos
    WHERE id = ?
  `).get(id);
});

ipcMain.handle('partidos:create', (_event, data) => {
  const db = getDB();
  const stmt = db.prepare(`
    INSERT INTO partidos (fecha, torneo, fase, jugador1_nombre, jugador2_nombre, jugador1_lado, video_tipo, video_url, resultado, notas)
    VALUES (@fecha, @torneo, @fase, @jugador1_nombre, @jugador2_nombre, @jugador1_lado, @video_tipo, @video_url, @resultado, @notas)
  `);
  const input = pick(data, ['fecha', 'torneo', 'fase', 'jugador1_nombre', 'jugador2_nombre', 'jugador1_lado', 'video_tipo', 'video_url', 'resultado', 'notas']);
  const completeData = {
    fecha: '', torneo: '', fase: '', jugador1_nombre: '', jugador2_nombre: '', jugador1_lado: '',
    video_tipo: '', video_url: '', resultado: '', notas: '',
    ...input
  };
  for (const key of Object.keys(completeData)) completeData[key] = text(completeData[key], key === 'notas' ? LIMITS.notes : key === 'video_url' ? LIMITS.videoUrl : LIMITS.shortText);
  if (!completeData.fecha || !completeData.jugador1_nombre || !completeData.jugador2_nombre) throw new Error('Faltan datos obligatorios del partido');
  const result = stmt.run(completeData);
  return result.lastInsertRowid;
});

// update parcial - solo actualizamos los campos que nos llegan
ipcMain.handle('partidos:update', (_event, id, data) => {
  const db = getDB();
  id = validId(id);
  const safeData = pick(data, ['fecha', 'torneo', 'fase', 'jugador1_nombre', 'jugador2_nombre', 'jugador1_lado', 'video_tipo', 'video_url', 'resultado', 'notas', 'carpeta_id', 'finalizado', 'ia_config']);
  for (const key of Object.keys(safeData)) {
    if (['carpeta_id', 'finalizado'].includes(key)) continue;
    safeData[key] = text(safeData[key], ['notas', 'ia_config'].includes(key) ? LIMITS.notes : key === 'video_url' ? LIMITS.videoUrl : LIMITS.shortText);
  }
  const campos = Object.keys(safeData);
  if (campos.length === 0) return;
  const sets = campos.map(c => `${c} = @${c}`).join(', ');
  const stmt = db.prepare(`UPDATE partidos SET ${sets} WHERE id = @id`);
  return stmt.run({ ...safeData, id });
});

ipcMain.handle('partidos:fijarInicio', (_event, id, inicio, mover) => guardarInicioPartido(getDB(), { partidos: 'partidos', acciones: 'acciones' }, id, inicio, Boolean(mover)));

ipcMain.handle('partidos:delete', (_event, id) => {
  const db = getDB();
  const transaction = db.transaction(() => {
    db.prepare('DELETE FROM acciones WHERE partido_id = ?').run(id);
    db.prepare('DELETE FROM partidos WHERE id = ?').run(id);
  });
  transaction();
  return true;
});

ipcMain.handle('partidos:moveToCarpeta', (_event, partidoId, carpetaId) => {
  const db = getDB();
  return db.prepare('UPDATE partidos SET carpeta_id = ? WHERE id = ?').run(carpetaId, partidoId);
});

// ---- ACCIONES ----

ipcMain.handle('acciones:getByPartido', (_event, partidoId) => {
  const db = getDB();
  return db.prepare(`
    SELECT *
    FROM acciones
    WHERE partido_id = ?
    ORDER BY id
  `).all(partidoId);
});

ipcMain.handle('acciones:create', (_event, data) => {
  const db = getDB();
  const safeData = pick(data, ['partido_id', 'jugador_nombre', 'complejo', 'tipo_accion', 'subtipo', 'resultado', 'set_numero', 'marcador_local', 'marcador_rival', 'video_timestamp', 'zona_campo', 'tipo_saque', 'detalle', 'es_favorito']);
  safeData.partido_id = validId(safeData.partido_id);
  for (const key of ['jugador_nombre', 'complejo', 'tipo_accion', 'subtipo', 'resultado', 'marcador_local', 'marcador_rival', 'zona_campo', 'tipo_saque', 'detalle']) safeData[key] = text(safeData[key]);
  const stmt = db.prepare(`
    INSERT INTO acciones (partido_id, jugador_nombre, complejo, tipo_accion, subtipo, resultado, set_numero, marcador_local, marcador_rival, video_timestamp, zona_campo, tipo_saque, detalle, es_favorito)
    VALUES (@partido_id, @jugador_nombre, @complejo, @tipo_accion, @subtipo, @resultado, @set_numero, @marcador_local, @marcador_rival, @video_timestamp, @zona_campo, @tipo_saque, @detalle, @es_favorito)
  `);
  const result = stmt.run({...safeData, es_favorito: safeData.es_favorito ? 1 : 0});
  return result.lastInsertRowid;
});

ipcMain.handle('acciones:delete', (_event, id) => {
  const db = getDB();
  return db.prepare('DELETE FROM acciones WHERE id = ?').run(id);
});

ipcMain.handle('acciones:update', (_event, id, data) => {
  const db = getDB();
  id = validId(id);
  const safeData = pick(data, ['jugador_nombre', 'complejo', 'tipo_accion', 'subtipo', 'resultado', 'set_numero', 'marcador_local', 'marcador_rival', 'video_timestamp', 'zona_campo', 'tipo_saque', 'detalle', 'es_favorito']);
  for (const key of ['jugador_nombre', 'complejo', 'tipo_accion', 'subtipo', 'resultado', 'marcador_local', 'marcador_rival', 'zona_campo', 'tipo_saque', 'detalle']) if (key in safeData) safeData[key] = text(safeData[key]);
  const campos = Object.keys(safeData);
  if (campos.length === 0) return true;
  const sets = campos.map(c => `${c} = @${c}`).join(', ');
  const stmt = db.prepare(`UPDATE acciones SET ${sets} WHERE id = @id`);
  return stmt.run({ ...safeData, id });
});

ipcMain.handle('acciones:deleteLastByPartido', (_event, partidoId) => {
  const db = getDB();
  // pillamos la última acción del partido y la borramos
  const last = db.prepare('SELECT id FROM acciones WHERE partido_id = ? ORDER BY id DESC LIMIT 1').get(partidoId);
  if (last) {
    db.prepare('DELETE FROM acciones WHERE id = ?').run(last.id);
    return last.id;
  }
  return null;
});

// ---- UTILIDADES ----

ipcMain.handle('dialog:openFile', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Seleccionar vídeo',
    filters: [
      { name: 'Vídeos', extensions: ['mp4', 'avi', 'mkv', 'mov', 'webm'] }
    ],
    properties: ['openFile']
  });
  if (result.canceled) return null;
  return result.filePaths[0];
});

// Pantalla completa de la ventana (modo toma de estadísticas del scouting).
ipcMain.handle('window:setFullScreen', (event, activa) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win && !win.isDestroyed()) win.setFullScreen(!!activa);
});

// En Windows, tras un confirm()/alert() nativo los campos de texto dejan de recibir teclado
// hasta que la ventana pierde y recupera el foco.
ipcMain.handle('window:restoreFocus', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  win.blur();
  win.focus();
  event.sender.focus();
});

ipcMain.handle('video:analyzeWhistles', async (_event, videoPath) => {
  const filePath = localVideoPath(videoPath);
  if (!filePath || !fs.existsSync(filePath)) throw new Error('El vídeo local no está disponible');
  return detectWhistles(filePath, percent => _event.sender.send('whistle:progress', { percent }));
});
ipcMain.handle('video:getWhistles', (_event, videoPath) => getCachedWhistles(localVideoPath(videoPath)));

// ---- ESTADÍSTICAS ----

ipcMain.handle('stats:getByPartido', (_event, partidoId) => {
  const db = getDB();

  const totalAcciones = db.prepare(`
    SELECT jugador_nombre, COUNT(*) AS total
    FROM acciones
    WHERE partido_id = ?
    GROUP BY jugador_nombre
  `).all(partidoId);

  const sideOut = db.prepare(`
    SELECT jugador_nombre,
      COUNT(*) AS total_k1,
      SUM(CASE WHEN resultado = 'punto' THEN 1 ELSE 0 END) AS puntos_k1
    FROM acciones
    WHERE partido_id = ? AND complejo = 'K1'
    GROUP BY jugador_nombre
  `).all(partidoId);

  const sideOutPorJugador = sideOut.map(row => ({
    jugador_nombre: row.jugador_nombre,
    total_k1: row.total_k1,
    puntos_k1: row.puntos_k1,
    porcentaje: row.total_k1 > 0 ? Math.round((row.puntos_k1 / row.total_k1) * 100) : 0
  }));

  const ataques = db.prepare(`
    SELECT jugador_nombre, subtipo, resultado, COUNT(*) AS total
    FROM acciones
    WHERE partido_id = ? AND tipo_accion = 'ataque'
    GROUP BY jugador_nombre, subtipo, resultado
  `).all(partidoId);

  const saques = db.prepare(`
    SELECT jugador_nombre, subtipo, resultado, COUNT(*) AS total
    FROM acciones
    WHERE partido_id = ? AND tipo_accion = 'saque'
    GROUP BY jugador_nombre, subtipo, resultado
  `).all(partidoId);

  const recepcion = db.prepare(`
    SELECT jugador_nombre, resultado, COUNT(*) AS total
    FROM acciones
    WHERE partido_id = ? AND tipo_accion = 'recepcion'
    GROUP BY jugador_nombre, resultado
  `).all(partidoId);

  const eficaciaAtaque = db.prepare(`
    SELECT jugador_nombre,
      COUNT(*) AS total,
      SUM(CASE WHEN resultado = 'punto' THEN 1 ELSE 0 END) AS puntos,
      SUM(CASE WHEN resultado = 'error' THEN 1 ELSE 0 END) AS errores
    FROM acciones
    WHERE partido_id = ? AND tipo_accion = 'ataque'
    GROUP BY jugador_nombre
  `).all(partidoId);

  const eficaciaPorJugador = eficaciaAtaque.map(row => ({
    jugador_nombre: row.jugador_nombre,
    total: row.total,
    puntos: row.puntos,
    errores: row.errores,
    eficacia: row.total > 0 ? Math.round(((row.puntos - row.errores) / row.total) * 100) : 0
  }));

  return {
    totalAcciones,
    sideOut: sideOutPorJugador,
    ataques,
    saques,
    recepcion,
    eficaciaAtaque: eficaciaPorJugador
  };
});

// ---- VIDEO HIGHLIGHTS ----

// para cachear vídeos de YouTube descargados y no bajarlos cada vez
const ytCache = new Map();

// Carpeta persistente (junto a la base de datos) donde se guardan los vídeos de YouTube ya
// descargados, para no perderlos si el sistema limpia la carpeta temporal.
const getYoutubeCacheDir = () => path.join(app.getPath('userData'), 'youtube_cache');
const rutaYoutubeDescargado = (videoUrl) => path.join(getYoutubeCacheDir(), `${videoUrl.replace(/[^a-zA-Z0-9]/g, '_').slice(-60)}.mp4`);

export async function resolverVideoPath(partido, onProgress) {
  if (partido.video_tipo === 'local') {
    if (!fs.existsSync(partido.video_url)) {
      throw new Error('El archivo de vídeo original no existe.');
    }
    return partido.video_url;
  }

  if (partido.video_tipo === 'youtube') {
    if (ytCache.has(partido.video_url) && fs.existsSync(ytCache.get(partido.video_url))) {
      return ytCache.get(partido.video_url);
    }

    // En una carpeta persistente (no en la temporal del sistema): si se guardara en el
    // temporal, Windows la puede vaciar solo, y el vídeo ya descargado se perdería y volvería
    // a bajarse entero la próxima vez.
    const tmpDir = getYoutubeCacheDir();
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

    const outputPath = rutaYoutubeDescargado(partido.video_url);

    if (fs.existsSync(outputPath)) {
      ytCache.set(partido.video_url, outputPath);
      return outputPath;
    }

    await descargarYtDlp(outputPath, partido.video_url, onProgress);

    ytCache.set(partido.video_url, outputPath);
    return outputPath;
  }

  throw new Error('Tipo de vídeo no soportado para generar highlights.');
}

// descarga el video de yt si hace falta y devuelve la url local-video:// para el player nativo
ipcMain.handle('video:resolveYoutube', async (event, videoUrl) => {
  const partido = { video_tipo: 'youtube', video_url: videoUrl };
  const filePath = await resolverVideoPath(partido, (prog) => {
    event.sender.send('yt:progress', prog);
  });
  return `local-video://video?path=${encodeURIComponent(filePath)}`;
});

// url local-video:// del vídeo de YouTube si ya está descargado, o null (no descarga nada)
ipcMain.handle('video:youtubeDescargado', (_event, videoUrl) => {
  if (!videoUrl) return null;
  const filePath = ytCache.get(videoUrl) || rutaYoutubeDescargado(videoUrl);
  return fs.existsSync(filePath) ? `local-video://video?path=${encodeURIComponent(filePath)}` : null;
});

// Vacía la carpeta de vídeos de YouTube descargados (la comparten pista y playa). Devuelve
// cuántos archivos y cuántos MB se han liberado.
ipcMain.handle('video:clearYoutubeCache', () => {
  const dir = getYoutubeCacheDir();
  if (!fs.existsSync(dir)) return { archivos: 0, mb: 0 };
  let archivos = 0;
  let bytes = 0;
  for (const nombre of fs.readdirSync(dir)) {
    const ruta = path.join(dir, nombre);
    try {
      bytes += fs.statSync(ruta).size;
      fs.unlinkSync(ruta);
      archivos++;
    } catch (e) { /* seguimos con el resto */ }
  }
  return { archivos, mb: Math.round(bytes / (1024 * 1024)) };
});

// Proceso de ffmpeg en curso (para poder cancelarlo) y ajustes de calidad/resolución: el mismo
// esquema que usa el generador de vídeos de pista (ver ipc-handlers-pista.js).
let ffmpegPlayaActivo = null;
const CRF_POR_CALIDAD = { alta: 18, media: 23, baja: 28 };
const ESCALA_POR_RESOLUCION = { '720': 'scale=-2:720', '1080': 'scale=-2:1080' };

ipcMain.handle('video:cancel', () => {
  if (ffmpegPlayaActivo) {
    ffmpegPlayaActivo.kill('SIGKILL');
    ffmpegPlayaActivo = null;
    return true;
  }
  return false;
});

ipcMain.handle('video:generateHighlights', async (_event, partidoId, filters) => {
  const db = getDB();
  
  const partido = db.prepare('SELECT video_url, video_tipo FROM partidos WHERE id = ?').get(partidoId);
  if (!partido || !partido.video_url || (partido.video_tipo !== 'local' && partido.video_tipo !== 'youtube')) {
    throw new Error('El partido no tiene un vídeo válido configurado.');
  }

  // resolvemos la ruta real del vídeo (descarga si es YouTube)
  // Si el vídeo es de YouTube y no está cacheado, esto puede tardar bastante en descargarlo:
  // avisamos a la barra de progreso para que no parezca que el export está colgado en 0%.
  const videoPath = await resolverVideoPath(partido, (prog) => {
    _event.sender.send('video:downloading', prog);
  });

  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Guardar Vídeo',
    defaultPath: `video_partido_${partidoId}.mp4`,
    filters: [
      { name: 'Vídeo MP4', extensions: ['mp4'] }
    ]
  });

  if (canceled || !filePath) return null;

  let query = 'SELECT video_timestamp, marcador_local, marcador_rival, set_numero, complejo, tipo_accion, subtipo, detalle, resultado, jugador_nombre FROM acciones WHERE partido_id = ? AND video_timestamp > 0 AND tipo_accion <> \'fin_set\'';
  const params = [partidoId];

  // filtro por set (aplica a todos los modos)
  if (filters.set_numero) {
    query += ' AND set_numero = ?';
    params.push(parseInt(filters.set_numero, 10));
  }

  if (filters.modo === 'favoritos') {
    query += ' AND es_favorito = 1';
  } else if (filters.modo !== 'puntos') {
    if (filters.jugador_nombre) {
      query += ' AND jugador_nombre = ?';
      params.push(filters.jugador_nombre);
    }
    if (filters.complejo) {
      query += ' AND complejo = ?';
      params.push(filters.complejo);
    }
    if (filters.tipo_accion) {
      query += ' AND tipo_accion = ?';
      params.push(filters.tipo_accion);
    }
    if (filters.resultado) {
      query += ' AND resultado = ?';
      params.push(filters.resultado);
    }
  }
  
  query += ' ORDER BY video_timestamp ASC';

  const acciones = db.prepare(query).all(...params);
  
  if (acciones.length === 0) {
    throw new Error('No se encontraron acciones con esos filtros que tengan un tiempo de vídeo registrado.');
  }

  const preMargin = filters.pre_margin !== undefined ? parseFloat(filters.pre_margin) : 3;
  const postMargin = filters.post_margin !== undefined ? parseFloat(filters.post_margin) : 1;

  let intervals = [];

  if (filters.modo === 'puntos' || filters.modo === 'favoritos') {
    // Agrupar por set y marcador para formar puntos/rallies completos
    const grupos = {};
    acciones.forEach(a => {
      const key = `${a.set_numero}_${a.marcador_local}_${a.marcador_rival}`;
      if (!grupos[key]) {
        grupos[key] = {
          acciones: []
        };
      }
      grupos[key].acciones.push(a);
    });

    intervals = Object.values(grupos).map(g => {
      // Ordenamos las acciones del punto cronológicamente
      g.acciones.sort((x, y) => x.video_timestamp - y.video_timestamp);
      
      const primera = g.acciones[0];
      const ultima = g.acciones[g.acciones.length - 1];
      
      // Si la primera acción del punto es recepción, añadimos 1 segundo extra
      const extraMargin = (primera && primera.tipo_accion === 'recepcion') ? 1.0 : 0.0;
      const actualPreMargin = preMargin + extraMargin;
      
      return {
        start: Math.max(0, (primera.video_timestamp - actualPreMargin)),
        end: (ultima.video_timestamp + postMargin),
        score: `${primera.marcador_local || 0} - ${primera.marcador_rival || 0}`,
        acciones: g.acciones
      };
    });
  } else {
    // Modo filtrar jugadas (comportamiento original agrupando por complejo para evitar microcortes)
    const grupos = {};
    acciones.forEach(a => {
      const key = `${a.set_numero}_${a.marcador_local}_${a.marcador_rival}_${a.complejo}`;
      if (!grupos[key]) {
        grupos[key] = {
          minTime: a.video_timestamp,
          maxTime: a.video_timestamp,
          score: `${a.marcador_local || 0} - ${a.marcador_rival || 0}`,
          acciones: [a]
        };
      } else {
        grupos[key].minTime = Math.min(grupos[key].minTime, a.video_timestamp);
        grupos[key].maxTime = Math.max(grupos[key].maxTime, a.video_timestamp);
        grupos[key].acciones.push(a);
      }
    });

    intervals = Object.values(grupos).map(g => ({
      start: Math.max(0, g.minTime - preMargin),
      end: g.maxTime + postMargin,
      score: g.score,
      acciones: g.acciones
    }));
  }
  
  // En el modo "puntos" cada intervalo representa un rally completo. No los
  // fusionamos aunque los márgenes se solapen: hacerlo convierte varios
  // puntos consecutivos en un único clip (a veces, en todo el partido) y
  // conserva el marcador del primer punto para todo el vídeo fusionado.
  if (intervals.length > 0 && filters.modo !== 'puntos') {
      intervals.sort((a, b) => a.start - b.start);
      const merged = [intervals[0]];
      for (let i = 1; i < intervals.length; i++) {
          const last = merged[merged.length - 1];
          const curr = intervals[i];
          if (curr.start <= last.end) {
              last.end = Math.max(last.end, curr.end);
              last.acciones = (last.acciones || []).concat(curr.acciones || []);
          } else {
              merged.push(curr);
          }
      }
      intervals = merged;
  }

  // comprobamos si tiene audio para que el filtro no pete
  const hasAudio = await tieneAudio(videoPath);

  const filterFilePath = path.join(os.tmpdir(), `volleystats_filter_${Date.now()}.txt`);
  let filterGraph = '';
  let concatInputs = '';

  // etiquetas cortas para la tarjeta de acciones
  const RESULT_ICONS = { punto: '● PUNTO', error: '✕ ERROR', bloqueado: '✕ BLOQUEADO', continuidad: '→', neutra: '·' };
  const buildActionLines = (accs) => {
      const orden = [...(accs || [])].sort((a, b) => a.video_timestamp - b.video_timestamp);
      return orden
        .filter(a => a.tipo_accion !== 'fin_set')
        .slice(0, 8)
        .map(a => {
            const tipo = (a.tipo_accion || '').charAt(0).toUpperCase() + (a.tipo_accion || '').slice(1);
            const sub = [a.subtipo, a.detalle].filter(Boolean).map(t => ` ${t}`).join(' ·');
            const res = RESULT_ICONS[a.resultado] || (a.resultado || '');
            const jugador = a.jugador_nombre ? `${a.jugador_nombre} · ` : '';
            return ` ${jugador}${tipo}${sub}  ${res} `;
        });
  };

  const mostrarAcciones = !!filters.mostrar_acciones;
  const textFiles = [];
  const sessionId = Date.now();
  const crf = CRF_POR_CALIDAD[filters.calidad] ?? CRF_POR_CALIDAD.media;
  const escala = ESCALA_POR_RESOLUCION[filters.resolucion]; // undefined = resolución original
  // La portada exige que todos los clips compartan resolución (lo pide el filtro concat),
  // así que solo se ofrece cuando se ha elegido una resolución explícita.
  const conPortada = !!filters.portada && !!escala;

  let ffmpegArgs = ['-y'];
  let siguienteIndice = 0;

  if (conPortada) {
      const duracionPortada = 2.5;
      const anchoPortada = filters.resolucion === '1080' ? 1920 : 1280;
      const altoPortada = filters.resolucion === '1080' ? 1080 : 720;
      ffmpegArgs.push('-f', 'lavfi', '-t', String(duracionPortada), '-i', `color=c=black:s=${anchoPortada}x${altoPortada}:r=25`);
      if (hasAudio) ffmpegArgs.push('-f', 'lavfi', '-t', String(duracionPortada), '-i', 'anullsrc=r=44100:cl=stereo');
      const titulo = String(filters.titulo || 'Resumen del partido').replace(/[':\\]/g, ' ');
      const iPortada = siguienteIndice;
      filterGraph += `[${iPortada}:v]drawtext=text='${titulo}':fontcolor=white:fontsize=54:x=(w-tw)/2:y=(h-th)/2[v${iPortada}];\n`;
      if (hasAudio) {
          filterGraph += `[${iPortada + 1}:a]anull[a${iPortada}];\n`;
          concatInputs += `[v${iPortada}][a${iPortada}]`;
      } else {
          concatInputs += `[v${iPortada}]`;
      }
      siguienteIndice += hasAudio ? 2 : 1;
  }

  intervals.forEach((interval, idx) => {
      const i = siguienteIndice + idx;
      const duration = interval.end - interval.start;
      ffmpegArgs.push('-ss', interval.start.toFixed(3), '-t', duration.toFixed(3), '-i', videoPath);

      const text = ` ${interval.score} `;
      const conMarcador = filters.con_marcador !== false;
      let vFilters = ['setpts=PTS-STARTPTS'];
      if (escala) vFilters.push(escala);

      if (conMarcador) {
          vFilters.push(`drawtext=text='${text}':fontcolor=white:fontsize=48:box=1:boxcolor=black@0.6:boxborderw=15:x=w-tw-30:y=30`);
      }

      if (mostrarAcciones) {
          const lines = buildActionLines(interval.acciones);
          if (lines.length > 0) {
              const txtPath = path.join(os.tmpdir(), `volleystats_card_${sessionId}_${i}.txt`);
              fs.writeFileSync(txtPath, lines.join('\n'));
              textFiles.push(txtPath);
              const rutaEscapada = txtPath.replace(/\\/g, '/').replace(/:/g, '\\:');
              vFilters.push(`drawtext=textfile='${rutaEscapada}':expansion=none:fontcolor=white:fontsize=26:line_spacing=10:box=1:boxcolor=black@0.65:boxborderw=14:x=30:y=h-th-40`);
          }
      }

      filterGraph += `[${i}:v]${vFilters.join(',')}[v${i}];\n`;

      if (hasAudio) {
          filterGraph += `[${i}:a]asetpts=PTS-STARTPTS[a${i}];\n`;
          concatInputs += `[v${i}][a${i}]`;
      } else {
          concatInputs += `[v${i}]`;
      }
  });

  const totalClips = intervals.length + (conPortada ? 1 : 0);
  filterGraph += `${concatInputs}concat=n=${totalClips}:v=1:a=${hasAudio ? 1 : 0}[outv]${hasAudio ? '[outa]' : ''}`;

  fs.writeFileSync(filterFilePath, filterGraph);

  try {
      // re-encode the segments, fixes glitching perfectly
      ffmpegArgs.push('-filter_complex_script', filterFilePath, '-map', '[outv]');
      if (hasAudio) {
          ffmpegArgs.push('-map', '[outa]');
      }
      ffmpegArgs.push('-preset', 'superfast', '-crf', String(crf), filePath);

      const totalDuration = intervals.reduce((acc, curr) => acc + (curr.end - curr.start), 0) + (conPortada ? 2.5 : 0);

      await new Promise((resolve, reject) => {
          const ffmpeg = spawn(getFfmpegPath(), ffmpegArgs);
          ffmpegPlayaActivo = ffmpeg;

          ffmpeg.stderr.on('data', (data) => {
              const str = data.toString();
              const timeMatch = str.match(/time=(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/);
              if (timeMatch) {
                  const hours = parseInt(timeMatch[1], 10);
                  const minutes = parseInt(timeMatch[2], 10);
                  const seconds = parseFloat(timeMatch[3]);
                  const currentTime = (hours * 3600) + (minutes * 60) + seconds;

                  console.log(`FFmpeg progress: ${currentTime.toFixed(2)}s / ${totalDuration.toFixed(2)}s`);
                  if (totalDuration > 0) {
                      let pct = Math.round((currentTime / totalDuration) * 100);
                      if (pct > 100) pct = 100;
                      console.log(`Calculated percentage: ${pct}%`);
                      _event.sender.send('video:progress', pct);
                  }
              }
          });

          ffmpeg.on('close', (code, signal) => {
              ffmpegPlayaActivo = null;
              if (code === 0) resolve();
              else if (signal === 'SIGKILL' || signal === 'SIGTERM') reject(new Error('CANCELADO'));
              else reject(new Error('FFmpeg exited con código ' + code));
          });
          ffmpeg.on('error', reject);
      });

      _event.sender.send('video:progress', 100);
      shell.openPath(filePath);
      return filePath;
  } catch (err) {
      ffmpegPlayaActivo = null;
      if (err.message === 'CANCELADO') {
          try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch (e) {}
          throw new Error('CANCELADO');
      }
      console.error('Error con FFmpeg:', err);
      throw new Error('Fallo al generar el vídeo. FFmpeg no pudo procesarlo.');
  } finally {
      if (fs.existsSync(filterFilePath)) {
          fs.unlinkSync(filterFilePath);
      }
      textFiles.forEach(f => {
          try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch (e) {}
      });
  }
});

// ---- PDF ----

ipcMain.handle('pdf:generate', async (_event, html, _contentHeight, opciones = {}) => {
  const win = new BrowserWindow({
    show: false,
    width: 1240,
    height: 1754,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    }
  });

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

  // esperamos que el DOM esté listo
  await new Promise(r => setTimeout(r, 600));

  const pdfData = await win.webContents.printToPDF({
    printBackground: true,
    pageSize: 'A4',
    landscape: !!opciones?.landscape,
    margins: { marginType: 'printableArea' }
  });

  win.close();

  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Guardar informe PDF',
    defaultPath: 'informe-volleystats.pdf',
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });

  if (canceled || !filePath) return null;

  const { writeFileSync } = await import('node:fs');
  writeFileSync(filePath, pdfData);
  return filePath;
});



// ---- COPIAS DE SEGURIDAD ----

ipcMain.handle('db:backup', async () => {
  const db = getDB();
  const fecha = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Guardar copia de seguridad',
    defaultPath: `volleystats_backup_${fecha}.db`,
    filters: [{ name: 'Base de datos VolleyStats', extensions: ['db'] }]
  });
  if (canceled || !filePath) return null;
  await db.backup(filePath);
  return filePath;
});

ipcMain.handle('db:restore', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Seleccionar copia de seguridad',
    filters: [{ name: 'Base de datos VolleyStats', extensions: ['db'] }],
    properties: ['openFile']
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const backupPath = result.filePaths[0];
  const db = getDB();
  const dbPath = db.name;

  // cerramos la BD actual, copiamos el backup encima y reiniciamos la app
  db.close();
  fs.copyFileSync(backupPath, dbPath);
  // limpiamos los ficheros WAL/SHM antiguos para evitar inconsistencias
  try { if (fs.existsSync(dbPath + '-wal')) fs.unlinkSync(dbPath + '-wal'); } catch (e) {}
  try { if (fs.existsSync(dbPath + '-shm')) fs.unlinkSync(dbPath + '-shm'); } catch (e) {}

  app.relaunch();
  app.exit(0);
  return true;
});

// ---- EXPORTAR ACCIONES A CSV ----

ipcMain.handle('acciones:exportCSV', async (_event, partidoId) => {
  const db = getDB();
  const partido = db.prepare('SELECT * FROM partidos WHERE id = ?').get(partidoId);
  if (!partido) throw new Error('Partido no encontrado.');

  const acciones = db.prepare('SELECT * FROM acciones WHERE partido_id = ? ORDER BY id').all(partidoId);
  if (acciones.length === 0) throw new Error('El partido no tiene acciones registradas.');

  const nombre = `${partido.jugador1_nombre}_${partido.jugador2_nombre}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Exportar acciones a CSV',
    defaultPath: `acciones_${nombre}_${partido.fecha || partidoId}.csv`,
    filters: [{ name: 'CSV', extensions: ['csv'] }]
  });
  if (canceled || !filePath) return null;

  const cols = ['id', 'set_numero', 'marcador_local', 'marcador_rival', 'jugador_nombre', 'complejo', 'tipo_accion', 'tipo_saque', 'subtipo', 'detalle', 'resultado', 'video_timestamp', 'minuto_partido', 'es_favorito', 'created_at'];
  const escape = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.join(';')];
  acciones.forEach(a => { a.minuto_partido = minutoAccion(a.video_timestamp, partido.video_inicio); });
  acciones.forEach(a => lines.push(cols.map(c => escape(a[c])).join(';')));

  fs.writeFileSync(filePath, '\ufeff' + lines.join('\n'), 'utf8');
  return filePath;
});

// ---- EXPORTAR / IMPORTAR PARTIDO COMPLETO (PC <-> PC) ----

ipcMain.handle('partidos:exportPartido', async (_event, partidoId, estadoScouting = null) => {
  const db = getDB();
  const payload = serializarPartidoPlaya(db, validId(partidoId), { estadoScouting });
  const slug = (s) => String(s || '').replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 40) || 'pareja';
  const fecha = String(payload.partido.fecha || '').slice(0, 10) || 'partido';
  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Exportar partido para continuar en otro PC',
    defaultPath: `partido_playa_${slug(payload.partido.jugador1_nombre)}_${slug(payload.partido.jugador2_nombre)}_${fecha}.json`,
    filters: [{ name: 'Partido VolleyStats (JSON)', extensions: ['json'] }]
  });
  if (canceled || !filePath) return false;
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
  return true;
});

ipcMain.handle('partidos:importPartido', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Importar partido de vóley playa',
    filters: [{ name: 'Partido VolleyStats (JSON)', extensions: ['json'] }],
    properties: ['openFile']
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  let payload = null;
  try { payload = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8')); } catch { payload = null; }
  if (!payload) throw new Error('El archivo no es un JSON válido.');
  if (!esPartidoPlayaExportado(payload)) {
    throw new Error('Ese archivo no es un partido de vóley playa exportado desde VolleyStats.');
  }

  const db = getDB();
  return db.transaction(() => importarPartidoPlaya(db, payload, {
    videoExiste: (u) => Boolean(u && fs.existsSync(u))
  }))();
});
