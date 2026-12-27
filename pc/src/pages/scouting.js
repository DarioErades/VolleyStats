// pantalla de scouting en vivo - la mas importante de la app

import { router } from '../router.js';
import { showToast, formatTimestamp, getYoutubeId, escapeHtml, ladoJugador } from '../utils/helpers.js';
import { TIPOS_ACCION, TIPOS_SAQUE, SUBTIPOS, RESULTADOS } from '../utils/constants.js';
import { calcularStats } from '../utils/stats-calculator.js';
import { getPrefs, savePrefs } from '../utils/theme.js';
import { actionForKey, keyFor } from '../utils/keybindings.js';
import { CALIDADES, DETALLES, pasoAsistente, porcentaje, subtiposEditables } from '../utils/modos-playa.js';
import { htmlPanel, htmlColumnas, setupPaneles } from './paneles-playa.js';
import { applyScoreDelta, scoreDeltaForResult } from '../utils/scoring.js';
import { aplicarCambios, cambiosDeCampo, esFinSet, estadoTrasAcciones, resultadoPartido, saqueTrasAcciones, setsGanados, setTerminado } from '../utils/marcador-playa.js';
import { ytEmbedUrl, setupYoutubeTracking, teardownYoutubeTracking, toggleYoutubePlayPause, seekYoutubeBy, seekYoutubeTo, setYoutubeSpeed, getYoutubeCurrentTime, isYoutubeIframePresent } from '../utils/youtube-player.js';
import { guardarPosicionVideo, leerPosicionVideo, aplicarPosicionEnVideo } from '../utils/video-posicion.js';
import { icono } from '../utils/iconos.js';
import { abrirInicioPartido } from '../utils/inicio-partido-ui.js';
import { aSegundosPartido, aSegundosVideo, minutoAccion, minutoPartido, moverAcciones, normalizarInicio } from '../utils/minuto-partido.js';
import { htmlMenu } from '../utils/menu-desplegable.js';
import { paraPlaya } from '../utils/partido-marcador.js';
import { htmlSeccionRetransmision, montarEnPagina, retransmision } from './retransmision.js';

let scoutingState = null;
let soltarRetransmision = null;
let keyHandler = null;
let processSubtypeKey = null;
let speedHoldHandler = null;
let whistleTimestamps = [];
let mouseWhistleHandler = null;
let ultimoGuardadoVideo = 0;
const CLAVE_MARCADOR = 'volleystats_marcador_playa';

function guardarPosicionActual(forzar = false) {
    if (!scoutingState?.partido?.video_url) return;
    const ahora = Date.now();
    if (!forzar && ahora - ultimoGuardadoVideo < 2000) return;

    const url = scoutingState.partido.video_url;
    const localVideo = document.getElementById('local-video');
    const speed = scoutingState.videoSpeed || 1;
    let guardado = false;

    if (isYoutubeIframePresent()) {
        guardado = guardarPosicionVideo('playa', scoutingState.partidoId, {
            url, modo: 'iframe', tiempo: getYoutubeCurrentTime(), speed
        });
    } else if (localVideo && scoutingState.partido.video_tipo === 'youtube') {
        guardado = guardarPosicionVideo('playa', scoutingState.partidoId, {
            url, modo: 'descarga', tiempo: localVideo.currentTime || 0, speed
        });
    } else if (localVideo) {
        guardado = guardarPosicionVideo('playa', scoutingState.partidoId, {
            url, modo: 'local', tiempo: localVideo.currentTime || 0, speed
        });
    }

    if (guardado) ultimoGuardadoVideo = ahora;
}

function capturarEstadoVideoAlSalir() {
    guardarPosicionActual(true);
}

async function abrirYoutubeDescargadoSiExiste() {
    if (scoutingState.partido.video_tipo !== 'youtube' || !window.api.getYoutubeDescargado) return;
    const estado = leerPosicionVideo('playa', scoutingState.partidoId, scoutingState.partido.video_url);
    if (estado?.modo === 'iframe') return;
    const partidoId = scoutingState.partidoId;
    let localUrl = null;
    try {
        localUrl = await window.api.getYoutubeDescargado(scoutingState.partido.video_url);
    } catch {
        return;
    }
    const videoContainer = document.getElementById('video-container');
    if (!localUrl || !videoContainer || scoutingState?.partidoId !== partidoId || !document.getElementById('btn-yt-download')) return;
    videoContainer.innerHTML = renderLocalVideoHtml(localUrl);
    setupVideoPlayer(videoContainer);
    if (window.api.analyzeWhistles) setupWhistleMouseNavigation(localUrl);
}

function restaurarEstadoVideoAlEntrar() {
    const estado = leerPosicionVideo('playa', scoutingState.partidoId, scoutingState.partido.video_url);
    if (estado?.modo === 'iframe') {
        document.getElementById('btn-yt-iframe')?.click();
    }
}

const claveRetransmision = () => `playa-${scoutingState.partidoId}`;

function iniciarRetransmisionPlaya() {
    const estado = scoutingState;
    const { jugador1_nombre: j1, jugador2_nombre: j2 } = estado.partido;
    soltarRetransmision?.();
    soltarRetransmision = montarEnPagina(claveRetransmision(), `${j1} / ${j2}`, (invertido) => (scoutingState === estado ? paraPlaya(estado, invertido, getPrefs()) : null));
}

export function registerScouting() {
    router.register('scouting', async (container, params) => {
        const partido = await window.api.getPartido(params.partidoId);
        if (!partido) {
            showToast('Partido no encontrado', 'error');
            router.navigate('dashboard');
            return;
        }

        const acciones = await window.api.getAcciones(params.partidoId);

        // estado del scouting
        scoutingState = {
            partidoId: params.partidoId,
            videoNuevo: params.videoNuevo,
            partido,
            acciones,
            jugadorSeleccionado: partido.jugador1_nombre,
            equipoAlSaque: 'local', // 'local' o 'rival'
            tipoAccion: null,
            subtipo: null,
            detalle: null,
            saques: {}, // tipo de saque elegido para cada jugador
            setActual: 1,
            marcadorLocal: 0,
            marcadorRival: 0,
            videoSpeed: getPrefs().videoDefaultSpeed || 1,
            wizardModalAbierto: false,
            wizardActionType: null,
            elegido: {}, // lo elegido en los pasos ya dados del asistente
            allowFullscreenSelectors: getPrefs().selectoresPantallaCompleta,
            enterTimer: null,
            backspaceTimer: null,
            reverseInterval: null
        };

        restaurarMarcador();

        container.style.padding = '16px';
        renderScoutingUI(container);
        iniciarRetransmisionPlaya();
        avisarVideoNuevo();
        setupVideoPlayer(container);
        abrirYoutubeDescargadoSiExiste();
        restaurarEstadoVideoAlEntrar();
        setupKeyboardShortcuts(container);
        setupWhistleMouseNavigation();
        refreshTimelineAndStats();
        window.addEventListener('beforeunload', capturarEstadoVideoAlSalir);
    });
}

const reglasSet = () => {
    const { puntosSet, puntosSetDecisivo } = getPrefs();
    return { puntos: puntosSet, puntosDecisivo: puntosSetDecisivo };
};

const estadoMarcador = () => ({ set: scoutingState.setActual, local: scoutingState.marcadorLocal, rival: scoutingState.marcadorRival });

const idUltimaAccion = () => scoutingState.acciones[scoutingState.acciones.length - 1]?.id ?? null;

function leerMarcadoresGuardados() {
    try { return JSON.parse(localStorage.getItem(CLAVE_MARCADOR)) || {}; } catch { return {}; }
}

// El saque y los puntos sumados a mano después de la última acción no están en las acciones:
// se recuerdan aparte para que al reabrir el partido todo siga igual.
function recordarMarcador() {
    const todos = leerMarcadoresGuardados();
    delete todos[scoutingState.partidoId];
    const recientes = Object.entries(todos).sort((a, b) => (a[1].cuando || 0) - (b[1].cuando || 0)).slice(-49);
    localStorage.setItem(CLAVE_MARCADOR, JSON.stringify({
        ...Object.fromEntries(recientes),
        [scoutingState.partidoId]: { ...estadoMarcador(), saque: scoutingState.equipoAlSaque, saques: scoutingState.saques, ultima: idUltimaAccion(), cuando: Date.now() }
    }));
}

function restaurarMarcador() {
    const { acciones, partido, partidoId } = scoutingState;
    const recordado = leerMarcadoresGuardados()[partidoId];
    const estado = estadoTrasAcciones(acciones);
    let saque = saqueTrasAcciones(acciones) || getPrefs().saqueInicial;

    if (recordado && recordado.ultima === idUltimaAccion()) {
        Object.assign(estado, { set: recordado.set, local: recordado.local, rival: recordado.rival });
        saque = recordado.saque;
    } else if (!acciones.some(esFinSet)) {
        // partidos de antes de recordar el marcador: con un solo set, el resultado son sus puntos
        const puntos = String(partido.resultado || '').match(/^(\d+)-(\d+)$/);
        if (puntos) Object.assign(estado, { local: Number(puntos[1]), rival: Number(puntos[2]) });
    }
    scoutingState.setActual = estado.set;
    scoutingState.marcadorLocal = estado.local;
    scoutingState.marcadorRival = estado.rival;
    scoutingState.equipoAlSaque = saque;
    // el último tipo de saque de cada jugador
    acciones.forEach(a => { if (a.tipo_saque) scoutingState.saques[a.jugador_nombre] = a.tipo_saque; });
    Object.assign(scoutingState.saques, recordado?.saques);
}

// Borra o edita acciones ya registradas y pone al día el marcador, en pantalla y en la base de datos.
async function modificarAcciones({ borrar = [], cambios = {} }) {
    const antes = scoutingState.acciones;
    const ultima = antes[antes.length - 1];
    const { acciones, estado, modificadas } = aplicarCambios(antes, estadoMarcador(), { borrar, cambios });

    for (const id of borrar) await window.api.deleteAccion(id);
    for (const { id, datos } of modificadas) await window.api.updateAccion(id, datos);

    scoutingState.acciones = acciones;
    scoutingState.setActual = estado.set;
    scoutingState.marcadorLocal = estado.local;
    scoutingState.marcadorRival = estado.rival;
    // si la última acción sigue igual, el saque que hay en pantalla también vale
    const nueva = acciones[acciones.length - 1];
    if (nueva?.id !== ultima?.id || nueva?.resultado !== ultima?.resultado) {
        let saqueDeLaBorrada = null;
        if (ultima && nueva?.id !== ultima.id) {
            // el último punto de un set lo hace quien lo gana
            saqueDeLaBorrada = esFinSet(ultima) ? ultima.resultado : (ultima.complejo === 'K1' ? 'rival' : 'local');
        }
        setServer(saqueDeLaBorrada || saqueTrasAcciones(acciones) || getPrefs().saqueInicial);
    }
    updateScoreUI();
    refreshTimelineAndStats();
    updateCurrentActionText();
    await guardarPartido();
}

// Puntos que no son de un jugador concreto: acierto o error del rival y error general nuestro.
async function registrarPuntoSuelto(tipo, subtipo, resultado, mensaje) {
    const data = {
        partido_id: scoutingState.partidoId,
        jugador_nombre: scoutingState.partido.jugador1_nombre,
        complejo: scoutingState.equipoAlSaque === 'rival' ? 'K1' : 'K2',
        tipo_accion: tipo,
        subtipo,
        resultado,
        set_numero: scoutingState.setActual,
        marcador_local: scoutingState.marcadorLocal.toString(),
        marcador_rival: scoutingState.marcadorRival.toString(),
        video_timestamp: getVideoTimestamp(),
        zona_campo: ''
    };
    data.id = await window.api.createAccion(data);
    scoutingState.acciones.push(data);
    sumarPunto(resultado);
    guardarPartido();
    destellarPanel();
    refreshTimelineAndStats();
    showToast(mensaje, resultado === 'punto' ? 'success' : 'info');
}

// Suma el punto que corresponde al resultado, guarda y avisa si el set ya está ganado.
function sumarPunto(resultado) {
    const punto = scoreDeltaForResult(resultado);
    if (!punto.local && !punto.rival) return;
    updateScore(punto.local ? 'local' : 'rival', 1);
    if (getPrefs().avisarFinSet && setTerminado(estadoMarcador(), reglasSet())) {
        showToast(`Set ${scoutingState.setActual} ganado ${scoutingState.marcadorLocal}-${scoutingState.marcadorRival}. Pulsa «Set» para cerrarlo.`, 'warning');
    }
}

function destellarPanel() {
    const panel = document.querySelector('.action-panel');
    panel.classList.add('action-flash');
    setTimeout(() => panel.classList.remove('action-flash'), 500);
}

function seleccionarJugador(nombre) {
    scoutingState.jugadorSeleccionado = nombre;
    document.querySelectorAll('.player-btn').forEach(b => b.classList.toggle('active', b.dataset.player === nombre));
    updateCurrentActionText();
    if (asistenteSimple()) renderWizardModal(); // el título lleva el nombre del jugador
}

const companeroDe = (nombre) => {
    const { jugador1_nombre: j1, jugador2_nombre: j2 } = scoutingState.partido;
    return nombre === j1 ? j2 : j1;
};

