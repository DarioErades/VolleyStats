// pagina de ajustes de playa, dividida en secciones

import { router } from '../router.js';
import { escapeHtml, formatDate, showToast } from '../utils/helpers.js';
import { getPrefs, savePrefs, PREFS_PLAYA, ACCENT_PRESETS } from '../utils/theme.js';
import { renderKeybindings, bindKeybindings } from '../utils/settings-ui.js';
import { MODOS } from '../utils/modos-playa.js';
import { version } from '../../package.json';

let seccionActual = 'apariencia';

const fila = (titulo, ayuda, control) => `
    <div class="setting-row">
        <div>
            <div class="setting-label">${titulo}</div>
            <div class="setting-hint">${ayuda}</div>
        </div>
        ${control}
    </div>`;

const tarjeta = (titulo, contenido) => `<div class="card settings-card"><h3 class="settings-section-title">${titulo}</h3>${contenido}</div>`;

// Controles ligados a una preferencia: se guardan solos (ver bindPrefs)
const opciones = (prefs, pref, lista) => `
    <div class="theme-toggle-group" role="group">
        ${lista.map(([valor, etiqueta]) => `<button class="ajuste-opt ${prefs[pref] === valor ? 'active' : ''}" aria-pressed="${prefs[pref] === valor}" data-pref="${pref}" data-valor="${valor}">${etiqueta}</button>`).join('')}
    </div>`;

const interruptor = (prefs, pref, nombre) => `
    <label class="toggle-switch">
        <input type="checkbox" data-pref="${pref}" ${prefs[pref] ? 'checked' : ''} aria-label="${nombre}">
        <span class="toggle-slider"></span>
    </label>`;

const numero = (prefs, pref, min, max, unidad, nombre) => `
    <label class="ajuste-numero">
        <input type="number" class="form-input" data-pref="${pref}" min="${min}" max="${max}" value="${prefs[pref]}" aria-label="${nombre}"> ${unidad}
    </label>`;

