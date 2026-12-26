import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getFfmpegPath, infoVideo } from './ffmpeg-helper.js';
import {
  normalizarIaConfig,
  crearTransformacionPista,
  ladoEquipoEnAccion,
  esquinasEnTiempo,
  mallaPistaEnVideo,
  mallaPista6ZonasEnVideo,
  clasificarVelocidadColocacion
} from './ia-pista-geometria.js';
import { detectarAtaqueDesdeBalon, detectarSaqueDesdeBalon, trazasDeBalon } from './ia-ataques-detector.js';
import { afinarConBalon, referenciaDesdeGemini } from './ia-fusion.js';
import {
  obtenerEstadoModelo,
  obtenerEstadoEnsemble,
  descargarModeloDefecto,
  descargarEnsemble,
  cargarSesionModelo,
  detectarBalonEnFramesGris,
  combinarDeteccionesEnsemble
} from './ia-modelo-onnx.js';
import {
  GEMINI_MODELO_DEFECTO,
  SCHEMA_COLOCACION,
  SCHEMA_SAQUE,
  SCHEMA_TIEMPO,
  construirPromptAtaqueGemini,
  construirPromptColocacionGemini,
  construirPromptSaqueGemini,
  construirPromptTiempoGemini,
  analizarClipConGemini,
  parsearRespuestaGemini,
  parsearRespuestaColocacionGemini,
  parsearRespuestaSaqueGemini,
  parsearRespuestaTiempoGemini
} from './ia-gemini.js';

const CONCURRENCIA_GEMINI = 4;
const procesosActivos = new Set();
let abortActivo = null;
let canceladoGlobal = false;

async function ejecutarEnParalelo(items, concurrencia, worker) {
  let siguiente = 0;
  const n = Math.max(1, Math.min(concurrencia, items.length));
  const hilos = Array.from({ length: n }, async () => {
    while (siguiente < items.length) {
      if (canceladoGlobal || abortActivo?.signal?.aborted) return;
      const idx = siguiente++;
      await worker(items[idx], idx);
    }
  });
  await Promise.all(hilos);
}

async function obtenerMapaPistaCacheado(cacheMapas, clave, creador) {
  if (cacheMapas.has(clave)) return cacheMapas.get(clave);
  const promesa = Promise.resolve().then(creador).catch(() => null);
  cacheMapas.set(clave, promesa);
  return promesa;
}

export function cancelarAnalisisIA() {
  canceladoGlobal = true;
  if (abortActivo) {
    try { abortActivo.abort(); } catch { /* noop */ }
  }
  let matado = false;
  for (const proc of procesosActivos) {
    try { proc.kill('SIGKILL'); matado = true; } catch { /* noop */ }
  }
  procesosActivos.clear();
  return matado || Boolean(abortActivo);
}

function ejecutarFfmpegArchivo(args, salidaPath) {
  const limpiar = () => {
    try { if (fs.existsSync(salidaPath)) fs.unlinkSync(salidaPath); } catch { /* noop */ }
  };
  return new Promise((resolve, reject) => {
    const proc = spawn(getFfmpegPath(), args);
    procesosActivos.add(proc);
    let errText = '';
    proc.stderr.on('data', (chunk) => { errText += chunk.toString(); });
    proc.on('error', (err) => {
      procesosActivos.delete(proc);
      limpiar();
      reject(err);
    });
    proc.on('close', (code) => {
      procesosActivos.delete(proc);
      if (canceladoGlobal) {
        limpiar();
        resolve({ buffer: null, cancelado: true });
        return;
      }
      if (code !== 0 || !fs.existsSync(salidaPath)) {
        limpiar();
        reject(new Error(errText.trim() || 'Error al procesar vídeo con ffmpeg'));
        return;
      }
      try {
        const buffer = fs.readFileSync(salidaPath);
        limpiar();
        resolve({ buffer, cancelado: false });
      } catch (err) {
        limpiar();
        reject(err);
      }
    });
  });
}

function filtroRelojDrawtext() {
  const fuenteWin = 'C\\:/Windows/Fonts/arial.ttf';
  const fontOpt = process.platform === 'win32' && fs.existsSync('C:\\Windows\\Fonts\\arial.ttf')
    ? `fontfile='${fuenteWin}':`
    : '';
  return `drawtext=${fontOpt}text='%{eif\\:trunc(t)\\:d}.%{eif\\:mod(trunc(t*100),100)\\:d\\:2}s':x=14:y=14:fontsize=28:fontcolor=yellow:box=1:boxcolor=black@0.75:boxborderw=6`;
}

