import { app, ipcMain } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDB, getDBPista } from './database.js';
import { resolverVideoPath } from './ipc-handlers.js';
import { insertarAccionPista } from './ipc-handlers-pista.js';
import { infoVideo } from './utils/ffmpeg-helper.js';
import { leerConfigGemini } from './utils/ia-gemini.js';
import { analizarVideo } from './utils/estadisticas-video-motor.js';
import { NIVELES, aAccionesPista, aAccionesPlaya, partidoDeAnalisis, planificarTramos, resultadoParaGuardar } from './utils/estadisticas-video.js';

const texto = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const carpeta = () => path.join(app.getPath('userData'), 'estadisticas-video');
const enMarcha = { id: null, control: null, analisis: null };

function ruta(id) {
  if (!/^[a-f0-9-]{36}$/.test(String(id))) throw new Error('Análisis no válido.');
  return path.join(carpeta(), `${id}.json`);
}

function leer(id) {
  if (enMarcha.id === id) return enMarcha.analisis;
  const archivo = ruta(id);
  if (!fs.existsSync(archivo)) throw new Error('Este análisis ya no existe.');
  return JSON.parse(fs.readFileSync(archivo, 'utf8'));
}

function guardar(analisis) {
  fs.mkdirSync(carpeta(), { recursive: true });
  const archivo = ruta(analisis.id);
  fs.writeFileSync(`${archivo}.tmp`, JSON.stringify(analisis));
  fs.renameSync(`${archivo}.tmp`, archivo);
}

const equipo = (e = {}) => ({
  nombre: texto(e.nombre), color: texto(e.color), equipoId: Number(e.equipoId) || null,
  jugadores: (Array.isArray(e.jugadores) ? e.jugadores : []).slice(0, 30).map((j) => ({
    nombre: texto(j.nombre), rasgo: texto(j.rasgo), dorsal: j.dorsal ?? null, posicion: texto(j.posicion),
    libero: Boolean(j.libero), id: Number(j.id) || null
  }))
});
const conEstado = (analisis) => ({ ...analisis, enMarcha: enMarcha.id === analisis.id });

ipcMain.handle('estadisticas:video', async (event, { tipo, url }) => {
  const videoPath = await resolverVideoPath({ video_tipo: tipo, video_url: texto(url, 2000) }, (p) => event.sender.send('estadisticas:descarga', p));
  const { duracion } = await infoVideo(videoPath);
  if (!duracion) throw new Error('No se puede leer este vídeo.');
  return { src: `local-video://video?path=${encodeURIComponent(videoPath)}`, duracion };
});

ipcMain.handle('estadisticas:listar', (_event, deporte) => {
  if (!fs.existsSync(carpeta())) return [];
  return fs.readdirSync(carpeta()).filter((n) => n.endsWith('.json')).flatMap((nombre) => {
    try {
      const a = leer(nombre.slice(0, -5));
      if (a.deporte !== deporte) return [];
      const { sets, puntos } = partidoDeAnalisis(a);
      return [{
        id: a.id, creado: a.creado, local: a.local.nombre, rival: a.rival.nombre, puntos: puntos.length,
        parciales: sets.map((s) => `${s.local}-${s.rival}`), enMarcha: enMarcha.id === a.id,
        hechos: a.tramos.filter((t) => t.estado === 'listo').length, tramos: a.tramos.length
      }];
    } catch { return []; }
  }).sort((a, b) => b.creado.localeCompare(a.creado));
});

ipcMain.handle('estadisticas:crear', (_event, datos = {}) => {
  const nivel = NIVELES[datos.nivel] ? datos.nivel : 'normal';
  const tramos = planificarTramos({ desde: Number(datos.desde) || 0, hasta: Number(datos.hasta) || 0, nivel });
  if (!tramos.length) throw new Error('El trozo de vídeo elegido está vacío.');
  const analisis = {
    id: crypto.randomUUID(), creado: new Date().toISOString(), deporte: datos.deporte === 'playa' ? 'playa' : 'pista', nivel,
    video: { tipo: datos.video?.tipo === 'youtube' ? 'youtube' : 'local', url: texto(datos.video?.url, 2000) },
    local: equipo(datos.local), rival: equipo(datos.rival), tramos, ediciones: {}, extra: [], tokens: 0, partidoId: null
  };
  guardar(analisis);
  return analisis.id;
});

ipcMain.handle('estadisticas:leer', (_event, id) => conEstado(leer(id)));

