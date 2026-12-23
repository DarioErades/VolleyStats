// pagina del dashboard

import { router } from '../router.js';
import { escapeHtml, showToast } from '../utils/helpers.js';
import { crearExplorador } from './explorador-partidos.js';

const CLAVE_MARCADOR_PLAYA = 'volleystats_marcador_playa';

function leerEstadoScoutingPlaya(partidoId) {
    try {
        const todos = JSON.parse(localStorage.getItem(CLAVE_MARCADOR_PLAYA) || '{}');
        return todos[partidoId] ? { marcador: todos[partidoId] } : null;
    } catch {
        return null;
    }
}

function restaurarEstadoScoutingPlaya(partidoId, estado, lastAccionId) {
    if (!estado?.marcador) return;
    try {
        const todos = JSON.parse(localStorage.getItem(CLAVE_MARCADOR_PLAYA) || '{}');
        todos[partidoId] = { ...estado.marcador, ultima: lastAccionId ?? null, cuando: Date.now() };
        localStorage.setItem(CLAVE_MARCADOR_PLAYA, JSON.stringify(todos));
    } catch { /* sin almacenamiento */ }
}

async function importarPartidoPlaya() {
    try {
        const res = await window.api.importPartido();
        if (!res) return;
        restaurarEstadoScoutingPlaya(res.partidoId, res.estadoScouting, res.lastAccionId);
        const avisoVideo = res.videoDesconectado ? ' Recuerda vincular el vídeo local desde Ajustes.' : '';
        const msg = res.finalizado
            ? `Partido importado.${avisoVideo}`
            : `Partido importado. Pulsa «Continuar» para seguir el scouting.${avisoVideo}`;
        showToast(msg, 'success');
    } catch (err) {
        showToast(err.message || 'Error al importar el partido', 'error');
    }
}

export function registerDashboard() {
    router.register('dashboard', crearExplorador({
        subtitulo: 'Vóley playa · organiza tus partidos en carpetas',
        rutaNuevo: 'nuevo-partido',
        rutaScouting: 'scouting',
        rutaInforme: 'informe',
        getPartidos: () => window.api.getPartidos(),
        getCarpetas: () => window.api.getCarpetas(),
        crearCarpeta: (nombre) => window.api.createCarpeta(nombre),
        eliminarCarpeta: (id) => window.api.deleteCarpeta(id),
        moverPartido: (id, carpetaId) => window.api.movePartidoToCarpeta(id, carpetaId),
        actualizarPartido: (id, datos) => window.api.updatePartido(id, datos),
        eliminarPartido: (id) => window.api.deletePartido(id),
        exportarCSV: (id) => window.api.exportAccionesCSV(id),
        exportarPartido: (id) => window.api.exportPartido(id, leerEstadoScoutingPlaya(id)),
        titulo: (p) => `${escapeHtml(p.jugador1_nombre)} <span class="vs">/</span> ${escapeHtml(p.jugador2_nombre)}`,
        textoBusqueda: (p) => `${p.jugador1_nombre} ${p.jugador2_nombre} ${p.torneo || ''} ${p.fase || ''}`,
        importar: { etiqueta: 'Importar partido', ayuda: 'Importar un partido exportado desde otro PC', accion: importarPartidoPlaya }
    }));
}
