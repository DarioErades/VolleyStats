// Explorador de partidos común a playa y pista: cada modalidad aporta sus datos en `config`.

import { router } from '../router.js';
import { escapeHtml, showToast } from '../utils/helpers.js';
import { icono } from '../utils/iconos.js';

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const fechaPartes = (fecha) => {
    const [anio, mes, dia] = String(fecha || '').slice(0, 10).split('-');
    return dia ? { dia, mes: MESES[Number(mes) - 1] || '', anio } : null;
};

// "3-1" -> true/false; null si el partido no tiene resultado claro
function esVictoria(partido) {
    if (partido && partido.sets_local !== undefined && (partido.sets_local > 0 || partido.sets_rival > 0)) {
        return partido.sets_local === partido.sets_rival ? null : partido.sets_local > partido.sets_rival;
    }
    const m = String(partido?.resultado || '').match(/^(\d+)\s*-\s*(\d+)$/);
    return m && m[1] !== m[2] ? Number(m[1]) > Number(m[2]) : null;
}

function htmlResultado(p) {
    if (p.sets_local === undefined) {
        return `<div class="partido-resultado ${p.resultado ? '' : 'vacio'}">${escapeHtml(p.resultado || '–')}</div>`;
    }
    if (!p.tiene_datos) {
        return '<div class="partido-resultado vacio">–</div>';
    }
    const setsHtml = `<div class="resultado-sets" title="Sets">${p.sets_local}-${p.sets_rival}<span class="resultado-etiqueta">sets</span></div>`;
    let puntosHtml = '';
    if (p.set_en_curso) {
        puntosHtml = `<div class="resultado-puntos" title="Puntos en el set ${p.set_actual}">S${p.set_actual} · ${p.puntos_local}-${p.puntos_rival}</div>`;
    } else if (p.parciales?.length) {
        puntosHtml = `<div class="resultado-puntos" title="Parciales por set">${escapeHtml(p.parciales.join(' · '))}</div>`;
    } else {
        puntosHtml = `<div class="resultado-puntos" title="Puntos">${p.puntos_local}-${p.puntos_rival}</div>`;
    }
    return `<div class="partido-resultado con-detalle">${setsHtml}${puntosHtml}</div>`;
}

const coincide = (partido, filtro) => filtro === 'todos'
    || (filtro === 'finalizados' ? Boolean(partido.finalizado) : !partido.finalizado);

