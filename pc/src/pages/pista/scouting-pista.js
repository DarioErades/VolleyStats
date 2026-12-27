import { router } from '../../router.js';
import { showToast, formatTimestamp, getYoutubeId, escapeHtml } from '../../utils/helpers.js';
import { TIPOS_ACCION_PISTA, SUBTIPOS_PISTA, RESULTADOS_PISTA, RESULTADOS_POR_ACCION, subtipoVisible } from '../../utils/constants-pista.js';
import { actionForKey, keyFor, subtypeForKey } from '../../utils/keybindings.js';
import { calcularStatsPista } from '../../utils/stats-calculator-pista.js';
import { getPrefs, savePrefs } from '../../utils/theme.js';
import { applyScoreDelta } from '../../utils/scoring.js';
import { resolverPunto, aplicarPunto, rotarAdelante, rotarAtras, giros, slotEnPosicion, desplazarRotacion, ganadorDeAccionEquipo, recalcularSet } from '../../utils/scoring-pista.js';
import { filasListaCodigos, htmlFilasCodigos } from '../../utils/lista-codigos.js';
import { siguientePunto, resumirRallies, vistaLocal, vistaRival, girosRivalEnSet, rendimientoPorRotacion, resumenSet } from '../../utils/rallies-pista.js';
import { MODULOS_PISTA, ANCHO_MIN, normalizarDiseno, disenoPorDefecto, modulosDisponibles, esObligatorio, estaVisible, buscarModulo, moverModulo, anadirModulo, quitarModulo, cambiarModulo, cambiarAncho } from '../../utils/diseno-pista.js';
import {
    analizarPunto, estadoEscritura, trocearCodigos, tiempoCodigo, fueraDeCampo, dorsalPorTecla,
    lineupTrasGiros, rolesEnPista, rotacionDeColocador, leerRosterRival, rosterRivalDesdeJugadores,
    codigoDeAccion, ganadorCodigo, etiquetaZona, formatearCodigoNormalizado, COMBINACIONES_ATAQUE_DV,
    zonaOrigenAtaquePorRol, TIPO_LETRA, LETRA_TIPO, TIPO_LETRA_DV, LETRA_TIPO_DV, ROLES_DESDE_COLOCADOR, TECLAS_POSICION,
    resolverColocadorEnPista, dorsalPorTeclaLocal
} from '../../utils/codigos-pista.js';
import { montarPanelMapasZonas, renderizarSelectorZonaRapido } from '../../utils/mapas-zonas-pista.js';
import { abrirGuiaCodigos } from '../../utils/guia-codigos-pista.js';
import { htmlConfigMarcador, montarConfigMarcador } from '../../utils/marcador-video-ui.js';
import { ytEmbedUrl, setupYoutubeTracking, teardownYoutubeTracking, toggleYoutubePlayPause, seekYoutubeBy, seekYoutubeTo, setYoutubeSpeed, getYoutubeCurrentTime, isYoutubeIframePresent } from '../../utils/youtube-player.js';
import { guardarPosicionVideo, leerPosicionVideo, aplicarPosicionEnVideo } from '../../utils/video-posicion.js';
import { crearControladorIA } from '../../utils/ia-pista-ui.js';
import { normalizarIaConfig, ladoEquipoEnAccion } from '../../utils/ia-pista-geometria.js';
import { aplicarDesfasesAlGuardar } from '../../utils/ajustes-tiempo-pista.js';
import { icono } from '../../utils/iconos.js';
import { abrirInicioPartido } from '../../utils/inicio-partido-ui.js';
import { aSegundosPartido, aSegundosVideo, minutoAccion, minutoPartido, moverAcciones, normalizarInicio } from '../../utils/minuto-partido.js';
import { htmlMenu } from '../../utils/menu-desplegable.js';
import { paraPista } from '../../utils/partido-marcador.js';
import { htmlSeccionRetransmision, montarEnPagina, retransmision } from '../retransmision.js';

let scoutingState = null;
let iaController = null;
let soltarRetransmision = null;
let keyHandler = null;
let speedHoldHandler = null;
let whistleTimestamps = [];
let mouseWhistleHandler = null;

let ultimoGuardadoVideo = 0;

const claveRetransmision = () => `pista-${scoutingState.partidoId}`;

function iniciarRetransmisionPista() {
    const estado = scoutingState;
    soltarRetransmision?.();
    soltarRetransmision = montarEnPagina(claveRetransmision(), estado.partido.equipo_nombre, (invertido) => (scoutingState === estado ? paraPista(estado, invertido) : null));
}

function guardarPosicionActual(forzar = false) {
    if (!scoutingState?.partido?.video_url) return;
    const ahora = Date.now();
    if (!forzar && ahora - ultimoGuardadoVideo < 2000) return;

    const url = scoutingState.partido.video_url;
    const localVideo = document.getElementById('local-video');
    const speed = scoutingState.videoSpeed || 1;
    let guardado = false;

    if (isYoutubeIframePresent()) {
        guardado = guardarPosicionVideo('pista', scoutingState.partidoId, {
            url, modo: 'iframe', tiempo: getYoutubeCurrentTime(), speed
        });
    } else if (localVideo && scoutingState.partido.video_tipo === 'youtube') {
        guardado = guardarPosicionVideo('pista', scoutingState.partidoId, {
            url, modo: 'descarga', tiempo: localVideo.currentTime || 0, speed
        });
    } else if (localVideo) {
        guardado = guardarPosicionVideo('pista', scoutingState.partidoId, {
            url, modo: 'local', tiempo: localVideo.currentTime || 0, speed
        });
    }

    if (guardado) ultimoGuardadoVideo = ahora;
}

function capturarEstadoVideoAlSalir() {
    guardarPosicionActual(true);
}

function mostrarVideoLocal(localUrl) {
    const videoContainer = document.getElementById('video-container');
    if (!videoContainer) return;
    document.querySelector('.scouting-layout')?.classList.remove('youtube-choice-active');
    videoContainer.innerHTML = renderLocalVideoHtml(localUrl);
    setupVideoPlayer(videoContainer);
    if (window.api.analyzeWhistles) setupWhistleMouseNavigation(localUrl);
    iaController?.actualizarOverlay();
}

// Si el vídeo de YouTube ya está descargado se abre directamente, sin preguntar cómo verlo.
async function abrirYoutubeDescargadoSiExiste() {
    if (scoutingState.partido.video_tipo !== 'youtube' || !window.api.getYoutubeDescargado) return;
    const estado = leerPosicionVideo('pista', scoutingState.partidoId, scoutingState.partido.video_url);
    if (estado?.modo === 'iframe') return;
    const partidoId = scoutingState.partidoId;
    let localUrl = null;
    try {
        localUrl = await window.api.getYoutubeDescargado(scoutingState.partido.video_url);
    } catch {
        return;
    }
    if (!localUrl || scoutingState?.partidoId !== partidoId || !document.getElementById('btn-yt-download')) return;
    mostrarVideoLocal(localUrl);
}

function restaurarEstadoVideoAlEntrar() {
    const estado = leerPosicionVideo('pista', scoutingState.partidoId, scoutingState.partido.video_url);
    if (!estado) return;

    if (estado.modo === 'iframe') {
        document.getElementById('btn-yt-iframe')?.click();
    }
}

// La rotación R es la posición del colocador (R6 = colocador en P6...). Al rotar el
// equipo pasa de P6 a P5, P4... P1 y vuelve a P6. El lineup guardado es la colocación
// con el colocador en P1 (R1); al fijar titulares se "deshace" la rotación r.
// rotarAdelante/rotarAtras/giros/slotEnPosicion viven en scoring-pista.js (compartidos con la tablet)

function lineupEnBaseR1(lineupReal, r) {
    const base = {};
    for (const [pos, dorsal] of Object.entries(lineupReal)) {
        base[slotEnPosicion(Number(pos), r)] = dorsal;
    }
    return base;
}

async function guardarLineupBase(lineup) {
    if (!scoutingState.rotacionesIniciales) scoutingState.rotacionesIniciales = {};
    scoutingState.rotacionesIniciales[scoutingState.setActual] = lineup;
    await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
        rotaciones_iniciales: JSON.stringify(scoutingState.rotacionesIniciales)
    });
}

const claveRolesPista = () => `pista-roles-${scoutingState.partidoId}`;

function cargarRolesPista() {
    try {
        const cfg = JSON.parse(localStorage.getItem(claveRolesPista()) || '{}');
        scoutingState.colocadorPorSet = cfg.colocadores && typeof cfg.colocadores === 'object' ? cfg.colocadores : {};
        scoutingState.rolesPorSet = cfg.roles && typeof cfg.roles === 'object' ? cfg.roles : {};
    } catch {
        scoutingState.colocadorPorSet = {};
        scoutingState.rolesPorSet = {};
    }
}

function guardarRolesPista() {
    try {
        localStorage.setItem(claveRolesPista(), JSON.stringify({
            colocadores: scoutingState.colocadorPorSet || {},
            roles: scoutingState.rolesPorSet || {}
        }));
    } catch { /* sin almacenamiento */ }
}

function lineupLocalActual(rotacion = scoutingState.rotacionActual) {
    const base = scoutingState.rotacionesIniciales?.[scoutingState.setActual] || {};
    const actual = {};
    for (let pos = 1; pos <= 6; pos++) {
        const d = base[slotEnPosicion(pos, rotacion)];
        if (d !== undefined && d !== null && d !== '') actual[pos] = Number(d);
    }
    return actual;
}

function getColocadorInfoLocal(rotacion = scoutingState.rotacionActual) {
    return resolverColocadorEnPista({
        lineupActual: lineupLocalActual(rotacion),
        roster: scoutingState.roster || [],
        colocadorActivo: scoutingState.colocadorPorSet?.[scoutingState.setActual] ?? null,
        rotacionActual: rotacion
    });
}

function getRotacionEfectiva() {
    const info = getColocadorInfoLocal();
    return info.pos ?? scoutingState.rotacionActual;
}

// Marcador de sets según los sets finalizados (acción fin_set con el ganador).
function getMarcadorSets() {
    let local = 0;
    let rival = 0;
    (scoutingState.acciones || []).forEach(a => {
        if (a.tipo_accion !== 'fin_set') return;
        if (a.resultado === 'local') local++;
        else if (a.resultado === 'rival') rival++;
    });
    return { local, rival };
}

// El saque lo hace siempre el jugador de la posición 1: se marca solo si no hay nadie elegido.
function autoSeleccionarSacador() {
    if (scoutingState.tipoAccion !== 'saque' || scoutingState.dorsalSeleccionado) return;
    if (!scoutingState.partido?.llevar_rotaciones) return;
    const lineup = scoutingState.rotacionesIniciales?.[scoutingState.setActual] || {};
    const dorsal = Number(lineup[slotEnPosicion(1, scoutingState.rotacionActual)]);
    if (Number.isFinite(dorsal)) scoutingState.dorsalSeleccionado = dorsal;
}

function isRotationPending() {
    if (!scoutingState || !scoutingState.partido || !scoutingState.partido.llevar_rotaciones) return false;
    const setLineup = scoutingState.rotacionesIniciales?.[scoutingState.setActual];
    return !setLineup || Object.keys(setLineup).length === 0 || isRivalRotationPending();
}

const esModoCodigos = () => ['avanzado', 'complejo'].includes(scoutingState?.partido?.modo_scouting);
const esModoAvanzado = () => scoutingState?.partido?.modo_scouting === 'avanzado';
const esDosEquipos = () => scoutingState?.partido?.modo_scouting === 'complejo';
const esModoComplejo = esModoCodigos;

function isRivalRotationPending() {
    if (!esDosEquipos()) return false;
    const r = scoutingState.rotacionesRival?.[scoutingState.setActual];
    return !r || Object.keys(r.inicial || {}).length < 6 || !r.colocador;
}

export function registerScoutingPista() {
    router.register('scouting-pista', async (container, params) => {
        const partido = await window.apiPista.getPartidoPista(params.partidoId);
        if (!partido) {
            showToast('Partido no encontrado', 'error');
            router.navigate('dashboard-pista');
            return;
        }

        let roster = await window.apiPista.getRoster(params.partidoId);

        // Los líberos del equipo que no se añadieron al crear el partido se incorporan al roster.
        if (partido.equipo_id) {
            const equipoJugadores = await window.apiPista.getJugadoresByEquipo(partido.equipo_id);
            const faltan = equipoJugadores.filter(j => j.activo !== 0
                && (j.es_libero || /l[ií]bero/i.test(j.posicion || ''))
                && !roster.some(r => Number(r.dorsal) === Number(j.dorsal)));
            for (const j of faltan) {
                await window.apiPista.addRosterJugador({
                    partido_id: params.partidoId,
                    dorsal: j.dorsal,
                    nombre: j.nombre || '',
                    apellidos: j.apellidos || '',
                    posicion: j.posicion || 'Líbero',
                    es_libero: 1,
                    jugador_pista_id: j.id
                });
            }
            if (faltan.length > 0) roster = await window.apiPista.getRoster(params.partidoId);
        }
        const acciones = await window.apiPista.getAccionesPista(params.partidoId);

        let rotIniciales = {};
        try {
            rotIniciales = JSON.parse(partido.rotaciones_iniciales || '{}');
        } catch (e) {
            rotIniciales = {};
        }
        let rotRival = {};
        try { rotRival = JSON.parse(partido.rotaciones_rival || '{}'); } catch { rotRival = {}; }
        let equipos = [];
        try { equipos = await window.apiPista.getEquipos(); } catch { equipos = []; }

        // Estado inicial
        scoutingState = {
            partidoId: params.partidoId,
            videoNuevo: params.videoNuevo,
            partido,
            roster,
            acciones,
            rotacionesIniciales: rotIniciales,
            dorsalSeleccionado: null,
            tipoAccion: null,
            subtipo: null,
            rotacionActual: 1,
            equipoAlSaque: 'local',
            setActual: 1,
            marcadorLocal: 0,
            marcadorRival: 0,
            videoSpeed: getPrefs().videoDefaultSpeed || 1,
            dorsalInput: '',
            dorsalTimer: null,
            wizardModalAbierto: false,
            editingActionId: null,
            liberoActivo: null,
            liberoDefensa: null,
            liberoRecepcion: null,
            liberoSaqueAplicado: null,
            equipos,
            rotacionesRival: rotRival,
            rosterRival: leerRosterRival(partido),
            tiemposCodigos: [],
            textosCodigos: [],
            equipoForzado: null,
            shiftSolo: false,
            zonaOrigen: 0,
            zonaDestino: 0,
            subzonaDestino: '',
            colocadorPorSet: {},
            rolesPorSet: {},
            iaAccionResaltadaId: null
        };
        cargarLiberos();
        cargarRolesPista();

        if (acciones.length > 0) {
            const ultima = acciones[acciones.length - 1];
            scoutingState.setActual = ultima.tipo_accion === 'fin_set' ? Number(ultima.set_numero) + 1 : Number(ultima.set_numero);
            // `rotacion` de una acción es la previa a ella: si ganó el saque, ya rotó después.
            const previa = acciones[acciones.length - 2];
            const rotoDespues = previa && previa.set_numero === ultima.set_numero
                && previa.equipo_al_saque === 'rival' && ultima.equipo_al_saque === 'local';
            const rotUltima = ultima.rotacion || 1;
            scoutingState.rotacionActual = ultima.tipo_accion === 'fin_set' ? 1 : (rotoDespues ? rotarAdelante(rotUltima) : rotUltima);
            scoutingState.equipoAlSaque = ultima.equipo_al_saque || 'local';
            if (ultima.tipo_accion === 'fin_set') {
                scoutingState.equipoAlSaque = saqueInicialDelSet(scoutingState.setActual) || saqueAlternado(ultima.set_numero);
            }
        }

        if (partido.resultado) {
            const parts = partido.resultado.split('-');
            if (parts.length === 2) {
                scoutingState.marcadorLocal = parseInt(parts[0]) || 0;
                scoutingState.marcadorRival = parseInt(parts[1]) || 0;
            }
        }

        if (esModoAvanzado()) {
            iaController = crearControladorIA({
                getState: () => scoutingState,
                getOpcionesCodigos: () => opcionesCodigosActuales(),
                getVideoPath: () => whistleVideoPath || scoutingState?.partido?.video_url || '',
                getVideoTimestamp: () => getVideoTimestamp(),
                seekVideoTo: (t) => seekVideoTo(t),
                onAbrirModulo: () => abrirModuloIA(),
                onResaltarAccion: (id) => resaltarAccionEnHistorial(id),
                onGuardarIaConfig: async (raw) => {
                    await window.apiPista.updatePartidoPista(scoutingState.partidoId, { ia_config: raw });
                    scoutingState.partido.ia_config = raw;
                },
                onAplicarDireccion: async (item, { ajustarTiempo = false } = {}) => {
                    const accion = (scoutingState.acciones || []).find(a => Number(a.id) === Number(item.accionId));
                    if (!accion) return false;
                    const cambios = {
                        zona_origen: Number(item.zonaOrigen) || 0,
                        zona_destino: Number(item.zonaDestino) || 0,
                        subzona_destino: item.subzonaDestino || '',
                        cono_destino: Number(item.conoDestino) || 0
                    };
                    if (ajustarTiempo && item.tiempoGolpeo > 0) cambios.video_timestamp = item.tiempoGolpeo;
                    cambios.codigo = codigoDeAccion({ ...accion, ...cambios, codigo: '' }, opcionesCodigosActuales());
                    await window.apiPista.updateAccionPista(accion.id, cambios);
                    Object.assign(accion, cambios);
                    refreshTimelineAndStats();
                    updateUI();
                    return true;
                },
                onAccionesModificadas: async () => {
                    scoutingState.acciones = await window.apiPista.getAccionesPista(scoutingState.partidoId);
                    refreshTimelineAndStats();
                    updateUI();
                }
            });
        } else {
            iaController = null;
        }
        container.style.padding = '16px';
        renderScoutingUI(container);
        iniciarRetransmisionPista();
        avisarVideoNuevo();
        updateUI(); // aviso de rotación pendiente (de los dos equipos en modo complejo)
        setupVideoPlayer(container);
        abrirYoutubeDescargadoSiExiste();
        restaurarEstadoVideoAlEntrar();
        setupKeyboardShortcuts(container);
        setupWhistleMouseNavigation();
        refreshTimelineAndStats();
        iaController?.renderPanel();
        iaController?.actualizarOverlay();
        window.addEventListener('resize', reacoplarModalesFlotantes);
        window.addEventListener('beforeunload', capturarEstadoVideoAlSalir);
        if (acciones.length === 0 && !saqueInicialDelSet(1)) preguntarSaqueInicial();
        router.registerDestroy(() => {
            capturarEstadoVideoAlSalir();
            soltarRetransmision?.();
            soltarRetransmision = null;
            iaController?.destroy();
            iaController = null;
            window.removeEventListener('beforeunload', capturarEstadoVideoAlSalir);
            salirModoToma();
            window.removeEventListener('resize', reacoplarModalesFlotantes);
            if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
            limpiarShortcuts();
            if (mouseWhistleHandler) document.removeEventListener('mousedown', mouseWhistleHandler);
            mouseWhistleHandler = null;
        });
    });
}

let whistleVideoPath = null;
let analizandoSilbatos = false;

async function cargarSilbatos() {
    whistleTimestamps = [];
    const ruta = whistleVideoPath;
    if (!ruta) return;
    let silbatos = [];
    try { silbatos = await window.api.getWhistles(ruta) || []; } catch { silbatos = []; }
    // si mientras tanto se ha cambiado de vídeo, estos silbatos ya no valen
    if (ruta === whistleVideoPath) whistleTimestamps = silbatos;
}

// direccion: 1 = siguiente silbato, -1 = anterior. Siempre avisa si no puede moverse.
async function irASilbato(direccion) {
    const video = document.getElementById('local-video');
    if (!video) {
        showToast('Los silbatos solo funcionan con un vídeo local (o de YouTube descargado), no con el reproductor de YouTube', 'warning');
        return;
    }
    if (!whistleTimestamps.length) await cargarSilbatos();
    // Sin resultados guardados (p. ej. tras mejorar el detector): se analizan ahora.
    if (!whistleTimestamps.length && whistleVideoPath && !/^https?:/i.test(whistleVideoPath) && window.api?.analyzeWhistles && !analizandoSilbatos) {
        analizandoSilbatos = true;
        showToast('Analizando silbatos del vídeo, puede tardar un poco...', 'info');
        try {
            whistleTimestamps = await window.api.analyzeWhistles(whistleVideoPath) || [];
            showToast(`Análisis terminado: ${whistleTimestamps.length} silbatos`, 'success');
        } catch (error) {
            showToast(`No se pudieron analizar los silbatos: ${error.message || error}`, 'error');
            return;
        } finally {
            analizandoSilbatos = false;
        }
    } else if (analizandoSilbatos) {
        showToast('Todavía se están analizando los silbatos...', 'info');
        return;
    }
    if (!whistleTimestamps.length) {
        showToast('No hay silbatos analizados para este vídeo. Marca «Analizar silbatos» al crear el partido o descarga el vídeo de YouTube', 'warning');
        return;
    }
    const now = video.currentTime || 0;
    const target = direccion > 0
        ? whistleTimestamps.find(time => time > now + 0.08)
        : [...whistleTimestamps].reverse().find(time => time < now - 0.08);
    if (target === undefined) {
        showToast(direccion > 0 ? 'No hay más silbatos hacia delante' : 'No hay más silbatos hacia atrás', 'info');
        return;
    }
    video.currentTime = target;
    showToast(`Silbato: ${minuto(target)}`, 'info');
}

async function setupWhistleMouseNavigation(videoPath = scoutingState.partido.video_url) {
    whistleVideoPath = videoPath;
    await cargarSilbatos();
    if (mouseWhistleHandler) document.removeEventListener('mousedown', mouseWhistleHandler);
    mouseWhistleHandler = (event) => {
        if ((event.button !== 3 && event.button !== 4) || event.target.closest('input, textarea, select')) return;
        const mouseKey = event.button === 3 ? 'MouseBack' : 'MouseForward';
        const previous = keyFor('pista', 'whistle-previous') === mouseKey;
        const next = keyFor('pista', 'whistle-next') === mouseKey;
        if (!previous && !next) return;
        event.preventDefault();
        irASilbato(next ? 1 : -1);
    };
    document.addEventListener('mousedown', mouseWhistleHandler);
}

function renderScoutingUI(container) {
    const { partido, roster } = scoutingState;
    const hasVideo = partido.video_tipo && partido.video_url;

    container.innerHTML = `
        <div class="scouting-layout con-modulos ${!hasVideo ? 'no-video' : ''} ${partido.video_tipo === 'youtube' ? 'youtube-choice-active' : ''}">
            <div class="scouting-header">
                <button class="btn btn-sm btn-secondary btn-volver-partidos" id="btn-volver" title="Volver a los partidos" aria-label="Volver a los partidos">${icono('volver')}</button>
                <div class="match-info">
                    <div>
                        <div class="match-info-label">Torneo</div>
                        <div class="match-info-value">${escapeHtml(partido.torneo || 'Sin torneo')}</div>
                    </div>
                    <div>
                        <div class="match-info-label">Partido</div>
                        <div class="match-info-value">${escapeHtml(partido.equipo_nombre || 'Local')} vs ${escapeHtml(partido.rival_nombre || 'Rival')}</div>
                    </div>
                    <div>
                        <div class="match-info-label">Rotación</div>
                        <div class="match-info-value" style="display: flex; gap: 8px; align-items: center; cursor: pointer;" id="box-rotacion" title="Haz clic para cambiar rotación inicial o actual">
                            <span id="label-rotacion" style="color: var(--accent-primary); font-weight: bold; font-size: 16px;">R${getRotacionEfectiva()}</span>
                            <button class="btn btn-sm btn-secondary" id="btn-rotar" title="Avanzar Rotación (+1)">${icono('girar')}</button>
                        </div>
                    </div>
                </div>
                <div class="flex gap-12 items-center">
                    <div id="marcador-casa" class="marcador-casa"><div id="marcador-bloque" class="marcador-bloque">
                    <div class="scoreboard-controls">
                        <div class="scoreboard">
                            <div class="server-indicator local ${scoutingState.equipoAlSaque === 'local' ? 'active' : ''}" id="server-local">${icono('balon')}</div>
                            <span class="set-label" id="set-label">SET ${scoutingState.setActual}</span>
                            <span class="score" id="score-local" title="Click Izq: +1 | Click Der: -1">${scoutingState.marcadorLocal}</span>
                            <span class="score-separator">-</span>
                            <span class="score" id="score-rival" title="Click Izq: +1 | Click Der: -1">${scoutingState.marcadorRival}</span>
                            <span id="sets-score" title="Sets ganados (local - rival)" style="font-weight:700; font-size:18px; color:var(--text-secondary); margin-left:6px;">(${getMarcadorSets().local}-${getMarcadorSets().rival})</span>
                            <div class="server-indicator rival ${scoutingState.equipoAlSaque === 'rival' ? 'active' : ''}" id="server-rival">${icono('balon')}</div>
                        </div>
                    </div>
                    <div id="indicador-retransmision"></div>
                    </div></div>
                    <button class="btn btn-sm btn-primary" id="btn-finalizar-set" title="Finalizar set actual y pasar al siguiente">${icono('bandera')} Set</button>
                    <button class="btn btn-sm btn-secondary" id="btn-ver-informe" title="Ver el informe del partido">${icono('grafico')} Informe</button>
                    ${htmlMenu({ icono: 'video', texto: 'Vídeo', grupos: [{ opciones: [
                        { id: 'btn-generador-videos', icono: 'cinta', texto: 'Generar vídeos', ayuda: 'Resúmenes, puntos o jugadas sueltas' },
                        { id: 'btn-ia-ataques', icono: 'ia', texto: 'Análisis con IA', ayuda: 'Direcciones y ajuste de tiempos', oculta: !esModoAvanzado() },
                        { id: 'btn-inicio-partido', icono: 'cronometro', texto: 'Inicio del partido', ayuda: 'El minuto del vídeo que cuenta como 00:00:00', oculta: !hasVideo }
                    ] }] })}
                    ${htmlMenu({ icono: 'modulos', texto: 'Ver', grupos: [{ titulo: 'Pantalla', opciones: [
                        { id: 'btn-modulos', icono: 'modulos', texto: 'Ventanas', ayuda: 'Cuáles se ven y su distribución' },
                        { id: 'btn-modo-toma', icono: 'ampliar', texto: 'Pantalla completa', ayuda: 'Solo las ventanas', atajo: 'Alt+Intro' }
                    ] }, { titulo: 'Historial', opciones: [
                        { id: 'btn-alternar-historial', icono: 'pergamino', texto: textoAlternarHistorial() }
                    ] }] })}
                    ${htmlMenu({ icono: 'balon', texto: 'Partido', grupos: [{ titulo: 'Datos del partido', opciones: [
                        { id: 'btn-ajustes-partido', icono: 'ajustes', texto: 'Ajustes del partido', ayuda: 'Torneo, vídeo, modo, rival y retransmisión' },
                        { id: 'btn-notas-partido', icono: 'notas', texto: 'Notas' }
                    ] }, { titulo: 'Archivo', opciones: [
                        { id: 'btn-guardar-partido', icono: 'guardar', texto: 'Guardar ahora' },
                        { id: 'btn-exportar-partido', icono: 'exportar', texto: 'Exportar', ayuda: 'Para seguir en otro ordenador' }
                    ] }] })}
                </div>
            </div>

            <div class="layout-columnas" id="layout-columnas">
                <div class="layout-col" data-col="izq"></div>
                <div class="layout-splitter" id="layout-splitter" title="Arrastra para cambiar el ancho de las columnas"></div>
                <div class="layout-col" data-col="der"></div>
            </div>
            <div id="modulos-ocultos" hidden>
                ${Object.keys(MODULOS_PISTA).filter(id => disponibleEnModo(id)).map(renderModulo).join('')}
            </div>
        </div>

        ${renderModals()}
    `;

    document.getElementById('btn-inicio-partido')?.addEventListener('click', elegirInicioPartido);
    setupActionPanelEvents(container);
    setupModalsEvents();
    setupDiseno();
    if (esModoComplejo()) setupPanelComplejo();
}

const modoDiseno = () => (['avanzado', 'complejo'].includes(scoutingState?.partido?.modo_scouting) ? scoutingState.partido.modo_scouting : 'simple');
const disponibleEnModo = (id) => modulosDisponibles(modoDiseno()).includes(id);

// Módulo «Registro»: aviso de rotación pendiente, botones (simple) o caja de códigos (complejo) y deshacer.
function renderRegistro() {
    return `
        <div class="action-panel registro-panel">
            <div id="rotation-pending-banner" style="display: none; background: linear-gradient(135deg, rgba(30, 41, 59, 0.95) 0%, rgba(15, 23, 42, 0.98) 100%); border: 2px dashed #facc15; border-radius: 12px; padding: 20px 16px; text-align: center; box-shadow: 0 10px 25px -5px rgba(234, 179, 8, 0.15);">
                <div style="font-size: 36px; margin-bottom: 10px;">${icono('espera', 36)}</div>
                <h3 style="color: #ffffff; font-size: 17px; font-weight: 800; margin-bottom: 8px;">Set <span id="pending-set-num">${scoutingState.setActual}</span> No Iniciado</h3>
                <p style="color: var(--text-secondary); font-size: 13px; line-height: 1.5; margin-bottom: 16px;">
                    Reproduce el vídeo para ver la disposición inicial en pista. Cuando identifiques a los titulares y su posición, configura la rotación para iniciar el scouting.
                </p>
                <button class="btn btn-primary" id="btn-iniciar-rotacion-banner" style="padding: 12px 24px; font-size: 14px; font-weight: bold; background: linear-gradient(135deg, #facc15 0%, #eab308 100%); color: #000000; border: none; border-radius: 8px; box-shadow: 0 4px 12px rgba(234, 179, 8, 0.4); cursor: pointer; width: 100%;">
                    ${icono('ajustes')} Configurar Rotación Set <span id="pending-btn-set-num">${scoutingState.setActual}</span>
                </button>
            </div>

            <div id="stats-controls-container">
                ${esModoComplejo() ? renderPanelComplejo() : renderBotonesRegistro()}
            </div>

            <button class="btn btn-sm btn-secondary" id="btn-undo" style="width: 100%;" title="Deshacer (Ctrl+Z)">
                ${esModoComplejo() ? `${icono('deshacer')} Deshacer último punto (Ctrl+Z)` : `${icono('deshacer')} Deshacer Última (Ctrl+Z)`}
            </button>
        </div>`;
}

function renderBotonesRegistro() {
    return `
        <div>
            <div class="form-label">Jugador (Teclea el número)</div>
            <div class="dorsal-grid" id="dorsal-grid" style="display:grid; grid-template-columns: repeat(auto-fill, minmax(60px, 1fr)); gap: 8px; margin-bottom: 12px;">
                ${renderDorsalesGrid()}
            </div>
        </div>
        <div>
            <div class="form-label">Tipo de Acción</div>
            <div class="action-buttons" id="action-buttons">
                ${Object.entries(TIPOS_ACCION_PISTA).filter(([key]) => !['cambio', 'tiempo_muerto'].includes(key)).map(([key, config]) => `
                    <button class="action-btn ${scoutingState.tipoAccion === key ? 'selected' : ''}" data-action="${key}">
                        ${icono(config.icon)} ${config.label}
                        ${config.key ? `<span class="shortcut-hint">${config.key.toUpperCase()}</span>` : ''}
                    </button>
                `).join('')}
            </div>
        </div>
        <div id="subtipo-container" style="margin-top: 12px; display: ${scoutingState.tipoAccion && SUBTIPOS_PISTA[scoutingState.tipoAccion] ? 'block' : 'none'}">
            <div class="form-label">Subtipo</div>
            <div class="subtype-buttons" id="subtype-buttons">${renderSubtipos()}</div>
        </div>
        <div id="zonas-simple-container" style="margin-top: 12px; display: none;">
            <div class="form-label">${icono('mapa')} Zona en pista (opcional)</div>
            <div id="zonas-simple-selector"></div>
        </div>
        <div id="resultados-container" style="margin-top: 12px; display: ${scoutingState.tipoAccion ? 'block' : 'none'}">
            <div class="form-label">Resultado (Guarda la acción)</div>
            <div class="action-buttons" id="resultado-buttons">${renderResultados()}</div>
        </div>
        <div class="current-action" id="current-action">
            <div class="current-action-label">Acción en Curso</div>
            <div class="current-action-value" id="current-action-text">Selecciona Dorsal...</div>
        </div>`;
}

// ---- Diseño en ventanas (módulos) ----
// Cada parte del scouting es un módulo que se puede mover entre las dos columnas, redimensionar,
// minimizar o quitar. Los módulos quitados siguen en el DOM (ocultos) para que todo lo que los
// actualiza funcione igual. El diseño se guarda en las preferencias, uno por modo de scouting.

function cargarDiseno() {
    return normalizarDiseno(getPrefs().disenoScoutingPista?.[modoDiseno()], modoDiseno());
}

function guardarDiseno(diseno) {
    scoutingState.diseno = diseno;
    savePrefs({ disenoScoutingPista: { ...(getPrefs().disenoScoutingPista || {}), [modoDiseno()]: diseno } });
}

function tituloModulo(id) {
    if (id === 'registro' && esModoComplejo()) return { icono: 'teclado', titulo: 'Códigos del punto' };
    return MODULOS_PISTA[id];
}

function contenidoModulo(id) {
    switch (id) {
        case 'video': return `<div class="video-container" id="video-container">${renderVideoPlayer()}</div>`;
        case 'marcador': return '<div id="marcador-slot" class="marcador-slot"></div>';
        case 'historial': return '<div class="timeline-container" id="timeline-container"><div class="timeline-items" id="timeline-items"></div></div>';
        case 'estadisticas': return `<div class="live-stats" id="live-stats">${tablaStatsVivo('live-stats-tbody')}</div>`;
        case 'campo': return scoutingState.partido.llevar_rotaciones
            ? renderVisualCourtWidget()
            : '<p class="modulo-vacio">Activa «Llevar control de rotaciones» en Ajustes del partido para ver el campo.</p>';
        case 'registro': return renderRegistro();
        case 'ayuda': return renderAyudaCodigos();
        case 'notas': return `<textarea id="mod-notas" class="form-input mod-notas" placeholder="Observaciones del partido… (se guardan solas)">${escapeHtml(scoutingState.partido.notas || '')}</textarea>`;
        default: return `<div id="mod-${id}" class="mod-dinamico"></div>`;
    }
}

