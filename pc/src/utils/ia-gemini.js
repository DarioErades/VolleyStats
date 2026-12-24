import fs from 'node:fs';
import path from 'node:path';
import {
  proyectarPunto,
  puntoPistaAZona,
  puntoPistaACono,
  zonaAPuntoPista,
  mallaPistaEnVideo
} from './ia-pista-geometria.js';

export const GEMINI_MODELOS = [
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (recomendado)' },
  { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash Preview' },
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' }
];

export const GEMINI_MODELO_DEFECTO = 'gemini-3.8-flash';

const CONFIG_GEMINI_FILE = 'ia-gemini.json';
const MODELOS_EXCLUIDOS = /(embedding|imagen|veo|tts|audio|robotics|computer-use|aqa|bisoci|learnlm)/i;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const round2 = (n) => Math.round(n * 100) / 100;

let cacheModelos = { apiKey: '', ts: 0, lista: null };

export function normalizarIdModelo(id) {
  const limpio = String(id || '').trim().replace(/^models\//i, '');
  return /^[a-zA-Z0-9._-]{3,80}$/.test(limpio) ? limpio : '';
}

const RESULTADO_DESC = {
  '#': 'punto directo (el balón cae al suelo en campo rival o toca bloqueo fuera)',
  '+': 'ataque defendido positivamente o juego continúa',
  '!': 'ataque defendido de forma neutra',
  '-': 'ataque defendido con facilidad por el rival',
  '/': 'ataque bloqueado por el rival',
  '=': 'error de ataque (fuera o a la red)'
};

const PUNTO_TRAY_SCHEMA = {
  type: 'OBJECT',
  properties: {
    segundo: { type: 'NUMBER' },
    x: { type: 'INTEGER' },
    y: { type: 'INTEGER' }
  },
  required: ['segundo', 'x', 'y']
};

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    detectado: { type: 'BOOLEAN' },
    segundo_colocacion: { type: 'NUMBER' },
    segundo_golpeo: { type: 'NUMBER' },
    segundo_impacto: { type: 'NUMBER' },
    zona_origen: { type: 'INTEGER' },
    zona_destino: { type: 'INTEGER' },
    golpeo_x: { type: 'INTEGER' },
    golpeo_y: { type: 'INTEGER' },
    destino_x: { type: 'INTEGER' },
    destino_y: { type: 'INTEGER' },
    trayectoria_colocacion: { type: 'ARRAY', items: PUNTO_TRAY_SCHEMA },
    trayectoria_ataque: { type: 'ARRAY', items: PUNTO_TRAY_SCHEMA },
    confianza: { type: 'INTEGER' },
    motivo: { type: 'STRING' }
  },
  required: [
    'detectado',
    'segundo_colocacion',
    'segundo_golpeo',
    'segundo_impacto',
    'zona_origen',
    'zona_destino',
    'golpeo_x',
    'golpeo_y',
    'destino_x',
    'destino_y',
    'trayectoria_colocacion',
    'trayectoria_ataque',
    'confianza',
    'motivo'
  ]
};

export function leerConfigGemini(configDir) {
  const defecto = { apiKey: '', modelo: GEMINI_MODELO_DEFECTO };
  if (!configDir) return defecto;
  try {
    const raw = fs.readFileSync(path.join(configDir, CONFIG_GEMINI_FILE), 'utf8');
    const obj = JSON.parse(raw);
    const apiKey = typeof obj?.apiKey === 'string' ? obj.apiKey.trim() : '';
    const modelo = normalizarIdModelo(obj?.modelo) || GEMINI_MODELO_DEFECTO;
    return { apiKey, modelo };
  } catch {
    return defecto;
  }
}

export function guardarConfigGemini(configDir, { apiKey, modelo } = {}) {
  const actual = leerConfigGemini(configDir);
  const nuevaKey = apiKey !== undefined ? String(apiKey || '').trim() : actual.apiKey;
  const nuevoModelo = normalizarIdModelo(modelo) || actual.modelo || GEMINI_MODELO_DEFECTO;
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(
    path.join(configDir, CONFIG_GEMINI_FILE),
    JSON.stringify({ apiKey: nuevaKey, modelo: nuevoModelo }, null, 2),
    'utf8'
  );
  return resumenConfigGemini({ apiKey: nuevaKey, modelo: nuevoModelo });
}

