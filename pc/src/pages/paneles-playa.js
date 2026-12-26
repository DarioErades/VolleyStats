// Paneles del scouting de playa: se mueven arrastrando la cabecera, cambian de alto por el borde
// inferior y de ancho por la barra entre columnas. El diseño se guarda solo en las preferencias.
import { getPrefs, savePrefs } from '../utils/theme.js';
import { icono } from '../utils/iconos.js';
import { buscarModulo, moverModulo, cambiarModulo, cambiarAncho, ANCHO_MIN } from '../utils/diseno-pista.js';
import { PANELES_PLAYA, disenoPlayaPorDefecto, normalizarDisenoPlaya } from '../utils/diseno-playa.js';

const ALTO_MIN = 80;
const ANCHO_MIN_DER = 320;

export function htmlPanel(id, contenido, { botones = '', fuera = '' } = {}) {
    const { icono: dibujo, titulo } = PANELES_PLAYA[id];
    return `
        <section class="modulo" data-modulo="${id}">
            <header class="modulo-cabecera" draggable="true" title="Arrastra para mover el panel">
                <span class="modulo-titulo">${icono(dibujo)} <span ${id === 'historial' ? 'class="timeline-title"' : ''}>${titulo}</span></span>
                <span class="modulo-botones">
                    ${botones}
                    <button class="modulo-btn" data-minimizar title="Minimizar / desplegar" aria-label="Minimizar o desplegar ${titulo}">▁</button>
                </span>
            </header>
            <div class="modulo-cuerpo">${contenido}</div>
            <div class="modulo-resize" title="Arrastra para cambiar la altura · doble clic: altura automática"></div>
            ${fuera}
        </section>`;
}

export const htmlColumnas = (paneles) => `
    <div class="layout-columnas" id="layout-columnas">
        <div class="layout-col" data-col="izq">${paneles}</div>
        <div class="layout-splitter" id="layout-splitter" title="Arrastra para cambiar el ancho · doble clic: ancho original"></div>
        <div class="layout-col" data-col="der"></div>
    </div>`;