export async function extraerClipMp4Ventana(videoPath, {
  tInicio = 0,
  duracion = 5.5,
  fps = 8,
  ancho = 768,
  conReloj = true
} = {}) {
  const baseArgs = (vf) => [
    '-y',
    '-v', 'error',
    '-ss', String(Math.max(0, tInicio)),
    '-i', videoPath,
    '-t', String(Math.max(0.5, duracion)),
    '-an',
    '-vf', vf,
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-crf', '24',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart'
  ];

  const tmpPath = path.join(os.tmpdir(), `volleystats_ia_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp4`);
  if (conReloj) {
    try {
      const vfReloj = `fps=${fps},scale=${ancho}:-2,${filtroRelojDrawtext()}`;
      const res = await ejecutarFfmpegArchivo([...baseArgs(vfReloj), tmpPath], tmpPath);
      return { ...res, conReloj: true };
    } catch {
      if (canceladoGlobal) return { buffer: null, cancelado: true, conReloj: false };
    }
  }
  const vfSimple = `fps=${fps},scale=${ancho}:-2`;
  const res = await ejecutarFfmpegArchivo([...baseArgs(vfSimple), tmpPath], tmpPath);
  return { ...res, conReloj: false };
}

export function extraerFrameJpeg(videoPath, { tiempo = 0, ancho = 960 } = {}) {
  const tmpPath = path.join(os.tmpdir(), `volleystats_ia_frame_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.jpg`);
  const args = [
    '-y',
    '-v', 'error',
    '-ss', String(Math.max(0, tiempo)),
    '-i', videoPath,
    '-frames:v', '1',
    '-vf', `scale=${ancho}:-2`,
    '-q:v', '4',
    tmpPath
  ];
  return ejecutarFfmpegArchivo(args, tmpPath);
}

export function extraerFramesGrisVentana(videoPath, {
  tInicio = 0,
  duracion = 5.5,
  fps = 30,
  ancho = 512,
  alto = 288
} = {}) {
  const bytesPorFrame = ancho * alto;
  const args = [
    '-v', 'error',
    '-ss', String(Math.max(0, tInicio)),
    '-i', videoPath,
    '-t', String(Math.max(0.5, duracion)),
    '-vf', `fps=${fps},scale=${ancho}:${alto}`,
    '-pix_fmt', 'gray',
    '-f', 'rawvideo',
    'pipe:1'
  ];

  return new Promise((resolve, reject) => {
    const proc = spawn(getFfmpegPath(), args);
    procesosActivos.add(proc);
    const frames = [];
    let pendiente = Buffer.alloc(0);
    let errText = '';

    proc.stdout.on('data', (chunk) => {
      pendiente = Buffer.concat([pendiente, chunk]);
      while (pendiente.length >= bytesPorFrame) {
        const frame = Buffer.from(pendiente.subarray(0, bytesPorFrame));
        frames.push(frame);
        pendiente = pendiente.subarray(bytesPorFrame);
      }
    });

    proc.stderr.on('data', (chunk) => {
      errText += chunk.toString();
    });

    proc.on('error', (err) => {
      procesosActivos.delete(proc);
      reject(err);
    });

    proc.on('close', (code) => {
      procesosActivos.delete(proc);
      if (canceladoGlobal) {
        resolve({ frames: [], cancelado: true });
        return;
      }
      if (code !== 0 && !frames.length) {
        reject(new Error(errText.trim() || 'Error al extraer fotogramas con ffmpeg'));
        return;
      }
      resolve({ frames, cancelado: false });
    });
  });
}

export function fpsDeAnalisis(fpsVideo) {
  const fps = Number(fpsVideo) || 0;
  if (fps < 20) return 30;
  return fps <= 33 ? fps : fps / Math.round(fps / 30);
}

async function prepararModelos(motor, modelosDir, { onProgreso, signal }) {
  if (motor === 'ensemble') {
    let estado = obtenerEstadoEnsemble(modelosDir);
    if (!estado.listo) estado = await descargarEnsemble(modelosDir, { onProgreso, signal });
    return [await cargarSesionModelo(estado.rutaV4c), await cargarSesionModelo(estado.rutaGrid)];
  }
  let estado = obtenerEstadoModelo(modelosDir);
  if (!estado.listo) estado = await descargarModeloDefecto(modelosDir, { onProgreso, signal });
  return [await cargarSesionModelo(estado.ruta)];
}

