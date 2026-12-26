// La retransmisión en el PC: las peticiones las hace el proceso principal.
import { prepararRetransmision } from '../utils/retransmision-partidos.js';

const pedir = (canal) => async (...args) => {
    const r = await window.apiRetransmision[canal](...args);
    if (r.error) throw Object.assign(new Error(r.error), { status: r.status });
    return r.datos;
};

export const retransmision = prepararRetransmision({
    estado: pedir('estado'), listar: pedir('listar'), conectar: pedir('conectar'), enviar: pedir('enviar')
});

// Indicador junto al marcador y sección dentro del modal de ajustes; devuelve la función que los suelta.
export function montarEnPagina(id, nuestro, leer) {
    const caja = document.getElementById('ajustes-retransmision');
    const ajustes = document.getElementById('btn-ajustes-partido');
    let soltarSeccion = null;
    ajustes.addEventListener('click', () => {
        soltarSeccion?.();
        soltarSeccion = retransmision.seccion(caja, id, nuestro);
    });
    const soltarIndicador = retransmision.indicador(document.getElementById('indicador-retransmision'), id, () => {
        ajustes.click();
        caja.parentElement.scrollIntoView({ block: 'end' });
    });
    retransmision.abrir(id, leer);
    return () => { soltarSeccion?.(); soltarIndicador(); };
}

export const htmlSeccionRetransmision = `
    <section class="retra-seccion">
        <h4 class="form-label">Retransmisión</h4>
        <div id="ajustes-retransmision"></div>
    </section>`;
