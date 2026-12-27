import { router } from '../../router.js';
import { minutoPartido, normalizarInicio } from '../../utils/minuto-partido.js';
import { showToast, escapeHtml } from '../../utils/helpers.js';
import { getPrefs, savePrefs } from '../../utils/theme.js';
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
  mallaPistaEnVideo,
  mallaPista6ZonasEnVideo,
  esquinasEnTiempo,
  upsertCalibracion,
  eliminarCalibracion,
  clasificarVelocidadColocacion,
  etiquetaVelocidadColocacion
} from '../../utils/ia-pista-geometria.js';
import {
  calcularDesplazamientoLote,
  alinearSaquesConSilbatos
} from '../../utils/ajustes-tiempo-pista.js';
import { icono } from '../../utils/iconos.js';

const NOMBRES_ESQUINA = [
  '1 · Fondo izq (lejos)',
  '2 · Fondo der (lejos)',
  '3 · Fondo der (cerca)',
  '4 · Fondo izq (cerca)'
];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const round2 = (n) => Math.round(n * 100) / 100;

function rectanguloContenidoVideo(videoContainer, videoEl) {
  const cw = videoContainer.clientWidth || 1;
  const ch = videoContainer.clientHeight || 1;
  if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return { x: 0, y: 0, w: cw, h: ch };
  const vr = videoEl.videoWidth / videoEl.videoHeight;
  const cr = cw / ch;
  if (vr > cr) {
    const h = cw / vr;
    return { x: 0, y: (ch - h) / 2, w: cw, h };
  }
  const w = ch * vr;
  return { x: (cw - w) / 2, y: 0, w, h: ch };
}