const SECCIONES = {
    apariencia: {
        titulo: '🎨 Apariencia',
        html: (prefs) => tarjeta('Aspecto', [
            fila('Estilo de interfaz', 'Tema nuevo (estilo profesional de análisis) o el tema viejo de la app', opciones(prefs, 'uiStyle', [['nuevo', '✨ Nuevo'], ['clasico', '🕹️ Viejo']])),
            fila('Tema', 'Modo claro u oscuro', opciones(prefs, 'theme', [['dark', '🌙 Oscuro'], ['light', '☀️ Claro']])),
            fila('Color de acento', 'Color de botones y resaltados en vóley playa', `
                <div class="accent-picker">
                    ${ACCENT_PRESETS.map(c => `<button class="accent-swatch ${prefs.accent.toLowerCase() === c.value ? 'active' : ''}" data-accent="${c.value}" title="${c.name}" aria-label="Color ${c.name}" style="background:${c.value};"></button>`).join('')}
                    <label class="accent-swatch accent-custom" title="Color personalizado"><input type="color" id="accent-custom-input" value="${prefs.accent}" aria-label="Color personalizado">🎨</label>
                </div>`),
            fila('Tamaño de texto', 'Mejora la lectura en pantallas pequeñas o a distancia', opciones(prefs, 'fontScale', [['compact', 'Pequeño'], ['normal', 'Normal'], ['large', 'Grande']])),
            fila('Densidad', 'Espaciado de la interfaz', opciones(prefs, 'density', [['normal', 'Normal'], ['compact', 'Compacta']])),
            fila('Reducir animaciones', 'Una interfaz más estable durante el scouting', interruptor(prefs, 'reduceMotion', 'Reducir animaciones'))
        ].join('')) + tarjeta('Vista previa', `
            <div class="preview-box">
                <button class="btn btn-primary">Botón primario</button>
                <button class="btn btn-secondary">Secundario</button>
                <span class="chip chip-accent">Etiqueta</span>
                <span class="text-accent" style="font-weight:700;">Texto de acento</span>
            </div>`)
    },
    scouting: {
        titulo: '📋 Scouting',
        html: (prefs) => tarjeta('Modo de estadísticas', fila(
            'Simple o avanzado',
            'Simple: uno o dos toques por acción y un informe rápido. Avanzado: golpe, dirección y cómo queda cada balón. Los partidos ya apuntados se conservan en los dos',
            opciones(prefs, 'modoEstadisticas', Object.entries(MODOS))
        )) + tarjeta('Registro de acciones', [
            fila('Abrir las opciones en pantalla', 'Igual para todas las acciones. Si lo apagas, salen dentro del panel de registro y no tapan el vídeo', interruptor(prefs, 'selectoresPantallaCompleta', 'Abrir las opciones en pantalla')),
            fila('Pasar solo al otro jugador', 'Tras una recepción o una colocación que no es error', interruptor(prefs, 'pasarAlOtroJugador', 'Pasar solo al otro jugador')),
            fila('Avisar si el punto no empieza bien', 'Pregunta cuando el primer toque no es el saque o la recepción que corresponde', interruptor(prefs, 'avisarPrimerToque', 'Avisar si el punto no empieza bien')),
            fila('Confirmar antes de eliminar', 'Pregunta antes de borrar una acción o un punto del historial', interruptor(prefs, 'confirmarBorrado', 'Confirmar antes de eliminar'))
        ].join('')) + tarjeta('Sets', [
            fila('Puntos por set', 'Primer y segundo set, siempre con dos de ventaja', numero(prefs, 'puntosSet', 1, 99, 'puntos', 'Puntos por set')),
            fila('Puntos del set decisivo', 'Tercer set', numero(prefs, 'puntosSetDecisivo', 1, 99, 'puntos', 'Puntos del set decisivo')),
            fila('Avisar cuando el set esté ganado', 'Muestra un aviso para que lo cierres con «🏁 Set»', interruptor(prefs, 'avisarFinSet', 'Avisar cuando el set esté ganado')),
            fila('Saque al empezar cada set', 'Se puede cambiar en el partido pulsando el balón del marcador', opciones(prefs, 'saqueInicial', [['local', 'Nosotros'], ['rival', 'Rival']]))
        ].join('')) + tarjeta('Paneles', fila('Tamaño y posición de los paneles', 'Vuelve a la distribución original, con y sin vídeo', '<button class="btn btn-secondary" id="btn-reset-paneles">↺ Restablecer</button>'))
    },
    video: {
        titulo: '🎬 Vídeo',
        html: (prefs) => tarjeta('Reproducción', [
            fila('Salto de vídeo', 'Lo que avanza o retrocede con el teclado', numero(prefs, 'videoSeekSeconds', 1, 60, 'segundos', 'Salto de vídeo')),
            fila('Velocidad inicial', 'Se aplica al abrir un scouting', `<select class="form-input ajuste-select" data-pref="videoDefaultSpeed" aria-label="Velocidad inicial">${[0.5, 0.75, 1, 1.25, 1.5, 2].map(v => `<option value="${v}" ${Number(prefs.videoDefaultSpeed) === v ? 'selected' : ''}>${v}×</option>`).join('')}</select>`)
        ].join('')) + tarjeta('Generador de vídeos', [
            fila('Margen antes', 'Cuánto empieza el corte antes de la jugada', numero(prefs, 'clipAntes', 0, 10, 'segundos', 'Margen antes')),
            fila('Margen después', 'Cuánto sigue el corte tras la jugada', numero(prefs, 'clipDespues', 0, 10, 'segundos', 'Margen después')),
            fila('Incluir el marcador', 'Se puede cambiar en cada vídeo', interruptor(prefs, 'clipMarcador', 'Incluir el marcador')),
            fila('Mostrar las acciones de cada punto', 'Una tarjeta con la secuencia de la jugada', interruptor(prefs, 'clipAcciones', 'Mostrar las acciones de cada punto'))
        ].join('')) + tarjeta('Vídeos de YouTube descargados', fila('Vaciar la caché', 'Libera espacio. Se comparte con pista, y se volverán a descargar cuando hagan falta', '<button class="btn btn-secondary" id="btn-clear-yt-cache">🗑️ Vaciar</button>'))
    },
    atajos: {
        titulo: '⌨️ Atajos',
        html: () => `<input type="search" class="form-input ajustes-buscar" id="buscar-atajo" placeholder="Buscar un atajo…" aria-label="Buscar un atajo">${renderKeybindings('playa')}`
    },
    datos: {
        titulo: '💾 Datos',
        html: (prefs) => tarjeta('Copias de seguridad de playa', [
            fila('Exportar copia de seguridad', `Guarda todos tus partidos y acciones en un archivo .db. ${prefs.ultimaCopiaPlaya ? `Última copia: ${escapeHtml(formatDate(prefs.ultimaCopiaPlaya))}` : 'Todavía no consta ninguna copia'}`, '<button class="btn btn-primary" id="btn-backup-db">📤 Exportar</button>'),
            fila('Restaurar copia de seguridad', 'Sustituye los datos actuales por una copia anterior (la app se reiniciará)', '<button class="btn btn-secondary btn-peligro" id="btn-restore-db">📥 Restaurar</button>')
        ].join('')) + tarjeta('Ajustes', fila('Restablecer los ajustes', 'Apariencia, scouting, vídeo y atajos de playa vuelven a su valor original. No borra partidos ni toca los atajos de pista', '<button class="btn btn-secondary" id="btn-reset-ajustes">↺ Restablecer</button>'))
            + tarjeta('Acerca de', fila('VolleyStats', 'Scouting de vóley playa y pista', `<span class="setting-label">v${version}</span>`))
    }
};

