// Piezas que comparten las páginas de ajustes de playa y de pista
import { getPrefs, savePrefs } from './theme.js';

export const fila = (titulo, ayuda, control) => `
    <div class="setting-row">
        <div>
            <div class="setting-label">${titulo}</div>
            ${ayuda ? `<div class="setting-hint">${ayuda}</div>` : ''}
        </div>
        ${control}
    </div>`;

export const tarjeta = (titulo, contenido) => `<div class="card settings-card"><h3 class="settings-section-title">${titulo}</h3>${contenido}</div>`;

// Controles ligados a una preferencia: se guardan solos (ver enlazarPrefs)
export const opciones = (prefs, pref, lista) => `
    <div class="theme-toggle-group" role="group">
        ${lista.map(([valor, etiqueta]) => `<button class="ajuste-opt ${prefs[pref] === valor ? 'active' : ''}" aria-pressed="${prefs[pref] === valor}" data-pref="${pref}" data-valor="${valor}">${etiqueta}</button>`).join('')}
    </div>`;

export const interruptor = (prefs, pref, nombre) => `
    <label class="toggle-switch">
        <input type="checkbox" data-pref="${pref}" ${prefs[pref] ? 'checked' : ''} aria-label="${nombre}">
        <span class="toggle-slider"></span>
    </label>`;

export const numero = (prefs, pref, min, max, unidad, nombre, paso = 1) => `
    <label class="ajuste-numero">
        <input type="number" class="form-input" data-pref="${pref}" min="${min}" max="${max}" step="${paso}" value="${prefs[pref]}" aria-label="${nombre}"> ${unidad}
    </label>`;

export const velocidad = (prefs) => `<select class="form-input ajuste-select" data-pref="videoDefaultSpeed" aria-label="Velocidad inicial">${[0.5, 0.75, 1, 1.25, 1.5, 2].map(v => `<option value="${v}" ${Number(prefs.videoDefaultSpeed) === v ? 'selected' : ''}>${v}×</option>`).join('')}</select>`;

export const tarjetaLectura = (prefs) => tarjeta('Lectura', [
    fila('Tamaño de texto', 'Mejora la lectura en pantallas pequeñas o a distancia', opciones(prefs, 'fontScale', [['compact', 'Pequeño'], ['normal', 'Normal'], ['large', 'Grande']])),
    fila('Densidad', 'Espaciado de la interfaz', opciones(prefs, 'density', [['normal', 'Normal'], ['compact', 'Compacta']])),
    fila('Reducir animaciones', 'Una interfaz más estable durante el scouting', interruptor(prefs, 'reduceMotion', 'Reducir animaciones'))
].join(''));

// secciones: { id: { grupo, titulo, html(prefs) } }
export function htmlPaginaAjustes({ secciones, actual, modalidad, volver }) {
    const grupos = Map.groupBy(Object.entries(secciones), ([, s]) => s.grupo);
    return `
        <div class="ajustes-page">
            <div class="page-header ajustes-cabecera">
                <div>
                    <h1 class="page-title">Ajustes</h1>
                    <p class="page-subtitle">${modalidad} · los cambios se guardan solos</p>
                </div>
                ${volver}
            </div>
            <div class="ajustes-cuerpo">
                <nav class="ajustes-nav" aria-label="Secciones de ajustes">
                    ${[...grupos].map(([grupo, lista]) => `
                        <div class="ajustes-nav-grupo">${grupo}</div>
                        ${lista.map(([id, { titulo }]) => `<button data-seccion="${id}" class="${id === actual ? 'active' : ''}" ${id === actual ? 'aria-current="true"' : ''}>${titulo}</button>`).join('')}`).join('')}
                </nav>
                <div class="ajustes-seccion">${secciones[actual].html(getPrefs())}</div>
            </div>
        </div>`;
}

export function enlazarPrefs(container) {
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
        savePrefs({ [select.dataset.pref]: select.dataset.texto !== undefined ? select.value : Number(select.value) });
    }));
    container.querySelectorAll('input[type="number"][data-pref]').forEach(input => input.addEventListener('change', () => {
        const { pref } = input.dataset;
        const escala = input.step === '1' ? 1 : 100;
        // vacío o no válido: se queda como estaba
        const valor = input.value === '' ? getPrefs()[pref] : Math.max(Number(input.min), Math.min(Number(input.max), Math.round(Number(input.value) * escala) / escala));
        input.value = valor;
        savePrefs({ [pref]: valor });
    }));
}

const normalizar = (texto) => texto.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export const buscadorAtajos = '<input type="search" class="form-input ajustes-buscar" id="buscar-atajo" placeholder="Buscar un atajo…" aria-label="Buscar un atajo">';

export function enlazarBuscadorAtajos(container) {
    container.querySelector('#buscar-atajo')?.addEventListener('input', (e) => {
        const buscado = normalizar(e.target.value.trim());
        container.querySelectorAll('.keybinding-group').forEach(grupo => {
            const filas = [...grupo.querySelectorAll('.keybinding-row')];
            filas.forEach(f => { f.hidden = !normalizar(f.textContent).includes(buscado); });
            grupo.hidden = filas.every(f => f.hidden);
            if (buscado) grupo.open = true;
        });
    });
}