const tipoSaqueDe = (nombre) => scoutingState.saques[nombre] || TIPOS_SAQUE[0].label;

function elegirTipoSaque(tipo) {
    scoutingState.saques[scoutingState.jugadorSeleccionado] = tipo;
    recordarMarcador();
    renderWizardModal();
}

function limpiarSeleccion() {
    scoutingState.tipoAccion = null;
    scoutingState.subtipo = null;
    scoutingState.detalle = null;
    document.querySelectorAll('.action-btn').forEach(b => b.classList.remove('selected'));
    ocultarAsistente();
    updateCurrentActionText();
}

const confirmarBorrado = (mensaje) => !getPrefs().confirmarBorrado || confirm(mensaje);

async function setupWhistleMouseNavigation(videoPath = scoutingState.partido.video_url) {
    whistleTimestamps = [];
    if (!videoPath) return;
    try { whistleTimestamps = await window.api.getWhistles(videoPath); } catch { return; }
    if (!whistleTimestamps.length) return;
    mouseWhistleHandler = (event) => {
        if ((event.button !== 3 && event.button !== 4) || event.target.closest('input, textarea, select')) return;
        const mouseKey = event.button === 3 ? 'MouseBack' : 'MouseForward';
        const previous = keyFor('playa', 'whistle-previous') === mouseKey;
        const next = keyFor('playa', 'whistle-next') === mouseKey;
        if (!previous && !next) return;
        const video = document.getElementById('local-video');
        if (!video) return;
        const now = video.currentTime || 0;
        const target = next
            ? whistleTimestamps.find(time => time > now + 0.08)
            : [...whistleTimestamps].reverse().find(time => time < now - 0.08);
        event.preventDefault();
        if (target === undefined) return;
        video.currentTime = target;
        showToast(`Silbato: ${minuto(target)}`, 'info');
    };
    document.addEventListener('mousedown', mouseWhistleHandler);
}

