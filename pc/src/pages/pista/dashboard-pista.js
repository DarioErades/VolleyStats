// pagina del dashboard pista

import { router } from '../../router.js';
import { escapeHtml, showToast } from '../../utils/helpers.js';
import { crearExplorador } from '../explorador-partidos.js';

async function importarDeTablet() {
    try {
        const partidoId = await window.apiPista.importPartidoPistaFromTablet();
        if (partidoId) showToast('Partido importado. Añádele el vídeo desde sus ajustes para completar el informe.', 'success');
    } catch (err) {
        showToast(err.message || 'Error al importar el partido', 'error');
    }
}

export function registerDashboardPista() {
    router.register('dashboard-pista', crearExplorador({
        subtitulo: 'Vóley pista · organiza tus partidos en carpetas',
        rutaNuevo: 'nuevo-partido-pista',
        rutaScouting: 'scouting-pista',
        rutaInforme: 'informe-pista',
        getPartidos: () => window.apiPista.getPartidosPista(),
        getCarpetas: () => window.apiPista.getCarpetasPista(),
        crearCarpeta: (nombre) => window.apiPista.createCarpetaPista(nombre),
        eliminarCarpeta: (id) => window.apiPista.deleteCarpetaPista(id),
        moverPartido: (id, carpetaId) => window.apiPista.movePartidoPistaToCarpeta(id, carpetaId),
        actualizarPartido: (id, datos) => window.apiPista.updatePartidoPista(id, datos),
        eliminarPartido: (id) => window.apiPista.deletePartidoPista(id),
        exportarCSV: (id) => window.apiPista.exportAccionesPistaCSV(id),
        titulo: (p) => `${escapeHtml(p.equipo_nombre)} <span class="vs">vs</span> ${escapeHtml(p.rival_nombre)}`,
        textoBusqueda: (p) => `${p.equipo_nombre} ${p.rival_nombre} ${p.torneo || ''} ${p.fase || ''}`,
        importar: { etiqueta: 'Importar de tablet', ayuda: 'Importar un partido exportado desde VolleyStats Tablet', accion: importarDeTablet }
    }));
}
