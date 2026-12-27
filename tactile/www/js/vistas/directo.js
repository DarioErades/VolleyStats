import { alCambiarDirecto, cambiarCodigo, crearCodigo, emitir, enlace, estadoDirecto, guardarEnlace, urlEntrenador } from '../directo.js';
import { qrSVG } from '../qr.js';
import { abrirHoja, alTocar, aviso, confirmar, esc, icono } from '../ui.js';

const sinCodigo = (fallo) => (fallo
  ? `<p class="texto">${esc(fallo)}</p><div class="acciones"><button class="boton principal" data-a="crear">Reintentar</button></div>`
  : '<p class="texto">Preparando el código</p>');

function conCodigo(partido) {
  const { codigo, servidor, auto } = enlace();
  const e = estadoDirecto(partido);
  return `<div class="directo-panel"><div>${qrSVG(urlEntrenador())}</div>
      <div class="directo-datos"><p class="texto">En la tablet del entrenador, entra en <b>${esc(servidor.replace(/^https?:\/\//, ''))}</b> y escribe:</p>
        <b class="codigo-grande">${esc(codigo)}</b>
        <p class="ayuda">También vale escanear el QR. Se queda vinculada para los siguientes partidos.</p></div></div>
    ${partido ? `<label class="ajuste"><div><b>Emitir este partido</b><small class="luz ${e.clave}">${esc(e.texto)}</small></div><input type="checkbox" class="llave" data-emitir ${partido.directo ? 'checked' : ''}></label>` : ''}
    <label class="ajuste"><div><b>Emitir solos los partidos nuevos</b><small>Empiezan al abrir la pista.</small></div><input type="checkbox" class="llave" data-auto ${auto ? 'checked' : ''}></label>
    <div class="ajuste"><div><b>Cambiar el código</b><small>Quien tenga el de ahora deja de ver los partidos.</small></div><button class="boton" data-a="cambiar">Código nuevo</button></div>`;
}

export function hojaDirecto(partido = null) {
  let quitar = null;
  abrirHoja({
    titulo: 'Directo para el entrenador', ancha: true,
    alCerrar: () => quitar?.(),
    alMontar(h) {
      const pintar = (fallo) => { h.cuerpo.innerHTML = enlace() ? conCodigo(partido) : sinCodigo(fallo); };
      const mensaje = (e) => (e.status ? e.message : 'Sin conexión con el servidor. Hace falta internet para sacar el código');
      const crear = async () => {
        pintar();
        try {
          await crearCodigo();
          if (partido) await emitir(partido);
          pintar();
        } catch (e) { pintar(mensaje(e)); }
      };
      quitar = alCambiarDirecto(() => {
        const luz = h.cuerpo.querySelector('.luz');
        const e = estadoDirecto(partido);
        if (luz) { luz.className = `luz ${e.clave}`; luz.textContent = e.texto; }
      });
      if (enlace()) pintar(); else crear();
      h.cuerpo.onchange = ({ target }) => {
        if ('emitir' in target.dataset) emitir(partido, target.checked);
        if ('auto' in target.dataset) guardarEnlace({ auto: target.checked });
      };
      alTocar(h.cuerpo, async (a) => {
        if (a === 'crear') crear();
        if (a !== 'cambiar' || !await confirmar({ titulo: 'Cambiar el código', texto: 'El entrenador tendrá que escribir el nuevo para seguir viendo los partidos.', si: 'Cambiar' })) return;
        try { await cambiarCodigo(); pintar(); } catch (e) { aviso(mensaje(e), 'mal'); }
      });
    }
  });
}
