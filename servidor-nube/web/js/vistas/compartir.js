// Vista pública de solo lectura para enlaces compartidos (#/compartir/:token).
import { prepararPartido } from '../estado.js';
import { esc, cargando, vacio } from '../util.js';
import { vistaPartido } from './partido.js';

export async function vistaCompartir(app, token) {
  app.innerHTML = `<header class="cabecera"><a class="marca" href="#/"><img src="/img/icono.png" alt="">VolleyStats</a><span class="chip acc">Vista compartida</span></header><main class="contenido" id="vista">${cargando()}</main>`;
  const vista = document.getElementById('vista');
  try {
    const r = await fetch(`/api/compartir/${encodeURIComponent(token)}`);
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(datos.error || `Error ${r.status}`);
    const p = prepararPartido(datos.partido);
    vistaPartido(vista, { partidoExterno: p, soloLectura: true, clubCompartido: datos.club });
  } catch (e) {
    vista.innerHTML = vacio('Enlace no disponible', esc(e.message || 'El enlace ha caducado o no existe.'));
  }
}