function renderScoutingUI(container) {
    const { partido } = scoutingState;
    const hasVideo = partido.video_tipo && partido.video_url;
    const torneoFase = [partido.torneo || 'Sin torneo', partido.fase].filter(Boolean).join(' · ');

    const panelRegistro = `
        <div class="action-panel">
            <!-- seleccion de jugador -->
            <div>
                <div class="form-label">Jugador</div>
                <div class="player-selector">
                    <button class="player-btn ${scoutingState.jugadorSeleccionado === partido.jugador1_nombre ? 'active' : ''}"
                            data-player="${escapeHtml(partido.jugador1_nombre)}" id="player-btn-1">
                        ${escapeHtml(partido.jugador1_nombre)}
                        <span class="player-shortcut">${[`Tecla: ${keyFor('playa', 'player-1')}`, ladoJugador(partido, 1)].filter(Boolean).join(' · ')}</span>
                    </button>
                    <button class="player-btn ${scoutingState.jugadorSeleccionado === partido.jugador2_nombre ? 'active' : ''}"
                            data-player="${escapeHtml(partido.jugador2_nombre)}" id="player-btn-2">
                        ${escapeHtml(partido.jugador2_nombre)}
                        <span class="player-shortcut">${[`Tecla: ${keyFor('playa', 'player-2')}`, ladoJugador(partido, 2)].filter(Boolean).join(' · ')}</span>
                    </button>
                </div>
            </div>

            <!-- tipo de accion -->
            <div>
                <div class="form-label">Tipo de Acción</div>
                <div class="action-buttons">
                    ${Object.entries(TIPOS_ACCION).map(([key, config]) => `
                        <button class="action-btn ${scoutingState.tipoAccion === key ? 'selected' : ''}"
                                data-action="${key}">
                            ${config.label}
                            <span class="shortcut-hint">${keyFor('playa', `action-${key}`).toUpperCase()}</span>
                        </button>
                    `).join('')}
                </div>
            </div>

            <!-- accion actual -->
            <div class="current-action" id="current-action">
                <div class="current-action-label">Acción Actual</div>
                <div class="current-action-value" id="current-action-text">Selecciona jugador y acción</div>
            </div>

            <!-- registrar y deshacer -->
            <div class="registro-botones">
                <button class="btn btn-sm btn-secondary" id="btn-undo" title="Deshacer la última acción">
                    ${icono('deshacer')} Deshacer (Z)
                </button>
            </div>

            <label class="opcion-selectores">
                <span>Abrir las opciones de cada acción en pantalla</span>
                <span class="toggle-switch">
                    <input type="checkbox" id="switch-fullscreen" ${scoutingState.allowFullscreenSelectors ? 'checked' : ''}>
                    <span class="toggle-slider"></span>
                </span>
            </label>
        </div>`;

    // asistente de todas las acciones: a pantalla completa o cubriendo solo el panel de registro
    const asistente = `
        <div class="attack-modal ${scoutingState.allowFullscreenSelectors ? '' : 'inline-modal'}" id="attack-modal" style="display: none;">
            <div class="attack-modal-content" id="attack-modal-content"></div>
        </div>`;

    const paneles = [
        htmlPanel('registro', panelRegistro, { fuera: asistente }),
        hasVideo ? htmlPanel('video', `<div class="video-container" id="video-container">${renderVideoPlayer()}</div>`) : '',
        htmlPanel('historial', `<div class="timeline-container" id="timeline-container"><div class="timeline-items" id="timeline-items">${renderTimeline()}</div></div>`, {
            botones: `<button class="modulo-btn" id="btn-fullscreen-timeline" title="Ampliar el historial">${icono('ampliar')}</button>`
        }),
        htmlPanel('estadisticas', `<div class="live-stats" id="live-stats">${renderLiveStats()}</div>`)
    ].join('');

    container.innerHTML = `
        <div class="scouting-layout con-modulos scouting-playa">
            <!-- cabecera del partido -->
            <div class="scouting-header">
                <button class="btn btn-sm btn-secondary btn-volver-partidos" id="btn-volver" title="Volver a los partidos" aria-label="Volver a los partidos">${icono('volver')}</button>
                <div class="partido-resumen">
                    <div class="partido-resumen-pareja" title="${escapeHtml(partido.jugador1_nombre)} / ${escapeHtml(partido.jugador2_nombre)}">${escapeHtml(partido.jugador1_nombre)} / ${escapeHtml(partido.jugador2_nombre)}</div>
                    <div class="partido-resumen-torneo" title="${escapeHtml(torneoFase)}">${escapeHtml(torneoFase)}</div>
                </div>
                <div class="scoreboard-controls">
                    <div class="scoreboard">
                        <div class="server-indicator local ${scoutingState.equipoAlSaque === 'local' ? 'active' : ''}" id="server-local">${icono('balon')}</div>
                        <span class="set-label" id="set-label">${textoSet()}</span>
                        <span class="score" id="score-local" title="Click Izq: +1 | Click Der: -1">${scoutingState.marcadorLocal}</span>
                        <span class="score-separator">-</span>
                        <span class="score" id="score-rival" title="Click Izq: +1 | Click Der: -1">${scoutingState.marcadorRival}</span>
                        <div class="server-indicator rival ${scoutingState.equipoAlSaque === 'rival' ? 'active' : ''}" id="server-rival">${icono('balon')}</div>
                    </div>
                    <div id="indicador-retransmision"></div>
                </div>
                <div class="scouting-botones">
                    <button class="btn btn-sm btn-primary" id="btn-finalizar-set" title="Finalizar el set actual y pasar al siguiente">${icono('bandera')} Set</button>
                    <button class="btn btn-sm btn-secondary" id="btn-ver-informe">${icono('grafico')} Informe</button>
                    ${htmlMenu({ icono: 'video', texto: 'Vídeo', grupos: [{ opciones: [
                        { id: 'btn-generador-videos', icono: 'cinta', texto: 'Generar vídeos', ayuda: 'Resúmenes, puntos o jugadas sueltas', oculta: !['local', 'youtube'].includes(partido.video_tipo) },
                        { id: 'btn-ia-playa', icono: 'ia', texto: 'Análisis con IA', ayuda: 'Direcciones y tiempos', oculta: !hasVideo },
                        { id: 'btn-inicio-partido', icono: 'cronometro', texto: 'Inicio del partido', ayuda: 'El minuto del vídeo que cuenta como 00:00:00', oculta: !hasVideo }
                    ] }] })}
                    ${htmlMenu({ icono: 'balon', texto: 'Partido', grupos: [{ titulo: 'Datos del partido', opciones: [
                        { id: 'btn-ajustes-partido', icono: 'ajustes', texto: 'Ajustes del partido', ayuda: 'Torneo, jugadores, vídeo y retransmisión' },
                        { id: 'btn-notas-partido', icono: 'notas', texto: 'Notas' }
                    ] }, { titulo: 'Archivo', opciones: [
                        { id: 'btn-guardar-partido', icono: 'guardar', texto: 'Guardar ahora' },
                        { id: 'btn-exportar-partido', icono: 'exportar', texto: 'Exportar', ayuda: 'Para seguir en otro ordenador' }
                    ] }, { titulo: 'Pantalla', opciones: [
                        { id: 'btn-restablecer-paneles', icono: 'restablecer', texto: 'Restablecer paneles', ayuda: 'A su tamaño y posición originales' }
                    ] }] })}
                </div>
            </div>

            ${htmlColumnas(paneles)}
        </div>

        <!-- modal de notas del partido -->
        <div class="attack-modal" id="notes-modal" style="display: none;">
            <div class="notes-modal-content">
                <div class="notes-header">
                    <h3>${icono('notas', 18)} Notas del Partido</h3>
                    <button id="btn-close-notes" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div class="notes-toolbar" id="notes-toolbar">
                    <button class="btn btn-sm btn-secondary" data-cmd="bold"><b>B</b></button>
                    <button class="btn btn-sm btn-secondary" data-cmd="italic"><i>I</i></button>
                    <button class="btn btn-sm btn-secondary" data-cmd="underline"><u>U</u></button>
                    <button class="btn btn-sm btn-secondary" data-cmd="insertUnorderedList">• Lista</button>
                    <button class="btn btn-sm btn-secondary" data-cmd="insertOrderedList">1. Lista</button>
                </div>
                <div id="notes-editor" class="notes-editor" contenteditable="true" spellcheck="false"></div>
                <div class="notes-footer">
                    <button id="btn-save-notes" class="btn btn-primary">${icono('guardar')} Guardar Notas</button>
                </div>
            </div>
        </div>

        <!-- modal de videos -->
        <div class="attack-modal" id="videos-modal" style="display: none;">
            <div class="notes-modal-content" style="max-width: 500px;">
                <div class="notes-header">
                    <h3>${icono('video', 18)} Generador de Vídeos</h3>
                    <button id="btn-close-videos" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div style="padding: 16px; display: flex; flex-direction: column; gap: 12px;">
                    <div style="margin-bottom: 4px;">
                        <label class="form-label">Modo de Generación</label>
                        <select id="vid-generar-modo" class="form-input" style="width: 100%; background: var(--bg-input); border: 1px solid var(--border); color: var(--text-primary); padding: 8px; border-radius: 6px; height: 38px;">
                            <option value="filtrar">Filtrar jugadas específicas</option>
                            <option value="puntos">Todos los puntos completos (de principio a fin)</option>
                            <option value="favoritos">Sólo las jugadas marcadas como Favoritas</option>
                        </select>
                    </div>
                    
                    <div id="vid-filtros-container" style="display: flex; flex-direction: column; gap: 12px;">
                        <div style="display: flex; gap: 12px;">
                            <div style="flex: 1;">
                                <label class="form-label">Jugador</label>
                                <select id="vid-jugador" class="form-input">
                                    <option value="">Ambos Jugadores</option>
                                    <option value="${escapeHtml(partido.jugador1_nombre)}">${escapeHtml(partido.jugador1_nombre)}</option>
                                    <option value="${escapeHtml(partido.jugador2_nombre)}">${escapeHtml(partido.jugador2_nombre)}</option>
                                </select>
                            </div>
                            <div style="flex: 1;">
                                <label class="form-label">Complejo</label>
                                <select id="vid-complejo" class="form-input">
                                    <option value="">Cualquiera</option>
                                    <option value="K1">K1</option>
                                    <option value="K2">K2</option>
                                </select>
                            </div>
                        </div>
                        <div style="display: flex; gap: 12px;">
                            <div style="flex: 1;">
                                <label class="form-label">Tipo de Acción</label>
                                <select id="vid-accion" class="form-input">
                                    <option value="">Todas</option>
                                    <option value="saque">Saque</option>
                                    <option value="recepcion">Recepción</option>
                                    <option value="colocacion">Colocación</option>
                                    <option value="ataque">Ataque</option>
                                    <option value="bloqueo">Bloqueo</option>
                                    <option value="defensa">Defensa</option>
                                </select>
                            </div>
                            <div style="flex: 1;">
                                <label class="form-label">Resultado</label>
                                <select id="vid-resultado" class="form-input">
                                    <option value="">Cualquiera</option>
                                    <option value="punto">Punto</option>
                                    <option value="continuidad">Continuidad</option>
                                    <option value="error">Error</option>
                                    <option value="bloqueado">Bloqueado</option>
                                </select>
                            </div>
                        </div>
                    </div>
                    <div style="display: flex; gap: 12px;">
                        <div style="flex: 1;">
                            <label class="form-label">Set</label>
                            <select id="vid-set" class="form-input">
                                <option value="">Todos los sets</option>
                                <option value="1">Primer set</option>
                                <option value="2">Segundo set</option>
                                <option value="3">Tercer set</option>
                            </select>
                        </div>
                        <div style="flex: 1;">
                            <label class="form-label">Margen Antes (s)</label>
                            <input type="number" id="vid-margin-pre" class="form-input" value="${getPrefs().clipAntes}" min="0" max="10">
                        </div>
                        <div style="flex: 1;">
                            <label class="form-label">Margen Después (s)</label>
                            <input type="number" id="vid-margin-post" class="form-input" value="${getPrefs().clipDespues}" min="0" max="10">
                        </div>
                    </div>
                    <label style="display: flex; align-items: center; gap: 10px; cursor: pointer; color: var(--text-primary); font-size: 0.9rem; padding: 8px 0;">
                        <input type="checkbox" id="vid-mostrar-acciones" ${getPrefs().clipAcciones ? 'checked' : ''} style="width: 16px; height: 16px; accent-color: #38bdf8;">
                        ${icono('tarjeta')} Mostrar tarjeta con las acciones de cada punto en el vídeo
                    </label>
                    <label style="display: flex; align-items: center; gap: 10px; cursor: pointer; color: var(--text-primary); font-size: 0.9rem; padding: 8px 0; margin-top: -8px;">
                        <input type="checkbox" id="vid-con-marcador" ${getPrefs().clipMarcador ? 'checked' : ''} style="width: 16px; height: 16px; accent-color: #38bdf8;">
                        ${icono('numero')} Incluir marcador en el vídeo
                    </label>
                    <div id="vid-progress-container" style="display: none; margin-top: 8px;">
                        <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                            <label class="form-label" style="margin: 0;">Exportando vídeo...</label>
                            <span id="vid-progress-text" style="color: var(--text-primary); font-size: 12px;">0%</span>
                        </div>
                        <div style="width: 100%; height: 8px; background: #334155; border-radius: 4px; overflow: hidden;">
                            <div id="vid-progress-bar" style="width: 0%; height: 100%; background: #38bdf8; transition: width 0.2s;"></div>
                        </div>
                    </div>
                    <button id="btn-generar-videos-run" class="btn btn-primary mt-16" style="width: 100%;">${icono('video')} Generar Vídeo (Combina la jugada)</button>
                </div>
            </div>
        </div>

        <!-- modal de edicion de accion -->
        <div class="attack-modal" id="edit-action-modal" style="display: none;">
            <div class="notes-modal-content" style="max-width: 400px;">
                <div class="notes-header">
                    <h3>${icono('editar', 18)} Editar Acción</h3>
                    <button id="btn-close-edit" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div style="padding: 16px; display: flex; flex-direction: column; gap: 12px;">
                    <div>
                        <label class="form-label">Jugador</label>
                        <select id="edit-jugador" class="form-input">
                            <option value="${escapeHtml(partido.jugador1_nombre)}">${escapeHtml(partido.jugador1_nombre)}</option>
                            <option value="${escapeHtml(partido.jugador2_nombre)}">${escapeHtml(partido.jugador2_nombre)}</option>
                        </select>
                    </div>
                    <div>
                        <label class="form-label">Tipo de Acción</label>
                        <select id="edit-tipo" class="form-input">
                            <option value="saque">Saque</option>
                            <option value="recepcion">Recepción</option>
                            <option value="colocacion">Colocación</option>
                            <option value="ataque">Ataque</option>
                            <option value="bloqueo">Bloqueo</option>
                            <option value="defensa">Defensa</option>
                            <option value="rival">Acierto Rival</option>
                            <option value="error_general">Error General</option>
                        </select>
                    </div>
                    <div>
                        <label class="form-label">Subtipo (Detalle)</label>
                        <select id="edit-subtipo" class="form-input"></select>
                    </div>
                    <div id="edit-grupo-detalle">
                        <label class="form-label">Cómo Queda</label>
                        <select id="edit-detalle" class="form-input"></select>
                    </div>
                    <div id="edit-grupo-saque">
                        <label class="form-label">Tipo de Saque</label>
                        <select id="edit-tipo-saque" class="form-input">
                            <option value="">Sin anotar</option>
                            ${TIPOS_SAQUE.map(t => `<option value="${t.label}">${t.label}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="form-label" id="edit-tiempo-etiqueta" for="edit-tiempo">${textoCampoTiempo()}</label>
                        <input type="number" id="edit-tiempo" class="form-input" step="0.01">
                    </div>
                    <div>
                        <label class="form-label">Resultado Final</label>
                        <select id="edit-resultado" class="form-input">
                            <option value="punto">Punto</option>
                            <option value="error">Error</option>
                            <option value="continuidad">Continuidad</option>
                            <option value="bloqueado">Bloqueado</option>
                            <option value="neutra">Neutra</option>
                        </select>
                    </div>
                </div>
                <div class="notes-footer">
                    <button id="btn-save-edit" class="btn btn-primary">${icono('guardar')} Guardar Cambios</button>
                </div>
            </div>
        </div>

        <!-- Modal para ajustes del partido -->
        <div class="attack-modal" id="modal-ajustes-partido" style="display: none;">
            <div class="notes-modal-content" style="max-width: 500px;">
                <div class="notes-header">
                    <h3>${icono('ajustes', 18)} Ajustes del Partido</h3>
                    <button id="btn-ajustes-cancelar-x" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div style="padding: 16px; display: flex; flex-direction: column; gap: 12px;">
                    <div>
                        <label class="form-label">Torneo</label>
                        <input type="text" id="ajustes-torneo" class="form-input" style="width: 100%;">
                    </div>

                    <div>
                        <label class="form-label">Fase</label>
                        <select id="ajustes-fase" class="form-input" style="width: 100%; height: 38px;">
                            <option value="">Seleccionar fase...</option>
                            <option value="Fase de Grupos">Fase de Grupos</option>
                            <option value="Dieciseisavos">Dieciseisavos</option>
                            <option value="Octavos de Final">Octavos de Final</option>
                            <option value="Cuartos de Final">Cuartos de Final</option>
                            <option value="Semifinal">Semifinal</option>
                            <option value="Partido por el Bronce">Partido por el Bronce</option>
                            <option value="Final">Final</option>
                        </select>
                    </div>

                    <div>
                        <label class="form-label">Lado de cada jugador</label>
                        <select id="ajustes-lado" class="form-input" style="width: 100%; height: 38px;">
                            <option value="">Sin indicar</option>
                            <option value="4">${escapeHtml(partido.jugador1_nombre)} por 4 · ${escapeHtml(partido.jugador2_nombre)} por 2</option>
                            <option value="2">${escapeHtml(partido.jugador1_nombre)} por 2 · ${escapeHtml(partido.jugador2_nombre)} por 4</option>
                        </select>
                    </div>

                    <div>
                        <label class="form-label">Origen del Vídeo</label>
                        <div style="display: flex; gap: 16px; margin-top: 6px;">
                            <label style="color: var(--text-primary); cursor: pointer; display: flex; align-items: center; gap: 6px;">
                                <input type="radio" name="ajustes-video-tipo" value="youtube"> YouTube
                            </label>
                            <label style="color: var(--text-primary); cursor: pointer; display: flex; align-items: center; gap: 6px;">
                                <input type="radio" name="ajustes-video-tipo" value="local"> Archivo Local
                            </label>
                            <label style="color: var(--text-primary); cursor: pointer; display: flex; align-items: center; gap: 6px;">
                                <input type="radio" name="ajustes-video-tipo" value="ninguno"> Sin vídeo
                            </label>
                        </div>
                    </div>

                    <!-- Input YouTube -->
                    <div id="ajustes-group-youtube" style="display: none;">
                        <label class="form-label">Enlace de YouTube</label>
                        <input type="text" id="ajustes-youtube-url" class="form-input" placeholder="https://www.youtube.com/watch?v=..." style="width: 100%;">
                    </div>

                    <!-- Input Local -->
                    <div id="ajustes-group-local" style="display: none;">
                        <label class="form-label">Archivo de Vídeo Local</label>
                        <div style="display: flex; gap: 8px;">
                            <input type="text" id="ajustes-local-path" class="form-input" readonly style="flex: 1; background: var(--bg-input); color: var(--text-secondary); cursor: not-allowed; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                            <button class="btn btn-secondary" id="btn-ajustes-elegir-local">Seleccionar...</button>
                        </div>
                    </div>
                    ${htmlSeccionRetransmision}
                </div>
                <div class="notes-footer" style="display: flex; gap: 12px; justify-content: flex-end;">
                    <button class="btn btn-secondary" id="btn-ajustes-cancelar">Cancelar</button>
                    <button class="btn btn-primary" id="btn-ajustes-guardar">${icono('guardar')} Guardar Cambios</button>
                </div>
            </div>
        </div>
    `;

    const restablecerPaneles = setupPaneles(Boolean(hasVideo));
    document.getElementById('btn-restablecer-paneles').addEventListener('click', () => {
        restablecerPaneles();
        showToast('Paneles en su tamaño y posición originales', 'info');
    });
    document.getElementById('btn-inicio-partido')?.addEventListener('click', elegirInicioPartido);
    setupActionPanelEvents(container);
    setupNotesEvents();
    setupEditActionEvents();
    setupAjustesEvents();
}

function setupNotesEvents() {
    const modal = document.getElementById('notes-modal');
    const btnOpen = document.getElementById('btn-notas-partido');
    const btnClose = document.getElementById('btn-close-notes');
    const btnSave = document.getElementById('btn-save-notes');
    const editor = document.getElementById('notes-editor');

    document.getElementById('notes-toolbar')?.addEventListener('mousedown', (e) => {
        const btn = e.target.closest('[data-cmd]');
        if (!btn) return;
        e.preventDefault();
        document.execCommand(btn.dataset.cmd, false, null);
    });

    btnOpen.addEventListener('click', () => {
        // Cargar notas actuales
        editor.innerHTML = scoutingState.partido.notas || '';
        modal.style.display = 'flex';
        scoutingState.wizardModalAbierto = true; // reutilizamos esto para pausar atajos
        setTimeout(() => editor.focus(), 50);
    });

    btnClose.addEventListener('click', () => {
        modal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });

    btnSave.addEventListener('click', async () => {
        const html = editor.innerHTML;
        scoutingState.partido.notas = html;
        await window.api.updatePartido(scoutingState.partidoId, { notas: html });
        showToast('Notas guardadas', 'success');
        modal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });
}

function setupEditActionEvents() {
    const modal = document.getElementById('edit-action-modal');
    const btnClose = document.getElementById('btn-close-edit');
    const btnSave = document.getElementById('btn-save-edit');

    btnClose.addEventListener('click', () => {
        modal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
        scoutingState.editingActionId = null;
    });

    const videosModal = document.getElementById('videos-modal');
    const filtersContainer = document.getElementById('vid-filtros-container');
    const modeSelector = document.getElementById('vid-generar-modo');

    modeSelector?.addEventListener('change', (e) => {
        if (filtersContainer) {
            filtersContainer.style.display = e.target.value === 'puntos' ? 'none' : 'flex';
        }
    });

    document.getElementById('btn-generador-videos')?.addEventListener('click', () => {
        if (modeSelector) modeSelector.value = 'filtrar';
        if (filtersContainer) filtersContainer.style.display = 'flex';
        videosModal.style.display = 'flex';
        scoutingState.wizardModalAbierto = true;
    });
    document.getElementById('btn-close-videos')?.addEventListener('click', () => {
        videosModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });
    
    // IPC Progress listener
    if (window.api && window.api.onVideoProgress) {
        window.api.onVideoProgress((pct) => {
            const bar = document.getElementById('vid-progress-bar');
            const txt = document.getElementById('vid-progress-text');
            if (bar && txt) {
                bar.style.width = pct + '%';
                txt.textContent = pct + '%';
            }
        });
    }

    document.getElementById('btn-generar-videos-run')?.addEventListener('click', async () => {
        const btnRun = document.getElementById('btn-generar-videos-run');
        const filters = {};
        const modo = modeSelector ? modeSelector.value : 'filtrar';
        filters.modo = modo;

        const jug = document.getElementById('vid-jugador').value;
        const comp = document.getElementById('vid-complejo').value;
        const acc = document.getElementById('vid-accion').value;
        const res = document.getElementById('vid-resultado').value;
        const mPre = document.getElementById('vid-margin-pre').value;
        const mPost = document.getElementById('vid-margin-post').value;
        const setNum = document.getElementById('vid-set')?.value;
        const mostrarAcciones = document.getElementById('vid-mostrar-acciones')?.checked;
        const conMarcador = document.getElementById('vid-con-marcador')?.checked !== false; // por defecto true
        
        if (modo !== 'puntos' && modo !== 'favoritos') {
            if (jug) filters.jugador_nombre = jug;
            if (comp) filters.complejo = comp;
            if (acc) filters.tipo_accion = acc;
            if (res) filters.resultado = res;
        }
        
        if (setNum) filters.set_numero = parseInt(setNum, 10);
        if (mostrarAcciones) filters.mostrar_acciones = true;
        filters.con_marcador = conMarcador;
        filters.pre_margin = mPre ? parseFloat(mPre) : getPrefs().clipAntes;
        filters.post_margin = mPost ? parseFloat(mPost) : getPrefs().clipDespues;

        btnRun.disabled = true;
        btnRun.innerHTML = `${icono('espera')} Generando...`;
        
        const progContainer = document.getElementById('vid-progress-container');
        const progBar = document.getElementById('vid-progress-bar');
        const progText = document.getElementById('vid-progress-text');
        if (progContainer) progContainer.style.display = 'block';
        if (progBar) progBar.style.width = '0%';
        if (progText) progText.textContent = '0%';

        try {
            const path = await window.api.generateVideoHighlights(scoutingState.partidoId, filters);
            if (path) {
                showToast('Vídeo generado con éxito', 'success');
                videosModal.style.display = 'none';
                scoutingState.wizardModalAbierto = false;
            }
        } catch (err) {
            showToast(err.message || 'Error al generar vídeo', 'error');
        } finally {
            btnRun.disabled = false;
            btnRun.innerHTML = `${icono('video')} Generar Vídeo (Combina la jugada)`;
            if (progContainer) progContainer.style.display = 'none';
        }
    });

    const editModal = document.getElementById('edit-action-modal');
    const tipoSelect = document.getElementById('edit-tipo');
    tipoSelect.addEventListener('change', (e) => {
        populateEditSubtipo(e.target.value, '');
        populateEditDetalle(e.target.value, '');
        document.getElementById('edit-grupo-saque').hidden = e.target.value !== 'saque';
    });

    // en defensa y colocación, cómo queda decide el resultado
    document.getElementById('edit-detalle').addEventListener('change', (e) => {
        const calidad = CALIDADES[tipoSelect.value]?.find(c => c.detalle === e.target.value);
        if (calidad) document.getElementById('edit-resultado').value = calidad.resultado;
    });

    btnSave.addEventListener('click', async () => {
        if (!scoutingState.editingActionId) return;

        const updatedData = {
            jugador_nombre: document.getElementById('edit-jugador').value,
            tipo_accion: document.getElementById('edit-tipo').value,
            subtipo: document.getElementById('edit-subtipo').value,
            detalle: document.getElementById('edit-detalle').value,
            resultado: document.getElementById('edit-resultado').value,
            tipo_saque: document.getElementById('edit-tipo').value === 'saque' ? document.getElementById('edit-tipo-saque').value : '',
            video_timestamp: aSegundosVideo(document.getElementById('edit-tiempo').value, scoutingState.partido.video_inicio) || 0
        };

        await modificarAcciones({ cambios: { [scoutingState.editingActionId]: updatedData } });

        showToast('Acción actualizada', 'success');
        modal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
        scoutingState.editingActionId = null;
    });
}

function renderVideoPlayer() {
    const { partido } = scoutingState;

    if (!partido.video_tipo || !partido.video_url) {
        return `
            <div class="video-placeholder">
                <div class="video-placeholder-icon">${icono('video')}</div>
                <p>Sin vídeo cargado</p>
                <p style="font-size: 12px; margin-top: 4px;">Puedes añadir un vídeo editando el partido</p>
            </div>
        `;
    }

    if (partido.video_tipo === 'youtube') {
        const ytId = getYoutubeId(partido.video_url);
        return `
            <div class="video-placeholder" id="yt-choice-container" style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:12px; padding:20px; text-align:center;">
                <div style="font-size: 32px;">${icono('television', 36)}</div>
                <div style="font-weight: bold; color: white; font-size: 16px;">Vídeo de YouTube Detectado</div>
                <p style="font-size: 12px; color: var(--text-muted); max-width: 320px;">
                    ¿Cómo prefieres reproducir este vídeo para la sesión de scouting?
                </p>
                <div style="display:flex; gap:10px; margin-top:8px; flex-wrap:wrap; justify-content:center;">
                    <button id="btn-yt-iframe" class="btn btn-primary" style="padding:8px 16px; font-size:13px; display:flex; align-items:center; gap:6px;">
                        ${icono('television')} Ver con Iframe (Streaming Directo)
                    </button>
                    <button id="btn-yt-download" class="btn btn-secondary" style="padding:8px 16px; font-size:13px; display:flex; align-items:center; gap:6px;">
                        ${icono('importar')} Descargar y Ver Localmente (Offline)
                    </button>
                </div>
                <div id="yt-progress-bar-wrap" style="width:80%;height:4px;background:rgba(255,255,255,0.15);border-radius:4px;margin-top:12px;overflow:hidden;display:none;">
                    <div id="yt-progress-bar-inner" style="height:100%;width:0%;background:var(--accent);transition:width 0.3s;"></div>
                </div>
                <p id="yt-status-msg" style="font-size: 11px; color: var(--text-muted); margin-top: 4px; display:none;"></p>
                <div id="whistle-progress-wrap" style="width:80%; height:5px; background:rgba(255,255,255,.15); border-radius:4px; overflow:hidden; display:none;"><div id="whistle-progress-bar" style="width:0%; height:100%; background:var(--accent-primary); transition:width .2s;"></div></div>
            </div>
        `;
    }

    // video local
    const srcUrl = partido.video_url.startsWith('http') ? partido.video_url : `local-video://video?path=${encodeURIComponent(partido.video_url)}`;
    return renderLocalVideoHtml(srcUrl);
}

