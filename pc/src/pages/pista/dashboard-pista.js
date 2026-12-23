// pagina del dashboard pista

import { router } from '../../router.js';
import { escapeHtml, showToast } from '../../utils/helpers.js';
import { crearExplorador } from '../explorador-partidos.js';

function leerEstadoScoutingPista(partidoId) {
    const leer = (clave) => {
        try { return JSON.parse(localStorage.getItem(clave) || 'null'); } catch { return null; }
    };
    const liberos = leer(`pista-liberos-${partidoId}`);
    const liberosRival = leer(`pista-liberos-rival-${partidoId}`);
    const saquesIniciales = leer(`pista-saque-inicial-${partidoId}`);
    if (!liberos && !liberosRival && !saquesIniciales) return null;
    return { liberos, liberosRival, saquesIniciales };
}

function restaurarEstadoScoutingPista(partidoId, estado) {
    if (!estado || typeof estado !== 'object') return;
    try {
        if (estado.liberos) localStorage.setItem(`pista-liberos-${partidoId}`, JSON.stringify(estado.liberos));
        if (estado.liberosRival) localStorage.setItem(`pista-liberos-rival-${partidoId}`, JSON.stringify(estado.liberosRival));
        if (estado.saquesIniciales) localStorage.setItem(`pista-saque-inicial-${partidoId}`, JSON.stringify(estado.saquesIniciales));
    } catch { /* sin almacenamiento */ }
}

async function importarPartido() {
    try {
        const res = await window.apiPista.importPartidoPista();
        if (!res) return;
        if (res.tipo === 'tablet') {
            showToast('Partido de tablet importado. Añádele el vídeo desde sus ajustes para completar el informe.', 'success');
            return;
        }
        if (res.tipo === 'dvw') {
            restaurarEstadoScoutingPista(res.partidoId, res.estadoScouting);
            showToast('Partido DataVolley (.dvw) importado. Añádele el vídeo desde Ajustes si quieres vincularlo.', 'success');
            return;
        }
        restaurarEstadoScoutingPista(res.partidoId, res.estadoScouting);
        const avisoVideo = res.videoDesconectado ? ' Recuerda vincular el vídeo local desde Ajustes.' : '';
        const msg = res.finalizado
            ? `Partido importado.${avisoVideo}`
            : `Partido importado. Pulsa «Continuar» para seguir el scouting.${avisoVideo}`;
        showToast(msg, 'success');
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
        exportarPartido: (id) => window.apiPista.exportPartidoPista(id, leerEstadoScoutingPista(id)),
        titulo: (p) => `${escapeHtml(p.equipo_nombre)} <span class="vs">vs</span> ${escapeHtml(p.rival_nombre)}`,
        textoBusqueda: (p) => `${p.equipo_nombre} ${p.rival_nombre} ${p.torneo || ''} ${p.fase || ''}`,
        importar: { etiqueta: 'Importar partido', ayuda: 'Importar un partido de otro PC, VolleyStats Tablet o DataVolley (.dvw)', accion: importarPartido }
    }));
}
