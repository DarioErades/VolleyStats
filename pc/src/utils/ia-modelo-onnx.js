import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

export const MODELO_DEFECTO = {
  id: 'vballnet-v4c',
  nombre: 'VballNetV4c',
  archivo: 'VballNetV4c_seq9_grayscale_20260908_213829.onnx',
  url: 'https://raw.githubusercontent.com/asigatchov/fast-volleyball-tracking-inference/master/models/VballNetV4c_seq9_grayscale_20260908_213829.onnx',
  tamanoAproxBytes: 987155,
  seq: 9,
  ancho: 512,
  alto: 288
};

export const MODELO_GRID_V3 = {
  id: 'vballnet-gridv3',
  nombre: 'VballNetGridV3',
  archivo: 'VballNetGridV3_seq9_grayscale_20260908_225156.onnx',
  url: 'https://raw.githubusercontent.com/asigatchov/fast-volleyball-tracking-inference/master/models/VballNetGridV3_seq9_grayscale_20260908_225156.onnx',
  tamanoAproxBytes: 4720178,
  seq: 9,
  ancho: 1024,
  alto: 576
};

const CONFIG_FILE = 'modelo-config.json';
const MIN_ONNX_BYTES = 200000;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

const sesionesCache = new Map();

function leerConfigModelo(modelosDir) {
  try {
    const raw = fs.readFileSync(path.join(modelosDir, CONFIG_FILE), 'utf8');
    const obj = JSON.parse(raw);
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}

export function obtenerEstadoModelo(modelosDir) {
  const dir = String(modelosDir || '');
  const cfg = dir ? leerConfigModelo(dir) : null;
  if (cfg?.ruta && fs.existsSync(cfg.ruta)) {
    const stat = fs.statSync(cfg.ruta);
    return {
      listo: stat.size >= MIN_ONNX_BYTES,
      nombre: cfg.nombre || path.basename(cfg.ruta, '.onnx'),
      ruta: cfg.ruta,
      tamanoBytes: stat.size,
      esPersonalizado: true,
      tamanoAproxBytes: MODELO_DEFECTO.tamanoAproxBytes
    };
  }
  const rutaDef = dir ? path.join(dir, MODELO_DEFECTO.archivo) : '';
  if (rutaDef && fs.existsSync(rutaDef)) {
    const stat = fs.statSync(rutaDef);
    if (stat.size >= MIN_ONNX_BYTES) {
      return {
        listo: true,
        nombre: MODELO_DEFECTO.nombre,
        ruta: rutaDef,
        tamanoBytes: stat.size,
        esPersonalizado: false,
        tamanoAproxBytes: MODELO_DEFECTO.tamanoAproxBytes
      };
    }
  }
  return {
    listo: false,
    nombre: MODELO_DEFECTO.nombre,
    ruta: rutaDef,
    tamanoBytes: 0,
    esPersonalizado: false,
    tamanoAproxBytes: MODELO_DEFECTO.tamanoAproxBytes
  };
}

export function guardarModeloPersonalizado(modelosDir, rutaOrigen) {
  const src = String(rutaOrigen || '').trim();
  if (!src || !src.toLowerCase().endsWith('.onnx')) {
    throw new Error('Selecciona un archivo .onnx válido.');
  }
  if (!fs.existsSync(src)) {
    throw new Error('El archivo .onnx seleccionado no existe.');
  }
  const stat = fs.statSync(src);
  if (stat.size < MIN_ONNX_BYTES) {
    throw new Error('El archivo .onnx seleccionado parece vacío o incompleto.');
  }
  fs.mkdirSync(modelosDir, { recursive: true });
  const nombreArchivo = path.basename(src);
  const destino = path.join(modelosDir, nombreArchivo);
  if (path.resolve(src) !== path.resolve(destino)) {
    fs.copyFileSync(src, destino);
  }
  const cfg = {
    nombre: path.basename(src, '.onnx'),
    ruta: destino
  };
  fs.writeFileSync(path.join(modelosDir, CONFIG_FILE), JSON.stringify(cfg, null, 2), 'utf8');
  return obtenerEstadoModelo(modelosDir);
}

export function restablecerModeloDefecto(modelosDir) {
  const cfgPath = path.join(modelosDir, CONFIG_FILE);
  if (fs.existsSync(cfgPath)) {
    try { fs.unlinkSync(cfgPath); } catch { /* noop */ }
  }
  return obtenerEstadoModelo(modelosDir);
}

async function descargarArchivoOnnx(url, destino, tamanoAprox, { onProgreso = () => {}, signal } = {}) {
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const tmpPath = `${destino}.tmp`;
  const limpiarTmp = () => {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch { /* noop */ }
  };

  try {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`No se pudo descargar el modelo (HTTP ${res.status}).`);
    }
    const total = Number(res.headers.get('content-length')) || tamanoAprox;
    const reader = res.body?.getReader();
    if (!reader) {
      const buf = Buffer.from(await res.arrayBuffer());
      fs.writeFileSync(tmpPath, buf);
      onProgreso({ porcentaje: 100, descargados: buf.length, total: buf.length });
    } else {
      const fd = fs.openSync(tmpPath, 'w');
      let descargados = 0;
      try {
        while (true) {
          if (signal?.aborted) throw new Error('CANCELADO');
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength) {
            fs.writeSync(fd, value);
            descargados += value.byteLength;
            onProgreso({
              porcentaje: Math.min(99, Math.round((descargados / Math.max(1, total)) * 100)),
              descargados,
              total
            });
          }
        }
      } finally {
        fs.closeSync(fd);
      }
    }

    const stat = fs.statSync(tmpPath);
    if (stat.size < MIN_ONNX_BYTES) {
      throw new Error('El modelo descargado está incompleto.');
    }
    const fdCheck = fs.openSync(tmpPath, 'r');
    const cabecera = Buffer.alloc(16);
    fs.readSync(fdCheck, cabecera, 0, 16, 0);
    fs.closeSync(fdCheck);
    if (cabecera.toString('utf8').trimStart().startsWith('<')) {
      throw new Error('La descarga devolvió HTML en lugar del modelo ONNX.');
    }

    fs.renameSync(tmpPath, destino);
    onProgreso({ porcentaje: 100, descargados: stat.size, total: stat.size });
    return destino;
  } catch (err) {
    limpiarTmp();
    if (err?.name === 'AbortError' || err?.message === 'CANCELADO') {
      throw new Error('CANCELADO');
    }
    throw err;
  }
}