function renderModulo(id) {
    const { icono: dibujo, titulo } = tituloModulo(id);
    const fijo = esObligatorio(id, modoDiseno());
    return `
        <section class="modulo" data-modulo="${id}">
            <header class="modulo-cabecera" draggable="true" title="Arrastra para mover la ventana">
                <span class="modulo-titulo ${id === 'historial' ? 'timeline-title' : ''}">${icono(dibujo)} ${escapeHtml(titulo)}</span>
                <span class="modulo-botones">
                    <button class="modulo-btn" data-accion-modulo="minimizar" title="Minimizar / desplegar">▁</button>
                    ${fijo ? '' : `<button class="modulo-btn" data-accion-modulo="cerrar" title="Quitar este módulo">${icono('cerrar')}</button>`}
                </span>
            </header>
            <div class="modulo-cuerpo">${contenidoModulo(id)}</div>
            <div class="modulo-resize" title="Arrastra para cambiar la altura · doble clic: altura automática"></div>
        </section>`;
}

// Coloca cada módulo en su columna moviendo solo los que cambian de sitio (mover el vídeo lo pausa).
function aplicarDiseno() {
    const d = scoutingState.diseno;
    const columnas = document.getElementById('layout-columnas');
    if (!columnas) return;
    columnas.style.gridTemplateColumns = `${d.anchoIzq}px 8px minmax(0, 1fr)`;
    ['izq', 'der'].forEach(col => {
        const destino = columnas.querySelector(`.layout-col[data-col="${col}"]`);
        d.columnas[col].forEach((m, i) => {
            const el = document.querySelector(`.modulo[data-modulo="${m.id}"]`);
            if (!el) return;
            const actual = [...destino.children].filter(c => c.classList.contains('modulo'))[i];
            if (actual !== el) destino.insertBefore(el, actual || null);
            el.classList.toggle('minimizado', !!m.min);
            el.classList.toggle('llenar', m.alto === 'llenar' && !m.min);
            el.style.height = Number.isFinite(m.alto) && !m.min ? `${m.alto}px` : '';
        });
    });
    const visibles = new Set([...d.columnas.izq, ...d.columnas.der].map(m => m.id));
    const ocultos = document.getElementById('modulos-ocultos');
    document.querySelectorAll('.modulo').forEach(el => { if (!visibles.has(el.dataset.modulo)) ocultos.appendChild(el); });
    const bloque = document.getElementById('marcador-bloque');
    const sitio = document.getElementById(visibles.has('marcador') ? 'marcador-slot' : 'marcador-casa');
    if (bloque && sitio && bloque.parentElement !== sitio) sitio.appendChild(bloque);
}

// ---- Modo toma de estadísticas (Alt+Intro) ----
// Pantalla completa, sin barra lateral ni barra superior: solo las ventanas. Alt solo muestra u
// oculta sus barras de título para moverlas.
let modoTomaTeclas = null;

function activarModoToma(activo) {
    const body = document.body;
    if (activo === body.classList.contains('modo-toma')) return;
    body.classList.toggle('modo-toma', activo);
    body.classList.toggle('modo-toma-sin-barras', activo);
    window.api.setPantallaCompleta?.(activo);
    if (activo) {
        // sin la barra superior el marcador tiene que estar en una ventana
        if (!estaVisible(scoutingState.diseno, 'marcador')) cambiarDiseno(moverModulo(scoutingState.diseno, 'marcador', 'izq', 0));
        showToast('Modo toma: Alt muestra/oculta las barras de las ventanas · Alt+Intro para salir', 'info');
    }
    setTimeout(reacoplarModalesFlotantes, 300);
    document.getElementById('codigos-input')?.focus();
}

function setupModoToma() {
    document.getElementById('btn-modo-toma')?.addEventListener('click', () => activarModoToma(true));
    if (modoTomaTeclas) return;
    let altSolo = false;
    const down = (e) => {
        if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'l') {
            e.preventDefault();
            e.stopPropagation();
            abrirSelectorLiberos();
            return;
        }
        if (e.key === 'Enter' && e.altKey) {
            e.preventDefault();
            e.stopPropagation();
            altSolo = false;
            activarModoToma(!document.body.classList.contains('modo-toma'));
            return;
        }
        altSolo = e.key === 'Alt' && !e.repeat && !e.ctrlKey && !e.shiftKey;
        if (e.key === 'Alt') e.preventDefault();
    };
    const up = (e) => {
        if (e.key !== 'Alt') return;
        e.preventDefault();
        if (altSolo && document.body.classList.contains('modo-toma')) document.body.classList.toggle('modo-toma-sin-barras');
        altSolo = false;
    };
    document.addEventListener('keydown', down, true);
    document.addEventListener('keyup', up, true);
    modoTomaTeclas = { down, up };
}

function salirModoToma() {
    activarModoToma(false);
    if (modoTomaTeclas) {
        document.removeEventListener('keydown', modoTomaTeclas.down, true);
        document.removeEventListener('keyup', modoTomaTeclas.up, true);
        modoTomaTeclas = null;
    }
}

function cambiarDiseno(nuevo) {
    guardarDiseno(nuevo);
    aplicarDiseno();
    refrescarModulos();
}

function setupDiseno() {
    scoutingState.diseno = cargarDiseno();
    aplicarDiseno();
    const columnas = document.getElementById('layout-columnas');
    if (!columnas) return;

    // minimizar / quitar
    document.querySelectorAll('.modulo').forEach(el => {
        el.querySelector('.modulo-botones')?.addEventListener('click', (e) => {
            const accion = e.target.closest('[data-accion-modulo]')?.dataset.accionModulo;
            const id = el.dataset.modulo;
            if (accion === 'minimizar') {
                const m = buscarModulo(scoutingState.diseno, id)?.modulo;
                cambiarDiseno(cambiarModulo(scoutingState.diseno, id, { min: !m?.min }));
            } else if (accion === 'cerrar') {
                cambiarDiseno(quitarModulo(scoutingState.diseno, id, modoDiseno()));
            }
        });
    });

    // arrastrar módulos entre columnas
    const marcador = document.createElement('div');
    marcador.className = 'layout-marcador';
    let arrastrado = null;
    document.querySelectorAll('.modulo-cabecera').forEach(cab => {
        cab.addEventListener('dragstart', (e) => {
            arrastrado = cab.closest('.modulo').dataset.modulo;
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', arrastrado);
            document.body.classList.add('diseno-arrastrando');
            cab.closest('.modulo').classList.add('arrastrando');
        });
        cab.addEventListener('dragend', () => {
            document.body.classList.remove('diseno-arrastrando');
            document.querySelectorAll('.modulo.arrastrando').forEach(m => m.classList.remove('arrastrando'));
            marcador.remove();
            arrastrado = null;
        });
    });
    const posicionDestino = (colEl, y) => {
        const mods = [...colEl.children].filter(c => c.classList.contains('modulo') && c.dataset.modulo !== arrastrado);
        const i = mods.findIndex(m => { const r = m.getBoundingClientRect(); return y < r.top + r.height / 2; });
        return { mods, i: i < 0 ? mods.length : i };
    };
    columnas.querySelectorAll('.layout-col').forEach(colEl => {
        colEl.addEventListener('dragover', (e) => {
            if (!arrastrado) return;
            e.preventDefault();
            const { mods, i } = posicionDestino(colEl, e.clientY);
            colEl.insertBefore(marcador, mods[i] || null);
        });
        colEl.addEventListener('drop', (e) => {
            if (!arrastrado) return;
            e.preventDefault();
            const { mods, i } = posicionDestino(colEl, e.clientY);
            const antes = mods[i]?.dataset.modulo;
            const col = colEl.dataset.col;
            const lista = scoutingState.diseno.columnas[col].map(m => m.id);
            // índice en la lista actual (con el arrastrado); moverModulo descuenta su hueco
            const indice = antes ? lista.indexOf(antes) : lista.length;
            marcador.remove();
            cambiarDiseno(moverModulo(scoutingState.diseno, arrastrado, col, indice));
        });
    });

    // alto de cada módulo (borde inferior) y ancho de las columnas (separador)
    const arrastrarCon = (e, mover, soltar) => {
        e.preventDefault();
        document.body.classList.add('diseno-redimensionando');
        const onMove = (ev) => mover(ev);
        const onUp = (ev) => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            document.body.classList.remove('diseno-redimensionando');
            soltar(ev);
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    };
    document.querySelectorAll('.modulo-resize').forEach(h => {
        const el = h.closest('.modulo');
        h.addEventListener('mousedown', (e) => {
            const inicioY = e.clientY;
            const inicioAlto = el.getBoundingClientRect().height;
            let alto = inicioAlto;
            el.classList.remove('llenar');
            arrastrarCon(e, (ev) => {
                alto = Math.max(60, Math.round(inicioAlto + ev.clientY - inicioY));
                el.style.height = `${alto}px`;
            }, () => cambiarDiseno(cambiarModulo(scoutingState.diseno, el.dataset.modulo, { alto, min: false })));
        });
        h.addEventListener('dblclick', () => {
            const id = el.dataset.modulo;
            cambiarDiseno(cambiarModulo(scoutingState.diseno, id, { alto: MODULOS_PISTA[id].alto === 'llenar' ? 'llenar' : 'auto' }));
        });
    });
    document.getElementById('layout-splitter')?.addEventListener('mousedown', (e) => {
        const izq = columnas.getBoundingClientRect().left;
        let ancho = scoutingState.diseno.anchoIzq;
        arrastrarCon(e, (ev) => {
            ancho = Math.max(ANCHO_MIN, Math.min(columnas.getBoundingClientRect().width - 260, ev.clientX - izq));
            columnas.style.gridTemplateColumns = `${ancho}px 8px minmax(0, 1fr)`;
        }, () => cambiarDiseno(cambiarAncho(scoutingState.diseno, ancho)));
    });

    document.getElementById('btn-modulos')?.addEventListener('click', (e) => abrirMenuModulos(e.currentTarget.closest('.menu-desplegable').querySelector('.menu-boton')));
    document.getElementById('btn-ia-ataques')?.addEventListener('click', () => {
        limpiarShortcuts();
        router.navigate('ia-pista', { partidoId: scoutingState.partidoId });
    });
    document.getElementById('btn-alternar-historial')?.addEventListener('click', (e) => {
        savePrefs({ historialPista: getPrefs().historialPista === 'datavolley' ? 'tarjetas' : 'datavolley' });
        e.currentTarget.querySelector('b').textContent = textoAlternarHistorial();
        refreshTimelineAndStats();
    });
    setupModoToma();

    let temporizadorNotas = null;
    document.getElementById('mod-notas')?.addEventListener('input', (e) => {
        clearTimeout(temporizadorNotas);
        const notas = e.target.value;
        temporizadorNotas = setTimeout(async () => {
            await window.apiPista.updatePartidoPista(scoutingState.partidoId, { notas });
            scoutingState.partido.notas = notas;
            const modal = document.getElementById('partido-notas-text');
            if (modal) modal.value = notas;
        }, 600);
    });
}

