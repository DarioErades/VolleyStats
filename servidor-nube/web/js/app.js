// Enrutado por hash y estructura común (cabecera, navegación, menú de usuario).
import { api, sesion } from './api.js';
import { estado, cargarYo, cargarClub, club, elegirClub, equipoPorDefecto, equipoPorClave, recordarEquipo, equipos } from './estado.js';
import { icono } from '../lib/iconos.js';
import { esc, cargando, toast, vacio } from './util.js';
import { destruirTodas } from './graficas.js';
import { vistaAcceso } from './vistas/acceso.js';
import { vistaClubs } from './vistas/clubs.js';
import { vistaResumen } from './vistas/resumen.js';
import { vistaPartidos } from './vistas/partidos.js';
import { vistaPartido } from './vistas/partido.js';
import { vistaJugadores } from './vistas/jugadores.js';
import { vistaJugador } from './vistas/jugador.js';
import { vistaJuego } from './vistas/juego.js';
import { vistaComparar } from './vistas/comparar.js';
import { vistaClub } from './vistas/club.js';
import { vistaCompartir } from './vistas/compartir.js';

const app = document.getElementById('app');

const RUTAS = [
  [/^\/equipo\/([^/]+)$/, (m) => ({ vista: vistaResumen, equipo: m[1], tab: 'resumen' })],
  [/^\/equipo\/([^/]+)\/partidos$/, (m) => ({ vista: vistaPartidos, equipo: m[1], tab: 'partidos' })],
  [/^\/equipo\/([^/]+)\/jugadores$/, (m) => ({ vista: vistaJugadores, equipo: m[1], tab: 'jugadores' })],
  [/^\/equipo\/([^/]+)\/jugador\/(\d+)$/, (m) => ({ vista: vistaJugador, equipo: m[1], dorsal: Number(m[2]), tab: 'jugadores' })],
  [/^\/equipo\/([^/]+)\/juego$/, (m) => ({ vista: vistaJuego, equipo: m[1], tab: 'juego' })],
  [/^\/equipo\/([^/]+)\/comparar$/, (m) => ({ vista: vistaComparar, equipo: m[1], tab: 'comparar' })],
  [/^\/partido\/([^/]+)$/, (m) => ({ vista: vistaPartido, partido: decodeURIComponent(m[1]), tab: 'partidos' })],
  [/^\/club$/, () => ({ vista: vistaClub, tab: 'club', sinDatos: true })],
  [/^\/clubs$/, () => ({ vista: vistaClubs, sinNav: true, sinDatos: true })]
];

function cabecera(r, eq) {
  const c = club();
  const lista = equipos();
  const clave = eq ? encodeURIComponent(eq.clave) : '';
  const enlace = (tab, href, texto) => `<a href="${href}" class="${r.tab === tab ? 'activo' : ''}">${texto}</a>`;
  return `<header class="cabecera">
    <a class="marca" href="#/"><img src="/img/icono.png" alt="">VolleyStats</a>
    ${!r.sinNav && eq ? `<nav class="nav" aria-label="Secciones">
      ${enlace('resumen', `#/equipo/${clave}`, 'Resumen')}
      ${enlace('partidos', `#/equipo/${clave}/partidos`, 'Partidos')}
      ${enlace('jugadores', `#/equipo/${clave}/jugadores`, 'Jugadores')}
      ${enlace('juego', `#/equipo/${clave}/juego`, 'Sistema de juego')}
      ${enlace('comparar', `#/equipo/${clave}/comparar`, 'Comparar')}
      ${enlace('club', '#/club', 'Club y dispositivos')}
    </nav>` : `<nav class="nav">${c ? enlace('club', '#/club', 'Club y dispositivos') : ''}</nav>`}
    <div class="cabecera-der">
      ${lista.length > 1 && eq ? `<select id="sel-equipo" aria-label="Equipo">${lista.map((e) => `<option value="${esc(e.clave)}" ${e.clave === eq.clave ? 'selected' : ''}>${esc(e.nombre)} (${e.partidos.length})</option>`).join('')}</select>` : ''}
      <div class="menu-usuario" id="menu-usuario">
        <button class="btn btn-sm" id="btn-menu" aria-haspopup="true">${esc(c?.nombre || 'Mi cuenta')} ${icono('desplegar', 13)}</button>
        <div class="desplegable" role="menu">
          <div class="info">${esc(estado.yo?.usuario.nombre)}<br>${esc(estado.yo?.usuario.email)}</div>
          ${(estado.yo?.clubs || []).map((x) => `<button data-club="${x.id}">${x.id === c?.id ? `${icono('ok', 13)} ` : ''}${esc(x.nombre)}</button>`).join('')}
          <a href="#/club">Club y dispositivos</a>
          <a href="/directo">Ver un partido en directo</a>
          <a href="#/clubs">Crear o unirse a un club</a>
          <button id="btn-recargar">Actualizar datos</button>
          <button id="btn-tema">Cambiar tema claro/oscuro</button>
          <button id="btn-salir">Cerrar sesión</button>
        </div>
      </div>
    </div>
  </header>`;
}