function renderLocalVideoHtml(srcUrl) {
    return `
        <video id="local-video" preload="metadata">
            <source src="${srcUrl}">
            Tu navegador no soporta la reproducción de vídeo
        </video>
        <div class="video-controls" id="video-controls">
            <button id="btn-play-pause">${icono('reproducir')}</button>
            <div class="video-progress" id="video-progress">
                <div class="video-progress-bar" id="video-progress-bar"></div>
            </div>
            <span class="video-time" id="video-time">00:00 / 00:00</span>
            <button id="btn-inicio-video" title="Elegir en qué minuto del vídeo empieza el partido (00:00:00)" aria-label="Inicio del partido">${icono('cronometro')}</button>
            <div style="display:flex; align-items:center; gap:2px; margin-left:8px; margin-right:8px;">
                <button id="btn-speed-down" style="background:transparent; border:none; color:white; cursor:pointer;" title="Reducir Velocidad">-</button>
                <span class="speed-indicator" id="speed-indicator" style="min-width:30px; text-align:center;">1x</span>
                <button id="btn-speed-up" style="background:transparent; border:none; color:white; cursor:pointer;" title="Aumentar Velocidad">+</button>
            </div>
            <button id="btn-fullscreen">${icono('ampliar')}</button>
        </div>
    `;
}

function setupVideoPlayer(container) {
    const btnIframe = document.getElementById('btn-yt-iframe');
    const btnDownload = document.getElementById('btn-yt-download');

    if (btnIframe && btnDownload) {
        btnIframe.addEventListener('click', () => {
            const ytId = getYoutubeId(scoutingState.partido.video_url);
            const videoContainer = document.getElementById('video-container');
            if (videoContainer && ytId) {
                const previo = leerPosicionVideo('playa', scoutingState.partidoId, scoutingState.partido.video_url);
                const inicio = previo?.tiempo || 0;
                const speed = previo?.speed || scoutingState.videoSpeed || 1;
                scoutingState.videoSpeed = speed;
                videoContainer.innerHTML = `
                    <div style="position:relative; width:100%; height:100%; aspect-ratio:16/9; background:#000;">
                        <iframe id="yt-iframe-player" src="${ytEmbedUrl(ytId, inicio)}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="width:100%; height:100%; border:none;"></iframe>
                    </div>
                `;
                showToast('Reproduciendo Streaming directo de YouTube', 'success');
                setupYoutubeTracking({
                    initialTime: inicio,
                    onReady: () => { if (speed !== 1) setYoutubeSpeed(speed); },
                    onTimeUpdate: () => guardarPosicionActual(false)
                });
            } else {
                showToast('URL de YouTube no válida', 'error');
            }
        });

        btnDownload.addEventListener('click', () => {
            showToast('Preparando vídeo y análisis local de silbatos…', 'info');
            setupYoutubeDownload(container);
        });
        return;
    }

    const video = document.getElementById('local-video');
    if (!video) return;

    const previo = leerPosicionVideo('playa', scoutingState.partidoId, scoutingState.partido.video_url);
    const speedInicial = previo?.speed || scoutingState.videoSpeed || 1;
    aplicarPosicionEnVideo(video, previo?.tiempo || 0, {
        speed: speedInicial,
        onAplicado: () => {
            scoutingState.videoSpeed = speedInicial;
            const ind = document.getElementById('speed-indicator');
            if (ind) ind.textContent = `${speedInicial}x`;
        }
    });

    const progressBar = document.getElementById('video-progress-bar');
    const playPause = document.getElementById('btn-play-pause');
    document.getElementById('btn-inicio-video')?.addEventListener('click', elegirInicioPartido);
    const progress = document.getElementById('video-progress');
    const fullscreen = document.getElementById('btn-fullscreen');

    video.addEventListener('timeupdate', () => {
        if (!video.duration || !Number.isFinite(video.duration)) return;
        const pct = (video.currentTime / video.duration) * 100;
        progressBar.style.width = pct + '%';
        pintarRelojVideo();
        guardarPosicionActual(false);
    });

    video.addEventListener('play', () => { playPause.innerHTML = icono('pausa'); });
    video.addEventListener('pause', () => { playPause.innerHTML = icono('reproducir'); guardarPosicionActual(true); });
    video.addEventListener('seeked', () => guardarPosicionActual(true));

    playPause.addEventListener('click', () => {
        video.paused ? video.play() : video.pause();
    });

    progress.addEventListener('click', (e) => {
        const rect = progress.getBoundingClientRect();
        const pct = (e.clientX - rect.left) / rect.width;
        video.currentTime = pct * video.duration;
    });

    fullscreen.addEventListener('click', () => {
        const videoContainer = document.getElementById('video-container');
        if (document.fullscreenElement) {
            document.exitFullscreen();
        } else {
            videoContainer.requestFullscreen();
        }
    });

    const speedDown = document.getElementById('btn-speed-down');
    if (speedDown) speedDown.addEventListener('click', () => changeVideoSpeed(-0.25));
    const speedUp = document.getElementById('btn-speed-up');
    if (speedUp) speedUp.addEventListener('click', () => changeVideoSpeed(0.25));

    video.addEventListener('keydown', (e) => {
        if (e.key === keyFor('playa', 'video-backward')) { e.preventDefault(); seekVideo(-(getPrefs().videoSeekSeconds || 5)); }
        else if (e.key === keyFor('playa', 'video-forward')) { e.preventDefault(); seekVideo(getPrefs().videoSeekSeconds || 5); }
        else if (e.key === keyFor('playa', 'video-play')) { e.preventDefault(); toggleVideoPlayPause(); }
    });
}

async function setupYoutubeDownload(container) {
    const statusMsg = document.getElementById('yt-status-msg');
    const progressWrap = document.getElementById('yt-progress-bar-wrap');
    const progressBar = document.getElementById('yt-progress-bar-inner');
    const whistleProgressWrap = document.getElementById('whistle-progress-wrap');
    const whistleProgressBar = document.getElementById('whistle-progress-bar');
    const videoContainer = document.getElementById('video-container');

    if (statusMsg) { statusMsg.textContent = 'Iniciando descarga del vídeo...'; statusMsg.style.display = 'block'; }
    if (progressWrap) progressWrap.style.display = 'block';
    if (progressBar) progressBar.style.width = '0%';

    if (window.api?.onYtProgress) {
        window.api.onYtProgress((prog) => {
            if (progressBar && prog.percent !== undefined) {
                progressBar.style.width = `${Math.min(100, Math.max(0, prog.percent))}%`;
            }
            if (statusMsg && prog.text) {
                statusMsg.textContent = `Descargando: ${prog.text}`;
            }
        });
    }

    try {
        const localUrl = await window.api.resolveYoutube(scoutingState.partido.video_url);
        if (progressBar) progressBar.style.width = '100%';
        if (statusMsg) statusMsg.textContent = 'Analizando silbatos localmente…';
        if (whistleProgressWrap) whistleProgressWrap.style.display = 'block';
        if (!window.api.analyzeWhistles || !window.api.onWhistleProgress) {
            if (statusMsg) statusMsg.innerHTML = `${icono('aviso')} Reinicia VolleyStats para activar el análisis local de silbatos.`;
            showToast('Reinicia la aplicación para activar el análisis de silbatos', 'warning');
        } else {
        window.api.onWhistleProgress?.((progress) => {
            if (whistleProgressBar) whistleProgressBar.style.width = `${progress.percent || 0}%`;
        });
        try {
            const whistles = await window.api.analyzeWhistles(localUrl);
            if (statusMsg) statusMsg.innerHTML = `${icono('correcto')} Análisis terminado: ${whistles.length} silbatos cargados`;
            if (whistleProgressBar) whistleProgressBar.style.width = '100%';
            showToast(`Análisis terminado: ${whistles.length} silbatos cargados`, 'success');
        } catch (error) {
            console.warn('No se pudo analizar los silbatos:', error);
            if (statusMsg) statusMsg.textContent = 'No se pudieron analizar los silbatos';
        }
        }

        // sustituimos el placeholder por el video nativo
        if (videoContainer) {
            videoContainer.innerHTML = renderLocalVideoHtml(localUrl);
            setupVideoPlayer(videoContainer);
            if (window.api.analyzeWhistles) setupWhistleMouseNavigation(localUrl);
        }
    } catch (err) {
        if (statusMsg) statusMsg.textContent = `Error al descargar: ${err.message}`;
        if (progressBar) { progressBar.style.width = '0%'; progressBar.style.background = '#f44'; }
    }
}

