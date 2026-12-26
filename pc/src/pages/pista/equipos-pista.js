import { router } from '../../router.js';
import { showToast, escapeHtml } from '../../utils/helpers.js';
import { POSICIONES_PISTA } from '../../utils/constants-pista.js';
import { icono } from '../../utils/iconos.js';

let equiposCache = [];
let selectedEquipoId = null;
let jugadoresCache = [];
let editEquipoId = null;
let editingJugadorId = null;

export function registerEquiposPista() {
    router.register('equipos-pista', async (container) => {
        equiposCache = await window.apiPista.getEquipos();
        selectedEquipoId = null;
        jugadoresCache = [];
        editingJugadorId = null;
        renderPage(container);
    });
}

function renderPage(container) {
    container.innerHTML = `
        <div class="equipos-pista-page">
            <div class="equipos-sidebar">
                <div class="equipos-cabecera">
                    <h1 class="page-title">Equipos</h1>
                    <div class="equipos-botones">
                        <button class="btn btn-sm btn-secondary" id="btn-importar-equipo" title="Importar plantilla desde VolleyStats Tablet">${icono('importar', 14)} Importar</button>
                        <button class="btn btn-sm btn-primary" id="btn-nuevo-equipo" title="Nuevo equipo">${icono('mas', 14)} Nuevo</button>
                    </div>
                </div>
                <div id="equipos-list" class="equipos-lista"></div>
            </div>

            <div class="roster-main">
                <div id="roster-content"></div>
            </div>
        </div>

        <div id="modal-equipo" class="modal-overlay" style="display:none;">
            <div class="modal-card" style="max-width: 420px;">
                <h3 id="modal-equipo-title" class="modal-title">Nuevo Equipo</h3>
                <div class="form-group">
                    <label class="form-label" for="eq-nombre">Nombre *</label>
                    <input type="text" id="eq-nombre" class="form-input">
                </div>
                <div class="form-group">
                    <label class="form-label" for="eq-abreviatura">Abreviatura</label>
                    <input type="text" id="eq-abreviatura" class="form-input" maxlength="4" placeholder="Ej: MAD">
                </div>
                <div class="form-group">
                    <label class="form-label" for="eq-notas">Notas</label>
                    <textarea id="eq-notas" class="form-textarea"></textarea>
                </div>
                <div class="modal-actions">
                    <button class="btn btn-secondary" id="btn-cancelar-equipo">Cancelar</button>
                    <button class="btn btn-primary" id="btn-guardar-equipo">Guardar</button>
                </div>
            </div>
        </div>
    `;

    renderEquipos();
    renderRosterPanel();

    document.getElementById('btn-nuevo-equipo').addEventListener('click', () => openModalEquipo(null));
    document.getElementById('btn-importar-equipo').addEventListener('click', importarEquipo);
    document.getElementById('btn-cancelar-equipo').addEventListener('click', closeModalEquipo);
    document.getElementById('btn-guardar-equipo').addEventListener('click', guardarEquipo);
    document.getElementById('modal-equipo').addEventListener('click', (e) => {
        if (e.target.id === 'modal-equipo') closeModalEquipo();
    });
}

