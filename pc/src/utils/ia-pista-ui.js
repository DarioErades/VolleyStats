import { minutoPartido, normalizarInicio } from './minuto-partido.js';
import { showToast, escapeHtml } from './helpers.js';
import { getPrefs, savePrefs } from './theme.js';
import {
  ESQUINAS_POR_DEFECTO,
  generarLadosAlternos,
  normalizarIaConfig,
  validarEsquinas,
  ladoEquipoEnAccion,
  crearTransformacionPista,
  proyectarPunto,
  puntoPistaAZona,
  puntoPistaACono,
  zonaAPuntoPista,
  mallaPistaEnVideo,
  esquinasEnTiempo,
  upsertCalibracion,
  eliminarCalibracion
} from './ia-pista-geometria.js';
import {
  esAccionFinalizadora,
  esAccionSaque,
  esAccionAtaque,
  calcularDesplazamientoLote,
  alinearSaquesConSilbatos
} from './ajustes-tiempo-pista.js';
import { icono } from './iconos.js';

const NOMBRES_ESQUINA = [
  '1 · Fondo izq (lejos)',
  '2 · Fondo der (lejos)',
  '3 · Fondo der (cerca)',
  '4 · Fondo izq (cerca)'
];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round2 = (n) => Math.round(n * 100) / 100;

function etiquetaDireccion(res) {
  if (!res) return '—';
  const ori = Number(res.zonaOrigen) > 0 ? `Z${res.zonaOrigen}` : 'Z?';
  if (Number(res.conoDestino) > 0) return `${ori} → Cono ${res.conoDestino}`;
  if (Number(res.zonaDestino) > 0) return `${ori} → Z${res.zonaDestino}${res.subzonaDestino || ''}`;
  return `${ori} → ?`;
}

function claseConfianza(conf) {
  if (conf >= 75) return 'alta';
  if (conf >= 50) return 'media';
  return 'baja';
}

function rectanguloContenidoVideo(videoContainer, videoEl) {
  const cw = videoContainer.clientWidth || 1;
  const ch = videoContainer.clientHeight || 1;
  if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) {
    return { x: 0, y: 0, w: cw, h: ch };
  }
  const vr = videoEl.videoWidth / videoEl.videoHeight;
  const cr = cw / ch;
  if (vr > cr) {
    const h = cw / vr;
    return { x: 0, y: (ch - h) / 2, w: cw, h };
  }
  const w = ch * vr;
  return { x: (cw - w) / 2, y: 0, w, h: ch };
}