export async function descargarModeloDefecto(modelosDir, { onProgreso = () => {}, signal } = {}) {
  const destino = path.join(modelosDir, MODELO_DEFECTO.archivo);
  await descargarArchivoOnnx(MODELO_DEFECTO.url, destino, MODELO_DEFECTO.tamanoAproxBytes, { onProgreso, signal });
  return obtenerEstadoModelo(modelosDir);
}

export function obtenerEstadoEnsemble(modelosDir) {
  const rutaV4c = modelosDir ? path.join(modelosDir, MODELO_DEFECTO.archivo) : '';
  const rutaGrid = modelosDir ? path.join(modelosDir, MODELO_GRID_V3.archivo) : '';
  const okV4c = Boolean(rutaV4c && fs.existsSync(rutaV4c) && fs.statSync(rutaV4c).size >= MIN_ONNX_BYTES);
  const okGrid = Boolean(rutaGrid && fs.existsSync(rutaGrid) && fs.statSync(rutaGrid).size >= MIN_ONNX_BYTES);
  return {
    listo: okV4c && okGrid,
    okV4c,
    okGrid,
    rutaV4c,
    rutaGrid,
    tamanoAproxBytes: MODELO_DEFECTO.tamanoAproxBytes + MODELO_GRID_V3.tamanoAproxBytes
  };
}