function renderEquipos() {
    const list = document.getElementById('equipos-list');
    if (!list) return;

    if (equiposCache.length === 0) {
        list.innerHTML = `
            <div class="estado-vacio">
                <div class="estado-vacio-titulo">No hay equipos creados</div>
                <div>Crea uno o importa su plantilla desde la tablet.</div>
            </div>`;
        return;
    }

    list.innerHTML = equiposCache.map(eq => {
        const isSelected = selectedEquipoId === eq.id;
        const playerCount = eq.player_count !== undefined ? eq.player_count : 0;
        return `
        <div class="equipo-tarjeta${isSelected ? ' active' : ''}" data-id="${eq.id}" role="button" tabindex="0">
            <div class="equipo-tarjeta-cabeza">
                ${eq.abreviatura ? `<span class="equipo-abreviatura">${escapeHtml(eq.abreviatura)}</span>` : ''}
                <span class="equipo-nombre" title="${escapeHtml(eq.nombre)}">${escapeHtml(eq.nombre)}</span>
                <div class="equipo-tarjeta-acciones">
                    <button class="boton-icono btn-export-eq" data-id="${eq.id}" title="Exportar plantilla para la tablet" aria-label="Exportar plantilla para la tablet">${icono('exportar', 15)}</button>
                    <button class="boton-icono btn-edit-eq" data-id="${eq.id}" title="Editar" aria-label="Editar equipo">${icono('editar', 15)}</button>
                    <button class="boton-icono peligro btn-del-eq" data-id="${eq.id}" title="Eliminar" aria-label="Eliminar equipo">${icono('eliminar', 15)}</button>
                </div>
            </div>
            <div class="equipo-tarjeta-pie">
                <span>${eq.notas ? escapeHtml(eq.notas) : ''}</span>
                <span>${playerCount} ${playerCount === 1 ? 'jugador' : 'jugadores'}</span>
            </div>
        </div>
        `;
    }).join('');

    list.querySelectorAll('.equipo-tarjeta').forEach(card => {
        card.addEventListener('click', (e) => {
            if (e.target.closest('.btn-edit-eq') || e.target.closest('.btn-del-eq')) return;
            seleccionarEquipo(parseInt(card.dataset.id, 10));
        });
        card.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target === card) seleccionarEquipo(parseInt(card.dataset.id, 10));
        });
    });

    list.querySelectorAll('.btn-edit-eq').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const eq = equiposCache.find(x => x.id === parseInt(btn.dataset.id, 10));
            if (eq) openModalEquipo(eq);
        });
    });

    list.querySelectorAll('.btn-del-eq').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            eliminarEquipo(parseInt(btn.dataset.id, 10));
        });
    });

    list.querySelectorAll('.btn-export-eq').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            e.stopPropagation();
            try {
                const ruta = await window.apiPista.exportRosterForTablet(parseInt(btn.dataset.id, 10));
                if (ruta) showToast('Plantilla exportada: ábrela con "Importar" en VolleyStats Tablet', 'success');
            } catch (err) {
                showToast(err.message || 'Error al exportar la plantilla', 'error');
            }
        });
    });
}

async function importarEquipo() {
    try {
        const creado = await window.apiPista.importRosterFromTablet();
        if (!creado) return; // canceló el diálogo
        showToast(`Equipo "${creado.nombre}" importado`, 'success');
        equiposCache = await window.apiPista.getEquipos();
        renderEquipos();
        seleccionarEquipo(creado.id);
    } catch (err) {
        showToast(err.message || 'Error al importar la plantilla', 'error');
    }
}

function openModalEquipo(eq) {
    editEquipoId = eq ? eq.id : null;
    document.getElementById('modal-equipo-title').textContent = eq ? 'Editar Equipo' : 'Nuevo Equipo';
    document.getElementById('eq-nombre').value = eq?.nombre || '';
    document.getElementById('eq-abreviatura').value = eq?.abreviatura || '';
    document.getElementById('eq-notas').value = eq?.notas || '';
    document.getElementById('modal-equipo').style.display = 'flex';
    document.getElementById('eq-nombre').focus();
}

function closeModalEquipo() {
    document.getElementById('modal-equipo').style.display = 'none';
    editEquipoId = null;
}

async function guardarEquipo() {
    const data = {
        nombre: document.getElementById('eq-nombre').value.trim(),
        abreviatura: document.getElementById('eq-abreviatura').value.trim().toUpperCase(),
        notas: document.getElementById('eq-notas').value.trim()
    };
    if (!data.nombre) {
        showToast('El nombre es obligatorio', 'error');
        return;
    }
    try {
        if (editEquipoId) {
            await window.apiPista.updateEquipo(editEquipoId, data);
            showToast('Equipo actualizado', 'success');
        } else {
            await window.apiPista.createEquipo(data);
            showToast('Equipo creado', 'success');
        }
        equiposCache = await window.apiPista.getEquipos();
        closeModalEquipo();
        renderEquipos();
        if (selectedEquipoId === editEquipoId) {
            renderRosterPanel(); 
        }
    } catch (e) {
        showToast('Error al guardar equipo', 'error');
        console.error(e);
    }
}

async function eliminarEquipo(id) {
    const eq = equiposCache.find(x => x.id === id);
    if (!eq) return;
    if (!confirm(`¿Eliminar al equipo ${eq.nombre}? También se eliminarán sus jugadores.`)) return;
    try {
        await window.apiPista.deleteEquipo(id);
        equiposCache = equiposCache.filter(x => x.id !== id);
        showToast('Equipo eliminado', 'info');
        if (selectedEquipoId === id) {
            selectedEquipoId = null;
            jugadoresCache = [];
            renderRosterPanel();
        }
        renderEquipos();
    } catch (e) {
        showToast('Error al eliminar equipo', 'error');
        console.error(e);
    }
}

