import { alCambiarDirecto, desvincular, emitir, enlace, estadoDirecto, guardarEnlace, refrescarCodigo, SERVIDOR, urlEntrenador, vincular } from '../directo.js';
import { qrSVG } from '../qr.js';
import { abrirHoja, alTocar, aviso, confirmar, esc, icono } from '../ui.js';

const mostrarCodigo = (c) => `${c.slice(0, 4)} ${c.slice(4)}`;

const sinVincular = () => `<p class="texto">El entrenador ve en su tablet las estadísticas del partido mientras lo anotas, con filtros por jugador, rotación, zona y todo lo demás.</p>
  <ol class="pasos"><li>Entra en <b>${esc(SERVIDOR.replace('https://', ''))}</b> con tu cuenta y abre «Club y dispositivos».</li><li>Pulsa «Generar código» y escríbelo aquí.</li></ol>
  <form class="formulario" data-vincular>
    <div class="fila-campos"><label class="campo crece"><span>Código de 6 letras</span><input name="codigo" class="codigo-directo" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="8" required></label>
    <button class="boton principal">${icono('ok')} Vincular</button></div>
    <details><summary>Usar otro servidor</summary><label class="campo"><span>Dirección</span><input name="servidor" inputmode="url" autocomplete="off" placeholder="${esc(SERVIDOR)}"></label></details>
  </form>`;

function vinculada(partido) {
  const { club, codigo, servidor, auto } = enlace();
  const e = estadoDirecto(partido);
  return `<div class="directo-panel"><div>${qrSVG(urlEntrenador())}</div>
      <div class="directo-datos"><p class="texto">En la tablet del entrenador, escanea el QR o entra en <b>${esc(servidor.replace(/^https?:\/\//, ''))}/directo</b> y escribe:</p>
        <b class="codigo-grande">${esc(mostrarCodigo(codigo))}</b>
        <p class="ayuda">Solo hace falta la primera vez. Siempre enseña el partido que estés anotando.</p>
        <button class="boton" data-a="copiar">${icono('enviar')} Copiar enlace</button></div></div>
    ${partido ? `<label class="ajuste"><div><b>Emitir este partido</b><small class="luz ${e.clave}">${esc(e.texto)}</small></div><input type="checkbox" class="llave" data-emitir ${partido.directo ? 'checked' : ''}></label>` : ''}
    <label class="ajuste"><div><b>Emitir solos los partidos nuevos</b><small>Empiezan al abrir la pista.</small></div><input type="checkbox" class="llave" data-auto ${auto ? 'checked' : ''}></label>
    <div class="ajuste"><div><b>Vinculada a ${esc(club)}</b><small>Los partidos de esta tablet se quedan aunque la desvincules.</small></div><button class="boton" data-a="desvincular">Desvincular</button></div>`;
}

export function hojaDirecto(partido = null) {
  let quitar = null;
  abrirHoja({
    titulo: 'Directo para el entrenador', ancha: true,
    alCerrar: () => quitar?.(),
    alMontar(h) {
      let habiaEnlace = null;
      const pintar = () => { habiaEnlace = Boolean(enlace()); h.cuerpo.innerHTML = habiaEnlace ? vinculada(partido) : sinVincular(); };
      const actualizar = () => {
        if (Boolean(enlace()) !== habiaEnlace) return pintar();
        const luz = h.cuerpo.querySelector('.luz');
        const e = estadoDirecto(partido);
        if (luz) { luz.className = `luz ${e.clave}`; luz.textContent = e.texto; }
      };
      quitar = alCambiarDirecto(actualizar);
      pintar();
      if (enlace()) {
        const antes = enlace().codigo;
        refrescarCodigo().then(() => { if (enlace() && enlace().codigo !== antes) pintar(); }).catch(() => {});
      }
      h.cuerpo.onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target;
        const boton = f.querySelector('.principal');
        boton.disabled = true;
        try {
          await vincular(f.codigo.value, f.servidor.value);
          if (partido) await emitir(partido);
          pintar();
          aviso('Tablet vinculada');
        } catch (err) {
          aviso(err.status ? err.message : 'No se ha podido conectar con el servidor', 'mal');
          boton.disabled = false;
        }
      };
      h.cuerpo.onchange = ({ target }) => {
        if ('emitir' in target.dataset) emitir(partido, target.checked);
        if ('auto' in target.dataset) guardarEnlace({ auto: target.checked });
      };
      alTocar(h.cuerpo, async (a) => {
        if (a === 'copiar') navigator.clipboard.writeText(urlEntrenador()).then(() => aviso('Enlace copiado'), () => aviso('No se ha podido copiar', 'mal'));
        if (a === 'desvincular' && await confirmar({ titulo: 'Desvincular la tablet', texto: 'El entrenador deja de recibir los partidos hasta que la vincules otra vez.', si: 'Desvincular' })) await desvincular();
      });
    }
  });
}