export function resumenConfigGemini(cfg, modelosDisponibles = null) {
  const key = String(cfg?.apiKey || '').trim();
  const mask = key.length >= 8 ? `${key.slice(0, 4)}…${key.slice(-4)}` : (key ? '••••' : '');
  const lista = Array.isArray(modelosDisponibles) && modelosDisponibles.length ? modelosDisponibles : GEMINI_MODELOS;
  const actual = normalizarIdModelo(cfg?.modelo) || lista[0]?.id || GEMINI_MODELO_DEFECTO;
  const modelo = lista.some((m) => m.id === actual) ? actual : (lista[0]?.id || actual);
  return {
    tieneApiKey: Boolean(key),
    apiKeyMask: mask,
    modelo,
    modelosDisponibles: lista
  };
}

function prioridadModelo(id) {
  const s = id.toLowerCase();
  let p = 0;
  const ver = s.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (ver) p += (Number(ver[1]) * 100) + (Number(ver[2] || 0) * 10);
  if (s.includes('flash') && !s.includes('lite')) p += 25;
  else if (s.includes('pro')) p += 18;
  else if (s.includes('lite')) p += 8;
  if (s.includes('latest')) p -= 5;
  if (s.includes('exp') || s.includes('thinking')) p -= 12;
  return p;
}

export function filtrarModelosGemini(listaApi) {
  const items = Array.isArray(listaApi) ? listaApi : [];
  const salida = [];
  const vistos = new Set();
  for (const m of items) {
    const metodos = Array.isArray(m?.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
    if (!metodos.includes('generateContent')) continue;
    const id = normalizarIdModelo(m?.name);
    if (!id || !id.toLowerCase().startsWith('gemini-')) continue;
    if (MODELOS_EXCLUIDOS.test(id)) continue;
    if (vistos.has(id)) continue;
    vistos.add(id);
    const nombre = String(m?.displayName || '').trim();
    salida.push({
      id,
      label: nombre && nombre.toLowerCase() !== id.toLowerCase() ? `${nombre} (${id})` : id
    });
  }
  salida.sort((a, b) => prioridadModelo(b.id) - prioridadModelo(a.id) || a.id.localeCompare(b.id));
  return salida;
}

export async function listarModelosGemini({ apiKey, forzar = false } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) return GEMINI_MODELOS;
  if (!forzar && cacheModelos.apiKey === key && cacheModelos.lista?.length && (Date.now() - cacheModelos.ts) < 600000) {
    return cacheModelos.lista;
  }
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
    headers: { 'x-goog-api-key': key }
  });
  if (!res.ok) return GEMINI_MODELOS;
  const json = await res.json();
  const filtrados = filtrarModelosGemini(json?.models);
  if (filtrados.length) {
    cacheModelos = { apiKey: key, ts: Date.now(), lista: filtrados };
    return filtrados;
  }
  return GEMINI_MODELOS;
}

export function mapaZonasRivalParaPrompt(HPistaAVideo, ladoEquipo) {
  if (!HPistaAVideo) return '';
  const malla = mallaPistaEnVideo(HPistaAVideo, ladoEquipo);
  const rival = (malla?.etiquetas || [])
    .filter((e) => e.mitad === 'rival')
    .sort((a, b) => a.zona - b.zona);
  if (!rival.length) return '';
  const lineas = rival.map((e) => `Z${e.zona}: (${Math.round(e.u * 1000)}, ${Math.round(e.v * 1000)})`);
  return `Centros de las zonas del campo RIVAL en coordenadas de imagen (0..1000 en X horizontal izq->der, 0..1000 en Y vertical arriba->abajo):\n${lineas.join(' | ')}`;
}