export async function descargarEnsemble(modelosDir, { onProgreso = () => {}, signal } = {}) {
  const est = obtenerEstadoEnsemble(modelosDir);
  if (!est.okV4c) {
    await descargarArchivoOnnx(MODELO_DEFECTO.url, est.rutaV4c, MODELO_DEFECTO.tamanoAproxBytes, {
      onProgreso: (p) => onProgreso({ porcentaje: Math.round((p.porcentaje || 0) * 0.2), texto: 'VballNetV4c' }),
      signal
    });
  }
  if (!est.okGrid) {
    await descargarArchivoOnnx(MODELO_GRID_V3.url, est.rutaGrid, MODELO_GRID_V3.tamanoAproxBytes, {
      onProgreso: (p) => onProgreso({ porcentaje: 20 + Math.round((p.porcentaje || 0) * 0.8), texto: 'VballNetGridV3' }),
      signal
    });
  }
  onProgreso({ porcentaje: 100, texto: 'Ensemble listo' });
  return obtenerEstadoEnsemble(modelosDir);
}

const candidatosDe = (det) => (det?.visible ? [det, ...(det.otros || [])] : []);

export function combinarDeteccionesEnsemble(detsA, detsB, { distConsenso = 0.038, umbralSolo = 0.42 } = {}) {
  const n = Math.max(Array.isArray(detsA) ? detsA.length : 0, Array.isArray(detsB) ? detsB.length : 0);
  const salida = [];
  for (let i = 0; i < n; i++) {
    const a = detsA?.[i];
    const b = detsB?.[i];
    const frame = a?.frame ?? b?.frame ?? i;
    const t = Number.isFinite(a?.t) ? a.t : (Number.isFinite(b?.t) ? b.t : 0);
    const deB = candidatosDe(b);
    const juntos = [];

    for (const p of candidatosDe(a)) {
      const k = deB.findIndex((q) => Math.hypot(p.u - q.u, p.v - q.v) <= distConsenso);
      if (k < 0) {
        juntos.push({ u: p.u, v: p.v, score: p.score, radioNorm: p.radioNorm || 0, consenso: false });
        continue;
      }
      const [q] = deB.splice(k, 1);
      const wA = Math.max(0.1, p.score || 0.5);
      const wB = Math.max(0.1, q.score || 0.5);
      juntos.push({
        u: (p.u * wA + q.u * wB) / (wA + wB),
        v: (p.v * wA + q.v * wB) / (wA + wB),
        score: Math.min(0.99, Math.max(p.score, q.score) + 0.18),
        radioNorm: p.radioNorm || q.radioNorm || 0,
        consenso: true
      });
    }
    for (const q of deB) juntos.push({ u: q.u, v: q.v, score: q.score, radioNorm: q.radioNorm || 0, consenso: false });

    const [mejor, ...otros] = juntos
      .filter((c) => c.consenso || c.score >= umbralSolo)
      .map((c) => (c.consenso ? c : { ...c, score: c.score * 0.9 }))
      .sort((x, y) => (y.consenso - x.consenso) || (y.score - x.score));
    salida.push(mejor
      ? { frame, t, visible: true, ...mejor, otros }
      : { frame, t, visible: false, u: 0, v: 0, score: Math.max(a?.score || 0, b?.score || 0), radioNorm: 0, consenso: false });
  }
  return salida;
}

const MAX_CANDIDATOS = 3;
const UMBRAL_SECUNDARIO = 0.4;

function buscarPicos(data, offset, ancho, alto, umbral, radio) {
  const picos = [];
  let maximo = 0;
  for (let y = 0; y < alto; y++) {
    const fila = offset + y * ancho;
    for (let x = 0; x < ancho; x++) {
      const val = data[fila + x];
      if (val > maximo) maximo = val;
      if (val < umbral) continue;
      const cerca = picos.findIndex((p) => Math.abs(p.x - x) <= radio && Math.abs(p.y - y) <= radio);
      if (cerca < 0) picos.push({ x, y, val });
      else if (val > picos[cerca].val) picos[cerca] = { x, y, val };
    }
  }
  picos.sort((a, b) => b.val - a.val);
  const separados = [];
  for (const p of picos) {
    if (separados.length === MAX_CANDIDATOS) break;
    if (separados.every((q) => Math.abs(p.x - q.x) > radio || Math.abs(p.y - q.y) > radio)) separados.push(p);
  }
  return { picos: separados, maximo };
}

