// Apartado de apariencia que comparten los ajustes de playa y de pista
import { ACCENT_PRESETS, TEMAS, getPrefs, savePrefs } from './theme.js';
import { icono } from './iconos.js';

const maqueta = ({ fondo, panel, borde, texto }) => `
    <span class="tema-maqueta" style="--m-fondo:${fondo};--m-panel:${panel};--m-borde:${borde};--m-texto:${texto}">
        <span class="tema-maqueta-lateral"><i></i><i></i><i></i></span>
        <span class="tema-maqueta-cuerpo">
            <span class="tema-maqueta-marcador"><b>21</b><b>18</b></span>
            <span class="tema-maqueta-panel"><i></i><i></i><em></em></span>
        </span>
    </span>`;

const vistaTema = (tema) => tema.id === 'auto'
    ? `<span class="tema-vista partida">${maqueta(TEMAS[0])}${maqueta(TEMAS.find(t => t.id === 'light'))}</span>`
    : `<span class="tema-vista">${maqueta(tema)}</span>`;

const tarjetaTema = (tema, elegido) => `
    <button type="button" class="tema-tarjeta" data-elegir-tema="${tema.id}" aria-pressed="${tema.id === elegido}">
        ${vistaTema(tema)}
        <span class="tema-pie">
            <span class="tema-nombre">${icono(tema.icono, 15)} ${tema.nombre}</span>
            <span class="tema-desc">${tema.desc}</span>
        </span>
        <span class="tema-marca">${icono('ok', 13)}</span>
    </button>`;

const esPreset = (color) => ACCENT_PRESETS.some(c => c.value === color.toLowerCase());
const nombreColor = (color) => ACCENT_PRESETS.find(c => c.value === color.toLowerCase())?.name || color.toUpperCase();

export function htmlSelectorTema(modalidad) {
    const prefs = getPrefs();
    const acento = prefs.accent.toLowerCase();
    const propio = !esPreset(acento);
    return `
        <div class="selector-tema">
            <div class="tema-rejilla" role="group" aria-label="Tema">
                ${TEMAS.map(t => tarjetaTema(t, prefs.theme)).join('')}
            </div>
            <div class="setting-row">
                <div>
                    <div class="setting-label">Color de acento en ${modalidad}</div>
                    <div class="setting-hint">Botones y resaltados. <strong class="acento-nombre" data-nombre-acento>${nombreColor(acento)}</strong></div>
                </div>
                <div class="accent-picker" role="group" aria-label="Color de acento">
                    ${ACCENT_PRESETS.map(c => `<button type="button" class="accent-swatch ${acento === c.value ? 'active' : ''}" data-accent="${c.value}" aria-pressed="${acento === c.value}" title="${c.name}" aria-label="Color ${c.name}" style="--muestra:${c.value}">${icono('ok', 15)}</button>`).join('')}
                    <label class="accent-swatch accent-custom ${propio ? 'active' : ''}" title="Elegir otro color" ${propio ? `style="--muestra:${acento}"` : ''}>
                        <input type="color" id="accent-custom-input" value="${acento}" aria-label="Elegir otro color">${icono('cuentagotas', 15)}
                    </label>
                </div>
            </div>
            <div class="setting-row">
                <div>
                    <div class="setting-label">Estilo de interfaz</div>
                    <div class="setting-hint">El nuevo es más compacto, tipo consola de análisis. El viejo es el de las primeras versiones</div>
                </div>
                <div class="theme-toggle-group" role="group" aria-label="Estilo de interfaz">
                    ${[['nuevo', 'panel', 'Nuevo'], ['clasico', 'clasico', 'Viejo']].map(([id, dibujo, texto]) => `<button type="button" class="ajuste-opt ${prefs.uiStyle === id ? 'active' : ''}" data-estilo="${id}" aria-pressed="${prefs.uiStyle === id}">${icono(dibujo, 15)} ${texto}</button>`).join('')}
                </div>
            </div>
        </div>`;
}

export function enlazarSelectorTema(contenedor) {
    const raiz = contenedor.querySelector('.selector-tema');
    if (!raiz) return;
    const marcar = (selector, activo) => raiz.querySelectorAll(selector).forEach(b => {
        b.classList.toggle('active', b === activo);
        b.setAttribute('aria-pressed', String(b === activo));
    });
    const propio = raiz.querySelector('.accent-custom');
    const pintarAcento = (color) => {
        raiz.querySelector('[data-nombre-acento]').textContent = nombreColor(color);
        propio.classList.toggle('active', !esPreset(color));
        if (esPreset(color)) propio.style.removeProperty('--muestra');
        else propio.style.setProperty('--muestra', color);
    };

    raiz.addEventListener('click', (e) => {
        const tema = e.target.closest('[data-elegir-tema]');
        const color = e.target.closest('[data-accent]');
        const estilo = e.target.closest('[data-estilo]');
        if (tema) {
            savePrefs({ theme: tema.dataset.elegirTema });
            marcar('[data-elegir-tema]', tema);
        } else if (color) {
            savePrefs({ accent: color.dataset.accent });
            marcar('[data-accent]', color);
            pintarAcento(color.dataset.accent);
        } else if (estilo) {
            savePrefs({ uiStyle: estilo.dataset.estilo });
            marcar('[data-estilo]', estilo);
        }
    });
    raiz.querySelector('#accent-custom-input').addEventListener('input', (e) => {
        savePrefs({ accent: e.target.value });
        marcar('[data-accent]', raiz.querySelector(`[data-accent="${e.target.value.toLowerCase()}"]`));
        pintarAcento(e.target.value);
    });
}