export function construirPromptAtaqueGemini({
  ladoEquipo = 'cerca',
  zonaOrigenConocida = 0,
  resultadoAccion = '+',
  duracion = 5.5,
  tRefRel = 4.5,
  equipoNombre = '',
  HPistaAVideo = null,
  tieneMapaVisual = false,
  tieneReloj = false
} = {}) {
  const ladoTxt = ladoEquipo === 'lejos'
    ? 'el campo LEJANO a la cámara (mitad superior de la pista) y ataca hacia el campo CERCANO (mitad inferior)'
    : 'el campo CERCANO a la cámara (mitad inferior de la pista) y ataca hacia el campo LEJANO (mitad superior)';
  const oriTxt = (zonaOrigenConocida >= 1 && zonaOrigenConocida <= 9)
    ? `El ataque parte de la zona Z${zonaOrigenConocida} de nuestro equipo.`
    : 'No se conoce la zona de origen exacta, dedúcela (1 a 9).';
  const resTxt = RESULTADO_DESC[resultadoAccion] || 'ataque en juego';
  const mapaTxt = mapaZonasRivalParaPrompt(HPistaAVideo, ladoEquipo);

  return [
    'Eres un analista profesional de voleibol (DataVolley). Analiza este clip corto de partido.',
    tieneMapaVisual ? 'IMPORTANTE: La PRIMERA imagen adjunta es el mapa calibrado exacto de este campo con etiquetas verdes Z1..Z9 pintadas sobre el CAMPO RIVAL y azul sobre TU EQUIPO. Úsala como referencia visual exacta para determinar zona_destino.' : '',
    tieneReloj ? 'IMPORTANTE: En la esquina superior izquierda del vídeo aparece el cronómetro del clip (ej. 2.40s). LEE ese cronómetro directamente para devolver segundo_colocacion, segundo_golpeo y segundo_impacto con precisión.' : '',
    `El clip dura ${round2(duracion)} segundos (de 0.00s a ${round2(duracion)}s).`,
    `Nuestro equipo${equipoNombre ? ` (${equipoNombre})` : ''} juega en ${ladoTxt}.`,
    oriTxt,
    `El resultado registrado de este ataque es "${resultadoAccion}" (${resTxt}).`,
    `El estadístico pulsó el registro alrededor del segundo ${round2(tRefRel)}s del clip (normalmente entre 1 y 2.5 segundos DESPUÉS del remate real).`,
    mapaTxt || [
      'Zonas DataVolley del campo RIVAL (solo número 1..9, sin subzonas):',
      'Delanteras junto a la red: Z4 (izquierda del rival), Z3 (centro), Z2 (derecha del rival).',
      'Intermedias (3m-6m): Z7 (detrás de Z4), Z8 (centro), Z9 (detrás de Z2).',
      'Zonas de fondo (6m-9m): Z5 (fondo detrás de Z7), Z6 (fondo centro), Z1 (fondo detrás de Z9).'
    ].join('\n'),
    'Instrucciones estrictas:',
    '- NO confundas la colocación (cuando el colocador levanta el balón a un compañero) con el remate (cuando el atacante golpea el balón hacia el campo rival).',
    '- segundo_colocacion: segundo exacto en que el balón sale de las manos del colocador hacia el atacante (0 si no se ve).',
    '- segundo_golpeo: segundo exacto en que la mano de nuestro atacante golpea el balón hacia el campo rival.',
    '- segundo_impacto: segundo exacto en que el balón toca el suelo rival, es defendido por un rival o toca el bloqueo (NO el rebote posterior).',
    '- zona_destino: entero del 1 al 9 del CAMPO RIVAL donde cae o es defendido el balón (SIN subzona ni letra).',
    '- zona_origen: entero del 1 al 9 de nuestro campo.',
    '- golpeo_x, golpeo_y (0..1000, X horizontal izq->der, Y vertical arriba->abajo): posición del balón en el golpeo.',
    '- destino_x, destino_y (0..1000, X horizontal izq->der, Y vertical arriba->abajo): posición EN LA PISTA donde cae/es defendido el balón (NUNCA en la grada).',
    '- trayectoria_colocacion: de 4 a 8 puntos ({segundo, x, y}) siguiendo el balón desde el colocador hasta el atacante.',
    '- trayectoria_ataque: de 3 a 6 puntos ({segundo, x, y}) desde segundo_golpeo hasta segundo_impacto.',
    '- Si no ves claramente ningún ataque de nuestro equipo en el clip, pon detectado=false y confianza=0.',
    '- motivo: frase muy breve en español (máx 10 palabras), ej: "Remate Z4 diagonal a Z5 defendido".'
  ].filter(Boolean).join('\n');
}

