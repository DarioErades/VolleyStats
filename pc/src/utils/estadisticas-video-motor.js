import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getFfmpegPath, infoVideo } from './ffmpeg-helper.js';
import { llamarGenerateContent, extraerJsonDeRespuesta } from './ia-gemini.js';
import { ESQUEMA_TRAMO, NIVELES, construirPromptTramo, esGemini2, leerRespuestaTramo, ventanaTramo } from './estadisticas-video.js';

const CONCURRENCIA = 2;
const BYTES_MAXIMOS = 13 * 1024 * 1024;
const FRANJA = 44;
const DURACION_MINIMA = 40;

const fuenteReloj = () => {
  const arial = 'C:\\Windows\\Fonts\\arial.ttf';
  return process.platform === 'win32' && fs.existsSync(arial) ? "fontfile='C\\:/Windows/Fonts/arial.ttf':" : '';
};

function ejecutarFfmpeg(args, signal) {
  return new Promise((resolve, reject) => {
    const proceso = spawn(getFfmpegPath(), args, { signal, killSignal: 'SIGKILL' });
    let error = '';
    proceso.stderr.on('data', (d) => { error += d; });
    proceso.on('error', (err) => reject(signal?.aborted ? new Error('CANCELADO') : err));
    proceso.on('close', (codigo) => (codigo === 0 ? resolve() : reject(new Error(signal?.aborted ? 'CANCELADO' : error.trim() || 'No se pudo cortar el vídeo'))));
  });
}

