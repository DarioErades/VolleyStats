// pantalla de selección de modalidad: Voley Playa vs Voley Pista

import beachImg from '../assets/beach-volleyball.jpg';
import indoorImg from '../assets/indoor-volleyball.jpg';
import logoImg from '../assets/logo.png';
import { version } from '../../package.json';
import { getPrefs } from '../utils/theme.js';
import { icono } from '../utils/iconos.js';

const htmlMitad = ({ modo, titulo, descripcion, imagen, acento }) => `
    <button type="button" class="mode-half" data-mode="${modo}" id="mode-half-${modo}" style="--mode-accent: ${acento}">
        <img src="${imagen}" alt="" class="mode-half-image" />
        <span class="mode-half-content">
            <span class="mode-half-title">${titulo}</span>
            <span class="mode-half-description">${descripcion}</span>
            <span class="mode-half-cta">Entrar ${icono('volver', 18)}</span>
        </span>
    </button>`;

export function renderModeSelector(container, onModeSelected) {
    container.style.display = 'block';
    const prefs = getPrefs();

    container.innerHTML = `
        <div class="mode-selector-screen">
            ${htmlMitad({
                modo: 'playa',
                titulo: 'Vóley playa',
                descripcion: 'Scouting de parejas 2 vs 2: side-out, ataque, recepción, bloqueo y defensa con vídeo integrado.',
                imagen: beachImg,
                acento: prefs.accentPlaya
            })}
            ${htmlMitad({
                modo: 'pista',
                titulo: 'Vóley pista',
                descripcion: 'Scouting de equipos 6 vs 6 estilo DataVolley: dorsales, rotaciones, informes y vídeo.',
                imagen: indoorImg,
                acento: prefs.accentPista
            })}
            <div class="mode-selector-footer">
                <h1 class="mode-selector-brand"><img src="${logoImg}" alt="" />VolleyStats</h1>
                <span>v${version} · Desarrollado por Darío Erades</span>
            </div>
        </div>
    `;

    // un <button> ya responde a clic, Enter y Espacio
    let elegido = false;
    container.querySelectorAll('.mode-half').forEach(mitad => {
        mitad.addEventListener('click', () => {
            if (elegido) return;
            elegido = true;

            // animación de salida
            const screen = container.querySelector('.mode-selector-screen');
            screen.style.transition = 'opacity 0.3s ease';
            screen.style.opacity = '0';

            setTimeout(() => {
                container.style.display = 'none';
                onModeSelected(mitad.dataset.mode);
            }, 300);
        });
    });
}