export function parsearRespuestaGemini(data, {
  tInicio = 0,
  duracion = 5.5,
  HVideoAPista = null,
  HPistaAVideo = null,
  ladoEquipo = 'cerca',
  zonaOrigenConocida = 0,
  resultadoAccion = '+',
  direccionModo = 'zonas'
} = {}) {
  if (!data || typeof data !== 'object' || !data.detectado) {
    return {
      detectado: false,
      motor: 'gemini-api',
      confianza: Math.round(clamp(Number(data?.confianza) || 0, 0, 100)),
      motivo: String(data?.motivo || 'Gemini no identificó un ataque claro en este clip').slice(0, 140)
    };
  }

  const segGolpe = clamp(Number(data.segundo_golpeo) || 0, 0, duracion);
  const segColRaw = Number(data.segundo_colocacion);
  const segCol = (Number.isFinite(segColRaw) && segColRaw > 0 && segColRaw < segGolpe) ? segColRaw : 0;
  const segImpacto = clamp(Number(data.segundo_impacto) || segGolpe, segGolpe, duracion);
  const tiempoGolpeo = round2(tInicio + segGolpe);
  const tiempoImpacto = round2(tInicio + segImpacto);

  const gx = Number(data.golpeo_x);
  const gy = Number(data.golpeo_y);
  const dx = Number(data.destino_x);
  const dy = Number(data.destino_y);

  const puntoGolpeo = (Number.isFinite(gx) && Number.isFinite(gy) && gx >= 0 && gx <= 1000 && gy >= 0 && gy <= 1000)
    ? { u: clamp(gx / 1000, 0, 1), v: clamp(gy / 1000, 0, 1) }
    : null;
  let puntoDestino = (Number.isFinite(dx) && Number.isFinite(dy) && dx >= 0 && dx <= 1000 && dy >= 0 && dy <= 1000)
    ? { u: clamp(dx / 1000, 0, 1), v: clamp(dy / 1000, 0, 1) }
    : null;

  const zOriModel = Number.isInteger(Number(data.zona_origen)) && Number(data.zona_origen) >= 1 && Number(data.zona_origen) <= 9
    ? Number(data.zona_origen)
    : 0;
  const zonaOrigen = (zonaOrigenConocida >= 1 && zonaOrigenConocida <= 9) ? Number(zonaOrigenConocida) : zOriModel;

  let zonaDestino = Number.isInteger(Number(data.zona_destino)) && Number(data.zona_destino) >= 1 && Number(data.zona_destino) <= 9
    ? Number(data.zona_destino)
    : 0;
  let conoDestino = 0;
  let fueraDePista = false;

  if (HVideoAPista && puntoDestino) {
    const pM = proyectarPunto(HVideoAPista, puntoDestino.u, puntoDestino.v);
    if (pM) {
      const zPista = puntoPistaAZona(pM.x, pM.y, ladoEquipo, { mitadForzada: 'rival' });
      fueraDePista = Boolean(zPista.fueraDePista);
      if (!zonaDestino) zonaDestino = zPista.zona;
      const muyFuera = zPista.margenFuera > 2.5 || (ladoEquipo === 'cerca' ? pM.y > 10.5 : pM.y < 7.5);
      if (muyFuera && resultadoAccion !== '=' && zonaDestino >= 1 && zonaDestino <= 9 && HPistaAVideo) {
        const pZona = zonaAPuntoPista(zonaDestino, { mitad: 'rival', ladoEquipo });
        const pImg = pZona ? proyectarPunto(HPistaAVideo, pZona.x, pZona.y) : null;
        if (pImg) {
          puntoDestino = { u: clamp(pImg.x, 0, 1), v: clamp(pImg.y, 0, 1) };
          fueraDePista = false;
        }
      }
      if (direccionModo === 'conos') {
        const pFinal = proyectarPunto(HVideoAPista, puntoDestino.u, puntoDestino.v) || pM;
        conoDestino = puntoPistaACono(zonaOrigen, pFinal.x, pFinal.y, ladoEquipo);
      }
    }
  } else if (!puntoDestino && zonaDestino >= 1 && zonaDestino <= 9 && HPistaAVideo) {
    const pZona = zonaAPuntoPista(zonaDestino, { mitad: 'rival', ladoEquipo });
    const pImg = pZona ? proyectarPunto(HPistaAVideo, pZona.x, pZona.y) : null;
    if (pImg) puntoDestino = { u: clamp(pImg.x, 0, 1), v: clamp(pImg.y, 0, 1) };
  }

  if (direccionModo === 'zonas' && !zonaDestino) {
    return {
      detectado: false,
      motor: 'gemini-api',
      confianza: 0,
      motivo: 'Gemini no devolvió una zona destino válida (1-9)'
    };
  }

  const confianza = Math.round(clamp(Number(data.confianza) || 75, 1, 99));
  const limpiarPuntos = (arr, tMin, tMax) => {
    if (!Array.isArray(arr)) return [];
    const pts = [];
    for (const p of arr) {
      const s = Number(p?.segundo);
      const px = Number(p?.x);
      const py = Number(p?.y);
      if (![s, px, py].every(Number.isFinite)) continue;
      if (px < 0 || px > 1000 || py < 0 || py > 1000) continue;
      pts.push({
        t: round2(tInicio + clamp(s, tMin, tMax)),
        u: clamp(px / 1000, 0, 1),
        v: clamp(py / 1000, 0, 1)
      });
    }
    pts.sort((a, b) => a.t - b.t);
    return pts;
  };

  const trayectoriaColocacion = limpiarPuntos(data.trayectoria_colocacion, 0, segGolpe);
  if (trayectoriaColocacion.length >= 1 && puntoGolpeo) {
    const ult = trayectoriaColocacion[trayectoriaColocacion.length - 1];
    if (Math.hypot(ult.u - puntoGolpeo.u, ult.v - puntoGolpeo.v) > 0.015) {
      trayectoriaColocacion.push({ t: tiempoGolpeo, u: puntoGolpeo.u, v: puntoGolpeo.v });
    }
  }

  let trayectoria = limpiarPuntos(data.trayectoria_ataque, segGolpe, segImpacto);
  if (trayectoria.length < 2 && puntoGolpeo && puntoDestino) {
    trayectoria = [
      { t: tiempoGolpeo, u: puntoGolpeo.u, v: puntoGolpeo.v },
      { t: tiempoImpacto, u: puntoDestino.u, v: puntoDestino.v }
    ];
  }

  const tiempoColocacion = trayectoriaColocacion.length >= 2
    ? trayectoriaColocacion[0].t
    : (segCol > 0 ? round2(tInicio + segCol) : 0);
  const puntoColocador = trayectoriaColocacion.length >= 2
    ? { u: trayectoriaColocacion[0].u, v: trayectoriaColocacion[0].v }
    : null;

  return {
    detectado: true,
    motor: 'gemini-api',
    confianza,
    zonaOrigen,
    zonaOrigenDetectada: zOriModel || zonaOrigen,
    zonaDestino: direccionModo === 'conos' ? 0 : zonaDestino,
    subzonaDestino: '',
    conoDestino,
    tiempoColocacion,
    tiempoGolpeo,
    tiempoImpacto,
    puntoColocador,
    puntoOrigen: puntoGolpeo,
    puntoGolpeo,
    puntoDestino,
    trayectoriaColocacion,
    trayectoria,
    fueraDePista,
    motivo: String(data.motivo || '').trim().slice(0, 140)
  };
}