function centrarPico(data, offset, ancho, alto, pico, umbral) {
  const corte = Math.max(umbral * 0.6, pico.val * 0.5);
  let sumW = 0;
  let sumX = 0;
  let sumY = 0;
  for (let y = Math.max(0, pico.y - 7); y <= Math.min(alto - 1, pico.y + 7); y++) {
    for (let x = Math.max(0, pico.x - 7); x <= Math.min(ancho - 1, pico.x + 7); x++) {
      const val = data[offset + y * ancho + x];
      if (val < corte) continue;
      sumW += val;
      sumX += x * val;
      sumY += y * val;
    }
  }
  return sumW > 0 ? { cx: sumX / sumW, cy: sumY / sumW } : { cx: pico.x, cy: pico.y };
}

function comoDeteccion(candidatos, maximo) {
  const [mejor, ...otros] = candidatos;
  return mejor
    ? { visible: true, ...mejor, otros: otros.filter((o) => o.score >= UMBRAL_SECUNDARIO) }
    : { visible: false, u: 0, v: 0, score: maximo, radioNorm: 0 };
}

export function decodificarSalidaVballNet(data, dims, {
  seq = MODELO_DEFECTO.seq,
  umbral = 0.40
} = {}) {
  const d = Array.isArray(dims) ? dims.map(Number) : [];
  if (d.length !== 4) {
    throw new Error(`Formato de salida ONNX no soportado: [${d.join(', ')}]`);
  }
  const [, canales, outH, outW] = d;
  const area = outH * outW;
  const salida = [];

  // modelos grid tipo VballNetGridV3: [1, seq*(3|4), gridRows, gridCols]
  if (outH <= 64 && outW <= 96) {
    const planes = Math.round(canales / Math.max(1, seq));
    for (let f = 0; f < seq; f++) {
      const base = f * planes * area;
      const { picos, maximo } = buscarPicos(data, base, outW, outH, umbral, 1);
      salida.push(comoDeteccion(picos.map(({ x, y, val }) => {
        const idx = y * outW + x;
        return {
          u: clamp((x + data[base + area + idx]) / outW, 0, 1),
          v: clamp((y + data[base + 2 * area + idx]) / outH, 0, 1),
          score: clamp(val, 0, 1),
          radioNorm: planes >= 4 ? clamp(data[base + 3 * area + idx], 0, 0.25) : 0
        };
      }), maximo));
    }
    return salida;
  }

  // modelos heatmap tipo VballNetV4c: [1, seq o seq*2, alto, ancho]
  const planes = canales === seq * 2 ? 2 : 1;
  const seqReal = Math.min(seq, Math.floor(canales / planes));
  for (let f = 0; f < seqReal; f++) {
    const offset = f * area;
    const { picos, maximo } = buscarPicos(data, offset, outW, outH, umbral, 8);
    salida.push(comoDeteccion(picos.map((pico) => {
      const { cx, cy } = centrarPico(data, offset, outW, outH, pico, umbral);
      const rOff = (seqReal + f) * area + Math.round(cy) * outW + Math.round(cx);
      return {
        u: clamp((cx + 0.5) / outW, 0, 1),
        v: clamp((cy + 0.5) / outH, 0, 1),
        score: clamp(pico.val, 0, 1),
        radioNorm: planes === 2 ? clamp(Number(data[rOff]) || 0, 0, 0.25) : 0
      };
    }), maximo));
  }
  return salida;
}

function leerDimension(dim, fallback) {
  return Number.isInteger(dim) && dim > 0 ? dim : fallback;
}