function setupActionPanelEvents(container) {
    const { partido } = scoutingState;

    // selector de jugador
    document.querySelectorAll('.player-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            seleccionarJugador(btn.dataset.player);
        });
    });

    // toggle pantalla completa selectores
    const switchFullscreen = document.getElementById('switch-fullscreen');
    if (switchFullscreen) {
        switchFullscreen.addEventListener('change', (e) => {
            scoutingState.allowFullscreenSelectors = e.target.checked;
            savePrefs({ selectoresPantallaCompleta: e.target.checked });
            e.target.blur(); // con el foco en la casilla los atajos no funcionan
            const modal = document.getElementById('attack-modal');
            if (scoutingState.allowFullscreenSelectors) {
                modal.classList.remove('inline-modal');
            } else {
                modal.classList.add('inline-modal');
            }
        });
    }

    // botones de accion
    document.querySelectorAll('.action-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            selectActionType(btn.dataset.action);
        });
    });

    // botones de score (click izq sumar, click der restar)
    const scoreLocal = document.getElementById('score-local');
    const scoreRival = document.getElementById('score-rival');

    scoreLocal.addEventListener('click', () => { updateScore('local', 1); guardarPartido(); });
    scoreLocal.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        updateScore('local', -1);
        guardarPartido();
    });

    scoreRival.addEventListener('click', () => { updateScore('rival', 1); guardarPartido(); });
    scoreRival.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        updateScore('rival', -1);
        guardarPartido();
    });

    // cambiar saque manual si se clica en el indicador
    document.getElementById('server-local').addEventListener('click', () => { setServer('local'); recordarMarcador(); updateCurrentActionText(); });
    document.getElementById('server-rival').addEventListener('click', () => { setServer('rival'); recordarMarcador(); updateCurrentActionText(); });

    // Ya no hacemos setup inicial del modal de ataque aqui, se hace en renderAttackModal()
    // boton deshacer
    document.getElementById('btn-undo').addEventListener('click', deshacerUltimaAccion);

    // botones de cabecera
    document.getElementById('btn-finalizar-set').addEventListener('click', async () => {
        if (scoutingState.marcadorLocal === scoutingState.marcadorRival) {
            showToast('El marcador está empatado. Imposible finalizar set.', 'error');
            return;
        }
        const ganadorLocal = scoutingState.marcadorLocal > scoutingState.marcadorRival;
        const nombreGanador = ganadorLocal ? 'Nuestra Pareja' : 'El Rival';
        
        if (!confirm(`¿Finalizar el set ${scoutingState.setActual}?\n\nVictoria para: ${nombreGanador} (${scoutingState.marcadorLocal}-${scoutingState.marcadorRival})`)) {
            return;
        }
        // registramos el final de set, también en el historial para poder deshacerlo
        const finSet = {
            partido_id: scoutingState.partidoId,
            jugador_nombre: scoutingState.partido.jugador1_nombre,
            complejo: 'K1',
            tipo_accion: 'fin_set',
            subtipo: 'Ganador Set',
            resultado: ganadorLocal ? 'local' : 'rival',
            set_numero: scoutingState.setActual,
            marcador_local: scoutingState.marcadorLocal.toString(),
            marcador_rival: scoutingState.marcadorRival.toString(),
            video_timestamp: getVideoTimestamp(),
            zona_campo: ''
        };
        finSet.id = await window.api.createAccion(finSet);
        scoutingState.acciones.push(finSet);

        // pasamos al siguiente set
        scoutingState.setActual++;
        scoutingState.marcadorLocal = 0;
        scoutingState.marcadorRival = 0;
        setServer(getPrefs().saqueInicial);
        updateScoreUI();
        updateCurrentActionText();
        refreshTimelineAndStats();
        await guardarPartido();
        showToast(`Set finalizado. ¡Comienza el set ${scoutingState.setActual}!`, 'success');
    });

    document.getElementById('btn-guardar-partido').addEventListener('click', async () => {
        await guardarPartido();
        showToast('Partido guardado', 'success');
    });

    document.getElementById('btn-exportar-partido').addEventListener('click', async () => {
        try {
            await guardarPartido();
            const recordado = leerMarcadoresGuardados()[scoutingState.partidoId] || null;
            const ok = await window.api.exportPartido(scoutingState.partidoId, recordado ? { marcador: recordado } : null);
            if (ok) showToast('Partido exportado. Impórtalo en otro PC para continuar el scouting.', 'success');
        } catch (err) {
            showToast(err.message || 'Error al exportar el partido', 'error');
        }
    });

    document.getElementById('btn-ia-playa')?.addEventListener('click', () => {
        router.navigate('ia-playa', { partidoId: scoutingState.partidoId });
    });

    document.getElementById('btn-ver-informe').addEventListener('click', async () => {
        capturarEstadoVideoAlSalir();
        await guardarPartido();
        limpiarShortcuts();
        router.navigate('informe', { partidoId: scoutingState.partidoId });
    });

    document.getElementById('btn-volver').addEventListener('click', async () => {
        capturarEstadoVideoAlSalir();
        await guardarPartido();
        limpiarShortcuts();
        router.navigate('dashboard');
    });

    // pantalla completa historial
    document.getElementById('btn-fullscreen-timeline').addEventListener('click', () => {
        const ampliado = document.querySelector('.modulo[data-modulo="historial"]').classList.toggle('modulo-ampliado');
        document.getElementById('btn-fullscreen-timeline').innerHTML = ampliado ? `${icono('cerrar')} Cerrar` : icono('ampliar');
    });

    router.registerDestroy(() => {
        capturarEstadoVideoAlSalir();
        soltarRetransmision?.();
        soltarRetransmision = null;
        window.removeEventListener('beforeunload', capturarEstadoVideoAlSalir);
        limpiarShortcuts();
        if (mouseWhistleHandler) document.removeEventListener('mousedown', mouseWhistleHandler);
        mouseWhistleHandler = null;
    });
}

function setupKeyboardShortcuts(container) {
    // limpiamos handler anterior si existe
    limpiarShortcuts();

    keyHandler = (e) => {
        // ignorar si estamos escribiendo en un input
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable) return;
        if (router.getCurrentPage() !== 'scouting') return;

        // Con el asistente abierto mandan sus teclas (las trata processSubtypeKey). El resto de atajos
        // solo siguen activos en algunas acciones: cambiar de jugador o de acción, marcar el resultado o mover el vídeo
        if (scoutingState.wizardModalAbierto && e.key !== 'Escape' && (opcionPorTecla(e.key) || !asistenteSimple())) return;

        // ignorar si tiene modificadores para permitir ctrl+c, ctrl+v, etc
        if (e.ctrlKey || e.metaKey || e.altKey) return;

        const key = e.key;
        const shortcut = actionForKey('playa', key);

        if (!shortcut) return;

        // estas acciones no son de ningún jugador
        if (shortcut.action === 'selectPlayer' && ['rival', 'error_general'].includes(scoutingState.tipoAccion)) return;

        e.preventDefault();

        switch (shortcut.action) {
            case 'selectPlayer':
                const playerName = shortcut.value === 1
                    ? scoutingState.partido.jugador1_nombre
                    : scoutingState.partido.jugador2_nombre;
                seleccionarJugador(playerName);
                break;

            case 'selectAction':
                selectActionType(shortcut.value);
                break;

            case 'resultPunto':
            case 'markLastActionAsPoint':
                if (scoutingState.tipoAccion) {
                    registrarAccion('punto');
                    break;
                }
                if (scoutingState.enterTimer) {
                    // Double Enter
                    clearTimeout(scoutingState.enterTimer);
                    scoutingState.enterTimer = null;
                    registrarPuntoSuelto('rival', 'Acierto Rival', 'error', 'Acierto del rival registrado');
                } else {
                    scoutingState.enterTimer = setTimeout(() => {
                        scoutingState.enterTimer = null;
                    }, 300);
                }
                break;
                
            case 'resultError':
            case 'markLastActionAsError':
                if (scoutingState.tipoAccion) {
                    registrarAccion('error');
                    break;
                }
                if (scoutingState.backspaceTimer) {
                    // Double Backspace -> Error Rival
                    clearTimeout(scoutingState.backspaceTimer);
                    scoutingState.backspaceTimer = null;
                    registrarPuntoSuelto('rival', 'Error Rival', 'punto', 'Error del rival registrado (punto a favor)');
                } else {
                    scoutingState.backspaceTimer = setTimeout(() => {
                        // Single Backspace -> Error General
                        scoutingState.backspaceTimer = null;
                        registrarPuntoSuelto('error_general', 'Error', 'error', 'Error general registrado (punto rival)');
                    }, 300);
                }
                break;

            case 'resultBloqueado':
                if (scoutingState.tipoAccion) {
                    registrarAccion('bloqueado');
                }
                break;

            case 'resultPositiva':
                if (scoutingState.tipoAccion) {
                    registrarAccion('positiva');
                }
                break;

            case 'resultNegativa':
                if (scoutingState.tipoAccion) {
                    registrarAccion('negativa');
                }
                break;

            case 'undo':
                deshacerUltimaAccion();
                break;

            // controles de video
            case 'videoPlayPause':
                toggleVideoPlayPause();
                break;
            case 'videoForward':
                seekVideo(getPrefs().videoSeekSeconds || 5);
                break;
            case 'videoBackward':
                seekVideo(-(getPrefs().videoSeekSeconds || 5));
                break;
            case 'videoFrameForward':
                seekVideo(1 / 30);
                break;
            case 'videoFrameBackward':
                seekVideo(-1 / 30);
                break;
            case 'videoSlower':
                changeVideoSpeed(-0.25);
                break;
            case 'videoFaster':
                changeVideoSpeed(0.25);
                break;
            case 'videoFullscreen':
                const vc = document.getElementById('video-container');
                if (document.fullscreenElement) {
                    document.exitFullscreen();
                } else {
                    vc?.requestFullscreen();
                }
                break;
            case 'videoReverse':
                toggleVideoReverse();
                break;
        }
    };

    // procesar teclas sueltas para subtipos (1, 2, r, etc.)
    processSubtypeKey = (e) => {
        if (e.defaultPrevented) return; // Si la tecla ya fue procesada por keyHandler (ej: para abrir el modal), ignorar

        // ignorar si estamos escribiendo en un input
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable) return;
        if (router.getCurrentPage() !== 'scouting') return;
        
        if (e.key === 'Escape') {
            if (scoutingState.wizardModalAbierto) {
                limpiarSeleccion();
                return;
            } else if (scoutingState.tipoAccion) {
                limpiarSeleccion();
                return;
            }
        }

        if (scoutingState.wizardModalAbierto) handleWizardKey(e);
    };

    document.addEventListener('keydown', keyHandler);
    document.addEventListener('keydown', processSubtypeKey);

    // P mantenida: 3x mientras se pulsa, vuelve a normal al soltar
    speedHoldHandler = {
        down: (e) => {
            if (e.key !== keyFor('playa', 'video-speed-3x')) return;
            if (e.repeat) return; // ignoramos el autorepeat del SO
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
            if (router.getCurrentPage() !== 'scouting') return;
            if (opcionPorTecla(e.key)) return;
            const video = document.getElementById('local-video');
            if (video) {
                video.playbackRate = 3;
                const indicator = document.getElementById('speed-indicator');
                if (indicator) indicator.textContent = '3x';
                return;
            }
            const iframe = document.getElementById('yt-iframe-player');
            if (iframe) {
                iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [3] }), '*');
                const indicator = document.getElementById('speed-indicator');
                if (indicator) indicator.textContent = '3x';
            }
        },
        up: (e) => {
            if (e.key !== keyFor('playa', 'video-speed-3x')) return;
            if (router.getCurrentPage() !== 'scouting') return;
            const video = document.getElementById('local-video');
            if (video) {
                video.playbackRate = scoutingState.videoSpeed;
                const indicator = document.getElementById('speed-indicator');
                if (indicator) indicator.textContent = `${scoutingState.videoSpeed}x`;
                return;
            }
            const iframe = document.getElementById('yt-iframe-player');
            if (iframe) {
                iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [scoutingState.videoSpeed] }), '*');
                const indicator = document.getElementById('speed-indicator');
                if (indicator) indicator.textContent = `${scoutingState.videoSpeed}x`;
            }
        }
    };
    document.addEventListener('keydown', speedHoldHandler.down);
    document.addEventListener('keyup',   speedHoldHandler.up);
}