function resaltarAccionEnHistorial(accionId, { hacerScroll = true } = {}) {
    const id = accionId != null ? Number(accionId) : null;
    scoutingState.iaAccionResaltadaId = Number.isFinite(id) && id > 0 ? id : null;
    const cont = document.getElementById('timeline-items');
    if (!cont) return;
    cont.querySelectorAll('.ia-revisando').forEach(el => el.classList.remove('ia-revisando'));
    cont.querySelectorAll('.rally-group.ia-rally-revisando').forEach(el => el.classList.remove('ia-rally-revisando'));
    if (!scoutingState.iaAccionResaltadaId) return;

    const item = cont.querySelector(`.timeline-item[data-id="${scoutingState.iaAccionResaltadaId}"], .lc-fila[data-id="${scoutingState.iaAccionResaltadaId}"]`);
    if (!item) return;

    if (hacerScroll) {
        const modHist = scoutingState.diseno && buscarModulo(scoutingState.diseno, 'historial');
        if (modHist?.modulo?.min) {
            cambiarDiseno(cambiarModulo(scoutingState.diseno, 'historial', { min: false }));
        }
    }

    item.classList.add('ia-revisando');
    item.closest('.rally-group')?.classList.add('ia-rally-revisando');
    if (hacerScroll) {
        item.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

function abrirModuloIA() {
    if (!esModoAvanzado()) return;
    let d = scoutingState.diseno;
    const encontrado = buscarModulo(d, 'iaAtaques');
    if (!encontrado) d = anadirModulo(d, 'iaAtaques');
    else if (encontrado.modulo.min) d = cambiarModulo(d, 'iaAtaques', { min: false });
    if (d !== scoutingState.diseno) cambiarDiseno(d);
    iaController?.renderPanel();
    const el = document.querySelector('.modulo[data-modulo="iaAtaques"]');
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

const GRUPOS_VENTANAS = [
    ['Para anotar', ['video', 'marcador', 'campo', 'registro', 'historial', 'ultimas', 'notas']],
    ['Estadísticas', ['estadisticas', 'estadisticasRival', 'puntos', 'resumenSet', 'rotaciones', 'reparto', 'mapaZonas', 'iaAtaques']],
    ['Ayuda', ['ayuda', 'atajos']]
];

function abrirMenuModulos(boton) {
    document.getElementById('menu-modulos')?.remove();
    const modo = modoDiseno();
    const menu = document.createElement('div');
    menu.id = 'menu-modulos';
    menu.className = 'menu-modulos';
    const r = boton.getBoundingClientRect();
    menu.style.top = `${r.bottom + 6}px`;
    menu.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
    const pintar = () => {
        menu.innerHTML = `
            ${GRUPOS_VENTANAS.map(([titulo, ids]) => [titulo, ids.filter(id => modulosDisponibles(modo).includes(id))]).filter(([, ids]) => ids.length).map(([grupo, ids]) => `
            <div class="menu-modulos-titulo">${grupo}</div>
            ${ids.map(id => {
                const { icono: dibujo, titulo } = tituloModulo(id);
                const fijo = esObligatorio(id, modo);
                return `<label class="menu-modulos-item ${fijo ? 'fijo' : ''}" title="${fijo ? 'Obligatorio en este modo' : ''}">
                    <input type="checkbox" data-modulo-menu="${id}" ${estaVisible(scoutingState.diseno, id) ? 'checked' : ''} ${fijo ? 'disabled' : ''}>
                    <span>${icono(dibujo)} ${escapeHtml(titulo)}</span></label>`;
            }).join('')}`).join('')}
            <p class="menu-modulos-nota">Arrastra la cabecera de una ventana para moverla, su borde inferior para cambiar la altura y la barra entre columnas para el ancho. Se guarda solo.</p>
            <button class="btn btn-sm btn-secondary" data-restablecer style="width:100%;">${icono('restablecer')} Diseño por defecto</button>`;
    };
    pintar();
    menu.addEventListener('change', (e) => {
        const id = e.target.dataset.moduloMenu;
        if (!id) return;
        cambiarDiseno(e.target.checked ? anadirModulo(scoutingState.diseno, id) : quitarModulo(scoutingState.diseno, id, modo));
    });
    menu.addEventListener('click', (e) => {
        if (!e.target.closest('[data-restablecer]')) return;
        cambiarDiseno(disenoPorDefecto(modo));
        pintar();
    });
    const cerrar = (e) => {
        if (menu.contains(e.target) || e.target === boton) return;
        menu.remove();
        document.removeEventListener('mousedown', cerrar, true);
    };
    document.body.appendChild(menu);
    setTimeout(() => document.addEventListener('mousedown', cerrar, true), 0);
}

// Los módulos que existen quitados no se repintan: solo los visibles.
const moduloVisible = (id) => !!scoutingState?.diseno && estaVisible(scoutingState.diseno, id);

function tablaStatsVivo(tbodyId) {
    return `<div style="overflow-x:auto;"><table class="data-table"><thead><tr>
        <th>Nº</th><th>Nombre</th>
        <th title="Saques (Total/Errores/Puntos)">SAQ(T/E/P)</th>
        <th title="Recepción (Total/Errores/Positivas%/Errores%)">REC(T/E/P%/E%)</th>
        <th title="Ataque (Total/Errores/Bloqueados/Puntos/Puntos%)">ATQ(T/E/B/P/P%)</th>
        <th title="Bloqueos Punto">BLQ(P)</th><th title="Ganados - Perdidos">G-P</th>
    </tr></thead><tbody id="${tbodyId}"></tbody></table></div>`;
}

// soloConAcciones: para el rival, cuya plantilla puede traer jugadores que no han jugado.
function filasStatsVivo(acciones, roster, { soloConAcciones = false } = {}) {
    const statsObj = calcularStatsPista(acciones, roster);
    const lista = Object.values(statsObj.porJugador || {}).filter(s => !soloConAcciones || s.setsJugados?.length);
    if (statsObj.totalEquipo) lista.push(statsObj.totalEquipo);
    return lista.map(s => `
        <tr ${s.dorsal === 'Equ' ? 'style="font-weight:bold; background:rgba(255,255,255,0.05); border-top:1px solid var(--border);"' : ''}>
            <td style="color:var(--accent); font-weight:bold;">${s.dorsal}</td>
            <td>${escapeHtml(s.nombre || '')}</td>
            <td>${s.saques_totales}/${s.saques_errores}/${s.saques_puntos}</td>
            <td>${s.recepciones_totales}/${s.recepciones_errores}/${s.recepciones_positivas_pct}%/${s.recepciones_errores_pct}%</td>
            <td>${s.ataques_totales}/${s.ataques_errores}/${s.ataques_bloqueados}/${s.ataques_puntos}/${s.ataques_eficiencia}%</td>
            <td>${s.bloqueos_puntos}</td>
            <td class="${s.ganados_perdidos > 0 ? 'text-green-400' : s.ganados_perdidos < 0 ? 'text-red-400' : ''}">${s.ganados_perdidos > 0 ? '+' : ''}${s.ganados_perdidos}</td>
        </tr>`).join('');
}

const pctTexto = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');

function pintarModulo(id, html) {
    const el = document.getElementById(`mod-${id}`);
    if (el) el.innerHTML = html;
}

// Repinta los módulos de análisis que estén a la vista.
function refrescarModulos() {
    if (!scoutingState?.diseno) return;
    const acciones = scoutingState.acciones || [];
    const set = Number(scoutingState.setActual);
    const delSet = acciones.filter(a => Number(a.set_numero) === set);
    const local = vistaLocal(acciones);
    const nombreLocal = escapeHtml(nombreEquipo('local'));
    const nombreRival = escapeHtml(nombreEquipo('rival'));

    if (moduloVisible('puntos')) {
        const rallies = resumirRallies(delSet).filter(r => r.cerrado && r.ganador && r.marcador);
        pintarModulo('puntos', rallies.length
            ? `<div class="mod-puntos">${rallies.map(r => `<span class="mod-punto ${r.ganador}" title="${r.ganador === 'local' ? nombreLocal : nombreRival}">${r.marcador.local}-${r.marcador.rival}</span>`).join('')}</div>`
            : `<p class="modulo-vacio">Aún no hay puntos en el Set ${set}.</p>`);
    }

    if (moduloVisible('resumenSet')) {
        const rallies = resumirRallies(vistaLocal(delSet));
        const res = resumenSet(rallies);
        const so = rallies.filter(r => r.cerrado && r.saqueInicio === 'rival');
        const bp = rallies.filter(r => r.cerrado && r.saqueInicio === 'local');
        const tm = (eq) => delSet.filter(a => a.tipo_accion === 'tiempo_muerto' && (eq === 'local' ? /local/i : /rival/i).test(a.subtipo || '')).length;
        const cambios = delSet.filter(a => a.tipo_accion === 'cambio').length;
        const fila = (k, v) => `<div class="mod-kv"><span>${k}</span><strong>${v}</strong></div>`;
        pintarModulo('resumenSet', `<div class="mod-kvs">
            ${fila(`Set ${set}`, `${scoutingState.marcadorLocal} - ${scoutingState.marcadorRival}`)}
            ${fila('Side-out', `${pctTexto(so.filter(r => r.ganador === 'local').length, so.length)} <small>(${so.filter(r => r.ganador === 'local').length}/${so.length})</small>`)}
            ${fila('Break-point', `${pctTexto(bp.filter(r => r.ganador === 'local').length, bp.length)} <small>(${bp.filter(r => r.ganador === 'local').length}/${bp.length})</small>`)}
            ${fila('Mejor racha', `${nombreLocal} ${res.rachaLocal} · ${nombreRival} ${res.rachaRival}`)}
            ${fila('Mayor ventaja', `${nombreLocal} +${res.ventajaLocal} · ${nombreRival} +${res.ventajaRival}`)}
            ${fila('Tiempos muertos', `${nombreLocal} ${tm('local')} · ${nombreRival} ${tm('rival')}`)}
            ${fila('Cambios', cambios)}
        </div>`);
    }

    if (moduloVisible('rotaciones')) {
        const filas = rendimientoPorRotacion(resumirRallies(local));
        const actual = getRotacionEfectiva();
        pintarModulo('rotaciones', `<table class="data-table mod-tabla"><thead><tr><th>Rot.</th><th>Side-out</th><th>Break-point</th><th>Total</th></tr></thead><tbody>
            ${filas.map(f => {
                const g = f.recibiendo.ganados + f.sacando.ganados; const t = f.recibiendo.total + f.sacando.total;
                return `<tr class="${f.rot === actual ? 'fila-actual' : ''}"><td><strong>R${f.rot}</strong></td>
                    <td>${pctTexto(f.recibiendo.ganados, f.recibiendo.total)} <small>(${f.recibiendo.ganados}/${f.recibiendo.total})</small></td>
                    <td>${pctTexto(f.sacando.ganados, f.sacando.total)} <small>(${f.sacando.ganados}/${f.sacando.total})</small></td>
                    <td>${g}-${t - g}</td></tr>`;
            }).join('')}</tbody></table><p class="modulo-nota">Todo el partido. Resaltada la rotación actual.</p>`);
    }

    if (moduloVisible('reparto')) {
        const reparto = (equipo, titulo) => {
            const ataques = delSet.filter(a => a.tipo_accion === 'ataque' && (a.equipo === 'rival') === (equipo === 'rival'));
            if (!ataques.length) return `<p class="modulo-vacio">${titulo}: sin ataques en este set.</p>`;
            const por = {};
            ataques.forEach(a => {
                const p = por[a.dorsal] || (por[a.dorsal] = { total: 0, puntos: 0, fallos: 0 });
                p.total++;
                if (a.resultado === '#') p.puntos++;
                if (['=', '/'].includes(a.resultado)) p.fallos++;
            });
            return `<div class="mod-subtitulo">${titulo} · ${ataques.length} ataques</div>${Object.entries(por).sort((x, y) => y[1].total - x[1].total).map(([d, p]) => `
                <div class="mod-barra-fila"><span>${equipo === 'rival' ? '*' : '#'}${d}</span>
                    <div class="mod-barra"><div style="width:${Math.round((p.total / ataques.length) * 100)}%" class="${equipo}"></div></div>
                    <span>${pctTexto(p.total, ataques.length)} · ${p.puntos}${icono('ok')} ${p.fallos}${icono('cerrar')}</span></div>`).join('')}`;
        };
        pintarModulo('reparto', reparto('local', nombreLocal) + (esDosEquipos() ? reparto('rival', nombreRival) : ''));
    }

    if (moduloVisible('mapaZonas')) {
        const elMapa = document.getElementById('mod-mapaZonas');
        const firmaZonas = local.reduce((acc, a) => {
            const o = Number(a.zona_origen) || 0;
            const d = Number(a.zona_destino) || 0;
            const c = Number(a.cono_destino) || 0;
            const s = a.subzona_destino || '';
            return (o || d || c || s) ? `${acc}|${a.id}:${o}-${d}${s}-${c}` : acc;
        }, '');
        const firma = `${local.length}_${local[local.length - 1]?.id || 0}_${firmaZonas}`;
        if (elMapa && elMapa.dataset.firma !== firma) {
            elMapa.dataset.firma = firma;
            montarPanelMapasZonas(elMapa, local, scoutingState.roster, { compacto: true, idSufijo: 'vivo' });
        }
    }

    if (moduloVisible('iaAtaques') && iaController) {
        iaController.renderPanel({ preservarFoco: true });
    }

    if (moduloVisible('estadisticasRival') && esDosEquipos()) {
        pintarModulo('estadisticasRival', `<div class="live-stats live-stats-rival">${tablaStatsVivo('live-stats-rival-tbody')}</div>`);
        const tbody = document.getElementById('live-stats-rival-tbody');
        if (tbody) tbody.innerHTML = filasStatsVivo(vistaRival(acciones), scoutingState.rosterRival, { soloConAcciones: true });
    }

    if (moduloVisible('ultimas')) {
        const ultimas = acciones.filter(a => a.tipo_accion !== 'fin_set').slice(-8).reverse();
        pintarModulo('ultimas', ultimas.length ? ultimas.map(a => `
            <div class="mod-ultima ${a.equipo === 'rival' ? 'rival' : ''}">
                <span class="mod-ultima-t">${minutoDe(a)}</span>
                <strong>${a.dorsal ? `${a.equipo === 'rival' ? '*' : '#'}${a.dorsal}` : ''}</strong>
                <span>${TIPOS_ACCION_PISTA[a.tipo_accion]?.label || a.tipo_accion}${a.subtipo ? ` · ${escapeHtml(subtipoVisible(a.subtipo))}` : ''}</span>
                <span class="mod-ultima-res">${a.resultado || ''}</span>
            </div>`).join('') : '<p class="modulo-vacio">Sin acciones todavía.</p>');
    }

    if (moduloVisible('atajos')) {
        const k = (id) => escapeHtml(({ ' ': 'Espacio', Shift: 'Shift', Tab: 'Tab', ArrowRight: '→', ArrowLeft: '←', ArrowUp: '↑', ArrowDown: '↓', MouseBack: 'Ratón atrás', MouseForward: 'Ratón adelante' }[keyFor('pista', id)] || keyFor('pista', id) || '—'));
        const filas = [
            [`Vídeo ${icono('reproducir')}/${icono('pausa')}`, esModoComplejo() ? k('complex-video-play') : k('video-play')], ['Vídeo a 3×', k('video-speed-3x')],
            ['Avanzar / retroceder', esModoComplejo() ? `${k('complex-video-forward')} / ${k('complex-video-backward')}` : `${k('video-forward')} / ${k('video-backward')}`], ['Silbato anterior / siguiente', `${k('whistle-previous')} / ${k('whistle-next')}`],
            ['Tiempo muerto', k('timeout')], ['Ajustes', k('open-settings')],
            ['Líberos (cuál juega / rece-defensa)', 'Ctrl+L'], ['Modo toma (pantalla completa)', 'Alt+Intro'], ['Barras de las ventanas (en modo toma)', 'Alt']
        ].concat(esModoCodigos()
            ? [...(esDosEquipos() ? [[`Equipo rival (${getPrefs().sistemaCodigos === 'datavolley' ? 'a' : '*'})`, k('complex-rival')]] : []),
                ['Resultados (# + ! - / =)', `${k('complex-perfect')} ${k('complex-positive')} ${k('complex-exclamative')} ${k('complex-negative')} ${k('complex-slash')} ${k('complex-error')}`],
                ['Mover cursor en código', '← / →'], ['Enviar punto', 'Intro']]
            : [['Punto / error', `${k('result-point')} / ${k('result-error')}`], ['Deshacer', k('undo')]]);
        pintarModulo('atajos', `<div class="mod-kvs">${filas.map(([n, v]) => `<div class="mod-kv"><span>${n}</span><kbd>${v}</kbd></div>`).join('')}</div>
            <p class="modulo-nota">Se cambian en Ajustes → Atajos de teclado.</p>`);
    }
}

// ---- Modo complejo (códigos estilo DataVolley) ----
// Cada punto se escribe en una caja de texto (24Sj.*21R#) y se envía con Intro. Debajo de la caja
// se ven los códigos ya leídos como fichas. Las acciones del rival se guardan con equipo = 'rival'.

const nombreEquipo = (e) => (e === 'rival' ? (scoutingState.partido.rival_nombre || 'Rival') : (scoutingState.partido.equipo_nombre || 'Local'));
const ABREV_ROL = { colocador: 'C', opuesto: 'O', receptor: 'R', central: 'Ce' };

function datosRivalSet(set = scoutingState.setActual) {
    return scoutingState.rotacionesRival?.[set] || null;
}

function girosRivalActuales() {
    return girosRivalEnSet((scoutingState.acciones || []).filter(a => Number(a.set_numero) === Number(scoutingState.setActual)));
}

function lineupRivalActual() {
    const datos = datosRivalSet();
    return datos ? lineupTrasGiros(datos.inicial, girosRivalActuales()) : {};
}

function rotacionRivalActual() {
    const datos = datosRivalSet();
    return datos ? rotacionDeColocador(lineupRivalActual(), datos.colocador) : null;
}

function posicionRivalDeDorsal(dorsal) {
    const lineup = lineupRivalActual();
    const p = Object.keys(lineup).find(pos => Number(lineup[pos]) === Number(dorsal));
    return p ? Number(p) : null;
}

// ---- Líberos del rival (modo complejo) ----
// Igual que los nuestros: uno fijo o uno de recepción (saca el otro) y otro de defensa (sacan ellos).
// Se guarda por partido en localStorage.
const claveLiberosRival = () => `pista-liberos-rival-${scoutingState.partidoId}`;

function getCfgLiberosRival() {
    try { return JSON.parse(localStorage.getItem(claveLiberosRival()) || '{}'); } catch { return {}; }
}

function setCfgLiberosRival(cfg) {
    try { localStorage.setItem(claveLiberosRival(), JSON.stringify(cfg)); } catch { /* sin almacenamiento */ }
}

const liberosRivalSet = () => (datosRivalSet()?.liberos || []).filter(l => l !== null && l !== '' && l !== undefined).map(Number);

function liberoRivalEnJuego() {
    const liberos = liberosRivalSet();
    if (!liberos.length) return null;
    const cfg = getCfgLiberosRival();
    const valido = (d) => d != null && liberos.includes(Number(d));
    if (valido(cfg.recepcion) && valido(cfg.defensa)) {
        return Number(scoutingState.equipoAlSaque === 'rival' ? cfg.defensa : cfg.recepcion);
    }
    return valido(cfg.activo) ? Number(cfg.activo) : liberos[0];
}

// Ctrl+L: qué líbero juega en cada equipo, o uno en recepción y otro en defensa.
function abrirSelectorLiberos() {
    if (document.getElementById('selector-liberos')) return;
    const overlay = document.createElement('div');
    overlay.id = 'selector-liberos';
    overlay.className = 'aviso-fin-set';
    let opciones = [];

    const opcionesDe = (equipo, liberos) => {
        const lista = liberos.map(d => ({ equipo, tipo: 'activo', d, texto: `Juega ${equipo === 'rival' ? '*' : '#'}${d}` }));
        if (liberos.length >= 2) {
            const [a, b] = liberos;
            const pre = equipo === 'rival' ? '*' : '#';
            lista.push({ equipo, tipo: 'reparto', rec: a, def: b, texto: `${pre}${a} recepción · ${pre}${b} defensa` });
            lista.push({ equipo, tipo: 'reparto', rec: b, def: a, texto: `${pre}${b} recepción · ${pre}${a} defensa` });
        }
        return lista;
    };
    const elegida = (o) => {
        if (o.equipo === 'local') {
            const s2 = scoutingState;
            if (o.tipo === 'activo') return s2.liberoRecepcion == null && s2.liberoDefensa == null && Number(getLiberoActivo()) === o.d;
            return Number(s2.liberoRecepcion) === o.rec && Number(s2.liberoDefensa) === o.def;
        }
        const cfg = getCfgLiberosRival();
        if (o.tipo === 'activo') return cfg.recepcion == null && Number(liberoRivalEnJuego()) === o.d;
        return Number(cfg.recepcion) === o.rec && Number(cfg.defensa) === o.def;
    };
    const aplicar = (o) => {
        if (o.equipo === 'local') {
            if (o.tipo === 'activo') { scoutingState.liberoActivo = o.d; scoutingState.liberoRecepcion = null; scoutingState.liberoDefensa = null; }
            else { scoutingState.liberoRecepcion = o.rec; scoutingState.liberoDefensa = o.def; }
            scoutingState.liberoSaqueAplicado = null; // se reaplica según quién saca ahora
            guardarLiberos();
        } else {
            setCfgLiberosRival(o.tipo === 'activo' ? { activo: o.d } : { recepcion: o.rec, defensa: o.def });
        }
        updateUI();
        pintar();
    };
    const seccion = (equipo, liberos, aviso) => {
        const titulo = `<div class="selector-liberos-equipo ${equipo}">${escapeHtml(nombreEquipo(equipo))}</div>`;
        if (!liberos.length) return `${titulo}<p class="modulo-vacio">${aviso}</p>`;
        return titulo + opcionesDe(equipo, liberos).map(o => {
            opciones.push(o);
            return `<button class="btn ${elegida(o) ? 'btn-primary' : 'btn-secondary'} selector-liberos-op" data-op="${opciones.length - 1}"><b>${opciones.length}</b> ${o.texto}</button>`;
        }).join('');
    };
    const pintar = () => {
        opciones = [];
        overlay.innerHTML = `<div class="card aviso-fin-set-tarjeta selector-liberos">
            <h3>${icono('jugador', 18)} Líberos</h3>
            ${seccion('local', getLiberosRoster().map(j => Number(j.dorsal)), 'No hay líberos en la plantilla.')}
            ${esDosEquipos() ? seccion('rival', liberosRivalSet(), `Sin líberos: añádelos en «Rival».`) : ''}
            <p class="modulo-nota">Número = elegir · Intro o Esc = cerrar. «Recepción» juega cuando saca el otro equipo y «defensa» cuando sacan ellos.</p>
        </div>`;
    };
    const cerrar = () => {
        document.removeEventListener('keydown', teclas, true);
        overlay.remove();
        scoutingState.wizardModalAbierto = false;
        setTimeout(() => document.getElementById('codigos-input')?.focus(), 0);
    };
    const teclas = (e) => {
        if (e.key === 'Escape' || e.key === 'Enter' || (e.ctrlKey && e.key.toLowerCase() === 'l')) {
            e.preventDefault(); e.stopPropagation(); cerrar(); return;
        }
        const n = Number(e.key);
        if (Number.isInteger(n) && opciones[n - 1]) { e.preventDefault(); e.stopPropagation(); aplicar(opciones[n - 1]); }
    };
    overlay.addEventListener('click', (e) => {
        const b = e.target.closest('[data-op]');
        if (b) aplicar(opciones[Number(b.dataset.op)]);
        else if (e.target === overlay) cerrar();
    });
    pintar();
    document.addEventListener('keydown', teclas, true);
    scoutingState.wizardModalAbierto = true;
    document.body.appendChild(overlay);
}

function textoLiberoLocal() {
    if (!getLiberosRoster().length) return '';
    const activo = getLiberoActivo();
    const reparto = scoutingState.liberoRecepcion != null && scoutingState.liberoDefensa != null;
    return `L #${activo}${reparto ? (scoutingState.equipoAlSaque === 'local' ? ' (def.)' : ' (rec.)') : ''}`;
}

function textoRotacionRival() {
    const libero = liberoRivalEnJuego();
    const cfg = getCfgLiberosRival();
    const reparto = cfg.recepcion != null && cfg.defensa != null;
    return `Rival R${rotacionRivalActual() ?? '?'}${libero != null ? ` · L *${libero}${reparto ? (scoutingState.equipoAlSaque === 'rival' ? ' (def.)' : ' (rec.)') : ''}` : ''}`;
}

function renderRivalCourtContenido() {
    const datos = datosRivalSet();
    if (!datos) return `<p class="campo-sin-rival">Rotación del rival sin fijar · pulsa «Rival»</p>`;
    const lineup = lineupRivalActual();
    const roles = rolesEnPista(lineup, datos.colocador);
    const saca = scoutingState.equipoAlSaque === 'rival';
    const circulo = (p) => `
        <div class="campo-jugador rival ${p === 1 && saca ? 'sacando' : ''}" title="P${p}${roles[p] ? ' · ' + roles[p] : ''}">
            <span class="campo-pos">P${p}${p === 1 && saca ? ` ${icono('balon')}` : ''}</span>
            <strong>${lineup[p] !== undefined ? '*' + lineup[p] : '—'}</strong>
            <span class="campo-rol">${ABREV_ROL[roles[p]] || ''}</span>
        </div>`;
    return `
        <div class="campo-fila">${[1, 6, 5].map(circulo).join('')}</div>
        <div class="campo-linea3"></div>
        <div class="campo-fila">${[2, 3, 4].map(circulo).join('')}</div>`;
}

function dorsalColocadorLocal() {
    const info = getColocadorInfoLocal();
    if (info.dorsal != null) return Number(info.dorsal);
    const delRoster = scoutingState.roster.find(r => r?.posicion && r.posicion.trim().toLowerCase() === 'colocador');
    return delRoster ? Number(delRoster.dorsal) : 0;
}

function origenesAtaqueEnPista() {
    const origenes = { local: {}, rival: {} };
    const esZaguero = (pos) => pos === 1 || pos === 5 || pos === 6;

    const lineupLocal = lineupLocalActual();
    const colLocal = dorsalColocadorLocal();
    const rolesLocal = colLocal ? rolesEnPista(lineupLocal, colLocal) : {};
    const rolesForzados = scoutingState.rolesPorSet?.[scoutingState.setActual] || {};
    for (let pos = 1; pos <= 6; pos++) {
        const d = lineupLocal[pos];
        if (!d) continue;
        const rol = rolesForzados[d] || rolesLocal[pos] || scoutingState.roster.find(j => Number(j.dorsal) === d)?.posicion || '';
        const z = zonaOrigenAtaquePorRol(rol, esZaguero(pos));
        if (z) origenes.local[d] = z;
    }
    scoutingState.roster.forEach(j => {
        const d = Number(j.dorsal);
        if (d && !origenes.local[d]) {
            const z = zonaOrigenAtaquePorRol(j.posicion, false);
            if (z) origenes.local[d] = z;
        }
    });

    const datosRival = datosRivalSet();
    if (datosRival) {
        const lineupRival = lineupRivalActual();
        const rolesRival = rolesEnPista(lineupRival, datosRival.colocador);
        for (let pos = 1; pos <= 6; pos++) {
            const d = lineupRival[pos];
            if (!d) continue;
            const rol = rolesRival[pos] || scoutingState.rosterRival.find(j => Number(j.dorsal) === d)?.posicion || '';
            const z = zonaOrigenAtaquePorRol(rol, esZaguero(pos));
            if (z) origenes.rival[d] = z;
        }
    }
    return origenes;
}

function opcionesCodigosActuales() {
    const prefs = getPrefs();
    const esDV = prefs.sistemaCodigos === 'datavolley';
    return {
        sistema: esDV ? 'datavolley' : 'volleystats',
        modo: modoDiseno(),
        direccionAtaque: prefs.direccionAtaqueDV === 'conos' ? 'conos' : 'zonas',
        porDefecto: esDV ? (prefs.subtiposPorDefectoDV || {}) : (prefs.subtiposPorDefecto || {}),
        colocadores: { local: dorsalColocadorLocal(), rival: Number(datosRivalSet()?.colocador) || 0 },
        origenesAtaque: origenesAtaqueEnPista(),
        llamadasColocador: prefs.llamadasColocadorDV || null,
        combinacionesAtaque: prefs.combinacionesAtaqueDV || null
    };
}

function placeholderCodigos() {
    const { sistema, modo } = opcionesCodigosActuales();
    if (sistema === 'datavolley') {
        return modo === 'avanzado'
            ? '10R#6B 3EK1 4V5#5A   →   Intro envía el punto'
            : 'a4SQ1.8#6B 3EK1 10V5#5A   →   Intro envía el punto';
    }
    return modo === 'avanzado'
        ? '10R#6B 3C 9Ad#45A   →   Intro envía el punto'
        : '24Sj1.*21R#5B   →   Intro envía el punto';
}

function renderPanelComplejo() {
    const { sistema, modo } = opcionesCodigosActuales();
    const etiquetaSis = sistema === 'datavolley' ? 'DataVolley 4' : 'VolleyStats';
    return `
        <div class="codigos-box">
            <div class="codigos-box-cabecera">
                <span>Códigos (<b>${etiquetaSis}${modo === 'avanzado' ? ' · 1 equipo' : ''}</b>)${modo === 'avanzado' ? '' : ' · siguiente: <strong id="codigos-siguiente"></strong>'}</span>
                <span id="codigos-ganador" class="codigos-ganador"></span>
            </div>
            <input id="codigos-input" class="codigos-input" type="text" autocomplete="off" spellcheck="false" placeholder="${placeholderCodigos()}">
            <div id="codigos-chips" class="codigos-chips"></div>
        </div>`;
}

function renderAyudaCodigos() {
    const tecla = (id) => ({ ' ': 'Espacio', Shift: 'Shift', Tab: 'Tab' }[keyFor('pista', id)] || keyFor('pista', id) || '—');
    const { sistema, modo } = opcionesCodigosActuales();
    const botonGuia = `<button type="button" class="btn btn-sm btn-secondary" data-abrir-guia-codigos style="padding:1px 8px;font-size:11px">${icono('libro')} Guía completa</button>`;
    if (sistema === 'datavolley') {
        return `
            <div class="codigos-ayuda">
                ${modo === 'complejo' ? `<span><b>.</b> compound al otro equipo (<code>S.</code>→R, <code>A.</code>→D)</span><span><b>a</b> equipo rival · <b>*</b> local</span><span><b>${escapeHtml(tecla('complex-rival'))}</b> alterna equipo</span>` : '<span><b>Espacio</b> separa acciones</span><span><b>*p</b> / <b>p</b> punto nuestro · <b>ap</b> punto rival</span>'}
                <span><b>${escapeHtml(tecla('complex-perfect'))}</b> resultado #</span><span><b>${escapeHtml(tecla('complex-error'))}</b> error (=)</span>
                <span><b>S</b> saque P1 · <b>Intro</b> envía</span><span><b>${escapeHtml(tecla('complex-video-play'))}</b> ${icono('reproducir')}/${icono('pausa')} · <b>${escapeHtml(tecla('video-speed-3x'))}</b> 3×</span>
                <span>Skills: <b>S</b> <b>R</b> <b>E</b> <b>A</b> <b>B</b> <b>D</b> <b>F</b> · Comb: <b>V5</b> <b>V6</b> <b>VP</b> <b>X5</b> <b>X1</b> <b>X2</b> <b>X7</b> <b>CF</b> <b>PP</b> · Zonas: <b>1-9</b> + <b>A-D</b></span>
                ${botonGuia}
            </div>`;
    }
    return `
        <div class="codigos-ayuda">
            ${modo === 'complejo' ? `<span><b>.</b> siguiente del otro equipo</span><span><b>${escapeHtml(tecla('complex-rival'))}</b> cambia de equipo (*)</span>` : '<span><b>p</b> punto nuestro · <b>*p</b> punto rival</span>'}
            <span><b>Espacio</b> mismo equipo</span><span><b>${escapeHtml(tecla('complex-perfect'))}</b> resultado #</span><span><b>${escapeHtml(tecla('complex-error'))}</b> error (=)</span>
            <span><b>S</b> al empezar: saque P1</span><span><b>Intro</b> envía el punto</span>
            <span><b>${escapeHtml(tecla('complex-video-play'))}</b> vídeo ${icono('reproducir')}/${icono('pausa')}</span><span><b>${escapeHtml(tecla('video-speed-3x'))}</b> vídeo a 3×</span><span><b>${escapeHtml(keyFor('pista', 'timeout') || 't')}</b> tiempo muerto</span>
            <span>Acciones: <b>S</b> · <b>R</b> · <b>C</b> · <b>A</b> · <b>B</b> · <b>D</b> · <b>F</b> · Zonas: <b>1-9</b> + <b>A-D</b></span>
            ${botonGuia}
        </div>`;
}

function setupPanelComplejo() {
    const input = document.getElementById('codigos-input');
    if (!input) return;
    input.addEventListener('keydown', (e) => manejarTeclaCodigo(e, false));
    input.addEventListener('keyup', (e) => {
        if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) actualizarCodigos();
        // Shift solo (sin otra tecla entre medias) escribe el resultado #
        if (e.key !== 'Shift' || keyFor('pista', 'complex-perfect') !== 'Shift' || !scoutingState.shiftSolo) return;
        scoutingState.shiftSolo = false;
        insertarEnCodigo('#');
    });
    input.addEventListener('input', actualizarCodigos);
    input.addEventListener('click', actualizarCodigos);
    actualizarCodigos();
    setTimeout(() => input.focus(), 0);
}

function insertarEnCodigo(texto) {
    const input = document.getElementById('codigos-input');
    if (!input) return;
    const ini = input.selectionStart ?? input.value.length;
    const fin = input.selectionEnd ?? ini;
    input.setRangeText(texto, ini, fin, 'end');
    input.dispatchEvent(new Event('input'));
}

function renderChipCodigo(c, enCurso, cierra) {
    if (!c.valido) {
        return enCurso
            ? `<span class="codigo-chip en-curso">${escapeHtml(c.texto)}…</span>`
            : `<span class="codigo-chip invalido" title="${escapeHtml(c.error)}">${escapeHtml(c.texto)} ${icono('aviso')} ${escapeHtml(c.error)}</span>`;
    }
    if (c.punto) return `<span class="codigo-chip ${c.punto} cierra">Punto ${escapeHtml(nombreEquipo(c.punto))}</span>`;
    const clase = RESULTADOS_PISTA[c.resultado]?.class || '';
    const marcaRival = c.sistema === 'datavolley' ? 'a' : '*';
    const zona = etiquetaZona(c);
    return `<span class="codigo-chip ${c.equipo} res-${clase} ${enCurso ? 'en-curso' : ''} ${cierra ? 'cierra' : ''}">
        <strong>${c.equipo === 'rival' ? marcaRival : ''}${c.dorsal}</strong>
        <span>${TIPOS_ACCION_PISTA[c.tipo]?.abbr || c.tipo}${c.subtipo ? ` · ${escapeHtml(c.subtipo)}` : ''}</span>
        ${zona ? `<code style="color:#38bdf8;font-size:11px">${escapeHtml(zona)}</code>` : ''}
        <span class="codigo-res ${c.deducido ? 'deducido' : ''}" title="${c.deducido ? 'Resultado deducido' : 'Resultado'}">${c.resultado}</span>
    </span>`;
}

function actualizarCodigos() {
    const input = document.getElementById('codigos-input');
    const chips = document.getElementById('codigos-chips');
    if (!input || !chips) return;
    const { piezas } = trocearCodigos(input.value);
    const tiempos = scoutingState.tiemposCodigos;
    const textos = scoutingState.textosCodigos;
    const ahora = getVideoTimestamp();
    piezas.forEach((p, i) => {
        if (!tiempos[i]) tiempos[i] = { inicio: ahora, fin: ahora };
        else if (p.texto !== textos[i] && !tiempos[i].fijo) tiempos[i].fin = ahora;
    });
    tiempos.length = piezas.length;
    scoutingState.textosCodigos = piezas.map(p => p.texto);

    const cfg = opcionesCodigosActuales();
    const abierto = input.value !== '' && !/[.\s]$/.test(input.value);
    const punto = analizarPunto(input.value, cfg);
    chips.innerHTML = punto.codigos.map((c, i) => renderChipCodigo(c, abierto && i === punto.codigos.length - 1, i === punto.cierre)).join('')
        || '<span class="codigos-vacio">Las acciones del punto aparecerán aquí</span>';

    const ganador = document.getElementById('codigos-ganador');
    if (ganador) ganador.textContent = punto.ganador ? `Punto para ${nombreEquipo(punto.ganador)}` : (punto.codigos.length ? 'Punto sin cerrar' : '');
    const estado = estadoEscritura(input.value.slice(0, input.selectionStart ?? input.value.length), cfg);
    const siguiente = document.getElementById('codigos-siguiente');
    if (siguiente) {
        const eq = estado.enCurso ? estado.equipo : (scoutingState.equipoForzado || estado.equipo);
        siguiente.textContent = nombreEquipo(eq);
        siguiente.className = eq === 'rival' ? 'texto-rival' : 'texto-local';
    }
}

// Dorsal de la tecla de posición (1-7) para el equipo del código que se escribe.
function dorsalParaTecla(n, equipo) {
    if (equipo === 'local') return findDorsalByPositionKey(n);
    const datos = datosRivalSet();
    if (!datos) return null;
    return dorsalPorTecla(n, {
        lineup: lineupRivalActual(), colocador: datos.colocador,
        liberos: liberoRivalEnJuego() != null ? [liberoRivalEnJuego()] : [], sacando: scoutingState.equipoAlSaque === 'rival'
    });
}

// Quien está en P1 del equipo indicado (el que saca).
function dorsalSacador(equipo) {
    if (equipo === 'rival') return lineupRivalActual()[1] ?? null;
    const lineup = scoutingState.rotacionesIniciales?.[scoutingState.setActual] || {};
    const dorsal = Number(lineup[slotEnPosicion(1, scoutingState.rotacionActual)]);
    return Number.isFinite(dorsal) ? dorsal : null;
}

function alternarEquipoCodigo() {
    if (!esDosEquipos()) {
        showToast('Modo avanzado (1 equipo): solo se codifican acciones propias (usa p / ap o *p para punto rival)', 'info');
        return;
    }
    const input = document.getElementById('codigos-input');
    if (!input) return;
    const cfg = opcionesCodigosActuales();
    const prefRival = cfg.sistema === 'datavolley' ? 'a' : '*';
    const pos = input.selectionStart ?? input.value.length;
    const estado = estadoEscritura(input.value.slice(0, pos), cfg);
    if (!estado.enCurso) {
        scoutingState.equipoForzado = (scoutingState.equipoForzado || estado.equipo) === 'rival' ? 'local' : 'rival';
        actualizarCodigos();
        return;
    }
    const inicio = pos - estado.enCurso.length;
    const quitar = cfg.sistema === 'datavolley' ? /^a/i.test(estado.enCurso) : estado.enCurso.startsWith('*');
    input.setRangeText(quitar ? '' : prefRival, inicio, quitar ? inicio + 1 : inicio, 'preserve');
    input.selectionStart = input.selectionEnd = pos + (quitar ? -1 : 1);
    input.dispatchEvent(new Event('input'));
}

const RESULTADO_DE_ATAJO = { resultPunto: '#', resultError: '=', resultBloqueado: '/', resultPositiva: '+', resultNegativa: '!', resultPobre: '-' };

// Traduce las teclas (atajos de acción, subtipo, posición y resultado) a texto de código.
function manejarTeclaCodigo(e, desdeFuera) {
    const input = document.getElementById('codigos-input');
    if (!input) return;
    if (document.activeElement !== input) input.focus();
    const key = e.key;
    if (key === 'Shift') {
        if (!e.repeat) scoutingState.shiftSolo = true;
        return;
    }
    scoutingState.shiftSolo = false;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        deshacerUltimaJugada();
        return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const es = (id) => keyFor('pista', id) === key;

    const cfg = opcionesCodigosActuales();
    const esDV = cfg.sistema === 'datavolley';
    const estado = estadoEscritura(input.value.slice(0, input.selectionStart ?? input.value.length), cfg);

    if (key === 'Enter') { e.preventDefault(); enviarPuntoComplejo(); return; }
    if (key === 'Escape') { e.preventDefault(); input.blur(); return; }
    // En DataVolley «p» dentro de un código se usa para VP, XP, PP, PR, KP, ap, *p o golpe P;
    // solo activa el vídeo a 3× cuando no se está a mitad de un código.
    if (es('video-speed-3x') && !(esDV && estado.enCurso)) { e.preventDefault(); return; }
    if (es('complex-video-play')) { e.preventDefault(); toggleVideoPlayPause(); return; }
    if (es('complex-video-forward')) { e.preventDefault(); seekVideo(getPrefs().videoSeekSeconds || 5); return; }
    if (es('complex-video-backward')) { e.preventDefault(); seekVideo(-(getPrefs().videoSeekSeconds || 5)); return; }
    if (es('complex-perfect')) { e.preventDefault(); insertarEnCodigo('#'); return; }
    if (es('complex-positive')) { e.preventDefault(); insertarEnCodigo('+'); return; }
    if (es('complex-exclamative')) { e.preventDefault(); insertarEnCodigo('!'); return; }
    if (es('complex-negative')) { e.preventDefault(); insertarEnCodigo('-'); return; }
    if (es('complex-slash')) { e.preventDefault(); insertarEnCodigo('/'); return; }
    if (es('complex-error')) { e.preventDefault(); insertarEnCodigo('='); return; }
    if (es('complex-rival')) { e.preventDefault(); alternarEquipoCodigo(); return; }

    const modoPosiciones = getPrefs().playerSelectMode === 'posiciones';
    const esDigito = /^\d$/.test(key);
    const shortcut = actionForKey('pista', key);
    if (!estado.enCurso && (shortcut?.action === 'whistlePrevious' || shortcut?.action === 'whistleNext') && !(esDigito && !modoPosiciones)) {
        e.preventDefault();
        irASilbato(shortcut.action === 'whistleNext' ? 1 : -1);
        return;
    }

    const equipo = !esDosEquipos() ? 'local' : (estado.enCurso ? estado.equipo : (scoutingState.equipoForzado || estado.equipo));
    const prefRival = esDV ? 'a' : '*';
    const necesitaPrefijoRival = esDosEquipos() && equipo === 'rival'
        && !(esDV ? (estado.separador === '.' || /^a/i.test(estado.enCurso)) : estado.enCurso.startsWith('*'));
    const prefijo = necesitaPrefijoRival ? prefRival : '';

    // Tiempo muerto: su tecla al empezar un código (salvo 'a' en DataVolley)
    if (estado.fase === 'inicio' && !estado.enCurso && shortcut?.action === 'registerTimeout' && !(esDV && /^a$/i.test(key))) {
        e.preventDefault();
        registrarTiempoMuerto().then(() => input.focus());
        return;
    }
    // S al empezar un código: saque del equipo que tiene el saque, con el dorsal que está en P1
    const esSaque = shortcut?.action === 'selectAction' ? shortcut.value === 'saque' : /^s$/i.test(key);
    if (estado.fase === 'inicio' && !estado.enCurso && esSaque) {
        e.preventDefault();
        const saca = !esDosEquipos() ? 'local' : (scoutingState.equipoForzado || scoutingState.equipoAlSaque || 'local');
        scoutingState.equipoForzado = null;
        const dorsal = dorsalSacador(saca);
        if (dorsal === null) {
            showToast(`No se sabe quién está en P1 de ${nombreEquipo(saca)}. Revisa su rotación o escribe el dorsal.`, 'warning');
            return;
        }
        insertarEnCodigo(`${saca === 'rival' ? prefRival : ''}${dorsal}S`);
        return;
    }
    // Shift+P al inicio: punto sin acción
    if (estado.fase === 'inicio' && key === 'P') {
        e.preventDefault();
        const forzadoRival = scoutingState.equipoForzado === 'rival';
        scoutingState.equipoForzado = null;
        if (esDV) insertarEnCodigo(forzadoRival ? 'ap' : '*p');
        else insertarEnCodigo(`${forzadoRival ? '*' : ''}p`);
        return;
    }
    if ((estado.fase === 'inicio' || estado.fase === 'prefijo') && esDigito && !/\d/.test(estado.enCurso)) {
        e.preventDefault();
        scoutingState.equipoForzado = null;
        const n = Number(key);
        const eqEfectivo = estado.fase === 'prefijo' ? estado.equipo : equipo;
        const pre = estado.fase === 'prefijo' ? '' : prefijo;
        if (modoPosiciones && n >= 1 && n <= 7) {
            const dorsal = dorsalParaTecla(n, eqEfectivo);
            if (dorsal === null || dorsal === undefined) {
                showToast(`No se encuentra al jugador de la tecla ${n} (${nombreEquipo(eqEfectivo)}). Revisa la rotación y el colocador.`, 'warning');
                return;
            }
            insertarEnCodigo(pre + dorsal);
        } else {
            insertarEnCodigo(pre + key);
        }
        return;
    }

    if (esDV) {
        if (estado.enCurso && key !== 'Backspace') {
            const res = !['#', '+', '!', '/', '-', '='].includes(key) ? RESULTADO_DE_ATAJO[shortcut?.action] : null;
            if (res && !/^[a-z]$/i.test(key)) { e.preventDefault(); insertarEnCodigo(res); return; }
        }
        if (key === '.' || key === ' ') scoutingState.equipoForzado = null;
        if (desdeFuera && key.length === 1) {
            e.preventDefault();
            insertarEnCodigo(key);
        }
        return;
    }

    if (estado.fase === 'dorsal' && key.length === 1 && !esDigito) {
        e.preventDefault();
        const tipo = shortcut?.action === 'selectAction' && TIPO_LETRA[shortcut.value] ? shortcut.value : LETRA_TIPO[key.toUpperCase()];
        if (tipo) insertarEnCodigo(TIPO_LETRA[tipo]);
        else showToast(`La tecla «${key}» no es una acción (S R C A B D F)`, 'warning');
        return;
    }
    if (estado.fase === 'accion' || estado.fase === 'subtipo') {
        if (estado.fase === 'accion' && key.length === 1 && !esDigito) {
            const sub = subtypeForKey('pista', estado.tipo, key) || subtypeForKey('pista', estado.tipo, key.toLowerCase());
            if (sub) { e.preventDefault(); insertarEnCodigo(sub.key); return; }
        }
        const res = key !== 'Backspace' && !esDigito && !/^[a-d~^]$/i.test(key) ? RESULTADO_DE_ATAJO[shortcut?.action] : null;
        if (res) { e.preventDefault(); insertarEnCodigo(res); return; }
    }
    if (key === '.' || key === ' ') scoutingState.equipoForzado = null;
    if (desdeFuera && key.length === 1) {
        e.preventDefault();
        insertarEnCodigo(key);
    }
}

function guardarRosterRival() {
    return window.apiPista.updatePartidoPista(scoutingState.partidoId, { rival_roster: JSON.stringify(scoutingState.rosterRival) });
}

async function enviarPuntoComplejo() {
    const input = document.getElementById('codigos-input');
    if (!input || !input.value.trim()) return;
    if (isRotationPending()) {
        showToast(esDosEquipos()
            ? `Configura las rotaciones del Set ${scoutingState.setActual} de los dos equipos antes de anotar`
            : `Configura la rotación del Set ${scoutingState.setActual} antes de anotar`, 'warning');
        return;
    }
    const cfg = opcionesCodigosActuales();
    const punto = analizarPunto(input.value, cfg);
    const invalidos = punto.codigos.filter(c => !c.valido);
    if (invalidos.length) {
        showToast(`Corrige los códigos: ${invalidos.map(c => c.texto).join(', ')}`, 'error');
        return;
    }
    const fuera = punto.codigos.filter(c => c.tipo && c.dorsal > 0 && jugadorFueraDeCampo(c.equipo, c.dorsal));
    if (fuera.length) {
        const marcaRival = cfg.sistema === 'datavolley' ? 'a' : '*';
        const quien = fuera.map(c => `${c.equipo === 'rival' ? marcaRival : '#'}${c.dorsal}`).join(', ');
        showToast(`No están en el campo: ${quien}. Si han entrado, haz antes el cambio${fuera.some(c => c.equipo === 'rival') ? ' (o corrige la rotación del rival)' : ''}.`, 'error');
        return;
    }
    punto.avisos.forEach(a => showToast(a, 'warning'));
    const codigos = punto.codigos.filter(c => c.tipo);
    const tiempos = scoutingState.tiemposCodigos.map(t => (t.fijo ? t.inicio : tiempoCodigo(t.inicio, t.fin)));
    const tiempoDe = (c) => tiempos[punto.codigos.indexOf(c)] ?? getVideoTimestamp();

    let ganador = punto.ganador;
    if (!ganador) {
        ganador = await preguntarEquipo('Ningún código cierra el punto. ¿Quién lo gana?');
        setTimeout(() => input.focus(), 0);
        if (!ganador) return;
    }

    if (punto.saque && punto.saque !== scoutingState.equipoAlSaque) {
        scoutingState.equipoAlSaque = punto.saque;
        if (setSinAcciones()) setSaqueInicial(scoutingState.setActual, punto.saque);
    }
    const saqueInicio = scoutingState.equipoAlSaque;
    const pre = { local: scoutingState.marcadorLocal, rival: scoutingState.marcadorRival };
    const rotacionLocal = getRotacionEfectiva();
    const rotacionEstado = scoutingState.rotacionActual;
    const rotacionRival = esDosEquipos() ? rotacionRivalActual() : null;
    const previasDelSet = (scoutingState.acciones || []).filter(a => Number(a.set_numero) === Number(scoutingState.setActual));
    const puntoNum = siguientePunto(previasDelSet, saqueInicio).punto_num;

    const estado = aplicarPunto({
        marcadorLocal: pre.local, marcadorRival: pre.rival, equipoAlSaque: saqueInicio, rotacionActual: rotacionEstado
    }, ganador);
    const post = { local: estado.marcadorLocal, rival: estado.marcadorRival };

    const cierraConAccion = codigos.some(c => ganadorCodigo(c));
    const necesitaCierreRival = !codigos.length || (!esDosEquipos() && !cierraConAccion) || (!cierraConAccion && punto.codigos.some(c => c.punto));
    const totalFilas = codigos.length + (necesitaCierreRival ? 1 : 0);
    const cierre = cierraConAccion
        ? codigos.indexOf(punto.codigos[punto.cierre])
        : Math.max(0, totalFilas - 1);

    const base = {
        partido_id: scoutingState.partidoId, set_numero: scoutingState.setActual, punto_num: puntoNum,
        saque_inicio: saqueInicio, scouting_version: 2, rotacion: rotacionLocal, rotacion_rival: rotacionRival
    };
    const marcadores = (i) => {
        const antes = i <= cierre ? pre : post;
        const despues = i < cierre ? pre : post;
        return {
            marcador_pre_local: antes.local, marcador_pre_rival: antes.rival,
            marcador_local: despues.local, marcador_rival: despues.rival,
            equipo_al_saque: i < cierre ? saqueInicio : estado.equipoAlSaque
        };
    };

    const filas = codigos.map((c, i) => {
        let subtipo = c.subtipo || '';
        if (c.tipo === 'ataque') {
            const pos = c.equipo === 'rival' ? posicionRivalDeDorsal(c.dorsal) : getCurrentPositionForDorsal(c.dorsal, rotacionEstado);
            const combZag = c.combinacion && COMBINACIONES_ATAQUE_DV[c.combinacion]?.zaguero;
            if ((pos === 1 || pos === 5 || pos === 6 || combZag) && !/zaguero/i.test(subtipo)) {
                subtipo = subtipo ? `${subtipo} · Zaguero` : 'Zaguero';
            }
        }
        return {
            ...base, ...marcadores(i), equipo: c.equipo, dorsal: c.dorsal, tipo_accion: c.tipo, subtipo, resultado: c.resultado,
            zona_origen: c.zonaOrigen || 0, zona_destino: c.zonaDestino || 0,
            subzona_destino: c.subzonaDestino || '', cono_destino: c.conoDestino || 0,
            codigo: formatearCodigoNormalizado(c, cfg),
            video_timestamp: tiempoDe(c)
        };
    });
    if (necesitaCierreRival) {
        const codPunto = cfg.sistema === 'datavolley' ? (ganador === 'rival' ? 'ap' : '*p') : (ganador === 'rival' ? '*p' : 'p');
        const idxPunto = punto.codigos.findIndex(c => c.punto);
        filas.push({
            ...base, ...marcadores(codigos.length), equipo: 'local', dorsal: 0, tipo_accion: 'rival',
            resultado: ganador === 'rival' ? '#' : '=', subtipo: ganador === 'rival' ? 'Acierto Rival' : 'Error Rival',
            codigo: codPunto, video_timestamp: (idxPunto >= 0 ? tiempos[idxPunto] : tiempos[tiempos.length - 1]) ?? getVideoTimestamp()
        });
    }

    try {
        for (const fila of filas) {
            if (fila.equipo === 'local' && fila.dorsal && fila.tipo_accion !== 'rival') await createOrGetPlayerByDorsal(fila.dorsal);
        }
        const prefsIA = getPrefs();
        const filasAGuardar = esModoAvanzado()
            ? aplicarDesfasesAlGuardar(filas, {
                activo: prefsIA.iaTiemposAuto,
                saque: prefsIA.iaOffsetSaque,
                ataque: prefsIA.iaOffsetAtaque,
                finalizador: prefsIA.iaOffsetFinalizador
            })
            : filas;
        const idsCreados = await window.apiPista.createAccionesBatch(filasAGuardar);
        // los dorsales nuevos del rival pasan a su plantilla (para su informe)
        const nuevos = [...new Set(filas.filter(f => f.equipo === 'rival').map(f => f.dorsal))]
            .filter(d => !scoutingState.rosterRival.some(j => Number(j.dorsal) === Number(d)));
        if (nuevos.length) {
            scoutingState.rosterRival.push(...nuevos.map(d => ({ dorsal: d, nombre: '', apellidos: `#${d}`, posicion: '', es_libero: 0 })));
            await guardarRosterRival();
        }

        scoutingState.marcadorLocal = estado.marcadorLocal;
        scoutingState.marcadorRival = estado.marcadorRival;
        scoutingState.equipoAlSaque = estado.equipoAlSaque;
        scoutingState.rotacionActual = estado.rotacionActual;
        await window.apiPista.updatePartidoPista(scoutingState.partidoId, { resultado: `${estado.marcadorLocal}-${estado.marcadorRival}` });

        input.value = '';
        scoutingState.tiemposCodigos = [];
        scoutingState.textosCodigos = [];
        scoutingState.equipoForzado = null;
        scoutingState.acciones = await window.apiPista.getAccionesPista(scoutingState.partidoId);
        actualizarCodigos();
        updateUI();
        refreshTimelineAndStats();
        if (esModoAvanzado() && Array.isArray(idsCreados) && document.getElementById('local-video')) {
            const creadas = filasAGuardar.map((f, idx) => ({ f, id: idsCreados[idx] })).filter(({ id }) => id);
            const lanzarAuto = async (modo, ids) => {
                if (!ids.length) return;
                try {
                    const motor = ['local', 'ensemble'].includes(prefsIA.iaMotor) ? prefsIA.iaMotor : 'gemini';
                    const res = await window.apiPista.analizarFuncionIA({
                        partidoId: scoutingState.partidoId,
                        modo,
                        motor,
                        iaConfig: scoutingState.partido?.ia_config,
                        accionIds: ids,
                        soloPendientes: false,
                        ventanaAntes: Number(prefsIA.iaVentanaAntes) || 4.5,
                        ventanaDespues: Number(prefsIA.iaVentanaDespues) || 1.0,
                        umbralRapida: Number(prefsIA.iaUmbralRapida) || 0.85,
                        umbralAlta: Number(prefsIA.iaUmbralAlta) || 1.35
                    });
                    const cambios = [];
                    for (const r of (res?.resultados || [])) {
                        if (!r.detectado) continue;
                        const d = {};
                        if (modo === 'tiempos' && r.tiempoGolpeo > 0) d.video_timestamp = r.tiempoGolpeo;
                        if (modo === 'colocacion') {
                            d.tiempo_vuelo = Number(r.tiempoVuelo) || 0;
                            d.velocidad_colocacion = r.velocidadColocacion || '';
                            if (Array.isArray(r.trayectoriaColocacion) && r.trayectoriaColocacion.length >= 2) {
                                d.trayectoria_colocacion = JSON.stringify(r.trayectoriaColocacion);
                            }
                            if (r.tiempoGolpeo > 0) d.video_timestamp = r.tiempoGolpeo;
                            if (prefsIA.iaAutoBolaAlta && r.velocidadColocacion === 'alta') {
                                d.subtipo = prefsIA.sistemaCodigos === 'datavolley' ? 'H' : 'alta';
                            }
                        }
                        if (modo === 'saques') {
                            if (r.zonaOrigen >= 1 && r.zonaOrigen <= 6) d.zona_origen = r.zonaOrigen;
                            if (r.zonaDestino >= 1 && r.zonaDestino <= 6) d.zona_destino = r.zonaDestino;
                            d.subzona_destino = '';
                            const tAj = r.tipoAccion === 'recepcion' ? (r.tiempoImpacto || r.tiempoGolpeo) : r.tiempoGolpeo;
                            if (tAj > 0) d.video_timestamp = tAj;
                        }
                        if (Object.keys(d).length) cambios.push({ id: r.accionId, data: d });
                    }
                    if (cambios.length) {
                        await window.apiPista.updateAccionesBatch(cambios);
                        scoutingState.acciones = await window.apiPista.getAccionesPista(scoutingState.partidoId);
                        refreshTimelineAndStats();
                    }
                } catch { /* noop */ }
            };
            const idsAtaques = creadas.filter(({ f }) => f.tipo_accion === 'ataque' && f.equipo !== 'rival').map(({ id }) => id);
            const idsSaques = creadas.filter(({ f }) => f.tipo_accion === 'saque' && f.equipo !== 'rival').map(({ id }) => id);
            const idsSaquesYRece = creadas.filter(({ f }) => (f.tipo_accion === 'saque' || f.tipo_accion === 'recepcion') && f.equipo !== 'rival').map(({ id }) => id);
            if (prefsIA.iaAutoColocacionEnVivo) lanzarAuto('colocacion', idsAtaques);
            if (prefsIA.iaAutoSaqueEnVivo) lanzarAuto('saques', idsSaquesYRece);
            if (prefsIA.iaAutoTiemposEnVivo) {
                const idsT = [
                    ...(prefsIA.iaAutoSaqueEnVivo ? [] : idsSaques),
                    ...(prefsIA.iaAutoColocacionEnVivo ? [] : idsAtaques)
                ];
                lanzarAuto('tiempos', idsT);
            }
        }
        const panel = document.querySelector('.action-panel');
        panel?.classList.add('action-flash');
        setTimeout(() => panel?.classList.remove('action-flash'), 400);
        comprobarFinDeSet();
    } catch (err) {
        showToast('Error al guardar el punto: ' + err.message, 'error');
        scoutingState.acciones = await window.apiPista.getAccionesPista(scoutingState.partidoId);
        refreshTimelineAndStats();
    }
}

async function revertirCambioEnLineup(accionCambio) {
    const m = /Entra\s*#(\d+)\s*,\s*Sale\s*#(\d+)/i.exec(accionCambio.subtipo || '');
    if (!m) return;
    const dorsalEntra = Number(m[1]);
    const dorsalSale = Number(m[2]);
    const setNum = Number(accionCambio.set_numero) || scoutingState.setActual;
    const lineup = scoutingState.rotacionesIniciales?.[setNum];
    if (!lineup) return;
    const slot = Object.keys(lineup).find(k => Number(lineup[k]) === dorsalEntra);
    if (!slot) return;
    lineup[slot] = dorsalSale;
    await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
        rotaciones_iniciales: JSON.stringify(scoutingState.rotacionesIniciales)
    });
    if (Number(scoutingState.colocadorPorSet?.[setNum]) === dorsalEntra) {
        const jSale = scoutingState.roster.find(r => Number(r.dorsal) === dorsalSale);
        if (jSale?.posicion && jSale.posicion.trim().toLowerCase() === 'colocador') {
            scoutingState.colocadorPorSet[setNum] = dorsalSale;
        } else {
            delete scoutingState.colocadorPorSet[setNum];
        }
        guardarRolesPista();
    }
}

