import { icono } from './iconos.js';
import { showToast } from './helpers.js';
import { comprobarInicio, formatoReloj, leerReloj, normalizarInicio } from './minuto-partido.js';

export function abrirInicioPartido({ contenedor, inicio, acciones, tiempoActual, duracion, mover = false, guardar, alCerrar }) {
    const actual = normalizarInicio(inicio);
    const cuantas = acciones.filter(a => Number(a.video_timestamp) > 0).length;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});

    const modal = document.createElement('div');
    modal.className = 'attack-modal';
    modal.id = 'modal-inicio-partido';
    modal.innerHTML = `
        <form class="notes-modal-content inicio-partido" role="dialog" aria-modal="true" aria-labelledby="inicio-partido-titulo" novalidate>
            <div class="notes-header">
                <h3 id="inicio-partido-titulo">${icono('cronometro', 18)} Inicio del partido</h3>
                <button type="button" class="btn btn-sm btn-secondary" data-inicio="cerrar" aria-label="Cerrar">${icono('cerrar')}</button>
            </div>
            <div class="inicio-partido-cuerpo">
                <p class="setting-hint">El minuto del vídeo que elijas será el 00:00:00 y las acciones mostrarán el minuto de partido.</p>
                <div>
                    <label class="form-label" for="inicio-partido-minuto">Minuto del vídeo en que empieza el partido</label>
                    <div class="inicio-partido-fila">
                        <input type="text" id="inicio-partido-minuto" class="form-input" inputmode="numeric" autocomplete="off" placeholder="00:00:00" value="${formatoReloj(actual || tiempoActual(), { decimas: true })}">
                        <button type="button" class="btn btn-secondary" data-inicio="actual">${icono('ubicacion')} Momento actual</button>
                    </div>
                </div>
                ${cuantas ? `
                <fieldset class="inicio-partido-opciones">
                    <legend class="form-label">Acciones ya registradas (${cuantas})</legend>
                    <label><input type="radio" name="inicio-mover" value="no" ${mover ? '' : 'checked'}>
                        <span><b>Dejarlas donde están en el vídeo</b><small>Ya coinciden con el vídeo: solo cambia el minuto que se muestra.</small></span></label>
                    <label><input type="radio" name="inicio-mover" value="si" ${mover ? 'checked' : ''}>
                        <span><b>Moverlas con el inicio</b><small>Conservan su minuto de partido. Para cuando has cambiado de vídeo o van desplazadas.</small></span></label>
                </fieldset>` : ''}
                <p class="inicio-partido-error" role="alert" hidden></p>
            </div>
            <div class="notes-footer inicio-partido-pie">
                ${actual ? '<button type="button" class="btn btn-secondary" data-inicio="quitar">Volver al minuto de vídeo</button>' : ''}
                <button type="submit" class="btn btn-primary">${icono('guardar')} Guardar</button>
            </div>
        </form>`;

    const campo = modal.querySelector('#inicio-partido-minuto');
    const aviso = modal.querySelector('.inicio-partido-error');
    const avisar = (texto) => { aviso.textContent = texto; aviso.hidden = !texto; };

    const cerrar = () => {
        window.removeEventListener('keydown', conEscape, true);
        modal.remove();
        alCerrar();
    };
    function conEscape(e) {
        if (!modal.isConnected) { window.removeEventListener('keydown', conEscape, true); return; }
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        cerrar();
    }
    const aplicar = async (nuevo, moverlas, mensaje) => {
        const problema = comprobarInicio(acciones, actual, nuevo, { mover: moverlas, duracion: duracion() });
        if (problema) { avisar(problema); return; }
        try {
            await guardar(nuevo, moverlas);
        } catch (err) {
            avisar(`No se pudo guardar: ${err.message}`);
            return;
        }
        cerrar();
        showToast(mensaje, 'success');
    };

    modal.addEventListener('keydown', (e) => e.stopPropagation());
    campo.addEventListener('input', () => avisar(''));
    modal.querySelector('[data-inicio="cerrar"]').addEventListener('click', cerrar);
    modal.querySelector('[data-inicio="actual"]').addEventListener('click', () => {
        campo.value = formatoReloj(tiempoActual(), { decimas: true });
        avisar('');
    });
    modal.querySelector('[data-inicio="quitar"]')?.addEventListener('click', () => aplicar(0, false, 'Las acciones vuelven a mostrar el minuto de vídeo'));
    modal.querySelector('form').addEventListener('submit', (e) => {
        e.preventDefault();
        const nuevo = leerReloj(campo.value);
        if (nuevo === null) { avisar('Escribe el minuto como 00:12:34.'); return; }
        const moverlas = modal.querySelector('[name="inicio-mover"]:checked')?.value === 'si';
        aplicar(nuevo, moverlas, nuevo ? `El partido empieza en el ${formatoReloj(nuevo)} del vídeo` : 'El partido empieza con el vídeo');
    });

    window.addEventListener('keydown', conEscape, true);
    contenedor.appendChild(modal);
    campo.focus();
    campo.select();
}