function limpiarShortcuts() {
    if (keyHandler) {
        document.removeEventListener('keydown', keyHandler);
        keyHandler = null;
    }
    if (processSubtypeKey) {
        document.removeEventListener('keydown', processSubtypeKey);
        processSubtypeKey = null;
    }
    if (speedHoldHandler) {
        document.removeEventListener('keydown', speedHoldHandler.down);
        document.removeEventListener('keyup',   speedHoldHandler.up);
        speedHoldHandler = null;
    }
    teardownYoutubeTracking();
    // paramos la reversa si estaba activa
    if (scoutingState && scoutingState.reverseInterval) {
        clearInterval(scoutingState.reverseInterval);
        scoutingState.reverseInterval = null;
    }
}

// funciones UI dinamicas
function selectActionType(action) {
    scoutingState.tipoAccion = action;
    scoutingState.subtipo = null;
    scoutingState.detalle = null;
    
    document.querySelectorAll('.action-btn').forEach(b => b.classList.remove('selected'));
    document.querySelector(`[data-action="${action}"]`)?.classList.add('selected');

    openWizardModal(action);
    updateCurrentActionText();
}

const esAvanzado = () => getPrefs().modoEstadisticas === 'avanzado';

// Acciones con las que siguen activos los demás atajos mientras se elige
const asistenteSimple = () => scoutingState.wizardModalAbierto
    && ['recepcion', 'colocacion', 'defensa', 'rival', 'error_general'].includes(scoutingState.wizardActionType);

function pasoActual() {
    const tipo = scoutingState.wizardActionType;
    if (!tipo) return null;
    if (tipo === 'rival') return { opciones: [{ label: 'Acierto del rival (Punto Rival)', key: '1', resultado: 'error' }, { label: 'Error del rival (Punto nuestro)', key: '2', resultado: 'punto' }] };
    if (tipo === 'error_general') return { opciones: [{ label: 'Error (Punto Rival)', key: '1', resultado: 'error' }] };
    if (tipo === 'recepcion') {
        return {
            opciones: SUBTIPOS.recepcion.map(({ label }, i) => ({
                label, key: keyFor('playa', `subtype-recepcion-${i}`), subtipo: label, resultado: label === 'Error (0)' ? 'error' : 'continuidad'
            })),
            sinDetallar: esAvanzado()
        };
    }
    const paso = pasoAsistente(tipo, esAvanzado() ? 'avanzado' : 'simple', scoutingState.elegido);
    return { ...paso, opciones: paso.opciones.map(o => (o.atajo ? { ...o, key: keyFor('playa', o.atajo) } : o)) };
}

const opcionPorTecla = (tecla) => scoutingState.wizardModalAbierto
    && pasoActual()?.opciones.find(o => o.key.toLowerCase() === tecla.toLowerCase());

// Guarda lo elegido y registra la acción, o pasa al paso siguiente si falta algo
function elegirOpcion({ golpe, subtipo, detalle, resultado }) {
    const { elegido } = scoutingState;
    if (golpe) elegido.golpe = golpe;
    if (subtipo) elegido.subtipo = scoutingState.subtipo = subtipo;
    if (detalle) scoutingState.detalle = detalle;
    if (resultado) return registrarAccion(resultado);
    renderWizardModal();
}

function openWizardModal(actionType) {
    scoutingState.wizardModalAbierto = true;
    scoutingState.wizardActionType = actionType;
    scoutingState.elegido = {};
    document.getElementById('attack-modal').style.display = 'flex';
    renderWizardModal();
}

function ocultarAsistente() {
    scoutingState.wizardModalAbierto = false;
    scoutingState.wizardActionType = null;
    document.getElementById('attack-modal').style.display = 'none';
}

function renderWizardModal() {
    const container = document.getElementById('attack-modal-content');
    const actionType = scoutingState.wizardActionType;
    const { elegido } = scoutingState;
    const { titulo, opciones, saltar, sinDetallar } = pasoActual();
    const deUnJugador = !['rival', 'error_general'].includes(actionType);
    const camino = [elegido.subtipo || elegido.golpe, titulo].filter(Boolean).join(' › ');

    container.innerHTML = `
        <h2>${TIPOS_ACCION[actionType].label}${deUnJugador ? ` de ${escapeHtml(scoutingState.jugadorSeleccionado)}` : ''}</h2>
        ${camino ? `<div class="asistente-camino">${camino}</div>` : ''}
        ${actionType === 'saque' && esAvanzado() ? `
            <div class="tipos-saque" role="group" aria-label="Tipo de saque">
                ${TIPOS_SAQUE.map(({ label, atajo }) => {
                    const activo = tipoSaqueDe(scoutingState.jugadorSeleccionado) === label;
                    return `<button class="ajuste-opt ${activo ? 'active' : ''}" aria-pressed="${activo}" data-tipo-saque="${label}">${label} (${keyFor('playa', atajo).toUpperCase()})</button>`;
                }).join('')}
            </div>` : ''}
        <div class="attack-grid">
            ${opciones.map((opt, i) => `
                <button class="attack-option-btn wizard-btn" data-opcion="${i}">
                    ${opt.label}
                    <span class="attack-shortcut">${opt.key.toUpperCase()}</span>
                </button>
            `).join('')}
        </div>
        <div class="attack-hint">Pulsa la tecla correspondiente para seleccionar</div>
        <div class="asistente-pie">
            ${saltar ? '<button class="btn btn-secondary mt-16" id="btn-saltar">Saltar este paso</button>' : ''}
            ${sinDetallar ? '<button class="btn btn-secondary mt-16" id="btn-sin-detallar">Registrar sin detallar</button>' : ''}
            <button class="btn btn-secondary mt-16" id="btn-close-attack">Cancelar (Esc)</button>
        </div>
    `;

    document.getElementById('btn-close-attack').addEventListener('click', limpiarSeleccion);
    document.getElementById('btn-sin-detallar')?.addEventListener('click', () => registrarAccion());
    document.getElementById('btn-saltar')?.addEventListener('click', () => {
        elegido.saltado = true;
        renderWizardModal();
    });
    container.querySelectorAll('[data-tipo-saque]').forEach(btn => btn.addEventListener('click', () => elegirTipoSaque(btn.dataset.tipoSaque)));
    container.querySelectorAll('.wizard-btn').forEach(btn => btn.addEventListener('click', () => elegirOpcion(opciones[btn.dataset.opcion])));
}

function handleWizardKey(e) {
    if (scoutingState.wizardActionType === 'saque' && esAvanzado()) {
        const tipo = TIPOS_SAQUE.find(t => keyFor('playa', t.atajo).toLowerCase() === e.key.toLowerCase());
        if (tipo) return elegirTipoSaque(tipo.label);
    }
    const opcion = opcionPorTecla(e.key);
    if (!opcion) return;
    e.preventDefault();
    elegirOpcion(opcion);
}

// control del marcador
function updateScore(team, delta) {
    const score = applyScoreDelta(
        { local: scoutingState.marcadorLocal, rival: scoutingState.marcadorRival },
        team === 'local' ? { local: delta, rival: 0 } : { local: 0, rival: delta }
    );
    scoutingState.marcadorLocal = score.local;
    scoutingState.marcadorRival = score.rival;
    if (delta > 0) setServer(team);
    updateScoreUI();
    updateCurrentActionText();
}

function setServer(team) {
    scoutingState.equipoAlSaque = team;
    retransmision.avisar(claveRetransmision());
    document.getElementById('server-local').classList.toggle('active', team === 'local');
    document.getElementById('server-rival').classList.toggle('active', team === 'rival');
}

function textoSet() {
    const sets = setsGanados(scoutingState.acciones);
    return `SET ${scoutingState.setActual}${sets.local || sets.rival ? ` · ${sets.local}-${sets.rival}` : ''}`;
}

function updateScoreUI() {
    retransmision.avisar(claveRetransmision());
    document.getElementById('score-local').textContent = scoutingState.marcadorLocal;
    document.getElementById('score-rival').textContent = scoutingState.marcadorRival;
    document.getElementById('set-label').textContent = textoSet();
    document.getElementById('btn-finalizar-set').classList.toggle('set-ganado', setTerminado(estadoMarcador(), reglasSet()));
}

// funciones de video
function toggleVideoPlayPause() {
    const video = document.getElementById('local-video');
    if (video) {
        video.paused ? video.play() : video.pause();
        return;
    }
    if (isYoutubeIframePresent()) toggleYoutubePlayPause();
}

function seekVideo(seconds) {
    const video = document.getElementById('local-video');
    if (video) {
        const current = Number.isFinite(video.currentTime) ? video.currentTime : 0;
        const dur = (Number.isFinite(video.duration) && video.duration > 0) ? video.duration : null;
        let target = current + seconds;
        if (dur !== null) {
            target = Math.min(dur, target);
        }
        video.currentTime = Math.max(0, target);
        return;
    }
    if (isYoutubeIframePresent()) seekYoutubeBy(seconds);
}

function seekVideoTo(seconds) {
    if (isYoutubeIframePresent()) {
        seekYoutubeTo(seconds);
        showToast(`Saltando a ${minuto(seconds)} en YouTube Stream`, 'info');
        return;
    }

    const video = document.getElementById('local-video');
    if (video && Number.isFinite(seconds)) {
        video.currentTime = Math.max(0, seconds);
        video.play().catch(() => {});
        showToast(`Saltando a ${minuto(seconds)}`, 'info');
    }
}

function changeVideoSpeed(delta) {
    const video = document.getElementById('local-video');
    if (video) {
        pararReversa();
        scoutingState.videoSpeed = Math.max(0.25, Math.min(4, scoutingState.videoSpeed + delta));
        video.playbackRate = scoutingState.videoSpeed;
        const indicator = document.getElementById('speed-indicator');
        if (indicator) indicator.textContent = `${scoutingState.videoSpeed}x`;
        showToast(`Velocidad: ${scoutingState.videoSpeed}x`, 'info');
        return;
    }
    if (isYoutubeIframePresent()) {
        scoutingState.videoSpeed = Math.max(0.25, Math.min(4, scoutingState.videoSpeed + delta));
        setYoutubeSpeed(scoutingState.videoSpeed);
        const indicator = document.getElementById('speed-indicator');
        if (indicator) indicator.textContent = `${scoutingState.videoSpeed}x`;
        showToast(`Velocidad: ${scoutingState.videoSpeed}x`, 'info');
    }
}

function pararReversa() {
    if (scoutingState.reverseInterval) {
        clearInterval(scoutingState.reverseInterval);
        scoutingState.reverseInterval = null;
    }
}

function toggleVideoReverse() {
    const video = document.getElementById('local-video');
    if (!video) return;

    if (scoutingState.reverseInterval) {
        // ya estaba en reversa, paramos y volvemos a normal
        pararReversa();
        video.playbackRate = scoutingState.videoSpeed;
        const indicator = document.getElementById('speed-indicator');
        if (indicator) indicator.textContent = `${scoutingState.videoSpeed}x`;
        showToast('Reversa desactivada', 'info');
    } else {
        // activamos reversa: pausamos el video y hacemos seeks hacia atrás
        video.pause();
        video.playbackRate = 1;
        const indicator = document.getElementById('speed-indicator');
        if (indicator) indicator.textContent = '-1x';
        showToast('Reversa 1x activada (L para salir)', 'info');
        // ~30fps de reversa
        scoutingState.reverseInterval = setInterval(() => {
            if (video.currentTime <= 0) {
                pararReversa();
                return;
            }
            video.currentTime = Math.max(0, video.currentTime - 0.033);
        }, 33);
    }
}

const minuto = (t) => minutoPartido(t, scoutingState.partido.video_inicio);
const minutoDe = (accion) => minutoAccion(accion.video_timestamp, scoutingState.partido.video_inicio);

const textoCampoTiempo = () => (normalizarInicio(scoutingState.partido.video_inicio) ? 'Minuto de partido (segundos)' : 'Tiempo de vídeo (segundos)');

function ponerTextoCampoTiempo() {
    const etiqueta = document.getElementById('edit-tiempo-etiqueta');
    if (etiqueta) etiqueta.textContent = textoCampoTiempo();
}

function pintarRelojVideo() {
    const video = document.getElementById('local-video');
    const reloj = document.getElementById('video-time');
    if (!video || !reloj || !Number.isFinite(video.duration)) return;
    reloj.textContent = `${minuto(video.currentTime)} / ${minuto(video.duration)}`;
    reloj.title = normalizarInicio(scoutingState.partido.video_inicio) ? `Minuto de partido. En el vídeo: ${formatTimestamp(video.currentTime)}` : '';
}