async function deshacerUltimaJugada() {
    if (scoutingState.deshaciendo) return;
    const acciones = scoutingState.acciones || [];
    const ultima = acciones[acciones.length - 1];
    if (!ultima) return;
    scoutingState.deshaciendo = true;
    try {
        const sueltas = ['fin_set', 'tiempo_muerto', 'cambio'];
        const esSuelta = sueltas.includes(ultima.tipo_accion);
        const grupo = esSuelta || !esModoComplejo() || !ultima.punto_num
            ? [ultima]
            : acciones.filter(a => Number(a.set_numero) === Number(ultima.set_numero) && Number(a.punto_num) === Number(ultima.punto_num) && !sueltas.includes(a.tipo_accion));
        const ids = grupo.map(a => a.id);
        await window.apiPista.deleteAccionesBatch(ids);
        const idSet = new Set(ids);
        scoutingState.acciones = acciones.filter(a => !idSet.has(a.id));

        const primera = grupo[0];
        const ultimaGrupo = grupo[grupo.length - 1];
        const setNum = Number(primera.set_numero) || scoutingState.setActual;
        const prevMismoSet = [...scoutingState.acciones].reverse().find(a => Number(a.set_numero) === setNum);

        if (primera.tipo_accion === 'cambio') {
            await revertirCambioEnLineup(primera);
        } else if (primera.tipo_accion === 'fin_set') {
            scoutingState.setActual = setNum;
            scoutingState.marcadorLocal = Number(primera.marcador_local) || 0;
            scoutingState.marcadorRival = Number(primera.marcador_rival) || 0;
            scoutingState.equipoAlSaque = primera.equipo_al_saque || scoutingState.equipoAlSaque;
            const rotObjetivo = Number(primera.rotacion) || scoutingState.rotacionActual;
            const colSet = scoutingState.colocadorPorSet?.[setNum];
            const rotMatch = colSet != null ? [1, 2, 3, 4, 5, 6].find(r => getCurrentPositionForDorsal(colSet, r) === rotObjetivo) : null;
            scoutingState.rotacionActual = rotMatch || rotObjetivo;
        } else if (primera.tipo_accion !== 'tiempo_muerto') {
            scoutingState.setActual = setNum;
            const tienePre = Number(primera.scouting_version) >= 2 && primera.marcador_pre_local != null && primera.marcador_pre_rival != null;
            const preLocal = tienePre ? (Number(primera.marcador_pre_local) || 0) : (prevMismoSet ? (Number(prevMismoSet.marcador_local) || 0) : 0);
            const preRival = tienePre ? (Number(primera.marcador_pre_rival) || 0) : (prevMismoSet ? (Number(prevMismoSet.marcador_rival) || 0) : 0);
            const postLocal = Number(ultimaGrupo.marcador_local) || 0;
            const saqueAntes = ['local', 'rival'].includes(primera.saque_inicio)
                ? primera.saque_inicio
                : (prevMismoSet?.equipo_al_saque || saqueInicialDelSet(setNum) || 'local');

            scoutingState.marcadorLocal = preLocal;
            scoutingState.marcadorRival = preRival;
            scoutingState.equipoAlSaque = saqueAntes;

            const ganoLocal = postLocal > preLocal;
            if (saqueAntes === 'rival' && ganoLocal) {
                scoutingState.rotacionActual = rotarAtras(scoutingState.rotacionActual);
            }
        }

        await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
            resultado: `${scoutingState.marcadorLocal}-${scoutingState.marcadorRival}`
        });

        const conCodigo = esModoComplejo() ? grupo.filter(a => !sueltas.includes(a.tipo_accion)) : [];
        const input = document.getElementById('codigos-input');
        if (input && conCodigo.length) {
            const cfg = opcionesCodigosActuales();
            input.value = conCodigo.map((a, i) => {
                const esPunto = a.tipo_accion === 'rival' && (a.codigo === 'p' || a.codigo === '*p' || a.codigo === 'ap');
                const sep = i === 0 ? '' : (esPunto || a.equipo === conCodigo[i - 1].equipo ? ' ' : '.');
                return sep + codigoDeAccion(a, cfg);
            }).join('');
            scoutingState.tiemposCodigos = conCodigo.map(a => ({ inicio: Number(a.video_timestamp) || 0, fijo: true }));
            scoutingState.textosCodigos = [];
            input.focus();
            input.setSelectionRange(input.value.length, input.value.length);
            actualizarCodigos();
        }
        showToast(conCodigo.length ? 'Punto deshecho: sus códigos están en la caja para corregirlos' : 'Acción deshecha', 'info');
        updateUI();
        refreshTimelineAndStats();
    } finally {
        scoutingState.deshaciendo = false;
    }
}

function openLineupRivalModal() {
    const modal = document.getElementById('modal-lineup-rival');
    if (!modal) return;
    document.getElementById('lineup-rival-titulo').innerHTML = `${icono('versus')} Rotación de ${escapeHtml(nombreEquipo('rival'))} - Set ${scoutingState.setActual}`;
    const datalist = document.getElementById('rival-dorsals-list');
    if (datalist) {
        datalist.innerHTML = scoutingState.rosterRival.map(j => `<option value="${j.dorsal}">${escapeHtml(nombreJugador(j) || j.posicion || '')}</option>`).join('');
    }
    // sin rotación de este set se parte de la del set anterior (suelen repetir)
    const datos = datosRivalSet() || datosRivalSet(scoutingState.setActual - 1) || { inicial: {}, colocador: null, liberos: [] };
    modal.querySelectorAll('.lineup-rival-input').forEach(inp => { inp.value = datos.inicial?.[inp.dataset.pos] ?? ''; });
    const posColocador = Object.keys(datos.inicial || {}).find(p => Number(datos.inicial[p]) === Number(datos.colocador));
    modal.querySelectorAll('input[name="rival-colocador"]').forEach(r => { r.checked = r.value === posColocador; });
    document.getElementById('rival-libero-1').value = datos.liberos?.[0] ?? '';
    document.getElementById('rival-libero-2').value = datos.liberos?.[1] ?? '';
    pintarRolesRival();
    abrirModalFlotante(modal);
}

function leerLineupRivalModal() {
    const inicial = {};
    document.querySelectorAll('.lineup-rival-input').forEach(inp => {
        const n = parseInt(String(inp.value).replace(/^\*/, ''), 10);
        if (Number.isFinite(n)) inicial[inp.dataset.pos] = n;
    });
    let posCol = document.querySelector('input[name="rival-colocador"]:checked')?.value;
    if (!posCol) {
        // con plantilla del rival se reconoce al colocador por su posición
        posCol = Object.keys(inicial).find(p => /colocador/i.test(scoutingState.rosterRival.find(j => Number(j.dorsal) === inicial[p])?.posicion || ''));
    }
    const liberos = ['rival-libero-1', 'rival-libero-2'].map(id => parseInt(document.getElementById(id)?.value, 10)).filter(Number.isFinite);
    return { inicial, colocador: posCol ? inicial[posCol] ?? null : null, liberos };
}

function pintarRolesRival() {
    const { inicial, colocador } = leerLineupRivalModal();
    const roles = colocador ? rolesEnPista(inicial, colocador) : {};
    document.querySelectorAll('.lineup-rival-rol').forEach(el => {
        const rol = roles[el.dataset.pos];
        el.textContent = rol ? rol[0].toUpperCase() + rol.slice(1) : '';
    });
}

async function guardarLineupRival() {
    const datos = leerLineupRivalModal();
    const dorsales = Object.values(datos.inicial);
    if (dorsales.length < 6) return showToast('Faltan dorsales: escribe los 6 del rival', 'warning');
    if (new Set(dorsales).size < 6) return showToast('Hay dorsales repetidos en la rotación del rival', 'warning');
    if (!datos.colocador) return showToast('Marca quién es el colocador del rival', 'warning');
    if (datos.liberos.some(l => dorsales.includes(l))) return showToast('El líbero no puede estar entre los 6 titulares', 'warning');

    scoutingState.rotacionesRival = { ...(scoutingState.rotacionesRival || {}), [scoutingState.setActual]: datos };
    const roles = rolesEnPista(datos.inicial, datos.colocador);
    const nombresRol = { colocador: 'Colocador', opuesto: 'Opuesto', receptor: 'Receptor', central: 'Central' };
    Object.entries(datos.inicial).forEach(([pos, d]) => {
        const j = scoutingState.rosterRival.find(x => Number(x.dorsal) === d);
        if (j) { if (!j.posicion) j.posicion = nombresRol[roles[pos]] || ''; }
        else scoutingState.rosterRival.push({ dorsal: d, nombre: '', apellidos: `#${d}`, posicion: nombresRol[roles[pos]] || '', es_libero: 0 });
    });
    datos.liberos.forEach(d => {
        const j = scoutingState.rosterRival.find(x => Number(x.dorsal) === d);
        if (j) { j.es_libero = 1; j.posicion = j.posicion || 'Líbero'; }
        else scoutingState.rosterRival.push({ dorsal: d, nombre: '', apellidos: `#${d}`, posicion: 'Líbero', es_libero: 1 });
    });
    await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
        rotaciones_rival: JSON.stringify(scoutingState.rotacionesRival), rival_roster: JSON.stringify(scoutingState.rosterRival)
    });
    document.getElementById('modal-lineup-rival').style.display = 'none';
    scoutingState.wizardModalAbierto = false;
    showToast(`Rotación del rival guardada (R${rotacionRivalActual()})`, 'success');
    updateUI();
    document.getElementById('codigos-input')?.focus();
}

// Campo entero visto desde arriba: el rival en la mitad de arriba (de cara a nosotros, así que su
// P4 queda a nuestra derecha), la red en medio y nuestro equipo abajo. En modo simple, solo nuestra mitad.
function renderVisualCourtWidget() {
    const complejo = esDosEquipos();
    return `
        <div id="visual-court-widget" class="campo-widget">
            <div class="campo-cabecera">
                <span class="campo-titulo">Set <strong id="court-set-label">${scoutingState.setActual}</strong>
                    · <span class="campo-rot local" id="court-rot-label" title="Nuestra rotación">R${getRotacionEfectiva()}</span>
                    <span class="campo-libero" id="court-libero-local" title="Líbero en juego · Ctrl+L para cambiarlo">${textoLiberoLocal()}</span>
                    ${complejo ? `· <span class="campo-rot rival" id="court-rot-rival" title="Rotación del rival">${textoRotacionRival()}</span>` : ''}
                </span>
                <div class="campo-botones">
                    <button class="btn btn-sm btn-secondary" id="btn-cambio-jugador" title="Registrar un cambio / sustitución">${icono('cambio')} Cambio</button>
                    <button class="btn btn-sm btn-secondary" id="btn-edit-lineup-set" title="Configurar titulares de este set">${icono('ajustes')} Titulares</button>
                    ${complejo ? `<button class="btn btn-sm btn-secondary" id="btn-lineup-rival" title="Dorsales y colocador del rival en este set">${icono('versus')} Rival</button>` : ''}
                    <button class="btn btn-sm btn-secondary" id="btn-rotar-prev" title="Rotar atrás (-1)">${icono('restablecer')}</button>
                    <button class="btn btn-sm btn-secondary" id="btn-rotar-next" title="Rotar adelante (+1)">${icono('girar')}</button>
                </div>
            </div>
            <div class="campo-pista ${complejo ? 'completo' : ''}">
                ${complejo ? `<div class="campo-mitad rival" id="rival-court-widget">${renderRivalCourtContenido()}</div>` : ''}
                <div class="campo-red">RED</div>
                <div class="campo-mitad local">
                    <div class="campo-fila" id="court-row-front">${renderCourtPlayerCircle(4)}${renderCourtPlayerCircle(3)}${renderCourtPlayerCircle(2)}</div>
                    <div class="campo-linea3"></div>
                    <div class="campo-fila" id="court-row-back">${renderCourtPlayerCircle(5)}${renderCourtPlayerCircle(6)}${renderCourtPlayerCircle(1)}</div>
                </div>
            </div>
            <div class="campo-ayuda">${icono('idea')} Clic en un jugador para seleccionarlo. La rotación avanza sola al ganar el punto con saque contrario.</div>
        </div>
    `;
}

function renderCourtPlayerCircle(posNum) {
    const setLineup = scoutingState.rotacionesIniciales?.[scoutingState.setActual] || {};
    const initialPos = slotEnPosicion(posNum, scoutingState.rotacionActual);
    const dorsal = setLineup[initialPos];
    const jugador = dorsal !== undefined ? scoutingState.roster.find(j => j.dorsal == dorsal) : null;
    const isSelected = scoutingState.dorsalSeleccionado == dorsal && dorsal !== undefined;

    return `
        <div class="court-player-circle ${isSelected ? 'selected' : ''}" data-dorsal="${dorsal !== undefined ? dorsal : ''}" title="${jugador ? `#${dorsal} - ${jugador.nombre || ''} ${jugador.apellidos || ''} (${jugador.posicion || ''})` : 'Titular sin fijar'}" style="width: 52px; height: 52px; border-radius: 50%; background: ${isSelected ? 'var(--accent-primary)' : 'rgba(15, 23, 42, 0.95)'}; border: 2px solid ${isSelected ? '#ffffff' : (posNum === 1 ? '#60a5fa' : '#475569')}; display: flex; flex-direction: column; align-items: center; justify-content: center; cursor: pointer; transition: all 0.2s; position: relative; box-shadow: 0 3px 8px rgba(0,0,0,0.5); transform: ${isSelected ? 'scale(1.08)' : 'scale(1)'};">
            <span style="position: absolute; top: -7px; left: 50%; transform: translateX(-50%); background: #0f172a; border: 1px solid ${posNum === 1 ? '#3b82f6' : '#334155'}; font-size: 9px; padding: 0px 5px; border-radius: 8px; font-weight: bold; color: ${posNum === 1 ? '#60a5fa' : '#cbd5e1'}; white-space: nowrap; box-shadow: 0 1px 3px rgba(0,0,0,0.4);">
                P${posNum}${posNum === 1 && scoutingState.equipoAlSaque === 'local' ? ` ${icono('balon')}` : ''}
            </span>
            <span style="font-size: 15px; font-weight: 900; color: #ffffff; line-height: 1; margin-top: 4px;">
                ${dorsal !== undefined ? `#${dorsal}` : '—'}
            </span>
            <span style="font-size: 9px; color: ${isSelected ? '#ffffff' : '#94a3b8'}; max-width: 48px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 1px; font-weight: 500;">
                ${jugador ? (jugador.apellidos || jugador.nombre || 'D' + dorsal) : 'Fijar'}
            </span>
        </div>
    `;
}

function getCurrentPositionForDorsal(dorsal, rotacion = scoutingState.rotacionActual) {
    const setLineup = scoutingState.rotacionesIniciales?.[scoutingState.setActual] || {};
    const dorsalNumber = Number(dorsal);
    if (!Number.isFinite(dorsalNumber)) return null;

    for (let posNum = 1; posNum <= 6; posNum++) {
        const initialPos = slotEnPosicion(posNum, rotacion);
        if (Number(setLineup[initialPos]) === dorsalNumber) return posNum;
    }
    return null;
}

function attachCourtPlayerEvents() {
    document.querySelectorAll('.court-player-circle').forEach(el => {
        el.addEventListener('click', () => {
            const dorsalStr = el.dataset.dorsal;
            if (dorsalStr !== '' && dorsalStr !== undefined) {
                const dorsal = parseInt(dorsalStr, 10);
                scoutingState.dorsalSeleccionado = dorsal;
                updateUI();
            } else {
                openLineupSetModal();
            }
        });
    });
}

async function createOrGetPlayerByDorsal(dorsal) {
    let player = scoutingState.roster.find(p => p.dorsal === dorsal);
    if (player) return player;

    let jugadorPistaId = null;
    let datosEquipo = null;
    if (scoutingState.partido.equipo_id) {
        const equipoJugadores = await window.apiPista.getJugadoresByEquipo(scoutingState.partido.equipo_id);
        const enEquipo = equipoJugadores.find(j => j.dorsal === dorsal);
        if (enEquipo) {
            jugadorPistaId = enEquipo.id;
            datosEquipo = enEquipo;
        } else {
            const res = await window.apiPista.createJugadorPista({
                equipo_id: scoutingState.partido.equipo_id,
                dorsal: dorsal,
                nombre: 'Jugador',
                apellidos: `#${dorsal}`,
                posicion: '',
                es_libero: 0
            });
            const nuevoId = res?.id ?? res?.lastInsertRowid;
            if (nuevoId) jugadorPistaId = nuevoId;
        }
    }

    await window.apiPista.addRosterJugador({
        partido_id: scoutingState.partidoId,
        dorsal: dorsal,
        nombre: datosEquipo?.nombre || 'Jugador',
        apellidos: datosEquipo ? (datosEquipo.apellidos || '') : `#${dorsal}`,
        posicion: datosEquipo?.posicion || '',
        es_libero: datosEquipo?.es_libero ? 1 : 0,
        jugador_pista_id: jugadorPistaId
    });

    scoutingState.roster = await window.apiPista.getRoster(scoutingState.partidoId);
    const dorsalGrid = document.getElementById('dorsal-grid');
    if (dorsalGrid) dorsalGrid.innerHTML = renderDorsalesGrid();
    return scoutingState.roster.find(p => p.dorsal === dorsal);
}

function openLineupSetModal() {
    const modal = document.getElementById('modal-lineup-set');
    if (!modal) return;
    document.getElementById('lineup-modal-title').innerHTML = `${icono('balon')} Titulares y Rotación - Set ${scoutingState.setActual}`;
    
    // El valor lleva el nombre para que el desplegable filtre también al escribirlo.
    const optionsHtml = scoutingState.roster.map(j => `<option value="#${j.dorsal} - ${nombreJugador(j)} (${j.posicion || 'Jug.'})"></option>`).join('');
    const datalist = document.getElementById('roster-dorsals-list');
    if (datalist) datalist.innerHTML = optionsHtml;
    
    const currentLineup = scoutingState.rotacionesIniciales?.[scoutingState.setActual] || {};
    document.querySelectorAll('.lineup-input').forEach(inp => {
        const pos = inp.dataset.pos;
        if (currentLineup[pos] !== undefined) {
            inp.value = currentLineup[pos];
        } else {
            inp.value = "";
        }
        pintarNombreLineup(inp);
    });

    abrirModalFlotante(modal);
}

const nombreJugador = (j) => `${j.nombre || ''} ${j.apellidos || ''}`.trim();

// Bajo cada casilla de titulares se muestra el nombre del dorsal escrito.
function pintarNombreLineup(inp) {
    const etiqueta = document.querySelector(`.lineup-nombre[data-pos="${inp.dataset.pos}"]`);
    if (!etiqueta) return;
    const dorsal = parseInt(inp.value, 10);
    const jugador = scoutingState.roster.find(j => Number(j.dorsal) === dorsal);
    etiqueta.textContent = jugador ? (nombreJugador(jugador) || jugador.posicion || '') : (Number.isFinite(dorsal) ? 'Nuevo jugador' : '');
}

// Los modales flotantes (titulares, rotación) se colocan encima del panel de registro de la
// derecha para no tapar el vídeo.
function acoplarAlPanelDerecho(modal) {
    const panel = document.querySelector('.modulo[data-modulo="registro"]')?.closest('.layout-col')
        || document.querySelector('.layout-col[data-col="izq"]');
    const contenido = modal.querySelector('.notes-modal-content');
    if (!panel || !contenido) return;
    const r = panel.getBoundingClientRect();
    Object.assign(contenido.style, {
        position: 'fixed', top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`,
        maxWidth: 'none', height: `${r.height}px`, overflowY: 'auto', margin: '0', boxSizing: 'border-box'
    });
}

function abrirModalFlotante(modal) {
    modal.style.display = 'flex';
    acoplarAlPanelDerecho(modal);
    scoutingState.wizardModalAbierto = true;
}

function reacoplarModalesFlotantes() {
    document.querySelectorAll('.attack-modal.floating-modal').forEach(m => {
        if (m.style.display !== 'none') acoplarAlPanelDerecho(m);
    });
}

const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Acepta un dorsal ("12", "#12 - Ana") o parte del nombre/apellidos. Devuelve null si no hay
// una única coincidencia.
function resolverDorsalEntrada(texto) {
    const t = String(texto || '').trim();
    const numero = /^#?\s*(\d+)\b/.exec(t);
    if (numero) return parseInt(numero[1], 10);
    const buscado = sinTildes(t);
    if (!buscado) return null;
    const coincidencias = scoutingState.roster.filter(j => sinTildes(`${j.nombre || ''} ${j.apellidos || ''}`).includes(buscado));
    if (coincidencias.length === 1) return Number(coincidencias[0].dorsal);
    if (coincidencias.length > 1) showToast('Varios jugadores coinciden, sé más específico o usa el dorsal', 'warning');
    else showToast(`No se encuentra a "${t}" en la plantilla`, 'warning');
    return undefined;
}

function openCambioModal() {
    const modal = document.getElementById('modal-cambio-jugador');
    if (!modal) return;

    const currentLineup = scoutingState.rotacionesIniciales?.[scoutingState.setActual] || {};
    const saleSelect = document.getElementById('cambio-sale');
    const banquilloList = document.getElementById('banquillo-dorsals-list');
    const entraInput = document.getElementById('cambio-entra');
    if (entraInput) entraInput.value = '';

    if (saleSelect) {
        saleSelect.innerHTML = [1,2,3,4,5,6].map(posNum => {
            const initialPos = slotEnPosicion(posNum, scoutingState.rotacionActual);
            const dorsal = currentLineup[initialPos];
            const jug = dorsal !== undefined ? scoutingState.roster.find(j => j.dorsal == dorsal) : null;
            return `<option value="${initialPos}" data-dorsal="${dorsal !== undefined ? dorsal : ''}">P${posNum} - #${dorsal !== undefined ? dorsal : '?'} ${jug ? (jug.nombre || '') + ' ' + (jug.apellidos || '') : ''}</option>`;
        }).join('');
    }

    if (banquilloList) {
        const dorsalesEnPista = Object.values(currentLineup);
        const banquillo = scoutingState.roster.filter(j => !dorsalesEnPista.includes(j.dorsal));
        banquilloList.innerHTML = banquillo.map(j => `<option value="#${j.dorsal} - ${`${j.nombre || ''} ${j.apellidos || ''}`.trim()}">${j.posicion || 'Jug.'}</option>`).join('');
    }

    modal.style.display = 'flex';
    scoutingState.wizardModalAbierto = true;
}

// Plantillas del generador de vídeos: cada una fija el modo, la acción y qué filtros se muestran.
const PLANTILLAS_VIDEO = {
    puntos_jugador: { icono: 'balon', titulo: 'Puntos de un jugador', desc: 'El punto completo cada vez que ataca', modo: 'puntos_ataques', tipo: 'ataque', jugador: true },
    aciertos: { icono: 'racha', titulo: 'Aciertos de un jugador', desc: 'Aces, ataques ganadores y bloqueos punto', modo: 'filtrar', aciertos: true, jugador: true },
    saques: { icono: 'saque', titulo: 'Saques', desc: 'Todos los saques de un jugador', modo: 'filtrar', tipo: 'saque', jugador: true },
    recepciones: { icono: 'recepcion', titulo: 'Recepciones', desc: 'Todas las recepciones de un jugador', modo: 'filtrar', tipo: 'recepcion', jugador: true },
    todos_puntos: { icono: 'cinta', titulo: 'Todos los puntos', desc: 'Todos los rallies, del partido o de un set', modo: 'puntos' },
    favoritos: { icono: 'estrellaLlena', titulo: 'Favoritos', desc: 'Sólo los puntos marcados como favoritos', modo: 'favoritos' },
    personalizado: { icono: 'ajustes', titulo: 'Personalizado', desc: 'Elige jugador, acción y set', modo: 'filtrar', jugador: true, accion: true, puntoEntero: true }
};

function isPlayerLibero(j) {
    if (!j) return false;
    if (j.es_libero) return true;
    if (!j.posicion) return false;
    const pos = j.posicion.trim().toLowerCase();
    return pos === 'líbero' || pos === 'libero' || pos === 'l';
}

function getDorsalesEnCampo() {
    const setLineup = scoutingState?.rotacionesIniciales?.[scoutingState?.setActual] || {};
    return Object.values(setLineup).map(d => parseInt(d, 10)).filter(d => !isNaN(d));
}

function getLiberosRoster() {
    return scoutingState.roster.filter(j => isPlayerLibero(j));
}

// Solo se apuntan estadísticas de los seis que están en pista y de los líberos.
function jugadorFueraDeCampo(equipo, dorsal) {
    if (equipo === 'rival') return fueraDeCampo(dorsal, Object.values(lineupRivalActual()), liberosRivalSet());
    return fueraDeCampo(dorsal, getDorsalesEnCampo(), getLiberosRoster().map(j => j.dorsal));
}

// Líbero activo (el que usa la tecla 7), y líberos fijados para defensa (saque nuestro)
// y recepción (saque rival). Se guardan por partido en localStorage.
const claveLiberos = () => `pista-liberos-${scoutingState.partidoId}`;

function cargarLiberos() {
    try {
        const g = JSON.parse(localStorage.getItem(claveLiberos()) || '{}');
        scoutingState.liberoActivo = g.activo ?? null;
        scoutingState.liberoDefensa = g.defensa ?? null;
        scoutingState.liberoRecepcion = g.recepcion ?? null;
    } catch (e) {
        // sin almacenamiento: se queda en el valor por defecto
    }
}

function guardarLiberos() {
    try {
        localStorage.setItem(claveLiberos(), JSON.stringify({
            activo: scoutingState.liberoActivo,
            defensa: scoutingState.liberoDefensa,
            recepcion: scoutingState.liberoRecepcion
        }));
    } catch (e) {
        // ignore
    }
}

// Quién saca primero en cada set ({ 1: 'local', 2: 'rival', ... }), por partido en localStorage.
// Se pregunta al empezar el partido y en cada set nuevo saca primero el otro equipo.
const claveSaqueInicial = () => `pista-saque-inicial-${scoutingState.partidoId}`;

function getSaquesIniciales() {
    try {
        return JSON.parse(localStorage.getItem(claveSaqueInicial()) || '{}');
    } catch {
        return {};
    }
}

function setSaqueInicial(set, equipo) {
    const saques = getSaquesIniciales();
    saques[set] = equipo;
    try {
        localStorage.setItem(claveSaqueInicial(), JSON.stringify(saques));
    } catch {
        // sin almacenamiento: solo se pierde el recuerdo entre sesiones
    }
}

// Sin dato guardado (partidos antiguos) se deduce de la primera acción del set.
function saqueInicialDelSet(set) {
    const guardado = getSaquesIniciales()[set];
    if (guardado) return guardado;
    const primera = (scoutingState.acciones || []).find(a => Number(a.set_numero) === Number(set) && a.tipo_accion !== 'fin_set');
    return primera?.equipo_al_saque || null;
}

// Equipo que saca primero en el set siguiente a setAnterior.
function saqueAlternado(setAnterior) {
    const anterior = saqueInicialDelSet(setAnterior) || scoutingState.equipoAlSaque;
    return anterior === 'local' ? 'rival' : 'local';
}

function setSinAcciones(set = scoutingState.setActual) {
    return !(scoutingState.acciones || []).some(a => Number(a.set_numero) === Number(set) && a.tipo_accion !== 'fin_set');
}

// Antes del primer punto del set, cambiar el saque corrige también quién lo empezó.
function cambiarSaque(equipo) {
    if (isRotationPending()) return;
    scoutingState.equipoAlSaque = equipo;
    if (setSinAcciones()) setSaqueInicial(scoutingState.setActual, equipo);
    updateUI();
}

async function preguntarSaqueInicial() {
    const equipo = await preguntarEquipo(`¿Quién saca primero en el Set ${scoutingState.setActual}?`, { cancelable: false });
    setSaqueInicial(scoutingState.setActual, equipo);
    scoutingState.equipoAlSaque = equipo;
    updateUI();
}

function getLiberoActivo() {
    const liberos = getLiberosRoster();
    return (liberos.find(j => Number(j.dorsal) === Number(scoutingState.liberoActivo)) || liberos[0])?.dorsal ?? null;
}

// Cada vez que cambia quién saca, el líbero activo pasa a ser el de defensa (saque nuestro)
// o el de recepción (saque rival), si están asignados.
function aplicarLiberoPorSaque() {
    const equipo = scoutingState.equipoAlSaque;
    if (scoutingState.liberoSaqueAplicado === equipo) return;
    scoutingState.liberoSaqueAplicado = equipo;
    const asignado = equipo === 'local' ? scoutingState.liberoDefensa : scoutingState.liberoRecepcion;
    if (asignado != null) scoutingState.liberoActivo = asignado;
}

function menuLibero(x, y, dorsal) {
    document.getElementById('libero-menu')?.remove();
    const menu = document.createElement('div');
    menu.id = 'libero-menu';
    menu.style.cssText = `position:fixed; left:${x}px; top:${y}px; z-index:10000; background:var(--bg-input); border:1px solid var(--border); border-radius:8px; padding:4px; display:flex; flex-direction:column; min-width:230px; box-shadow:0 8px 24px rgba(0,0,0,.5);`;
    const opciones = [
        { id: 'activo', txt: `Usar ahora (#${dorsal})` },
        { id: 'defensa', txt: 'Líbero de defensa (saque nuestro)', on: Number(scoutingState.liberoDefensa) === Number(dorsal) },
        { id: 'recepcion', txt: 'Líbero de recepción (saque rival)', on: Number(scoutingState.liberoRecepcion) === Number(dorsal) }
    ];
    menu.innerHTML = opciones.map(o => `<button class="btn btn-secondary" data-op="${o.id}" style="text-align:left; justify-content:flex-start; border:none; padding:8px 10px;">${o.on ? `${icono('ok')} ` : ''}${o.txt}</button>`).join('');
    const cerrar = (e) => {
        if (menu.contains(e.target)) return;
        menu.remove();
        document.removeEventListener('mousedown', cerrar, true);
    };
    menu.addEventListener('click', (e) => {
        const op = e.target.closest('[data-op]')?.dataset.op;
        if (!op) return;
        const clave = op === 'defensa' ? 'liberoDefensa' : op === 'recepcion' ? 'liberoRecepcion' : null;
        if (clave) {
            scoutingState[clave] = Number(scoutingState[clave]) === Number(dorsal) ? null : dorsal;
            scoutingState.liberoSaqueAplicado = null; // reaplica según quién saca ahora
        } else {
            scoutingState.liberoActivo = dorsal;
        }
        guardarLiberos();
        menu.remove();
        document.removeEventListener('mousedown', cerrar, true);
        updateUI();
    });
    document.body.appendChild(menu);
    document.addEventListener('mousedown', cerrar, true);
}