export function crearControladorIA({
  getState,
  getOpcionesCodigos,
  getVideoPath,
  getVideoTimestamp,
  seekVideoTo,
  onAplicarDireccion,
  onAccionesModificadas,
  onGuardarIaConfig,
  onAbrirModulo,
  onResaltarAccion
}) {
  let tabActiva = 'campo';
  let calibrando = false;
  let calibrandoIndice = null;
  let calibrandoDesde = 0;
  let esquinasBorrador = [];
  let indiceDrag = -1;
  let ultimoIndiceCalibVideo = -1;
  let videoEscuchado = null;
  let onVideoTiempoCambio = null;
  let onVideoPlayAnim = null;
  let rafRastroId = null;
  let resizeObserver = null;
  let overlayEl = null;
  let barraEl = null;
  let analizarEnCurso = false;
  let progreso = { actual: 0, total: 0, porcentaje: 0, texto: '' };
  let cola = new Map();
  let filtroCola = 'pendientes';
  let seleccionadoId = null;
  let ultimoDeshacerTiempos = null;
  let previewSilbatos = null;
  let setSeleccionado = null;
  let tiemposFiltroAlcance = null;
  let tiemposFiltroTipo = 'finalizadoras';
  let tiemposDelta = -1;
  let tiemposMargenSilbato = 1.5;
  let tiemposListaTipo = 'finalizadoras';
  let onKeyEsc = null;
  let soloSinDireccion = true;
  let slowMoCleanup = null;
  let estadoModelo = null;
  let modeloCargando = false;
  let descargandoModelo = false;
  let estadoGemini = null;
  let geminiCargando = false;
  let probandoGemini = false;

  const inicioPartido = () => normalizarInicio(getState()?.partido?.video_inicio);
  const minuto = (t) => minutoPartido(t, inicioPartido());
  const getIaConfig = () => normalizarIaConfig(getState()?.partido?.ia_config);
  const getModoDireccion = () => (getOpcionesCodigos?.().direccionAtaque === 'conos' ? 'conos' : 'zonas');

  function setsDisponibles(state) {
    const nums = [...new Set((state?.acciones || [])
      .filter((a) => a.tipo_accion !== 'fin_set')
      .map((a) => Number(a.set_numero))
      .filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
    return nums.length ? nums : [Number(state?.setActual) || 1];
  }

  function getSetVista(state) {
    if (setSeleccionado != null && Number.isInteger(setSeleccionado) && setSeleccionado > 0) return setSeleccionado;
    const disponibles = setsDisponibles(state);
    const actual = Number(state?.setActual) || 1;
    if (disponibles.includes(actual)) return actual;
    return disponibles[0];
  }

  function getAlcanceTiempos(state) {
    if (tiemposFiltroAlcance === 'partido') return { valor: 'partido', alcance: 'partido', setNumero: getSetVista(state) };
    const disponibles = setsDisponibles(state);
    if (tiemposFiltroAlcance != null && disponibles.includes(Number(tiemposFiltroAlcance))) {
      return { valor: String(tiemposFiltroAlcance), alcance: 'set', setNumero: Number(tiemposFiltroAlcance) };
    }
    const actual = Number(state?.setActual) || 1;
    if (!disponibles.includes(actual) && disponibles.length) {
      return { valor: 'partido', alcance: 'partido', setNumero: disponibles[0] };
    }
    return { valor: String(getSetVista(state)), alcance: 'set', setNumero: getSetVista(state) };
  }

  function ladoDeSetVista(cfg, state, setVista) {
    const esActual = setVista === Number(state?.setActual);
    return ladoEquipoEnAccion(cfg, setVista, esActual ? state?.marcadorLocal : 0, esActual ? state?.marcadorRival : 0);
  }

  async function guardarIaConfig(parcial) {
    const actual = getIaConfig();
    const base = { ...actual, ...parcial };
    if (Array.isArray(parcial?.calibraciones)) base.esquinas = null;
    const nuevo = normalizarIaConfig(base);
    const raw = JSON.stringify(nuevo);
    await onGuardarIaConfig(raw);
    renderPanel();
    actualizarOverlay();
  }

  function detenerAnimacionRastro() {
    if (rafRastroId != null) {
      cancelAnimationFrame(rafRastroId);
      rafRastroId = null;
    }
  }

  function iniciarAnimacionRastro() {
    if (rafRastroId != null) return;
    const paso = () => {
      const videoEl = document.getElementById('local-video');
      if (!videoEl || videoEl.paused || seleccionadoId == null || calibrando) {
        rafRastroId = null;
        return;
      }
      actualizarOverlay();
      rafRastroId = requestAnimationFrame(paso);
    };
    rafRastroId = requestAnimationFrame(paso);
  }

  function desenlazarTiempoVideo() {
    detenerAnimacionRastro();
    if (videoEscuchado && onVideoTiempoCambio) {
      videoEscuchado.removeEventListener('timeupdate', onVideoTiempoCambio);
      videoEscuchado.removeEventListener('seeked', onVideoTiempoCambio);
      if (onVideoPlayAnim) videoEscuchado.removeEventListener('play', onVideoPlayAnim);
    }
    videoEscuchado = null;
    onVideoTiempoCambio = null;
    onVideoPlayAnim = null;
  }

  function enlazarTiempoVideo() {
    const videoEl = document.getElementById('local-video');
    if (videoEl === videoEscuchado) return;
    desenlazarTiempoVideo();
    if (!videoEl) return;
    videoEscuchado = videoEl;
    onVideoTiempoCambio = () => {
      const cfg = getIaConfig();
      const activa = esquinasEnTiempo(cfg, videoEl.currentTime || 0);
      const idx = activa ? activa.indice : -1;
      if (!calibrando && seleccionadoId != null) {
        actualizarOverlay();
      } else if (!calibrando && getPrefs().iaMostrarTrayectoriaColocacion !== false) {
        actualizarOverlay();
      }
      if (idx === ultimoIndiceCalibVideo) return;
      ultimoIndiceCalibVideo = idx;
      if (!calibrando && seleccionadoId == null) {
        if (cfg.mostrarMalla) actualizarOverlay();
        if (tabActiva === 'campo') renderPanel({ preservarFoco: true });
      }
    };
    onVideoPlayAnim = () => {
      if (!calibrando && seleccionadoId != null) iniciarAnimacionRastro();
    };
    videoEl.addEventListener('timeupdate', onVideoTiempoCambio);
    videoEl.addEventListener('seeked', onVideoTiempoCambio);
    videoEl.addEventListener('play', onVideoPlayAnim);
  }

  function destruirOverlay() {
    desenlazarTiempoVideo();
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    overlayEl?.remove();
    barraEl?.remove();
    overlayEl = null;
    barraEl = null;
    if (onKeyEsc) {
      document.removeEventListener('keydown', onKeyEsc, true);
      onKeyEsc = null;
    }
  }

  function posicionarOverlay() {
    const vc = document.getElementById('video-container');
    if (!vc || !overlayEl) return;
    const videoEl = document.getElementById('local-video');
    const r = rectanguloContenidoVideo(vc, videoEl);
    overlayEl.style.left = `${r.x}px`;
    overlayEl.style.top = `${r.y}px`;
    overlayEl.style.width = `${r.w}px`;
    overlayEl.style.height = `${r.h}px`;
  }

  function asegurarOverlay() {
    const vc = document.getElementById('video-container');
    if (!vc) return null;
    if (overlayEl && overlayEl.parentElement !== vc) destruirOverlay();
    if (!overlayEl) {
      overlayEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      overlayEl.setAttribute('viewBox', '0 0 1000 1000');
      overlayEl.setAttribute('preserveAspectRatio', 'none');
      overlayEl.classList.add('ia-overlay-svg');
      vc.appendChild(overlayEl);

      overlayEl.addEventListener('pointerdown', alPointerDownOverlay);
      overlayEl.addEventListener('pointermove', alPointerMoveOverlay);
      overlayEl.addEventListener('pointerup', alPointerUpOverlay);
      overlayEl.addEventListener('pointercancel', alPointerUpOverlay);

      resizeObserver = new ResizeObserver(() => posicionarOverlay());
      resizeObserver.observe(vc);
      const videoEl = document.getElementById('local-video');
      videoEl?.addEventListener('loadedmetadata', posicionarOverlay);
    }
    posicionarOverlay();
    return overlayEl;
  }

  function coordsNormalizadas(evt) {
    if (!overlayEl) return null;
    const r = overlayEl.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return null;
    return {
      u: clamp01((evt.clientX - r.left) / r.width),
      v: clamp01((evt.clientY - r.top) / r.height)
    };
  }

  function actualizarBarraCalibracion() {
    const vc = document.getElementById('video-container');
    if (!calibrando || !vc) {
      barraEl?.remove();
      barraEl = null;
      return;
    }
    if (!barraEl || barraEl.parentElement !== vc) {
      barraEl?.remove();
      barraEl = document.createElement('div');
      barraEl.className = 'ia-calib-barra';
      vc.appendChild(barraEl);
    }
    const state = getState();
    const setVista = getSetVista(state);
    const sets = setsDisponibles(state);
    const cfg = getIaConfig();
    const lado = ladoDeSetVista(cfg, state, setVista);
    const pasoTxt = esquinasBorrador.length < 4
      ? `Marca esquina ${NOMBRES_ESQUINA[esquinasBorrador.length]}`
      : `Arrastra esquinas · Vista S${setVista}: ${lado === 'cerca' ? 'Cerca' : 'Lejos'}`;
    barraEl.innerHTML = `
      <span class="ia-calib-texto">${escapeHtml(pasoTxt)}</span>
      <div class="ia-calib-acciones">
        <label class="ia-calib-desde" title="A partir de qué segundo se aplica esta pista">
          <span>Desde</span>
          <input type="number" data-calib="desde" class="form-input ia-num-mini" step="1" value="${round2(calibrandoDesde - inicioPartido())}">
          <span>(${minuto(calibrandoDesde)})</span>
        </label>
        <button type="button" class="btn btn-sm btn-secondary" data-calib="desde-actual" title="Usar el tiempo actual del vídeo">${icono('ubicacion')}</button>
        ${esquinasBorrador.length < 4 ? '<button type="button" class="btn btn-sm btn-secondary" data-calib="plantilla">Usar plantilla</button>' : ''}
        <select data-calib="set" class="form-input" style="width:auto;padding:2px 6px;font-size:11px" title="Set para previsualizar la malla">
          ${sets.map((s) => `<option value="${s}" ${s === setVista ? 'selected' : ''}>Set ${s}</option>`).join('')}
        </select>
        <button type="button" class="btn btn-sm btn-secondary" data-calib="invertir" title="Intercambiar campo del set seleccionado">${icono('alternar')} Set ${setVista}</button>
        <button type="button" class="btn btn-sm btn-secondary" data-calib="limpiar">${icono('restablecer')}</button>
        <button type="button" class="btn btn-sm btn-primary" data-calib="guardar" ${esquinasBorrador.length < 4 ? 'disabled' : ''}>${icono('ok')} Guardar</button>
        <button type="button" class="btn btn-sm btn-secondary" data-calib="cancelar">Cancelar</button>
      </div>`;
    barraEl.querySelector('[data-calib="desde"]')?.addEventListener('change', (e) => {
      e.stopPropagation();
      calibrandoDesde = Math.max(0, round2((Number(e.target.value) || 0) + inicioPartido()));
      actualizarBarraCalibracion();
    });
    barraEl.querySelector('[data-calib="desde-actual"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      calibrandoDesde = Math.max(0, round2(Number(getVideoTimestamp?.()) || 0));
      actualizarBarraCalibracion();
    });
    barraEl.querySelector('[data-calib="plantilla"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      esquinasBorrador = ESQUINAS_POR_DEFECTO.map((p) => ({ ...p }));
      actualizarOverlay();
    });
    barraEl.querySelector('[data-calib="set"]')?.addEventListener('change', (e) => {
      e.stopPropagation();
      setSeleccionado = Number(e.target.value) || 1;
      actualizarOverlay();
      renderPanel();
    });
    barraEl.querySelector('[data-calib="invertir"]')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const nuevoLado = lado === 'cerca' ? 'lejos' : 'cerca';
      const ladoSet = { ...cfg.ladoSet, [setVista]: nuevoLado };
      await guardarIaConfig({ ladoSet });
    });
    barraEl.querySelector('[data-calib="limpiar"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      esquinasBorrador = [];
      actualizarOverlay();
    });
    barraEl.querySelector('[data-calib="guardar"]')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      const val = validarEsquinas(esquinasBorrador);
      if (!val.valido) {
        showToast(val.error, 'warning');
        return;
      }
      const limpias = esquinasBorrador.map((p) => ({ u: round2(p.u * 100) / 100, v: round2(p.v * 100) / 100 }));
      const nuevo = upsertCalibracion(cfg, { desde: calibrandoDesde, esquinas: limpias, indiceEditar: calibrandoIndice });
      const desdeGuardado = calibrandoDesde;
      await guardarIaConfig({ calibraciones: nuevo.calibraciones });
      salirCalibracion();
      showToast(`Pista guardada desde ${minuto(desdeGuardado)}`, 'success');
    });
    barraEl.querySelector('[data-calib="cancelar"]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      salirCalibracion();
    });
  }

  function svgMalla(tf, ladoEquipo, setActual) {
    const malla = mallaPistaEnVideo(tf.HPistaAVideo, ladoEquipo);
    const linea = (s, clase) => `<line x1="${s.x1 * 1000}" y1="${s.y1 * 1000}" x2="${s.x2 * 1000}" y2="${s.y2 * 1000}" class="${clase}" />`;
    const eqNombre = getState()?.partido?.equipo_nombre || 'Tu equipo';
    return `
      ${malla.contorno.map((s) => linea(s, 'ia-linea-contorno')).join('')}
      ${malla.rejilla.map((s) => linea(s, 'ia-linea-rejilla')).join('')}
      ${malla.lineas3m.map((s) => linea(s, 'ia-linea-3m')).join('')}
      ${malla.red ? linea(malla.red, 'ia-linea-red') : ''}
      ${malla.etiquetas.map((e) => `<text x="${e.u * 1000}" y="${e.v * 1000}" class="ia-zona-txt ${e.mitad}">Z${e.zona}</text>`).join('')}
      ${malla.centroPropia ? `<text x="${malla.centroPropia.x * 1000}" y="${malla.centroPropia.y * 1000 + 26}" class="ia-lado-txt propia">${escapeHtml(eqNombre)} (S${setActual})</text>` : ''}
      ${malla.centroRival ? `<text x="${malla.centroRival.x * 1000}" y="${malla.centroRival.y * 1000 + 26}" class="ia-lado-txt rival">Rival</text>` : ''}
    `;
  }

  function recortarTrayectoriaHasta(pts, tActual) {
    if (!Array.isArray(pts) || pts.length < 2) return { puntos: [], cabeza: null, activo: false };
    if (tActual == null) return { puntos: pts, cabeza: null, activo: false };
    if (tActual < pts[0].t) return { puntos: [], cabeza: null, activo: false };
    const ult = pts[pts.length - 1];
    if (tActual >= ult.t) return { puntos: pts, cabeza: null, activo: false };
    const salida = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i];
      if (p.t <= tActual) {
        salida.push(p);
      } else {
        const prev = pts[i - 1];
        const dt = Math.max(1e-4, p.t - prev.t);
        const a = Math.max(0, Math.min(1, (tActual - prev.t) / dt));
        const inter = {
          t: tActual,
          u: prev.u + (p.u - prev.u) * a,
          v: prev.v + (p.v - prev.v) * a
        };
        salida.push(inter);
        return { puntos: salida, cabeza: inter, activo: true };
      }
    }
    return { puntos: salida, cabeza: salida[salida.length - 1], activo: true };
  }

  function svgRastroSegmentos(pts, color, grosorMax = 7) {
    if (!Array.isArray(pts) || pts.length < 2) return '';
    const n = pts.length - 1;
    const out = [];
    for (let i = 0; i < n; i++) {
      const frac = (i + 1) / n;
      const op = (0.24 + 0.72 * frac).toFixed(2);
      const sw = (2.5 + (grosorMax - 2.5) * frac).toFixed(1);
      out.push(`<line x1="${pts[i].u * 1000}" y1="${pts[i].v * 1000}" x2="${pts[i + 1].u * 1000}" y2="${pts[i + 1].v * 1000}" stroke="${color}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round" />`);
    }
    return out.join('');
  }

  function svgRevisionAtaque(item) {
    if (!item) return '';
    const partes = [];
    const videoEl = document.getElementById('local-video');
    const colPts = Array.isArray(item.trayectoriaColocacion) ? item.trayectoriaColocacion : [];
    const atkPts = Array.isArray(item.trayectoria) ? item.trayectoria : [];

    const tMin = colPts.length >= 2 ? colPts[0].t : (atkPts.length >= 2 ? atkPts[0].t : 0);
    const tMax = atkPts.length >= 2 ? atkPts[atkPts.length - 1].t : (colPts.length >= 2 ? colPts[colPts.length - 1].t : 0);
    const tVid = videoEl ? Number(videoEl.currentTime) : null;
    const enRangoAnim = videoEl && tVid != null && tMax > tMin && (!videoEl.paused || (tVid >= tMin - 0.15 && tVid <= tMax + 0.05));
    const tCorte = enRangoAnim ? tVid : null;

    const colRec = recortarTrayectoriaHasta(colPts, tCorte);
    const atkRec = recortarTrayectoriaHasta(atkPts, tCorte);

    if (colRec.puntos.length >= 2) {
      partes.push(svgRastroSegmentos(colRec.puntos, '#38bdf8', 6.5));
      const pCol = colRec.puntos[0];
      partes.push(`<circle cx="${pCol.u * 1000}" cy="${pCol.v * 1000}" r="9" class="ia-pt-colocador" />`);
    }
    if (atkRec.puntos.length >= 2) {
      partes.push(svgRastroSegmentos(atkRec.puntos, '#facc15', 7.5));
    }

    const ori = item.puntoOrigen || item.puntoGolpeo;
    const dst = item.puntoDestino;
    if (ori && dst && !enRangoAnim) {
      partes.push(`<line x1="${ori.u * 1000}" y1="${ori.v * 1000}" x2="${dst.u * 1000}" y2="${dst.v * 1000}" class="ia-trayectoria-vector" />`);
    }
    if (ori && (!enRangoAnim || tVid >= (item.tiempoGolpeo || 0) - 0.05)) {
      partes.push(`<circle cx="${ori.u * 1000}" cy="${ori.v * 1000}" r="12" class="ia-pt-origen" />`);
    }
    if (item.puntoGolpeo && (!enRangoAnim || tVid >= (item.tiempoGolpeo || 0) - 0.05) && (!ori || Math.hypot(item.puntoGolpeo.u - ori.u, item.puntoGolpeo.v - ori.v) > 0.015)) {
      partes.push(`<circle cx="${item.puntoGolpeo.u * 1000}" cy="${item.puntoGolpeo.v * 1000}" r="10" class="ia-pt-golpeo" />`);
    }

    const cabeza = atkRec.cabeza || colRec.cabeza;
    if (cabeza) {
      partes.push(`<circle cx="${cabeza.u * 1000}" cy="${cabeza.v * 1000}" r="9" class="ia-pt-balon-vivo" />`);
    }

    if (dst) {
      const x = dst.u * 1000;
      const y = dst.v * 1000;
      partes.push(`<circle cx="${x}" cy="${y}" r="18" class="ia-pt-destino" />`);
      partes.push(`<circle cx="${x}" cy="${y}" r="5" class="ia-pt-destino-centro" />`);
      const etiqueta = `${etiquetaDireccion(item)} (${item.confianza}%)`;
      const tx = Math.max(120, Math.min(880, x));
      const ty = Math.max(40, y - 30);
      partes.push(`<rect x="${tx - 95}" y="${ty - 20}" width="190" height="28" rx="6" class="ia-etiqueta-bg" />`);
      partes.push(`<text x="${tx}" y="${ty}" class="ia-etiqueta-txt">${escapeHtml(etiqueta)}</text>`);
    }
    return partes.join('');
  }

  function actualizarOverlay() {
    const vc = document.getElementById('video-container');
    if (!vc || !document.getElementById('local-video')) {
      destruirOverlay();
      return;
    }
    const cfg = getIaConfig();
    const itemRev = seleccionadoId != null ? cola.get(seleccionadoId) : null;
    const mostrarTrayCol = getPrefs().iaMostrarTrayectoriaColocacion !== false;
    const videoEl = document.getElementById('local-video');
    const tVidNow = videoEl ? Number(videoEl.currentTime) : 0;
    let trayGuardadaActiva = null;
    if (!calibrando && !itemRev && mostrarTrayCol) {
      for (const a of (getState()?.acciones || [])) {
        if (!a.trayectoria_colocacion) continue;
        let pts = null;
        try { pts = JSON.parse(a.trayectoria_colocacion); } catch { pts = null; }
        if (!Array.isArray(pts) || pts.length < 2) continue;
        if (tVidNow >= pts[0].t - 0.1 && tVidNow <= pts[pts.length - 1].t + 0.35) {
          trayGuardadaActiva = { trayectoriaColocacion: pts, trayectoria: [] };
          break;
        }
      }
    }
    const necesitaOverlay = calibrando || cfg.mostrarMalla || !!itemRev || !!trayGuardadaActiva;
    if (!necesitaOverlay) {
      destruirOverlay();
      return;
    }
    const svg = asegurarOverlay();
    if (!svg) return;

    const interactivo = calibrando || !!itemRev;
    svg.classList.toggle('interactivo', interactivo);
    svg.classList.toggle('calibrando', calibrando);

    let contenido = '';
    const state = getState();
    const setVista = getSetVista(state);
    const ladoVista = ladoDeSetVista(cfg, state, setVista);

    if (calibrando) {
      if (esquinasBorrador.length === 4) {
        const tf = crearTransformacionPista(esquinasBorrador);
        if (tf) contenido += svgMalla(tf, ladoVista, setVista);
        const pts = esquinasBorrador.map((p) => `${p.u * 1000},${p.v * 1000}`).join(' ');
        contenido += `<polygon points="${pts}" class="ia-poligono-calib" />`;
      } else if (esquinasBorrador.length >= 2) {
        const pts = esquinasBorrador.map((p) => `${p.u * 1000},${p.v * 1000}`).join(' ');
        contenido += `<polyline points="${pts}" class="ia-poligono-calib" />`;
      }
      contenido += esquinasBorrador.map((p, i) => `
        <g data-handle="${i}" class="ia-handle-grupo">
          <circle cx="${p.u * 1000}" cy="${p.v * 1000}" r="22" class="ia-handle" />
          <text x="${p.u * 1000}" y="${p.v * 1000 + 6}" class="ia-handle-num">${i + 1}</text>
        </g>`).join('');
    } else {
      enlazarTiempoVideo();
      if (cfg.mostrarMalla && cfg.calibraciones.length) {
        const tiempoRef = itemRev ? itemRev.videoTimestamp : (Number(getVideoTimestamp?.()) || 0);
        const activa = esquinasEnTiempo(cfg, tiempoRef);
        const tf = activa ? crearTransformacionPista(activa.esquinas) : null;
        const setMostrar = itemRev ? itemRev.setNumero : setVista;
        const ladoMostrar = itemRev ? itemRev.ladoEquipo : ladoVista;
        if (tf) contenido += svgMalla(tf, ladoMostrar, setMostrar);
      }
      if (itemRev) contenido += svgRevisionAtaque(itemRev);
      else if (trayGuardadaActiva) contenido += svgRevisionAtaque(trayGuardadaActiva);
    }

    svg.innerHTML = contenido;
    actualizarBarraCalibracion();
  }

  function alPointerDownOverlay(evt) {
    if (calibrando) {
      const handleEl = evt.target.closest('[data-handle]');
      if (handleEl) {
        evt.preventDefault();
        evt.stopPropagation();
        indiceDrag = Number(handleEl.dataset.handle);
        overlayEl.setPointerCapture?.(evt.pointerId);
        return;
      }
      if (esquinasBorrador.length < 4) {
        const p = coordsNormalizadas(evt);
        if (!p) return;
        evt.preventDefault();
        evt.stopPropagation();
        esquinasBorrador.push(p);
        actualizarOverlay();
      }
      return;
    }

    if (seleccionadoId != null && cola.has(seleccionadoId)) {
      const p = coordsNormalizadas(evt);
      if (!p) return;
      evt.preventDefault();
      evt.stopPropagation();
      recalcularItemPorClic(seleccionadoId, p.u, p.v, evt.shiftKey);
    }
  }

  function alPointerMoveOverlay(evt) {
    if (!calibrando || indiceDrag < 0) return;
    const p = coordsNormalizadas(evt);
    if (!p) return;
    evt.preventDefault();
    esquinasBorrador[indiceDrag] = p;
    actualizarOverlay();
  }

  function alPointerUpOverlay() {
    indiceDrag = -1;
  }

  function recalcularItemPorClic(accionId, u, v, esOrigen) {
    const item = cola.get(accionId);
    const cfg = getIaConfig();
    const activa = item ? esquinasEnTiempo(cfg, item.videoTimestamp) : null;
    if (!item || !activa) return;
    const tf = crearTransformacionPista(activa.esquinas);
    if (!tf) return;
    const pM = proyectarPunto(tf.HVideoAPista, u, v);
    if (!pM) return;

    if (esOrigen) {
      const z = puntoPistaAZona(pM.x, pM.y, item.ladoEquipo, { mitadForzada: 'propia' });
      item.puntoOrigen = { u, v };
      item.zonaOrigen = z.zona;
      if (getModoDireccion() === 'conos' && item.puntoDestino) {
        const dstM = proyectarPunto(tf.HVideoAPista, item.puntoDestino.u, item.puntoDestino.v);
        if (dstM) item.conoDestino = puntoPistaACono(z.zona, dstM.x, dstM.y, item.ladoEquipo);
      }
    } else {
      const z = puntoPistaAZona(pM.x, pM.y, item.ladoEquipo, { mitadForzada: 'rival' });
      item.puntoDestino = { u, v };
      item.detectado = true;
      item.confianza = 100;
      item.manual = true;
      if (getModoDireccion() === 'conos') {
        item.zonaDestino = 0;
        item.subzonaDestino = '';
        item.conoDestino = puntoPistaACono(item.zonaOrigen, pM.x, pM.y, item.ladoEquipo);
      } else {
        item.zonaDestino = z.zona;
        item.subzonaDestino = '';
        item.conoDestino = 0;
      }
    }
    item.estado = 'pendiente';
    renderPanel();
    actualizarOverlay();
  }

  function iniciarCalibracion({ indice = null, desde = null } = {}) {
    if (!document.getElementById('local-video')) {
      showToast('Abre un vídeo local (o descarga el de YouTube) para calibrar la pista', 'warning');
      return;
    }
    const cfg = getIaConfig();
    if (Number.isInteger(indice) && cfg.calibraciones[indice]) {
      const cal = cfg.calibraciones[indice];
      calibrandoIndice = indice;
      calibrandoDesde = cal.desde;
      esquinasBorrador = cal.esquinas.map((p) => ({ ...p }));
    } else if (!cfg.calibraciones.length) {
      calibrandoIndice = null;
      calibrandoDesde = desde != null ? Math.max(0, round2(Number(desde) || 0)) : 0;
      esquinasBorrador = [];
    } else {
      calibrandoIndice = null;
      calibrandoDesde = desde != null ? Math.max(0, round2(Number(desde) || 0)) : Math.max(0, round2(Number(getVideoTimestamp?.()) || 0));
      const activa = esquinasEnTiempo(cfg, calibrandoDesde);
      esquinasBorrador = activa ? activa.esquinas.map((p) => ({ ...p })) : [];
    }
    calibrando = true;
    seleccionadoId = null;
    onResaltarAccion?.(null);
    if (!onKeyEsc) {
      onKeyEsc = (e) => {
        if (e.key === 'Escape' && calibrando) {
          e.preventDefault();
          e.stopPropagation();
          salirCalibracion();
        }
      };
      document.addEventListener('keydown', onKeyEsc, true);
    }
    onAbrirModulo?.();
    actualizarOverlay();
    renderPanel();
  }

  function salirCalibracion() {
    calibrando = false;
    calibrandoIndice = null;
    indiceDrag = -1;
    if (onKeyEsc) {
      document.removeEventListener('keydown', onKeyEsc, true);
      onKeyEsc = null;
    }
    actualizarOverlay();
    renderPanel();
  }

  function detenerClipSlowMo() {
    if (slowMoCleanup) {
      slowMoCleanup();
      slowMoCleanup = null;
    }
  }

  function reproducirClipSlowMo(accionId) {
    const item = cola.get(accionId);
    const video = document.getElementById('local-video');
    if (!item || !video || !(item.tiempoGolpeo > 0)) return;
    detenerClipSlowMo();
    if (seleccionadoId !== accionId) {
      calibrando = false;
      seleccionadoId = accionId;
      onResaltarAccion?.(accionId);
      actualizarOverlay();
      renderPanel();
    }
    const tIni = item.tiempoColocacion > 0
      ? Math.max(0, item.tiempoColocacion - 0.25)
      : Math.max(0, item.tiempoGolpeo - 0.45);
    const tFin = Math.max(tIni + 0.5, (item.tiempoImpacto || item.tiempoGolpeo + 0.6) + 0.45);
    const velPrevia = video.playbackRate || 1;
    const alTiempo = () => {
      if (video.currentTime >= tFin) {
        detenerClipSlowMo();
        video.pause();
      }
    };
    slowMoCleanup = () => {
      video.removeEventListener('timeupdate', alTiempo);
      video.playbackRate = velPrevia;
      detenerAnimacionRastro();
    };
    video.addEventListener('timeupdate', alTiempo);
    video.currentTime = tIni;
    video.playbackRate = 0.5;
    video.play().then(() => iniciarAnimacionRastro()).catch(() => {});
  }

  async function aplicarItem(accionId, { silencioso = false } = {}) {
    const item = cola.get(accionId);
    if (!item || !item.detectado) return false;
    const ajustarTiempo = Boolean(getPrefs().iaAjustarTiempoAtaque !== false && item.tiempoGolpeo > 0);
    const ok = await onAplicarDireccion(item, { ajustarTiempo });
    if (ok) {
      item.estado = 'aplicado';
      if (seleccionadoId === accionId) {
        detenerClipSlowMo();
        seleccionadoId = null;
        onResaltarAccion?.(null);
      }
      if (!silencioso) {
        const extraTiempo = ajustarTiempo ? ` · tiempo ${minuto(item.tiempoGolpeo)}` : '';
        showToast(`Dirección aplicada: ${etiquetaDireccion(item)}${extraTiempo}`, 'success');
        renderPanel();
        actualizarOverlay();
      }
    }
    return ok;
  }

  async function aplicarSeguros() {
    const umbral = Number(getPrefs().iaUmbralAuto) || 75;
    const candidatos = [...cola.values()].filter((it) => it.estado === 'pendiente' && it.detectado && it.confianza >= umbral);
    if (!candidatos.length) {
      showToast(`No hay ataques pendientes con confianza ≥ ${umbral}%`, 'info');
      return;
    }
    let aplicados = 0;
    for (const it of candidatos) {
      if (await aplicarItem(it.accionId, { silencioso: true })) aplicados++;
    }
    showToast(`${aplicados} dirección(es) aplicada(s) automáticamente`, 'success');
    renderPanel();
    actualizarOverlay();
  }

  async function ejecutarAnalisis({ setNumero = null, accionIds = null, autoAplicar = false } = {}) {
    if (analizarEnCurso) return;
    const state = getState();
    const cfg = getIaConfig();
    const prefs = getPrefs();
    const motor = prefs.iaMotor === 'local' ? 'local' : 'gemini';
    if (motor === 'local' && !cfg.esquinas) {
      showToast('Calibra primero las 4 esquinas de la pista en la pestaña «Campo»', 'warning');
      tabActiva = 'campo';
      renderPanel();
      return;
    }
    if (motor === 'gemini' && !estadoGemini?.tieneApiKey) {
      showToast('Introduce y guarda tu API Key de Gemini antes de analizar', 'warning');
      tabActiva = 'ataques';
      renderPanel();
      return;
    }
    if (!state?.partido?.video_url || state.partido.video_tipo === 'ninguno') {
      showToast('Este partido no tiene vídeo configurado', 'warning');
      return;
    }
    if (!document.getElementById('local-video') && state.partido.video_tipo === 'youtube') {
      showToast('Para analizar ataques de YouTube, usa «Descargar y Ver Localmente»', 'warning');
      return;
    }

    analizarEnCurso = true;
    progreso = { actual: 0, total: 0, porcentaje: 0, texto: 'Preparando vídeo...' };
    if (!autoAplicar) {
      tabActiva = 'ataques';
      renderPanel();
    }

    window.apiPista.onIaDescarga?.((p) => {
      progreso = { actual: 0, total: 0, porcentaje: Math.round(p?.percent || 0), texto: `Descargando: ${p?.text || ''}` };
      actualizarProgresoDOM();
    });
    window.apiPista.onIaModeloProgreso?.((p) => {
      progreso = {
        actual: 0,
        total: 0,
        porcentaje: Math.round(p?.porcentaje || 0),
        texto: `Descargando modelo IA: ${Math.round(p?.porcentaje || 0)}%`
      };
      actualizarProgresoDOM();
    });
    window.apiPista.onIaProgreso?.((p) => {
      progreso = {
        actual: p.actual,
        total: p.total,
        porcentaje: p.porcentaje,
        texto: `Analizando ${p.actual}/${p.total}…`
      };
      if (p.resultado) registrarResultado(p.resultado);
      actualizarProgresoDOM();
    });

    try {
      const res = await window.apiPista.analizarAtaquesIA({
        partidoId: state.partidoId,
        iaConfig: cfg,
        motor,
        setNumero,
        accionIds,
        soloSinDireccion: accionIds ? false : soloSinDireccion,
        ventanaAntes: Number(prefs.iaVentanaAntes) || 4.5,
        ventanaDespues: Number(prefs.iaVentanaDespues) || 1.0,
        direccionModo: getModoDireccion()
      });

      if (res?.resultados?.length) {
        for (const r of res.resultados) registrarResultado(r);
        if (autoAplicar || prefs.iaAutoAnalizarAlGuardar) {
          const umbral = Number(prefs.iaUmbralAuto) || 75;
          let autoCount = 0;
          for (const r of res.resultados) {
            if (autoAplicar && r.detectado && r.confianza >= umbral) {
              if (await aplicarItem(r.accionId, { silencioso: true })) autoCount++;
            }
          }
          if (autoCount > 0) showToast(`IA: ${autoCount} ataque(s) rellenado(s) automáticamente`, 'success');
        }
        if (!autoAplicar) {
          showToast(
            res.cancelado
              ? `Análisis cancelado (${res.totalAnalizados} procesados)`
              : `IA completada: ${res.detectados}/${res.totalAnalizados} trayectorias detectadas`,
            res.cancelado ? 'info' : 'success'
          );
        }
      } else if (!autoAplicar) {
        showToast('No hay ataques con vídeo que cumplan el filtro', 'info');
      }
    } catch (err) {
      if (!autoAplicar) showToast(`Error en análisis IA: ${err.message || err}`, 'error');
    } finally {
      analizarEnCurso = false;
      progreso = { actual: 0, total: 0, porcentaje: 0, texto: '' };
      if (window.apiPista.estadoModeloIA) {
        window.apiPista.estadoModeloIA().then((est) => { estadoModelo = est; renderPanel(); }).catch(() => {});
      }
      renderPanel();
      actualizarOverlay();
    }
  }

  function registrarResultado(r) {
    const accion = (getState()?.acciones || []).find((a) => Number(a.id) === Number(r.accionId));
    if (!accion) return;
    cola.set(r.accionId, {
      ...r,
      dorsal: accion.dorsal,
      videoTimestamp: Number(accion.video_timestamp) || 0,
      marcador: `${accion.marcador_pre_local ?? 0}-${accion.marcador_pre_rival ?? 0}`,
      resultadoAccion: accion.resultado || '',
      estado: 'pendiente'
    });
  }

  function actualizarProgresoDOM() {
    const wrap = document.getElementById('ia-progreso-wrap');
    const bar = document.getElementById('ia-progreso-bar');
    const txt = document.getElementById('ia-progreso-txt');
    if (wrap) wrap.style.display = (analizarEnCurso || descargandoModelo) ? 'block' : 'none';
    if (bar) bar.style.width = `${Math.min(100, Math.max(0, progreso.porcentaje || 0))}%`;
    if (txt) txt.textContent = progreso.texto || `${progreso.porcentaje || 0}%`;
  }

  function seleccionarItem(accionId) {
    detenerClipSlowMo();
    if (seleccionadoId === accionId) {
      seleccionadoId = null;
      onResaltarAccion?.(null);
      actualizarOverlay();
      renderPanel();
      return;
    }
    const item = cola.get(accionId);
    if (!item) return;
    calibrando = false;
    seleccionadoId = accionId;
    const accion = (getState()?.acciones || []).find((a) => Number(a.id) === Number(accionId));
    const tAccion = accion ? (Number(accion.video_timestamp) || 0) : (Number(item.videoTimestamp) || 0);
    item.videoTimestamp = tAccion;
    const tSalto = item.tiempoGolpeo > 0 ? Math.max(0, item.tiempoGolpeo - 0.15) : Math.max(0, tAccion);
    const video = document.getElementById('local-video');
    if (video && tSalto >= 0) {
      video.pause();
      video.currentTime = tSalto;
      showToast(`Ataque #${item.dorsal} · ${minuto(tSalto)}`, 'info');
    } else if (tSalto > 0) {
      seekVideoTo?.(tSalto);
    }
    onResaltarAccion?.(accionId);
    actualizarOverlay();
    renderPanel();
  }

  function crearRevisionManual(accion) {
    const cfg = getIaConfig();
    const activa = esquinasEnTiempo(cfg, accion.video_timestamp);
    if (!activa) {
      showToast('Calibra primero la pista para marcar la dirección en el vídeo', 'warning');
      tabActiva = 'campo';
      renderPanel();
      return;
    }
    const ladoEquipo = ladoEquipoEnAccion(cfg, accion.set_numero, accion.marcador_pre_local, accion.marcador_pre_rival);
    const tf = crearTransformacionPista(activa.esquinas);
    let puntoOrigen = null;
    if (tf && Number(accion.zona_origen) > 0) {
      const pM = zonaAPuntoPista(Number(accion.zona_origen), { mitad: 'propia', ladoEquipo });
      const pV = pM ? proyectarPunto(tf.HPistaAVideo, pM.x, pM.y) : null;
      if (pV) puntoOrigen = { u: pV.x, v: pV.y };
    }
    cola.set(accion.id, {
      accionId: accion.id,
      setNumero: Number(accion.set_numero) || 1,
      ladoEquipo,
      dorsal: accion.dorsal,
      videoTimestamp: Number(accion.video_timestamp) || 0,
      marcador: `${accion.marcador_pre_local ?? 0}-${accion.marcador_pre_rival ?? 0}`,
      resultadoAccion: accion.resultado || '',
      detectado: false,
      confianza: 0,
      zonaOrigen: Number(accion.zona_origen) || 0,
      zonaDestino: Number(accion.zona_destino) || 0,
      subzonaDestino: accion.subzona_destino || '',
      conoDestino: Number(accion.cono_destino) || 0,
      puntoOrigen,
      puntoDestino: null,
      trayectoria: [],
      estado: 'pendiente',
      manual: true
    });
    tabActiva = 'ataques';
    seleccionarItem(accion.id);
    showToast('Haz clic en el vídeo para marcar el destino (Shift+clic para origen)', 'info');
  }

  async function aplicarCambiosTiempo(cambios, etiqueta) {
    if (!cambios.length) {
      showToast('No hay acciones que ajustar con ese filtro', 'info');
      return;
    }
    const snapshot = cambios.map((c) => ({ id: c.id, data: { video_timestamp: c.anterior } }));
    await window.apiPista.updateAccionesBatch(cambios.map((c) => ({ id: c.id, data: { video_timestamp: c.nuevo } })));
    ultimoDeshacerTiempos = { snapshot, etiqueta };
    await onAccionesModificadas();
    showToast(`${etiqueta}: ${cambios.length} acción(es) actualizada(s)`, 'success');
    renderPanel();
  }

  async function deshacerTiempos() {
    if (!ultimoDeshacerTiempos?.snapshot?.length) return;
    await window.apiPista.updateAccionesBatch(ultimoDeshacerTiempos.snapshot);
    const n = ultimoDeshacerTiempos.snapshot.length;
    ultimoDeshacerTiempos = null;
    await onAccionesModificadas();
    showToast(`Ajuste de tiempo deshecho (${n} acciones)`, 'info');
    renderPanel();
  }

  function renderTabCampo(cfg, state) {
    const setVista = getSetVista(state);
    const ladoVista = ladoDeSetVista(cfg, state, setVista);
    const numCalib = cfg.calibraciones.length;
    const tActual = Number(getVideoTimestamp?.()) || 0;
    const activaAhora = esquinasEnTiempo(cfg, tActual);
    const badgeTxt = numCalib === 0 ? `${icono('aviso')} Sin calibrar` : (numCalib === 1 ? `${icono('ok')} Pista calibrada` : `${icono('ok')} ${numCalib} calibraciones`);
    return `
      <div class="ia-seccion">
        <div class="ia-fila-estado">
          <span class="ia-badge ${numCalib ? 'ok' : 'pendiente'}">${badgeTxt}</span>
          <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
            <button type="button" class="btn btn-sm btn-primary" id="ia-btn-calibrar">${calibrando && calibrandoIndice !== null ? 'Editando…' : (numCalib ? `${icono('regla')} Recalibrar` : `${icono('regla')} Calibrar pista`)}</button>
            ${numCalib ? '<button type="button" class="btn btn-sm btn-secondary" id="ia-btn-cambio-camara" title="Añadir otra calibración si se movió la cámara a partir de este segundo">+ Cambio cámara aquí</button>' : ''}
          </div>
        </div>
        ${numCalib ? `
          <div class="ia-calib-lista">
            ${cfg.calibraciones.map((c, idx) => `
              <div class="ia-calib-item ${activaAhora?.indice === idx ? 'activa' : ''}">
                <button type="button" class="ia-tiempo-ir" data-calib-ir="${c.desde}" title="Saltar al inicio de esta calibración">
                  <span>Desde ${minuto(c.desde)}</span>
                  ${activaAhora?.indice === idx ? '<small>activa</small>' : ''}
                </button>
                <div class="ia-tiempo-btns">
                  <button type="button" data-calib-edit="${idx}" title="Editar esta calibración">${icono('editar')}</button>
                  <button type="button" data-calib-del="${idx}" title="Eliminar esta calibración">${icono('eliminar')}</button>
                </div>
              </div>`).join('')}
          </div>` : ''}
        <label class="ia-check">
          <input type="checkbox" id="ia-chk-malla" ${cfg.mostrarMalla ? 'checked' : ''} ${numCalib ? '' : 'disabled'}>
          <span>Mostrar malla y zonas en el vídeo (Set ${setVista}: <strong>${ladoVista === 'cerca' ? 'Cerca' : 'Lejos'}</strong>)</span>
        </label>
      </div>
      <div class="ia-seccion">
        <div class="ia-subtitulo">
          <span>Campo de tu equipo por set</span>
          <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-alternar" title="Alterna Cerca/Lejos desde el Set 1">${icono('alternar')} Alternar</button>
        </div>
        <div class="ia-campo-sets">
          ${[1, 2, 3, 4, 5].map((s) => {
            const lado = cfg.ladoSet[s] === 'lejos' ? 'lejos' : 'cerca';
            return `<button type="button" class="ia-set-pill ${s === setVista ? 'actual' : ''} ${lado}" data-set-lado="${s}" title="Clic para alternar campo del Set ${s}">
              <span>Set ${s}</span>
              <strong>${lado === 'cerca' ? '↓ Cerca' : '↑ Lejos'}</strong>
            </button>`;
          }).join('')}
        </div>
        <div class="ia-cambio-set5">
          <label class="ia-check">
            <input type="checkbox" id="ia-chk-set5" ${cfg.cambioSet5.activo ? 'checked' : ''}>
            <span>Cambio de campo en Set 5 al llegar a</span>
          </label>
          <input type="number" id="ia-inp-set5-pts" class="form-input ia-num-mini" min="1" max="14" value="${cfg.cambioSet5.puntoCambio}">
          <span>pts</span>
        </div>
      </div>`;
  }

  async function cargarEstadoGemini() {
    if (geminiCargando || !window.apiPista.getGeminiConfigIA) return;
    geminiCargando = true;
    try {
      estadoGemini = await window.apiPista.getGeminiConfigIA();
      if (tabActiva === 'ataques') renderPanel({ preservarFoco: true });
    } catch { /* noop */ } finally {
      geminiCargando = false;
    }
  }

  async function cargarEstadoModelo() {
    if (modeloCargando || !window.apiPista.estadoModeloIA) return;
    modeloCargando = true;
    try {
      estadoModelo = await window.apiPista.estadoModeloIA();
      if (tabActiva === 'ataques') renderPanel({ preservarFoco: true });
    } catch { /* noop */ } finally {
      modeloCargando = false;
    }
  }

  function renderTabAtaques(cfg, state, prefs) {
    const motor = prefs.iaMotor === 'local' ? 'local' : 'gemini';
    if (motor === 'gemini' && !estadoGemini && !geminiCargando) cargarEstadoGemini();
    if (motor === 'local' && !estadoModelo && !modeloCargando) cargarEstadoModelo();
    const setVista = getSetVista(state);
    const sets = setsDisponibles(state);
    const umbral = Number(prefs.iaUmbralAuto) || 75;
    const lista = [...cola.values()].filter((it) => {
      if (filtroCola === 'pendientes') return it.estado === 'pendiente';
      if (filtroCola === 'baja') return it.estado === 'pendiente' && (!it.detectado || it.confianza < umbral);
      return true;
    });
    const numPend = [...cola.values()].filter((it) => it.estado === 'pendiente').length;
    const numSeguros = [...cola.values()].filter((it) => it.estado === 'pendiente' && it.detectado && it.confianza >= umbral).length;
    const sinVideoLocal = !document.getElementById('local-video');
    const modListo = Boolean(estadoModelo?.listo);
    const modNombre = escapeHtml(estadoModelo?.nombre || 'VballNetV4c');
    const modBadge = descargandoModelo
      ? `<span class="ia-badge pendiente">${icono('cerebro')} Descargando…</span>`
      : modListo
        ? `<span class="ia-badge ok">${icono('cerebro')} ${modNombre} · Listo</span>`
        : `<span class="ia-badge pendiente">${icono('cerebro')} Modelo IA (~1 MB, gratis)</span>`;

    const gemListo = Boolean(estadoGemini?.tieneApiKey);
    const modelosGem = estadoGemini?.modelosDisponibles || [
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (recomendado)' },
      { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash Preview' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' }
    ];
    const modeloGemActual = estadoGemini?.modelo || modelosGem[0]?.id || 'gemini-3.8-flash';
    const puedeAnalizar = !analizarEnCurso && !sinVideoLocal && (motor === 'gemini' ? gemListo : Boolean(cfg.esquinas));

    const bloqueMotor = motor === 'gemini' ? `
      <div class="ia-fila-estado" style="margin-bottom:6px;">
        <span class="ia-badge ${gemListo ? 'ok' : 'pendiente'}">${gemListo ? `${icono('brillo')} Gemini listo (${escapeHtml(estadoGemini.apiKeyMask)})` : `${icono('aviso')} Configura API Key de Gemini`}</span>
        <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-probar-gemini" ${probandoGemini || (!gemListo) ? 'disabled' : ''}>${probandoGemini ? 'Probando…' : `${icono('ok')} Probar`}</button>
      </div>
      <div style="display:flex;gap:4px;margin-bottom:6px;">
        <input type="password" id="ia-inp-gemini-key" class="form-input" style="flex:1;font-size:12px;padding:4px 6px;" placeholder="${gemListo ? 'Cambiar API Key (AIza…)' : 'Pega tu API Key de Google AI Studio (AIza…)'}">
        <button type="button" class="btn btn-sm btn-primary" id="ia-btn-guardar-gemini">Guardar</button>
      </div>
      <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;">
        <select id="ia-sel-gemini-modelo" class="form-input" style="flex:1;font-size:12px;padding:4px 6px;">
          ${modelosGem.map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === modeloGemActual ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}
        </select>
      </div>
      ${!cfg.esquinas ? '<div class="ia-nota" style="margin-bottom:6px;">Consejo: calibra la pista en «Campo» para pasarle a Gemini las zonas Z1–Z9 exactas.</div>' : ''}
    ` : `
      <div class="ia-fila-estado" style="margin-bottom:6px;">
        ${modBadge}
        <div style="display:flex;gap:4px;">
          ${!modListo ? `<button type="button" class="btn btn-sm btn-secondary" id="ia-btn-descargar-modelo" ${descargandoModelo || analizarEnCurso ? 'disabled' : ''}>${icono('importar')} Descargar</button>` : ''}
          <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-modelo-local" title="Seleccionar archivo .onnx local" ${descargandoModelo || analizarEnCurso ? 'disabled' : ''}>${icono('carpeta')} .onnx</button>
        </div>
      </div>
    `;

    return `
      <div class="ia-seccion">
        <div class="ia-filtros" style="margin-bottom:8px;">
          <button type="button" class="ia-filtro-btn ${motor === 'gemini' ? 'active' : ''}" data-ia-motor="gemini">${icono('brillo')} Gemini API</button>
          <button type="button" class="ia-filtro-btn ${motor === 'local' ? 'active' : ''}" data-ia-motor="local">${icono('portatil')} Local (VballNet)</button>
        </div>
        ${bloqueMotor}
        ${sinVideoLocal ? '<div class="ia-aviso">Usa un vídeo local (o descarga el de YouTube) para ejecutar la detección automática.</div>' : ''}
        <div class="ia-botones-analisis" style="grid-template-columns: auto 1fr 1fr;">
          <select id="ia-set-analizar" class="form-input" style="padding:4px 6px;font-size:12px" title="Set a analizar">
            ${sets.map((s) => `<option value="${s}" ${s === setVista ? 'selected' : ''}>S${s}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm btn-primary" id="ia-btn-analizar-set" ${puedeAnalizar ? '' : 'disabled'}>${icono('reproducir')} Analizar Set ${setVista}</button>
          <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-analizar-partido" ${puedeAnalizar ? '' : 'disabled'}>${icono('reproducir')} Todo</button>
        </div>
        <label class="ia-check">
          <input type="checkbox" id="ia-chk-solo-sin" ${soloSinDireccion ? 'checked' : ''}>
          <span>Solo ataques sin dirección asignada</span>
        </label>
        <div id="ia-progreso-wrap" class="ia-progreso-wrap" style="display:${analizarEnCurso || descargandoModelo ? 'block' : 'none'}">
          <div class="ia-progreso"><div id="ia-progreso-bar" style="width:${progreso.porcentaje || 0}%"></div></div>
          <div class="ia-progreso-pie">
            <span id="ia-progreso-txt">${escapeHtml(progreso.texto || `${progreso.porcentaje || 0}%`)}</span>
            <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-cancelar">${icono('cerrar')} Cancelar</button>
          </div>
        </div>
        <details class="ia-detalles">
          <summary>Ajustes de detección</summary>
          <div class="ia-grid-ajustes">
            <label>Antes (s)<input type="number" id="ia-pref-antes" class="form-input ia-num-mini" step="0.5" min="0.5" max="8" value="${prefs.iaVentanaAntes ?? 4.5}"></label>
            <label>Después (s)<input type="number" id="ia-pref-despues" class="form-input ia-num-mini" step="0.5" min="0.5" max="8" value="${prefs.iaVentanaDespues ?? 1.0}"></label>
            <label>Umbral (%)<input type="number" id="ia-pref-umbral" class="form-input ia-num-mini" step="5" min="30" max="99" value="${umbral}"></label>
          </div>
          <label class="ia-check">
            <input type="checkbox" id="ia-pref-auto" ${prefs.iaAutoAnalizarAlGuardar ? 'checked' : ''}>
            <span>Auto-analizar ataques al guardar punto</span>
          </label>
          <label class="ia-check">
            <input type="checkbox" id="ia-pref-ajustar-t" ${prefs.iaAjustarTiempoAtaque !== false ? 'checked' : ''}>
            <span>Corregir tiempo del ataque al golpeo detectado</span>
          </label>
        </details>
      </div>
      <div class="ia-seccion">
        <div class="ia-subtitulo">
          <span>Revisión (${numPend} pendientes)</span>
          ${numSeguros > 0 ? `<button type="button" class="btn btn-sm btn-primary" id="ia-btn-aplicar-seguros">${icono('ok')} Aplicar ≥${umbral}% (${numSeguros})</button>` : ''}
        </div>
        <div class="ia-filtros">
          <button type="button" class="ia-filtro-btn ${filtroCola === 'pendientes' ? 'active' : ''}" data-filtro="pendientes">Pendientes</button>
          <button type="button" class="ia-filtro-btn ${filtroCola === 'baja' ? 'active' : ''}" data-filtro="baja">Baja conf.</button>
          <button type="button" class="ia-filtro-btn ${filtroCola === 'todos' ? 'active' : ''}" data-filtro="todos">Todos</button>
        </div>
        <div class="ia-cola">
          ${lista.length ? lista.map((it) => {
            const diffT = (it.detectado && it.tiempoGolpeo > 0 && it.videoTimestamp > 0) ? round2(it.tiempoGolpeo - it.videoTimestamp) : null;
            const infoTiempo = (it.detectado && it.tiempoGolpeo > 0)
              ? `<div class="ia-nota">${icono('cronometro')} ${minuto(it.tiempoGolpeo)}${diffT !== null && Math.abs(diffT) >= 0.1 ? ` (${diffT > 0 ? '+' : ''}${diffT}s)` : ''}</div>`
              : '';
            return `
            <div class="ia-card-ataque ${seleccionadoId === it.accionId ? 'seleccionada' : ''} ${it.estado === 'aplicado' ? 'aplicada' : ''}" data-ia-id="${it.accionId}">
              <div class="ia-card-cab">
                <span><strong>#${it.dorsal}</strong> · S${it.setNumero} (${it.marcador}) · ${it.ladoEquipo === 'cerca' ? '↓' : '↑'}</span>
                <span class="ia-confianza ${it.detectado ? claseConfianza(it.confianza) : 'baja'}">${it.manual ? 'Manual' : (it.detectado ? `${it.confianza}%` : 'Sin det.')}</span>
              </div>
              <div class="ia-card-dir">${it.detectado ? escapeHtml(etiquetaDireccion(it)) : escapeHtml(it.motivo || 'Pulsa Ver para marcar en vídeo')}</div>
              ${it.detectado && it.motivo ? `<div class="ia-nota">${escapeHtml(it.motivo)}</div>` : ''}
              ${infoTiempo}
              <div class="ia-card-btns">
                <button type="button" class="btn btn-sm btn-secondary" data-ia-ver="${it.accionId}">${seleccionadoId === it.accionId ? 'Ocultar' : `${icono('reproducir')} Ver`}</button>
                ${it.detectado && it.tiempoGolpeo > 0 ? `<button type="button" class="btn btn-sm btn-secondary" data-ia-slow="${it.accionId}" title="Reproducir el ataque a cámara lenta (0.5×)">${icono('restablecer')} 0.5×</button>` : ''}
                <button type="button" class="btn btn-sm btn-primary" data-ia-aplicar="${it.accionId}" ${!it.detectado || it.estado === 'aplicado' ? 'disabled' : ''}>${it.estado === 'aplicado' ? `${icono('ok')} Hecho` : `${icono('ok')} Aplicar`}</button>
                <button type="button" class="btn btn-sm btn-secondary" data-ia-quitar="${it.accionId}" title="Descartar">${icono('cerrar')}</button>
              </div>
            </div>`;
          }).join('') : '<p class="modulo-vacio" style="padding:6px 0">Pulsa «Analizar» para detectar direcciones de ataque o elige un ataque en el historial.</p>'}
        </div>
      </div>`;
  }

  function renderTabTiempos(state) {
    const acciones = state?.acciones || [];
    const sets = setsDisponibles(state);
    const setVista = getSetVista(state);
    const alcanceObj = getAlcanceTiempos(state);
    const previas = calcularDesplazamientoLote(acciones, {
      alcance: alcanceObj.alcance,
      setNumero: alcanceObj.setNumero,
      tipoFiltro: tiemposFiltroTipo,
      deltaSegundos: tiemposDelta
    });

    const delSetFino = acciones.filter((a) => {
      if (Number(a.set_numero) !== setVista) return false;
      if (!(Number(a.video_timestamp) > 0)) return false;
      if (tiemposListaTipo === 'saques') return esAccionSaque(a);
      if (tiemposListaTipo === 'ataques') return esAccionAtaque(a);
      return esAccionFinalizadora(a);
    });

    return `
      <div class="ia-aviso" style="color:var(--text-secondary);background:rgba(59,130,246,0.1);border-color:rgba(59,130,246,0.3);">
        El tiempo real de los ataques lo corrige la IA al analizar y aplicar. Los desfases automáticos al guardar están en Ajustes.
      </div>

      <div class="ia-seccion">
        <div class="ia-subtitulo">
          <span>Ajuste rápido en lote</span>
          ${ultimoDeshacerTiempos ? `<button type="button" class="btn btn-sm btn-secondary" id="ia-t-deshacer">${icono('deshacer')} Deshacer</button>` : ''}
        </div>
        <div class="ia-fila-selects">
          <select id="ia-t-alcance" class="form-input">
            <option value="partido" ${alcanceObj.valor === 'partido' ? 'selected' : ''}>Todo el partido</option>
            ${sets.map((s) => `<option value="${s}" ${alcanceObj.valor === String(s) ? 'selected' : ''}>Set ${s}</option>`).join('')}
          </select>
          <select id="ia-t-tipo" class="form-input">
            <option value="saques" ${tiemposFiltroTipo === 'saques' ? 'selected' : ''}>Saques</option>
            <option value="finalizadoras" ${tiemposFiltroTipo === 'finalizadoras' ? 'selected' : ''}>Finalizadoras</option>
            <option value="ataques" ${tiemposFiltroTipo === 'ataques' ? 'selected' : ''}>Ataques</option>
            <option value="todas" ${tiemposFiltroTipo === 'todas' ? 'selected' : ''}>Todas</option>
          </select>
        </div>
        <div class="ia-deltas-rapidos">
          ${[-2, -1, -0.5, 0.5, 1, 2].map((d) => `<button type="button" class="btn btn-sm ${Number(tiemposDelta) === d ? 'btn-primary' : 'btn-secondary'}" data-t-delta="${d}">${d > 0 ? '+' : ''}${d}s</button>`).join('')}
        </div>
        <div class="ia-fila-aplicar">
          <input type="number" id="ia-t-delta-input" class="form-input ia-num-mini" step="0.1" min="-30" max="30" value="${tiemposDelta}">
          <span class="ia-nota">${previas.totalAfectadas} acción(es)</span>
          <button type="button" class="btn btn-sm btn-primary" id="ia-t-aplicar" ${!previas.totalAfectadas || !tiemposDelta ? 'disabled' : ''}>Aplicar</button>
        </div>
      </div>

      <div class="ia-seccion">
        <div class="ia-subtitulo"><span>Alinear saques con silbatos</span></div>
        <div class="ia-fila-aplicar">
          <label class="ia-inline-lbl">Margen +<input type="number" id="ia-t-margen-silb" class="form-input ia-num-mini" step="0.1" min="0" max="10" value="${tiemposMargenSilbato}">s</label>
          <button type="button" class="btn btn-sm btn-secondary" id="ia-t-preview-silb">${icono('objetivo')} Buscar</button>
        </div>
        ${previewSilbatos ? `
          <div class="ia-aviso">
            ${previewSilbatos.cambios.length} saque(s) coinciden (${previewSilbatos.sinCoincidencia} sin pitido cerca).
            ${previewSilbatos.cambios.length ? `<button type="button" class="btn btn-sm btn-primary" id="ia-t-aplicar-silb" style="margin-left:6px">${icono('ok')} Aplicar</button>` : ''}
          </div>` : ''}
      </div>

      <div class="ia-seccion">
        <div class="ia-subtitulo">
          <span>Ajuste fino</span>
          <div style="display:flex;gap:4px">
            <select id="ia-t-lista-set" class="form-input" style="width:auto;padding:2px 6px;font-size:11px">
              ${sets.map((s) => `<option value="${s}" ${s === setVista ? 'selected' : ''}>Set ${s}</option>`).join('')}
            </select>
            <select id="ia-t-lista-tipo" class="form-input" style="width:auto;padding:2px 6px;font-size:11px">
              <option value="saques" ${tiemposListaTipo === 'saques' ? 'selected' : ''}>Saques</option>
              <option value="finalizadoras" ${tiemposListaTipo === 'finalizadoras' ? 'selected' : ''}>Finalizadoras</option>
              <option value="ataques" ${tiemposListaTipo === 'ataques' ? 'selected' : ''}>Ataques</option>
            </select>
          </div>
        </div>
        <div class="ia-tiempos-lista">
          ${delSetFino.length ? delSetFino.slice(-20).reverse().map((a) => `
            <div class="ia-tiempo-fila">
              <button type="button" class="ia-tiempo-ir" data-t-ir="${a.video_timestamp}" title="Saltar en el vídeo">
                <span>${minuto(a.video_timestamp)}</span>
                <strong>${a.tipo_accion === 'rival' ? 'RIVAL' : `#${a.dorsal} ${a.tipo_accion.slice(0, 3).toUpperCase()}`}</strong>
                <small>${a.marcador_local}-${a.marcador_rival}</small>
              </button>
              <div class="ia-tiempo-btns">
                <button type="button" data-t-id="${a.id}" data-t-step="-1">-1</button>
                <button type="button" data-t-id="${a.id}" data-t-step="-0.5">-0.5</button>
                <button type="button" data-t-aqui="${a.id}" title="Usar tiempo actual del vídeo">${icono('ubicacion')}</button>
                <button type="button" data-t-id="${a.id}" data-t-step="0.5">+0.5</button>
                <button type="button" data-t-id="${a.id}" data-t-step="1">+1</button>
              </div>
            </div>`).join('') : '<p class="modulo-vacio" style="padding:4px 0">Sin acciones en este set.</p>'}
        </div>
      </div>`;
  }

  function renderPanel({ preservarFoco = false } = {}) {
    const cont = document.getElementById('mod-iaAtaques');
    if (!cont) return;
    if (preservarFoco && cont.contains(document.activeElement) && ['INPUT', 'SELECT'].includes(document.activeElement?.tagName)) {
      return;
    }
    const state = getState();
    const cfg = getIaConfig();
    const prefs = getPrefs();

    cont.innerHTML = `
      <div class="ia-panel">
        <div class="ia-tabs">
          <button type="button" class="ia-tab ${tabActiva === 'campo' ? 'active' : ''}" data-ia-tab="campo">${icono('regla')} Campo</button>
          <button type="button" class="ia-tab ${tabActiva === 'ataques' ? 'active' : ''}" data-ia-tab="ataques">${icono('ia')} Ataques IA</button>
          <button type="button" class="ia-tab ${tabActiva === 'tiempos' ? 'active' : ''}" data-ia-tab="tiempos">${icono('cronometro')} Tiempos</button>
        </div>
        <div class="ia-tab-cuerpo">
          ${tabActiva === 'campo' ? renderTabCampo(cfg, state) : tabActiva === 'ataques' ? renderTabAtaques(cfg, state, prefs) : renderTabTiempos(state)}
        </div>
      </div>`;

    enlazarEventosPanel(cont);
  }

  function enlazarEventosPanel(cont) {
    cont.querySelectorAll('[data-ia-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tabActiva = btn.dataset.iaTab;
        renderPanel();
      });
    });

    cont.querySelector('#ia-btn-calibrar')?.addEventListener('click', () => {
      if (calibrando) salirCalibracion();
      else {
        const cfg = getIaConfig();
        const activa = esquinasEnTiempo(cfg, Number(getVideoTimestamp?.()) || 0);
        iniciarCalibracion({ indice: activa ? activa.indice : null });
      }
    });
    cont.querySelector('#ia-btn-cambio-camara')?.addEventListener('click', () => {
      iniciarCalibracion({ indice: null, desde: Math.max(0, round2(Number(getVideoTimestamp?.()) || 0)) });
    });
    cont.querySelectorAll('[data-calib-ir]').forEach((btn) => {
      btn.addEventListener('click', () => seekVideoTo?.(Number(btn.dataset.calibIr)));
    });
    cont.querySelectorAll('[data-calib-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.calibEdit);
        const cfg = getIaConfig();
        const cal = cfg.calibraciones[idx];
        if (!cal) return;
        const video = document.getElementById('local-video');
        if (video) { video.pause(); video.currentTime = cal.desde; }
        iniciarCalibracion({ indice: idx });
      });
    });
    cont.querySelectorAll('[data-calib-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.dataset.calibDel);
        const cfg = getIaConfig();
        const cal = cfg.calibraciones[idx];
        if (!cal) return;
        if (!confirm(`¿Eliminar la calibración desde ${minuto(cal.desde)}?`)) return;
        const nuevo = eliminarCalibracion(cfg, idx);
        await guardarIaConfig({ calibraciones: nuevo.calibraciones });
        showToast('Calibración eliminada', 'info');
      });
    });
    cont.querySelector('#ia-chk-malla')?.addEventListener('change', (e) => {
      guardarIaConfig({ mostrarMalla: e.target.checked });
    });
    cont.querySelector('#ia-btn-alternar')?.addEventListener('click', () => {
      const cfg = getIaConfig();
      const nuevoSet1 = cfg.ladoSet[1] === 'cerca' ? 'lejos' : 'cerca';
      guardarIaConfig({ ladoSet: generarLadosAlternos(nuevoSet1) });
      showToast(`Set 1: ${nuevoSet1 === 'cerca' ? 'Cerca' : 'Lejos'} (sets alternados)`, 'info');
    });
    cont.querySelectorAll('[data-set-lado]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const s = Number(btn.dataset.setLado);
        setSeleccionado = s;
        const cfg = getIaConfig();
        const lado = cfg.ladoSet[s] === 'cerca' ? 'lejos' : 'cerca';
        guardarIaConfig({ ladoSet: { ...cfg.ladoSet, [s]: lado } });
      });
    });
    cont.querySelector('#ia-chk-set5')?.addEventListener('change', (e) => {
      const cfg = getIaConfig();
      guardarIaConfig({ cambioSet5: { ...cfg.cambioSet5, activo: e.target.checked } });
    });
    cont.querySelector('#ia-inp-set5-pts')?.addEventListener('change', (e) => {
      const cfg = getIaConfig();
      const puntoCambio = Math.max(1, Math.min(14, Math.round(Number(e.target.value) || 8)));
      guardarIaConfig({ cambioSet5: { ...cfg.cambioSet5, puntoCambio } });
    });

    cont.querySelectorAll('[data-ia-motor]').forEach((btn) => {
      btn.addEventListener('click', () => {
        savePrefs({ iaMotor: btn.dataset.iaMotor === 'local' ? 'local' : 'gemini' });
        renderPanel();
      });
    });
    cont.querySelector('#ia-btn-guardar-gemini')?.addEventListener('click', async () => {
      const inp = cont.querySelector('#ia-inp-gemini-key');
      const sel = cont.querySelector('#ia-sel-gemini-modelo');
      const key = String(inp?.value || '').trim();
      const modelo = sel?.value;
      if (!key && !estadoGemini?.tieneApiKey) {
        showToast('Pega primero tu API Key de Gemini', 'warning');
        return;
      }
      try {
        const datos = key ? { apiKey: key, modelo } : { modelo };
        estadoGemini = await window.apiPista.setGeminiConfigIA(datos);
        if (inp) inp.value = '';
        showToast('Configuración de Gemini guardada', 'success');
        renderPanel();
      } catch (err) {
        showToast(`Error guardando Gemini: ${err.message || err}`, 'error');
      }
    });
    cont.querySelector('#ia-sel-gemini-modelo')?.addEventListener('change', async (e) => {
      try {
        estadoGemini = await window.apiPista.setGeminiConfigIA({ modelo: e.target.value });
      } catch { /* noop */ }
    });
    cont.querySelector('#ia-btn-probar-gemini')?.addEventListener('click', async () => {
      if (probandoGemini || !window.apiPista.probarGeminiIA) return;
      const inp = cont.querySelector('#ia-inp-gemini-key');
      const sel = cont.querySelector('#ia-sel-gemini-modelo');
      const key = String(inp?.value || '').trim();
      probandoGemini = true;
      renderPanel();
      try {
        const res = await window.apiPista.probarGeminiIA({ apiKey: key || undefined, modelo: sel?.value });
        if (window.apiPista.getGeminiConfigIA) estadoGemini = await window.apiPista.getGeminiConfigIA();
        showToast(`Gemini conectado (${res.modelo})`, 'success');
      } catch (err) {
        showToast(`Error probando Gemini: ${err.message || err}`, 'error');
      } finally {
        probandoGemini = false;
        renderPanel();
      }
    });
    cont.querySelector('#ia-btn-descargar-modelo')?.addEventListener('click', async () => {
      if (descargandoModelo || !window.apiPista.descargarModeloIA) return;
      descargandoModelo = true;
      progreso = { actual: 0, total: 0, porcentaje: 0, texto: 'Descargando modelo IA: 0%' };
      renderPanel();
      window.apiPista.onIaModeloProgreso?.((p) => {
        progreso = {
          actual: 0,
          total: 0,
          porcentaje: Math.round(p?.porcentaje || 0),
          texto: `Descargando modelo IA: ${Math.round(p?.porcentaje || 0)}%`
        };
        actualizarProgresoDOM();
      });
      try {
        estadoModelo = await window.apiPista.descargarModeloIA();
        showToast(`Modelo ${estadoModelo?.nombre || 'VballNetV4c'} descargado y listo`, 'success');
      } catch (err) {
        showToast(`No se pudo descargar el modelo: ${err.message || err}`, 'error');
      } finally {
        descargandoModelo = false;
        progreso = { actual: 0, total: 0, porcentaje: 0, texto: '' };
        renderPanel();
      }
    });
    cont.querySelector('#ia-btn-modelo-local')?.addEventListener('click', async () => {
      if (!window.apiPista.elegirModeloLocalIA) return;
      try {
        const res = await window.apiPista.elegirModeloLocalIA();
        if (res) {
          estadoModelo = res;
          showToast(`Modelo cargado: ${res.nombre}`, 'success');
          renderPanel();
        }
      } catch (err) {
        showToast(`Modelo no válido: ${err.message || err}`, 'error');
      }
    });
    cont.querySelector('#ia-set-analizar')?.addEventListener('change', (e) => {
      setSeleccionado = Number(e.target.value) || 1;
      renderPanel();
      actualizarOverlay();
    });
    cont.querySelector('#ia-btn-analizar-set')?.addEventListener('click', () => {
      ejecutarAnalisis({ setNumero: getSetVista(getState()) });
    });
    cont.querySelector('#ia-btn-analizar-partido')?.addEventListener('click', () => {
      ejecutarAnalisis({ setNumero: null });
    });
    cont.querySelector('#ia-btn-cancelar')?.addEventListener('click', () => {
      window.apiPista.cancelarAnalisisIA?.();
    });
    cont.querySelector('#ia-chk-solo-sin')?.addEventListener('change', (e) => {
      soloSinDireccion = e.target.checked;
    });
    cont.querySelector('#ia-pref-antes')?.addEventListener('change', (e) => {
      savePrefs({ iaVentanaAntes: Math.max(0.5, Math.min(8, Number(e.target.value) || 4.5)) });
    });
    cont.querySelector('#ia-pref-despues')?.addEventListener('change', (e) => {
      savePrefs({ iaVentanaDespues: Math.max(0.5, Math.min(8, Number(e.target.value) || 1.0)) });
    });
    cont.querySelector('#ia-pref-umbral')?.addEventListener('change', (e) => {
      savePrefs({ iaUmbralAuto: Math.max(30, Math.min(99, Math.round(Number(e.target.value) || 75))) });
      renderPanel();
    });
    cont.querySelector('#ia-pref-auto')?.addEventListener('change', (e) => {
      savePrefs({ iaAutoAnalizarAlGuardar: e.target.checked });
    });
    cont.querySelector('#ia-pref-ajustar-t')?.addEventListener('change', (e) => {
      savePrefs({ iaAjustarTiempoAtaque: e.target.checked });
    });
    cont.querySelector('#ia-btn-aplicar-seguros')?.addEventListener('click', aplicarSeguros);
    cont.querySelectorAll('[data-filtro]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filtroCola = btn.dataset.filtro;
        renderPanel();
      });
    });
    cont.querySelectorAll('[data-ia-ver]').forEach((btn) => {
      btn.addEventListener('click', () => seleccionarItem(Number(btn.dataset.iaVer)));
    });
    cont.querySelectorAll('[data-ia-slow]').forEach((btn) => {
      btn.addEventListener('click', () => reproducirClipSlowMo(Number(btn.dataset.iaSlow)));
    });
    cont.querySelectorAll('[data-ia-aplicar]').forEach((btn) => {
      btn.addEventListener('click', () => aplicarItem(Number(btn.dataset.iaAplicar)));
    });
    cont.querySelectorAll('[data-ia-quitar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.iaQuitar);
        cola.delete(id);
        if (seleccionadoId === id) {
          detenerClipSlowMo();
          seleccionadoId = null;
          onResaltarAccion?.(null);
        }
        renderPanel();
        actualizarOverlay();
      });
    });

    cont.querySelector('#ia-t-alcance')?.addEventListener('change', (e) => {
      tiemposFiltroAlcance = e.target.value;
      renderPanel();
    });
    cont.querySelector('#ia-t-tipo')?.addEventListener('change', (e) => {
      tiemposFiltroTipo = e.target.value;
      renderPanel();
    });
    cont.querySelectorAll('[data-t-delta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tiemposDelta = Number(btn.dataset.tDelta);
        renderPanel();
      });
    });
    cont.querySelector('#ia-t-delta-input')?.addEventListener('change', (e) => {
      tiemposDelta = Math.max(-30, Math.min(30, round2(Number(e.target.value) || 0)));
      renderPanel();
    });
    cont.querySelector('#ia-t-aplicar')?.addEventListener('click', () => {
      const state = getState();
      const alcanceObj = getAlcanceTiempos(state);
      const res = calcularDesplazamientoLote(state?.acciones || [], {
        alcance: alcanceObj.alcance,
        setNumero: alcanceObj.setNumero,
        tipoFiltro: tiemposFiltroTipo,
        deltaSegundos: tiemposDelta
      });
      aplicarCambiosTiempo(res.cambios, `Desplazamiento ${tiemposDelta > 0 ? '+' : ''}${tiemposDelta}s`);
    });
    cont.querySelector('#ia-t-deshacer')?.addEventListener('click', deshacerTiempos);

    cont.querySelector('#ia-t-margen-silb')?.addEventListener('change', (e) => {
      tiemposMargenSilbato = Math.max(0, Math.min(10, round2(Number(e.target.value) || 1.5)));
      previewSilbatos = null;
    });
    cont.querySelector('#ia-t-preview-silb')?.addEventListener('click', async () => {
      const ruta = getVideoPath?.();
      if (!ruta || !document.getElementById('local-video')) {
        showToast('Los silbatos solo funcionan con vídeo local (o descargado de YouTube)', 'warning');
        return;
      }
      try {
        let silbatos = (await window.api.getWhistles?.(ruta)) || [];
        if (!silbatos.length && window.api.analyzeWhistles) {
          showToast('Analizando silbatos del vídeo…', 'info');
          silbatos = (await window.api.analyzeWhistles(ruta)) || [];
        }
        if (!silbatos.length) {
          showToast('No se detectaron silbatos en este vídeo', 'warning');
          return;
        }
        const state = getState();
        const alcanceObj = getAlcanceTiempos(state);
        previewSilbatos = alinearSaquesConSilbatos(state?.acciones || [], silbatos, {
          alcance: alcanceObj.alcance,
          setNumero: alcanceObj.setNumero,
          margenTrasSilbato: tiemposMargenSilbato
        });
        renderPanel();
      } catch (err) {
        showToast(`No se pudieron leer los silbatos: ${err.message || err}`, 'error');
      }
    });
    cont.querySelector('#ia-t-aplicar-silb')?.addEventListener('click', async () => {
      if (!previewSilbatos?.cambios?.length) return;
      const cambios = previewSilbatos.cambios;
      previewSilbatos = null;
      await aplicarCambiosTiempo(cambios, 'Alineado con silbatos');
    });

    cont.querySelector('#ia-t-lista-set')?.addEventListener('change', (e) => {
      setSeleccionado = Number(e.target.value) || 1;
      renderPanel();
      actualizarOverlay();
    });
    cont.querySelector('#ia-t-lista-tipo')?.addEventListener('change', (e) => {
      tiemposListaTipo = e.target.value;
      renderPanel();
    });
    cont.querySelectorAll('[data-t-ir]').forEach((btn) => {
      btn.addEventListener('click', () => seekVideoTo?.(Number(btn.dataset.tIr)));
    });
    cont.querySelectorAll('[data-t-step]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.tId);
        const step = Number(btn.dataset.tStep);
        const acc = (getState()?.acciones || []).find((a) => Number(a.id) === id);
        if (!acc) return;
        const nuevo = Math.max(0, round2((Number(acc.video_timestamp) || 0) + step));
        await window.apiPista.updateAccionPista(id, { video_timestamp: nuevo });
        await onAccionesModificadas();
        renderPanel();
      });
    });
    cont.querySelectorAll('[data-t-aqui]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.tAqui);
        const nuevo = Math.max(0, round2(Number(getVideoTimestamp?.()) || 0));
        await window.apiPista.updateAccionPista(id, { video_timestamp: nuevo });
        await onAccionesModificadas();
        showToast(`Tiempo fijado en ${minuto(nuevo)}`, 'info');
        renderPanel();
      });
    });
  }

    enlazarTiempoVideo();
    return {
    renderPanel,
    actualizarOverlay,
    iniciarCalibracion,
    salirCalibracion,
    revisarAccionManual: crearRevisionManual,
    analizarRecienGuardados: (accionIds) => {
      const cfg = getIaConfig();
      if (!cfg.calibraciones.length || !document.getElementById('local-video') || !accionIds?.length) return;
      ejecutarAnalisis({ accionIds, autoAplicar: true });
    },
    destroy: () => {
      detenerClipSlowMo();
      if (analizarEnCurso) window.apiPista.cancelarAnalisisIA?.();
      onResaltarAccion?.(null);
      destruirOverlay();
    }
  };
}