export function crearExplorador(config) {
    let carpetas = [];
    let partidos = [];
    let carpetaActual = null;
    let busqueda = '';
    let filtro = 'todos';
    let raiz = null;

    const recargar = async () => {
        [partidos, carpetas] = await Promise.all([config.getPartidos(), config.getCarpetas()]);
    };

    // Partidos del nivel actual; al buscar se ignoran las carpetas.
    const partidosDelNivel = () => {
        if (busqueda) {
            const q = busqueda.toLowerCase();
            return partidos.filter(p => config.textoBusqueda(p).toLowerCase().includes(q));
        }
        return partidos.filter(p => (carpetaActual ? p.carpeta_id === carpetaActual : !p.carpeta_id));
    };

    const htmlResumen = () => {
        const base = carpetaActual ? partidos.filter(p => p.carpeta_id === carpetaActual) : partidos;
        const finalizados = base.filter(p => p.finalizado).length;
        const resultados = base.map(p => esVictoria(p));
        const dato = (valor, etiqueta) => `<div class="resumen-dato"><div class="resumen-dato-valor">${valor}</div><div class="resumen-dato-etiqueta">${etiqueta}</div></div>`;
        return dato(base.length, 'Partidos')
            + dato(base.length - finalizados, 'En curso')
            + dato(resultados.filter(r => r === true).length, 'Victorias')
            + dato(resultados.filter(r => r === false).length, 'Derrotas');
    };

    const htmlCarpetas = () => {
        if (carpetaActual || busqueda || !carpetas.length) return '';
        return `
            <h2 class="explorador-seccion">Carpetas</h2>
            <div class="carpetas-rejilla">
                ${carpetas.map(c => `
                    <div class="carpeta-tarjeta" data-carpeta="${c.id}" role="button" tabindex="0">
                        ${icono('carpeta', 18)}
                        <span class="carpeta-nombre" title="${escapeHtml(c.nombre)}">${escapeHtml(c.nombre)}</span>
                        <span class="carpeta-cuenta">${partidos.filter(p => p.carpeta_id === c.id).length}</span>
                        <button class="boton-icono peligro" data-accion="eliminar-carpeta" data-id="${c.id}" title="Eliminar carpeta" aria-label="Eliminar carpeta ${escapeHtml(c.nombre)}">${icono('eliminar', 15)}</button>
                    </div>`).join('')}
            </div>`;
    };

    const htmlPartido = (p) => {
        const fecha = fechaPartes(p.fecha);
        const meta = [p.torneo, p.fase].filter(Boolean).map(escapeHtml).join(' · ');
        return `
            <article class="partido-fila" draggable="true" data-id="${p.id}">
                <div class="partido-fecha">${fecha ? `<b>${fecha.dia}</b>${fecha.mes} ${fecha.anio.slice(2)}` : '—'}</div>
                <div class="partido-info">
                    <div class="partido-titulo">${config.titulo(p)}</div>
                    <div class="partido-meta">
                        <span class="estado-chip ${p.finalizado ? 'finalizado' : 'en-curso'}">${p.finalizado ? 'Finalizado' : 'En curso'}</span>
                        ${meta ? `<span class="partido-meta-texto" title="${meta}">${meta}</span>` : ''}
                    </div>
                </div>
                ${htmlResultado(p)}
                <div class="partido-acciones">
                    <button class="btn btn-sm ${p.finalizado ? 'btn-secondary' : 'btn-primary'}" data-accion="scouting" data-id="${p.id}">${p.finalizado ? 'Scouting' : 'Continuar'}</button>
                    <button class="btn btn-sm ${p.finalizado ? 'btn-primary' : 'btn-secondary'}" data-accion="informe" data-id="${p.id}">Informe</button>
                    <button class="boton-icono" data-accion="alternar-finalizado" data-id="${p.id}" title="${p.finalizado ? 'Reabrir partido' : 'Marcar como finalizado'}" aria-label="${p.finalizado ? 'Reabrir partido' : 'Marcar como finalizado'}">${icono(p.finalizado ? 'abrir' : 'bandera')}</button>
                    ${config.exportarPartido ? `<button class="boton-icono" data-accion="exportar-partido" data-id="${p.id}" title="Exportar partido para continuar en otro PC" aria-label="Exportar partido para continuar en otro PC">${icono('transferir')}</button>` : ''}
                    <button class="boton-icono" data-accion="csv" data-id="${p.id}" title="Exportar acciones a CSV" aria-label="Exportar acciones a CSV">${icono('exportar')}</button>
                    <button class="boton-icono peligro" data-accion="eliminar-partido" data-id="${p.id}" title="Eliminar partido" aria-label="Eliminar partido">${icono('eliminar')}</button>
                </div>
            </article>`;
    };

    const htmlVacio = (hayEnNivel) => {
        const sinNada = !partidos.length;
        const titulo = busqueda ? `Sin resultados para «${escapeHtml(busqueda)}»`
            : sinNada ? 'Todavía no hay partidos'
            : hayEnNivel ? 'Ningún partido con este filtro'
            : carpetaActual ? 'Esta carpeta está vacía' : 'No hay partidos fuera de las carpetas';
        const ayuda = sinNada ? 'Crea el primero para empezar a hacer scouting.'
            : carpetaActual && !hayEnNivel ? 'Arrastra aquí partidos desde la raíz.' : '';
        return `
            <div class="estado-vacio">
                ${icono(busqueda ? 'buscar' : 'carpeta', 28)}
                <div class="estado-vacio-titulo">${titulo}</div>
                ${ayuda ? `<div>${ayuda}</div>` : ''}
                ${sinNada ? `<button class="btn btn-primary" data-accion="nuevo">${icono('mas', 15)} Nuevo partido</button>` : ''}
            </div>`;
    };

    const pintarCuerpo = () => {
        const delNivel = partidosDelNivel();
        const visibles = delNivel.filter(p => coincide(p, filtro));
        const cuenta = (f) => delNivel.filter(p => coincide(p, f)).length;
        const chip = (id, etiqueta) => `<button class="filtro-chip ${filtro === id ? 'activo' : ''}" data-filtro="${id}">${etiqueta}<span>${cuenta(id)}</span></button>`;

        raiz.querySelector('#explorador-resumen').innerHTML = htmlResumen();
        raiz.querySelector('#explorador-cuerpo').innerHTML = `
            ${htmlCarpetas()}
            <h2 class="explorador-seccion">Partidos</h2>
            <div class="explorador-filtros">${chip('todos', 'Todos')}${chip('curso', 'En curso')}${chip('finalizados', 'Finalizados')}</div>
            ${visibles.length ? `<div class="partidos-lista">${visibles.map(htmlPartido).join('')}</div>` : htmlVacio(delNivel.length > 0)}`;
    };

    const pintarBarra = () => {
        const actual = carpetas.find(c => c.id === carpetaActual);
        raiz.querySelector('#explorador-ruta').innerHTML = `
            <button class="btn btn-sm btn-secondary btn-ruta" data-accion="raiz" data-destino-raiz>${icono('inicio', 14)} Raíz</button>
            ${actual ? `<span class="explorador-ruta-sep">/</span><span class="explorador-ruta-actual">${icono('carpeta', 15)} ${escapeHtml(actual.nombre)}</span>` : ''}`;
        raiz.querySelector('#btn-nueva-carpeta').style.display = carpetaActual ? 'none' : '';
    };

    const pintarNivel = () => { pintarBarra(); pintarCuerpo(); };

    const entrarEnCarpeta = (id) => { carpetaActual = id; pintarNivel(); };

    const mover = async (partidoId, carpetaId) => {
        await config.moverPartido(partidoId, carpetaId);
        await recargar();
        pintarCuerpo();
    };

    const modal = () => raiz.querySelector('#modal-nueva-carpeta');

    const crearCarpeta = async () => {
        const input = raiz.querySelector('#input-nombre-carpeta');
        const nombre = input.value.trim();
        if (!nombre) { input.focus(); return; }
        await config.crearCarpeta(nombre);
        await recargar();
        modal().style.display = 'none';
        pintarCuerpo();
    };

    const acciones = {
        nuevo: () => router.navigate(config.rutaNuevo),
        raiz: () => entrarEnCarpeta(null),
        scouting: (id) => router.navigate(config.rutaScouting, { partidoId: id }),
        informe: (id) => router.navigate(config.rutaInforme, { partidoId: id }),
        'nueva-carpeta': () => {
            modal().style.display = 'flex';
            const input = raiz.querySelector('#input-nombre-carpeta');
            input.value = '';
            input.focus();
        },
        'cancelar-carpeta': () => { modal().style.display = 'none'; },
        'crear-carpeta': crearCarpeta,
        'eliminar-carpeta': async (id) => {
            if (!confirm('¿Eliminar esta carpeta? Los partidos que contenga volverán a la Raíz.')) return;
            await config.eliminarCarpeta(id);
            await recargar();
            pintarCuerpo();
        },
        'alternar-finalizado': async (id) => {
            const finalizado = partidos.find(p => p.id === id)?.finalizado ? 0 : 1;
            await config.actualizarPartido(id, { finalizado });
            await recargar();
            pintarCuerpo();
            showToast(finalizado ? 'Partido marcado como finalizado' : 'Partido reabierto', 'success');
        },
        csv: async (id) => {
            try {
                if (await config.exportarCSV(id)) showToast('Acciones exportadas a CSV', 'success');
            } catch (err) {
                showToast(err.message || 'Error al exportar CSV', 'error');
            }
        },
        'exportar-partido': async (id) => {
            try {
                if (await config.exportarPartido?.(id)) showToast('Partido exportado. Impórtalo en otro PC para continuar el scouting.', 'success');
            } catch (err) {
                showToast(err.message || 'Error al exportar partido', 'error');
            }
        },
        'eliminar-partido': async (id) => {
            if (!confirm('¿Seguro que quieres eliminar este partido y TODAS sus acciones? Esto no se puede deshacer.')) return;
            await config.eliminarPartido(id);
            await recargar();
            pintarCuerpo();
        },
        importar: async () => {
            await config.importar?.accion();
            await recargar();
            pintarCuerpo();
        }
    };

    const conectarEventos = () => {
        raiz.addEventListener('click', (e) => {
            const boton = e.target.closest('[data-accion]');
            if (boton) { acciones[boton.dataset.accion]?.(Number(boton.dataset.id)); return; }
            const chip = e.target.closest('[data-filtro]');
            if (chip) { filtro = chip.dataset.filtro; pintarCuerpo(); return; }
            const carpeta = e.target.closest('[data-carpeta]');
            if (carpeta) { entrarEnCarpeta(Number(carpeta.dataset.carpeta)); return; }
            if (e.target === modal()) modal().style.display = 'none';
        });

        raiz.addEventListener('keydown', (e) => {
            if (e.target.id === 'input-nombre-carpeta' && e.key === 'Enter') crearCarpeta();
            if (e.target.matches?.('[data-carpeta]') && e.key === 'Enter') entrarEnCarpeta(Number(e.target.dataset.carpeta));
        });

        raiz.querySelector('#input-buscar-partido').addEventListener('input', (e) => {
            busqueda = e.target.value.trim();
            pintarCuerpo();
        });

        // arrastrar partidos a carpetas (o a la raíz para sacarlos)
        const destino = (e) => e.target.closest('[data-carpeta], [data-destino-raiz]');
        raiz.addEventListener('dragstart', (e) => {
            const fila = e.target.closest?.('.partido-fila');
            if (!fila) return;
            e.dataTransfer.setData('text/plain', fila.dataset.id);
            fila.classList.add('arrastrando');
        });
        raiz.addEventListener('dragend', (e) => e.target.closest?.('.partido-fila')?.classList.remove('arrastrando'));
        raiz.addEventListener('dragover', (e) => {
            const zona = destino(e);
            if (!zona) return;
            e.preventDefault();
            zona.classList.add('sobre');
        });
        raiz.addEventListener('dragleave', (e) => destino(e)?.classList.remove('sobre'));
        raiz.addEventListener('drop', async (e) => {
            const zona = destino(e);
            if (!zona) return;
            e.preventDefault();
            zona.classList.remove('sobre');
            const partidoId = Number(e.dataTransfer.getData('text/plain'));
            if (partidoId) await mover(partidoId, zona.dataset.carpeta ? Number(zona.dataset.carpeta) : null);
        });
    };

    return async (container) => {
        container.innerHTML = `
            <div class="loading-container">
                <div class="loading-spinner"></div>
                <div class="loading-text">Cargando partidos…</div>
            </div>`;
        await recargar();
        if (carpetaActual && !carpetas.some(c => c.id === carpetaActual)) carpetaActual = null;

        container.innerHTML = `
            <div class="dashboard-page">
                <div class="page-header">
                    <h1 class="page-title">Partidos</h1>
                    <p class="page-subtitle">${config.subtitulo}</p>
                </div>
                <div class="explorador-resumen" id="explorador-resumen"></div>
                <div class="card explorer-card">
                    <div class="explorador-barra">
                        <div class="explorador-ruta" id="explorador-ruta"></div>
                        <div class="explorador-acciones">
                            <div class="explorador-buscador">
                                ${icono('buscar', 14)}
                                <input type="text" id="input-buscar-partido" class="form-input" placeholder="Buscar partido…" aria-label="Buscar partido" value="${escapeHtml(busqueda)}">
                            </div>
                            <button class="btn btn-sm btn-secondary" id="btn-nueva-carpeta" data-accion="nueva-carpeta" title="Nueva carpeta">${icono('carpeta', 14)} <span class="btn-texto-opcional">Nueva carpeta</span></button>
                            ${config.importar ? `<button class="btn btn-sm btn-secondary" data-accion="importar" title="${config.importar.ayuda}">${icono('importar', 14)} <span class="btn-texto-opcional">${config.importar.etiqueta}</span></button>` : ''}
                            <button class="btn btn-sm btn-primary" data-accion="nuevo">${icono('mas', 14)} Nuevo partido</button>
                        </div>
                    </div>
                    <div id="explorador-cuerpo"></div>
                </div>
                <div id="modal-nueva-carpeta" class="modal-overlay" style="display: none;">
                    <div class="modal-card" style="max-width: 400px;">
                        <h3 class="modal-title">Nueva carpeta</h3>
                        <input type="text" id="input-nombre-carpeta" class="form-input" placeholder="Nombre de la carpeta" aria-label="Nombre de la carpeta">
                        <div class="modal-actions">
                            <button class="btn btn-secondary" data-accion="cancelar-carpeta">Cancelar</button>
                            <button class="btn btn-primary" data-accion="crear-carpeta">Crear</button>
                        </div>
                    </div>
                </div>
            </div>`;

        raiz = container.querySelector('.dashboard-page');
        conectarEventos();
        pintarNivel();
    };
}