export function alinearAFotograma(t, fpsVideo) {
  const fps = Number(fpsVideo) || 30;
  const k = Math.round(Math.max(0, t) * fps);
  return { tiempo: k / fps, salto: Math.max(0, (k - 0.5) / fps) };
}

async function rastrearBalon(modelos, videoPath, { tInicio, duracion, fps, fpsVideo, esSaque, signal }) {
  const { tiempo, salto } = alinearAFotograma(tInicio, fpsVideo);
  const porModelo = [];
  for (const m of modelos) {
    const ext = await extraerFramesGrisVentana(videoPath, { tInicio: salto, duracion, fps, ancho: m.ancho, alto: m.alto });
    if (ext.cancelado || signal.aborted) throw new Error('CANCELADO');
    porModelo.push(await detectarBalonEnFramesGris(ext.frames, {
      rutaModelo: m.ruta, fps, tInicio: tiempo, umbral: esSaque ? 0.30 : 0.40, signal
    }));
  }
  return porModelo.length > 1
    ? combinarDeteccionesEnsemble(porModelo[0], porModelo[1], { umbralSolo: esSaque ? 0.35 : 0.42 })
    : porModelo[0];
}

function crearTurno() {
  let ultimo = Promise.resolve();
  return (tarea) => {
    const turno = ultimo.then(tarea);
    ultimo = turno.catch(() => {});
    return turno;
  };
}

function comoColocacion(det, { umbralRapida, umbralAlta }) {
  if (!det.detectado) return { ...det, tipoResultado: 'colocacion' };
  const tiempoVuelo = det.tiempoGolpeo > 0 && det.tiempoColocacion > 0
    ? Math.round(Math.max(0, det.tiempoGolpeo - det.tiempoColocacion) * 100) / 100
    : 0;
  return {
    ...det,
    tipoResultado: 'colocacion',
    detectado: tiempoVuelo > 0.05,
    tiempoVuelo,
    velocidadColocacion: clasificarVelocidadColocacion(tiempoVuelo, { umbralRapida, umbralAlta }),
    motivo: tiempoVuelo > 0.05 ? `Vuelo ${tiempoVuelo}s` : 'No se detectó la colocación previa'
  };
}

export function analizarAtaquesVideo({ ataques, ...opciones }) {
  return analizarFuncionVideo({ ...opciones, modo: 'ataques_beta', acciones: ataques });
}