function elegirInicioPartido() {
    if (scoutingState.wizardModalAbierto) return;
    const estado = scoutingState;
    document.getElementById('local-video')?.pause();
    estado.wizardModalAbierto = true;
    abrirInicioPartido({
        contenedor: document.querySelector('.scouting-layout').parentElement,
        inicio: estado.partido.video_inicio,
        acciones: estado.acciones,
        tiempoActual: getVideoTimestamp,
        duracion: () => document.getElementById('local-video')?.duration || 0,
        mover: Boolean(estado.videoNuevo),
        guardar: async (inicio, mover) => {
            const anterior = normalizarInicio(estado.partido.video_inicio);
            estado.partido.video_inicio = await window.api.fijarInicioPartido(estado.partidoId, inicio, mover);
            if (mover) estado.acciones = moverAcciones(estado.acciones, estado.partido.video_inicio - anterior);
            estado.videoNuevo = false;
            refreshTimelineAndStats();
            ponerTextoCampoTiempo();
            pintarRelojVideo();
        },
        alCerrar: () => { estado.wizardModalAbierto = false; }
    });
}

function avisarVideoNuevo() {
    if (!scoutingState.videoNuevo) return;
    showToast('Has cambiado de vídeo: marca su inicio en Vídeo > Inicio del partido para recolocar las acciones', 'info');
}

function getVideoTimestamp() {
    const video = document.getElementById('local-video');
    if (video) return video.currentTime;
    if (isYoutubeIframePresent()) return getYoutubeCurrentTime();
    if (window.getCurrentVideoTime) return window.getCurrentVideoTime();
    return 0;
}

// registrar accion (soporta parametro forceResult para el wizard)
async function registrarAccion(forceResult = null) {
    if (!scoutingState.tipoAccion) {
        showToast('Selecciona un tipo de acción', 'error');
        return;
    }
    ocultarAsistente();

    // «Acierto Rival» y «Error General» son siempre un punto, no una acción que continúa
    if (scoutingState.tipoAccion === 'rival' || scoutingState.tipoAccion === 'error_general') {
        const esRival = scoutingState.tipoAccion === 'rival';
        const aFavor = esRival && forceResult === 'punto';
        limpiarSeleccion();
        if (aFavor) return registrarPuntoSuelto('rival', 'Error Rival', 'punto', 'Error del rival registrado (punto a favor)');
        return esRival
            ? registrarPuntoSuelto('rival', 'Acierto Rival', 'error', 'Acierto del rival registrado')
            : registrarPuntoSuelto('error_general', 'Error', 'error', 'Error general registrado (punto rival)');
    }

    // validacion de inicio de rally
    const isFirstOfRally = scoutingState.acciones.length === 0 || 
                           esFinSet(scoutingState.acciones[scoutingState.acciones.length - 1]) ||
                           ['punto', 'error', 'bloqueado'].includes(scoutingState.acciones[scoutingState.acciones.length - 1].resultado);
    
    if (getPrefs().avisarPrimerToque && isFirstOfRally) {
        const expectedAction = scoutingState.equipoAlSaque === 'local' ? 'saque' : 'recepcion';
        if (scoutingState.tipoAccion !== expectedAction) {
            if (!confirm(`ALERTA: El equipo ${scoutingState.equipoAlSaque} tiene el saque. El primer toque de este punto debería ser "${expectedAction.toUpperCase()}".\n\n¿Ignorar y añadir de todos modos?`)) {
                limpiarSeleccion();
                return;
            }
        }
    }

    // Si saca el Rival, nosotros estamos recibiendo -> K1
    // Si saca el Local (nosotros), estamos defendiendo el ataque -> K2
    const complejoActual = scoutingState.equipoAlSaque === 'rival' ? 'K1' : 'K2';

    // por defecto todo es continuidad a menos que le demos a enter/backspace despues
    let res = (typeof forceResult === 'string') ? forceResult : 'continuidad';

    // error marcado con la tecla de resultado: también es como ha quedado la defensa o la colocación
    if (res === 'error' && CALIDADES[scoutingState.tipoAccion]) scoutingState.detalle = 'Error';

    // Detector de Ataque de Segundo Toque
    if (scoutingState.tipoAccion === 'ataque') {
        let currentRallyActions = [];
        for (let i = scoutingState.acciones.length - 1; i >= 0; i--) {
            const a = scoutingState.acciones[i];
            if (['punto', 'error', 'bloqueado'].includes(a.resultado) || a.tipo_accion === 'fin_set') break;
            currentRallyActions.push(a);
        }
        
        // Buscamos la última acción de nuestro equipo en este rally
        const ultimaNuestra = currentRallyActions.find(a => a.tipo_accion !== 'rival' && a.tipo_accion !== 'error_general' && a.tipo_accion !== 'fin_set');
        
        if (ultimaNuestra && 
            (ultimaNuestra.tipo_accion === 'recepcion' || ultimaNuestra.tipo_accion === 'defensa') && 
            ultimaNuestra.jugador_nombre !== scoutingState.jugadorSeleccionado) {
            
            if (scoutingState.subtipo && !scoutingState.subtipo.includes('2º Toque')) {
                scoutingState.subtipo += ' (2º Toque)';
            }
        }
    }

    const data = {
        partido_id: scoutingState.partidoId,
        jugador_nombre: scoutingState.jugadorSeleccionado,
        complejo: complejoActual,
        tipo_accion: scoutingState.tipoAccion,
        subtipo: scoutingState.subtipo || '',
        resultado: res,
        set_numero: scoutingState.setActual,
        marcador_local: scoutingState.marcadorLocal.toString(),
        marcador_rival: scoutingState.marcadorRival.toString(),
        video_timestamp: getVideoTimestamp(),
        zona_campo: '', // quitado por req
        // en el modo simple no se pregunta: se deja sin anotar
        tipo_saque: scoutingState.tipoAccion === 'saque' && esAvanzado() ? tipoSaqueDe(scoutingState.jugadorSeleccionado) : '',
        detalle: scoutingState.detalle || ''
    };

    const accionId = await window.api.createAccion(data);
    data.id = accionId;
    scoutingState.acciones.push(data);

    sumarPunto(res);
    guardarPartido();
    destellarPanel();
    refreshTimelineAndStats();
    limpiarSeleccion();
    // el siguiente toque es del compañero
    if (getPrefs().pasarAlOtroJugador && ['recepcion', 'colocacion'].includes(data.tipo_accion) && res === 'continuidad') {
        seleccionarJugador(companeroDe(data.jugador_nombre));
    }
    showToast(`${data.jugador_nombre}: ${TIPOS_ACCION[data.tipo_accion]?.label || data.tipo_accion}${[data.subtipo, data.detalle].filter(Boolean).map(t => ` · ${t}`).join('')}`, 'success');
}

function refreshTimelineAndStats() {
    retransmision.avisar(claveRetransmision());
    const timelineItems = document.getElementById('timeline-items');
    const timelineTitle = document.querySelector('.timeline-title');
    timelineTitle.textContent = `Historial de Acciones (${scoutingState.acciones.filter(a => !esFinSet(a)).length})`;
    timelineItems.innerHTML = renderTimeline();
    
    // vincular eventos de eliminación
    timelineItems.querySelectorAll('.btn-delete-action').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = parseInt(btn.dataset.actionId, 10);
            if (!confirmarBorrado('¿Seguro que quieres eliminar esta acción? El marcador se recalculará.')) return;
            await modificarAcciones({ borrar: [id] });
        });
    });

    // vincular eventos de edicion
    timelineItems.querySelectorAll('.btn-edit-action').forEach(btn => {
        btn.addEventListener('click', () => {
            const id = parseInt(btn.dataset.actionId, 10);
            const action = scoutingState.acciones.find(a => a.id === id);
            if (!action) return;

            scoutingState.editingActionId = id;
            document.getElementById('edit-jugador').value = action.jugador_nombre;
            document.getElementById('edit-tipo').value = action.tipo_accion;
            populateEditSubtipo(action.tipo_accion, action.subtipo || '');
            populateEditDetalle(action.tipo_accion, action.detalle);
            document.getElementById('edit-tipo-saque').value = action.tipo_saque || '';
            document.getElementById('edit-grupo-saque').hidden = action.tipo_accion !== 'saque';
            document.getElementById('edit-resultado').value = action.resultado || 'continuidad';
            
            const tiempoInput = document.getElementById('edit-tiempo');
            if (tiempoInput) tiempoInput.value = aSegundosPartido(action.video_timestamp, scoutingState.partido.video_inicio);

            document.getElementById('edit-action-modal').style.display = 'flex';
            scoutingState.wizardModalAbierto = true;
        });
    });

    timelineItems.querySelectorAll('.btn-fav-rally').forEach(btn => {
        btn.addEventListener('click', async () => {
            const idsStr = btn.dataset.rallyIds;
            if (!idsStr) return;
            const ids = idsStr.split(',').map(n => parseInt(n, 10));
            const acciones = scoutingState.acciones.filter(a => ids.includes(a.id));
            if (acciones.length === 0) return;
            // el punto pasa a favorito si actualmente NO lo está por completo
            const nuevoValor = acciones.every(a => a.es_favorito) ? 0 : 1;
            for (const a of acciones) {
                a.es_favorito = nuevoValor;
                await window.api.updateAccion(a.id, { es_favorito: nuevoValor });
            }
            showToast(nuevoValor ? 'Punto añadido a favoritos' : 'Punto quitado de favoritos', nuevoValor ? 'success' : 'info');
            refreshTimelineAndStats();
        });
    });

    timelineItems.querySelectorAll('.btn-delete-rally').forEach(btn => {
        btn.addEventListener('click', async () => {
            const idsStr = btn.dataset.rallyIds;
            if (!idsStr) return;
            const ids = idsStr.split(',').map(n => parseInt(n, 10));
            if (!confirmarBorrado('¿Seguro que quieres eliminar todas las acciones de este punto? El marcador se recalculará.')) return;
            await modificarAcciones({ borrar: ids });
        });
    });

    // vincular clics en minuto/timestamp para ir a ese segundo en el vídeo
    timelineItems.querySelectorAll('.timeline-item').forEach(item => {
        item.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            const ts = parseFloat(item.dataset.timestamp);
            if (Number.isFinite(ts)) {
                seekVideoTo(ts);
            }
        });
    });

    updateLiveStats();
}

async function deshacerUltimaAccion() {
    if (scoutingState.acciones.length === 0) {
        showToast('No hay acciones para deshacer', 'error');
        return;
    }

    const ultima = scoutingState.acciones[scoutingState.acciones.length - 1];
    await modificarAcciones({ borrar: [ultima.id] });
    if (esFinSet(ultima)) {
        showToast(`Set ${ultima.set_numero} reabierto`, 'info');
        return;
    }
    if (!['rival', 'error_general'].includes(ultima.tipo_accion)) seleccionarJugador(ultima.jugador_nombre);
    showToast('Última acción deshecha', 'info');
}

async function guardarPartido() {
    const resultado = resultadoPartido(scoutingState.acciones, estadoMarcador(), reglasSet());
    scoutingState.partido.resultado = resultado;
    recordarMarcador();
    await window.api.updatePartido(scoutingState.partidoId, { resultado });
}

// renders parciales
function renderTimeline() {
    const rallies = [];
    let currentRally = [];
    const { acciones } = scoutingState;
    const cambios = new Map(cambiosDeCampo(acciones, reglasSet()).map(c => [c.tras, c]));

    for (let i = 0; i < acciones.length; i++) {
        const a = acciones[i];
        if (esFinSet(a)) {
            if (currentRally.length) rallies.push({ marcador_local: currentRally[0].marcador_local, marcador_rival: currentRally[0].marcador_rival, acciones: currentRally });
            currentRally = [];
            rallies.push({ finSet: a });
            continue;
        }
        currentRally.push(a);

        const isPointOrError = ['punto', 'error', 'bloqueado'].includes(a.resultado);
        let scoreChanged = false;
        if (i < acciones.length - 1) {
            const nextA = acciones[i+1];
            if (a.marcador_local !== nextA.marcador_local || a.marcador_rival !== nextA.marcador_rival) {
                scoreChanged = true;
            }
        }
        let nextIsServe = false;
        if (i < acciones.length - 1) {
             nextIsServe = acciones[i+1].tipo_accion === 'saque';
        }

        if (isPointOrError || scoreChanged || nextIsServe) {
            rallies.push({
                marcador_local: currentRally[0].marcador_local,
                marcador_rival: currentRally[0].marcador_rival,
                acciones: currentRally
            });
            currentRally = [];
            if (cambios.has(a.id)) rallies.push({ cambio: cambios.get(a.id) });
        }
    }

    if (currentRally.length > 0) {
        rallies.push({
            marcador_local: currentRally[0].marcador_local,
            marcador_rival: currentRally[0].marcador_rival,
            acciones: currentRally
        });
    }

    return rallies.reverse().map(rally => {
        if (rally.cambio) return `<div class="cambio-campo-linea">${icono('recargar')} Cambio de campo · ${rally.cambio.local}-${rally.cambio.rival}</div>`;
        if (rally.finSet) {
            const f = rally.finSet;
            return `<div class="fin-set-linea">${icono('bandera')} Set ${f.set_numero}: ${f.marcador_local}-${f.marcador_rival} · ${f.resultado === 'local' ? 'ganado' : 'perdido'}
                <button class="btn-delete-action" data-action-id="${f.id}" title="Quitar este fin de set">×</button></div>`;
        }
        const rallyIds = rally.acciones.map(a => a.id).join(',');
        const isFav = rally.acciones.length > 0 && rally.acciones.every(a => a.es_favorito);
        const header = `<div class="rally-header">
            <span>Marcador: ${rally.marcador_local} - ${rally.marcador_rival}</span>
            <div class="rally-header-actions">
                <button class="btn-fav-rally ${isFav ? 'is-fav' : ''}" data-rally-ids="${rallyIds}" title="${isFav ? 'Quitar punto de favoritos' : 'Marcar punto como favorito'}">
                    <span class="fav-star">${isFav ? icono('estrellaLlena') : icono('estrella')}</span>
                </button>
                <button class="btn-delete-rally" data-rally-ids="${rallyIds}" title="Eliminar Punto (y todas sus acciones)">${icono('eliminar')}</button>
            </div>
        </div>`;

        const items = rally.acciones.map(a => {
            const resultado = a.resultado || 'continuidad';
            const tipoLabel = TIPOS_ACCION[a.tipo_accion]?.label || a.tipo_accion;
            const isJ1 = a.jugador_nombre === scoutingState.partido.jugador1_nombre;
            let playerTag = isJ1 ? 'J1' : 'J2';
            if (a.tipo_accion === 'rival') playerTag = 'RIVAL';
            if (a.tipo_accion === 'error_general') playerTag = 'LOCAL';
            
            const labelComplejo = a.complejo || 'K1';
            return `
                <div class="timeline-item ${resultado}" data-timestamp="${a.video_timestamp || 0}" style="cursor:pointer;" title="Haz clic para saltar al minuto ${minutoDe(a)} en el vídeo">
                    <span class="timestamp">${minutoDe(a)}</span>
                    <span class="complex-badge">${labelComplejo}</span>
                    <strong>${playerTag}</strong>
                    ${(a.tipo_accion !== 'rival' && a.tipo_accion !== 'error_general') ? tipoLabel : ''}
                    ${a.tipo_saque ? `· ${a.tipo_saque}` : ''}
                    ${a.subtipo ? `· ${a.subtipo}` : ''}
                    ${a.detalle ? `· ${a.detalle}` : ''}
                    ${RESULTADOS[resultado]?.icon || ''}
                    <div style="margin-left: auto; display: flex; gap: 4px;">
                        <button class="btn-edit-action" data-action-id="${a.id}" title="Editar Acción">${icono('editar')}</button>
                        <button class="btn-delete-action" data-action-id="${a.id}" title="Eliminar Acción">×</button>
                    </div>
                </div>
            `;
        }).join('');

        return `<div class="rally-group">${header}<div class="rally-actions">${items}</div></div>`;
    }).join('');
}

