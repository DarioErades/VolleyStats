import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getFfmpegPath } from './ffmpeg-helper.js';
import {
  normalizarIaConfig,
  crearTransformacionPista,
  ladoEquipoEnAccion,
  esquinasEnTiempo,
  mallaPistaEnVideo,
  mallaPista6ZonasEnVideo,
  clasificarVelocidadColocacion
} from './ia-pista-geometria.js';
import { detectarAtaqueDesdeBalon, detectarSaqueDesdeBalon, filtrarOutliersBalon } from './ia-ataques-detector.js';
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
  parsearRespuestaTiempoGemini,
  fusionarTrayectoriaConBalon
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

function ejecutarFfmpegArchivo(args, salidaPath) {
  const limpiar = () => {
    try { if (fs.existsSync(salidaPath)) fs.unlinkSync(salidaPath); } catch { /* noop */ }
  };
  return new Promise((resolve, reject) => {
    const proc = spawn(getFfmpegPath(), args);
    procesoActivo = proc;
    let errText = '';
    proc.stderr.on('data', (chunk) => { errText += chunk.toString(); });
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
  fps = 12,
  ancho = 960,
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
    '-crf', '21',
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
  renderizarMapaPista = null,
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
    let estadoLocal = modelosDir ? obtenerEstadoModelo(modelosDir) : null;
    let sesionLocal = null;
    if (!usarGemini) {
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
    } else if (estadoLocal?.listo) {
      try { sesionLocal = await cargarSesionModelo(estadoLocal.ruta); } catch { sesionLocal = null; }
    }

    const lista = Array.isArray(ataques) ? ataques : [];
    const resultados = [];
    const cacheMapas = new Map();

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
          let mapaBuffer = null;
          if (tf && typeof renderizarMapaPista === 'function') {
            const claveMapa = `${activa.indice}_${ladoEquipo}`;
            if (cacheMapas.has(claveMapa)) {
              mapaBuffer = cacheMapas.get(claveMapa);
            } else {
              try {
                const fr = await extraerFrameJpeg(videoPath, { tiempo: Math.max(0, tRef - 1.2), ancho: 960 });
                if (!fr.cancelado && fr.buffer?.length) {
                  const malla = mallaPistaEnVideo(tf.HPistaAVideo, ladoEquipo);
                  mapaBuffer = await renderizarMapaPista(fr.buffer, malla, { equipoNombre: equipoNombre || 'Tu equipo' });
                  if (mapaBuffer) cacheMapas.set(claveMapa, mapaBuffer);
                }
              } catch { /* noop */ }
            }
          }

          const clip = await extraerClipMp4Ventana(videoPath, { tInicio, duracion, fps: 12, ancho: 960, conReloj: true });
          if (clip.cancelado || canceladoGlobal) break;
          const prompt = construirPromptAtaqueGemini({
            ladoEquipo,
            zonaOrigenConocida: Number(a.zona_origen) || 0,
            resultadoAccion: a.resultado || '+',
            duracion,
            tRefRel: tRef - tInicio,
            equipoNombre,
            HPistaAVideo: tf?.HPistaAVideo || null,
            tieneMapaVisual: Boolean(mapaBuffer),
            tieneReloj: Boolean(clip.conReloj)
          });
          const raw = await analizarClipConGemini({
            clipBuffer: clip.buffer,
            mapaBuffer,
            apiKey: geminiConfig.apiKey,
            modelo: geminiConfig.modelo || GEMINI_MODELO_DEFECTO,
            fps: 6,
            prompt,
            signal
          });
          if (canceladoGlobal || signal.aborted) break;
          let det = parsearRespuestaGemini(raw, {
            tInicio,
            duracion,
            HVideoAPista: tf?.HVideoAPista || null,
            HPistaAVideo: tf?.HPistaAVideo || null,
            ladoEquipo,
            zonaOrigenConocida: Number(a.zona_origen) || 0,
            resultadoAccion: a.resultado || '+',
            direccionModo
          });

          // Si VballNet local está listo, afinamos el rastro del balón a 30fps con los tiempos de Gemini
          if (det.detectado && sesionLocal && estadoLocal?.ruta && !canceladoGlobal && !signal.aborted) {
            try {
              const ext = await extraerFramesGrisVentana(videoPath, {
                tInicio,
                duracion,
                fps,
                ancho: sesionLocal.ancho,
                alto: sesionLocal.alto
              });
              if (!ext.cancelado && ext.frames?.length) {
                const detsBalon = await detectarBalonEnFramesGris(ext.frames, {
                  rutaModelo: estadoLocal.ruta,
                  fps,
                  tInicio,
                  umbral: 0.38,
                  signal
                });
                const limpios = filtrarOutliersBalon(detsBalon);
                det = fusionarTrayectoriaConBalon(det, limpios);
              }
            } catch { /* noop */ }
          }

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
  fps = 30,
  onProgreso = () => {},
  onProgresoModelo = () => {}
}) {
  if (modo === 'ataques_beta') {
    return analizarAtaquesVideo({
      videoPath,
      ataques: acciones,
      iaConfig,
      motor,
      geminiConfig,
      equipoNombre,
      modelosDir,
      renderizarMapaPista,
      ventanaAntes,
      ventanaDespues,
      direccionModo,
      fps,
      onProgreso,
      onProgresoModelo
    });
  }

  const cfg = normalizarIaConfig(iaConfig);
  const tfPorIndice = cfg.calibraciones.map((c) => crearTransformacionPista(c.esquinas));
  const usarGemini = motor === 'gemini';
  const usarEnsemble = motor === 'ensemble';

  if (usarGemini) {
    if (!geminiConfig?.apiKey) throw new Error('Configura tu API Key de Gemini antes de analizar.');
  } else {
    if (!tfPorIndice.length || !tfPorIndice.some(Boolean)) {
      throw new Error('Calibra las 4 esquinas de la pista antes de analizar en modo local/ensemble.');
    }
    if (!modelosDir) throw new Error('No se configuró la carpeta de modelos IA.');
  }

  canceladoGlobal = false;
  abortActivo = new AbortController();
  const signal = abortActivo.signal;

  try {
    let estadoLocal = modelosDir ? obtenerEstadoModelo(modelosDir) : null;
    let estadoEns = modelosDir ? obtenerEstadoEnsemble(modelosDir) : null;
    let sesionLocal = null;
    let sesionGrid = null;
    if (usarEnsemble) {
      if (!estadoEns.listo) {
        try {
          estadoEns = await descargarEnsemble(modelosDir, { onProgreso: onProgresoModelo, signal });
        } catch (err) {
          if (err?.message === 'CANCELADO' || canceladoGlobal) return { resultados: [], cancelado: true };
          throw err;
        }
      }
      sesionLocal = await cargarSesionModelo(estadoEns.rutaV4c);
      sesionGrid = await cargarSesionModelo(estadoEns.rutaGrid);
    } else if (!usarGemini) {
      if (!estadoLocal.listo) {
        try {
          estadoLocal = await descargarModeloDefecto(modelosDir, { onProgreso: onProgresoModelo, signal });
        } catch (err) {
          if (err?.message === 'CANCELADO' || canceladoGlobal) return { resultados: [], cancelado: true };
          throw err;
        }
      }
      sesionLocal = await cargarSesionModelo(estadoLocal.ruta);
    } else if (estadoLocal?.listo) {
      try { sesionLocal = await cargarSesionModelo(estadoLocal.ruta); } catch { sesionLocal = null; }
    }

    const lista = Array.isArray(acciones) ? acciones : [];
    const resultados = [];
    const cacheMapas = new Map();

    for (let i = 0; i < lista.length; i++) {
      if (canceladoGlobal || signal.aborted) break;
      const a = lista[i];
      const tRef = Math.max(0, Number(a.video_timestamp) || 0);
      const antes = modo === 'saques' ? Math.max(6.0, Number(ventanaAntes) || 4.5) : Math.max(0.5, Number(ventanaAntes) || 4.5);
      const despues = modo === 'saques' ? Math.max(2.2, Number(ventanaDespues) || 1.0) : Math.max(0.5, Number(ventanaDespues) || 1.0);
      const tInicio = Math.max(0, tRef - antes);
      const duracion = (tRef - tInicio) + despues;
      const ladoEquipo = ladoEquipoEnAccion(cfg, a.set_numero, a.marcador_pre_local, a.marcador_pre_rival);
      const activa = esquinasEnTiempo(cfg, tRef);
      const tf = activa ? tfPorIndice[activa.indice] : null;

      let salida;
      const esRecepcion = a.tipo_accion === 'recepcion';
      const ladoSacador = esRecepcion ? (ladoEquipo === 'cerca' ? 'lejos' : 'cerca') : ladoEquipo;
      try {
        if (usarGemini) {
          let mapaBuffer = null;
          if (modo === 'saques' && tf && typeof renderizarMapaPista === 'function') {
            const clave = `6z_${activa.indice}_${ladoSacador}`;
            if (cacheMapas.has(clave)) {
              mapaBuffer = cacheMapas.get(clave);
            } else {
              try {
                const fr = await extraerFrameJpeg(videoPath, { tiempo: Math.max(0, tRef - 1.2), ancho: 960 });
                if (!fr.cancelado && fr.buffer?.length) {
                  const m6 = mallaPista6ZonasEnVideo(tf.HPistaAVideo, ladoSacador);
                  mapaBuffer = await renderizarMapaPista(fr.buffer, m6, {
                    equipoNombre: esRecepcion ? 'Rival (saque)' : (equipoNombre || 'Tu equipo')
                  });
                  if (mapaBuffer) cacheMapas.set(clave, mapaBuffer);
                }
              } catch { /* noop */ }
            }
          }

          const clip = await extraerClipMp4Ventana(videoPath, { tInicio, duracion, fps: 12, ancho: 960, conReloj: true });
          if (clip.cancelado || canceladoGlobal) break;

          let det;
          if (modo === 'tiempos') {
            const prompt = construirPromptTiempoGemini({
              tipoAccion: a.tipo_accion,
              ladoEquipo,
              duracion,
              tRefRel: tRef - tInicio,
              equipoNombre,
              tieneReloj: Boolean(clip.conReloj)
            });
            const raw = await analizarClipConGemini({
              clipBuffer: clip.buffer,
              apiKey: geminiConfig.apiKey,
              modelo: geminiConfig.modelo || GEMINI_MODELO_DEFECTO,
              fps: 6,
              prompt,
              schema: SCHEMA_TIEMPO,
              signal
            });
            det = parsearRespuestaTiempoGemini(raw, { tInicio, duracion });
          } else if (modo === 'colocacion') {
            const prompt = construirPromptColocacionGemini({
              ladoEquipo,
              zonaOrigenConocida: Number(a.zona_origen) || 0,
              duracion,
              tRefRel: tRef - tInicio,
              equipoNombre,
              tieneReloj: Boolean(clip.conReloj)
            });
            const raw = await analizarClipConGemini({
              clipBuffer: clip.buffer,
              apiKey: geminiConfig.apiKey,
              modelo: geminiConfig.modelo || GEMINI_MODELO_DEFECTO,
              fps: 6,
              prompt,
              schema: SCHEMA_COLOCACION,
              signal
            });
            det = parsearRespuestaColocacionGemini(raw, { tInicio, duracion, umbralRapida, umbralAlta });
            if (det.detectado && sesionLocal && estadoLocal?.ruta && !canceladoGlobal && !signal.aborted) {
              try {
                const ext = await extraerFramesGrisVentana(videoPath, {
                  tInicio, duracion, fps, ancho: sesionLocal.ancho, alto: sesionLocal.alto
                });
                if (!ext.cancelado && ext.frames?.length) {
                  const detsBalon = await detectarBalonEnFramesGris(ext.frames, {
                    rutaModelo: estadoLocal.ruta, fps, tInicio, umbral: 0.38, signal
                  });
                  det = fusionarTrayectoriaConBalon(det, filtrarOutliersBalon(detsBalon));
                }
              } catch { /* noop */ }
            }
          } else {
            const prompt = construirPromptSaqueGemini({
              ladoEquipo: ladoSacador,
              esRecepcion,
              duracion,
              tRefRel: tRef - tInicio,
              equipoNombre,
              HPistaAVideo: tf?.HPistaAVideo || null,
              tieneMapaVisual: Boolean(mapaBuffer),
              tieneReloj: Boolean(clip.conReloj)
            });
            const raw = await analizarClipConGemini({
              clipBuffer: clip.buffer,
              mapaBuffer,
              apiKey: geminiConfig.apiKey,
              modelo: geminiConfig.modelo || GEMINI_MODELO_DEFECTO,
              fps: 6,
              prompt,
              schema: SCHEMA_SAQUE,
              signal
            });
            det = parsearRespuestaSaqueGemini(raw, {
              tInicio,
              duracion,
              HVideoAPista: tf?.HVideoAPista || null,
              HPistaAVideo: tf?.HPistaAVideo || null,
              ladoEquipo: ladoSacador
            });
            if (det.detectado && sesionLocal && estadoLocal?.ruta && !canceladoGlobal && !signal.aborted) {
              try {
                const ext = await extraerFramesGrisVentana(videoPath, {
                  tInicio, duracion, fps, ancho: sesionLocal.ancho, alto: sesionLocal.alto
                });
                if (!ext.cancelado && ext.frames?.length) {
                  const detsBalon = await detectarBalonEnFramesGris(ext.frames, {
                    rutaModelo: estadoLocal.ruta, fps, tInicio, umbral: 0.38, signal
                  });
                  det = fusionarTrayectoriaConBalon(det, filtrarOutliersBalon(detsBalon));
                }
              } catch { /* noop */ }
            }
          }

          if (canceladoGlobal || signal.aborted) break;
          salida = {
            accionId: a.id,
            tipoAccion: a.tipo_accion,
            setNumero: Number(a.set_numero) || 1,
            ladoEquipo,
            calibracionDesde: activa?.desde ?? 0,
            ...det
          };
        } else {
          if (!tf) throw new Error('Calibración de pista no válida en este instante');
          const umbralDet = modo === 'saques' ? 0.30 : 0.40;
          let dets;
          if (usarEnsemble && sesionGrid && estadoEns?.listo) {
            const extA = await extraerFramesGrisVentana(videoPath, {
              tInicio, duracion, fps, ancho: sesionLocal.ancho, alto: sesionLocal.alto
            });
            if (extA.cancelado || canceladoGlobal) break;
            const extB = await extraerFramesGrisVentana(videoPath, {
              tInicio, duracion, fps, ancho: sesionGrid.ancho, alto: sesionGrid.alto
            });
            if (extB.cancelado || canceladoGlobal) break;
            const detsA = await detectarBalonEnFramesGris(extA.frames, {
              rutaModelo: estadoEns.rutaV4c, fps, tInicio, umbral: umbralDet, signal
            });
            if (canceladoGlobal || signal.aborted) break;
            const detsB = await detectarBalonEnFramesGris(extB.frames, {
              rutaModelo: estadoEns.rutaGrid, fps, tInicio, umbral: umbralDet, signal
            });
            if (canceladoGlobal || signal.aborted) break;
            dets = combinarDeteccionesEnsemble(detsA, detsB, { umbralSolo: modo === 'saques' ? 0.35 : 0.42 });
          } else {
            const ext = await extraerFramesGrisVentana(videoPath, {
              tInicio, duracion, fps, ancho: sesionLocal.ancho, alto: sesionLocal.alto
            });
            if (ext.cancelado || canceladoGlobal) break;
            dets = await detectarBalonEnFramesGris(ext.frames, {
              rutaModelo: estadoLocal.ruta, fps, tInicio, umbral: umbralDet, signal
            });
            if (canceladoGlobal || signal.aborted) break;
          }
          let det;
          if (modo === 'saques') {
            det = detectarSaqueDesdeBalon(dets, { fps, tInicio }, {
              HVideoAPista: tf.HVideoAPista,
              HPistaAVideo: tf.HPistaAVideo,
              ladoSacador,
              esRecepcion,
              tReferencia: tRef
            });
          } else {
            const base = detectarAtaqueDesdeBalon(dets, { fps, tInicio }, {
              HVideoAPista: tf.HVideoAPista,
              HPistaAVideo: tf.HPistaAVideo,
              ladoEquipo,
              zonaOrigenConocida: Number(a.zona_origen) || 0,
              resultadoAccion: a.resultado || '+',
              direccionModo: 'zonas',
              tReferencia: tRef
            });
            det = base;
            if (modo === 'colocacion' && base.detectado) {
              const tv = (base.tiempoGolpeo > 0 && base.tiempoColocacion > 0)
                ? Math.round(Math.max(0, base.tiempoGolpeo - base.tiempoColocacion) * 100) / 100
                : 0;
              det = {
                ...base,
                tipoResultado: 'colocacion',
                detectado: tv > 0.05,
                tiempoVuelo: tv,
                velocidadColocacion: clasificarVelocidadColocacion(tv, { umbralRapida, umbralAlta }),
                motivo: tv > 0.05 ? `Vuelo ${tv}s` : 'No se detectó la colocación previa'
              };
            } else if (modo === 'tiempos') {
              det = { ...base, tipoResultado: 'tiempo' };
            }
          }
          salida = {
            accionId: a.id,
            tipoAccion: a.tipo_accion,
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
          tipoAccion: a.tipo_accion,
          setNumero: Number(a.set_numero) || 1,
          ladoEquipo,
          calibracionDesde: activa?.desde ?? 0,
          detectado: false,
          motor: usarGemini ? 'gemini-api' : 'vballnet-onnx',
          confianza: 0,
          motivo: err.message || 'No se pudo analizar esta acción'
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