ipcMain.handle('estadisticas:analizar', async (event, id) => {
  if (enMarcha.id) throw new Error('Ya hay un análisis en marcha. Espera a que acabe o páralo.');
  const { apiKey, modelo } = leerConfigGemini(app.getPath('userData'));
  if (!apiKey) throw new Error('Falta la clave de Gemini.');
  const analisis = leer(id);
  Object.assign(enMarcha, { id, analisis, control: new AbortController() });
  const avisar = () => { if (!event.sender.isDestroyed()) event.sender.send('estadisticas:progreso', conEstado(analisis)); };
  avisar();
  try {
    const videoPath = await resolverVideoPath({ video_tipo: analisis.video.tipo, video_url: analisis.video.url }, (p) => event.sender.send('estadisticas:descarga', p));
    await analizarVideo({
      analisis, videoPath, apiKey, modelo, signal: enMarcha.control.signal,
      onCambio: () => { guardar(analisis); avisar(); }
    });
    return { parado: enMarcha.control.signal.aborted };
  } catch (err) {
    if (err.cuotaDiaria) throw new Error('Se han acabado las peticiones de hoy de tu clave de Gemini. Lo hecho está guardado: pulsa «Seguir» mañana.');
    throw err;
  } finally {
    guardar(analisis);
    Object.assign(enMarcha, { id: null, analisis: null, control: null });
    avisar();
  }
});

ipcMain.handle('estadisticas:parar', () => { enMarcha.control?.abort(); });

ipcMain.handle('estadisticas:editar', (_event, id, { ediciones, extra }) => {
  if (enMarcha.id === id) throw new Error('Espera a que acabe el análisis para corregir puntos.');
  const analisis = { ...leer(id), ediciones: ediciones || {}, extra: Array.isArray(extra) ? extra : [] };
  guardar(analisis);
  return conEstado(analisis);
});

ipcMain.handle('estadisticas:eliminar', (_event, id) => {
  if (enMarcha.id === id) throw new Error('Para el análisis antes de borrarlo.');
  fs.rmSync(ruta(id), { force: true });
});

function insertar(db, tabla, datos) {
  const campos = Object.keys(datos);
  return db.prepare(`INSERT INTO ${tabla} (${campos.join(', ')}) VALUES (${campos.map((c) => `@${c}`).join(', ')})`).run(datos).lastInsertRowid;
}

const fechaLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

function guardarEnPista(analisis, partido) {
  const db = getDBPista();
  const { local, rival, video } = analisis;
  return db.transaction(() => {
    const partidoId = insertar(db, 'partidos_pista', {
      fecha: fechaLocal(), equipo_id: local.equipoId, equipo_nombre: local.nombre, rival_nombre: rival.nombre,
      video_tipo: video.tipo, video_url: video.url, ...resultadoParaGuardar(partido, 'pista'),
      resultado_parciales: partido.sets.map((s) => `${s.local}-${s.rival}`).join(', '),
      notas: 'Estadísticas sacadas del vídeo con IA', modo_scouting: 'avanzado'
    });
    const acciones = aAccionesPista(partido);
    const plantilla = new Map(local.jugadores.filter((j) => j.dorsal !== null).map((j) => [Number(j.dorsal), j]));
    acciones.forEach(({ dorsal, tipo_accion: tipo }) => {
      if (!plantilla.has(dorsal) && !['fin_set', 'rival', 'error_general'].includes(tipo)) plantilla.set(dorsal, { nombre: dorsal ? '' : 'Sin identificar' });
    });
    plantilla.forEach((j, dorsal) => insertar(db, 'roster_partido', {
      partido_id: partidoId, dorsal, nombre: j.nombre, posicion: j.posicion || '', es_libero: j.libero ? 1 : 0, jugador_pista_id: j.id || null
    }));
    acciones.forEach((a) => insertarAccionPista(db, { ...a, partido_id: partidoId }));
    return partidoId;
  })();
}

function guardarEnPlaya(analisis, partido) {
  const db = getDB();
  const { local, rival, video } = analisis;
  const nombres = [0, 1].map((i) => local.jugadores[i]?.nombre || `Jugador ${i + 1}`);
  return db.transaction(() => {
    const partidoId = insertar(db, 'partidos', {
      fecha: fechaLocal(), jugador1_nombre: nombres[0], jugador2_nombre: nombres[1], video_tipo: video.tipo, video_url: video.url,
      ...resultadoParaGuardar(partido, 'playa'), notas: `Pareja: ${local.nombre} vs ${rival.nombre}\nEstadísticas sacadas del vídeo con IA`
    });
    aAccionesPlaya(partido, nombres).forEach((a) => insertar(db, 'acciones', { ...a, partido_id: partidoId }));
    return partidoId;
  })();
}

ipcMain.handle('estadisticas:guardarPartido', (_event, id) => {
  if (enMarcha.id === id) throw new Error('Espera a que acabe el análisis.');
  const analisis = leer(id);
  const partido = partidoDeAnalisis(analisis);
  if (!partido.puntos.length) throw new Error('No hay puntos que guardar.');
  analisis.partidoId = (analisis.deporte === 'playa' ? guardarEnPlaya : guardarEnPista)(analisis, partido);
  guardar(analisis);
  return analisis.partidoId;
});
