// pagina de ajustes de playa, dividida en secciones

import { router } from '../router.js';
import { escapeHtml, formatDate, showToast } from '../utils/helpers.js';
import { getPrefs, savePrefs, PREFS_PLAYA } from '../utils/theme.js';
import { htmlSelectorTema, enlazarSelectorTema } from '../utils/selector-tema.js';
import { renderKeybindings, bindKeybindings } from '../utils/settings-ui.js';
import { MODOS } from '../utils/modos-playa.js';
import { version } from '../../package.json';
import { icono } from '../utils/iconos.js';
import { fila, tarjeta, opciones, interruptor, numero, velocidad, tarjetaLectura, htmlPaginaAjustes, enlazarPrefs, buscadorAtajos, enlazarBuscadorAtajos } from '../utils/ajustes-comunes.js';

let seccionActual = 'apariencia';

const SECCIONES = {
    apariencia: {
        grupo: 'General',
        titulo: `${icono('paleta')} Apariencia`,
        html: (prefs) => tarjeta('Tema', htmlSelectorTema('vóley playa')) + tarjetaLectura(prefs) + tarjeta('Vista previa', `
            <div class="preview-box">
                <button class="btn btn-primary">Botón primario</button>
                <button class="btn btn-secondary">Secundario</button>
                <span class="chip chip-accent">Etiqueta</span>
                <span class="text-accent" style="font-weight:700;">Texto de acento</span>
            </div>`)
    },
    atajos: {
        grupo: 'General',
        titulo: `${icono('teclado')} Atajos`,
        html: () => `${buscadorAtajos}${renderKeybindings('playa')}`
    },
    scouting: {
        grupo: 'Partido',
        titulo: `${icono('lista')} Scouting`,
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
            fila('Avisar cuando el set esté ganado', `Muestra un aviso para que lo cierres con «Set»`, interruptor(prefs, 'avisarFinSet', 'Avisar cuando el set esté ganado')),
            fila('Saque al empezar cada set', 'Se puede cambiar en el partido pulsando el balón del marcador', opciones(prefs, 'saqueInicial', [['local', 'Nosotros'], ['rival', 'Rival']]))
        ].join('')) + tarjeta('Paneles', fila('Tamaño y posición de los paneles', 'Vuelve a la distribución original, con y sin vídeo', `<button class="btn btn-secondary" id="btn-reset-paneles">${icono('restablecer')} Restablecer</button>`))
    },
    video: {
        grupo: 'Partido',
        titulo: `${icono('video')} Vídeo`,
        html: (prefs) => tarjeta('Reproducción', [
            fila('Salto de vídeo', 'Lo que avanza o retrocede con el teclado', numero(prefs, 'videoSeekSeconds', 1, 60, 'segundos', 'Salto de vídeo')),
            fila('Velocidad inicial', 'Se aplica al abrir un scouting', velocidad(prefs))
        ].join('')) + tarjeta('Generador de vídeos', [
            fila('Margen antes', 'Cuánto empieza el corte antes de la jugada', numero(prefs, 'clipAntes', 0, 10, 'segundos', 'Margen antes')),
            fila('Margen después', 'Cuánto sigue el corte tras la jugada', numero(prefs, 'clipDespues', 0, 10, 'segundos', 'Margen después')),
            fila('Incluir el marcador', 'Se puede cambiar en cada vídeo', interruptor(prefs, 'clipMarcador', 'Incluir el marcador')),
            fila('Mostrar las acciones de cada punto', 'Una tarjeta con la secuencia de la jugada', interruptor(prefs, 'clipAcciones', 'Mostrar las acciones de cada punto'))
        ].join('')) + tarjeta('Vídeos de YouTube descargados', fila('Vaciar la caché', 'Libera espacio. Se comparte con pista, y se volverán a descargar cuando hagan falta', `<button class="btn btn-secondary" id="btn-clear-yt-cache">${icono('eliminar')} Vaciar</button>`))
    },
    datos: {
        grupo: 'Datos',
        titulo: `${icono('guardar')} Datos`,
        html: (prefs) => tarjeta('Copias de seguridad de playa', [
            fila('Exportar copia de seguridad', `Guarda todos tus partidos y acciones en un archivo .db. ${prefs.ultimaCopiaPlaya ? `Última copia: ${escapeHtml(formatDate(prefs.ultimaCopiaPlaya))}` : 'Todavía no consta ninguna copia'}`, `<button class="btn btn-primary" id="btn-backup-db">${icono('exportar')} Exportar</button>`),
            fila('Restaurar copia de seguridad', 'Sustituye los datos actuales por una copia anterior (la app se reiniciará)', `<button class="btn btn-secondary btn-peligro" id="btn-restore-db">${icono('importar')} Restaurar</button>`)
        ].join('')) + tarjeta('Ajustes', fila('Restablecer los ajustes', 'Apariencia, scouting, vídeo y atajos de playa vuelven a su valor original. No borra partidos ni toca los atajos de pista', `<button class="btn btn-secondary" id="btn-reset-ajustes">${icono('restablecer')} Restablecer</button>`))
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

    container.innerHTML = htmlPaginaAjustes({
        secciones: SECCIONES, actual: seccionActual, modalidad: 'Vóley playa',
        volver: partido ? `<button class="btn btn-primary" id="btn-volver-partido">${icono('volver')} Volver al partido</button>` : ''
    });

    container.querySelector('.ajustes-nav').addEventListener('click', (e) => {
        const boton = e.target.closest('[data-seccion]');
        if (!boton) return;
        seccionActual = boton.dataset.seccion;
        renderPage(container);
        container.querySelector(`[data-seccion="${seccionActual}"]`).focus();
    });
    container.querySelector('#btn-volver-partido')?.addEventListener('click', () => router.navigate('scouting', partido));

    enlazarPrefs(container);
    enlazarSelectorTema(container);
    bindAcciones(container);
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
        if (!confirm('Restaurar una copia SUSTITUIRÁ todos los datos actuales y la app se reiniciará.\n\n¿Continuar?')) return;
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
    enlazarBuscadorAtajos(container);
}