let cerrarMenuCabecera = null;
function engancharCabecera() {
  const menu = document.getElementById('menu-usuario');
  document.getElementById('btn-menu')?.addEventListener('click', (e) => { e.stopPropagation(); menu.classList.toggle('abierto'); });
  if (cerrarMenuCabecera) document.removeEventListener('click', cerrarMenuCabecera);
  cerrarMenuCabecera = () => document.getElementById('menu-usuario')?.classList.remove('abierto');
  document.addEventListener('click', cerrarMenuCabecera);
  menu?.querySelectorAll('[data-club]').forEach((b) => b.addEventListener('click', () => { elegirClub(Number(b.dataset.club)); location.hash = '#/'; render(); }));
  document.getElementById('btn-salir')?.addEventListener('click', async () => {
    try { await api('POST', '/api/logout'); } catch { /* da igual */ }
    sesion.borrar(); location.hash = '#/acceso';
  });
  document.getElementById('btn-recargar')?.addEventListener('click', async () => { await cargarClub(true); toast('Datos actualizados', 'ok'); render(); });
  document.getElementById('btn-tema')?.addEventListener('click', () => {
    const oscuro = getComputedStyle(document.documentElement).colorScheme.includes('dark');
    const t = oscuro ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('vs.tema', t); } catch { /* nada */ }
    render();
  });
  document.getElementById('sel-equipo')?.addEventListener('change', (e) => {
    recordarEquipo(e.target.value);
    const actual = location.hash.match(/^#\/equipo\/[^/]+(\/(partidos|jugadores|juego|comparar))?/);
    location.hash = `#/equipo/${encodeURIComponent(e.target.value)}${actual?.[1] || ''}`;
  });
}

const pantallaDeEntrenador = () => { try { return localStorage.getItem('directo.codigo'); } catch { return null; } };

let renderId = 0;
export async function render() {
  const id = ++renderId;
  destruirTodas();
  const ruta = location.hash.replace(/^#/, '') || '/';
  const mComp = /^\/compartir\/([^/]+)$/.exec(ruta);
  if (mComp) return vistaCompartir(app, decodeURIComponent(mComp[1]));
  if (!sesion.get()?.token) {
    if (ruta === '/' && pantallaDeEntrenador()) return location.replace('/directo');
    if (ruta !== '/acceso') { location.hash = '#/acceso'; return; }
    return vistaAcceso(app, render);
  }
  if (ruta === '/acceso') { location.hash = '#/'; return; }

  try {
    if (!estado.yo) { app.innerHTML = cargando(); await cargarYo(); }
    if (!estado.yo.clubs.length && ruta !== '/clubs') { location.hash = '#/clubs'; return; }

    let r = null;
    for (const [re, f] of RUTAS) { const m = re.exec(ruta); if (m) { r = f(m); break; } }

    if (!r?.sinDatos || ruta === '/club') {
      if (!estado.datos) { app.innerHTML = cargando(); await cargarClub(); }
    }
    if (id !== renderId) return;

    if (!r) {
      const eq = equipoPorDefecto();
      if (!eq) {
        app.innerHTML = cabecera({ tab: '' }, null) + `<main class="contenido">${vacio('Aún no hay partidos en la nube',
          'Vincula la app de escritorio o la tablet a este club y los partidos se subirán solos. En <b>Club y dispositivos</b> tienes el código para vincular.',
          '<a class="btn btn-primario" href="#/club">Vincular un dispositivo</a>')}</main>`;
        engancharCabecera();
        return;
      }
      location.hash = `#/equipo/${encodeURIComponent(eq.clave)}`;
      return;
    }

    let eq = null;
    if (r.equipo) {
      eq = equipoPorClave(decodeURIComponent(r.equipo));
      if (!eq) { location.hash = '#/'; return; }
      recordarEquipo(eq.clave);
    } else if (r.partido) {
      const p = estado.datos.get(r.partido);
      eq = equipos().find((e) => e.partidos.includes(p)) || equipoPorDefecto();
    } else if (estado.datos) eq = equipoPorDefecto();

    app.innerHTML = `${cabecera(r, eq)}<main class="contenido" id="vista">${cargando()}</main>`;
    engancharCabecera();
    await r.vista(document.getElementById('vista'), { ...r, eq, render });
    window.scrollTo({ top: 0 });
  } catch (e) {
    console.error(e);
    app.innerHTML = `<main class="contenido">${vacio('No se pudo cargar', esc(e.message), '<button class="btn" onclick="location.reload()">Reintentar</button>')}</main>`;
  }
}

window.addEventListener('hashchange', render);
render();
