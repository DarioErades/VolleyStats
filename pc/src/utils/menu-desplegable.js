// Menús desplegables de las barras de botones: agrupan las acciones que no hacen falta a la vista.
import { icono } from './iconos.js';

// grupos: [{ titulo, opciones: [{ id, icono, texto, ayuda, atajo, clase, datos, oculta }] }]
export function htmlMenu({ icono: dibujo, texto, etiqueta = texto, grupos, clase = 'btn btn-sm btn-secondary' }) {
    const visibles = grupos.map(g => ({ ...g, opciones: g.opciones.filter(o => o && !o.oculta) })).filter(g => g.opciones.length);
    if (!visibles.length) return '';
    return `
        <div class="menu-desplegable">
            <button type="button" class="${clase} menu-boton" aria-haspopup="menu" aria-expanded="false" ${texto ? '' : `title="${etiqueta}" aria-label="${etiqueta}"`}>${icono(dibujo)} ${texto ? `${texto} ${icono('desplegar', 12)}` : ''}</button>
            <div class="menu-panel" role="menu" aria-label="${etiqueta}" hidden>
                ${visibles.map(g => `
                    <div class="menu-grupo" role="group" ${g.titulo ? `aria-label="${g.titulo}"` : ''}>
                        ${g.titulo ? `<div class="menu-titulo">${g.titulo}</div>` : ''}
                        ${g.opciones.map(o => `
                            <button type="button" role="menuitem" class="menu-opcion ${o.clase || ''}" ${o.id ? `id="${o.id}"` : ''} ${o.datos || ''}>
                                ${icono(o.icono, 16)}
                                <span><b>${o.texto}</b>${o.ayuda ? `<small>${o.ayuda}</small>` : ''}</span>
                                ${o.atajo ? `<kbd>${o.atajo}</kbd>` : ''}
                            </button>`).join('')}
                    </div>`).join('')}
            </div>
        </div>`;
}

let abierto = null;

function cerrar({ enfocar = false } = {}) {
    if (!abierto) return;
    const boton = abierto.querySelector('.menu-boton');
    abierto.querySelector('.menu-panel').hidden = true;
    boton.setAttribute('aria-expanded', 'false');
    if (enfocar) boton.focus();
    abierto = null;
}

function abrir(menu) {
    cerrar();
    abierto = menu;
    const boton = menu.querySelector('.menu-boton');
    const panel = menu.querySelector('.menu-panel');
    boton.setAttribute('aria-expanded', 'true');
    panel.hidden = false;
    panel.classList.remove('hacia-arriba', 'a-la-izquierda');
    const caja = panel.getBoundingClientRect();
    if (caja.bottom > window.innerHeight - 8 && boton.getBoundingClientRect().top > caja.height) panel.classList.add('hacia-arriba');
    if (caja.left < 8) panel.classList.add('a-la-izquierda');
    panel.querySelector('.menu-opcion').focus({ preventScroll: true });
}

export function activarMenus() {
    document.addEventListener('click', (e) => {
        const boton = e.target.closest?.('.menu-boton');
        if (boton) {
            const menu = boton.closest('.menu-desplegable');
            if (menu === abierto) cerrar(); else abrir(menu);
        } else if (abierto) cerrar();
    });
    // en captura: con un menú abierto las teclas son suyas y no de los atajos del scouting
    window.addEventListener('keydown', (e) => {
        if (!abierto) return;
        if (!abierto.isConnected) { abierto = null; return; }
        const opciones = [...abierto.querySelectorAll('.menu-opcion')];
        const i = opciones.indexOf(document.activeElement);
        const destino = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key];
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); cerrar({ enfocar: true }); }
        else if (e.key === 'Tab') cerrar({ enfocar: true });
        else if (destino !== undefined) { e.preventDefault(); opciones.at(destino % opciones.length).focus(); }
    }, true);
}
