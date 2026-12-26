// punto de entrada del renderer - routing dual playa/pista

import { Chart, registerables } from 'chart.js';
Chart.register(...registerables);
window.Chart = Chart;

import './styles/main.css';
import './styles/scouting.css';
import './styles/report.css';
import './styles/mode-selector.css';
import './styles/scouting-pista.css';
import './styles/tema-nuevo.css';
import './styles/componentes.css';
import './styles/estadisticas-video.css';

import { router } from './router.js';
import { renderModeSelector } from './pages/mode-selector.js';
import { initTheme, setActiveThemeMode, getPrefs, savePrefs } from './utils/theme.js';
import { actionForKey } from './utils/keybindings.js';
import { showToast } from './utils/helpers.js';
import { icono } from './utils/iconos.js';
import { version } from '../package.json';

window.showToast = showToast;

// Los diálogos nativos de Electron en Windows dejan la ventana sin foco de teclado:
// tras cerrarlos se lo devolvemos para poder seguir escribiendo en los formularios.
for (const nombre of ['confirm', 'alert']) {
    const nativa = window[nombre].bind(window);
    window[nombre] = (...args) => {
        const resultado = nativa(...args);
        setTimeout(() => window.api?.restoreFocus?.().catch(() => {}), 0);
        return resultado;
    };
}

// aplicamos el tema guardado
initTheme();

// estado global del modo actual
let currentMode = null;

const enlaceNav = (pagina, nombreIcono, etiqueta) => `<li><a href="#" data-page="${pagina}" class="nav-link" title="${etiqueta}"><span class="nav-icon">${icono(nombreIcono, 18)}</span> <span class="nav-label">${etiqueta}</span></a></li>`;

document.getElementById('version-app').textContent = `v${version}`;
document.getElementById('btn-toggle-sidebar').innerHTML = icono('menu', 18);
document.getElementById('btn-cambiar-modo').insertAdjacentHTML('afterbegin', icono('volver', 15));
document.querySelector('#settings-link .nav-icon').innerHTML = icono('ajustes', 18);
document.getElementById('sidebar').classList.toggle('collapsed', Boolean(getPrefs().sidebarColapsada));

// ---- MODO PLAYA (código actual) ----

async function initPlayaMode() {
    currentMode = 'playa';
    setActiveThemeMode('playa');

    // sidebar de playa
    const sidebarNav = document.getElementById('sidebar-nav-items');
    sidebarNav.innerHTML = enlaceNav('dashboard', 'panel', 'Partidos')
        + enlaceNav('nuevo-partido', 'mas', 'Nuevo Partido')
        + enlaceNav('jugadores', 'jugadores', 'Jugadores')
        + enlaceNav('estadisticas-video', 'ia', 'Vídeo con IA');
    const settingsLink = document.getElementById('settings-link');
    if (settingsLink) settingsLink.dataset.page = 'ajustes';

    // importamos las páginas de playa dinámicamente y esperamos a que se registren
    await Promise.all([
        import('./pages/dashboard.js').then(m => m.registerDashboard()),
        import('./pages/nuevo-partido.js').then(m => m.registerNuevoPartido()),
        import('./pages/scouting.js').then(m => m.registerScouting()),
        import('./pages/ia-playa.js').then(m => m.registerIaPlaya()),
        import('./pages/informe.js').then(m => m.registerInforme()),
        import('./pages/jugadores.js').then(m => m.registerJugadores()),
        import('./pages/ajustes.js').then(m => m.registerAjustes()),
        import('./pages/estadisticas-video.js').then(m => m.registerEstadisticasVideo('playa'))
    ]);

    router.navigate('dashboard');
}

// ---- MODO PISTA ----