function renderDorsalesGrid() {
    const enCampo = getDorsalesEnCampo();
    const liberos = getLiberosRoster();

    const jugadoresCampo = enCampo.length > 0
        ? scoutingState.roster.filter(j => enCampo.includes(j.dorsal) && !isPlayerLibero(j))
        : scoutingState.roster.filter(j => !isPlayerLibero(j));

    const jugadoresLiberos = liberos.filter(j => !jugadoresCampo.some(c => c.dorsal === j.dorsal));

    let html = '';

    if (jugadoresCampo.length > 0) {
        html += jugadoresCampo.map(j => `
            <button class="dorsal-btn ${scoutingState.dorsalSeleccionado === j.dorsal ? 'active' : ''}" data-dorsal="${j.dorsal}" style="padding:8px; border-radius:6px; background:var(--bg-hover); border:1px solid var(--border); color:var(--text-primary); cursor:pointer; display:flex; flex-direction:column; align-items:center; transition:0.2s;">
                <span style="font-size:1.2rem; font-weight:bold; color:var(--accent);">${j.dorsal}</span>
                <span style="font-size:0.7rem; color:var(--text-secondary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%; text-align:center;">${j.apellidos || j.nombre}</span>
            </button>
        `).join('');
    } else {
        html += '<p style="color:var(--text-muted); font-size:12px; grid-column: 1 / -1;">Configura los titulares de este set...</p>';
    }

    if (jugadoresLiberos.length > 0) {
        const activo = getLiberoActivo();
        html += jugadoresLiberos.map(j => {
            const esActivo = Number(j.dorsal) === Number(activo);
            const marcas = [
                Number(scoutingState.liberoDefensa) === Number(j.dorsal) ? 'D' : '',
                Number(scoutingState.liberoRecepcion) === Number(j.dorsal) ? 'R' : ''
            ].filter(Boolean).join('/');
            const [fondo, borde, num, txt] = esActivo
                ? ['#065f46', '#34d399', '#d1fae5', '#a7f3d0']
                : ['#78350f', '#f59e0b', '#fef08a', '#fde68a'];
            return `
            <button class="dorsal-btn dorsal-libero ${esActivo ? 'libero-activo' : ''} ${scoutingState.dorsalSeleccionado === j.dorsal ? 'active' : ''}" data-dorsal="${j.dorsal}" data-libero="1" title="Clic derecho: líbero de defensa / recepción" style="padding:8px; border-radius:6px; background:${fondo}; border:2px solid ${borde}; color:var(--text-primary); cursor:pointer; display:flex; flex-direction:column; align-items:center; transition:0.2s;">
                <span style="font-size:1.2rem; font-weight:bold; color:${num};">${j.dorsal}</span>
                <span style="font-size:0.7rem; color:${txt}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; width:100%; text-align:center;">${j.apellidos || j.nombre} (L${marcas ? ' · ' + marcas : ''})</span>
            </button>`;
        }).join('');
    }

    return html;
}

function renderSubtipos() {
    if (!scoutingState.tipoAccion || !SUBTIPOS_PISTA[scoutingState.tipoAccion]) return '';
    return SUBTIPOS_PISTA[scoutingState.tipoAccion].map(sub => `
        <button class="subtype-btn ${scoutingState.subtipo === sub.label ? 'selected' : ''}" data-sub="${sub.label}">
            ${sub.label}
            ${sub.key ? `<span class="shortcut-hint">${sub.key}</span>` : ''}
        </button>
    `).join('');
}

function renderResultados() {
    if (!scoutingState.tipoAccion) return '';
    const permitidos = RESULTADOS_POR_ACCION[scoutingState.tipoAccion] || [];
    return permitidos.map(res => {
        const conf = RESULTADOS_PISTA[res];
        if(!conf) return '';
        let label = conf.label;
        if ((scoutingState.tipoAccion === 'recepcion' || scoutingState.tipoAccion === 'defensa') && res === '#') {
            label = 'Doble Positiva';
        }
        if ((scoutingState.tipoAccion === 'recepcion' || scoutingState.tipoAccion === 'defensa') && res === '/') {
            label = 'Balón regalado';
        }
        return `
        <button class="res-btn ${conf.class}" data-res="${res}" style="flex:1; padding:10px; font-weight:bold; border:1px solid var(--border); border-radius:6px; background:var(--bg-input); color:var(--text-primary); cursor:pointer;">
            ${icono(conf.icon)} ${label}
            ${conf.shortcut ? `<span class="shortcut-hint" style="display:block; font-size:10px; font-weight:normal; margin-top:4px;">${conf.shortcut}</span>` : ''}
        </button>
        `;
    }).join('');
}

function renderModals() {
    return `
        <!-- Modal Edición Acción -->
        <div class="attack-modal" id="edit-action-modal" style="display: none;">
            <div class="notes-modal-content" style="max-width: 420px;">
                <div class="notes-header"><h3 id="edit-titulo">${icono('editar', 18)} Editar Acción</h3><button id="btn-close-edit" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button></div>
                <div class="edit-accion-form">
                    <div id="edit-grupo-equipo">
                        <label class="form-label">Equipo</label>
                        <select id="edit-equipo" class="form-input">
                            <option value="local">${escapeHtml(scoutingState.partido.equipo_nombre || 'Local')}</option>
                            <option value="rival">${escapeHtml(scoutingState.partido.rival_nombre || 'Rival')}</option>
                        </select>
                    </div>
                    <div id="edit-grupo-tipo">
                        <label class="form-label">Tipo de acción</label>
                        <select id="edit-tipo" class="form-input">
                            ${TIPOS_EDITABLES.map(k => `<option value="${k}">${TIPOS_ACCION_PISTA[k].label}</option>`).join('')}
                        </select>
                    </div>
                    <div id="edit-grupo-dorsal">
                        <label class="form-label">Dorsal</label>
                        <input type="number" id="edit-dorsal" class="form-input" min="0" max="99">
                    </div>
                    <div id="edit-grupo-subtipo">
                        <label class="form-label" id="edit-subtipo-label">Subtipo</label>
                        <select id="edit-subtipo" class="form-input"></select>
                        <label id="edit-grupo-zaguero" class="edit-check"><input type="checkbox" id="edit-zaguero"> Ataque desde zaguero</label>
                    </div>
                    <div id="edit-grupo-resultado">
                        <label class="form-label">Resultado</label>
                        <select id="edit-resultado" class="form-input"></select>
                    </div>
                    <div id="edit-grupo-zonas" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">
                        <div>
                            <label class="form-label">Zona orig.</label>
                            <select id="edit-zona-origen" class="form-input">
                                <option value="0">—</option>
                                ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(z => `<option value="${z}">Z${z}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="form-label">Zona dest.</label>
                            <select id="edit-zona-destino" class="form-input">
                                <option value="0">—</option>
                                ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(z => `<option value="${z}">Z${z}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="form-label">Subzona</label>
                            <select id="edit-subzona-destino" class="form-input">
                                <option value="">—</option>
                                ${['A', 'B', 'C', 'D'].map(s => `<option value="${s}">${s}</option>`).join('')}
                            </select>
                        </div>
                    </div>
                    <div>
                        <label class="form-label" id="edit-tiempo-etiqueta" for="edit-tiempo">${textoCampoTiempo()}</label>
                        <div style="display:flex;gap:8px;align-items:center;">
                            <input type="number" id="edit-tiempo" class="form-input" step="0.01" placeholder="0.00" style="flex:1;">
                            <button type="button" id="btn-edit-tiempo-actual" class="btn btn-sm btn-secondary" title="Usar el tiempo actual del vídeo">${icono('ubicacion')} Actual</button>
                        </div>
                    </div>
                    <p id="edit-aviso" class="setting-hint" style="margin:0;"></p>
                </div>
                <div class="notes-footer"><button id="btn-save-edit" class="btn btn-primary">${icono('guardar')} Guardar</button></div>
            </div>
        </div>

        <!-- Modal Rotación del Rival (modo complejo) -->
        <div class="attack-modal floating-modal" id="modal-lineup-rival" style="display: none;">
            <div class="notes-modal-content" style="max-width: 480px;">
                <div class="notes-header">
                    <h3 id="lineup-rival-titulo">${icono('versus', 18)} Rotación del rival</h3>
                    <button id="btn-close-lineup-rival" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div style="padding: 16px;">
                    <p style="font-size: 13px; color: var(--text-muted); margin: 0 0 12px;">
                        Escribe los 6 dorsales del rival como empiezan el set y marca al colocador. El opuesto, los receptores y los centrales se calculan con el 5-1. El líbero sustituye al central zaguero (tecla 5) y también es la tecla 7.
                    </p>
                    <datalist id="rival-dorsals-list"></datalist>
                    <div class="lineup-rival-red">RED</div>
                    <div class="lineup-rival-grid">
                        ${[4, 3, 2, 5, 6, 1].map(pos => `
                        <div class="lineup-rival-celda ${pos === 1 ? 'saque' : ''}">
                            <label>P${pos}${pos === 1 ? ' (saque)' : ''}</label>
                            <input type="text" class="form-input lineup-rival-input" data-pos="${pos}" list="rival-dorsals-list" autocomplete="off" placeholder="Nº">
                            <label class="lineup-rival-col"><input type="radio" name="rival-colocador" value="${pos}"> Colocador</label>
                            <div class="lineup-rival-rol" data-pos="${pos}"></div>
                        </div>`).join('')}
                    </div>
                    <div class="lineup-rival-liberos">
                        <label>Líberos</label>
                        <input type="number" id="rival-libero-1" class="form-input" min="0" max="99" placeholder="L1">
                        <input type="number" id="rival-libero-2" class="form-input" min="0" max="99" placeholder="L2">
                    </div>
                </div>
                <div class="notes-footer">
                    <button id="btn-save-lineup-rival" class="btn btn-primary" style="width: 100%;">${icono('guardar')} Confirmar rotación del rival</button>
                </div>
            </div>
        </div>

        <!-- Modal Seleccionar Rotación -->
        <div class="attack-modal floating-modal" id="rotacion-modal" style="display: none;">
            <div class="notes-modal-content" style="max-width: 380px; text-align: center;">
                <div class="notes-header">
                    <h3>${icono('recargar', 18)} Rotación del Equipo</h3>
                    <button id="btn-close-rotacion" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <p id="rotacion-modal-subtitle" style="font-size: 13px; color: var(--text-muted); margin: 12px 16px;">Selecciona en qué rotación (1 a 6) se encuentra tu equipo en la cancha:</p>
                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; padding: 16px;">
                    ${[1,2,3,4,5,6].map(r => `
                        <button class="btn btn-secondary btn-select-rotacion" data-rot="${r}" style="padding: 18px; font-size: 20px; font-weight: 800; background: var(--bg-hover); border: 2px solid var(--border); color: var(--text-primary); border-radius: 8px; cursor: pointer; transition: 0.2s;">
                            R${r}
                        </button>
                    `).join('')}
                </div>
            </div>
        </div>

        <!-- Modal Notas del Partido -->
        <div class="attack-modal" id="notes-modal" style="display: none;">
            <div class="notes-modal-content" style="max-width: 500px;">
                <div class="notes-header">
                    <h3>${icono('notas', 18)} Notas del Partido</h3>
                    <button id="btn-close-notes" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div style="padding: 16px;">
                    <textarea id="partido-notas-text" class="form-input" rows="6" placeholder="Escribe aquí observaciones estratégicas, incidencias del partido..." style="width: 100%; background: var(--bg-input); color: var(--text-primary); border: 1px solid var(--border); padding: 12px; border-radius: 6px; font-family: sans-serif; font-size: 14px; resize: vertical;">${scoutingState.partido.notas || ''}</textarea>
                </div>
                <div class="notes-footer">
                    <button id="btn-save-notes" class="btn btn-primary" style="width: 100%;">${icono('guardar')} Guardar Notas</button>
                </div>
            </div>
        </div>

        <!-- Modal Rotación Inicial del Set -->
        <div class="attack-modal floating-modal" id="modal-lineup-set" style="display: none;">
            <div class="notes-modal-content" style="max-width: 480px;">
                <div class="notes-header">
                    <h3 id="lineup-modal-title">${icono('balon', 18)} Titulares y Rotación - Set 1</h3>
                    <button id="btn-close-lineup" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div style="padding: 16px;">
                    <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 16px;">
                        Escribe el dorsal o busca por nombre en cada una de las 6 posiciones para este set. Si escribes un dorsal nuevo, se creará automáticamente como jugador.
                    </p>
                    <datalist id="roster-dorsals-list"></datalist>
                    <div style="background: var(--bg-input); border: 2px solid var(--border); border-radius: 10px; padding: 14px; position: relative;">
                        <!-- Red -->
                        <div style="text-align: center; background: #ef4444; color: white; font-weight: bold; font-size: 11px; padding: 2px; border-radius: 4px; margin-bottom: 12px;">RED</div>
                        
                        <!-- Delanteros (P4, P3, P2) -->
                        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 14px;">
                            <div style="background: var(--bg-hover); padding: 8px; border-radius: 6px; text-align: center;">
                                <label style="font-size: 11px; color: var(--text-secondary); display: block; margin-bottom: 4px; font-weight: bold;">P4 (Del. Izq)</label>
                                <input type="text" autocomplete="off" class="form-input lineup-input" data-pos="4" list="roster-dorsals-list" placeholder="Nº o nombre" style="width: 100%; padding: 6px; font-weight: bold; text-align: center; background: var(--bg-input); color: var(--text-primary); border: 1px solid var(--border); border-radius: 4px;">
                                <div class="lineup-nombre" data-pos="4" style="font-size: 10px; color: var(--text-secondary); margin-top: 3px; min-height: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>
                            </div>
                            <div style="background: var(--bg-hover); padding: 8px; border-radius: 6px; text-align: center;">
                                <label style="font-size: 11px; color: var(--text-secondary); display: block; margin-bottom: 4px; font-weight: bold;">P3 (Del. Centro)</label>
                                <input type="text" autocomplete="off" class="form-input lineup-input" data-pos="3" list="roster-dorsals-list" placeholder="Nº o nombre" style="width: 100%; padding: 6px; font-weight: bold; text-align: center; background: var(--bg-input); color: var(--text-primary); border: 1px solid var(--border); border-radius: 4px;">
                                <div class="lineup-nombre" data-pos="3" style="font-size: 10px; color: var(--text-secondary); margin-top: 3px; min-height: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>
                            </div>
                            <div style="background: var(--bg-hover); padding: 8px; border-radius: 6px; text-align: center;">
                                <label style="font-size: 11px; color: var(--text-secondary); display: block; margin-bottom: 4px; font-weight: bold;">P2 (Del. Der)</label>
                                <input type="text" autocomplete="off" class="form-input lineup-input" data-pos="2" list="roster-dorsals-list" placeholder="Nº o nombre" style="width: 100%; padding: 6px; font-weight: bold; text-align: center; background: var(--bg-input); color: var(--text-primary); border: 1px solid var(--border); border-radius: 4px;">
                                <div class="lineup-nombre" data-pos="2" style="font-size: 10px; color: var(--text-secondary); margin-top: 3px; min-height: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>
                            </div>
                        </div>

                        <!-- Línea de 3m -->
                        <div style="border-top: 1px dashed var(--border); margin: 10px 0; text-align: center;"><span style="font-size: 9px; color: var(--text-muted); background: var(--bg-input); padding: 0 8px;">Línea 3 metros</span></div>

                        <!-- Zagueros (P5, P6, P1) -->
                        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 14px;">
                            <div style="background: var(--bg-hover); padding: 8px; border-radius: 6px; text-align: center;">
                                <label style="font-size: 11px; color: var(--text-secondary); display: block; margin-bottom: 4px; font-weight: bold;">P5 (Zag. Izq)</label>
                                <input type="text" autocomplete="off" class="form-input lineup-input" data-pos="5" list="roster-dorsals-list" placeholder="Nº o nombre" style="width: 100%; padding: 6px; font-weight: bold; text-align: center; background: var(--bg-input); color: var(--text-primary); border: 1px solid var(--border); border-radius: 4px;">
                                <div class="lineup-nombre" data-pos="5" style="font-size: 10px; color: var(--text-secondary); margin-top: 3px; min-height: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>
                            </div>
                            <div style="background: var(--bg-hover); padding: 8px; border-radius: 6px; text-align: center;">
                                <label style="font-size: 11px; color: var(--text-secondary); display: block; margin-bottom: 4px; font-weight: bold;">P6 (Zag. Centro)</label>
                                <input type="text" autocomplete="off" class="form-input lineup-input" data-pos="6" list="roster-dorsals-list" placeholder="Nº o nombre" style="width: 100%; padding: 6px; font-weight: bold; text-align: center; background: var(--bg-input); color: var(--text-primary); border: 1px solid var(--border); border-radius: 4px;">
                                <div class="lineup-nombre" data-pos="6" style="font-size: 10px; color: var(--text-secondary); margin-top: 3px; min-height: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>
                            </div>
                            <div style="background: rgba(59, 130, 246, 0.15); border: 1px solid #3b82f6; padding: 8px; border-radius: 6px; text-align: center;">
                                <label style="font-size: 11px; color: #60a5fa; display: block; margin-bottom: 4px; font-weight: bold;">P1 (saque)</label>
                                <input type="text" autocomplete="off" class="form-input lineup-input" data-pos="1" list="roster-dorsals-list" placeholder="Nº o nombre" style="width: 100%; padding: 6px; font-weight: bold; text-align: center; background: var(--bg-input); color: var(--text-primary); border: 1px solid #3b82f6; border-radius: 4px;">
                                <div class="lineup-nombre" data-pos="1" style="font-size: 10px; color: var(--text-secondary); margin-top: 3px; min-height: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;"></div>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="notes-footer">
                    <button id="btn-save-lineup" class="btn btn-primary" style="width: 100%;">${icono('guardar')} Confirmar Titulares del Set</button>
                </div>
            </div>
        </div>

        <!-- Modal Cambio / Sustitución de Jugador -->
        <div class="attack-modal" id="modal-cambio-jugador" style="display: none;">
            <div class="notes-modal-content" style="max-width: 450px;">
                <div class="notes-header">
                    <h3>${icono('cambio', 18)} Sustitución de Jugador</h3>
                    <button id="btn-close-cambio" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div style="padding: 16px; display: flex; flex-direction: column; gap: 14px;">
                    <div>
                        <label class="form-label" style="display:block; margin-bottom: 4px; color: #f87171; font-weight: bold;">${icono('sale')} Jugador que SALE (en pista)</label>
                        <select id="cambio-sale" class="form-input" style="width: 100%; padding: 8px; font-size: 14px; font-weight: bold;">
                        </select>
                    </div>
                    <div>
                        <label class="form-label" style="display:block; margin-bottom: 4px; color: #4ade80; font-weight: bold;">${icono('entra')} Jugador que ENTRA (dorsal del banquillo o nuevo)</label>
                        <input type="text" id="cambio-entra" class="form-input" list="banquillo-dorsals-list" autocomplete="off" placeholder="Escribe dorsal o nombre..." style="width: 100%; padding: 8px; font-size: 14px; font-weight: bold; background: var(--bg-input); color: var(--text-primary); border: 1px solid var(--border); border-radius: 6px;">
                        <datalist id="banquillo-dorsals-list"></datalist>
                    </div>
                    <div style="font-size: 12px; color: var(--text-muted); background: rgba(255,255,255,0.03); padding: 10px; border-radius: 6px; border: 1px solid var(--border);">
                        ${icono('info')} Si introduces un dorsal que no existe en la plantilla, se creará de forma automática en el equipo y en el partido.
                    </div>
                </div>
                <div class="notes-footer">
                    <button id="btn-save-cambio" class="btn btn-primary" style="width: 100%;">${icono('correcto')} Confirmar Cambio</button>
                </div>
            </div>
        </div>

        <!-- Modal Ajustes del Partido -->
        <div class="attack-modal" id="modal-ajustes-partido" style="display: none;">
            <div class="notes-modal-content" style="max-width: 500px;">
                <div class="notes-header">
                    <h3>${icono('ajustes', 18)} Ajustes del Partido</h3>
                    <button id="btn-close-ajustes" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div style="padding: 16px; display: flex; flex-direction: column; gap: 14px;">
                    <div>
                        <label class="form-label" style="display:block; margin-bottom: 4px;">Torneo / Competición</label>
                        <input type="text" id="ajustes-torneo" class="form-input" value="${scoutingState.partido.torneo || ''}" style="width: 100%;">
                    </div>
                    <div>
                        <label class="form-label" style="display:block; margin-bottom: 4px;">Fase / Jornada</label>
                        <input type="text" id="ajustes-fase" class="form-input" value="${scoutingState.partido.fase || ''}" style="width: 100%;">
                    </div>
                    <div>
                        <label class="form-label" style="display:block; margin-bottom: 4px;">Origen del Vídeo</label>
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
                    <div id="ajustes-group-youtube" style="display: none;">
                        <label class="form-label" style="display:block; margin-bottom: 4px;">Enlace de YouTube</label>
                        <input type="text" id="ajustes-youtube-url" class="form-input" placeholder="https://www.youtube.com/watch?v=..." style="width: 100%;">
                    </div>
                    <div id="ajustes-group-local" style="display: none;">
                        <label class="form-label" style="display:block; margin-bottom: 4px;">Archivo de Vídeo Local</label>
                        <div style="display: flex; gap: 8px;">
                            <input type="text" id="ajustes-local-path" class="form-input" readonly style="flex: 1; background: var(--bg-input); color: var(--text-secondary); cursor: not-allowed; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
                            <button class="btn btn-secondary" id="btn-ajustes-elegir-local" type="button">Seleccionar...</button>
                        </div>
                    </div>
                    <div style="background: rgba(255,255,255,0.03); padding: 10px 12px; border-radius: 6px; border: 1px solid var(--border); margin-top: 4px;">
                        <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; color: var(--text-primary); font-weight: 500; margin-bottom: 0; font-size: 13px;">
                            <input type="checkbox" id="ajustes-llevar-rotaciones" ${scoutingState.partido.llevar_rotaciones ? 'checked' : ''} style="width: 16px; height: 16px;">
                            ${icono('recargar')} Llevar control de rotaciones y posiciones
                        </label>
                    </div>
                    <div>
                        <label class="form-label" style="display:block; margin-bottom: 4px;">Modo de scouting</label>
                        <select id="ajustes-modo-scouting" class="form-input" style="width: 100%;">
                            <option value="simple">Simple · botones, solo nuestro equipo</option>
                            <option value="avanzado">Avanzado · por códigos, solo nuestro equipo</option>
                            <option value="complejo">Complejo · por códigos, los dos equipos</option>
                        </select>
                    </div>
                    <div id="ajustes-grupo-rival">
                        <label class="form-label" style="display:block; margin-bottom: 4px;">Plantilla del rival</label>
                        <select id="ajustes-rival-equipo" class="form-input" style="width: 100%;">
                            <option value="">Solo dorsales (se escriben al fijar su rotación)</option>
                            ${(scoutingState.equipos || []).filter(e => Number(e.id) !== Number(scoutingState.partido.equipo_id)).map(e => `<option value="${e.id}">${escapeHtml(e.nombre)}</option>`).join('')}
                        </select>
                    </div>
                    ${htmlSeccionRetransmision}
                </div>
                <div class="notes-footer">
                    <button id="btn-save-ajustes" class="btn btn-primary" style="width: 100%;">${icono('guardar')} Guardar Cambios</button>
                </div>
            </div>
        </div>

        <!-- Modal Generador de Vídeos -->
        <div class="attack-modal" id="videos-modal" style="display: none;">
            <div class="notes-modal-content" style="max-width: 640px; max-height: 92vh; display:flex; flex-direction:column;">
                <div class="notes-header">
                    <h3>${icono('video', 18)} Generador de Vídeos</h3>
                    <button id="btn-close-videos" class="btn btn-sm btn-secondary" aria-label="Cerrar">${icono('cerrar')}</button>
                </div>
                <div style="padding: 16px; display: flex; flex-direction: column; gap: 16px; overflow-y: auto;">
                    <div>
                        <label class="form-label" style="display:block; margin-bottom: 8px;">¿Qué quieres exportar?</label>
                        <div id="vid-plantillas" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(180px, 1fr)); gap:8px;">
                            ${Object.entries(PLANTILLAS_VIDEO).map(([id, p]) => `
                                <button type="button" class="vid-tpl" data-tpl="${id}" style="text-align:left; padding:10px 12px; border-radius:8px; border:2px solid var(--border); background:var(--bg-input); color:var(--text-primary); cursor:pointer; display:flex; flex-direction:column; gap:3px; transition:border-color .15s, background .15s;">
                                    <span style="font-size:18px;">${icono(p.icono, 18)}</span>
                                    <span style="font-weight:700; font-size:13px;">${p.titulo}</span>
                                    <span style="font-size:11px; color:var(--text-secondary);">${p.desc}</span>
                                </button>`).join('')}
                        </div>
                    </div>

                    <div id="vid-filtros-container" style="display: flex; flex-direction: column; gap: 12px;">
                        <div style="display: flex; gap: 12px;">
                            <div id="vid-grupo-dorsal" style="flex: 1;">
                                <label for="vid-dorsal" class="form-label" style="display:block; margin-bottom: 4px;">Jugador</label>
                                <select id="vid-dorsal" class="form-input pista-select" style="width: 100%;">
                                    <option value="">Todos los jugadores</option>
                                    ${scoutingState.roster.map(j => `<option value="${j.dorsal}">#${j.dorsal} - ${j.apellidos || j.nombre}</option>`).join('')}
                                </select>
                            </div>
                            <div id="vid-grupo-accion" style="flex: 1;">
                                <label class="form-label" style="display:block; margin-bottom: 4px;">Tipo de acción</label>
                                <select id="vid-accion" class="form-input pista-select" style="width: 100%;">
                                    <option value="">Cualquier acción</option>
                                    ${Object.entries(TIPOS_ACCION_PISTA).filter(([k]) => k !== 'cambio').map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('')}
                                </select>
                            </div>
                            <div id="vid-grupo-set" style="flex: 1;">
                                <label class="form-label" style="display:block; margin-bottom: 4px;">Set</label>
                                <select id="vid-set" class="form-input pista-select" style="width: 100%;">
                                    <option value="">Todos los sets</option>
                                    ${[1,2,3,4,5].map(s => `<option value="${s}">Set ${s}</option>`).join('')}
                                </select>
                            </div>
                        </div>
                        <label id="vid-punto-entero-wrap" style="display:none; align-items:center; gap:8px; cursor:pointer; font-size:13px;">
                            <input type="checkbox" id="vid-punto-entero">
                            <span>Exportar el punto entero de cada jugada (el rally completo, no solo la acción)</span>
                        </label>
                    </div>

                    <div style="display: flex; gap: 12px;">
                        <div style="flex: 1;">
                            <label class="form-label" style="display:block; margin-bottom: 4px;">Segundos antes de la jugada</label>
                            <input type="number" id="vid-margin-pre" class="form-input" value="4" min="0" max="20" step="0.5" style="width: 100%;">
                        </div>
                        <div style="flex: 1;">
                            <label class="form-label" style="display:block; margin-bottom: 4px;">Segundos después de la jugada</label>
                            <input type="number" id="vid-margin-post" class="form-input" value="4" min="0" max="20" step="0.5" style="width: 100%;">
                        </div>
                    </div>

                    <div style="display:flex; flex-direction:column; gap:8px;">
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:13px;">
                            <input type="checkbox" id="vid-con-marcador" checked>
                            <span>Mostrar el marcador en el vídeo</span>
                        </label>
                        ${htmlConfigMarcador()}
                        <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:13px;">
                            <input type="checkbox" id="vid-mostrar-acciones">
                            <span>Mostrar la lista de acciones del punto</span>
                        </label>
                    </div>

                    <div style="display: flex; gap: 12px;">
                        <div style="flex: 1;">
                            <label class="form-label" style="display:block; margin-bottom: 4px;">Calidad</label>
                            <select id="vid-calidad" class="form-input pista-select" style="width: 100%;">
                                <option value="alta">Alta (más peso)</option>
                                <option value="media" selected>Media</option>
                                <option value="baja">Baja (más ligero)</option>
                            </select>
                        </div>
                        <div style="flex: 1;">
                            <label class="form-label" style="display:block; margin-bottom: 4px;">Resolución</label>
                            <select id="vid-resolucion" class="form-input pista-select" style="width: 100%;">
                                <option value="">Original</option>
                                <option value="720">720p</option>
                                <option value="1080">1080p</option>
                            </select>
                        </div>
                    </div>
                    <label id="vid-portada-wrap" style="display:none; align-items:center; gap:8px; cursor:pointer; font-size:13px;">
                        <input type="checkbox" id="vid-portada">
                        <span>Añadir una portada con el nombre del partido al principio</span>
                    </label>

                    <div id="vid-preview" style="display:block; border:1px solid var(--border); border-radius:8px; padding:10px; background:rgba(15,23,42,.45);"></div>

                    <div id="vid-progress-container" style="display: none;">
                        <div style="background: var(--bg-hover); border-radius: 4px; height: 16px; overflow: hidden; border: 1px solid var(--border);">
                            <div id="vid-progress-bar" style="background: var(--accent-primary); width: 0%; height: 100%; transition: width 0.3s;"></div>
                        </div>
                        <div style="display:flex; align-items:center; justify-content:space-between; margin-top: 4px;">
                            <span id="vid-progress-text" style="font-size: 11px; color: var(--text-secondary);">0%</span>
                            <button id="btn-cancelar-video" class="btn btn-sm btn-secondary" style="color:#ef4444;">${icono('cerrar')} Cancelar</button>
                        </div>
                    </div>
                </div>
                <div class="notes-footer">
                    <button id="btn-generar-videos-run" class="btn btn-primary" style="width: 100%;">${icono('video')} Exportar Vídeo Resumen</button>
                </div>
            </div>
        </div>
    `;
}

function renderVideoPlayer() {
    const { partido } = scoutingState;
    if (!partido || !partido.video_url || partido.video_tipo === 'ninguno') {
        return `<div class="video-placeholder"><p>Sin vídeo</p></div>`;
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

    const srcUrl = partido.video_url.startsWith('http') ? partido.video_url : `local-video://video?path=${encodeURIComponent(partido.video_url)}`;
    return renderLocalVideoHtml(srcUrl);
}

function renderLocalVideoHtml(srcUrl) {
    return `
        <video id="local-video" preload="metadata"><source src="${srcUrl}"></video>
        <div class="video-controls" id="video-controls">
            <button id="btn-play-pause">${icono('reproducir')}</button>
            <div class="video-progress" id="video-progress"><div class="video-progress-bar" id="video-progress-bar"></div></div>
            <span class="video-time" id="video-time">00:00 / 00:00</span>
            <button id="btn-inicio-video" title="Elegir en qué minuto del vídeo empieza el partido (00:00:00)" aria-label="Inicio del partido">${icono('cronometro')}</button>
            <div style="display:flex; align-items:center; gap:2px; margin-left:8px; margin-right:8px;">
                <button id="btn-speed-down" style="background:transparent; border:none; color:white; cursor:pointer;" title="Reducir Velocidad">-</button>
                <span class="speed-indicator" id="speed-indicator" style="min-width:30px; text-align:center;">1x</span>
                <button id="btn-speed-up" style="background:transparent; border:none; color:white; cursor:pointer;" title="Aumentar Velocidad">+</button>
            </div>
            <button id="btn-fullscreen" title="Pantalla completa (doble clic en el vídeo). En pantalla completa , y . retroceden / avanzan un fotograma">${icono('ampliar')}</button>
        </div>
    `;
}

function togglePantallaCompleta() {
    if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
        return;
    }
    document.getElementById('video-container')?.requestFullscreen().catch(() => showToast('No se pudo poner el vídeo en pantalla completa', 'warning'));
}

const SEGUNDOS_FOTOGRAMA = 1 / 30;

function pasarFotograma(direccion) {
    const video = document.getElementById('local-video');
    if (video && !video.paused) video.pause();
    seekVideo(direccion * SEGUNDOS_FOTOGRAMA);
}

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
            estado.partido.video_inicio = await window.apiPista.fijarInicioPartidoPista(estado.partidoId, inicio, mover);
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
    return 0;
}

function changeVideoSpeed(delta) {
    const video = document.getElementById('local-video');
    if (video) {
        scoutingState.videoSpeed = Math.max(0.25, Math.min(4, (scoutingState.videoSpeed || 1) + delta));
        video.playbackRate = scoutingState.videoSpeed;
        const indicator = document.getElementById('speed-indicator');
        if (indicator) indicator.textContent = `${scoutingState.videoSpeed}x`;
        showToast(`Velocidad: ${scoutingState.videoSpeed}x`, 'info');
        return;
    }
    if (isYoutubeIframePresent()) {
        scoutingState.videoSpeed = Math.max(0.25, Math.min(4, (scoutingState.videoSpeed || 1) + delta));
        setYoutubeSpeed(scoutingState.videoSpeed);
        const indicator = document.getElementById('speed-indicator');
        if (indicator) indicator.textContent = `${scoutingState.videoSpeed}x`;
        showToast(`Velocidad: ${scoutingState.videoSpeed}x`, 'info');
    }
}

