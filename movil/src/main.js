// Arranque de la versión de móvil y tablet (vóley playa).
import { Chart, registerables } from 'chart.js';
import '../../pc/src/styles/main.css';
import '../../pc/src/styles/report.css';
import '../../pc/src/styles/tema-nuevo.css';
import '../../pc/src/styles/componentes.css';
import './estilos.css';
import { prepararArchivos } from './plataforma/fs.js';
import { ipcMain } from './plataforma/electron.js';
import { getDB, initDatabase } from '../../pc/src/database.js';
import '../../pc/src/ipc-handlers.js';
import '../../pc/src/preload.js';
import { router } from '../../pc/src/router.js';
import { initTheme, setActiveThemeMode } from '../../pc/src/utils/theme.js';
import { showToast } from '../../pc/src/utils/helpers.js';
import { icono } from '../../pc/src/utils/iconos.js';
import { registerNuevoPartido } from '../../pc/src/pages/nuevo-partido.js';
import { registerInforme } from '../../pc/src/pages/informe.js';
import { registerJugadores } from '../../pc/src/pages/jugadores.js';
import { registrarPartidos } from './paginas/partidos.js';
import { registrarScouting } from './paginas/scouting.js';
import { registrarAjustes } from './paginas/ajustes.js';
import { imprimirInforme } from './imprimir.js';
import { elegirVideo } from './videos.js';

globalThis.Buffer ??= { from: (datos) => datos }; // el código de la base de datos lo usa al guardar
Chart.register(...registerables);
window.Chart = Chart;

const SECCIONES = [['dashboard', 'panel', 'Partidos'], ['nuevo-partido', 'mas', 'Nuevo'], ['jugadores', 'jugadores', 'Jugadores'], ['ajustes', 'ajustes', 'Ajustes']];

// Cada página puede necesitar algún retoque al abrirse; la barra se esconde mientras se anota
function abrirCon(pagina, retocar) {
    const abrir = router.routes[pagina];
    router.register(pagina, async (contenido, params) => {
        document.body.dataset.pagina = pagina;
        contenido.scrollTop = 0;
        await abrir(contenido, params);
        retocar?.(contenido);
    });
}

function registrarPaginas() {
    registrarPartidos();
    registerNuevoPartido();
    registrarScouting();
    registerInforme();
    registerJugadores();
    registrarAjustes();
    ['dashboard', 'scouting', 'jugadores', 'ajustes'].forEach(p => abrirCon(p));
    // en directo, a pie de pista, lo normal es no tener vídeo
    abrirCon('nuevo-partido', (contenido) => contenido.querySelector('#radio-none').click());
    abrirCon('informe', (contenido) => { contenido.querySelector('#btn-volver-dash').textContent = '← Partidos'; });
}

function pintarBarra() {
    const barra = document.getElementById('barra');
    barra.innerHTML = SECCIONES.map(([pagina, dibujo, nombre]) => `<button class="nav-link" data-page="${pagina}">${icono(dibujo, 22)}<span>${nombre}</span></button>`).join('');
    barra.addEventListener('click', (e) => {
        const boton = e.target.closest('[data-page]');
        if (boton) router.navigate(boton.dataset.page);
    });
}

function guardarAlSalir() {
    // el sistema puede cerrar la app en cuanto deja de verse
    const guardar = () => { if (document.visibilityState === 'hidden') getDB()?.flush(); };
    document.addEventListener('visibilitychange', guardar);
    window.addEventListener('pagehide', () => getDB()?.flush());
}

async function arrancar() {
    initTheme();
    setActiveThemeMode('playa');
    await prepararArchivos({
        avisarFallo: () => showToast('No se ha podido guardar en este dispositivo. Exporta una copia desde Ajustes y libera espacio.', 'error')
    });
    await initDatabase();
    ipcMain.handle('pdf:generate', (_evento, html) => imprimirInforme(html));
    ipcMain.handle('dialog:openFile', elegirVideo);
    registrarPaginas();
    pintarBarra();
    guardarAlSalir();
    await router.navigate('dashboard');

    navigator.storage?.persist?.().catch(() => {});
    if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

window.addEventListener('unhandledrejection', (e) => showToast(`Error: ${e.reason?.message || e.reason || 'desconocido'}`, 'error'));

arrancar().catch((error) => {
    document.getElementById('content').innerHTML = `
        <div class="estado-vacio"><div class="estado-vacio-titulo">No se ha podido abrir VolleyStats</div>
        <div>Puede que el navegador esté en modo privado o sin espacio. Tus partidos no se han borrado.</div></div>`;
    console.error(error);
});

