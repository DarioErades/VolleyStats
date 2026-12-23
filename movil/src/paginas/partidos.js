// Lista de partidos: se toca uno para seguir anotando y el resto está en su menú.
import { router } from '../../../pc/src/router.js';
import { escapeHtml, formatDate, showToast } from '../../../pc/src/utils/helpers.js';
import { icono } from '../../../pc/src/utils/iconos.js';
import { abrirHoja, confirmar, elegir } from '../ui.js';

let carpetaActual = null;
let busqueda = '';

export function registrarPartidos() {
    router.register('dashboard', async (contenido) => {
        contenido.innerHTML = `
            <div class="partidos-movil">
                <h1 class="page-title">Partidos</h1>
                <input type="search" class="form-input" id="buscar" placeholder="Buscar partido" aria-label="Buscar partido" value="${escapeHtml(busqueda)}">
                <div class="chips" id="carpetas"></div>
                <div id="lista"></div>
            </div>`;
        await pintar(contenido);
        contenido.querySelector('#buscar').addEventListener('input', (e) => {
            busqueda = e.target.value;
            pintar(contenido);
        });
        contenido.firstElementChild.addEventListener('click', (e) => alTocar(e, contenido));
    });
}

async function pintar(contenido) {
    const [partidos, carpetas] = await Promise.all([window.api.getPartidos(), window.api.getCarpetas()]);
    if (!carpetas.some(c => c.id === carpetaActual)) carpetaActual = null;
    const chip = (id, nombre) => `<button class="chip-movil ${id === carpetaActual ? 'activo' : ''}" data-carpeta="${id ?? ''}">${escapeHtml(nombre)}</button>`;
    contenido.querySelector('#carpetas').innerHTML = carpetas.length ? chip(null, 'Todos') + carpetas.map(c => chip(c.id, c.nombre)).join('') : '';

    const buscado = busqueda.trim().toLowerCase();
    const visibles = partidos.filter(p => (!carpetaActual || p.carpeta_id === carpetaActual)
        && `${p.jugador1_nombre} ${p.jugador2_nombre} ${p.torneo} ${p.fase} ${p.notas}`.toLowerCase().includes(buscado));

    contenido.querySelector('#lista').innerHTML = visibles.map(p => `
        <article class="partido-movil" data-id="${p.id}">
            <button class="partido-abrir" data-abrir>
                <span class="partido-nombres">${escapeHtml(p.jugador1_nombre)} / ${escapeHtml(p.jugador2_nombre)}</span>
                <span class="partido-datos">${[formatDate(p.fecha), p.torneo, p.fase].filter(Boolean).map(escapeHtml).join(' · ')}</span>
                <span class="estado-chip ${p.finalizado ? 'finalizado' : 'en-curso'}">${p.finalizado ? 'Finalizado' : 'En curso'}</span>
            </button>
            <span class="partido-marcador">${escapeHtml(p.resultado || '–')}</span>
            <button class="boton-mas" data-menu aria-label="Más opciones de ${escapeHtml(p.jugador1_nombre)} / ${escapeHtml(p.jugador2_nombre)}">⋯</button>
        </article>`).join('') || `
        <div class="estado-vacio">
            <div class="estado-vacio-titulo">${partidos.length ? 'Ningún partido coincide' : 'Todavía no hay partidos'}</div>
            ${partidos.length ? '' : `
                <button class="btn btn-primary" data-ir="nuevo-partido">${icono('mas', 18)} Nuevo partido</button>
                <button class="btn btn-secondary" data-ir="ajustes">Traer los del PC</button>`}
        </div>`;
}

async function alTocar(e, contenido) {
    const ir = e.target.closest('[data-ir]');
    if (ir) return router.navigate(ir.dataset.ir);
    const chip = e.target.closest('[data-carpeta]');
    if (chip) {
        carpetaActual = Number(chip.dataset.carpeta) || null;
        return pintar(contenido);
    }
    const partidoId = Number(e.target.closest('[data-id]')?.dataset.id);
    if (!partidoId) return;
    const partido = await window.api.getPartido(partidoId);
    if (e.target.closest('[data-menu]')) return menu(partido, contenido);
    if (e.target.closest('[data-abrir]')) router.navigate(partido.finalizado ? 'informe' : 'scouting', { partidoId });
}

async function menu(partido, contenido) {
    const accion = await elegir(`${partido.jugador1_nombre} / ${partido.jugador2_nombre}`, [
        { valor: 'scouting', texto: 'Anotar' },
        { valor: 'informe', texto: 'Ver informe' },
        { valor: 'finalizar', texto: partido.finalizado ? 'Reabrir partido' : 'Marcar como finalizado' },
        { valor: 'carpeta', texto: 'Mover a una carpeta' },
        { valor: 'csv', texto: 'Exportar acciones (CSV)' },
        { valor: 'eliminar', texto: 'Eliminar', clase: 'peligro' }
    ]);
    if (accion === 'scouting' || accion === 'informe') return router.navigate(accion, { partidoId: partido.id });
    if (accion === 'finalizar') await window.api.updatePartido(partido.id, { finalizado: partido.finalizado ? 0 : 1 });
    if (accion === 'carpeta') await moverACarpeta(partido);
    if (accion === 'csv') {
        try { await window.api.exportAccionesCSV(partido.id); } catch (error) { showToast(error.message, 'error'); }
    }
    if (accion === 'eliminar' && await confirmar('¿Eliminar el partido?', 'Se borran también todas sus acciones. No se puede deshacer.', 'Eliminar')) {
        await window.api.deletePartido(partido.id);
    }
    if (accion) await pintar(contenido);
}

async function moverACarpeta(partido) {
    const carpetas = await window.api.getCarpetas();
    const destino = await elegir('Mover a una carpeta', [
        ...carpetas.map(c => ({ valor: c.id, texto: c.nombre, clase: c.id === partido.carpeta_id ? 'activo' : '' })),
        { valor: 'nueva', texto: '+ Carpeta nueva' },
        ...(partido.carpeta_id ? [{ valor: 'fuera', texto: 'Sacar de la carpeta' }] : [])
    ]);
    if (!destino) return;
    let carpetaId = destino === 'fuera' ? null : destino;
    if (destino === 'nueva') {
        const nombre = await abrirHoja({
            titulo: 'Carpeta nueva',
            html: '<form class="hoja-formulario"><input class="form-input" name="nombre" placeholder="Nombre" aria-label="Nombre de la carpeta" maxlength="160" required><button class="btn btn-primary">Crear</button></form>',
            preparar: (hoja, cerrar) => hoja.querySelector('form').addEventListener('submit', (e) => {
                e.preventDefault();
                cerrar(e.target.nombre.value.trim());
            })
        });
        if (!nombre) return;
        carpetaId = (await window.api.createCarpeta(nombre)).id;
    }
    await window.api.movePartidoToCarpeta(partido.id, carpetaId);
}