function setupVideoPlayer(container) {
    const btnIframe = document.getElementById('btn-yt-iframe');
    const btnDownload = document.getElementById('btn-yt-download');

    if (btnIframe && btnDownload) {
        btnIframe.addEventListener('click', () => {
            const ytId = getYoutubeId(scoutingState.partido.video_url);
            const videoContainer = document.getElementById('video-container');
            if (videoContainer && ytId) {
                const previo = leerPosicionVideo('pista', scoutingState.partidoId, scoutingState.partido.video_url);
                const inicio = previo?.tiempo || 0;
                const speed = previo?.speed || scoutingState.videoSpeed || 1;
                scoutingState.videoSpeed = speed;
                document.querySelector('.scouting-layout')?.classList.remove('youtube-choice-active');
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
            document.querySelector('.scouting-layout')?.classList.remove('youtube-choice-active');
            showToast('Preparando vídeo y análisis local de silbatos…', 'info');
            setupYoutubeDownload(container);
        });
        return;
    }

    const video = document.getElementById('local-video');
    if (!video) return;
    const playPause = document.getElementById('btn-play-pause');
    document.getElementById('btn-inicio-video')?.addEventListener('click', elegirInicioPartido);
    const progress = document.getElementById('video-progress');
    const progressBar = document.getElementById('video-progress-bar');

    video.addEventListener('timeupdate', () => {
        if (!video.duration || !Number.isFinite(video.duration)) return;
        const pct = (video.currentTime / video.duration) * 100;
        progressBar.style.width = pct + '%';
        pintarRelojVideo();
        guardarPosicionActual(false);
    });
    video.addEventListener('play', () => playPause.innerHTML = icono('pausa'));
    video.addEventListener('pause', () => { playPause.innerHTML = icono('reproducir'); guardarPosicionActual(true); });
    video.addEventListener('seeked', () => guardarPosicionActual(true));
    playPause.addEventListener('click', () => video.paused ? video.play() : video.pause());
    document.getElementById('btn-fullscreen')?.addEventListener('click', togglePantallaCompleta);
    video.addEventListener('dblclick', togglePantallaCompleta);
    progress.addEventListener('click', (e) => {
        if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
        const rect = progress.getBoundingClientRect();
        const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        video.currentTime = pct * video.duration;
    });

    video.addEventListener('keydown', (e) => {
        if (e.key === keyFor('pista', 'video-backward')) { e.preventDefault(); seekVideo(-(getPrefs().videoSeekSeconds || 5)); }
        else if (e.key === keyFor('pista', 'video-forward')) { e.preventDefault(); seekVideo(getPrefs().videoSeekSeconds || 5); }
        else if (e.key === keyFor('pista', 'video-play')) { e.preventDefault(); toggleVideoPlayPause(); }
    });

    const speedDown = document.getElementById('btn-speed-down');
    const speedUp = document.getElementById('btn-speed-up');
    const speedIndicator = document.getElementById('speed-indicator');
    if (speedDown) speedDown.addEventListener('click', () => changeVideoSpeed(-0.25));
    if (speedUp) speedUp.addEventListener('click', () => changeVideoSpeed(0.25));
    if (speedIndicator) speedIndicator.textContent = `${scoutingState.videoSpeed || 1}x`;
    video.playbackRate = scoutingState.videoSpeed || 1;

    const previo = leerPosicionVideo('pista', scoutingState.partidoId, scoutingState.partido.video_url);
    if (previo) {
        const speed = previo.speed || scoutingState.videoSpeed || 1;
        aplicarPosicionEnVideo(video, previo.tiempo, {
            speed,
            onAplicado: () => {
                scoutingState.videoSpeed = speed;
                if (speedIndicator) speedIndicator.textContent = `${speed}x`;
            }
        });
    }
    iaController?.actualizarOverlay();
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

    const onYt = window.apiPista?.onYtProgress || window.api?.onYtProgress;
    if (onYt) {
        onYt((prog) => {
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

        if (videoContainer) mostrarVideoLocal(localUrl);
    } catch (err) {
        if (statusMsg) statusMsg.textContent = `Error al descargar: ${err.message}`;
        if (progressBar) { progressBar.style.width = '0%'; progressBar.style.background = '#f44'; }
    }
}

function setupActionPanelEvents(container) {
    container.addEventListener('click', (e) => {
        if (e.target.closest('[data-abrir-guia-codigos]')) {
            abrirGuiaCodigos(getPrefs().sistemaCodigos);
            return;
        }
        const btn = e.target.closest('button');
        if (btn) btn.blur();
    });

    document.getElementById('btn-iniciar-rotacion-banner')?.addEventListener('click', () => {
        const local = scoutingState.rotacionesIniciales?.[scoutingState.setActual];
        if (isRivalRotationPending() && local && Object.keys(local).length) openLineupRivalModal();
        else openLineupSetModal();
    });

    // Dorsales
    const dorsalGrid = document.getElementById('dorsal-grid');
    dorsalGrid?.addEventListener('click', (e) => {
        const btn = e.target.closest('.dorsal-btn');
        if (btn) {
            scoutingState.dorsalSeleccionado = parseInt(btn.dataset.dorsal);
            if (btn.dataset.libero) {
                scoutingState.liberoActivo = scoutingState.dorsalSeleccionado;
                guardarLiberos();
            }
            updateUI();
        }
    });
    dorsalGrid?.addEventListener('contextmenu', (e) => {
        const btn = e.target.closest('.dorsal-btn[data-libero]');
        if (!btn) return;
        e.preventDefault();
        menuLibero(e.clientX, e.clientY, parseInt(btn.dataset.dorsal));
    });

    // Acciones
    const actions = document.getElementById('action-buttons');
    actions?.addEventListener('click', (e) => {
        const btn = e.target.closest('.action-btn');
        if (btn) {
            scoutingState.tipoAccion = btn.dataset.action;
            autoSeleccionarSacador();
            scoutingState.subtipo = null;
            scoutingState.zonaOrigen = 0;
            scoutingState.zonaDestino = 0;
            scoutingState.subzonaDestino = '';
            updateUI();
        }
    });

    // Zonas rápidas en modo simple
    document.getElementById('zonas-simple-container')?.addEventListener('click', (e) => {
        const btnZ = e.target.closest('[data-campo-zona]');
        if (btnZ) {
            const z = Number(btnZ.dataset.zona);
            const clave = btnZ.dataset.campoZona === 'origen' ? 'zonaOrigen' : 'zonaDestino';
            scoutingState[clave] = scoutingState[clave] === z ? 0 : z;
            updateUI();
            return;
        }
        const btnSub = e.target.closest('[data-subzona]');
        if (btnSub) {
            const s = btnSub.dataset.subzona;
            scoutingState.subzonaDestino = scoutingState.subzonaDestino === s ? '' : s;
            updateUI();
            return;
        }
        if (e.target.closest('[data-limpiar-zonas]')) {
            scoutingState.zonaOrigen = 0;
            scoutingState.zonaDestino = 0;
            scoutingState.subzonaDestino = '';
            updateUI();
        }
    });

    // Subtipos
    const subs = document.getElementById('subtype-buttons');
    if (subs) {
        subs.addEventListener('click', (e) => {
            const btn = e.target.closest('.subtype-btn');
            if (btn) {
                scoutingState.subtipo = btn.dataset.sub;
                updateUI();
            }
        });
    }

    // Selector de zonas en modo simple
    const zonasContainer = document.getElementById('zonas-simple-container');
    const zonasSelector = document.getElementById('zonas-simple-selector');
    if (zonasContainer && zonasSelector) {
        const admiteZona = ['saque', 'recepcion', 'ataque', 'defensa', 'freeball'].includes(scoutingState.tipoAccion);
        zonasContainer.style.display = admiteZona ? 'block' : 'none';
        if (admiteZona) zonasSelector.innerHTML = renderizarSelectorZonaRapido(scoutingState);
    }

    // Resultados
    const res = document.getElementById('resultado-buttons');
    if (res) {
        res.addEventListener('click', (e) => {
            const btn = e.target.closest('.res-btn');
            if (btn) {
                if (scoutingState.dorsalInput) {
                    clearTimeout(scoutingState.dorsalTimer);
                    scoutingState.dorsalSeleccionado = parseInt(scoutingState.dorsalInput, 10);
                    scoutingState.dorsalInput = '';
                }
                const resultado = btn.dataset.res;
                guardarAccion(resultado);
            }
        });
    }

    // Rotación
    document.getElementById('btn-rotar').addEventListener('click', (e) => {
        e.stopPropagation();
        scoutingState.rotacionActual = rotarAdelante(scoutingState.rotacionActual);
        updateUI();
    });

    document.getElementById('box-rotacion')?.addEventListener('click', () => {
        if (scoutingState.partido.llevar_rotaciones) {
            openLineupSetModal();
        } else {
            abrirModalFlotante(document.getElementById('rotacion-modal'));
        }
    });

    document.getElementById('btn-cambio-jugador')?.addEventListener('click', () => {
        if (isRotationPending()) {
            showToast('Primero debes configurar la rotación y titulares del set', 'warning');
            return;
        }
        openCambioModal();
    });
    document.getElementById('btn-edit-lineup-set')?.addEventListener('click', () => openLineupSetModal());
    document.getElementById('btn-lineup-rival')?.addEventListener('click', () => openLineupRivalModal());
    document.getElementById('btn-rotar-prev')?.addEventListener('click', () => {
        scoutingState.rotacionActual = rotarAtras(scoutingState.rotacionActual);
        updateUI();
    });
    document.getElementById('btn-rotar-next')?.addEventListener('click', () => {
        scoutingState.rotacionActual = rotarAdelante(scoutingState.rotacionActual);
        updateUI();
    });
    attachCourtPlayerEvents();
    
    // Marcador manual
    document.getElementById('score-local').addEventListener('click', (e) => updateScore('local', 1));
    document.getElementById('score-local').addEventListener('contextmenu', (e) => { e.preventDefault(); updateScore('local', -1); });
    document.getElementById('score-rival').addEventListener('click', (e) => updateScore('rival', 1));
    document.getElementById('score-rival').addEventListener('contextmenu', (e) => { e.preventDefault(); updateScore('rival', -1); });

    document.getElementById('server-local').addEventListener('click', () => cambiarSaque('local'));
    document.getElementById('server-rival').addEventListener('click', () => cambiarSaque('rival'));

    // Botones de cabecera
    document.getElementById('btn-finalizar-set')?.addEventListener('click', () => finalizarSet());

    document.getElementById('btn-ver-informe')?.addEventListener('click', async () => {
        await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
            resultado: `${scoutingState.marcadorLocal}-${scoutingState.marcadorRival}`
        });
        capturarEstadoVideoAlSalir();
        limpiarShortcuts();
        router.navigate('informe-pista', { partidoId: scoutingState.partidoId, origen: 'scouting-pista' });
    });

    document.getElementById('btn-notas-partido')?.addEventListener('click', () => {
        document.getElementById('notes-modal').style.display = 'flex';
        scoutingState.wizardModalAbierto = true;
    });

    document.getElementById('btn-ajustes-partido')?.addEventListener('click', () => {
        const p = scoutingState.partido;
        if (p) {
            const inputTorneo = document.getElementById('ajustes-torneo');
            const inputFase = document.getElementById('ajustes-fase');
            const checkRot = document.getElementById('ajustes-llevar-rotaciones');
            if (inputTorneo) inputTorneo.value = p.torneo || '';
            if (inputFase) inputFase.value = p.fase || '';
            if (checkRot) checkRot.checked = !!p.llevar_rotaciones;
            const selModo = document.getElementById('ajustes-modo-scouting');
            if (selModo) selModo.value = ['avanzado', 'complejo'].includes(p.modo_scouting) ? p.modo_scouting : 'simple';
            const selRival = document.getElementById('ajustes-rival-equipo');
            if (selRival) selRival.value = p.rival_equipo_id ? String(p.rival_equipo_id) : '';
            const grupoRival = document.getElementById('ajustes-grupo-rival');
            if (grupoRival) grupoRival.style.display = selModo?.value === 'complejo' ? 'block' : 'none';

            const tipo = p.video_tipo || 'ninguno';
            const targetRadio = document.querySelector(`input[name="ajustes-video-tipo"][value="${tipo}"]`) || document.querySelector(`input[name="ajustes-video-tipo"][value="ninguno"]`);
            if (targetRadio) targetRadio.checked = true;

            const groupYoutube = document.getElementById('ajustes-group-youtube');
            const groupLocal = document.getElementById('ajustes-group-local');
            if (groupYoutube) groupYoutube.style.display = tipo === 'youtube' ? 'block' : 'none';
            if (groupLocal) groupLocal.style.display = tipo === 'local' ? 'block' : 'none';

            const inputYoutubeUrl = document.getElementById('ajustes-youtube-url');
            const inputLocalPath = document.getElementById('ajustes-local-path');
            if (tipo === 'youtube' && inputYoutubeUrl) inputYoutubeUrl.value = p.video_url || '';
            else if (inputYoutubeUrl) inputYoutubeUrl.value = '';
            if (tipo === 'local' && inputLocalPath) inputLocalPath.value = p.video_url || '';
            else if (inputLocalPath) inputLocalPath.value = '';
        }
        document.getElementById('modal-ajustes-partido').style.display = 'flex';
        scoutingState.wizardModalAbierto = true;
    });

    document.getElementById('btn-generador-videos')?.addEventListener('click', () => {
        document.getElementById('videos-modal').style.display = 'flex';
        scoutingState.wizardModalAbierto = true;
    });

    document.getElementById('btn-guardar-partido')?.addEventListener('click', async () => {
        await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
            resultado: `${scoutingState.marcadorLocal}-${scoutingState.marcadorRival}`
        });
        showToast('Partido guardado con éxito', 'success');
    });

    document.getElementById('btn-exportar-partido')?.addEventListener('click', async () => {
        try {
            await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
                resultado: `${scoutingState.marcadorLocal}-${scoutingState.marcadorRival}`
            });
            const estadoScouting = {
                liberos: {
                    activo: scoutingState.liberoActivo,
                    defensa: scoutingState.liberoDefensa,
                    recepcion: scoutingState.liberoRecepcion
                },
                liberosRival: getCfgLiberosRival(),
                saquesIniciales: getSaquesIniciales()
            };
            const ok = await window.apiPista.exportPartidoPista(scoutingState.partidoId, estadoScouting);
            if (ok) showToast('Partido exportado. Impórtalo en otro PC para continuar el scouting.', 'success');
        } catch (err) {
            showToast(err.message || 'Error al exportar el partido', 'error');
        }
    });

    // Deshacer
    document.getElementById('btn-undo').addEventListener('click', () => deshacerUltimaJugada());

    document.getElementById('btn-volver').addEventListener('click', () => {
        capturarEstadoVideoAlSalir();
        limpiarShortcuts();
        router.navigate('dashboard-pista');
    });
}

// Cierra el set actual (acción fin_set) y prepara el siguiente. Con confirmado no vuelve a preguntar.
async function finalizarSet({ confirmado = false } = {}) {
    if (isRotationPending()) {
        showToast('El set actual no ha sido iniciado (falta configurar rotación)', 'warning');
        return;
    }
    if (scoutingState.marcadorLocal === scoutingState.marcadorRival) {
        showToast('El marcador está empatado. Imposible finalizar set.', 'error');
        return;
    }
    const ganadorLocal = scoutingState.marcadorLocal > scoutingState.marcadorRival;
    const nombreGanador = ganadorLocal ? (scoutingState.partido.equipo_nombre || 'Local') : (scoutingState.partido.rival_nombre || 'Rival');
    
    if (!confirmado && !confirm(`¿Finalizar el Set ${scoutingState.setActual}?\n\nVictoria para: ${nombreGanador} (${scoutingState.marcadorLocal}-${scoutingState.marcadorRival})`)) {
        return;
    }
    
    await window.apiPista.createAccionPista({
        partido_id: scoutingState.partidoId,
        dorsal: 0,
        rotacion: getRotacionEfectiva(),
        tipo_accion: 'fin_set',
        subtipo: 'Ganador Set',
        resultado: ganadorLocal ? 'local' : 'rival',
        set_numero: scoutingState.setActual,
        marcador_local: scoutingState.marcadorLocal.toString(),
        marcador_rival: scoutingState.marcadorRival.toString(),
        video_timestamp: getVideoTimestamp(),
        equipo_al_saque: scoutingState.equipoAlSaque
    });

    // el set cerrado y el marcador a cero, a la vez: la retransmisión no debe ver uno sin el otro
    scoutingState.acciones = await window.apiPista.getAccionesPista(scoutingState.partidoId);
    scoutingState.setActual++;
    scoutingState.marcadorLocal = 0;
    scoutingState.marcadorRival = 0;
    scoutingState.equipoAlSaque = saqueAlternado(scoutingState.setActual - 1);
    setSaqueInicial(scoutingState.setActual, scoutingState.equipoAlSaque);
    
    await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
        resultado: `${scoutingState.marcadorLocal}-${scoutingState.marcadorRival}`
    });

    updateUI();
    refreshTimelineAndStats();
    const sacaNuevoSet = scoutingState.equipoAlSaque === 'local' ? (scoutingState.partido.equipo_nombre || 'Local') : (scoutingState.partido.rival_nombre || 'Rival');
    let avisoCampo = '';
    if (esModoAvanzado()) {
        const cfgIA = normalizarIaConfig(scoutingState.partido.ia_config);
        const ladoNuevo = ladoEquipoEnAccion(cfgIA, scoutingState.setActual, 0, 0);
        avisoCampo = ` Campo: ${ladoNuevo === 'cerca' ? 'Cerca de cámara' : 'Lejos de cámara'}.`;
        iaController?.actualizarOverlay();
    }
    showToast(`Set finalizado. ¡Comienza el Set ${scoutingState.setActual}! Saca ${sacaNuevoSet}.${avisoCampo} Configura la rotación.`, 'success');
    
    if (scoutingState.partido.llevar_rotaciones) {
        scoutingState.rotacionActual = 1;
        updateUI();
    } else {
        abrirModalFlotante(document.getElementById('rotacion-modal'));
    }
}

// Al llegar a 25 (15 en el quinto set) con dos de ventaja se ofrece cerrar el set.
function comprobarFinDeSet() {
    const l = Number(scoutingState.marcadorLocal) || 0;
    const r = Number(scoutingState.marcadorRival) || 0;
    const objetivo = Number(scoutingState.setActual) >= 5 ? 15 : 25;
    if (Math.max(l, r) < objetivo || Math.abs(l - r) < 2) return;
    preguntarFinDeSet(l > r ? 'local' : 'rival', l, r);
}

function preguntarFinDeSet(ganador, l, r) {
    if (document.getElementById('aviso-fin-set')) return;
    const overlay = document.createElement('div');
    overlay.id = 'aviso-fin-set';
    overlay.className = 'aviso-fin-set';
    overlay.innerHTML = `<div class="card aviso-fin-set-tarjeta">
        <div style="font-size:34px;">${icono('bandera', 36)}</div>
        <h3>Fin del Set ${scoutingState.setActual}</h3>
        <p>Gana <strong>${escapeHtml(nombreEquipo(ganador))}</strong> ${l}-${r}</p>
        <div class="aviso-fin-set-botones">
            <button class="btn btn-primary" data-fin="si">Finalizar set (Intro)</button>
            <button class="btn btn-secondary" data-fin="no">Seguir anotando (Esc)</button>
        </div></div>`;
    const cerrar = (finalizar) => {
        document.removeEventListener('keydown', teclas, true);
        overlay.remove();
        scoutingState.wizardModalAbierto = false;
        if (finalizar) finalizarSet({ confirmado: true });
        else setTimeout(() => document.getElementById('codigos-input')?.focus(), 0);
    };
    const teclas = (e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        cerrar(e.key === 'Enter');
    };
    overlay.addEventListener('click', (e) => {
        const b = e.target.closest('[data-fin]');
        if (b) cerrar(b.dataset.fin === 'si');
    });
    document.addEventListener('keydown', teclas, true);
    scoutingState.wizardModalAbierto = true;
    document.body.appendChild(overlay);
}

function limpiarShortcuts() {
    if (keyHandler) {
        document.removeEventListener('keydown', keyHandler);
        keyHandler = null;
    }
    if (speedHoldHandler) {
        document.removeEventListener('keydown', speedHoldHandler.down);
        document.removeEventListener('keyup',   speedHoldHandler.up);
        speedHoldHandler = null;
    }
    teardownYoutubeTracking();
}

async function updateScore(team, delta) {
    if (isRotationPending()) {
        showToast(`No puedes modificar el marcador en el Set ${scoutingState.setActual} hasta configurar la rotación inicial`, 'warning');
        return;
    }
    const curLocal = parseInt(scoutingState.marcadorLocal || 0, 10);
    const curRival = parseInt(scoutingState.marcadorRival || 0, 10);
    const d = parseInt(delta, 10);

    const score = applyScoreDelta(
        { local: curLocal, rival: curRival },
        team === 'local' ? { local: d, rival: 0 } : { local: 0, rival: d }
    );
    scoutingState.marcadorLocal = score.local;
    scoutingState.marcadorRival = score.rival;
    await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
        resultado: `${scoutingState.marcadorLocal}-${scoutingState.marcadorRival}`
    });
    updateUI();
    if (d > 0) comprobarFinDeSet();
}

function updateUI() {
    retransmision.avisar(claveRetransmision());
    const pending = isRotationPending();
    const statsContainer = document.getElementById('stats-controls-container');
    const pendingBanner = document.getElementById('rotation-pending-banner');
    if (statsContainer && pendingBanner) {
        statsContainer.style.display = pending ? 'none' : 'block';
        pendingBanner.style.display = pending ? 'block' : 'none';
        const pSet = document.getElementById('pending-set-num');
        const pBtnSet = document.getElementById('pending-btn-set-num');
        if (pSet) pSet.textContent = scoutingState.setActual;
        if (pBtnSet) pBtnSet.textContent = scoutingState.setActual;
    }

    // Dorsales (los líberos se repintan: activo, defensa y recepción cambian con el saque)
    aplicarLiberoPorSaque();
    const gridDorsales = document.getElementById('dorsal-grid');
    if (gridDorsales && getLiberosRoster().length > 0) gridDorsales.innerHTML = renderDorsalesGrid();
    document.querySelectorAll('.dorsal-btn').forEach(b => {
        b.classList.toggle('active', parseInt(b.dataset.dorsal) === scoutingState.dorsalSeleccionado);
    });

    // Acciones
    document.querySelectorAll('.action-btn').forEach(b => {
        b.classList.toggle('selected', b.dataset.action === scoutingState.tipoAccion);
    });

    // Subtipos (render dinámico)
    const subContainer = document.getElementById('subtipo-container');
    const subBtns = document.getElementById('subtype-buttons');
    if (subContainer && subBtns) {
        if (scoutingState.tipoAccion && SUBTIPOS_PISTA[scoutingState.tipoAccion]) {
            subContainer.style.display = 'block';
            subBtns.innerHTML = renderSubtipos();
        } else {
            subContainer.style.display = 'none';
            scoutingState.subtipo = null;
        }
    }

    // Selector de zonas en modo simple
    const zonasContainer = document.getElementById('zonas-simple-container');
    const zonasSelector = document.getElementById('zonas-simple-selector');
    if (zonasContainer && zonasSelector) {
        const admiteZona = ['saque', 'recepcion', 'ataque', 'defensa', 'freeball'].includes(scoutingState.tipoAccion);
        zonasContainer.style.display = admiteZona ? 'block' : 'none';
        if (admiteZona) zonasSelector.innerHTML = renderizarSelectorZonaRapido(scoutingState);
    }

    // Resultados
    const resContainer = document.getElementById('resultados-container');
    const resBtns = document.getElementById('resultado-buttons');
    if (resContainer && resBtns) {
        if (scoutingState.tipoAccion) {
            resContainer.style.display = 'block';
            resBtns.innerHTML = renderResultados();
        } else {
            resContainer.style.display = 'none';
        }
    }

    // Texto Actual
    let text = [];
    if (scoutingState.dorsalInput) text.push(`Dorsal: ${scoutingState.dorsalInput}...`);
    else if (scoutingState.dorsalSeleccionado) text.push(`#${scoutingState.dorsalSeleccionado}`);
    if (scoutingState.tipoAccion && TIPOS_ACCION_PISTA[scoutingState.tipoAccion]) text.push(TIPOS_ACCION_PISTA[scoutingState.tipoAccion].label);
    if (scoutingState.subtipo) text.push(scoutingState.subtipo);
    const currTextEl = document.getElementById('current-action-text');
    if (currTextEl) currTextEl.textContent = text.join(' > ') || 'Selecciona Dorsal...';

    // Marcador y Saque
    const setLabelEl = document.getElementById('set-label');
    const scoreLocalEl = document.getElementById('score-local');
    const scoreRivalEl = document.getElementById('score-rival');
    const serverLocalEl = document.getElementById('server-local');
    const serverRivalEl = document.getElementById('server-rival');
    const labelRotEl = document.getElementById('label-rotacion');

    if (setLabelEl) {
        if (pending) {
            setLabelEl.innerHTML = `${icono('espera')} SET ${scoutingState.setActual} (NO INICIADO)`;
            setLabelEl.style.color = '#facc15';
            setLabelEl.style.borderColor = '#facc15';
            setLabelEl.style.background = 'rgba(234, 179, 8, 0.15)';
        } else {
            setLabelEl.textContent = `SET ${scoutingState.setActual}`;
            setLabelEl.style.color = '';
            setLabelEl.style.borderColor = '';
            setLabelEl.style.background = '';
        }
    }

    const setsScoreEl = document.getElementById('sets-score');
    if (setsScoreEl) setsScoreEl.textContent = `(${getMarcadorSets().local}-${getMarcadorSets().rival})`;

    if (scoreLocalEl) {
        scoreLocalEl.textContent = scoutingState.marcadorLocal;
        scoreLocalEl.style.opacity = pending ? '0.4' : '1';
        scoreLocalEl.style.pointerEvents = pending ? 'none' : 'auto';
    }
    if (scoreRivalEl) {
        scoreRivalEl.textContent = scoutingState.marcadorRival;
        scoreRivalEl.style.opacity = pending ? '0.4' : '1';
        scoreRivalEl.style.pointerEvents = pending ? 'none' : 'auto';
    }
    if (serverLocalEl) {
        const isLocalActive = !pending && scoutingState.equipoAlSaque === 'local';
        serverLocalEl.classList.toggle('active', isLocalActive);
        serverLocalEl.style.opacity = pending ? '0.2' : (isLocalActive ? '1' : '0.2');
        serverLocalEl.style.pointerEvents = pending ? 'none' : 'auto';
    }
    if (serverRivalEl) {
        const isRivalActive = !pending && scoutingState.equipoAlSaque === 'rival';
        serverRivalEl.classList.toggle('active', isRivalActive);
        serverRivalEl.style.opacity = pending ? '0.2' : (isRivalActive ? '1' : '0.2');
        serverRivalEl.style.pointerEvents = pending ? 'none' : 'auto';
    }
    if (labelRotEl) labelRotEl.textContent = 'R' + getRotacionEfectiva();

    const rivalCourt = document.getElementById('rival-court-widget');
    if (rivalCourt) rivalCourt.innerHTML = renderRivalCourtContenido();
    const rotRival = document.getElementById('court-rot-rival');
    if (rotRival) rotRival.textContent = textoRotacionRival();
    const liberoLocal = document.getElementById('court-libero-local');
    if (liberoLocal) liberoLocal.textContent = textoLiberoLocal();
    refrescarModulos();

    const frontRow = document.getElementById('court-row-front');
    const backRow = document.getElementById('court-row-back');
    if (frontRow && backRow) {
        const courtSet = document.getElementById('court-set-label');
        const courtRot = document.getElementById('court-rot-label');
        if (courtSet) courtSet.textContent = scoutingState.setActual;
        if (courtRot) courtRot.textContent = 'R' + getRotacionEfectiva();
        frontRow.innerHTML = `${renderCourtPlayerCircle(4)}${renderCourtPlayerCircle(3)}${renderCourtPlayerCircle(2)}`;
        backRow.innerHTML = `${renderCourtPlayerCircle(5)}${renderCourtPlayerCircle(6)}${renderCourtPlayerCircle(1)}`;
        attachCourtPlayerEvents();
    }
}

// La primera acción de un punto debe ser el saque si sacamos nosotros, o la recepción si saca
// el rival. Si no lo es, se avisa (probable saque sin apuntar o saque mal marcado).
function confirmarInicioDePunto() {
    const tipo = scoutingState.tipoAccion;
    if (['rival', 'error_general', 'cambio', 'tiempo_muerto', 'fin_set'].includes(tipo)) return true;

    const previas = (scoutingState.acciones || []).filter(a =>
        Number(a.set_numero) === Number(scoutingState.setActual)
        && !['cambio', 'tiempo_muerto', 'fin_set'].includes(a.tipo_accion));
    const ultima = previas[previas.length - 1];
    const primeraDelPunto = !ultima
        || (Number(ultima.marcador_local) + Number(ultima.marcador_rival)
            !== Number(ultima.marcador_pre_local) + Number(ultima.marcador_pre_rival));
    if (!primeraDelPunto) return true;

    const sacamos = scoutingState.equipoAlSaque === 'local';
    const esperada = sacamos ? 'saque' : 'recepcion';
    if (tipo === esperada) return true;

    return confirm(sacamos
        ? 'Sacamos nosotros, pero la primera acción del punto no es un saque.\n¿Guardarla igualmente?\n(Si en realidad saca el rival, cancela y cambia el saque con el balón del marcador.)'
        : 'Saca el rival, pero la primera acción del punto no es una recepción.\n¿Guardarla igualmente?\n(Si en realidad sacamos nosotros, cancela y cambia el saque con el balón del marcador.)');
}

async function guardarAccion(resultado) {
    if (isRotationPending()) {
        showToast(`No puedes registrar stats en el Set ${scoutingState.setActual} hasta que configures la rotación inicial`, 'warning');
        return;
    }
    if (!scoutingState.tipoAccion) {
        showToast('Falta seleccionar una acción', 'warning');
        return;
    }

    autoSeleccionarSacador();
    if (scoutingState.dorsalSeleccionado === null || scoutingState.dorsalSeleccionado === undefined || scoutingState.dorsalSeleccionado === '') {
        if (scoutingState.tipoAccion === 'rival' || scoutingState.tipoAccion === 'error_general') {
            scoutingState.dorsalSeleccionado = 0;
        } else {
            showToast('Falta seleccionar un dorsal', 'warning');
            return;
        }
    }
    if (jugadorFueraDeCampo('local', scoutingState.dorsalSeleccionado)) {
        showToast(`El #${scoutingState.dorsalSeleccionado} no está en el campo. Si ha entrado, haz antes el cambio.`, 'error');
        return;
    }

    if (!confirmarInicioDePunto()) return;

    const time = getVideoTimestamp();
    const rotacionAccion = scoutingState.rotacionActual;
    const rotacionEfectivaAccion = getRotacionEfectiva();
    const marcadorPreLocal = scoutingState.marcadorLocal;
    const marcadorPreRival = scoutingState.marcadorRival;
    
    // Auto score y rotación: misma lógica que usa la app de tablet (scoring-pista.js).
    const { anota: scored, resultado: resultadoNormalizado, subtipo: subtipoAuto } = resolverPunto(scoutingState.tipoAccion, resultado, scoutingState.subtipo);
    resultado = resultadoNormalizado;
    if (subtipoAuto) scoutingState.subtipo = subtipoAuto;

    const estado = aplicarPunto({
        marcadorLocal: scoutingState.marcadorLocal,
        marcadorRival: scoutingState.marcadorRival,
        equipoAlSaque: scoutingState.equipoAlSaque,
        rotacionActual: scoutingState.rotacionActual
    }, scored);
    scoutingState.marcadorLocal = estado.marcadorLocal;
    scoutingState.marcadorRival = estado.marcadorRival;
    scoutingState.equipoAlSaque = estado.equipoAlSaque;
    scoutingState.rotacionActual = estado.rotacionActual;

    const subDefecto = (SUBTIPOS_PISTA[scoutingState.tipoAccion] || []).find(sub => sub.key === getPrefs().subtiposPorDefecto?.[scoutingState.tipoAccion]);
    let subtipo = scoutingState.subtipo || subDefecto?.label || '';
    const posicionActual = scoutingState.tipoAccion === 'ataque'
        ? getCurrentPositionForDorsal(scoutingState.dorsalSeleccionado, rotacionAccion)
        : null;
    const esAtaqueZaguero = posicionActual === 1 || posicionActual === 5 || posicionActual === 6;
    if (esAtaqueZaguero && !/zaguero/i.test(subtipo)) {
        subtipo = subtipo ? `${subtipo} · Zaguero` : 'Zaguero';
    }

    const accionData = {
        partido_id: scoutingState.partidoId,
        set_numero: scoutingState.setActual,
        marcador_local: scoutingState.marcadorLocal,
        marcador_rival: scoutingState.marcadorRival,
        marcador_pre_local: marcadorPreLocal,
        marcador_pre_rival: marcadorPreRival,
        dorsal: scoutingState.dorsalSeleccionado,
        rotacion: rotacionEfectivaAccion,
        tipo_accion: scoutingState.tipoAccion,
        subtipo,
        resultado: resultado,
        equipo_al_saque: scoutingState.equipoAlSaque,
        video_timestamp: time,
        zona_origen: scoutingState.zonaOrigen || 0,
        zona_destino: scoutingState.zonaDestino || 0,
        subzona_destino: scoutingState.subzonaDestino || ''
    };
    // Punto de este set según ya llevamos guardado, para reconstruir el marcador punto a punto sin ambigüedad.
    const previasDelSet = (scoutingState.acciones || []).filter(a => Number(a.set_numero) === scoutingState.setActual);
    const sig = siguientePunto(previasDelSet, accionData.equipo_al_saque);
    accionData.punto_num = sig.punto_num;
    accionData.saque_inicio = sig.saque_inicio;

    try {
        await window.apiPista.createAccionPista(accionData);
        
        await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
            resultado: `${scoutingState.marcadorLocal}-${scoutingState.marcadorRival}`
        });

        scoutingState.tipoAccion = null;
        scoutingState.subtipo = null;
        scoutingState.dorsalSeleccionado = null;
        scoutingState.zonaOrigen = 0;
        scoutingState.zonaDestino = 0;
        scoutingState.subzonaDestino = '';
        
        scoutingState.acciones = await window.apiPista.getAccionesPista(scoutingState.partidoId);
        
        updateUI();
        refreshTimelineAndStats();
        
        const actionPanel = document.querySelector('.action-panel');
        if (actionPanel) {
            actionPanel.classList.add('action-flash');
            setTimeout(() => actionPanel.classList.remove('action-flash'), 400);
        }
        if (scored) comprobarFinDeSet();
    } catch (e) {
        showToast('Error al guardar: ' + e.message, 'error');
    }
}