export function registerAjustes() {
    router.register('ajustes', async (container) => {
        renderPage(container);
    });
}

function renderPage(container) {
    const partido = router.anterior?.page === 'scouting' ? router.anterior.params : null;

    container.innerHTML = `
        <div class="ajustes-page">
            <div class="page-header ajustes-cabecera">
                <div>
                    <h1 class="page-title">Ajustes</h1>
                    <p class="page-subtitle">Vóley playa · los cambios se guardan solos</p>
                </div>
                ${partido ? '<button class="btn btn-primary" id="btn-volver-partido">← Volver al partido</button>' : ''}
            </div>
            <div class="ajustes-cuerpo">
                <nav class="ajustes-nav" aria-label="Secciones de ajustes">
                    ${Object.entries(SECCIONES).map(([id, { titulo }]) => `<button data-seccion="${id}" class="${id === seccionActual ? 'active' : ''}" ${id === seccionActual ? 'aria-current="true"' : ''}>${titulo}</button>`).join('')}
                </nav>
                <div class="ajustes-seccion">${SECCIONES[seccionActual].html(getPrefs())}</div>
            </div>
        </div>
    `;

    container.querySelector('.ajustes-nav').addEventListener('click', (e) => {
        const boton = e.target.closest('[data-seccion]');
        if (!boton) return;
        seccionActual = boton.dataset.seccion;
        renderPage(container);
        container.querySelector(`[data-seccion="${seccionActual}"]`).focus();
    });
    container.querySelector('#btn-volver-partido')?.addEventListener('click', () => router.navigate('scouting', partido));

    bindPrefs(container);
    bindApariencia(container);
    bindAcciones(container);
}