// Devuelve una función que restablece el diseño original.
export function setupPaneles(conVideo) {
    const columnas = document.getElementById('layout-columnas');
    const clave = conVideo ? 'conVideo' : 'sinVideo';
    let diseno = normalizarDisenoPlaya(getPrefs().disenoScoutingPlaya?.[clave], conVideo);

    const el = (id) => columnas.querySelector(`.modulo[data-modulo="${id}"]`);
    const ponerAncho = (px) => {
        columnas.style.gridTemplateColumns = `min(${px}px, calc(100% - ${ANCHO_MIN_DER + 8}px)) 8px minmax(0, 1fr)`;
    };
    const aplicar = () => {
        ponerAncho(diseno.anchoIzq);
        ['izq', 'der'].forEach((col) => {
            const destino = columnas.querySelector(`.layout-col[data-col="${col}"]`);
            diseno.columnas[col].forEach((p, i) => {
                const modulo = el(p.id);
                // solo se mueve lo que cambia de sitio: mover el vídeo en el DOM lo pausa
                const actual = [...destino.children].filter((c) => c.classList.contains('modulo'))[i];
                if (actual !== modulo) destino.insertBefore(modulo, actual || null);
                modulo.classList.toggle('minimizado', p.min);
                modulo.classList.toggle('llenar', p.alto === 'llenar' && !p.min);
                modulo.style.height = Number.isFinite(p.alto) && !p.min ? `${p.alto}px` : '';
            });
        });
    };
    const cambiar = (nuevo) => {
        diseno = nuevo;
        savePrefs({ disenoScoutingPlaya: { ...(getPrefs().disenoScoutingPlaya || {}), [clave]: diseno } });
        aplicar();
    };
    aplicar();

    // el tamaño de texto de Ajustes aplica un zoom: el ratón va en píxeles de pantalla y el CSS no
    const zoom = () => columnas.currentCSSZoom || 1;
    const arrastrar = (e, mover, soltar) => {
        if (e.button !== 0) return;
        e.preventDefault();
        let movido = false;
        document.body.classList.add('diseno-redimensionando');
        const onMove = (ev) => { movido = true; mover(ev); };
        const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
            document.body.classList.remove('diseno-redimensionando');
            if (movido) soltar();
        };
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
    };

    columnas.querySelectorAll('.modulo').forEach((modulo) => {
        const id = modulo.dataset.modulo;
        modulo.querySelector('[data-minimizar]').addEventListener('click', (e) => {
            e.currentTarget.blur();
            cambiar(cambiarModulo(diseno, id, { min: !buscarModulo(diseno, id).modulo.min }));
        });

        const borde = modulo.querySelector('.modulo-resize');
        borde.addEventListener('mousedown', (e) => {
            const inicio = modulo.getBoundingClientRect().height / zoom();
            let alto = inicio;
            arrastrar(e, (ev) => {
                alto = Math.max(ALTO_MIN, Math.round(inicio + (ev.clientY - e.clientY) / zoom()));
                modulo.classList.remove('llenar');
                modulo.style.height = `${alto}px`;
            }, () => cambiar(cambiarModulo(diseno, id, { alto })));
        });
        borde.addEventListener('dblclick', () => cambiar(cambiarModulo(diseno, id, { alto: PANELES_PLAYA[id].alto })));
    });

    const separador = document.getElementById('layout-splitter');
    separador.addEventListener('mousedown', (e) => {
        let ancho = diseno.anchoIzq;
        arrastrar(e, (ev) => {
            const r = columnas.getBoundingClientRect();
            ancho = Math.max(ANCHO_MIN, Math.min((r.width / zoom()) - ANCHO_MIN_DER - 8, (ev.clientX - r.left) / zoom()));
            ponerAncho(ancho);
        }, () => cambiar(cambiarAncho(diseno, ancho)));
    });
    separador.addEventListener('dblclick', () => cambiar(cambiarAncho(diseno, disenoPlayaPorDefecto(conVideo).anchoIzq)));

    // mover paneles dentro de una columna o a la otra
    const marca = document.createElement('div');
    marca.className = 'layout-marcador';
    let arrastrado = null;
    const siguiente = (colEl, y) => [...colEl.querySelectorAll(':scope > .modulo')]
        .filter((m) => m.dataset.modulo !== arrastrado)
        .find((m) => { const r = m.getBoundingClientRect(); return y < r.top + r.height / 2; });

    columnas.querySelectorAll('.modulo-cabecera').forEach((cabecera) => {
        const modulo = cabecera.closest('.modulo');
        cabecera.addEventListener('dragstart', (e) => {
            if (modulo.classList.contains('modulo-ampliado')) { e.preventDefault(); return; }
            arrastrado = modulo.dataset.modulo;
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', arrastrado);
            document.body.classList.add('diseno-arrastrando');
            modulo.classList.add('arrastrando');
        });
        cabecera.addEventListener('dragend', () => {
            document.body.classList.remove('diseno-arrastrando');
            modulo.classList.remove('arrastrando');
            marca.remove();
            arrastrado = null;
        });
    });
    columnas.querySelectorAll('.layout-col').forEach((colEl) => {
        colEl.addEventListener('dragover', (e) => {
            if (!arrastrado) return;
            e.preventDefault();
            colEl.insertBefore(marca, siguiente(colEl, e.clientY) || null);
        });
        colEl.addEventListener('drop', (e) => {
            if (!arrastrado) return;
            e.preventDefault();
            const lista = diseno.columnas[colEl.dataset.col].map((p) => p.id);
            const antes = siguiente(colEl, e.clientY)?.dataset.modulo;
            marca.remove();
            cambiar(moverModulo(diseno, arrastrado, colEl.dataset.col, antes ? lista.indexOf(antes) : lista.length));
        });
    });

    return () => cambiar(disenoPlayaPorDefecto(conVideo));
}
