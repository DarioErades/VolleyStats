// Hojas que suben desde abajo: menús, confirmaciones y formularios pensados para el pulgar.
import { escapeHtml } from '../../pc/src/utils/helpers.js';
import { icono } from '../../pc/src/utils/iconos.js';

// Abre una hoja y se resuelve con lo que se pase a cerrar(); undefined si se cierra sin elegir.
export function abrirHoja({ titulo, html, preparar }) {
    return new Promise((resolve) => {
        const hoja = document.createElement('dialog');
        hoja.className = 'hoja';
        hoja.innerHTML = `
            <div class="hoja-cabecera">
                <h2>${escapeHtml(titulo)}</h2>
                <button class="hoja-cerrar" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button>
            </div>
            <div class="hoja-cuerpo">${html}</div>`;
        let valor;
        const cerrar = (v) => { valor = v; hoja.close(); };
        hoja.addEventListener('close', () => { hoja.remove(); resolve(valor); });
        hoja.addEventListener('click', (e) => {
            if (e.target === hoja || e.target.closest('[data-cerrar]')) cerrar();
        });
        document.body.append(hoja);
        preparar?.(hoja, cerrar);
        hoja.showModal();
    });
}

// opciones: [{ valor, texto, clase }]; un { grupo } suelto pone un título
export const elegir = (titulo, opciones, aviso = '') => abrirHoja({
    titulo,
    html: `${aviso ? `<p class="hoja-aviso">${escapeHtml(aviso)}</p>` : ''}
        <div class="hoja-opciones">${opciones.map((o, i) => 'grupo' in o ? `<div class="hoja-grupo">${escapeHtml(o.grupo)}</div>` : `<button class="hoja-opcion ${o.clase || ''}" data-i="${i}">${escapeHtml(o.texto)}</button>`).join('')}</div>`,
    preparar: (hoja, cerrar) => hoja.addEventListener('click', (e) => {
        const boton = e.target.closest('[data-i]');
        if (boton) cerrar(opciones[boton.dataset.i].valor);
    })
});

export const confirmar = async (titulo, aviso, texto, clase = 'peligro') => Boolean(await elegir(titulo, [
    { valor: true, texto, clase }, { valor: false, texto: 'Cancelar' }
], aviso));
