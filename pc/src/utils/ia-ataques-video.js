import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getFfmpegPath } from './ffmpeg-helper.js';
import { normalizarIaConfig, crearTransformacionPista, ladoEquipoEnAccion, esquinasEnTiempo } from './ia-pista-geometria.js';
import { detectarAtaqueDesdeBalon } from './ia-ataques-detector.js';
import {
  obtenerEstadoModelo,
  descargarModeloDefecto,
  cargarSesionModelo,
  detectarBalonEnFramesGris
} from './ia-modelo-onnx.js';
import {
  GEMINI_MODELO_DEFECTO,
  construirPromptAtaqueGemini,
  analizarClipConGemini,
  parsearRespuestaGemini
} from './ia-gemini.js';

let procesoActivo = null;
let abortActivo = null;
let canceladoGlobal = false;

export function cancelarAnalisisIA() {
  canceladoGlobal = true;
  if (abortActivo) {
    try { abortActivo.abort(); } catch { /* noop */ }
  }
  if (procesoActivo) {
    try { procesoActivo.kill('SIGKILL'); } catch { /* noop */ }
    procesoActivo = null;
    return true;
  }
  return Boolean(abortActivo);
}

export function extraerClipMp4Ventana(videoPath, {
  tInicio = 0,
  duracion = 5.5,
  fps = 10,
  ancho = 640
} = {}) {
  const tmpPath = path.join(os.tmpdir(), `volleystats_ia_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp4`);
  const args = [
    '-y',
    '-v', 'error',
    '-ss', String(Math.max(0, tInicio)),
    '-i', videoPath,
    '-t', String(Math.max(0.5, duracion)),
    '-an',
    '-vf', `fps=${fps},scale=${ancho}:-2`,
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-crf', '26',
    '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart',
    tmpPath
  ];

  const limpiar = () => {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch { /* noop */ }
  };

  return new Promise((resolve, reject) => {
    const proc = spawn(getFfmpegPath(), args);
    procesoActivo = proc;
    let errText = '';

    proc.stderr.on('data', (chunk) => {
      errText += chunk.toString();
    });

    proc.on('error', (err) => {
      if (procesoActivo === proc) procesoActivo = null;
      limpiar();
      reject(err);
    });

    proc.on('close', (code) => {
      if (procesoActivo === proc) procesoActivo = null;
      if (canceladoGlobal) {
        limpiar();
        resolve({ buffer: null, cancelado: true });
        return;
      }
      if (code !== 0 || !fs.existsSync(tmpPath)) {
        limpiar();
        reject(new Error(errText.trim() || 'Error al recortar el clip de vídeo con ffmpeg'));
        return;
      }
      try {
        const buffer = fs.readFileSync(tmpPath);
        limpiar();
        resolve({ buffer, cancelado: false });
      } catch (err) {
        limpiar();
        reject(err);
      }
    });
  });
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
    procesoActivo = proc;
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
      if (procesoActivo === proc) procesoActivo = null;
      reject(err);
    });

    proc.on('close', (code) => {
      if (procesoActivo === proc) procesoActivo = null;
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

export async function analizarAtaquesVideo({
  videoPath,
  ataques,
  iaConfig,
  motor = 'gemini',
  geminiConfig = null,
  equipoNombre = '',
  modelosDir,
  ventanaAntes = 4.5,
  ventanaDespues = 1.0,
  direccionModo = 'zonas',
  fps = 30,
  onProgreso = () => {},
  onProgresoModelo = () => {}
}) {
  const cfg = normalizarIaConfig(iaConfig);
  const tfPorIndice = cfg.calibraciones.map((c) => crearTransformacionPista(c.esquinas));
  const usarGemini = motor === 'gemini';

  if (usarGemini) {
    if (!geminiConfig?.apiKey) {
      throw new Error('Configura tu API Key de Gemini antes de analizar.');
    }
  } else {
    if (!tfPorIndice.length || !tfPorIndice.some(Boolean)) {
      throw new Error('Calibra las 4 esquinas de la pista antes de analizar en modo local.');
    }
    if (!modelosDir) {
      throw new Error('No se configuró la carpeta de modelos IA.');
    }
  }

  canceladoGlobal = false;
  abortActivo = new AbortController();
  const signal = abortActivo.signal;

  try {
    let estadoLocal = null;
    let sesionLocal = null;
    if (!usarGemini) {
      estadoLocal = obtenerEstadoModelo(modelosDir);
      if (!estadoLocal.listo) {
        try {
          estadoLocal = await descargarModeloDefecto(modelosDir, { onProgreso: onProgresoModelo, signal });
        } catch (err) {
          if (err?.message === 'CANCELADO' || canceladoGlobal) {
            return { resultados: [], cancelado: true };
          }
          throw err;
        }
      }
      sesionLocal = await cargarSesionModelo(estadoLocal.ruta);
    }

    const lista = Array.isArray(ataques) ? ataques : [];
    const resultados = [];

    for (let i = 0; i < lista.length; i++) {
      if (canceladoGlobal || signal.aborted) break;
      const a = lista[i];
      const tRef = Math.max(0, Number(a.video_timestamp) || 0);
      const tInicio = Math.max(0, tRef - Math.max(0.5, Number(ventanaAntes) || 4.5));
      const duracion = (tRef - tInicio) + Math.max(0.5, Number(ventanaDespues) || 1.0);
      const ladoEquipo = ladoEquipoEnAccion(cfg, a.set_numero, a.marcador_pre_local, a.marcador_pre_rival);
      const activa = esquinasEnTiempo(cfg, tRef);
      const tf = activa ? tfPorIndice[activa.indice] : null;

      let salida;
      try {
        if (usarGemini) {
          const clip = await extraerClipMp4Ventana(videoPath, { tInicio, duracion, fps: 10, ancho: 640 });
          if (clip.cancelado || canceladoGlobal) break;
          const prompt = construirPromptAtaqueGemini({
            ladoEquipo,
            zonaOrigenConocida: Number(a.zona_origen) || 0,
            resultadoAccion: a.resultado || '+',
            duracion,
            tRefRel: tRef - tInicio,
            equipoNombre,
            HPistaAVideo: tf?.HPistaAVideo || null
          });
          const raw = await analizarClipConGemini({
            clipBuffer: clip.buffer,
            apiKey: geminiConfig.apiKey,
            modelo: geminiConfig.modelo || GEMINI_MODELO_DEFECTO,
            fps: 5,
            prompt,
            signal
          });
          if (canceladoGlobal || signal.aborted) break;
          const det = parsearRespuestaGemini(raw, {
            tInicio,
            duracion,
            HVideoAPista: tf?.HVideoAPista || null,
            ladoEquipo,
            zonaOrigenConocida: Number(a.zona_origen) || 0,
            direccionModo
          });
          salida = {
            accionId: a.id,
            setNumero: Number(a.set_numero) || 1,
            ladoEquipo,
            calibracionDesde: activa?.desde ?? 0,
            ...det
          };
        } else {
          if (!tf) throw new Error('Calibración de pista no válida en este instante');
          const ext = await extraerFramesGrisVentana(videoPath, {
            tInicio,
            duracion,
            fps,
            ancho: sesionLocal.ancho,
            alto: sesionLocal.alto
          });
          if (ext.cancelado || canceladoGlobal) break;
          const dets = await detectarBalonEnFramesGris(ext.frames, {
            rutaModelo: estadoLocal.ruta,
            fps,
            tInicio,
            umbral: 0.40,
            signal
          });
          if (canceladoGlobal || signal.aborted) break;
          const det = detectarAtaqueDesdeBalon(dets, { fps, tInicio }, {
            HVideoAPista: tf.HVideoAPista,
            HPistaAVideo: tf.HPistaAVideo,
            ladoEquipo,
            zonaOrigenConocida: Number(a.zona_origen) || 0,
            resultadoAccion: a.resultado || '+',
            direccionModo,
            tReferencia: tRef
          });
          salida = {
            accionId: a.id,
            setNumero: Number(a.set_numero) || 1,
            ladoEquipo,
            calibracionDesde: activa.desde,
            ...det
          };
        }
      } catch (err) {
        if (err?.message === 'CANCELADO' || canceladoGlobal) break;
        salida = {
          accionId: a.id,
          setNumero: Number(a.set_numero) || 1,
          ladoEquipo,
          calibracionDesde: activa?.desde ?? 0,
          detectado: false,
          motor: usarGemini ? 'gemini-api' : 'vballnet-onnx',
          confianza: 0,
          motivo: err.message || 'No se pudo analizar este ataque'
        };
      }

      resultados.push(salida);
      onProgreso({
        actual: i + 1,
        total: lista.length,
        porcentaje: Math.round(((i + 1) / Math.max(1, lista.length)) * 100),
        accionId: a.id,
        resultado: salida
      });
    }

    return { resultados, cancelado: canceladoGlobal };
  } finally {
    abortActivo = null;
  }
}
