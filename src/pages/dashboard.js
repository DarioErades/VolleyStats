// pagina del dashboard

import { router } from '../router.js';
import { escapeHtml } from '../utils/helpers.js';
import { crearExplorador } from './explorador-partidos.js';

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
        titulo: (p) => `${escapeHtml(p.jugador1_nombre)} <span class="vs">/</span> ${escapeHtml(p.jugador2_nombre)}`,
        textoBusqueda: (p) => `${p.jugador1_nombre} ${p.jugador2_nombre} ${p.torneo || ''} ${p.fase || ''}`
    }));
}