async function seleccionarEquipo(id) {
    selectedEquipoId = id;
    renderEquipos();
    try {
        jugadoresCache = await window.apiPista.getJugadoresByEquipo(id);
        editingJugadorId = null;
        renderRosterPanel();
    } catch (e) {
        showToast('Error al cargar plantilla', 'error');
        console.error(e);
    }
}

function renderRosterPanel() {
    const content = document.getElementById('roster-content');
    if (!content) return;

    if (!selectedEquipoId) {
        content.innerHTML = `
            <div class="estado-vacio">
                ${icono('equipos', 28)}
                <div class="estado-vacio-titulo">Selecciona un equipo</div>
                <div>Aquí verás su plantilla y sus estadísticas.</div>
            </div>
        `;
        return;
    }

    const eq = equiposCache.find(x => x.id === selectedEquipoId);

    let tableHtml = `
        <div class="roster-cabecera">
            <div>
                <h2>${escapeHtml(eq.nombre)}</h2>
                <p>Gestiona los jugadores y sus dorsales.</p>
            </div>
            <button class="btn btn-sm btn-primary" id="btn-stats-equipo">${icono('grafico', 14)} Estadísticas</button>
        </div>
        <div>
            <table class="roster-tabla">
                <thead>
                    <tr>
                        <th class="col-dorsal">Nº</th>
                        <th>Nombre</th>
                        <th>Apellidos</th>
                        <th class="col-posicion">Posición</th>
                        <th class="col-acciones"></th>
                    </tr>
                </thead>
                <tbody>
    `;

    if (jugadoresCache.length === 0) {
        tableHtml += `
            <tr class="roster-vacio">
                <td colspan="5">Añade el primer jugador en la fila de abajo</td>
            </tr>
        `;
    } else {
        jugadoresCache.forEach(j => {
            if (editingJugadorId === j.id) {
                // Edit row
                tableHtml += `
                    <tr class="editando">
                        <td>
                            <input type="number" id="edit-dorsal-${j.id}" class="form-input" min="0" max="99" value="${j.dorsal !== null ? j.dorsal : ''}" aria-label="Dorsal">
                        </td>
                        <td>
                            <input type="text" id="edit-nombre-${j.id}" class="form-input" value="${escapeHtml(j.nombre)}" aria-label="Nombre">
                        </td>
                        <td>
                            <input type="text" id="edit-apellidos-${j.id}" class="form-input" value="${escapeHtml(j.apellidos || '')}" aria-label="Apellidos">
                        </td>
                        <td>
                            <select id="edit-posicion-${j.id}" class="form-select" aria-label="Posición">
                                <option value="">--</option>
                                ${POSICIONES_PISTA.map(p => `<option value="${p}" ${p === j.posicion ? 'selected' : ''}>${p}</option>`).join('')}
                            </select>
                        </td>
                        <td>
                            <div class="roster-acciones">
                                <button class="boton-icono btn-save-jug" data-id="${j.id}" title="Guardar" aria-label="Guardar">${icono('ok')}</button>
                                <button class="boton-icono btn-cancel-jug" data-id="${j.id}" title="Cancelar" aria-label="Cancelar">${icono('cerrar')}</button>
                            </div>
                        </td>
                    </tr>
                `;
            } else {
                // Display row
                tableHtml += `
                    <tr class="roster-row">
                        <td class="celda-dorsal">${j.dorsal !== null && j.dorsal !== undefined ? j.dorsal : '-'}</td>
                        <td>${escapeHtml(j.nombre)}</td>
                        <td>${escapeHtml(j.apellidos || '')}</td>
                        <td>${j.posicion ? escapeHtml(j.posicion) : '-'}</td>
                        <td>
                            <div class="roster-acciones">
                                <button class="boton-icono btn-edit-jug" data-id="${j.id}" title="Editar" aria-label="Editar jugador">${icono('editar', 15)}</button>
                                <button class="boton-icono peligro btn-del-jug" data-id="${j.id}" title="Eliminar" aria-label="Eliminar jugador">${icono('eliminar', 15)}</button>
                            </div>
                        </td>
                    </tr>
                `;
            }
        });
    }

    // Add row
    tableHtml += `
                </tbody>
                <tfoot>
                    <tr>
                        <td>
                            <input type="number" id="new-dorsal" class="form-input" min="0" max="99" placeholder="#" aria-label="Dorsal">
                        </td>
                        <td>
                            <input type="text" id="new-nombre" class="form-input" placeholder="Nombre *" aria-label="Nombre">
                        </td>
                        <td>
                            <input type="text" id="new-apellidos" class="form-input" placeholder="Apellidos" aria-label="Apellidos">
                        </td>
                        <td>
                            <select id="new-posicion" class="form-select" aria-label="Posición">
                                <option value="">Posición</option>
                                ${POSICIONES_PISTA.map(p => `<option value="${p}">${p}</option>`).join('')}
                            </select>
                        </td>
                        <td>
                            <button class="btn btn-primary btn-sm" id="btn-add-jugador">Añadir</button>
                        </td>
                    </tr>
                </tfoot>
            </table>
        </div>
    `;

    content.innerHTML = tableHtml;

    document.getElementById('btn-stats-equipo').addEventListener('click', () => router.navigate('estadisticas-equipo-pista', { equipoId: selectedEquipoId }));

    // Edit Jugador
    content.querySelectorAll('.btn-edit-jug').forEach(btn => {
        btn.addEventListener('click', () => {
            editingJugadorId = parseInt(btn.dataset.id, 10);
            renderRosterPanel();
        });
    });

    // Cancel Edit
    content.querySelectorAll('.btn-cancel-jug').forEach(btn => {
        btn.addEventListener('click', () => {
            editingJugadorId = null;
            renderRosterPanel();
        });
    });

    // Save Edit
    content.querySelectorAll('.btn-save-jug').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = parseInt(btn.dataset.id, 10);
            const dorsalVal = document.getElementById(`edit-dorsal-${id}`).value;
            const dorsal = dorsalVal === '' ? null : parseInt(dorsalVal, 10);
            const nombre = document.getElementById(`edit-nombre-${id}`).value.trim();
            const apellidos = document.getElementById(`edit-apellidos-${id}`).value.trim();
            const posicion = document.getElementById(`edit-posicion-${id}`).value;
            const es_libero = posicion === 'Líbero' ? 1 : 0;

            if (!nombre) {
                showToast('El nombre es obligatorio', 'error');
                return;
            }

            try {
                await window.apiPista.updateJugadorPista(id, { dorsal, nombre, apellidos, posicion, es_libero });
                showToast('Jugador actualizado', 'success');
                editingJugadorId = null;
                await refreshJugadores();
            } catch(e) {
                showToast('Error al actualizar jugador', 'error');
                console.error(e);
            }
        });
    });

    // Delete Jugador
    content.querySelectorAll('.btn-del-jug').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = parseInt(btn.dataset.id, 10);
            const j = jugadoresCache.find(x => x.id === id);
            if (!confirm(`¿Eliminar a ${j.nombre}?`)) return;
            try {
                await window.apiPista.deleteJugadorPista(id);
                showToast('Jugador eliminado', 'info');
                await refreshJugadores();
            } catch(e) {
                showToast('Error al eliminar jugador', 'error');
                console.error(e);
            }
        });
    });

    // Add Jugador
    const btnAdd = document.getElementById('btn-add-jugador');
    if (btnAdd) {
        btnAdd.addEventListener('click', async () => {
            const dorsalVal = document.getElementById('new-dorsal').value;
            const dorsal = dorsalVal === '' ? null : parseInt(dorsalVal, 10);
            const nombre = document.getElementById('new-nombre').value.trim();
            const apellidos = document.getElementById('new-apellidos').value.trim();
            const posicion = document.getElementById('new-posicion').value;
            const es_libero = posicion === 'Líbero' ? 1 : 0;

            if (!nombre) {
                showToast('El nombre es obligatorio', 'error');
                return;
            }

            try {
                await window.apiPista.createJugadorPista({ equipo_id: selectedEquipoId, dorsal, nombre, apellidos, posicion, es_libero });
                showToast('Jugador añadido', 'success');
                await refreshJugadores();
            } catch(e) {
                showToast('Error al añadir jugador', 'error');
                console.error(e);
            }
        });
        
        ['new-dorsal', 'new-nombre', 'new-apellidos', 'new-posicion'].forEach(id => {
            const el = document.getElementById(id);
            if(el) {
                el.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        btnAdd.click();
                    }
                });
            }
        });
    }
}

async function refreshJugadores() {
    if (selectedEquipoId) {
        jugadoresCache = await window.apiPista.getJugadoresByEquipo(selectedEquipoId);
        equiposCache = await window.apiPista.getEquipos(); // refresh counts
        renderEquipos();
        renderRosterPanel();
    }
}