export function fusionarTrayectoriaConBalon(resultadoGemini, puntosBalon) {
  if (!resultadoGemini?.detectado || !Array.isArray(puntosBalon) || puntosBalon.length < 3) {
    return resultadoGemini;
  }
  const tGolpe = Number(resultadoGemini.tiempoGolpeo) || 0;
  const tImp = Number(resultadoGemini.tiempoImpacto) || tGolpe;
  const tCol = Number(resultadoGemini.tiempoColocacion) || Math.max(0, tGolpe - 1.1);

  const enRango = (a, b) => puntosBalon
    .filter((p) => p && Number.isFinite(p.t) && p.t >= a && p.t <= b)
    .sort((p1, p2) => p1.t - p2.t)
    .map((p) => ({ t: round2(p.t), u: p.u, v: p.v }));

  const colReal = tGolpe > tCol ? enRango(tCol - 0.1, tGolpe + 0.05) : [];
  const atkReal = tImp > tGolpe ? enRango(tGolpe - 0.04, tImp + 0.06) : [];

  const out = { ...resultadoGemini };
  if (colReal.length >= 3) {
    out.trayectoriaColocacion = colReal;
    out.tiempoColocacion = colReal[0].t;
    out.puntoColocador = { u: colReal[0].u, v: colReal[0].v };
  }
  if (atkReal.length >= 3) {
    out.trayectoria = atkReal;
    out.puntoGolpeo = { u: atkReal[0].u, v: atkReal[0].v };
    out.puntoOrigen = out.puntoGolpeo;
  }
  return out;
}