export async function cargarSesionModelo(rutaModelo) {
  if (!rutaModelo || !fs.existsSync(rutaModelo)) {
    throw new Error('Modelo ONNX no encontrado.');
  }
  if (sesionesCache.has(rutaModelo)) {
    return sesionesCache.get(rutaModelo);
  }

  const req = createRequire(import.meta.url);
  const mod = req('onnxruntime-node');
  const ort = mod.default?.InferenceSession ? mod.default : mod;
  const session = await ort.InferenceSession.create(rutaModelo, {
    executionProviders: ['cpu'],
    graphOptimizationLevel: 'all'
  });

  const inputName = session.inputNames[0];
  const outputName = session.outputNames[0];
  const metaMap = session.inputMetadata;
  const inputMeta = Array.isArray(metaMap) ? metaMap[0] : (metaMap?.[inputName] || Object.values(metaMap || {})[0]);
  const dims = Array.isArray(inputMeta?.shape)
    ? inputMeta.shape
    : (Array.isArray(inputMeta?.dimensions) ? inputMeta.dimensions : []);
  const esGrid = /grid/i.test(path.basename(rutaModelo));
  const seq = leerDimension(dims[1], MODELO_DEFECTO.seq);
  const alto = leerDimension(dims[2], esGrid ? MODELO_GRID_V3.alto : MODELO_DEFECTO.alto);
  const ancho = leerDimension(dims[3], esGrid ? MODELO_GRID_V3.ancho : MODELO_DEFECTO.ancho);

  const ctx = { ruta: rutaModelo, ort, session, inputName, outputName, seq, alto, ancho };
  sesionesCache.set(rutaModelo, ctx);
  return ctx;
}

export async function liberarSesionModelo() {
  const prevs = [...sesionesCache.values()];
  sesionesCache.clear();
  for (const ctx of prevs) {
    if (typeof ctx.session?.release === 'function') {
      try { await ctx.session.release(); } catch { /* noop */ }
    }
  }
}

export async function detectarBalonEnFramesGris(framesGris, {
  rutaModelo,
  fps = 30,
  tInicio = 0,
  umbral = 0.40,
  signal
} = {}) {
  const n = Array.isArray(framesGris) ? framesGris.length : 0;
  if (!n) return [];
  const ctx = await cargarSesionModelo(rutaModelo);
  const { ort, session, inputName, outputName, seq, alto, ancho } = ctx;
  const tamFrame = ancho * alto;
  const dt = 1 / Math.max(1, fps);

  const inicios = [];
  if (n <= seq) {
    inicios.push(0);
  } else {
    const stride = Math.max(1, seq - 2);
    for (let s = 0; s + seq <= n; s += stride) {
      inicios.push(s);
    }
    if (inicios[inicios.length - 1] !== n - seq) {
      inicios.push(n - seq);
    }
  }

  const resultados = new Array(n).fill(null);
  const margenMejor = new Array(n).fill(-1);
  const inputData = new Float32Array(seq * tamFrame);

  for (const inicio of inicios) {
    if (signal?.aborted) throw new Error('CANCELADO');
    for (let f = 0; f < seq; f++) {
      const idxFrame = Math.min(n - 1, inicio + f);
      const buf = framesGris[idxFrame];
      const off = f * tamFrame;
      const lim = Math.min(tamFrame, buf.length);
      for (let i = 0; i < lim; i++) {
        inputData[off + i] = buf[i] / 255;
      }
      if (lim < tamFrame) inputData.fill(0, off + lim, off + tamFrame);
    }

    const tensor = new ort.Tensor('float32', inputData, [1, seq, alto, ancho]);
    const outMap = await session.run({ [inputName]: tensor });
    const outTensor = outMap[outputName];
    const preds = decodificarSalidaVballNet(outTensor.data, outTensor.dims, {
      seq,
      umbral
    });

    for (let f = 0; f < preds.length; f++) {
      const frameIdx = inicio + f;
      if (frameIdx >= n) continue;
      const distBorde = Math.min(f, seq - 1 - f);
      const prev = resultados[frameIdx];
      const cand = preds[f];
      const esMejor = !prev
        || distBorde > margenMejor[frameIdx]
        || (distBorde === margenMejor[frameIdx] && cand.score > prev.score);
      if (esMejor) {
        resultados[frameIdx] = {
          frame: frameIdx,
          t: tInicio + frameIdx * dt,
          visible: cand.visible,
          u: cand.u,
          v: cand.v,
          score: cand.score,
          radioNorm: cand.radioNorm,
          otros: cand.otros || []
        };
        margenMejor[frameIdx] = distBorde;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    if (!resultados[i]) {
      resultados[i] = { frame: i, t: tInicio + i * dt, visible: false, u: 0, v: 0, score: 0, radioNorm: 0 };
    }
  }
  return resultados;
}