export async function analizarFuncionVideo({
  modo = 'colocacion',
  videoPath,
  acciones,
  iaConfig,
  motor = 'gemini',
  geminiConfig = null,
  equipoNombre = '',
  modelosDir,
  renderizarMapaPista = null,
  ventanaAntes = 4.5,
  ventanaDespues = 1.0,
  umbralRapida = 0.85,
  umbralAlta = 1.35,
  direccionModo = 'zonas',
  deporte = 'pista',
  onProgreso = () => {},
  onProgresoModelo = () => {}
}) {
  const cfg = normalizarIaConfig(iaConfig);
  const tfPorIndice = cfg.calibraciones.map((c) => crearTransformacionPista(c.esquinas));
  const usarGemini = motor === 'gemini';

  if (usarGemini) {
    if (!geminiConfig?.apiKey) throw new Error('Configura tu API Key de Gemini antes de analizar.');
  } else {
    if (!tfPorIndice.some(Boolean)) {
      throw new Error('Calibra las 4 esquinas de la pista antes de analizar en modo local/ensemble.');
    }
    if (!modelosDir) throw new Error('No se configuró la carpeta de modelos IA.');
  }

  canceladoGlobal = false;
  abortActivo = new AbortController();
  const signal = abortActivo.signal;
  const cancelado = () => canceladoGlobal || signal.aborted;

  try {
    let modelos = null;
    if (modelosDir) {
      try {
        modelos = await prepararModelos(motor, modelosDir, { onProgreso: onProgresoModelo, signal });
      } catch (err) {
        if (err?.message === 'CANCELADO' || cancelado()) return { resultados: [], cancelado: true };
        if (!usarGemini) throw err;
      }
    }

    const info = await infoVideo(videoPath);
    const fps = fpsDeAnalisis(info.fps);
    const relacionAspecto = info.ancho && info.alto ? info.ancho / info.alto : 16 / 9;
    const lista = Array.isArray(acciones) ? acciones : [];
    const resultados = new Array(lista.length);
    const cacheMapas = new Map();
    const enTurno = crearTurno();
    let completados = 0;

    const detectarConBalon = (dets, j, referencia) => {
      const comun = {
        HPistaAVideo: j.tf.HPistaAVideo,
        relacionAspecto,
        deporte,
        esRecepcion: j.alRecibir,
        resultadoAccion: j.alRecibir ? '+' : (j.accion.resultado || '+'),
        ...referencia
      };
      const ventana = { fps, tInicio: j.tInicio };
      return j.esSaque
        ? detectarSaqueDesdeBalon(dets, ventana, { ...comun, ladoSacador: j.ladoGolpeo })
        : detectarAtaqueDesdeBalon(dets, ventana, {
          ...comun,
          ladoEquipo: j.ladoGolpeo,
          zonaOrigenConocida: Number(j.accion.zona_origen) || 0,
          direccionModo: modo === 'ataques_beta' ? direccionModo : 'zonas'
        });
    };

    const preguntarAGemini = async (j) => {
      const { accion: a, tf, tInicio, duracion, tRef, ladoEquipo, ladoGolpeo, esRecepcion } = j;
      const conMapa = modo === 'saques' || modo === 'ataques_beta';
      const ladoMapa = modo === 'saques' ? ladoGolpeo : ladoEquipo;
      let mapaBuffer = null;
      if (conMapa && tf && typeof renderizarMapaPista === 'function') {
        mapaBuffer = await obtenerMapaPistaCacheado(cacheMapas, `${j.activa.indice}_${ladoMapa}`, async () => {
          const fr = await extraerFrameJpeg(videoPath, { tiempo: Math.max(0, tRef - 1.2), ancho: 768 });
          if (fr.cancelado || !fr.buffer?.length) return null;
          const malla = (modo === 'saques' ? mallaPista6ZonasEnVideo : mallaPistaEnVideo)(tf.HPistaAVideo, ladoMapa);
          return renderizarMapaPista(fr.buffer, malla, {
            equipoNombre: esRecepcion ? 'Rival (saque)' : (equipoNombre || 'Tu equipo')
          });
        });
      }

      const clip = await extraerClipMp4Ventana(videoPath, { tInicio, duracion, fps: 8, ancho: 768, conReloj: true });
      if (clip.cancelado || cancelado()) throw new Error('CANCELADO');

      const comunPrompt = { duracion, tRefRel: tRef - tInicio, equipoNombre, tieneReloj: Boolean(clip.conReloj) };
      const conZonas = { HPistaAVideo: tf?.HPistaAVideo || null, tieneMapaVisual: Boolean(mapaBuffer) };
      const zonaOrigenConocida = Number(a.zona_origen) || 0;
      const homografias = { HVideoAPista: tf?.HVideoAPista || null, HPistaAVideo: tf?.HPistaAVideo || null };
      const porModo = {
        tiempos: () => ({
          prompt: construirPromptTiempoGemini({ ...comunPrompt, tipoAccion: a.tipo_accion, ladoEquipo }),
          schema: SCHEMA_TIEMPO,
          leer: (raw) => parsearRespuestaTiempoGemini(raw, { tInicio, duracion })
        }),
        colocacion: () => ({
          prompt: construirPromptColocacionGemini({ ...comunPrompt, ladoEquipo, zonaOrigenConocida }),
          schema: SCHEMA_COLOCACION,
          leer: (raw) => parsearRespuestaColocacionGemini(raw, { tInicio, duracion, umbralRapida, umbralAlta })
        }),
        saques: () => ({
          prompt: construirPromptSaqueGemini({ ...comunPrompt, ...conZonas, ladoEquipo: ladoGolpeo, esRecepcion }),
          schema: SCHEMA_SAQUE,
          leer: (raw) => parsearRespuestaSaqueGemini(raw, { tInicio, duracion, ...homografias, ladoEquipo: ladoGolpeo })
        }),
        ataques_beta: () => ({
          prompt: construirPromptAtaqueGemini({
            ...comunPrompt, ...conZonas, ladoEquipo, zonaOrigenConocida, resultadoAccion: a.resultado || '+'
          }),
          leer: (raw) => parsearRespuestaGemini(raw, {
            tInicio, duracion, ...homografias, ladoEquipo, zonaOrigenConocida, resultadoAccion: a.resultado || '+', direccionModo
          })
        })
      };
      const { prompt, schema, leer } = (porModo[modo] || porModo.colocacion)();
      const raw = await analizarClipConGemini({
        clipBuffer: clip.buffer,
        mapaBuffer,
        apiKey: geminiConfig.apiKey,
        modelo: geminiConfig.modelo || GEMINI_MODELO_DEFECTO,
        fps: 4,
        prompt,
        ...(schema ? { schema } : {}),
        signal
      });
      return leer(raw);
    };

    const ajustarSalida = (det, afinado) => {
      if (modo === 'tiempos') return { ...det, tipoResultado: 'tiempo' };
      if (modo === 'colocacion' && afinado) return comoColocacion(det, { umbralRapida, umbralAlta });
      return det;
    };

    const analizarAccion = async (j) => {
      const { tInicio, duracion, esSaque, alRecibir, tRef, tf } = j;
      const balon = () => enTurno(() => rastrearBalon(modelos, videoPath, { tInicio, duracion, fps, fpsVideo: info.fps, esSaque, signal }));
      if (!usarGemini) {
        if (!tf) throw new Error('Calibración de pista no válida en este instante');
        return ajustarSalida(detectarConBalon(await balon(), j, { tReferencia: tRef }), true);
      }

      const rastreo = modelos ? balon().catch(() => null) : null;
      const gemini = await preguntarAGemini(j);
      const dets = await rastreo;
      if (cancelado()) throw new Error('CANCELADO');
      if (!dets) return gemini;
      const local = tf
        ? detectarConBalon(dets, j, referenciaDesdeGemini(gemini, { tReferencia: tRef, esRecepcion: alRecibir }))
        : null;
      const det = afinarConBalon(gemini, local, trazasDeBalon(dets, { fps, tInicio }));
      return ajustarSalida(det, Boolean(det.afinado));
    };

    await ejecutarEnParalelo(lista, usarGemini ? CONCURRENCIA_GEMINI : 1, async (a, i) => {
      if (cancelado()) return;
      const esRecepcion = a.tipo_accion === 'recepcion';
      const alRecibir = esRecepcion || a.tipo_accion === 'defensa';
      const esSaque = esRecepcion || a.tipo_accion === 'saque';
      const antes = Math.max(esSaque ? 6 : 0.5, Number(ventanaAntes) || 4.5);
      const despues = Math.max(esSaque ? 2.2 : 0.5, Number(ventanaDespues) || 1.0);
      const tRef = Math.max(0, Number(a.video_timestamp) || 0);
      const tInicio = Math.max(0, tRef - antes);
      const ladoEquipo = a.lado || ladoEquipoEnAccion(cfg, a.set_numero, a.marcador_pre_local, a.marcador_pre_rival);
      const activa = esquinasEnTiempo(cfg, tRef);
      const jugada = {
        accion: a,
        esRecepcion,
        alRecibir,
        esSaque,
        tRef,
        tInicio,
        duracion: (tRef - tInicio) + despues,
        ladoEquipo,
        ladoGolpeo: alRecibir ? (ladoEquipo === 'cerca' ? 'lejos' : 'cerca') : ladoEquipo,
        activa,
        tf: activa ? tfPorIndice[activa.indice] : null
      };

      let det;
      try {
        det = await analizarAccion(jugada);
      } catch (err) {
        if (err?.message === 'CANCELADO' || cancelado()) return;
        det = {
          detectado: false,
          motor: usarGemini ? 'gemini-api' : 'vballnet-onnx',
          confianza: 0,
          motivo: err.message || 'No se pudo analizar esta acción'
        };
      }

      const salida = {
        accionId: a.id,
        tipoAccion: a.tipo_accion,
        setNumero: Number(a.set_numero) || 1,
        ladoEquipo,
        calibracionDesde: activa?.desde ?? 0,
        ...det
      };
      resultados[i] = salida;
      completados += 1;
      onProgreso({
        actual: completados,
        total: lista.length,
        porcentaje: Math.round((completados / Math.max(1, lista.length)) * 100),
        accionId: a.id,
        resultado: salida
      });
    });

    return { resultados: resultados.filter(Boolean), cancelado: canceladoGlobal };
  } finally {
    abortActivo = null;
  }
}