async function initPistaMode() {
    currentMode = 'pista';
    setActiveThemeMode('pista');

    // sidebar de pista
    const sidebarNav = document.getElementById('sidebar-nav-items');
    sidebarNav.innerHTML = enlaceNav('dashboard-pista', 'panel', 'Partidos')
        + enlaceNav('nuevo-partido-pista', 'mas', 'Nuevo Partido')
        + enlaceNav('equipos-pista', 'equipos', 'Equipos')
        + enlaceNav('estadisticas-video', 'ia', 'Vídeo con IA');
    const settingsLink = document.getElementById('settings-link');
    if (settingsLink) settingsLink.dataset.page = 'ajustes-pista';

    // importamos las páginas de pista dinámicamente y esperamos a que se registren
    await Promise.all([
        import('./pages/pista/dashboard-pista.js').then(m => m.registerDashboardPista()),
        import('./pages/pista/nuevo-partido-pista.js').then(m => m.registerNuevoPartidoPista()),
        import('./pages/pista/equipos-pista.js').then(m => m.registerEquiposPista()),
        import('./pages/pista/scouting-pista.js').then(m => m.registerScoutingPista()),
        import('./pages/pista/ia-pista.js').then(m => m.registerIaPista()),
        import('./pages/pista/informe-pista.js').then(m => m.registerInformePista()),
        import('./pages/pista/ajustes-pista.js').then(m => m.registerAjustesPista()),
        import('./pages/pista/estadisticas-equipo-pista.js').then(m => m.registerEstadisticasEquipoPista()),
        import('./pages/estadisticas-video.js').then(m => m.registerEstadisticasVideo('pista'))
    ]);

    router.navigate('dashboard-pista');
}

// ---- NAVEGACIÓN COMÚN ----

// delegado en la barra: sobrevive a los cambios de modalidad sin duplicar navegaciones
document.getElementById('sidebar').addEventListener('click', (e) => {
    const link = e.target.closest('.nav-link');
    if (!link) return;
    e.preventDefault();
    if (link.dataset.page) router.navigate(link.dataset.page);
});

// ---- FLUJO DE INICIO ----

function showModeSelector() {
    setActiveThemeMode(null);
    const appEl = document.getElementById('app');
    const selectorEl = document.getElementById('mode-selector');

    appEl.style.display = 'none';
    selectorEl.style.display = 'block';

    renderModeSelector(selectorEl, async (mode) => {
        selectorEl.style.display = 'none';
        appEl.style.display = 'flex';

        if (mode === 'playa') {
            await initPlayaMode();
        } else {
            await initPistaMode();
        }
    });
}

// botón de volver al selector
document.getElementById('btn-cambiar-modo')?.addEventListener('click', () => {
    // limpiamos el contenido actual
    document.getElementById('content').innerHTML = '';
    currentMode = null;
    showModeSelector();
});

// toggle menu lateral
document.getElementById('btn-toggle-sidebar')?.addEventListener('click', () => {
    savePrefs({ sidebarColapsada: document.getElementById('sidebar').classList.toggle('collapsed') });
});

document.addEventListener('keydown', (event) => {
    // Escape equivale a pulsar fuera del diálogo; en scouting cada modal gestiona sus teclas
    if (event.key === 'Escape' && !router.getCurrentPage()?.startsWith('scouting')) {
        const abierto = [...document.querySelectorAll('.modal-overlay')].filter(m => m.style.display !== 'none').pop();
        if (abierto) { abierto.click(); return; }
    }
    const target = event.target;
    if (!currentMode || (target instanceof Element && (target.matches('input, textarea, select') || target.isContentEditable))) return;
    if (actionForKey(currentMode, event.key)?.action !== 'openSettings') return;
    event.preventDefault();
    router.navigate(currentMode === 'pista' ? 'ajustes-pista' : 'ajustes');
});

// handler de errores global
window.addEventListener('unhandledrejection', e => {
    console.error('Unhandled rejection:', e.reason);
    const msg = e.reason?.message || String(e.reason) || 'Error desconocido';
    if (window.showToast) showToast(`Error: ${msg}`, 'error');
});

// Refrescar vista de pista si llegan cambios de la nube en segundo plano
window.apiNube?.onCambios?.((r) => {
    if (currentMode !== 'pista') return;
    const paginasRefrescables = ['dashboard-pista', 'equipos-pista', 'estadisticas-equipo-pista'];
    const actual = router.getCurrentPage?.();
    if (paginasRefrescables.includes(actual)) router.navigate(actual);
    const total = (r?.partidosBajados || 0) + (r?.equiposBajados || 0);
    if (total > 0) showToast(`Nube: ${r.partidosBajados || 0} partido(s) y ${r.equiposBajados || 0} equipo(s) sincronizados`, 'info');
});

// arrancamos mostrando el selector de modalidad
showModeSelector();