function bindPrefs(container) {
    container.querySelectorAll('button[data-pref]').forEach(btn => btn.addEventListener('click', () => {
        savePrefs({ [btn.dataset.pref]: btn.dataset.valor });
        btn.parentElement.querySelectorAll('button').forEach(b => {
            b.classList.toggle('active', b === btn);
            b.setAttribute('aria-pressed', String(b === btn));
        });
    }));
    container.querySelectorAll('input[type="checkbox"][data-pref]').forEach(input => input.addEventListener('change', () => {
        savePrefs({ [input.dataset.pref]: input.checked });
    }));
    container.querySelectorAll('select[data-pref]').forEach(select => select.addEventListener('change', () => {
        savePrefs({ [select.dataset.pref]: Number(select.value) });
    }));
    container.querySelectorAll('input[type="number"][data-pref]').forEach(input => input.addEventListener('change', () => {
        const { pref } = input.dataset;
        // vacío o no válido: se queda como estaba
        const valor = input.value === '' ? getPrefs()[pref] : Math.max(Number(input.min), Math.min(Number(input.max), Math.round(Number(input.value))));
        input.value = valor;
        savePrefs({ [pref]: valor });
    }));
}

function bindApariencia(container) {
    const muestras = container.querySelectorAll('.accent-swatch');
    const marcar = (activa) => muestras.forEach(m => m.classList.toggle('active', m === activa));

    container.querySelectorAll('[data-accent]').forEach(btn => btn.addEventListener('click', () => {
        savePrefs({ accent: btn.dataset.accent });
        marcar(btn);
    }));
    container.querySelector('#accent-custom-input')?.addEventListener('input', (e) => {
        savePrefs({ accent: e.target.value });
        marcar(null);
    });
}

function bindAcciones(container) {
    const alPulsar = (id, accion) => container.querySelector(id)?.addEventListener('click', async () => {
        try {
            await accion();
        } catch (err) {
            showToast(err.message || 'No se ha podido completar', 'error');
        }
    });

    alPulsar('#btn-reset-paneles', () => {
        savePrefs({ disenoScoutingPlaya: {} });
        showToast('Paneles en su tamaño y posición originales', 'success');
    });

    alPulsar('#btn-clear-yt-cache', async () => {
        if (!confirm('¿Borrar los vídeos de YouTube ya descargados? La próxima vez que se necesiten se descargarán de nuevo.')) return;
        const { archivos, mb } = await window.api.clearYoutubeCache();
        showToast(archivos ? `Caché vaciada: ${archivos} vídeo(s), ${mb} MB liberados` : 'La caché ya estaba vacía', 'success');
    });

    alPulsar('#btn-backup-db', async () => {
        if (!await window.api.backupDatabase()) return;
        savePrefs({ ultimaCopiaPlaya: new Date().toISOString() });
        renderPage(container);
        showToast('Copia de seguridad guardada', 'success');
    });

    alPulsar('#btn-restore-db', async () => {
        if (!confirm('⚠️ Restaurar una copia SUSTITUIRÁ todos los datos actuales y la app se reiniciará.\n\n¿Continuar?')) return;
        await window.api.restoreDatabase();
    });

    alPulsar('#btn-reset-ajustes', () => {
        if (!confirm('¿Volver a los ajustes originales? No se borra ningún partido.')) return;
        const { pista } = getPrefs().keybindings || {};
        savePrefs({ ...PREFS_PLAYA, keybindings: pista ? { pista } : {} });
        renderPage(container);
        showToast('Ajustes restablecidos', 'info');
    });

    bindKeybindings(container, 'playa', () => renderPage(container));
    container.querySelector('#buscar-atajo')?.addEventListener('input', (e) => filtrarAtajos(container, e.target.value));
}

const normalizar = (texto) => texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function filtrarAtajos(container, texto) {
    const buscado = normalizar(texto.trim());
    container.querySelectorAll('.keybinding-group').forEach(grupo => {
        const filas = [...grupo.querySelectorAll('.keybinding-row')];
        filas.forEach(f => { f.hidden = !normalizar(f.textContent).includes(buscado); });
        grupo.hidden = filas.every(f => f.hidden);
        if (buscado) grupo.open = true;
    });
}