function parsearTrayectoriaGuardada(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function recortarTrayectoriaHasta(pts, tActual) {
  if (!Array.isArray(pts) || pts.length < 2) return { puntos: [], cabeza: null, activo: false };
  if (tActual == null) return { puntos: pts, cabeza: null, activo: false };
  if (tActual < pts[0].t) return { puntos: [], cabeza: null, activo: false };
  if (tActual >= pts[pts.length - 1].t) return { puntos: pts, cabeza: null, activo: false };
  const salida = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p.t <= tActual) {
      salida.push(p);
    } else {
      const prev = pts[i - 1];
      const dt = Math.max(1e-4, p.t - prev.t);
      const a = clamp01((tActual - prev.t) / dt);
      const inter = { t: tActual, u: prev.u + (p.u - prev.u) * a, v: prev.v + (p.v - prev.v) * a };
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

export function registerIaPista() {
  router.register('ia-pista', async (container, params) => {
    const partidoId = Number(params?.partidoId);
    if (!Number.isInteger(partidoId)) {
      router.navigate('dashboard-pista');
      return;
    }

    let partido = await window.apiPista.getPartidoPista(partidoId);
    if (!partido) {
      showToast('Partido no encontrado', 'error');
      router.navigate('dashboard-pista');
      return;
    }
    let acciones = await window.apiPista.getAccionesPista(partidoId);
    let iaConfig = normalizarIaConfig(partido.ia_config);

    const inicioPartido = normalizarInicio(partido.video_inicio);
    const minuto = (t) => minutoPartido(t, inicioPartido);

    let videoLocalPath = '';
    if (partido.video_tipo === 'local' && partido.video_url) {
      videoLocalPath = partido.video_url;
    } else if (partido.video_tipo === 'youtube' && partido.video_url) {
      try {
        videoLocalPath = (await window.api.getYoutubeDescargado?.(partido.video_url)) || '';
      } catch { videoLocalPath = ''; }
    }

    let tabActiva = params?.tab || 'tiempos';
    let setSeleccionado = null;
    let calibrando = false;
    let calibrandoIndice = null;
    let calibrandoDesde = 0;
    let esquinasBorrador = [];
    let indiceDrag = -1;
    let analizarEnCurso = false;
    let progreso = { porcentaje: 0, texto: '' };
    let estadoGemini = null;
    let estadoModelo = null;
    let estadoEnsemble = null;
    let probandoGemini = false;
    let descargandoModelo = false;
    let seleccionado = null;
    let slowMoCleanup = null;
    let rafId = null;
    let resizeObs = null;

    const colas = {
      tiempos: new Map(),
      colocacion: new Map(),
      saques: new Map(),
      ataques_beta: new Map()
    };

    let filtroVelCol = 'todas';
    let tiemposTipoIA = 'ambos';
    let saquesTipoIA = 'ambos';
    let tiemposFiltroAlcance = 'partido';
    let tiemposFiltroTipo = 'finalizadoras';
    let tiemposDelta = -1;
    let tiemposMargenSilbato = 1.5;
    let previewSilbatos = null;
    let ultimoDeshacerTiempos = null;
    let soloPendientes = true;
    let betaAbierto = false;

    const setsDisponibles = () => {
      const nums = [...new Set(acciones.filter((a) => a.tipo_accion !== 'fin_set').map((a) => Number(a.set_numero)).filter((n) => Number.isInteger(n) && n > 0))].sort((a, b) => a - b);
      return nums.length ? nums : [1];
    };
    const getSetVista = () => {
      const disp = setsDisponibles();
      if (setSeleccionado != null && disp.includes(setSeleccionado)) return setSeleccionado;
      return disp[0];
    };
    const getVideoEl = () => container.querySelector('#ia-video-local');
    const getModoDireccion = () => (getPrefs().direccionAtaqueDV === 'conos' ? 'conos' : 'zonas');

    const contarAccionesModo = (modo, setNum = null) => {
      const tipos = modo === 'saques'
        ? (saquesTipoIA === 'saques' ? ['saque'] : saquesTipoIA === 'recepcion' ? ['recepcion'] : ['saque', 'recepcion'])
        : modo === 'tiempos'
          ? (tiemposTipoIA === 'saques' ? ['saque'] : tiemposTipoIA === 'ataques' ? ['ataque'] : ['saque', 'ataque'])
          : ['ataque'];
      return acciones.filter((a) => {
        if (!tipos.includes(a.tipo_accion)) return false;
        if (a.equipo === 'rival') return false;
        if (!(Number(a.video_timestamp) > 0)) return false;
        if (setNum && Number(a.set_numero) !== Number(setNum)) return false;
        if (soloPendientes) {
          if (modo === 'colocacion' && Number(a.tiempo_vuelo) > 0) return false;
          if (modo === 'saques' && Number(a.zona_origen) > 0 && Number(a.zona_destino) > 0) return false;
          if (modo === 'ataques_beta' && (Number(a.zona_destino) > 0 || Number(a.cono_destino) > 0)) return false;
        }
        return true;
      }).length;
    };

    async function recargarAcciones() {
      acciones = await window.apiPista.getAccionesPista(partidoId);
    }

    async function guardarIaConfig(parcial) {
      const base = { ...iaConfig, ...parcial };
      if (Array.isArray(parcial?.calibraciones)) base.esquinas = null;
      iaConfig = normalizarIaConfig(base);
      const raw = JSON.stringify(iaConfig);
      await window.apiPista.updatePartidoPista(partidoId, { ia_config: raw });
      partido.ia_config = raw;
      renderSecciones();
      actualizarOverlay();
    }

    function detenerAnimacion() {
      if (rafId != null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function iniciarAnimacion() {
      if (rafId != null) return;
      const paso = () => {
        const vid = getVideoEl();
        if (!vid || vid.paused || calibrando || (!seleccionado && !getPrefs().iaMostrarTrayectoriaColocacion)) {
          rafId = null;
          return;
        }
        actualizarOverlay();
        rafId = requestAnimationFrame(paso);
      };
      rafId = requestAnimationFrame(paso);
    }

    function detenerSlowMo() {
      if (slowMoCleanup) {
        slowMoCleanup();
        slowMoCleanup = null;
      }
    }

    function posicionarOverlay() {
      const vc = container.querySelector('#ia-video-wrap');
      const svg = container.querySelector('#ia-overlay-svg');
      const vid = getVideoEl();
      if (!vc || !svg) return;
      const r = rectanguloContenidoVideo(vc, vid);
      svg.style.left = `${r.x}px`;
      svg.style.top = `${r.y}px`;
      svg.style.width = `${r.w}px`;
      svg.style.height = `${r.h}px`;
    }

    function svgMalla(tf, ladoEquipo, setVista, seisZonas = false) {
      const malla = seisZonas
        ? mallaPista6ZonasEnVideo(tf.HPistaAVideo, ladoEquipo)
        : mallaPistaEnVideo(tf.HPistaAVideo, ladoEquipo);
      const linea = (s, clase) => `<line x1="${s.x1 * 1000}" y1="${s.y1 * 1000}" x2="${s.x2 * 1000}" y2="${s.y2 * 1000}" class="${clase}" />`;
      return `
        ${malla.contorno.map((s) => linea(s, 'ia-linea-contorno')).join('')}
        ${malla.rejilla.map((s) => linea(s, 'ia-linea-rejilla')).join('')}
        ${(malla.lineas3m || []).map((s) => linea(s, 'ia-linea-3m')).join('')}
        ${malla.red ? linea(malla.red, 'ia-linea-red') : ''}
        ${malla.etiquetas.map((e) => `<text x="${e.u * 1000}" y="${e.v * 1000}" class="ia-zona-txt ${e.mitad}">Z${e.zona}</text>`).join('')}
        ${malla.centroPropia ? `<text x="${malla.centroPropia.x * 1000}" y="${malla.centroPropia.y * 1000 + 26}" class="ia-lado-txt propia">${escapeHtml(partido.equipo_nombre)} (S${setVista})</text>` : ''}
        ${malla.centroRival ? `<text x="${malla.centroRival.x * 1000}" y="${malla.centroRival.y * 1000 + 26}" class="ia-lado-txt rival">Rival</text>` : ''}
      `;
    }

    function svgItem(item, tVid, paused) {
      if (!item) return '';
      const partes = [];
      const prefs = getPrefs();
      const mostrarCol = prefs.iaMostrarTrayectoriaColocacion !== false;
      const colPts = mostrarCol && Array.isArray(item.trayectoriaColocacion) ? item.trayectoriaColocacion : [];
      const atkPts = Array.isArray(item.trayectoria) ? item.trayectoria : [];
      const tMin = colPts.length >= 2 ? colPts[0].t : (atkPts.length >= 2 ? atkPts[0].t : 0);
      const tMax = atkPts.length >= 2 ? atkPts[atkPts.length - 1].t : (colPts.length >= 2 ? colPts[colPts.length - 1].t : 0);
      const enAnim = tVid != null && tMax > tMin && (!paused || (tVid >= tMin - 0.15 && tVid <= tMax + 0.05));
      const tCorte = enAnim ? tVid : null;

      const colRec = recortarTrayectoriaHasta(colPts, tCorte);
      const atkRec = recortarTrayectoriaHasta(atkPts, tCorte);

      if (colRec.puntos.length >= 2) {
        partes.push(svgRastroSegmentos(colRec.puntos, '#38bdf8', 7));
        partes.push(`<circle cx="${colRec.puntos[0].u * 1000}" cy="${colRec.puntos[0].v * 1000}" r="9" class="ia-pt-colocador" />`);
      }
      if (atkRec.puntos.length >= 2) {
        partes.push(svgRastroSegmentos(atkRec.puntos, '#facc15', 7.5));
      }
      if (item.puntoGolpeo) {
        partes.push(`<circle cx="${item.puntoGolpeo.u * 1000}" cy="${item.puntoGolpeo.v * 1000}" r="10" class="ia-pt-golpeo" />`);
      }
      const cabeza = atkRec.cabeza || colRec.cabeza;
      if (cabeza) {
        partes.push(`<circle cx="${cabeza.u * 1000}" cy="${cabeza.v * 1000}" r="9" class="ia-pt-balon-vivo" />`);
      }
      if (item.puntoDestino) {
        const x = item.puntoDestino.u * 1000;
        const y = item.puntoDestino.v * 1000;
        partes.push(`<circle cx="${x}" cy="${y}" r="18" class="ia-pt-destino" />`);
        partes.push(`<circle cx="${x}" cy="${y}" r="5" class="ia-pt-destino-centro" />`);
        const lbl = item.zonaDestino
          ? `Z${item.zonaOrigen || '?'} → Z${item.zonaDestino}`
          : (item.tiempoVuelo > 0 ? `${item.tiempoVuelo}s (${etiquetaVelocidadColocacion(item.velocidadColocacion)})` : '');
        if (lbl) {
          const tx = Math.max(120, Math.min(880, x));
          const ty = Math.max(40, y - 30);
          partes.push(`<rect x="${tx - 95}" y="${ty - 20}" width="190" height="28" rx="6" class="ia-etiqueta-bg" />`);
          partes.push(`<text x="${tx}" y="${ty}" class="ia-etiqueta-txt">${escapeHtml(lbl)}</text>`);
        }
      }
      return partes.join('');
    }

    function actualizarOverlay() {
      const svg = container.querySelector('#ia-overlay-svg');
      const vid = getVideoEl();
      if (!svg) return;
      posicionarOverlay();

      const interactivo = calibrando || (seleccionado && seleccionado.modo === 'ataques_beta');
      svg.classList.toggle('interactivo', interactivo);
      svg.classList.toggle('calibrando', calibrando);

      const setVista = getSetVista();
      const ladoVista = ladoEquipoEnAccion(iaConfig, setVista, 0, 0);
      const tVid = vid ? Number(vid.currentTime) : 0;
      let html = '';

      if (calibrando) {
        if (esquinasBorrador.length === 4) {
          const tf = crearTransformacionPista(esquinasBorrador);
          if (tf) html += svgMalla(tf, ladoVista, setVista, tabActiva === 'saques');
          html += `<polygon points="${esquinasBorrador.map((p) => `${p.u * 1000},${p.v * 1000}`).join(' ')}" class="ia-poligono-calib" />`;
        } else if (esquinasBorrador.length >= 2) {
          html += `<polyline points="${esquinasBorrador.map((p) => `${p.u * 1000},${p.v * 1000}`).join(' ')}" class="ia-poligono-calib" />`;
        }
        html += esquinasBorrador.map((p, i) => `
          <g data-handle="${i}" class="ia-handle-grupo">
            <circle cx="${p.u * 1000}" cy="${p.v * 1000}" r="22" class="ia-handle" />
            <text x="${p.u * 1000}" y="${p.v * 1000 + 6}" class="ia-handle-num">${i + 1}</text>
          </g>`).join('');
      } else {
        if (iaConfig.mostrarMalla && iaConfig.calibraciones.length) {
          const activa = esquinasEnTiempo(iaConfig, tVid);
          const tf = activa ? crearTransformacionPista(activa.esquinas) : null;
          if (tf) html += svgMalla(tf, ladoVista, setVista, tabActiva === 'saques');
        }
        if (seleccionado) {
          html += svgItem(seleccionado, tVid, !vid || vid.paused);
        } else if (getPrefs().iaMostrarTrayectoriaColocacion !== false) {
          const activaGuardada = acciones.find((a) => {
            if (!a.trayectoria_colocacion) return false;
            const pts = parsearTrayectoriaGuardada(a.trayectoria_colocacion);
            if (pts.length < 2) return false;
            return tVid >= pts[0].t - 0.1 && tVid <= pts[pts.length - 1].t + 0.35;
          });
          if (activaGuardada) {
            const pts = parsearTrayectoriaGuardada(activaGuardada.trayectoria_colocacion);
            html += svgItem({
              trayectoriaColocacion: pts,
              tiempoVuelo: Number(activaGuardada.tiempo_vuelo) || 0,
              velocidadColocacion: activaGuardada.velocidad_colocacion || ''
            }, tVid, !vid || vid.paused);
          }
        }
      }

      svg.innerHTML = html;
      actualizarBarraCalib();
    }

    function actualizarBarraCalib() {
      const barra = container.querySelector('#ia-calib-barra-wrap');
      if (!barra) return;
      if (!calibrando) {
        barra.innerHTML = '';
        return;
      }
      const paso = esquinasBorrador.length < 4
        ? `Marca esquina ${NOMBRES_ESQUINA[esquinasBorrador.length]}`
        : 'Arrastra las 4 esquinas y guarda';
      barra.innerHTML = `
        <div class="ia-calib-barra" style="position:static;transform:none;max-width:none;margin-top:8px;">
          <span class="ia-calib-texto">${escapeHtml(paso)}</span>
          <div class="ia-calib-acciones">
            <label class="ia-calib-desde"><span>Desde</span><input type="number" id="ia-cal-desde" class="form-input ia-num-mini" step="1" value="${round2(calibrandoDesde - inicioPartido)}"><span>(${minuto(calibrandoDesde)})</span></label>
            ${esquinasBorrador.length < 4 ? '<button type="button" class="btn btn-sm btn-secondary" id="ia-cal-plantilla">Plantilla</button>' : ''}
            <button type="button" class="btn btn-sm btn-secondary" id="ia-cal-limpiar">${icono('restablecer')}</button>
            <button type="button" class="btn btn-sm btn-primary" id="ia-cal-guardar" ${esquinasBorrador.length < 4 ? 'disabled' : ''}>${icono('ok')} Guardar</button>
            <button type="button" class="btn btn-sm btn-secondary" id="ia-cal-cancelar">Cancelar</button>
          </div>
        </div>`;
      barra.querySelector('#ia-cal-desde')?.addEventListener('change', (e) => {
        calibrandoDesde = Math.max(0, round2((Number(e.target.value) || 0) + inicioPartido));
        actualizarBarraCalib();
      });
      barra.querySelector('#ia-cal-plantilla')?.addEventListener('click', () => {
        esquinasBorrador = ESQUINAS_POR_DEFECTO.map((p) => ({ ...p }));
        actualizarOverlay();
      });
      barra.querySelector('#ia-cal-limpiar')?.addEventListener('click', () => {
        esquinasBorrador = [];
        actualizarOverlay();
      });
      barra.querySelector('#ia-cal-guardar')?.addEventListener('click', async () => {
        const val = validarEsquinas(esquinasBorrador);
        if (!val.valido) return showToast(val.error, 'warning');
        const limpias = esquinasBorrador.map((p) => ({ u: round2(p.u * 100) / 100, v: round2(p.v * 100) / 100 }));
        const nuevo = upsertCalibracion(iaConfig, { desde: calibrandoDesde, esquinas: limpias, indiceEditar: calibrandoIndice });
        calibrando = false;
        calibrandoIndice = null;
        await guardarIaConfig({ calibraciones: nuevo.calibraciones });
        showToast('Calibración guardada', 'success');
      });
      barra.querySelector('#ia-cal-cancelar')?.addEventListener('click', () => {
        calibrando = false;
        calibrandoIndice = null;
        actualizarOverlay();
        renderSecciones();
      });
    }

    function reproducirItem(item, slowMo = false) {
      const vid = getVideoEl();
      if (!vid || !item) return;
      detenerSlowMo();
      seleccionado = item;
      const tCol = Number(item.tiempoColocacion) || 0;
      const tGolpe = Number(item.tiempoGolpeo) || Number(item.videoTimestamp) || 0;
      const tIni = slowMo
        ? (tCol > 0 ? Math.max(0, tCol - 0.25) : Math.max(0, tGolpe - 0.45))
        : Math.max(0, tCol > 0 ? tCol : tGolpe - 0.15);
      vid.currentTime = tIni;
      if (slowMo) {
        const tFin = Math.max(tIni + 0.6, (Number(item.tiempoImpacto) || tGolpe + 0.6) + 0.4);
        const prevRate = vid.playbackRate || 1;
        const onT = () => {
          if (vid.currentTime >= tFin) {
            detenerSlowMo();
            vid.pause();
          }
        };
        slowMoCleanup = () => {
          vid.removeEventListener('timeupdate', onT);
          vid.playbackRate = prevRate;
          detenerAnimacion();
        };
        vid.addEventListener('timeupdate', onT);
        vid.playbackRate = 0.5;
        vid.play().then(() => iniciarAnimacion()).catch(() => {});
      } else {
        vid.pause();
      }
      actualizarOverlay();
      renderSecciones();
    }

    async function aplicarResultado(modo, item, { silencioso = false } = {}) {
      if (!item || !item.detectado) return false;
      const prefs = getPrefs();
      const data = {};
      if (modo === 'tiempos') {
        if (!(item.tiempoGolpeo > 0)) return false;
        data.video_timestamp = item.tiempoGolpeo;
      } else if (modo === 'colocacion') {
        data.tiempo_vuelo = Number(item.tiempoVuelo) || 0;
        data.velocidad_colocacion = item.velocidadColocacion || '';
        if (Array.isArray(item.trayectoriaColocacion) && item.trayectoriaColocacion.length >= 2) {
          data.trayectoria_colocacion = JSON.stringify(item.trayectoriaColocacion);
        }
        if (item.tiempoGolpeo > 0) data.video_timestamp = item.tiempoGolpeo;
        if (prefs.iaAutoBolaAlta && item.velocidadColocacion === 'alta') {
          data.subtipo = prefs.sistemaCodigos === 'datavolley' ? 'H' : 'alta';
        }
      } else if (modo === 'saques') {
        if (item.zonaOrigen >= 1 && item.zonaOrigen <= 6) data.zona_origen = item.zonaOrigen;
        if (item.zonaDestino >= 1 && item.zonaDestino <= 6) data.zona_destino = item.zonaDestino;
        data.subzona_destino = '';
        const tAjuste = item.tipoAccion === 'recepcion' ? (item.tiempoImpacto || item.tiempoGolpeo) : item.tiempoGolpeo;
        if (tAjuste > 0) data.video_timestamp = tAjuste;
      } else if (modo === 'ataques_beta') {
        if (getModoDireccion() === 'conos' && item.conoDestino > 0) {
          data.cono_destino = item.conoDestino;
          data.zona_destino = 0;
          data.subzona_destino = '';
        } else if (item.zonaDestino > 0) {
          data.zona_destino = item.zonaDestino;
          data.subzona_destino = '';
          data.cono_destino = 0;
        }
        if (item.zonaOrigen > 0) data.zona_origen = item.zonaOrigen;
        if (item.tiempoGolpeo > 0) data.video_timestamp = item.tiempoGolpeo;
      }

      await window.apiPista.updateAccionPista(item.accionId, data);
      item.estado = 'aplicado';
      if (!silencioso) {
        await recargarAcciones();
        showToast('Aplicado al partido', 'success');
        renderSecciones();
      }
      return true;
    }

    async function ejecutarAnalisis(modo, { setNumero = null } = {}) {
      if (analizarEnCurso) return;
      const prefs = getPrefs();
      const motor = ['local', 'ensemble'].includes(prefs.iaMotor) ? prefs.iaMotor : 'gemini';
      if (motor === 'gemini' && !estadoGemini?.tieneApiKey) {
        return showToast('Configura primero tu API Key de Gemini arriba', 'warning');
      }
      if ((motor === 'local' || motor === 'ensemble') && !iaConfig.calibraciones.length) {
        return showToast('Calibra la pista antes de usar el motor local / ensemble', 'warning');
      }
      if (!videoLocalPath) {
        return showToast('Necesitas un vídeo local (o descargado de YouTube)', 'warning');
      }

      analizarEnCurso = true;
      progreso = { porcentaje: 0, texto: 'Iniciando análisis…' };
      renderSecciones();

      window.apiPista.onIaProgreso?.((p) => {
        progreso = { porcentaje: p.porcentaje || 0, texto: `Analizando ${p.actual}/${p.total}…` };
        if (p.resultado) {
          const acc = acciones.find((a) => Number(a.id) === Number(p.resultado.accionId));
          colas[modo].set(p.resultado.accionId, {
            ...p.resultado,
            modo,
            dorsal: acc?.dorsal ?? '?',
            marcador: `${acc?.marcador_pre_local ?? 0}-${acc?.marcador_pre_rival ?? 0}`,
            videoTimestamp: Number(acc?.video_timestamp) || 0,
            estado: 'pendiente'
          });
        }
        const bar = container.querySelector('#ia-page-prog-bar');
        const txt = container.querySelector('#ia-page-prog-txt');
        if (bar) bar.style.width = `${progreso.porcentaje}%`;
        if (txt) txt.textContent = progreso.texto;
      });

      const tiposTiempos = tiemposTipoIA === 'saques' ? ['saque'] : tiemposTipoIA === 'ataques' ? ['ataque'] : ['saque', 'ataque'];
      const tiposSaques = saquesTipoIA === 'saques' ? ['saque'] : saquesTipoIA === 'recepcion' ? ['recepcion'] : ['saque', 'recepcion'];
      try {
        const res = await window.apiPista.analizarFuncionIA({
          partidoId,
          modo,
          motor,
          iaConfig,
          setNumero,
          soloPendientes,
          tipos: modo === 'saques' ? tiposSaques : tiposTiempos,
          ventanaAntes: Number(prefs.iaVentanaAntes) || 4.5,
          ventanaDespues: Number(prefs.iaVentanaDespues) || 1.0,
          umbralRapida: Number(prefs.iaUmbralRapida) || 0.85,
          umbralAlta: Number(prefs.iaUmbralAlta) || 1.35,
          direccionModo: getModoDireccion()
        });
        if (!res?.resultados?.length) {
          const esperadas = contarAccionesModo(modo, setNumero);
          showToast(
            esperadas > 0
              ? `Hay ${esperadas} acción(es) pero el proceso principal no las cargó. Cierra VolleyStats y reinicia npm start.`
              : 'No hay acciones que cumplan el filtro',
            esperadas > 0 ? 'warning' : 'info'
          );
        } else {
          showToast(
            res.cancelado ? `Cancelado (${res.totalAnalizados} procesadas)` : `Completado: ${res.detectados}/${res.totalAnalizados} detectadas`,
            res.cancelado ? 'info' : 'success'
          );
        }
      } catch (err) {
        showToast(`Error IA: ${err.message || err}`, 'error');
      } finally {
        analizarEnCurso = false;
        progreso = { porcentaje: 0, texto: '' };
        renderSecciones();
      }
    }

    function renderBarraMotor(prefs) {
      const motor = ['local', 'ensemble'].includes(prefs.iaMotor) ? prefs.iaMotor : 'gemini';
      const gemListo = Boolean(estadoGemini?.tieneApiKey);
      const modelos = estadoGemini?.modelosDisponibles || [{ id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' }];
      const modActual = estadoGemini?.modelo || modelos[0]?.id || 'gemini-3.8-flash';
      const modListo = Boolean(estadoModelo?.listo);
      const ensListo = Boolean(estadoEnsemble?.listo);

      return `
        <div class="ia-page-motor-bar">
          <div class="ia-filtros" style="width:390px;">
            <button type="button" class="ia-filtro-btn ${motor === 'gemini' ? 'active' : ''}" data-ia-motor="gemini">${icono('brillo')} Gemini API</button>
            <button type="button" class="ia-filtro-btn ${motor === 'ensemble' ? 'active' : ''}" data-ia-motor="ensemble" title="Combina VballNetV4c (512p) + VballNetGridV3 (1024p) al estilo Volleyball-Metrics">${icono('grafico')} Volleyball-Metrics</button>
            <button type="button" class="ia-filtro-btn ${motor === 'local' ? 'active' : ''}" data-ia-motor="local">${icono('portatil')} VballNet</button>
          </div>
          ${motor === 'gemini' ? `
            <span class="ia-badge ${gemListo ? 'ok' : 'pendiente'}">${gemListo ? `${icono('ok')} ${escapeHtml(estadoGemini.apiKeyMask)}` : `${icono('aviso')} Falta API Key`}</span>
            <input type="password" id="ia-inp-gem-key" class="form-input" style="width:210px;padding:4px 8px;font-size:12px;" placeholder="${gemListo ? 'Cambiar API Key…' : 'Pega tu API Key (AIza…)'}">
            <button type="button" class="btn btn-sm btn-primary" id="ia-btn-gem-guardar">Guardar</button>
            <select id="ia-sel-gem-mod" class="form-input" style="width:210px;padding:4px 6px;font-size:12px;">
              ${modelos.map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === modActual ? 'selected' : ''}>${escapeHtml(m.label)}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-gem-probar" ${probandoGemini || !gemListo ? 'disabled' : ''}>${probandoGemini ? 'Probando…' : `${icono('ok')} Probar`}</button>
          ` : motor === 'ensemble' ? `
            <span class="ia-badge ${ensListo ? 'ok' : 'pendiente'}">${ensListo ? `${icono('grafico')} V4c + GridV3 (1024p) · Listo` : `${icono('grafico')} Ensemble V4c + GridV3 (~5.7 MB, gratis)`}</span>
            ${!ensListo ? `<button type="button" class="btn btn-sm btn-primary" id="ia-btn-dl-ens" ${descargandoModelo ? 'disabled' : ''}>${descargandoModelo ? 'Descargando…' : `${icono('importar')} Descargar 2 modelos`}</button>` : ''}
          ` : `
            <span class="ia-badge ${modListo ? 'ok' : 'pendiente'}">${modListo ? `${icono('cerebro')} ${escapeHtml(estadoModelo.nombre)} · Listo` : `${icono('cerebro')} Modelo local (~1 MB)`}</span>
            ${!modListo ? `<button type="button" class="btn btn-sm btn-primary" id="ia-btn-dl-mod" ${descargandoModelo ? 'disabled' : ''}>${icono('importar')} Descargar</button>` : ''}
            <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-local-mod">${icono('carpeta')} .onnx</button>
          `}
        </div>`;
    }

    function renderCalibracionBloque() {
      const setVista = getSetVista();
      const numCal = iaConfig.calibraciones.length;
      const tVid = Number(getVideoEl()?.currentTime) || 0;
      const activa = esquinasEnTiempo(iaConfig, tVid);
      return `
        <div class="card" style="padding:12px;margin-top:10px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <strong>${icono('regla')} Calibración y campo por set</strong>
              <span class="ia-badge ${numCal ? 'ok' : 'pendiente'}">${numCal ? `${icono('ok')} ${numCal} cal.` : 'Sin calibrar'}</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-primary" id="ia-btn-calib">${calibrando ? 'Editando…' : (numCal ? `${icono('regla')} Recalibrar` : `${icono('regla')} Calibrar pista`)}</button>
              ${numCal ? '<button type="button" class="btn btn-sm btn-secondary" id="ia-btn-cam-cambio">+ Cambio cámara aquí</button>' : ''}
              <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-alt-lados">${icono('alternar')} Alternar sets</button>
              <label class="ia-check" style="margin:0;"><input type="checkbox" id="ia-chk-malla" ${iaConfig.mostrarMalla ? 'checked' : ''} ${numCal ? '' : 'disabled'}><span>Malla</span></label>
            </div>
          </div>
          <div class="ia-campo-sets">
            ${[1, 2, 3, 4, 5].map((s) => {
              const lado = iaConfig.ladoSet[s] === 'lejos' ? 'lejos' : 'cerca';
              return `<button type="button" class="ia-set-pill ${s === setVista ? 'actual' : ''} ${lado}" data-set-lado="${s}"><span>Set ${s}</span><strong>${lado === 'cerca' ? '↓ Cerca' : '↑ Lejos'}</strong></button>`;
            }).join('')}
          </div>
          ${numCal > 1 ? `
            <div class="ia-calib-lista" style="margin-top:8px;">
              ${iaConfig.calibraciones.map((c, idx) => `
                <div class="ia-calib-item ${activa?.indice === idx ? 'activa' : ''}">
                  <button type="button" class="ia-tiempo-ir" data-cal-ir="${c.desde}"><span>Desde ${minuto(c.desde)}</span></button>
                  <div class="ia-tiempo-btns">
                    <button type="button" data-cal-edit="${idx}">${icono('editar')}</button>
                    <button type="button" data-cal-del="${idx}">${icono('eliminar')}</button>
                  </div>
                </div>`).join('')}
            </div>` : ''}
        </div>`;
    }

    function renderAutoBloque(prefs) {
      return `
        <div class="card" style="padding:12px;margin-bottom:10px;">
          <div style="font-size:12px;font-weight:700;margin-bottom:6px;">${icono('rayo')} Análisis automático al guardar punto (o analiza al final abajo)</div>
          <div style="display:flex;gap:12px;flex-wrap:wrap;">
            <label class="ia-check"><input type="checkbox" id="ia-auto-tiempos" ${prefs.iaAutoTiemposEnVivo ? 'checked' : ''}><span>${icono('cronometro')} Tiempos</span></label>
            <label class="ia-check"><input type="checkbox" id="ia-auto-col" ${prefs.iaAutoColocacionEnVivo ? 'checked' : ''}><span>${icono('trayectorias')} Colocación</span></label>
            <label class="ia-check"><input type="checkbox" id="ia-auto-saque" ${prefs.iaAutoSaqueEnVivo ? 'checked' : ''}><span>${icono('objetivo')} Saques y Rece</span></label>
          </div>
        </div>`;
    }

    function renderTabTiempos() {
      const sets = setsDisponibles();
      const setVista = getSetVista();
      const items = [...colas.tiempos.values()];
      const pend = items.filter((it) => it.detectado && it.estado !== 'aplicado');
      const previas = calcularDesplazamientoLote(acciones, {
        alcance: tiemposFiltroAlcance === 'partido' ? 'partido' : 'set',
        setNumero: tiemposFiltroAlcance === 'partido' ? setVista : Number(tiemposFiltroAlcance),
        tipoFiltro: tiemposFiltroTipo,
        deltaSegundos: tiemposDelta
      });

      return `
        <div class="ia-seccion">
          <div class="ia-subtitulo"><span>Detectar momento exacto de golpeo (IA)</span></div>
          <div style="display:flex;gap:6px;margin-bottom:6px;">
            <select id="ia-t-ia-tipo" class="form-input" style="flex:1;padding:4px 6px;font-size:12px;">
              <option value="ambos" ${tiemposTipoIA === 'ambos' ? 'selected' : ''}>Saques y Ataques</option>
              <option value="ataques" ${tiemposTipoIA === 'ataques' ? 'selected' : ''}>Solo Ataques</option>
              <option value="saques" ${tiemposTipoIA === 'saques' ? 'selected' : ''}>Solo Saques</option>
            </select>
            <select id="ia-set-sel" class="form-input" style="width:70px;padding:4px 6px;font-size:12px;">
              ${sets.map((s) => `<option value="${s}" ${s === setVista ? 'selected' : ''}>S${s}</option>`).join('')}
            </select>
          </div>
          <div class="ia-botones-analisis">
            <button type="button" class="btn btn-sm btn-primary" data-run-modo="tiempos" data-run-scope="set" ${analizarEnCurso ? 'disabled' : ''}>${icono('reproducir')} Analizar Set ${setVista}</button>
            <button type="button" class="btn btn-sm btn-secondary" data-run-modo="tiempos" data-run-scope="todo" ${analizarEnCurso ? 'disabled' : ''}>${icono('reproducir')} Todo el partido</button>
          </div>
          ${pend.length ? `<button type="button" class="btn btn-sm btn-primary" style="width:100%;margin-top:6px;" data-aplicar-todos="tiempos">${icono('ok')} Aplicar ${pend.length} tiempos detectados</button>` : ''}
          <div class="ia-cola" style="margin-top:8px;">
            ${items.map((it) => {
              const diff = it.detectado ? round2(it.tiempoGolpeo - it.videoTimestamp) : 0;
              return `
                <div class="ia-card-ataque ${it.estado === 'aplicado' ? 'aplicada' : ''}">
                  <div class="ia-card-cab">
                    <span><strong>#${it.dorsal}</strong> ${it.tipoAccion === 'saque' ? 'SAQ' : 'ATQ'} · S${it.setNumero} (${it.marcador})</span>
                    <span class="ia-confianza ${it.detectado ? 'alta' : 'baja'}">${it.detectado ? `${minuto(it.tiempoGolpeo)} (${diff >= 0 ? '+' : ''}${diff}s)` : 'Sin det.'}</span>
                  </div>
                  ${it.motivo ? `<div class="ia-nota">${escapeHtml(it.motivo)}</div>` : ''}
                  <div class="ia-card-btns">
                    <button type="button" class="btn btn-sm btn-secondary" data-ver-item="tiempos:${it.accionId}">${icono('reproducir')} Ver</button>
                    <button type="button" class="btn btn-sm btn-primary" data-ap-item="tiempos:${it.accionId}" ${!it.detectado || it.estado === 'aplicado' ? 'disabled' : ''}>${it.estado === 'aplicado' ? `${icono('ok')} Hecho` : `${icono('ok')} Aplicar`}</button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </div>

        <div class="ia-seccion">
          <div class="ia-subtitulo">
            <span>Ajuste rápido en lote y silbatos</span>
            ${ultimoDeshacerTiempos ? `<button type="button" class="btn btn-sm btn-secondary" id="ia-t-deshacer">${icono('deshacer')} Deshacer</button>` : ''}
          </div>
          <div class="ia-fila-selects">
            <select id="ia-t-alcance" class="form-input">
              <option value="partido" ${tiemposFiltroAlcance === 'partido' ? 'selected' : ''}>Todo el partido</option>
              ${sets.map((s) => `<option value="${s}" ${String(tiemposFiltroAlcance) === String(s) ? 'selected' : ''}>Set ${s}</option>`).join('')}
            </select>
            <select id="ia-t-tipo" class="form-input">
              <option value="finalizadoras" ${tiemposFiltroTipo === 'finalizadoras' ? 'selected' : ''}>Finalizadoras</option>
              <option value="saques" ${tiemposFiltroTipo === 'saques' ? 'selected' : ''}>Saques</option>
              <option value="ataques" ${tiemposFiltroTipo === 'ataques' ? 'selected' : ''}>Ataques</option>
              <option value="todas" ${tiemposFiltroTipo === 'todas' ? 'selected' : ''}>Todas</option>
            </select>
          </div>
          <div class="ia-deltas-rapidos">
            ${[-2, -1, -0.5, 0.5, 1, 2].map((d) => `<button type="button" class="btn btn-sm ${Number(tiemposDelta) === d ? 'btn-primary' : 'btn-secondary'}" data-t-delta="${d}">${d > 0 ? '+' : ''}${d}s</button>`).join('')}
          </div>
          <div class="ia-fila-aplicar">
            <input type="number" id="ia-t-delta-inp" class="form-input ia-num-mini" step="0.1" value="${tiemposDelta}">
            <span class="ia-nota">${previas.totalAfectadas} acc.</span>
            <button type="button" class="btn btn-sm btn-primary" id="ia-t-aplicar" ${!previas.totalAfectadas || !tiemposDelta ? 'disabled' : ''}>Aplicar</button>
            <button type="button" class="btn btn-sm btn-secondary" id="ia-t-silbatos" title="Alinear saques con silbatos">${icono('objetivo')} Silbatos</button>
          </div>
          ${previewSilbatos ? `<div class="ia-aviso">${previewSilbatos.cambios.length} saque(s) coinciden. ${previewSilbatos.cambios.length ? `<button type="button" class="btn btn-sm btn-primary" id="ia-t-ap-silb">${icono('ok')} Aplicar</button>` : ''}</div>` : ''}
        </div>`;
    }

    function renderTabColocacion(prefs) {
      const sets = setsDisponibles();
      const setVista = getSetVista();
      const uRap = Number(prefs.iaUmbralRapida) || 0.85;
      const uAlt = Number(prefs.iaUmbralAlta) || 1.35;

      const guardadas = acciones
        .filter((a) => a.tipo_accion === 'ataque' && a.equipo !== 'rival' && Number(a.tiempo_vuelo) > 0)
        .map((a) => ({
          accionId: a.id,
          modo: 'colocacion',
          dorsal: a.dorsal,
          setNumero: a.set_numero,
          marcador: `${a.marcador_pre_local ?? 0}-${a.marcador_pre_rival ?? 0}`,
          videoTimestamp: Number(a.video_timestamp) || 0,
          tiempoGolpeo: Number(a.video_timestamp) || 0,
          tiempoVuelo: Number(a.tiempo_vuelo) || 0,
          velocidadColocacion: a.velocidad_colocacion || clasificarVelocidadColocacion(a.tiempo_vuelo, { umbralRapida: uRap, umbralAlta: uAlt }),
          trayectoriaColocacion: parsearTrayectoriaGuardada(a.trayectoria_colocacion),
          detectado: true,
          estado: 'aplicado'
        }));

      const mapa = new Map();
      guardadas.forEach((g) => mapa.set(g.accionId, g));
      colas.colocacion.forEach((v, k) => mapa.set(k, v));
      const todos = [...mapa.values()];
      const filtrados = todos.filter((it) => filtroVelCol === 'todas' || it.velocidadColocacion === filtroVelCol);
      const pend = [...colas.colocacion.values()].filter((it) => it.detectado && it.estado !== 'aplicado');

      return `
        <div class="ia-seccion">
          <div class="ia-grid-ajustes" style="grid-template-columns:1fr 1fr;">
            <label>Rápida &lt; (s)<input type="number" id="ia-u-rap" class="form-input ia-num-mini" step="0.05" min="0.2" max="2" value="${uRap}"></label>
            <label>Bola alta ≥ (s)<input type="number" id="ia-u-alt" class="form-input ia-num-mini" step="0.05" min="0.5" max="3" value="${uAlt}"></label>
          </div>
          <label class="ia-check"><input type="checkbox" id="ia-chk-auto-alta" ${prefs.iaAutoBolaAlta ? 'checked' : ''}><span>Marcar automáticamente como bola alta si supera el umbral</span></label>
          <label class="ia-check"><input type="checkbox" id="ia-chk-ver-tray-col" ${prefs.iaMostrarTrayectoriaColocacion !== false ? 'checked' : ''}><span>Mostrar trayectoria de colocación al ver el vídeo</span></label>
          <div class="ia-botones-analisis" style="grid-template-columns:auto 1fr 1fr;">
            <select id="ia-set-sel" class="form-input" style="padding:4px 6px;font-size:12px;">
              ${sets.map((s) => `<option value="${s}" ${s === setVista ? 'selected' : ''}>S${s}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-primary" data-run-modo="colocacion" data-run-scope="set" ${analizarEnCurso ? 'disabled' : ''}>${icono('reproducir')} Analizar Set ${setVista}</button>
            <button type="button" class="btn btn-sm btn-secondary" data-run-modo="colocacion" data-run-scope="todo" ${analizarEnCurso ? 'disabled' : ''}>${icono('reproducir')} Todo</button>
          </div>
          <label class="ia-check"><input type="checkbox" id="ia-chk-solo-pend" ${soloPendientes ? 'checked' : ''}><span>Solo ataques sin vuelo medido</span></label>
          ${pend.length ? `<button type="button" class="btn btn-sm btn-primary" style="width:100%;" data-aplicar-todos="colocacion">${icono('ok')} Aplicar ${pend.length} colocaciones</button>` : ''}
        </div>
        <div class="ia-seccion">
          <div class="ia-filtros">
            ${[['todas', 'Todas'], ['rapida', 'Rápida'], ['media', 'Media'], ['alta', 'Bola alta']].map(([k, lbl]) => `
              <button type="button" class="ia-filtro-btn ${filtroVelCol === k ? 'active' : ''}" data-vel-col="${k}">${lbl}</button>
            `).join('')}
          </div>
          <div class="ia-cola">
            ${filtrados.length ? filtrados.map((it) => `
              <div class="ia-card-ataque ${seleccionado?.accionId === it.accionId ? 'seleccionada' : ''} ${it.estado === 'aplicado' ? 'aplicada' : ''}">
                <div class="ia-card-cab">
                  <span><strong>#${it.dorsal}</strong> · S${it.setNumero} (${it.marcador})</span>
                  <span class="ia-confianza ${it.velocidadColocacion === 'rapida' ? 'alta' : it.velocidadColocacion === 'media' ? 'media' : 'baja'}">${it.detectado ? `${it.tiempoVuelo}s · ${etiquetaVelocidadColocacion(it.velocidadColocacion)}` : 'Sin det.'}</span>
                </div>
                ${it.motivo ? `<div class="ia-nota">${escapeHtml(it.motivo)}</div>` : ''}
                <div class="ia-card-btns">
                  <button type="button" class="btn btn-sm btn-secondary" data-ver-item="colocacion:${it.accionId}">${icono('reproducir')} Ver</button>
                  <button type="button" class="btn btn-sm btn-secondary" data-slow-item="colocacion:${it.accionId}">${icono('restablecer')} 0.5×</button>
                  <button type="button" class="btn btn-sm btn-primary" data-ap-item="colocacion:${it.accionId}" ${!it.detectado || it.estado === 'aplicado' ? 'disabled' : ''}>${it.estado === 'aplicado' ? `${icono('ok')} Guardado` : `${icono('ok')} Aplicar`}</button>
                </div>
              </div>`).join('') : '<p class="modulo-vacio" style="padding:8px 0;">Analiza un set para medir la duración de la bola en el aire y ver las trayectorias.</p>'}
          </div>
        </div>`;
    }

    function renderTabSaques() {
      const sets = setsDisponibles();
      const setVista = getSetVista();
      const items = [...colas.saques.values()];
      const pend = items.filter((it) => it.detectado && it.estado !== 'aplicado');
      return `
        <div class="ia-seccion">
          <div class="ia-nota">Analiza <strong>saques propios y recepciones</strong> (saque del rival), detectando desde dónde saca y hacia dónde va usando solo <strong>6 zonas (Z1–Z6)</strong>, sin zonas del medio.</div>
          <div style="display:flex;gap:6px;margin-bottom:6px;">
            <select id="ia-saq-ia-tipo" class="form-input" style="flex:1;padding:4px 6px;font-size:12px;">
              <option value="ambos" ${saquesTipoIA === 'ambos' ? 'selected' : ''}>Saques y Recepciones</option>
              <option value="saques" ${saquesTipoIA === 'saques' ? 'selected' : ''}>Solo Saques propios</option>
              <option value="recepcion" ${saquesTipoIA === 'recepcion' ? 'selected' : ''}>Solo Recepciones (saque rival)</option>
            </select>
            <select id="ia-set-sel" class="form-input" style="width:70px;padding:4px 6px;font-size:12px;">
              ${sets.map((s) => `<option value="${s}" ${s === setVista ? 'selected' : ''}>S${s}</option>`).join('')}
            </select>
          </div>
          <div class="ia-botones-analisis">
            <button type="button" class="btn btn-sm btn-primary" data-run-modo="saques" data-run-scope="set" ${analizarEnCurso ? 'disabled' : ''}>${icono('reproducir')} Analizar Set ${setVista} (${contarAccionesModo('saques', setVista)})</button>
            <button type="button" class="btn btn-sm btn-secondary" data-run-modo="saques" data-run-scope="todo" ${analizarEnCurso ? 'disabled' : ''}>${icono('reproducir')} Todo (${contarAccionesModo('saques', null)})</button>
          </div>
          <label class="ia-check"><input type="checkbox" id="ia-chk-solo-pend" ${soloPendientes ? 'checked' : ''}><span>Solo saques/rece sin zona asignada</span></label>
          ${pend.length ? `<button type="button" class="btn btn-sm btn-primary" style="width:100%;" data-aplicar-todos="saques">${icono('ok')} Aplicar ${pend.length} saques/rece</button>` : ''}
        </div>
        <div class="ia-seccion">
          <div class="ia-cola">
            ${items.length ? items.map((it) => `
              <div class="ia-card-ataque ${seleccionado?.accionId === it.accionId ? 'seleccionada' : ''} ${it.estado === 'aplicado' ? 'aplicada' : ''}">
                <div class="ia-card-cab">
                  <span><strong>#${it.dorsal}</strong> ${it.tipoAccion === 'recepcion' ? 'REC' : 'SAQ'} · S${it.setNumero} (${it.marcador})</span>
                  <span class="ia-confianza ${it.detectado ? 'alta' : 'baja'}">${it.detectado ? `Z${it.zonaOrigen || '?'} → Z${it.zonaDestino} (${it.confianza}%)` : 'Sin det.'}</span>
                </div>
                ${it.motivo ? `<div class="ia-nota">${escapeHtml(it.motivo)}</div>` : ''}
                <div class="ia-card-btns">
                  <button type="button" class="btn btn-sm btn-secondary" data-ver-item="saques:${it.accionId}">${icono('reproducir')} Ver</button>
                  <button type="button" class="btn btn-sm btn-secondary" data-slow-item="saques:${it.accionId}">${icono('restablecer')} 0.5×</button>
                  <button type="button" class="btn btn-sm btn-primary" data-ap-item="saques:${it.accionId}" ${!it.detectado || it.estado === 'aplicado' ? 'disabled' : ''}>${it.estado === 'aplicado' ? `${icono('ok')} Hecho` : `${icono('ok')} Aplicar`}</button>
                </div>
              </div>`).join('') : '<p class="modulo-vacio" style="padding:8px 0;">Pulsa «Analizar» para detectar origen y destino de saques y recepciones en 6 zonas.</p>'}
          </div>
        </div>`;
    }

    function renderSeccionBeta() {
      const sets = setsDisponibles();
      const setVista = getSetVista();
      const items = [...colas.ataques_beta.values()];
      return `
        <details class="ia-beta-details" id="ia-beta-details" ${betaAbierto ? 'open' : ''}>
          <summary>${icono('probador')} Direcciones de ataque <span class="ia-beta-pill">BETA</span></summary>
          <div class="ia-beta-cuerpo">
            <div class="ia-aviso">${icono('aviso')} <strong>BETA experimental:</strong> la detección automática de direcciones de ataque puede cometer muchos errores. Revísalas siempre antes de aplicar (puedes corregir haciendo clic en el vídeo).</div>
            <div class="ia-botones-analisis" style="grid-template-columns:auto 1fr 1fr;margin-top:6px;">
              <select id="ia-set-sel-beta" class="form-input" style="padding:4px 6px;font-size:12px;">
                ${sets.map((s) => `<option value="${s}" ${s === setVista ? 'selected' : ''}>S${s}</option>`).join('')}
              </select>
              <button type="button" class="btn btn-sm btn-secondary" data-run-modo="ataques_beta" data-run-scope="set" ${analizarEnCurso ? 'disabled' : ''}>${icono('reproducir')} Probar Set ${setVista}</button>
              <button type="button" class="btn btn-sm btn-secondary" data-run-modo="ataques_beta" data-run-scope="todo" ${analizarEnCurso ? 'disabled' : ''}>${icono('reproducir')} Todo</button>
            </div>
            <div class="ia-cola" style="margin-top:8px;">
              ${items.map((it) => `
                <div class="ia-card-ataque ${seleccionado?.accionId === it.accionId ? 'seleccionada' : ''} ${it.estado === 'aplicado' ? 'aplicada' : ''}">
                  <div class="ia-card-cab">
                    <span><strong>#${it.dorsal}</strong> · S${it.setNumero}</span>
                    <span class="ia-confianza ${it.detectado ? 'media' : 'baja'}">${it.detectado ? `Z${it.zonaOrigen || '?'} → ${it.conoDestino ? `Cono ${it.conoDestino}` : `Z${it.zonaDestino}`} (${it.confianza}%)` : 'Sin det.'}</span>
                  </div>
                  ${it.motivo ? `<div class="ia-nota">${escapeHtml(it.motivo)}</div>` : ''}
                  <div class="ia-card-btns">
                    <button type="button" class="btn btn-sm btn-secondary" data-ver-item="ataques_beta:${it.accionId}">${icono('reproducir')} Ver</button>
                    <button type="button" class="btn btn-sm btn-secondary" data-slow-item="ataques_beta:${it.accionId}">${icono('restablecer')} 0.5×</button>
                    <button type="button" class="btn btn-sm btn-primary" data-ap-item="ataques_beta:${it.accionId}" ${!it.detectado || it.estado === 'aplicado' ? 'disabled' : ''}>${it.estado === 'aplicado' ? `${icono('ok')} Hecho` : `${icono('ok')} Aplicar`}</button>
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </details>`;
    }

    function renderSecciones() {
      const prefs = getPrefs();
      const topMotor = container.querySelector('#ia-page-motor-slot');
      const calSlot = container.querySelector('#ia-page-calib-slot');
      const derSlot = container.querySelector('#ia-page-der-slot');
      if (topMotor) topMotor.innerHTML = renderBarraMotor(prefs);
      if (calSlot) calSlot.innerHTML = renderCalibracionBloque();
      if (derSlot) {
        derSlot.innerHTML = `
          ${renderAutoBloque(prefs)}
          ${analizarEnCurso ? `
            <div class="ia-progreso-wrap" style="margin-bottom:10px;">
              <div class="ia-progreso"><div id="ia-page-prog-bar" style="width:${progreso.porcentaje}%"></div></div>
              <div class="ia-progreso-pie">
                <span id="ia-page-prog-txt">${escapeHtml(progreso.texto)}</span>
                <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-cancelar-todo">${icono('cerrar')} Cancelar</button>
              </div>
            </div>` : ''}
          <div class="card" style="padding:12px;">
            <div class="ia-tabs" style="margin-bottom:10px;">
              <button type="button" class="ia-tab ${tabActiva === 'tiempos' ? 'active' : ''}" data-tab="tiempos">${icono('cronometro')} Tiempos</button>
              <button type="button" class="ia-tab ${tabActiva === 'colocacion' ? 'active' : ''}" data-tab="colocacion">${icono('trayectorias')} Colocación</button>
              <button type="button" class="ia-tab ${tabActiva === 'saques' ? 'active' : ''}" data-tab="saques">${icono('objetivo')} Saques y Rece</button>
            </div>
            <div class="ia-tab-cuerpo">
              ${tabActiva === 'tiempos' ? renderTabTiempos() : tabActiva === 'colocacion' ? renderTabColocacion(prefs) : renderTabSaques()}
            </div>
          </div>
          ${renderSeccionBeta()}
        `;
      }
      enlazarEventosDinamicos();
    }

    function enlazarEventosDinamicos() {
      container.querySelectorAll('[data-ia-motor]').forEach((b) => {
        b.addEventListener('click', () => {
          const m = ['local', 'ensemble'].includes(b.dataset.iaMotor) ? b.dataset.iaMotor : 'gemini';
          savePrefs({ iaMotor: m });
          renderSecciones();
        });
      });
      container.querySelector('#ia-btn-gem-guardar')?.addEventListener('click', async () => {
        const key = String(container.querySelector('#ia-inp-gem-key')?.value || '').trim();
        const modelo = container.querySelector('#ia-sel-gem-mod')?.value;
        if (!key && !estadoGemini?.tieneApiKey) return showToast('Pega tu API Key de Gemini', 'warning');
        estadoGemini = await window.apiPista.setGeminiConfigIA(key ? { apiKey: key, modelo } : { modelo });
        showToast('Configuración de Gemini guardada', 'success');
        renderSecciones();
      });
      container.querySelector('#ia-sel-gem-mod')?.addEventListener('change', async (e) => {
        estadoGemini = await window.apiPista.setGeminiConfigIA({ modelo: e.target.value });
      });
      container.querySelector('#ia-btn-gem-probar')?.addEventListener('click', async () => {
        probandoGemini = true;
        renderSecciones();
        try {
          const r = await window.apiPista.probarGeminiIA({ modelo: container.querySelector('#ia-sel-gem-mod')?.value });
          estadoGemini = await window.apiPista.getGeminiConfigIA();
          showToast(`Gemini conectado (${r.modelo})`, 'success');
        } catch (err) {
          showToast(`Error: ${err.message || err}`, 'error');
        } finally {
          probandoGemini = false;
          renderSecciones();
        }
      });
      container.querySelector('#ia-btn-dl-ens')?.addEventListener('click', async () => {
        descargandoModelo = true;
        renderSecciones();
        try {
          estadoEnsemble = await window.apiPista.descargarEnsembleIA();
          estadoModelo = await window.apiPista.estadoModeloIA?.().catch(() => estadoModelo);
          showToast('Modelos V4c + GridV3 descargados', 'success');
        } catch (err) {
          showToast(`Error: ${err.message || err}`, 'error');
        } finally {
          descargandoModelo = false;
          renderSecciones();
        }
      });
      container.querySelector('#ia-btn-dl-mod')?.addEventListener('click', async () => {
        descargandoModelo = true;
        renderSecciones();
        try {
          estadoModelo = await window.apiPista.descargarModeloIA();
          showToast('Modelo VballNet descargado', 'success');
        } catch (err) {
          showToast(`Error: ${err.message || err}`, 'error');
        } finally {
          descargandoModelo = false;
          renderSecciones();
        }
      });
      container.querySelector('#ia-btn-local-mod')?.addEventListener('click', async () => {
        const r = await window.apiPista.elegirModeloLocalIA();
        if (r) { estadoModelo = r; renderSecciones(); }
      });

      container.querySelector('#ia-btn-calib')?.addEventListener('click', () => {
        if (calibrando) { calibrando = false; actualizarOverlay(); renderSecciones(); return; }
        const tVid = Number(getVideoEl()?.currentTime) || 0;
        const act = esquinasEnTiempo(iaConfig, tVid);
        calibrando = true;
        calibrandoIndice = act ? act.indice : null;
        calibrandoDesde = act ? act.desde : 0;
        esquinasBorrador = act ? act.esquinas.map((p) => ({ ...p })) : [];
        actualizarOverlay();
        renderSecciones();
      });
      container.querySelector('#ia-btn-cam-cambio')?.addEventListener('click', () => {
        const tVid = Math.max(0, round2(Number(getVideoEl()?.currentTime) || 0));
        const act = esquinasEnTiempo(iaConfig, tVid);
        calibrando = true;
        calibrandoIndice = null;
        calibrandoDesde = tVid;
        esquinasBorrador = act ? act.esquinas.map((p) => ({ ...p })) : [];
        actualizarOverlay();
        renderSecciones();
      });
      container.querySelector('#ia-btn-alt-lados')?.addEventListener('click', () => {
        const nuevo = iaConfig.ladoSet[1] === 'cerca' ? 'lejos' : 'cerca';
        guardarIaConfig({ ladoSet: generarLadosAlternos(nuevo) });
      });
      container.querySelector('#ia-chk-malla')?.addEventListener('change', (e) => {
        guardarIaConfig({ mostrarMalla: e.target.checked });
      });
      container.querySelectorAll('[data-set-lado]').forEach((b) => {
        b.addEventListener('click', () => {
          const s = Number(b.dataset.setLado);
          setSeleccionado = s;
          const lado = iaConfig.ladoSet[s] === 'cerca' ? 'lejos' : 'cerca';
          guardarIaConfig({ ladoSet: { ...iaConfig.ladoSet, [s]: lado } });
        });
      });
      container.querySelectorAll('[data-cal-ir]').forEach((b) => {
        b.addEventListener('click', () => {
          const vid = getVideoEl();
          if (vid) vid.currentTime = Number(b.dataset.calIr);
        });
      });
      container.querySelectorAll('[data-cal-edit]').forEach((b) => {
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.calEdit);
          const c = iaConfig.calibraciones[idx];
          if (!c) return;
          const vid = getVideoEl();
          if (vid) { vid.pause(); vid.currentTime = c.desde; }
          calibrando = true;
          calibrandoIndice = idx;
          calibrandoDesde = c.desde;
          esquinasBorrador = c.esquinas.map((p) => ({ ...p }));
          actualizarOverlay();
          renderSecciones();
        });
      });
      container.querySelectorAll('[data-cal-del]').forEach((b) => {
        b.addEventListener('click', () => {
          const idx = Number(b.dataset.calDel);
          const nuevo = eliminarCalibracion(iaConfig, idx);
          guardarIaConfig({ calibraciones: nuevo.calibraciones });
        });
      });

      container.querySelector('#ia-auto-tiempos')?.addEventListener('change', (e) => savePrefs({ iaAutoTiemposEnVivo: e.target.checked }));
      container.querySelector('#ia-auto-col')?.addEventListener('change', (e) => savePrefs({ iaAutoColocacionEnVivo: e.target.checked }));
      container.querySelector('#ia-auto-saque')?.addEventListener('change', (e) => savePrefs({ iaAutoSaqueEnVivo: e.target.checked }));
      container.querySelector('#ia-btn-cancelar-todo')?.addEventListener('click', () => window.apiPista.cancelarAnalisisIA?.());

      container.querySelectorAll('[data-tab]').forEach((b) => {
        b.addEventListener('click', () => {
          tabActiva = b.dataset.tab;
          renderSecciones();
          actualizarOverlay();
        });
      });
      container.querySelector('#ia-beta-details')?.addEventListener('toggle', (e) => {
        betaAbierto = e.target.open;
      });
      container.querySelector('#ia-set-sel')?.addEventListener('change', (e) => {
        setSeleccionado = Number(e.target.value) || 1;
        renderSecciones();
        actualizarOverlay();
      });
      container.querySelector('#ia-set-sel-beta')?.addEventListener('change', (e) => {
        setSeleccionado = Number(e.target.value) || 1;
        renderSecciones();
      });
      container.querySelector('#ia-chk-solo-pend')?.addEventListener('change', (e) => {
        soloPendientes = e.target.checked;
        renderSecciones();
      });
      container.querySelector('#ia-t-ia-tipo')?.addEventListener('change', (e) => {
        tiemposTipoIA = e.target.value;
        renderSecciones();
      });
      container.querySelector('#ia-saq-ia-tipo')?.addEventListener('change', (e) => {
        saquesTipoIA = e.target.value;
        renderSecciones();
      });
      container.querySelector('#ia-u-rap')?.addEventListener('change', (e) => {
        savePrefs({ iaUmbralRapida: Math.max(0.2, Math.min(2, Number(e.target.value) || 0.85)) });
        renderSecciones();
      });
      container.querySelector('#ia-u-alt')?.addEventListener('change', (e) => {
        savePrefs({ iaUmbralAlta: Math.max(0.5, Math.min(3, Number(e.target.value) || 1.35)) });
        renderSecciones();
      });
      container.querySelector('#ia-chk-auto-alta')?.addEventListener('change', (e) => savePrefs({ iaAutoBolaAlta: e.target.checked }));
      container.querySelector('#ia-chk-ver-tray-col')?.addEventListener('change', (e) => {
        savePrefs({ iaMostrarTrayectoriaColocacion: e.target.checked });
        actualizarOverlay();
      });
      container.querySelectorAll('[data-vel-col]').forEach((b) => {
        b.addEventListener('click', () => {
          filtroVelCol = b.dataset.velCol;
          renderSecciones();
        });
      });

      container.querySelectorAll('[data-run-modo]').forEach((b) => {
        b.addEventListener('click', () => {
          const modo = b.dataset.runModo;
          const scope = b.dataset.runScope;
          ejecutarAnalisis(modo, { setNumero: scope === 'set' ? getSetVista() : null });
        });
      });
      container.querySelectorAll('[data-aplicar-todos]').forEach((b) => {
        b.addEventListener('click', async () => {
          const modo = b.dataset.aplicarTodos;
          const lista = [...colas[modo].values()].filter((it) => it.detectado && it.estado !== 'aplicado');
          let n = 0;
          for (const it of lista) if (await aplicarResultado(modo, it, { silencioso: true })) n++;
          await recargarAcciones();
          showToast(`${n} acción(es) aplicada(s)`, 'success');
          renderSecciones();
        });
      });

      const buscarItem = (clave) => {
        const [modo, idStr] = clave.split(':');
        const id = Number(idStr);
        if (colas[modo]?.has(id)) return { modo, item: colas[modo].get(id) };
        if (modo === 'colocacion') {
          const a = acciones.find((x) => Number(x.id) === id);
          if (a) {
            return {
              modo,
              item: {
                accionId: a.id,
                modo: 'colocacion',
                tiempoGolpeo: Number(a.video_timestamp) || 0,
                tiempoVuelo: Number(a.tiempo_vuelo) || 0,
                velocidadColocacion: a.velocidad_colocacion || '',
                trayectoriaColocacion: parsearTrayectoriaGuardada(a.trayectoria_colocacion),
                detectado: true,
                estado: 'aplicado'
              }
            };
          }
        }
        return null;
      };

      container.querySelectorAll('[data-ver-item]').forEach((b) => {
        b.addEventListener('click', () => {
          const r = buscarItem(b.dataset.verItem);
          if (r) reproducirItem(r.item, false);
        });
      });
      container.querySelectorAll('[data-slow-item]').forEach((b) => {
        b.addEventListener('click', () => {
          const r = buscarItem(b.dataset.slowItem);
          if (r) reproducirItem(r.item, true);
        });
      });
      container.querySelectorAll('[data-ap-item]').forEach((b) => {
        b.addEventListener('click', () => {
          const r = buscarItem(b.dataset.apItem);
          if (r) aplicarResultado(r.modo, r.item);
        });
      });

      container.querySelector('#ia-t-alcance')?.addEventListener('change', (e) => { tiemposFiltroAlcance = e.target.value; renderSecciones(); });
      container.querySelector('#ia-t-tipo')?.addEventListener('change', (e) => { tiemposFiltroTipo = e.target.value; renderSecciones(); });
      container.querySelectorAll('[data-t-delta]').forEach((b) => {
        b.addEventListener('click', () => { tiemposDelta = Number(b.dataset.tDelta); renderSecciones(); });
      });
      container.querySelector('#ia-t-delta-inp')?.addEventListener('change', (e) => {
        tiemposDelta = Math.max(-30, Math.min(30, round2(Number(e.target.value) || 0)));
        renderSecciones();
      });
      container.querySelector('#ia-t-aplicar')?.addEventListener('click', async () => {
        const res = calcularDesplazamientoLote(acciones, {
          alcance: tiemposFiltroAlcance === 'partido' ? 'partido' : 'set',
          setNumero: tiemposFiltroAlcance === 'partido' ? getSetVista() : Number(tiemposFiltroAlcance),
          tipoFiltro: tiemposFiltroTipo,
          deltaSegundos: tiemposDelta
        });
        if (!res.cambios.length) return;
        ultimoDeshacerTiempos = res.cambios.map((c) => ({ id: c.id, data: { video_timestamp: c.anterior } }));
        await window.apiPista.updateAccionesBatch(res.cambios.map((c) => ({ id: c.id, data: { video_timestamp: c.nuevo } })));
        await recargarAcciones();
        showToast(`${res.cambios.length} tiempo(s) desplazado(s)`, 'success');
        renderSecciones();
      });
      container.querySelector('#ia-t-deshacer')?.addEventListener('click', async () => {
        if (!ultimoDeshacerTiempos?.length) return;
        await window.apiPista.updateAccionesBatch(ultimoDeshacerTiempos);
        ultimoDeshacerTiempos = null;
        await recargarAcciones();
        showToast('Desplazamiento deshecho', 'info');
        renderSecciones();
      });
      container.querySelector('#ia-t-silbatos')?.addEventListener('click', async () => {
        if (!videoLocalPath) return showToast('Necesitas vídeo local para detectar silbatos', 'warning');
        let silb = (await window.api.getWhistles?.(videoLocalPath)) || [];
        if (!silb.length && window.api.analyzeWhistles) {
          showToast('Analizando silbatos del vídeo…', 'info');
          silb = (await window.api.analyzeWhistles(videoLocalPath)) || [];
        }
        if (!silb.length) return showToast('No se encontraron silbatos', 'warning');
        previewSilbatos = alinearSaquesConSilbatos(acciones, silb, {
          alcance: tiemposFiltroAlcance === 'partido' ? 'partido' : 'set',
          setNumero: tiemposFiltroAlcance === 'partido' ? getSetVista() : Number(tiemposFiltroAlcance),
          margenTrasSilbato: tiemposMargenSilbato
        });
        renderSecciones();
      });
      container.querySelector('#ia-t-ap-silb')?.addEventListener('click', async () => {
        if (!previewSilbatos?.cambios?.length) return;
        ultimoDeshacerTiempos = previewSilbatos.cambios.map((c) => ({ id: c.id, data: { video_timestamp: c.anterior } }));
        await window.apiPista.updateAccionesBatch(previewSilbatos.cambios.map((c) => ({ id: c.id, data: { video_timestamp: c.nuevo } })));
        previewSilbatos = null;
        await recargarAcciones();
        showToast('Saques alineados con silbatos', 'success');
        renderSecciones();
      });
    }

    const videoSrcUrl = videoLocalPath
      ? (/^(https?|local-video):\/\//i.test(videoLocalPath)
        ? videoLocalPath
        : `local-video://video?path=${encodeURIComponent(videoLocalPath)}`)
      : '';

    container.innerHTML = `
      <div class="ia-page">
        <div class="ia-page-header">
          <div style="display:flex;align-items:center;gap:10px;">
            <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-volver">${icono('volver')} Volver al scouting</button>
            <h2 style="margin:0;font-size:16px;">${icono('ia', 18)} Análisis IA · ${escapeHtml(partido.equipo_nombre)} vs ${escapeHtml(partido.rival_nombre)}</h2>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="ia-btn-ir-informe">${icono('grafico')} Ver informe</button>
        </div>
        <div id="ia-page-motor-slot"></div>
        <div class="ia-page-grid">
          <div class="ia-page-izq">
            <div class="ia-video-wrap" id="ia-video-wrap">
              ${videoSrcUrl
                ? `<video id="ia-video-local" controls preload="metadata" src="${videoSrcUrl}"></video>`
                : '<div class="ia-aviso" style="padding:32px;text-align:center;">Este partido no tiene un vídeo local descargado. Abre el scouting y descarga el vídeo de YouTube o selecciona un archivo local.</div>'}
              <svg id="ia-overlay-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none" class="ia-overlay-svg"></svg>
            </div>
            <div id="ia-calib-barra-wrap"></div>
            <div id="ia-page-calib-slot"></div>
          </div>
          <div class="ia-page-der" id="ia-page-der-slot"></div>
        </div>
      </div>`;

    container.querySelector('#ia-btn-volver')?.addEventListener('click', () => {
      detenerSlowMo();
      detenerAnimacion();
      if (analizarEnCurso) window.apiPista.cancelarAnalisisIA?.();
      router.navigate('scouting-pista', { partidoId });
    });
    container.querySelector('#ia-btn-ir-informe')?.addEventListener('click', () => {
      detenerSlowMo();
      detenerAnimacion();
      router.navigate('informe-pista', { partidoId, origen: 'ia-pista' });
    });

    const svg = container.querySelector('#ia-overlay-svg');
    const vid = getVideoEl();
    const wrap = container.querySelector('#ia-video-wrap');
    if (wrap) {
      resizeObs = new ResizeObserver(() => posicionarOverlay());
      resizeObs.observe(wrap);
    }
    if (vid) {
      vid.addEventListener('loadedmetadata', posicionarOverlay);
      vid.addEventListener('timeupdate', actualizarOverlay);
      vid.addEventListener('seeked', actualizarOverlay);
      vid.addEventListener('play', iniciarAnimacion);
    }

    const coordsNorm = (evt) => {
      const r = svg.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return null;
      return { u: clamp01((evt.clientX - r.left) / r.width), v: clamp01((evt.clientY - r.top) / r.height) };
    };
    svg?.addEventListener('pointerdown', (evt) => {
      if (calibrando) {
        const h = evt.target.closest('[data-handle]');
        if (h) {
          indiceDrag = Number(h.dataset.handle);
          svg.setPointerCapture?.(evt.pointerId);
          return;
        }
        if (esquinasBorrador.length < 4) {
          const p = coordsNorm(evt);
          if (p) { esquinasBorrador.push(p); actualizarOverlay(); }
        }
        return;
      }
      if (seleccionado && seleccionado.modo === 'ataques_beta') {
        const p = coordsNorm(evt);
        const act = esquinasEnTiempo(iaConfig, seleccionado.videoTimestamp);
        const tf = act ? crearTransformacionPista(act.esquinas) : null;
        if (!p || !tf) return;
        const pM = proyectarPunto(tf.HVideoAPista, p.u, p.v);
        if (!pM) return;
        const z = puntoPistaAZona(pM.x, pM.y, seleccionado.ladoEquipo, { mitadForzada: 'rival' });
        seleccionado.puntoDestino = p;
        seleccionado.detectado = true;
        seleccionado.confianza = 100;
        if (getModoDireccion() === 'conos') {
          seleccionado.conoDestino = puntoPistaACono(seleccionado.zonaOrigen, pM.x, pM.y, seleccionado.ladoEquipo);
          seleccionado.zonaDestino = 0;
        } else {
          seleccionado.zonaDestino = z.zona;
          seleccionado.subzonaDestino = '';
          seleccionado.conoDestino = 0;
        }
        seleccionado.estado = 'pendiente';
        actualizarOverlay();
        renderSecciones();
      }
    });
    svg?.addEventListener('pointermove', (evt) => {
      if (!calibrando || indiceDrag < 0) return;
      const p = coordsNorm(evt);
      if (p) { esquinasBorrador[indiceDrag] = p; actualizarOverlay(); }
    });
    svg?.addEventListener('pointerup', () => { indiceDrag = -1; });

    try {
      [estadoGemini, estadoModelo, estadoEnsemble] = await Promise.all([
        window.apiPista.getGeminiConfigIA?.().catch(() => null),
        window.apiPista.estadoModeloIA?.().catch(() => null),
        window.apiPista.estadoEnsembleIA?.().catch(() => null)
      ]);
    } catch { /* noop */ }
    renderSecciones();
    actualizarOverlay();

    return () => {
      detenerSlowMo();
      detenerAnimacion();
      resizeObs?.disconnect();
      if (analizarEnCurso) window.apiPista.cancelarAnalisisIA?.();
    };
  });
}