function preguntarRolNuevoJugador({ dorsalEntra, dorsalSale, rolSaliente, motivo }) {
    const roles = [
        { id: 'colocador', label: 'Colocador' },
        { id: 'opuesto', label: 'Opuesto' },
        { id: 'receptor', label: 'Receptor' },
        { id: 'central', label: 'Central' }
    ];
    const porDefecto = roles.some(r => r.id === rolSaliente) ? rolSaliente : 'opuesto';
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'aviso-fin-set';
        overlay.innerHTML = `<div class="card aviso-fin-set-tarjeta" style="min-width:340px;">
            <h3>${icono('recargar', 18)} Rol de #${escapeHtml(String(dorsalEntra))}</h3>
            <p style="margin:0 0 14px;">${escapeHtml(motivo)}</p>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                ${roles.map((r, i) => `
                    <button type="button" class="btn ${r.id === porDefecto ? 'btn-primary' : 'btn-secondary'}" data-rol="${r.id}">
                        <b>${i + 1}</b> ${r.label}${r.id === rolSaliente && dorsalSale ? ` (como #${dorsalSale})` : ''}
                    </button>
                `).join('')}
            </div>
            <p class="modulo-nota" style="margin-top:10px;">Pulsa 1-4 o haz clic · Intro usa el rol marcado.</p>
        </div>`;
        const cerrar = (rol) => {
            document.removeEventListener('keydown', teclas, true);
            overlay.remove();
            scoutingState.wizardModalAbierto = false;
            resolve(rol || porDefecto);
        };
        const teclas = (e) => {
            if (e.key === 'Escape' || e.key === 'Enter') {
                e.preventDefault(); e.stopPropagation(); cerrar(porDefecto); return;
            }
            const idx = Number(e.key) - 1;
            if (idx >= 0 && idx < roles.length) {
                e.preventDefault(); e.stopPropagation(); cerrar(roles[idx].id);
            }
        };
        overlay.addEventListener('click', (e) => {
            const b = e.target.closest('[data-rol]');
            if (b) cerrar(b.dataset.rol);
        });
        document.addEventListener('keydown', teclas, true);
        scoutingState.wizardModalAbierto = true;
        document.body.appendChild(overlay);
    });
}

// Electron no soporta window.prompt: se pregunta con un pequeño diálogo propio.
function preguntarEquipo(pregunta, { cancelable = true } = {}) {
    const local = scoutingState.partido.equipo_nombre || 'Local';
    const rival = scoutingState.partido.rival_nombre || 'Rival';
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,.6); display:flex; align-items:center; justify-content:center; z-index:10000;';
        overlay.innerHTML = `<div class="card" style="padding:20px; min-width:300px; text-align:center;">
            <p style="margin:0 0 16px; font-weight:600;">${pregunta}</p>
            <div style="display:flex; gap:8px; justify-content:center;">
                <button class="btn btn-primary" data-eq="local">${local} (L)</button>
                <button class="btn btn-primary" data-eq="rival">${rival} (R)</button>
                ${cancelable ? '<button class="btn btn-secondary" data-eq="">Cancelar (Esc)</button>' : ''}
            </div></div>`;
        const cerrar = (equipo) => {
            document.removeEventListener('keydown', teclas, true);
            overlay.remove();
            scoutingState.wizardModalAbierto = false;
            resolve(equipo || null);
        };
        const teclas = (e) => {
            const k = e.key.toLowerCase();
            if (!['l', 'r', 'escape'].includes(k)) return;
            if (k === 'escape' && !cancelable) return;
            e.preventDefault(); e.stopPropagation();
            cerrar(k === 'l' ? 'local' : (k === 'r' ? 'rival' : null));
        };
        overlay.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-eq]');
            if (btn) cerrar(btn.dataset.eq);
        });
        document.addEventListener('keydown', teclas, true);
        scoutingState.wizardModalAbierto = true;
        document.body.appendChild(overlay);
        overlay.querySelector('button')?.focus();
    });
}

async function registrarTiempoMuerto() {
    const equipo = await preguntarEquipo('¿De qué equipo es el tiempo muerto?');
    if (!equipo) return;

    try {
        await window.apiPista.createAccionPista({
            partido_id: scoutingState.partidoId,
            set_numero: scoutingState.setActual,
            marcador_local: scoutingState.marcadorLocal,
            marcador_rival: scoutingState.marcadorRival,
            dorsal: 0,
            rotacion: getRotacionEfectiva(),
            tipo_accion: 'tiempo_muerto',
            subtipo: equipo === 'local' ? 'Solicitado por Local' : 'Solicitado por Rival',
            resultado: '+',
            equipo_al_saque: scoutingState.equipoAlSaque,
            video_timestamp: getVideoTimestamp()
        });
        scoutingState.acciones = await window.apiPista.getAccionesPista(scoutingState.partidoId);
        refreshTimelineAndStats();
        showToast(`Tiempo muerto registrado (${equipo === 'local' ? 'Local' : 'Rival'})`, 'success');
    } catch (e) {
        showToast('Error al guardar el tiempo muerto: ' + e.message, 'error');
    }
}

// El historial usa los mismos rallies que las estadísticas (resumirRallies), separados por set:
// el fin de set es un separador propio y nunca se mezcla con el primer punto del set siguiente.
function renderTimelinePista() {
    const acciones = scoutingState.acciones || [];
    const rallies = resumirRallies(acciones);
    const finSets = acciones.filter(a => a.tipo_accion === 'fin_set');
    const sets = [...new Set([...rallies.map(r => r.set), ...finSets.map(f => Number(f.set_numero))])].sort((a, b) => b - a);
    return sets.map(set => {
        const fin = finSets.find(f => Number(f.set_numero) === set);
        const puntos = rallies.filter(r => r.set === set).reverse();
        return `${fin ? renderFinSetTimeline(fin) : ''}${puntos.map(renderRallyTimeline).join('')}<div class="timeline-set-inicio">Inicio del Set ${set}</div>`;
    }).join('');
}

function renderFinSetTimeline(f) {
    return `<div class="timeline-fin-set" data-id="${f.id}">
        <span>${icono('bandera')} Fin del Set ${f.set_numero} · gana <strong>${escapeHtml(nombreEquipo(f.resultado === 'rival' ? 'rival' : 'local'))}</strong> (${f.marcador_local}-${f.marcador_rival})</span>
        <button class="btn-delete-action" data-action-id="${f.id}" title="Eliminar el fin de set">×</button>
    </div>`;
}

function renderRallyTimeline(rally) {
    const ids = rally.acciones.map(a => a.id).join(',');
    const isFav = rally.acciones.length > 0 && rally.acciones.every(a => a.es_favorito);
    const ultima = rally.acciones[rally.acciones.length - 1];
    const marcador = rally.marcador || { local: Number(ultima?.marcador_local) || 0, rival: Number(ultima?.marcador_rival) || 0 };
    const estado = rally.cerrado && rally.ganador ? `punto ${escapeHtml(nombreEquipo(rally.ganador))}` : 'en juego';
    const header = `<div class="rally-header">
        <span>Set ${rally.set} · ${marcador.local} - ${marcador.rival} <span class="rally-estado ${rally.ganador || ''}">${estado}</span></span>
        <div class="rally-header-actions">
            <button class="btn-fav-rally ${isFav ? 'is-fav' : ''}" data-rally-ids="${ids}" title="${isFav ? 'Quitar punto de favoritos' : 'Marcar punto como favorito'}">
                <span class="fav-star">${isFav ? icono('estrellaLlena') : icono('estrella')}</span>
            </button>
            <button class="btn-save-rally" data-rally-ids="${ids}" data-score="${marcador.local}-${marcador.rival}" title="Guardar vídeo de este punto">${icono('guardar')}</button>
            <button class="btn-delete-rally" data-rally-ids="${ids}" title="Eliminar Punto (y todas sus acciones)">${icono('eliminar')}</button>
        </div>
    </div>`;

    const items = rally.acciones.map(a => {
        const resClass = RESULTADOS_PISTA[a.resultado]?.class || 'continuidad';
        const icon = RESULTADOS_PISTA[a.resultado]?.icon || a.resultado || '';
        const abbr = TIPOS_ACCION_PISTA[a.tipo_accion]?.label || TIPOS_ACCION_PISTA[a.tipo_accion]?.abbr || a.tipo_accion;
        const deRival = a.equipo === 'rival';
        let who = deRival ? `*${a.dorsal}` : `#${a.dorsal}`;
        let resBadge = `<span style="font-weight:bold; margin-left: 2px;">[${icon}]</span>`;
        if (a.tipo_accion === 'rival') who = 'RIVAL';
        else if (a.tipo_accion === 'error_general') who = 'EQUIPO';
        else if (a.tipo_accion === 'tiempo_muerto') { who = icono('cronometro'); resBadge = ''; }
        else if (a.tipo_accion === 'cambio') { who = `${icono('cambio')} CAMBIO`; resBadge = ''; }
        return `
            <div class="timeline-item ${resClass} ${deRival ? 'accion-rival' : ''}" data-id="${a.id}" data-timestamp="${a.video_timestamp}" style="display:flex; align-items:center; gap:8px; padding:8px 12px; cursor:pointer;" title="Haz clic para saltar al minuto ${minutoDe(a)} en el vídeo">
                <span class="timestamp" data-timestamp="${a.video_timestamp}" style="cursor:pointer; text-decoration:underline; font-weight:bold;">${minutoDe(a)}</span>
                <strong class="${deRival ? 'texto-rival' : ''}" style="${deRival ? '' : 'color:var(--accent);'} font-weight:bold;">${who}</strong>
                <span>${abbr}</span>
                ${a.subtipo ? `<span style="color:var(--text-secondary);">· ${escapeHtml(subtipoVisible(a.subtipo))}</span>` : ''}
                ${a.tipo_accion === 'ataque' && /zaguero/i.test(a.subtipo || '') ? '<span style="color:#facc15; font-weight:800;">ZAG</span>' : ''}
                ${etiquetaZona(a) ? `<code style="color:#38bdf8; font-size:11px;">${escapeHtml(etiquetaZona(a))}</code>` : ''}
                ${resBadge}
                ${a.codigo ? `<code class="timeline-codigo">${escapeHtml(a.codigo)}</code>` : ''}
                <div style="margin-left: auto; display: flex; gap: 4px;">
                    ${esModoAvanzado() && a.tipo_accion === 'ataque' && a.equipo !== 'rival' ? `<button class="btn-ia-ver-accion" data-action-id="${a.id}" title="Marcar / revisar dirección de ataque sobre el vídeo" style="background:none; border:1px solid var(--border-color, var(--border)); border-radius:4px; cursor:pointer; font-size:0.75rem; color:var(--text-secondary); padding:0 5px;">${icono('objetivo')}</button>` : ''}
                    <button class="btn-minus-second" data-action-id="${a.id}" title="Restar 1 segundo al tiempo de la acción" style="background:none; border:1px solid var(--border-color, var(--border)); border-radius:4px; cursor:pointer; font-size:0.75rem; color:var(--text-secondary); padding:0 5px;">-1s</button>
                    <button class="btn-edit-action" data-action-id="${a.id}" title="Editar Acción" style="background:none; border:none; cursor:pointer;">${icono('editar')}</button>
                    <button class="btn-delete-action" data-action-id="${a.id}" title="Eliminar Acción" style="background:none; border:none; cursor:pointer; font-size:1.1rem; color:var(--text-secondary);">×</button>
                </div>
            </div>
        `;
    }).join('');

    return `<div class="rally-group">${header}<div class="rally-actions">${items}</div></div>`;
}

// ---- Historial como la lista de códigos de Data Volley (Ajustes → Scouting) ----

function colocadorInicial(set, equipo) {
    const { rosterRival, rotacionesRival, roster, colocadorPorSet, rotacionesIniciales } = scoutingState;
    const enPista = (equipo === 'rival' ? rotacionesRival?.[set]?.inicial ?? rotacionesRival?.[set] : rotacionesIniciales?.[set]) || {};
    const fijado = equipo === 'rival' ? rotacionesRival?.[set]?.colocador : colocadorPorSet?.[set];
    if (fijado != null) return Number(fijado);
    const colocadores = (equipo === 'rival' ? rosterRival : roster).filter(j => /^colocador$/i.test((j.posicion || '').trim())).map(j => Number(j.dorsal));
    const titulares = Object.values(enPista).map(Number).filter(d => colocadores.includes(d));
    if (titulares.length === 1) return titulares[0];
    return colocadores.length === 1 ? colocadores[0] : null;
}

const textoAlternarHistorial = () => (getPrefs().historialPista === 'datavolley' ? 'Ver por puntos' : 'Ver como lista de códigos');
const claveFila = (f) => (f ? (f.id != null ? `a${f.id}` : f.ids ? `p${f.ids[0]}` : f.texto + f.set) : null);

function pintarListaCodigos(container) {
    const acciones = scoutingState.acciones || [];
    const filas = filasListaCodigos(resumirRallies(acciones), acciones.filter(a => a.tipo_accion === 'fin_set'), {
        rotaciones: !!scoutingState.partido.llevar_rotaciones,
        colocador: colocadorInicial,
        combinaciones: { ...COMBINACIONES_ATAQUE_DV, ...(getPrefs().combinacionesAtaqueDV || {}) }
    });
    const antes = scoutingState.listaCodigos;
    const hayNuevas = !antes || acciones.length > antes.acciones;
    const encontrada = hayNuevas ? -1 : filas.findIndex(f => claveFila(f) === antes.clave);
    const elegida = encontrada >= 0 ? encontrada : hayNuevas ? filas.length - 1 : Math.min(antes.elegida, filas.length - 1);
    const scroll = container.querySelector('.lc-filas')?.scrollTop;

    container.innerHTML = `
        <div class="lista-codigos">
            <div class="lc-cabecera"><span class="lc-cuenta"></span><div class="lc-acciones"></div></div>
            <div class="lc-columnas"><span>Código</span><span title="Set">S</span></div>
            <div class="lc-filas" tabindex="0" role="group" aria-label="Lista de códigos">${htmlFilasCodigos(filas) || '<p class="lc-vacia">Aquí irán saliendo los códigos de cada punto.</p>'}</div>
        </div>`;
    const lista = container.querySelector('.lc-filas');
    if (scroll) lista.scrollTop = scroll;

    const elegir = (i, { ir = true } = {}) => {
        const fila = filas[i];
        scoutingState.listaCodigos = { clave: claveFila(fila), elegida: i, acciones: acciones.length };
        lista.querySelector('.elegida')?.classList.remove('elegida');
        const el = lista.children[i];
        container.querySelector('.lc-cuenta').textContent = `${fila ? i + 1 : 0} / ${filas.length}`;
        const barra = container.querySelector('.lc-acciones');
        barra.innerHTML = fila ? botonesFilaCodigo(fila) : '';
        vincularHistorial(barra);
        if (!fila) return;
        el.classList.add('elegida');
        el.scrollIntoView({ block: 'nearest' });
        if (ir && fila.tiempo) seekVideoTo(fila.tiempo);
    };
    lista.addEventListener('click', (e) => {
        const el = e.target.closest('[data-lc]');
        if (el) elegir(Number(el.dataset.lc));
    });
    lista.addEventListener('dblclick', (e) => {
        const fila = filas[e.target.closest('[data-lc]')?.dataset.lc];
        if (fila?.id != null) abrirEdicionAccion(fila.id);
    });
    lista.addEventListener('keydown', (e) => {
        const paso = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (!paso) return;
        e.preventDefault();
        e.stopPropagation();
        const i = scoutingState.listaCodigos.elegida + paso;
        if (filas[i]) elegir(i);
    });
    elegir(elegida, { ir: false });
}

function botonesFilaCodigo(fila) {
    const boton = (clase, datos, titulo, dibujo) => `<button class="modulo-btn ${clase}" ${datos} title="${titulo}" aria-label="${titulo}">${dibujo}</button>`;
    if (fila.ids) {
        const ids = `data-rally-ids="${fila.ids.join(',')}"`;
        return boton(`btn-fav-rally ${fila.favorito ? 'is-fav' : ''}`, ids, fila.favorito ? 'Quitar el punto de favoritos' : 'Marcar el punto como favorito', `<span class="fav-star">${icono(fila.favorito ? 'estrellaLlena' : 'estrella')}</span>`)
            + boton('btn-save-rally', `${ids} data-score="${fila.marcador}"`, 'Guardar vídeo de este punto', icono('guardar'))
            + boton('btn-delete-rally', ids, 'Eliminar el punto y sus acciones', icono('eliminar'));
    }
    if (fila.id == null) return '';
    const id = `data-action-id="${fila.id}"`;
    return (esModoAvanzado() && fila.tipo === 'ataque' && fila.equipo !== 'rival' ? boton('btn-ia-ver-accion', id, 'Revisar la dirección sobre el vídeo', icono('objetivo')) : '')
        + boton('btn-minus-second', id, 'Restar 1 segundo al tiempo de la acción', '−1s')
        + boton('btn-edit-action', id, 'Editar la acción', icono('editar'))
        + boton('btn-delete-action', id, 'Eliminar la acción', icono('eliminar'));
}

// ---- Edición de una acción ----
const TIPOS_EDITABLES = Object.keys(TIPOS_ACCION_PISTA).filter(k => !['cambio', 'tiempo_muerto'].includes(k));
const SOLO_TIEMPO = ['fin_set', 'cambio', 'tiempo_muerto'];
const ETIQUETAS_RESULTADO = {
    saque: { '#': 'Ace (punto)', '+': 'Positivo', '-': 'Negativo', '=': 'Error' },
    recepcion: { '#': 'Doble positiva', '/': 'Balón regalado' },
    defensa: { '#': 'Doble positiva', '-': 'Negativa (pobre)', '/': 'Balón regalado' },
    ataque: { '#': 'Punto', '+': 'Continuidad', '/': 'Bloqueado (punto rival)' },
    bloqueo: { '#': 'Punto de bloqueo', '+': 'Toque positivo', '-': 'Toque negativo' },
    colocacion: { '#': 'Asistencia de punto' },
    freeball: { '#': 'Doble positiva' },
    rival: { '#': 'Acierto rival (punto rival)', '=': 'Error rival (punto nuestro)' },
    error_general: { '=': 'Error de equipo (punto rival)' }
};
const etiquetaResultado = (tipo, res) => ETIQUETAS_RESULTADO[tipo]?.[res] || RESULTADOS_PISTA[res]?.label || res;
const mostrarCampo = (id, visible) => { const el = document.getElementById(id); if (el) el.style.display = visible ? '' : 'none'; };

// Subtipo sin la marca de zaguero ("Diagonal · Zaguero" -> "Diagonal").
const subtipoSinZaguero = (sub) => String(sub || '').split('·').map(t => t.trim()).filter(t => t && !/^zaguero$/i.test(t)).join(' · ');

function pintarCamposEdicion(tipo, subtipo = '', resultado = '') {
    mostrarCampo('edit-grupo-dorsal', !!tipo && !['rival', 'error_general'].includes(tipo));
    mostrarCampo('edit-grupo-resultado', !!tipo);
    mostrarCampo('edit-grupo-zonas', !!tipo && ['saque', 'recepcion', 'ataque', 'defensa', 'freeball', 'bloqueo'].includes(tipo));
    const subs = tipo && tipo !== 'rival' ? (SUBTIPOS_PISTA[tipo] || []).filter(x => !(tipo === 'ataque' && x.label === 'Zaguero')) : [];
    mostrarCampo('edit-grupo-subtipo', subs.length > 0);
    mostrarCampo('edit-grupo-zaguero', tipo === 'ataque');
    if (!tipo) return;

    const base = tipo === 'ataque' ? subtipoSinZaguero(subtipo) : String(subtipo || '');
    const label = document.getElementById('edit-subtipo-label');
    if (label) label.textContent = tipo === 'ataque' ? 'Dirección / tipo de ataque' : 'Subtipo';
    const sel = document.getElementById('edit-subtipo');
    if (sel) {
        const opciones = subs.map(x => x.label);
        if (base && !opciones.includes(base)) opciones.push(base);
        sel.innerHTML = `<option value="">— Sin especificar —</option>${opciones.map(o => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join('')}`;
        sel.value = opciones.includes(base) ? base : '';
    }
    const zag = document.getElementById('edit-zaguero');
    if (zag) zag.checked = /zaguero/i.test(subtipo || '');

    const permitidos = RESULTADOS_POR_ACCION[tipo] || [];
    const res = document.getElementById('edit-resultado');
    if (res) {
        res.innerHTML = permitidos.map(r => `<option value="${r}">${r} · ${escapeHtml(etiquetaResultado(tipo, r))}</option>`).join('');
        res.value = permitidos.includes(resultado) ? resultado : permitidos[0];
    }
}

function abrirEdicionAccion(id) {
    const accion = scoutingState.acciones.find(a => a.id === id);
    if (!accion) return;
    scoutingState.editingActionId = id;
    const soloTiempo = SOLO_TIEMPO.includes(accion.tipo_accion);
    mostrarCampo('edit-grupo-equipo', esDosEquipos() && !soloTiempo);
    mostrarCampo('edit-grupo-tipo', !soloTiempo);
    document.getElementById('edit-titulo').innerHTML = soloTiempo ? `${icono('editar')} ${accion.tipo_accion === 'fin_set' ? 'Fin de set' : TIPOS_ACCION_PISTA[accion.tipo_accion]?.label}` : `${icono('editar')} Editar acción`;
    document.getElementById('edit-equipo').value = accion.equipo === 'rival' ? 'rival' : 'local';
    const tipo = TIPOS_EDITABLES.includes(accion.tipo_accion) ? accion.tipo_accion : 'ataque';
    document.getElementById('edit-tipo').value = tipo;
    document.getElementById('edit-dorsal').value = accion.dorsal ?? '';
    document.getElementById('edit-tiempo').value = aSegundosPartido(accion.video_timestamp, scoutingState.partido.video_inicio);
    const selOri = document.getElementById('edit-zona-origen');
    const selDst = document.getElementById('edit-zona-destino');
    const selSub = document.getElementById('edit-subzona-destino');
    if (selOri) selOri.value = String(Number(accion.zona_origen) || 0);
    if (selDst) selDst.value = String(Number(accion.zona_destino) || 0);
    if (selSub) selSub.value = String(accion.subzona_destino || '').toUpperCase();
    document.getElementById('edit-aviso').textContent = soloTiempo ? 'De esta anotación solo se puede cambiar el tiempo del vídeo.' : '';
    pintarCamposEdicion(soloTiempo ? null : tipo, accion.subtipo, accion.resultado);
    document.getElementById('edit-action-modal').style.display = 'flex';
    scoutingState.wizardModalAbierto = true;
}

function vincularHistorial(container) {
    // vincular eventos de eliminación de acción
    container.querySelectorAll('.btn-delete-action').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const id = parseInt(btn.dataset.actionId, 10);
            if (!confirm('¿Seguro que quieres eliminar esta acción?')) return;
            await window.apiPista.deleteAccionPista(id);
            scoutingState.acciones = scoutingState.acciones.filter(a => a.id !== id);
            refreshTimelineAndStats();
        });
    });

    container.querySelectorAll('.btn-ia-ver-accion').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const id = parseInt(btn.dataset.actionId, 10);
            const accion = scoutingState.acciones.find(a => a.id === id);
            if (!accion || !iaController) return;
            abrirModuloIA();
            iaController.revisarAccionManual(accion);
        });
    });

    // restar un segundo al tiempo de la acción (por si se tardó en apuntarla)
    container.querySelectorAll('.btn-minus-second').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const id = parseInt(btn.dataset.actionId, 10);
            const accion = scoutingState.acciones.find(a => a.id === id);
            if (!accion) return;
            const nuevo = Math.max(0, Number(accion.video_timestamp || 0) - 1);
            await window.apiPista.updateAccionPista(id, { video_timestamp: nuevo });
            accion.video_timestamp = nuevo;
            refreshTimelineAndStats();
        });
    });

    // vincular eventos de edición de acción
    container.querySelectorAll('.btn-edit-action').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            abrirEdicionAccion(parseInt(btn.dataset.actionId, 10));
        });
    });

    // vincular clics en minuto/timestamp para ir a ese segundo en el vídeo
    container.querySelectorAll('.timeline-item').forEach(item => {
        item.addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            const ts = parseFloat(item.dataset.timestamp);
            if (Number.isFinite(ts)) {
                seekVideoTo(ts);
            }
        });
    });

    // vincular eventos favoritos punto
    container.querySelectorAll('.btn-fav-rally').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const idsStr = btn.dataset.rallyIds;
            if (!idsStr) return;
            const ids = idsStr.split(',').map(n => parseInt(n, 10));
            const acciones = scoutingState.acciones.filter(a => ids.includes(a.id));
            if (acciones.length === 0) return;
            const nuevoValor = acciones.every(a => a.es_favorito) ? 0 : 1;
            acciones.forEach(a => { a.es_favorito = nuevoValor; });
            await window.apiPista.updateFavoritoBatch(ids, nuevoValor);
            showToast(nuevoValor ? 'Punto añadido a favoritos' : 'Punto quitado de favoritos', nuevoValor ? 'success' : 'info');
            refreshTimelineAndStats();
        });
    });

    // guardar vídeo de un punto
    container.querySelectorAll('.btn-save-rally').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const ids = (btn.dataset.rallyIds || '').split(',').map(n => parseInt(n, 10)).filter(Number.isInteger);
            if (!ids.length) return;
            btn.disabled = true;
            showToast('Preparando el vídeo del punto...', 'info');
            try {
                const ruta = await window.apiPista.generateVideoHighlightsPista(scoutingState.partidoId, {
                    modo: 'puntos', ids, pre_margin: 4, post_margin: 4,
                    nombre_archivo: `punto_${scoutingState.setActual}_${btn.dataset.score}`
                });
                if (ruta) showToast('Vídeo del punto guardado', 'success');
            } catch (err) {
                showToast(err.message || 'Error al guardar el vídeo del punto', 'error');
            } finally {
                btn.disabled = false;
            }
        });
    });

    // vincular eventos eliminar punto
    container.querySelectorAll('.btn-delete-rally').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            const idsStr = btn.dataset.rallyIds;
            if (!idsStr) return;
            const ids = idsStr.split(',').map(n => parseInt(n, 10));
            if (!confirm('¿Seguro que quieres eliminar todas las acciones de este punto?')) return;
            await window.apiPista.deleteAccionesBatch(ids);
            scoutingState.acciones = scoutingState.acciones.filter(a => !ids.includes(a.id));
            refreshTimelineAndStats();
        });
    });
}

function refreshTimelineAndStats() {
    retransmision.avisar(claveRetransmision());
    // Timeline
    const container = document.getElementById('timeline-items');
    const timelineTitle = document.querySelector('.timeline-title');
    if (timelineTitle) {
        timelineTitle.textContent = `Historial (${scoutingState.acciones.length} acciones)`;
    }
    const comoLista = getPrefs().historialPista === 'datavolley';
    container.closest('.modulo')?.classList.toggle('con-lista-codigos', comoLista);
    if (comoLista) pintarListaCodigos(container);
    else {
        container.innerHTML = renderTimelinePista();
        vincularHistorial(container);
    }

    // Stats
    const tbody = document.getElementById('live-stats-tbody');
    if (tbody) tbody.innerHTML = filasStatsVivo(vistaLocal(scoutingState.acciones), scoutingState.roster);
    if (scoutingState.iaAccionResaltadaId) {
        resaltarAccionEnHistorial(scoutingState.iaAccionResaltadaId, { hacerScroll: false });
    }
    refrescarModulos();
}

// Modo "posiciones": los roles salen del colocador (único en pista). Contando desde su
// posición hacia P+1: receptor, central, opuesto, receptor, central.
// 1/2 = colocador u opuesto (zaguero/delantero), 3/4 = central/receptor delantero,
// 5/6 = central/receptor zaguero, 7 = líbero.
// ROLES_DESDE_COLOCADOR y TECLAS_POSICION viven en codigos-pista.js (también los usa el rival).

function findDorsalByPositionKey(n) {
    if (n === 7) {
        const liberos = getLiberosRoster();
        const activo = getLiberoActivo();
        if (liberos.length > 1 && Number(scoutingState.dorsalSeleccionado) === Number(activo)) {
            const i = liberos.findIndex(j => Number(j.dorsal) === Number(activo));
            scoutingState.liberoActivo = liberos[(i + 1) % liberos.length].dorsal;
            guardarLiberos();
        } else {
            scoutingState.liberoActivo = activo;
        }
        return scoutingState.liberoActivo;
    }
    return dorsalPorTeclaLocal(n, {
        lineupActual: lineupLocalActual(),
        roster: scoutingState.roster || [],
        colocadorActivo: scoutingState.colocadorPorSet?.[scoutingState.setActual] ?? null,
        rotacionActual: scoutingState.rotacionActual
    });
}

function setupKeyboardShortcuts(container) {
    limpiarShortcuts();
    
    const resolvePendingDorsal = async () => {
        if (!scoutingState.dorsalInput) return;
        clearTimeout(scoutingState.dorsalTimer);
        const dorsal = parseInt(scoutingState.dorsalInput, 10);
        scoutingState.dorsalInput = '';

        const enCampo = getDorsalesEnCampo();
        const liberosDorsales = getLiberosRoster().map(j => j.dorsal);
        if (enCampo.length > 0 && !enCampo.includes(dorsal) && !liberosDorsales.includes(dorsal)) {
            showToast(`El dorsal #${dorsal} no está en el campo ni es Líbero`, 'warning');
        } else {
            const player = await createOrGetPlayerByDorsal(dorsal);
            if (player) scoutingState.dorsalSeleccionado = dorsal;
        }
        updateUI();
    };

    const coincideTecla = (id, key) => {
        const k = keyFor('pista', id);
        return Boolean(k && (k === key || (k.length === 1 && key.length === 1 && k.toLowerCase() === key.toLowerCase())));
    };

    const manejarAtajoVideo = (e) => {
        if (coincideTecla('video-speed-3x', e.key)) {
            e.preventDefault();
            return true;
        }
        const complejo = esModoComplejo();
        const play = coincideTecla('video-play', e.key) || (complejo && coincideTecla('complex-video-play', e.key));
        const forward = coincideTecla('video-forward', e.key) || (complejo && coincideTecla('complex-video-forward', e.key));
        const backward = coincideTecla('video-backward', e.key) || (complejo && coincideTecla('complex-video-backward', e.key));
        if (!play && !forward && !backward) return false;
        e.preventDefault();
        if (play) toggleVideoPlayPause();
        else if (forward) seekVideo(getPrefs().videoSeekSeconds || 5);
        else seekVideo(-(getPrefs().videoSeekSeconds || 5));
        return true;
    };

    keyHandler = async (e) => {
        const esCtrlZ = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z';
        if (esCtrlZ && !scoutingState.wizardModalAbierto) {
            const enOtroInput = (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable) && e.target.id !== 'codigos-input';
            if (!enOtroInput) {
                e.preventDefault();
                await deshacerUltimaJugada();
                return;
            }
        }
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || e.target.isContentEditable) return;

        const key = e.key;

        if (document.fullscreenElement && (key === ',' || key === '.')) {
            e.preventDefault();
            pasarFotograma(key === '.' ? 1 : -1);
            return;
        }

        if (scoutingState.wizardModalAbierto) {
            if (e.target.tagName !== 'SELECT') manejarAtajoVideo(e);
            return;
        }

        // En el modo complejo todo se escribe en la caja de códigos.
        if (esModoComplejo() && !isRotationPending() && document.getElementById('codigos-input')) {
            manejarTeclaCodigo(e, true);
            return;
        }

        const shortcut = actionForKey('pista', key);
        const modoDorsales = getPrefs().playerSelectMode !== 'posiciones';

        // con selección por dorsal los números son dorsales aunque un silbato use esa tecla
        if ((shortcut?.action === 'whistlePrevious' || shortcut?.action === 'whistleNext') && !(modoDorsales && /^\d$/.test(key))) {
            e.preventDefault();
            irASilbato(shortcut.action === 'whistleNext' ? 1 : -1);
            return;
        }

        if (manejarAtajoVideo(e)) return;

        if (isRotationPending()) {
            if (shortcut?.action === 'undo') {
                document.getElementById('btn-undo').click();
            } else if (/[0-9]/.test(key) || shortcut) {
                showToast(`No puedes registrar stats en el Set ${scoutingState.setActual} hasta que configures la rotación inicial`, 'warning');
            }
            return;
        }

        // Los subtipos tienen prioridad: así también se pueden personalizar con números.
        if (scoutingState.tipoAccion && SUBTIPOS_PISTA[scoutingState.tipoAccion]) {
            const sub = subtypeForKey('pista', scoutingState.tipoAccion, key);
            if (sub) {
                scoutingState.subtipo = sub.label;
                updateUI();
                return;
            }
        }

        // Selección de jugador por posición (1-7) en lugar de dorsal
        const modoPosiciones = getPrefs().playerSelectMode === 'posiciones';
        if (modoPosiciones && /^[1-7]$/.test(key)) {
            const n = Number(key);
            const dorsal = findDorsalByPositionKey(n);
            if (dorsal !== null) {
                scoutingState.dorsalSeleccionado = dorsal;
                updateUI();
            } else {
                showToast(`No se encuentra al jugador de la tecla ${n} (¿hay un único colocador en pista?)`, 'warning');
            }
            return;
        }

        // Buffer Dorsal (Números)
        if (!modoPosiciones && /[0-9]/.test(key)) {
            clearTimeout(scoutingState.dorsalTimer);
            scoutingState.dorsalInput += key;
            updateUI();
            
            scoutingState.dorsalTimer = setTimeout(resolvePendingDorsal, 500);
            return;
        }

        // Si se escribe el resultado inmediatamente después del dorsal,
        // resolvemos el buffer antes de guardar para no perder la selección.
        await resolvePendingDorsal();

        // El tiempo muerto es una anotación independiente, no una acción de
        // jugador: la tecla T siempre abre su pregunta de equipo.
        if (shortcut?.action === 'registerTimeout') {
            await registrarTiempoMuerto();
            return;
        }

        // Tipo de Acción y Resultados via Shortcuts definidos
        if (shortcut) {
            const command = shortcut;
            if (command.action === 'selectAction') {
                scoutingState.tipoAccion = command.value;
                autoSeleccionarSacador();
                scoutingState.subtipo = null;
                updateUI();
            } else if (command.action === 'registerTimeout') {
                await registrarTiempoMuerto();
            } else if (command.action === 'resultPunto') {
                guardarAccion('#');
            } else if (command.action === 'resultError') {
                guardarAccion('=');
            } else if (command.action === 'resultBloqueado') {
                guardarAccion('/');
            } else if (command.action === 'resultPositiva') {
                guardarAccion('+');
            } else if (command.action === 'resultNegativa') {
                guardarAccion('!');
            } else if (command.action === 'resultPobre') {
                guardarAccion('-');
            } else if (command.action === 'undo') {
                document.getElementById('btn-undo').click();
            } else if (command.action === 'videoPlayPause') {
                toggleVideoPlayPause();
            } else if (command.action === 'videoForward') {
                seekVideo(getPrefs().videoSeekSeconds || 5);
            } else if (command.action === 'videoBackward') {
                seekVideo(-(getPrefs().videoSeekSeconds || 5));
            }
        } else {
            // Otros resultados directos
            return;
        }
    };
    
    document.addEventListener('keydown', keyHandler);

    speedHoldHandler = {
        down: (e) => {
            if (!coincideTecla('video-speed-3x', e.key)) return;
            if (e.repeat) return;
            const enCajaCodigos = e.target.id === 'codigos-input';
            if (enCajaCodigos && getPrefs().sistemaCodigos === 'datavolley') {
                const pos = e.target.selectionStart ?? e.target.value.length;
                if (estadoEscritura(e.target.value.slice(0, pos), opcionesCodigosActuales()).enCurso) return;
            }
            if (!enCajaCodigos && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
            if (router.getCurrentPage() !== 'scouting-pista') return;
            if (!enCajaCodigos && !isRotationPending() && !scoutingState.wizardModalAbierto && scoutingState.tipoAccion && SUBTIPOS_PISTA[scoutingState.tipoAccion]) {
                if (subtypeForKey('pista', scoutingState.tipoAccion, e.key)) return;
            }
            const video = document.getElementById('local-video');
            if (video) {
                video.playbackRate = 3;
                const indicator = document.getElementById('speed-indicator');
                if (indicator) indicator.textContent = '3x';
                return;
            }
            const iframe = document.getElementById('yt-iframe-player');
            if (iframe) {
                setYoutubeSpeed(3);
                const indicator = document.getElementById('speed-indicator');
                if (indicator) indicator.textContent = '3x';
            }
        },
        up: (e) => {
            if (!coincideTecla('video-speed-3x', e.key)) return;
            if (router.getCurrentPage() !== 'scouting-pista') return;
            const video = document.getElementById('local-video');
            if (video) {
                video.playbackRate = scoutingState.videoSpeed || 1;
                const indicator = document.getElementById('speed-indicator');
                if (indicator) indicator.textContent = `${scoutingState.videoSpeed || 1}x`;
                return;
            }
            const iframe = document.getElementById('yt-iframe-player');
            if (iframe) {
                setYoutubeSpeed(scoutingState.videoSpeed || 1);
                const indicator = document.getElementById('speed-indicator');
                if (indicator) indicator.textContent = `${scoutingState.videoSpeed || 1}x`;
            }
        }
    };
    document.addEventListener('keydown', speedHoldHandler.down);
    document.addEventListener('keyup', speedHoldHandler.up);
}