function renderLiveStats() {
    const { acciones, partido } = scoutingState;
    const { jugador1: j1, jugador2: j2 } = calcularStats(acciones, partido.jugador1_nombre, partido.jugador2_nombre);
    const jugadores = [[j1, escapeHtml(partido.jugador1_nombre)], [j2, escapeHtml(partido.jugador2_nombre)]];

    const tarjeta = (titulo, etiqueta, pct, parte, clase = '') => `
        <div class="live-stat-card" title="${titulo}">
            <div class="live-stat-value ${clase}" style="font-size: 20px;">${pct}% <span style="font-size: 14px; opacity: 0.7;">(${parte})</span></div>
            <div class="live-stat-label">${etiqueta}</div>
        </div>`;

    const porJugador = esAvanzado() ? [
        ...jugadores.map(([j, nombre]) => tarjeta('Puntos con 1 ataque / recepciones', `FBSO ${nombre}`, j.sideOutFirstPct, `${j.fbsoPuntos}/${j.totalK1}`, 'text-accent')),
        ...jugadores.map(([j, nombre]) => tarjeta('Puntos ganados / recepciones', `K1 General ${nombre}`, porcentaje(j.puntosK1, j.totalK1), `${j.puntosK1}/${j.totalK1}`))
    ] : [
        ...jugadores.map(([j, nombre]) => tarjeta('Puntos menos errores, entre los ataques. Entre paréntesis, los ataques', `Eficacia ataque ${nombre}`, j.eficaciaAtaque, j.totalAtaques, 'text-accent')),
        ...jugadores.map(([j, nombre]) => tarjeta('Recepciones perfectas o buenas / recepciones', `Recepción en sistema ${nombre}`, j.recepcionEnSistemaPct, `${j.recepcionesEnSistema}/${j.totalRecepciones}`))
    ];

    return `
        ${porJugador.join('')}
        <div class="live-stat-card">
            <div class="live-stat-value" style="color: var(--accent-success)">${j1.killsAtaque + j2.killsAtaque}</div>
            <div class="live-stat-label">Ataques Ganadores</div>
        </div>
        <div class="live-stat-card">
            <div class="live-stat-value" style="color: var(--accent-error)">${j1.erroresAtaque + j2.erroresAtaque}</div>
            <div class="live-stat-label">Errores de Ataque</div>
        </div>
    `;
}

function updateLiveStats() {
    const statsContainer = document.getElementById('live-stats');
    if (statsContainer) {
        statsContainer.innerHTML = renderLiveStats();
    }
}

function updateCurrentActionText() {
    const text = document.getElementById('current-action-text');
    if (!text) return;

    const parts = [];
    const isJ1 = scoutingState.jugadorSeleccionado === scoutingState.partido.jugador1_nombre;
    parts.push(isJ1 ? scoutingState.partido.jugador1_nombre : scoutingState.partido.jugador2_nombre);
    
    const complejo = scoutingState.equipoAlSaque === 'rival' ? 'K1' : 'K2';
    parts.push(`[${complejo}]`);
    
    if (scoutingState.tipoAccion) {
        const t = TIPOS_ACCION[scoutingState.tipoAccion];
        if (t) parts.push(t.label);
    }
    if (scoutingState.subtipo) parts.push(scoutingState.subtipo);

    text.textContent = parts.join(' → ');
}

function rellenarSelect(select, valores, actual) {
    // un valor que ya no se ofrece (partidos antiguos) se conserva tal cual
    const todos = actual && !valores.includes(actual) ? [...valores, actual] : valores;
    select.innerHTML = '<option value="">Sin definir</option>'
        + todos.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}${valores.includes(v) ? '' : ' (Original)'}</option>`).join('');
    select.value = actual || '';
}

function populateEditSubtipo(tipo, actual) {
    rellenarSelect(document.getElementById('edit-subtipo'), subtiposEditables(tipo) || (SUBTIPOS[tipo] || []).map(s => s.label), actual);
}

function populateEditDetalle(tipo, actual) {
    document.getElementById('edit-grupo-detalle').hidden = !DETALLES[tipo];
    rellenarSelect(document.getElementById('edit-detalle'), DETALLES[tipo] || [], actual);
}

function setupAjustesEvents() {
    console.log("[Ajustes] Inicializando setupAjustesEvents...");
    const modal = document.getElementById('modal-ajustes-partido');
    const btnOpen = document.getElementById('btn-ajustes-partido');
    const btnCancel = document.getElementById('btn-ajustes-cancelar');
    const btnSave = document.getElementById('btn-ajustes-guardar');
    const btnElegirLocal = document.getElementById('btn-ajustes-elegir-local');
    const inputTorneo = document.getElementById('ajustes-torneo');
    const selectFase = document.getElementById('ajustes-fase');
    const inputYoutubeUrl = document.getElementById('ajustes-youtube-url');
    const inputLocalPath = document.getElementById('ajustes-local-path');
    const groupYoutube = document.getElementById('ajustes-group-youtube');
    const groupLocal = document.getElementById('ajustes-group-local');

    console.log("[Ajustes] Elementos encontrados:", {
        modal: !!modal,
        btnOpen: !!btnOpen,
        btnCancel: !!btnCancel,
        btnSave: !!btnSave,
        btnElegirLocal: !!btnElegirLocal
    });

    // Cambiar tipo de video
    const radios = document.querySelectorAll('input[name="ajustes-video-tipo"]');
    radios.forEach(radio => {
        radio.addEventListener('change', (e) => {
            try {
                const val = e.target.value;
                console.log("[Ajustes] Cambiado tipo de vídeo a:", val);
                if (groupYoutube) groupYoutube.style.display = val === 'youtube' ? 'block' : 'none';
                if (groupLocal) groupLocal.style.display = val === 'local' ? 'block' : 'none';
            } catch (err) {
                console.error("[Ajustes] Error en radio change:", err);
            }
        });
    });

    if (btnOpen) {
        btnOpen.addEventListener('click', () => {
            console.log("[Ajustes] Click en botón Abrir Ajustes");
            try {
                const p = scoutingState.partido;
                if (!p) {
                    console.error("[Ajustes] scoutingState.partido está indefinido!");
                    return;
                }
                
                if (inputTorneo) inputTorneo.value = p.torneo || '';
                if (selectFase) selectFase.value = p.fase || '';
                document.getElementById('ajustes-lado').value = p.jugador1_lado || '';
                
                const tipo = p.video_tipo || 'ninguno';
                console.log("[Ajustes] Tipo de vídeo del partido actual:", tipo);
                
                const targetRadio = document.querySelector(`input[name="ajustes-video-tipo"][value="${tipo}"]`);
                if (targetRadio) {
                    targetRadio.checked = true;
                } else {
                    const defaultRadio = document.querySelector(`input[name="ajustes-video-tipo"][value="ninguno"]`);
                    if (defaultRadio) defaultRadio.checked = true;
                }
                
                if (groupYoutube) groupYoutube.style.display = tipo === 'youtube' ? 'block' : 'none';
                if (groupLocal) groupLocal.style.display = tipo === 'local' ? 'block' : 'none';
                
                if (tipo === 'youtube') {
                    if (inputYoutubeUrl) inputYoutubeUrl.value = p.video_url || '';
                } else if (tipo === 'local') {
                    if (inputLocalPath) inputLocalPath.value = p.video_url || '';
                } else {
                    if (inputYoutubeUrl) inputYoutubeUrl.value = '';
                    if (inputLocalPath) inputLocalPath.value = '';
                }
                
                if (modal) {
                    modal.style.setProperty('display', 'flex', 'important');
                    modal.style.setProperty('position', 'fixed', 'important');
                    modal.style.setProperty('top', '0', 'important');
                    modal.style.setProperty('left', '0', 'important');
                    modal.style.setProperty('width', '100vw', 'important');
                    modal.style.setProperty('height', '100vh', 'important');
                    modal.style.setProperty('z-index', '999999', 'important');
                    modal.style.setProperty('background-color', 'rgba(10, 14, 23, 0.95)', 'important');
                    console.log("[Ajustes] Estilos del modal forzados correctamente a flex.");
                } else {
                    console.error("[Ajustes] No se encontró el elemento modal-ajustes-partido en el DOM!");
                }
                scoutingState.wizardModalAbierto = true;
            } catch (err) {
                console.error("[Ajustes] Error al abrir el modal:", err);
            }
        });
    } else {
        console.warn("[Ajustes] No se encontró el botón btn-ajustes-partido en el DOM");
    }

    const closeAjustesModal = () => {
        console.log("[Ajustes] Click en Cancelar/Cerrar");
        if (modal) modal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    };

    btnCancel?.addEventListener('click', closeAjustesModal);
    document.getElementById('btn-ajustes-cancelar-x')?.addEventListener('click', closeAjustesModal);

    btnElegirLocal?.addEventListener('click', async () => {
        console.log("[Ajustes] Click en Elegir Vídeo Local");
        try {
            const path = await window.api.openVideoFile();
            if (path && inputLocalPath) {
                inputLocalPath.value = path;
            }
        } catch (err) {
            console.error("[Ajustes] Error al seleccionar archivo local:", err);
        }
    });

    btnSave?.addEventListener('click', async () => {
        console.log("[Ajustes] Click en Guardar Ajustes");
        try {
            const torneo = inputTorneo ? inputTorneo.value.trim() : '';
            const fase = selectFase ? selectFase.value : '';
            const selectedRadio = document.querySelector('input[name="ajustes-video-tipo"]:checked');
            const tipoVal = selectedRadio ? selectedRadio.value : 'ninguno';
            
            let video_tipo = null;
            let video_url = null;
            
            if (tipoVal === 'youtube') {
                video_tipo = 'youtube';
                video_url = inputYoutubeUrl ? inputYoutubeUrl.value.trim() : '';
            } else if (tipoVal === 'local') {
                video_tipo = 'local';
                video_url = inputLocalPath ? inputLocalPath.value.trim() : '';
            }

            const data = { torneo, fase, video_tipo, video_url, jugador1_lado: document.getElementById('ajustes-lado').value };
            console.log("[Ajustes] Guardando datos del partido:", data);
            await window.api.updatePartido(scoutingState.partidoId, data);
            const videoNuevo = Boolean(video_url) && video_url !== scoutingState.partido.video_url && scoutingState.acciones.some(a => Number(a.video_timestamp) > 0);
            
            showToast('Ajustes del partido actualizados', 'success');
            if (modal) modal.style.display = 'none';
            scoutingState.wizardModalAbierto = false;

            // Recargamos el scouting para aplicar los ajustes y recargar el reproductor
            router.navigate('scouting', { partidoId: scoutingState.partidoId, videoNuevo });
        } catch (err) {
            console.error("[Ajustes] Error al guardar cambios:", err);
        }
    });
}