export async function cortarTramo(videoPath, { inicio, duracion, fps, signal }) {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'volleystats-tramo-'));
  const salida = path.join(carpeta, 'tramo.mp4');
  const kbps = Math.min(900, Math.floor((BYTES_MAXIMOS * 8) / duracion / 1000) - 40);
  const escala = `fps=${fps},scale=768:-2`;
  const reloj = `pad=iw:ih+${FRANJA}:0:${FRANJA}:black,drawtext=${fuenteReloj()}text='%{eif\\:trunc(t)\\:d}.%{eif\\:mod(trunc(t*10),10)\\:d}':x=14:y=8:fontsize=30:fontcolor=yellow`;
  const args = (filtro) => [
    '-y', '-v', 'error', '-ss', String(inicio), '-t', String(duracion), '-i', videoPath,
    '-map', '0:v:0', '-map', '0:a:0?', '-vf', filtro,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`, '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-ac', '1', '-b:a', '32k', '-movflags', '+faststart', salida
  ];
  try {
    let conReloj = true;
    try {
      await ejecutarFfmpeg(args(`${escala},${reloj}`), signal);
    } catch (err) {
      if (err.message === 'CANCELADO') throw err;
      conReloj = false;
      await ejecutarFfmpeg(args(escala), signal);
    }
    return { buffer: fs.readFileSync(salida), conReloj };
  } finally {
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
}

export function cuerpoPeticion({ clip, prompt, modelo, nivel }) {
  const { fps, resolucion } = NIVELES[nivel];
  const generationConfig = {
    responseMimeType: 'application/json',
    responseSchema: ESQUEMA_TRAMO,
    mediaResolution: resolucion === 'alta' ? 'MEDIA_RESOLUTION_HIGH' : 'MEDIA_RESOLUTION_LOW'
  };
  if (esGemini2(modelo)) generationConfig.temperature = 0.1;
  else generationConfig.thinkingConfig = { thinkingLevel: 'medium' };
  return {
    contents: [{ parts: [{ inlineData: { mimeType: 'video/mp4', data: clip.toString('base64') }, videoMetadata: { fps } }, { text: prompt }] }],
    generationConfig
  };
}

async function preguntar({ cuerpo, apiKey, modelo, signal }) {
  const opciones = { apiKey, modelo, signal, maxIntentos: 6 };
  try {
    return await llamarGenerateContent({ ...opciones, body: cuerpo });
  } catch (err) {
    if (err.status !== 400 || !/thinking|media_?resolution/i.test(err.message)) throw err;
    const { thinkingConfig, mediaResolution, ...basica } = cuerpo.generationConfig;
    return llamarGenerateContent({ ...opciones, body: { ...cuerpo, generationConfig: basica } });
  }
}

async function analizarVentana({ videoPath, ventana, analisis, apiKey, modelo, signal }) {
  const { inicio, duracion } = ventana;
  const { buffer, conReloj } = await cortarTramo(videoPath, { ...ventana, fps: NIVELES[analisis.nivel].fps, signal });
  const prompt = construirPromptTramo({ ...analisis, duracion, conReloj });
  const respuesta = await preguntar({ cuerpo: cuerpoPeticion({ clip: buffer, prompt, modelo, nivel: analisis.nivel }), apiKey, modelo, signal });
  const candidato = respuesta?.candidates?.[0];
  const tokens = Number(respuesta?.usageMetadata?.totalTokenCount) || 0;
  const cortada = candidato?.finishReason === 'MAX_TOKENS';
  if (!cortada) {
    try {
      return { ...leerRespuestaTramo(extraerJsonDeRespuesta(respuesta), { inicio, duracion, deporte: analisis.deporte }), tokens };
    } catch {
      throw new Error(candidato?.finishReason && candidato.finishReason !== 'STOP'
        ? `Gemini no ha querido analizar este tramo (${candidato.finishReason})` : 'Gemini ha devuelto una respuesta que no se entiende');
    }
  }
  if (duracion < DURACION_MINIMA * 2) throw new Error('La respuesta de Gemini era demasiado larga');
  return { cortada, tokens };
}

// Si la respuesta no cabe, el tramo se parte en dos y se vuelve a preguntar.
async function analizarTramo({ tramo, limite, ...resto }) {
  const r = await analizarVentana({ ...resto, ventana: ventanaTramo(tramo, limite) });
  if (!r.cortada) return { trozos: [{ ...tramo, estado: 'listo', puntos: r.puntos, finesDeSet: r.finesDeSet }], tokens: r.tokens };
  const mitad = Math.round((tramo.desde + tramo.hasta) / 2);
  const trozos = [];
  let { tokens } = r;
  for (const parte of [{ ...tramo, hasta: mitad }, { ...tramo, desde: mitad }]) {
    const sub = await analizarTramo({ ...resto, tramo: parte, limite });
    trozos.push(...sub.trozos);
    tokens += sub.tokens;
  }
  return { trozos, tokens };
}

const ERRORES_QUE_PARAN = (err) => err.cuotaDiaria || [400, 401, 403, 404, 429].includes(err.status);

// Analiza los tramos que faltan. Cada uno se guarda al acabar, así que se puede parar y seguir otro día.
export async function analizarVideo({ analisis, videoPath, apiKey, modelo, signal, onCambio = () => {} }) {
  const { duracion: limite } = await infoVideo(videoPath);
  const pendientes = analisis.tramos.filter((t) => t.estado !== 'listo');
  let parada = null;

  const trabajar = async () => {
    while (pendientes.length && !parada && !signal?.aborted) {
      const tramo = pendientes.shift();
      try {
        const { trozos, tokens } = await analizarTramo({ tramo, limite: limite || undefined, analisis, videoPath, apiKey, modelo, signal });
        analisis.tramos.splice(analisis.tramos.indexOf(tramo), 1, ...trozos.map(({ error, ...t }) => t));
        analisis.tokens = (analisis.tokens || 0) + tokens;
      } catch (err) {
        if (err.message === 'CANCELADO' || signal?.aborted) return;
        if (ERRORES_QUE_PARAN(err)) parada ||= err;
        else Object.assign(tramo, { estado: 'error', error: err.message });
      }
      onCambio();
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCIA }, trabajar));
  if (parada) throw parada;
}