function setupModalsEvents() {
    // 1. Edición
    const editModal = document.getElementById('edit-action-modal');
    document.getElementById('btn-close-edit')?.addEventListener('click', () => {
        editModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });

    document.getElementById('timeline-items')?.addEventListener('dblclick', async (e) => {
        const item = e.target.closest('.timeline-item');
        if (item) abrirEdicionAccion(parseInt(item.dataset.id, 10));
    });

    document.getElementById('edit-tipo')?.addEventListener('change', (e) => {
        pintarCamposEdicion(e.target.value, document.getElementById('edit-subtipo')?.value || '', document.getElementById('edit-resultado')?.value || '');
    });
    document.getElementById('btn-edit-tiempo-actual')?.addEventListener('click', () => {
        const inp = document.getElementById('edit-tiempo');
        if (inp) inp.value = aSegundosPartido(getVideoTimestamp(), scoutingState.partido.video_inicio);
    });

    document.getElementById('btn-save-edit')?.addEventListener('click', async () => {
        if (!scoutingState.editingActionId) return;
        const accion = scoutingState.acciones.find(a => a.id === scoutingState.editingActionId);
        if (!accion) return;
        const campoTiempo = document.getElementById('edit-tiempo');
        const tiempo = campoTiempo.validity.badInput ? NaN : aSegundosVideo(campoTiempo.value, scoutingState.partido.video_inicio);
        if (!Number.isFinite(tiempo) || tiempo < 0) {
            showToast('Introduce un tiempo de vídeo válido', 'warning');
            return;
        }

        let cambios = { video_timestamp: tiempo };
        if (!SOLO_TIEMPO.includes(accion.tipo_accion)) {
            const tipo = document.getElementById('edit-tipo').value;
            const resultado = document.getElementById('edit-resultado').value;
            const sinJugador = ['rival', 'error_general'].includes(tipo);
            const dorsal = sinJugador ? 0 : parseInt(document.getElementById('edit-dorsal').value, 10);
            if (!Number.isFinite(dorsal) || dorsal < 0 || dorsal > 99) {
                showToast('Introduce un dorsal válido', 'warning');
                return;
            }
            let subtipo = document.getElementById('edit-subtipo')?.value || '';
            if (tipo === 'ataque' && document.getElementById('edit-zaguero')?.checked) subtipo = subtipo ? `${subtipo} · Zaguero` : 'Zaguero';
            if (tipo === 'rival') subtipo = resultado === '#' ? 'Acierto Rival' : 'Error Rival';
            if (!(SUBTIPOS_PISTA[tipo] || []).length && tipo !== 'rival' && !subtipo) subtipo = '';
            const equipo = esDosEquipos() && !sinJugador ? document.getElementById('edit-equipo').value : (accion.equipo || 'local');
            const zona_origen = Number(document.getElementById('edit-zona-origen')?.value) || 0;
            const zona_destino = Number(document.getElementById('edit-zona-destino')?.value) || 0;
            const subzona_destino = zona_destino ? (document.getElementById('edit-subzona-destino')?.value || '') : '';
            cambios = { ...cambios, tipo_accion: tipo, resultado, subtipo, dorsal, equipo, zona_origen, zona_destino, subzona_destino };
            if (accion.codigo) cambios.codigo = codigoDeAccion({ ...accion, ...cambios, codigo: '' }, opcionesCodigosActuales());
        }

        const cambioResultado = !SOLO_TIEMPO.includes(accion.tipo_accion)
            && ganadorDeAccionEquipo(accion) !== ganadorDeAccionEquipo({ ...accion, ...cambios });

        await window.apiPista.updateAccionPista(scoutingState.editingActionId, cambios);

        if (cambioResultado) {
            const setNum = Number(accion.set_numero) || scoutingState.setActual;
            const accionesDelSetAntes = scoutingState.acciones.filter(a => Number(a.set_numero) === setNum);
            const accionesDelSetDespues = accionesDelSetAntes.map(a => (a.id === accion.id ? { ...a, ...cambios } : a));
            const datosRival = datosRivalSet(setNum);
            const opts = {
                saqueInicial: saqueInicialDelSet(setNum) || null,
                rotacionRivalInicial: datosRival ? rotacionDeColocador(datosRival.inicial, datosRival.colocador) : null
            };
            const antes = recalcularSet(accionesDelSetAntes, opts);
            const despues = recalcularSet(accionesDelSetDespues, opts);

            if (despues.cambios.length) {
                await window.apiPista.updateAccionesBatch(despues.cambios);
            }
            if (setNum === Number(scoutingState.setActual)) {
                scoutingState.marcadorLocal = despues.estadoFinal.marcadorLocal;
                scoutingState.marcadorRival = despues.estadoFinal.marcadorRival;
                scoutingState.equipoAlSaque = despues.estadoFinal.equipoAlSaque;
                const deltaGiros = despues.estadoFinal.girosLocal - antes.estadoFinal.girosLocal;
                if (deltaGiros !== 0) {
                    scoutingState.rotacionActual = desplazarRotacion(scoutingState.rotacionActual, deltaGiros);
                }
                await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
                    resultado: `${scoutingState.marcadorLocal}-${scoutingState.marcadorRival}`
                });
            }
        }

        editModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
        scoutingState.editingActionId = null;
        scoutingState.acciones = await window.apiPista.getAccionesPista(scoutingState.partidoId);
        refreshTimelineAndStats();
        updateUI();
        showToast(cambioResultado ? 'Acción actualizada (marcador y rotación recalculados)' : 'Acción actualizada con éxito', 'success');
    });

    // 2. Rotación Modal
    const rotModal = document.getElementById('rotacion-modal');
    document.getElementById('btn-close-rotacion')?.addEventListener('click', () => {
        scoutingState.lineupPendiente = null;
        rotModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });

    document.querySelectorAll('.btn-select-rotacion').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const rot = parseInt(e.target.closest('.btn-select-rotacion').dataset.rot);
            if (scoutingState.lineupPendiente) {
                const colElegido = scoutingState.lineupPendiente[rot];
                await guardarLineupBase(lineupEnBaseR1(scoutingState.lineupPendiente, rot));
                if (colElegido !== undefined) {
                    scoutingState.colocadorPorSet[scoutingState.setActual] = Number(colElegido);
                    guardarRolesPista();
                }
                scoutingState.lineupPendiente = null;
            }
            scoutingState.rotacionActual = rot;
            rotModal.style.display = 'none';
            scoutingState.wizardModalAbierto = false;
            updateUI();
            showToast(`Rotación fijada en R${rot}`, 'success');
            if (isRivalRotationPending()) openLineupRivalModal();
        });
    });

    // 3. Notas Modal
    const notesModal = document.getElementById('notes-modal');
    document.getElementById('btn-close-notes')?.addEventListener('click', () => {
        notesModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });

    document.getElementById('btn-save-notes')?.addEventListener('click', async () => {
        const notas = document.getElementById('partido-notas-text')?.value || '';
        await window.apiPista.updatePartidoPista(scoutingState.partidoId, { notas });
        scoutingState.partido.notas = notas;
        notesModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
        showToast('Notas guardadas', 'success');
    });

    // 4. Ajustes Partido Modal
    const ajustesModal = document.getElementById('modal-ajustes-partido');
    document.getElementById('btn-close-ajustes')?.addEventListener('click', () => {
        ajustesModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });

    document.getElementById('ajustes-modo-scouting')?.addEventListener('change', (e) => {
        const grupo = document.getElementById('ajustes-grupo-rival');
        if (grupo) grupo.style.display = e.target.value === 'complejo' ? 'block' : 'none';
        const rot = document.getElementById('ajustes-llevar-rotaciones');
        if (rot && (e.target.value === 'complejo' || e.target.value === 'avanzado')) rot.checked = true;
    });

    const groupYoutube = document.getElementById('ajustes-group-youtube');
    const groupLocal = document.getElementById('ajustes-group-local');
    const radiosVideo = document.querySelectorAll('input[name="ajustes-video-tipo"]');
    radiosVideo.forEach(radio => {
        radio.addEventListener('change', (e) => {
            const val = e.target.value;
            if (groupYoutube) groupYoutube.style.display = val === 'youtube' ? 'block' : 'none';
            if (groupLocal) groupLocal.style.display = val === 'local' ? 'block' : 'none';
        });
    });

    document.getElementById('btn-ajustes-elegir-local')?.addEventListener('click', async () => {
        try {
            const path = await window.api.openVideoFile();
            const inputLocalPath = document.getElementById('ajustes-local-path');
            if (path && inputLocalPath) {
                inputLocalPath.value = path;
            }
        } catch (err) {
            console.error("[Ajustes Pista] Error al seleccionar archivo local:", err);
        }
    });

    document.getElementById('btn-save-ajustes')?.addEventListener('click', async () => {
        const torneo = document.getElementById('ajustes-torneo')?.value || '';
        const fase = document.getElementById('ajustes-fase')?.value || '';
        const valModo = document.getElementById('ajustes-modo-scouting')?.value;
        const modo_scouting = ['avanzado', 'complejo'].includes(valModo) ? valModo : 'simple';
        const llevar_rotaciones = modo_scouting === 'complejo' || document.getElementById('ajustes-llevar-rotaciones')?.checked ? 1 : 0;
        const rivalEquipoId = parseInt(document.getElementById('ajustes-rival-equipo')?.value, 10);
        const extraRival = {};
        if (modo_scouting === 'complejo') {
            const nuevoId = Number.isFinite(rivalEquipoId) ? rivalEquipoId : null;
            extraRival.rival_equipo_id = nuevoId;
            if (nuevoId && nuevoId !== Number(scoutingState.partido.rival_equipo_id)) {
                // se carga la plantilla del equipo y se conservan los dorsales sueltos ya apuntados
                const delEquipo = JSON.parse(rosterRivalDesdeJugadores(await window.apiPista.getJugadoresByEquipo(nuevoId)));
                const sueltos = scoutingState.rosterRival.filter(j => !delEquipo.some(x => Number(x.dorsal) === Number(j.dorsal)));
                extraRival.rival_roster = JSON.stringify([...delEquipo, ...sueltos]);
            }
        }
        
        const selectedRadio = document.querySelector('input[name="ajustes-video-tipo"]:checked');
        const tipoVal = selectedRadio ? selectedRadio.value : 'ninguno';
        let video_tipo = 'ninguno';
        let video_url = '';
        if (tipoVal === 'youtube') {
            video_tipo = 'youtube';
            video_url = document.getElementById('ajustes-youtube-url')?.value.trim() || '';
        } else if (tipoVal === 'local') {
            video_tipo = 'local';
            video_url = document.getElementById('ajustes-local-path')?.value.trim() || '';
        }

        await window.apiPista.updatePartidoPista(scoutingState.partidoId, { torneo, fase, llevar_rotaciones, video_tipo, video_url, modo_scouting, ...extraRival });
        const videoNuevo = Boolean(video_url) && video_url !== scoutingState.partido.video_url && scoutingState.acciones.some(a => Number(a.video_timestamp) > 0);
        scoutingState.partido.torneo = torneo;
        scoutingState.partido.fase = fase;
        scoutingState.partido.llevar_rotaciones = llevar_rotaciones;
        scoutingState.partido.video_tipo = video_tipo;
        scoutingState.partido.video_url = video_url;

        ajustesModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
        showToast('Ajustes guardados', 'success');

        // Recargamos el scouting para aplicar los ajustes y recargar el reproductor
        router.navigate('scouting-pista', { partidoId: scoutingState.partidoId, videoNuevo });
    });

    // 4b. Lineup Set Modal
    const lineupModal = document.getElementById('modal-lineup-set');
    lineupModal?.querySelectorAll('.lineup-input').forEach(inp => {
        inp.addEventListener('change', () => {
            const num = inp.value.trim() ? resolverDorsalEntrada(inp.value) : null;
            if (Number.isFinite(num)) inp.value = num;
            pintarNombreLineup(inp);
        });
    });
    document.getElementById('btn-close-lineup')?.addEventListener('click', () => {
        lineupModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });

    document.getElementById('btn-save-lineup')?.addEventListener('click', async () => {
        const newLineup = {};
        let allSelected = true;
        const usedDorsals = new Set();
        const inputs = Array.from(document.querySelectorAll('.lineup-input'));

        for (const inp of inputs) {
            const pos = inp.dataset.pos;
            const val = inp.value.trim();
            if (!val) {
                allSelected = false;
            } else {
                const num = resolverDorsalEntrada(val);
                if (!Number.isFinite(num)) {
                    allSelected = false;
                    continue;
                }
                if (usedDorsals.has(num)) {
                    showToast(`El dorsal #${num} está repetido en la alineación`, 'warning');
                    allSelected = false;
                }
                usedDorsals.add(num);
                newLineup[pos] = num;
                await createOrGetPlayerByDorsal(num);
            }
        }

        if (!allSelected) {
            if (!confirm("Faltan jugadores por asignar o hay dorsales repetidos. ¿Continuar de todas formas?")) {
                return;
            }
        }

        const colocadores = Object.entries(newLineup).filter(([pos, dorsal]) => {
            const p = scoutingState.roster.find(r => Number(r.dorsal) === Number(dorsal));
            return p && p.posicion && p.posicion.toLowerCase() === 'colocador';
        });

        lineupModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;

        if (colocadores.length === 1) {
            const [posColocador, dorsalCol] = colocadores[0];
            const rotAuto = parseInt(posColocador, 10) || 1;
            await guardarLineupBase(lineupEnBaseR1(newLineup, rotAuto));
            scoutingState.colocadorPorSet[scoutingState.setActual] = Number(dorsalCol);
            guardarRolesPista();
            scoutingState.lineupPendiente = null;
            scoutingState.rotacionActual = rotAuto;
            showToast(`Titulares guardados. Rotación R${rotAuto} asignada automáticamente (Colocador #${dorsalCol} en P${posColocador})`, 'success');
            if (isRivalRotationPending()) openLineupRivalModal();
        } else {
            await guardarLineupBase(newLineup);
            scoutingState.lineupPendiente = newLineup;
            scoutingState.rotacionActual = 1;
            const subEl = document.getElementById('rotacion-modal-subtitle');
            if (subEl) {
                if (colocadores.length === 0) {
                    subEl.innerHTML = `${icono('aviso')} No se ha detectado ningún Colocador entre los titulares. Selecciona en qué rotación inicial (1 a 6) se encuentra tu equipo:`;
                } else {
                    const detalle = colocadores.map(([p, d]) => `#${d} en P${p}`).join(', ');
                    subEl.innerHTML = `${icono('info')} Hay ${colocadores.length} colocadores en pista (${detalle}). Selecciona en qué posición está el colocador principal (rotación inicial 1 a 6):`;
                }
            }
            abrirModalFlotante(document.getElementById('rotacion-modal'));
            showToast(colocadores.length === 0 ? "Selecciona la rotación inicial del equipo" : "Múltiples colocadores detectados, selecciona rotación inicial", 'info');
        }

        updateUI();
    });

    // 4b'. Rotación del rival
    const lineupRivalModal = document.getElementById('modal-lineup-rival');
    lineupRivalModal?.addEventListener('input', pintarRolesRival);
    lineupRivalModal?.addEventListener('change', pintarRolesRival);
    document.getElementById('btn-close-lineup-rival')?.addEventListener('click', () => {
        lineupRivalModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });
    document.getElementById('btn-save-lineup-rival')?.addEventListener('click', guardarLineupRival);

    // 4c. Cambio Jugador Modal
    const cambioModal = document.getElementById('modal-cambio-jugador');
    document.getElementById('btn-close-cambio')?.addEventListener('click', () => {
        cambioModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });

    document.getElementById('btn-save-cambio')?.addEventListener('click', async () => {
        const saleSelect = document.getElementById('cambio-sale');
        const entraInput = document.getElementById('cambio-entra');
        if (!saleSelect || !entraInput) return;

        const salePos = saleSelect.value;
        const dorsalSale = parseInt(saleSelect.selectedOptions[0]?.dataset.dorsal, 10) || 0;
        const valEntra = entraInput.value;

        if (!valEntra) {
            showToast('Por favor, indica el dorsal del jugador que entra', 'warning');
            return;
        }

        const dorsalEntra = resolverDorsalEntrada(valEntra);
        if (dorsalEntra === undefined) return;
        if (dorsalEntra === null || Number.isNaN(dorsalEntra)) {
            showToast('Indica el dorsal o el nombre del jugador que entra', 'warning');
            return;
        }
        if (dorsalEntra === dorsalSale) {
            showToast('El jugador que entra no puede ser el mismo que sale', 'warning');
            return;
        }

        await createOrGetPlayerByDorsal(dorsalEntra);

        const posColAntes = getColocadorInfoLocal().pos || scoutingState.rotacionActual;
        const posSaleAntes = getCurrentPositionForDorsal(dorsalSale);
        const rolSaliente = posSaleAntes ? ROLES_DESDE_COLOCADOR[(posSaleAntes - posColAntes + 6) % 6] : null;
        const colPrevio = scoutingState.colocadorPorSet?.[scoutingState.setActual] ?? null;

        if (!scoutingState.rotacionesIniciales[scoutingState.setActual]) {
            scoutingState.rotacionesIniciales[scoutingState.setActual] = {};
        }
        scoutingState.rotacionesIniciales[scoutingState.setActual][salePos] = dorsalEntra;
        await window.apiPista.updatePartidoPista(scoutingState.partidoId, {
            rotaciones_iniciales: JSON.stringify(scoutingState.rotacionesIniciales)
        });

        cambioModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;

        const lineupTrasCambio = scoutingState.rotacionesIniciales[scoutingState.setActual] || {};
        const enPistaTrasCambio = Object.values(lineupTrasCambio).map(Number);
        const colocadoresTrasCambio = enPistaTrasCambio.filter(d => {
            const p = scoutingState.roster.find(r => Number(r.dorsal) === d);
            return p?.posicion && p.posicion.trim().toLowerCase() === 'colocador';
        });

        if (colocadoresTrasCambio.length !== 1) {
            const motivo = colocadoresTrasCambio.length > 1
                ? `Hay ${colocadoresTrasCambio.length} colocadores en pista (${colocadoresTrasCambio.map(d => `#${d}`).join(', ')}). ¿Como qué va a jugar #${dorsalEntra}?`
                : `No queda ningún colocador en pista tras el cambio. ¿Como qué va a jugar #${dorsalEntra}?`;
            const rolElegido = await preguntarRolNuevoJugador({ dorsalEntra, dorsalSale, rolSaliente, motivo });
            if (!scoutingState.rolesPorSet[scoutingState.setActual]) scoutingState.rolesPorSet[scoutingState.setActual] = {};
            scoutingState.rolesPorSet[scoutingState.setActual][dorsalEntra] = rolElegido;
            if (rolElegido === 'colocador') {
                scoutingState.colocadorPorSet[scoutingState.setActual] = dorsalEntra;
            } else {
                const otroCol = (colPrevio && colPrevio !== dorsalEntra && enPistaTrasCambio.includes(Number(colPrevio)))
                    ? Number(colPrevio)
                    : colocadoresTrasCambio.find(d => d !== dorsalEntra);
                if (otroCol != null) scoutingState.colocadorPorSet[scoutingState.setActual] = otroCol;
                else if (Number(scoutingState.colocadorPorSet[scoutingState.setActual]) === dorsalEntra) delete scoutingState.colocadorPorSet[scoutingState.setActual];
            }
            guardarRolesPista();
        } else {
            scoutingState.colocadorPorSet[scoutingState.setActual] = Number(colocadoresTrasCambio[0]);
            guardarRolesPista();
        }

        await window.apiPista.createAccionPista({
            partido_id: scoutingState.partidoId,
            dorsal: dorsalEntra,
            rotacion: getRotacionEfectiva(),
            tipo_accion: 'cambio',
            subtipo: `Entra #${dorsalEntra}, Sale #${dorsalSale}`,
            resultado: '+',
            set_numero: scoutingState.setActual,
            marcador_local: scoutingState.marcadorLocal.toString(),
            marcador_rival: scoutingState.marcadorRival.toString(),
            video_timestamp: getVideoTimestamp(),
            equipo_al_saque: scoutingState.equipoAlSaque
        });

        showToast(`Cambio registrado: Entra #${dorsalEntra} por #${dorsalSale}`, 'success');
        scoutingState.acciones = await window.apiPista.getAccionesPista(scoutingState.partidoId);
        updateUI();
        refreshTimelineAndStats();
        if (esModoComplejo()) document.getElementById('codigos-input')?.focus();
    });

    // 5. Vídeos Modal
    const videosModal = document.getElementById('videos-modal');
    document.getElementById('btn-close-videos')?.addEventListener('click', () => {
        videosModal.style.display = 'none';
        scoutingState.wizardModalAbierto = false;
    });

    const esFinalDePunto = (a) => {
        if (['tiempo_muerto', 'cambio'].includes(a.tipo_accion)) return false;
        if (a.tipo_accion === 'rival' || a.tipo_accion === 'error_general') return true;
        if (['recepcion', 'defensa', 'colocacion', 'freeball'].includes(a.tipo_accion)) return a.resultado === '=';
        return ['#', '=', '/'].includes(a.resultado);
    };

    const configMarcador = montarConfigMarcador({
        local: scoutingState.partido?.equipo_nombre,
        rival: scoutingState.partido?.rival_nombre,
        onError: (msg) => showToast(msg, 'error')
    });
    const chkMarcador = document.getElementById('vid-con-marcador');
    chkMarcador?.addEventListener('change', () => configMarcador.mostrar(chkMarcador.checked));
    configMarcador.mostrar(!!chkMarcador?.checked);

    let plantillaVideo = 'puntos_jugador';
    const cfgPlantilla = () => PLANTILLAS_VIDEO[plantillaVideo] || PLANTILLAS_VIDEO.personalizado;
    const leerCampo = (id) => document.getElementById(id)?.value || '';

    // Acciones que entran en el vídeo según la plantilla y los filtros elegidos.
    const seleccionarAcciones = () => {
        const cfg = cfgPlantilla();
        const dorsal = cfg.jugador ? Number(leerCampo('vid-dorsal') || 0) : 0;
        const tipo = cfg.accion ? leerCampo('vid-accion') : (cfg.tipo || '');
        const set = Number(leerCampo('vid-set') || 0);
        let sel = scoutingState.acciones.filter(a => a.video_timestamp > 0 && (!set || Number(a.set_numero) === set));
        if (cfg.modo === 'favoritos') return sel.filter(a => a.es_favorito);
        if (cfg.modo === 'puntos') return sel.filter(esFinalDePunto);
        if (dorsal) sel = sel.filter(a => Number(a.dorsal) === dorsal);
        if (tipo) sel = sel.filter(a => a.tipo_accion === tipo);
        if (cfg.aciertos) sel = sel.filter(a => a.resultado === '#' && ['saque', 'ataque', 'bloqueo'].includes(a.tipo_accion));
        return sel;
    };

    const puntoEnteroActivo = () => {
        const cfg = cfgPlantilla();
        return cfg.modo === 'puntos_ataques' || (cfg.puntoEntero && !!document.getElementById('vid-punto-entero')?.checked);
    };

    const renderPreview = () => {
        const preview = document.getElementById('vid-preview');
        if (!preview) return;
        const cfg = cfgPlantilla();
        const seleccion = seleccionarAcciones();
        if (!seleccion.length) {
            preview.innerHTML = '<span style="color:var(--text-muted); font-size:13px;">No hay jugadas con tiempo de vídeo para esta selección.</span>';
            return;
        }
        const nota = cfg.modo === 'puntos'
            ? `${seleccion.length} puntos`
            : `${seleccion.length} jugadas${puntoEnteroActivo() ? ' · se exportará el punto entero de cada una' : ''}`;
        preview.innerHTML = `<strong style="font-size:12px;">${nota}</strong>
            <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:8px;">${seleccion.slice(0, 12).map(a => `<button type="button" class="btn btn-sm btn-secondary btn-preview-video" data-time="${a.video_timestamp}" style="padding:4px 7px;">${minutoDe(a)} · ${TIPOS_ACCION_PISTA[a.tipo_accion]?.abbr || a.tipo_accion}</button>`).join('')}${seleccion.length > 12 ? `<span style="font-size:12px; color:var(--text-muted); align-self:center;">+${seleccion.length - 12} más</span>` : ''}</div>
            <p style="font-size:11px; color:var(--text-muted); margin:8px 0 0;">Pulsa una jugada para llevar el vídeo a ese momento antes de exportar.</p>`;
        preview.querySelectorAll('.btn-preview-video').forEach(btn => btn.addEventListener('click', () => seekVideoTo(Number(btn.dataset.time))));
    };

    const aplicarPlantilla = (id) => {
        plantillaVideo = PLANTILLAS_VIDEO[id] ? id : 'puntos_jugador';
        const cfg = cfgPlantilla();
        document.querySelectorAll('#vid-plantillas .vid-tpl').forEach(b => {
            const activa = b.dataset.tpl === plantillaVideo;
            b.style.borderColor = activa ? 'var(--accent-primary, #3b82f6)' : 'var(--border)';
            b.style.background = activa ? 'rgba(59,130,246,.15)' : 'var(--bg-input)';
        });
        const mostrar = (elId, visible, display = 'block') => {
            const el = document.getElementById(elId);
            if (el) el.style.display = visible ? display : 'none';
        };
        mostrar('vid-grupo-dorsal', !!cfg.jugador);
        mostrar('vid-grupo-accion', !!cfg.accion);
        mostrar('vid-grupo-set', cfg.modo !== 'favoritos');
        mostrar('vid-punto-entero-wrap', !!cfg.puntoEntero, 'flex');
        const dorsalLabel = document.querySelector('label[for="vid-dorsal"]');
        if (dorsalLabel) dorsalLabel.textContent = cfg.modo === 'puntos_ataques' ? 'Jugador que ataca' : 'Jugador';
        renderPreview();
    };

    document.getElementById('vid-plantillas')?.addEventListener('click', (e) => {
        const btn = e.target.closest('.vid-tpl');
        if (btn) aplicarPlantilla(btn.dataset.tpl);
    });
    ['vid-dorsal', 'vid-accion', 'vid-set', 'vid-punto-entero'].forEach(id => {
        document.getElementById(id)?.addEventListener('change', renderPreview);
    });
    document.getElementById('btn-generador-videos')?.addEventListener('click', () => aplicarPlantilla(plantillaVideo));
    aplicarPlantilla(plantillaVideo);

    // La portada solo tiene sentido si todos los clips comparten resolución (lo exige ffmpeg).
    document.getElementById('vid-resolucion')?.addEventListener('change', (e) => {
        const wrap = document.getElementById('vid-portada-wrap');
        if (wrap) wrap.style.display = e.target.value ? 'flex' : 'none';
        if (!e.target.value) { const cb = document.getElementById('vid-portada'); if (cb) cb.checked = false; }
    });

    if (window.apiPista && window.apiPista.onVideoProgressPista) {
        window.apiPista.onVideoProgressPista((pct) => {
            const bar = document.getElementById('vid-progress-bar');
            const txt = document.getElementById('vid-progress-text');
            if (bar && txt) {
                bar.style.width = pct + '%';
                txt.textContent = pct + '%';
            }
        });
    }

    // Si el vídeo es de YouTube y no está cacheado, antes de generar el resumen hay que
    // descargarlo entero; sin esto la barra se queda en "0%" y parece colgada.
    if (window.apiPista && window.apiPista.onVideoDownloadingPista) {
        window.apiPista.onVideoDownloadingPista((prog) => {
            const bar = document.getElementById('vid-progress-bar');
            const txt = document.getElementById('vid-progress-text');
            if (bar && txt) {
                bar.style.width = (prog?.percent || 0) + '%';
                txt.textContent = `Descargando vídeo de YouTube: ${prog?.text || (Math.round(prog?.percent || 0) + '%')}`;
            }
        });
    }

    document.getElementById('btn-generar-videos-run')?.addEventListener('click', async () => {
        const btnRun = document.getElementById('btn-generar-videos-run');
        const cfg = cfgPlantilla();

        if (!seleccionarAcciones().length) {
            showToast('No hay jugadas con tiempo de vídeo para esta selección', 'warning');
            return;
        }

        const filters = { modo: puntoEnteroActivo() ? 'puntos_ataques' : cfg.modo };
        if (cfg.aciertos) filters.aciertos = true;
        if (cfg.modo !== 'favoritos' && cfg.modo !== 'puntos') {
            const dorsal = cfg.jugador ? leerCampo('vid-dorsal') : '';
            const tipo = cfg.accion ? leerCampo('vid-accion') : (cfg.tipo || '');
            if (dorsal) filters.dorsal = parseInt(dorsal, 10);
            if (tipo) filters.tipo_accion = tipo;
        }
        const setNum = leerCampo('vid-set');
        if (setNum && cfg.modo !== 'favoritos') filters.set_numero = parseInt(setNum, 10);

        const margen = (id, porDefecto) => {
            const v = parseFloat(leerCampo(id));
            return Number.isFinite(v) && v >= 0 ? v : porDefecto;
        };
        filters.pre_margin = margen('vid-margin-pre', 4);
        filters.post_margin = margen('vid-margin-post', 4);
        filters.con_marcador = !!document.getElementById('vid-con-marcador')?.checked;
        if (filters.con_marcador) filters.marcador = configMarcador.leer();
        filters.mostrar_acciones = !!document.getElementById('vid-mostrar-acciones')?.checked;
        filters.calidad = leerCampo('vid-calidad') || 'media';
        filters.resolucion = leerCampo('vid-resolucion') || '';
        filters.portada = !!document.getElementById('vid-portada')?.checked;
        filters.titulo = `${scoutingState.partido.equipo_nombre || ''} vs ${scoutingState.partido.rival_nombre || ''}`.trim();

        btnRun.disabled = true;
        btnRun.innerHTML = `${icono('espera')} Generando vídeo...`;

        const progContainer = document.getElementById('vid-progress-container');
        const progBar = document.getElementById('vid-progress-bar');
        const progText = document.getElementById('vid-progress-text');
        const btnCancelar = document.getElementById('btn-cancelar-video');
        if (progContainer) progContainer.style.display = 'block';
        if (progBar) progBar.style.width = '0%';
        if (progText) progText.textContent = '0%';
        if (btnCancelar) btnCancelar.disabled = false;

        const onCancelar = () => window.apiPista.cancelVideoHighlightsPista();
        btnCancelar?.addEventListener('click', onCancelar);

        try {
            const path = await window.apiPista.generateVideoHighlightsPista(scoutingState.partidoId, filters);
            if (path) {
                showToast('Vídeo resumen exportado con éxito', 'success');
                videosModal.style.display = 'none';
                scoutingState.wizardModalAbierto = false;
            }
        } catch (err) {
            if (err.message && err.message.includes('CANCELADO')) showToast('Generación cancelada', 'info');
            else showToast(err.message || 'Error al exportar vídeo', 'error');
        } finally {
            btnCancelar?.removeEventListener('click', onCancelar);
            btnRun.disabled = false;
            btnRun.innerHTML = `${icono('video')} Exportar Vídeo Resumen`;
            if (progContainer) progContainer.style.display = 'none';
        }
    });
}