function esperar(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('CANCELADO'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new Error('CANCELADO'));
    }, { once: true });
  });
}

async function llamarGenerateContent({ apiKey, modelo, body, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`;
  const maxIntentos = 3;
  for (let intento = 0; intento < maxIntentos; intento++) {
    if (signal?.aborted) throw new Error('CANCELADO');
    let res;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify(body),
        signal
      });
    } catch (err) {
      if (err?.name === 'AbortError' || signal?.aborted) throw new Error('CANCELADO');
      throw err;
    }

    if (res.status === 429 && intento < maxIntentos - 1) {
      await esperar(1500 * (intento + 1), signal);
      continue;
    }
    const text = await res.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* noop */ }

    if (!res.ok) {
      const msg = parsed?.error?.message || text.slice(0, 220) || `HTTP ${res.status}`;
      const err = new Error(`Gemini API (${res.status}): ${msg}`);
      err.status = res.status;
      throw err;
    }
    return parsed;
  }
  throw new Error('Gemini API: demasiadas peticiones (429)');
}

function extraerJsonDeRespuesta(resp) {
  const partes = resp?.candidates?.[0]?.content?.parts || [];
  const txt = partes.map((p) => p?.text || '').join('').trim();
  if (!txt) throw new Error('Gemini devolvió una respuesta vacía');
  const limpio = txt.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  return JSON.parse(limpio);
}

export async function analizarClipConGemini({
  clipBuffer,
  mapaBuffer = null,
  apiKey,
  modelo = GEMINI_MODELO_DEFECTO,
  fps = 5,
  prompt,
  signal
}) {
  if (!apiKey) throw new Error('Configura tu API Key de Gemini antes de analizar.');
  if (!clipBuffer?.length) throw new Error('No se pudo generar el clip de vídeo para Gemini.');

  const base64 = clipBuffer.toString('base64');
  const mapaB64 = mapaBuffer?.length ? mapaBuffer.toString('base64') : null;
  const crearBody = ({ conVideoMeta, conAltaRes }) => {
    const parts = [];
    if (mapaB64) {
      parts.push({ inlineData: { mimeType: 'image/jpeg', data: mapaB64 } });
    }
    parts.push(
      conVideoMeta
        ? { inlineData: { mimeType: 'video/mp4', data: base64 }, videoMetadata: { fps } }
        : { inlineData: { mimeType: 'video/mp4', data: base64 } }
    );
    parts.push({ text: prompt });
    const generationConfig = {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA
    };
    if (conAltaRes) generationConfig.mediaResolution = 'MEDIA_RESOLUTION_HIGH';
    return { contents: [{ parts }], generationConfig };
  };

  const intentos = [
    { conVideoMeta: true, conAltaRes: true },
    { conVideoMeta: true, conAltaRes: false },
    { conVideoMeta: false, conAltaRes: false }
  ];
  let resp = null;
  let ultimoErr = null;
  for (const cfg of intentos) {
    try {
      resp = await llamarGenerateContent({ apiKey, modelo, body: crearBody(cfg), signal });
      ultimoErr = null;
      break;
    } catch (err) {
      ultimoErr = err;
      if (err?.status === 400 && /videoMetadata|video_metadata|mediaResolution|media_resolution/i.test(err.message || '')) {
        continue;
      }
      throw err;
    }
  }
  if (ultimoErr) throw ultimoErr;
  return extraerJsonDeRespuesta(resp);
}

export async function probarApiKeyGemini({ apiKey, modelo = GEMINI_MODELO_DEFECTO } = {}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('Introduce una API Key de Gemini.');
  const resp = await llamarGenerateContent({
    apiKey: key,
    modelo,
    body: {
      contents: [{ parts: [{ text: 'Responde solo OK' }] }],
      generationConfig: { maxOutputTokens: 8, temperature: 0 }
    }
  });
  const txt = resp?.candidates?.[0]?.content?.parts?.[0]?.text || 'OK';
  return { ok: true, modelo, respuesta: txt.trim().slice(0, 30) };
}
