import { rival } from '../lib/tactile/geometria.js';
import { esc } from '../js/util.js';
import { aplanar, conCriterio, filtrarAcciones, filtrarPuntos, SIN_FILTROS } from './datos.js';
import { conectar } from './conexion.js';
import { activos, alternar, cuantos, panelFiltros } from './filtros.js';
import { direcciones, estadoDe, jugadaEnCurso, jugadas, jugadores, reparto, resumen, rotaciones } from './vistas.js';

const app = document.getElementById('app');
const guardado = {
  leer(k) { try { return localStorage.getItem(`directo.${k}`); } catch { return null; } },
  poner(k, v) { try { if (v === null) localStorage.removeItem(`directo.${k}`); else localStorage.setItem(`directo.${k}`, v); } catch { /* sin almacenamiento */ } }
};
const PESTANAS = { resumen: ['Resumen', resumen], jugadores: ['Jugadores', jugadores], direcciones: ['Direcciones', direcciones], rotaciones: ['Rotaciones', rotaciones], reparto: ['Distribución', reparto], jugadas: ['Jugadas', jugadas] };
const NUMERICOS = ['sets', 'jugadores', 'rot', 'rotRival', 'salida', 'llegada'];
const ICONOS = {
  filtros: '<path d="M4 6h16M7 12h10M10 18h4"/>', cerrar: '<path d="M6 6l12 12M18 6 6 18"/>', tema: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  balon: '<circle cx="12" cy="12" r="9"/><path d="M12 12c0-4 2-7 5-8M12 12c-3.5 2-7 2-9.5.5M12 12c3.5 2 5 5 4.5 8"/>', salir: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h9"/>'
};
const icono = (n, lado = 20) => `<svg width="${lado}" height="${lado}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONOS[n]}</svg>`;

const ui = { pestana: guardado.leer('pestana') || 'resumen', eq: null, f: { ...SIN_FILTROS }, orden: '', mapa: 'flechas', mapaF: 'A', punto: null, panel: false, menu: false };
let conexion = null;
let red = null;
let datos = null;

// ---------- entrar con el código ----------
const limpiar = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function entrada(error = '', codigo = '') {
  conexion?.cerrar();
  conexion = red = datos = null;
  app.className = 'entrada';
  app.innerHTML = `<form><h1>El partido, en directo</h1><p>Escribe el código que sale en la tablet que anota, en Tactile Stats.</p>
    <label>Código<input name="codigo" value="${esc(codigo)}" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="7" placeholder="ABC234" required ${codigo ? '' : 'autofocus'}></label>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}<button class="principal">Ver el partido</button><a href="/#/acceso">Entrar con mi cuenta</a></form>`;
  const form = app.querySelector('form');
  form.codigo.oninput = () => { if (limpiar(form.codigo.value).length === 6) form.requestSubmit(); };
  form.onsubmit = (e) => {
    e.preventDefault();
    const c = limpiar(e.target.codigo.value);
    if (c.length !== 6) return entrada('El código tiene 6 letras y números.', c);
    history.replaceState(null, '', `#${c}`);
    empezar(c);
  };
}

function empezar(codigo) {
  conexion?.cerrar();
  datos = null;
  app.className = 'directo';
  app.innerHTML = `<header class="marcador"></header><nav class="pestanas"></nav><aside class="panel" aria-label="Filtros"></aside><main></main>`;
  let entrado = false;
  conexion = conectar(codigo, (e) => {
    if (e.error) {
      if (guardado.leer('codigo') === codigo) guardado.poner('codigo', null);
      return entrada(e.error, codigo);
    }
    if (!entrado && e.conectado) { entrado = true; guardado.poner('codigo', codigo); }
    red = e;
    calcular();
    pintar();
  });
  pintar();
}

// ---------- cálculo ----------
function calcular() {
  const { doc } = red;
  if (!doc) { datos = null; return; }
  if (datos?.doc === doc) return;
  const otro = datos?.doc.uid !== doc.uid;
  const partido = conCriterio(doc);
  datos = { doc, partido, estado: estadoDe(partido), puntos: aplanar(partido) };
  if (otro) {
    const mio = guardado.leer('equipo');
    ui.eq = mio && partido.equipos.V.nombre === mio && partido.equipos.L.nombre !== mio ? 'V' : 'L';
    Object.assign(ui, { f: { ...SIN_FILTROS }, punto: null });
  }
}

function contexto() {
  const { partido, estado, puntos: todos } = datos;
  const { eq, f } = ui;
  const puntos = filtrarPuntos(todos, eq, f);
  return { partido, estado, todos, eq, f, ui, puntos, setActual: todos.filter((p) => p.set === estado.set), acciones: filtrarAcciones(puntos, eq, f) };
}

// ---------- pintado ----------
function situacion() {
  if (!red?.conectado) return ['mal', red ? 'Reconectando' : 'Conectando'];
  if (!datos) return ['espera', 'Conectado'];
  if (datos.estado.terminado) return ['espera', 'Terminado'];
  const min = Math.floor((Date.now() - datos.doc.actualizado) / 60000);
  if (min < 3) return ['bien', 'En directo'];
  return ['espera', min < 60 ? `Sin novedades hace ${min} min` : min < 1440 ? `Último dato hace ${Math.floor(min / 60)} h` : 'Partido guardado'];
}

function poner(selector, html) {
  const el = app.querySelector(selector);
  if (!el || el.dataset.html === html) return;
  const sitios = [el, ...el.querySelectorAll('.desliza')].map((x) => [x.scrollTop, x.scrollLeft]);
  el.innerHTML = html;
  el.dataset.html = html;
  [el, ...el.querySelectorAll('.desliza')].forEach((x, i) => { if (sitios[i]) [x.scrollTop, x.scrollLeft] = sitios[i]; });
}

function marcador(c) {
  const [luz, texto] = situacion();
  const estado = `<div class="mandos-cab"><span class="luz ${luz}">${texto}</span>
    <button class="cuadrado" data-a="tema" aria-label="Tema claro u oscuro">${icono('tema')}</button><button class="cuadrado" data-a="salir" aria-label="Usar otro código">${icono('salir')}</button></div>`;
  if (!c) return `<div class="titulo"><b>VolleyStats</b></div>${estado}`;
  const { estado: e, partido, eq } = c;
  const lado = (x, clase) => `<div class="lado ${clase}"><button data-a="equipo" data-v="${x}" class="${x === eq ? 'si' : ''}" aria-pressed="${x === eq}"><i class="equipo-color" style="background:${esc(partido.equipos[x].color)}"></i><b>${esc(partido.equipos[x].nombre)}</b></button>
    <span class="saca">${e.saca === x && !e.setTerminado ? icono('balon', 22) : ''}</span><strong>${e.puntos[x]}</strong></div>`;
  const varios = red.partidos.length > 1;
  const lista = ui.menu ? `<div class="menu">${red.partidos.map((p) => `<button data-a="partido" data-v="${esc(p.uid)}" class="${p.uid === datos.doc.uid ? 'si' : ''}"><b>${esc(p.equipos.L.nombre)} - ${esc(p.equipos.V.nombre)}</b><small>${esc(p.fecha.split('-').reverse().join('/'))} · ${p.marcador.sets.L}-${p.marcador.sets.V}${p.marcador.terminado ? '' : ` · Set ${p.marcador.set}, ${p.marcador.puntos.L}-${p.marcador.puntos.V}`}</small></button>`).join('')}</div>` : '';
  return `<div class="tablero">${lado('L', '')}<div class="sets"><small>${e.terminado ? 'Final' : `Set ${e.set || 1}`}</small><b>${e.sets.L}-${e.sets.V}</b><span>${e.parciales.map((s) => `${s.L}-${s.V}`).join('  ')}</span></div>${lado('V', 'der')}</div>
    <div class="vivo">${jugadaEnCurso(c) || `<span>${e.terminado ? 'Partido terminado' : e.setTerminado ? (e.set ? 'Set terminado' : 'Aún no ha empezado') : `Tiempos ${e.tiempos.L}-${e.tiempos.V} · Cambios ${e.cambios.L}-${e.cambios.V}`}</span>`}</div>
    ${varios ? `<div class="partidos"><button data-a="menu" aria-expanded="${ui.menu}">Partidos <b>${red.partidos.length}</b></button>${lista}</div>` : ''}${estado}`;
}

function pintar() {
  if (!app.classList.contains('directo')) return;
  const c = datos && contexto();
  poner('.marcador', marcador(c));
  if (!c) {
    poner('.pestanas', '');
    poner('.panel', '');
    poner('main', `<div class="espera-partido"><h1>${red?.conectado ? 'Esperando el partido' : 'Conectando'}</h1><p>${red?.conectado ? 'Las estadísticas salen aquí solas en cuanto se abra un partido en Tactile Stats con el directo encendido. Puedes dejar esta pantalla abierta.' : 'Un momento.'}</p></div>`);
    return;
  }
  const n = cuantos(ui.f);
  app.classList.toggle('con-panel', ui.panel);
  poner('.pestanas', `${Object.entries(PESTANAS).map(([k, [t]]) => `<button data-a="pestana" data-v="${k}" class="${k === ui.pestana ? 'si' : ''}">${t}</button>`).join('')}<button class="abrir-filtros" data-a="panel">${icono('filtros')} Filtros${n ? ` <b>${n}</b>` : ''}</button>`);
  poner('.panel', `<header><div class="segmentos">${['L', 'V'].map((x) => `<button data-a="equipo" data-v="${x}" class="${x === ui.eq ? 'si' : ''}">${esc(c.partido.equipos[x].nombre)}</button>`).join('')}</div><button class="cuadrado cerrar-panel" data-a="panel" aria-label="Cerrar los filtros">${icono('cerrar')}</button></header>${panelFiltros(c)}`);
  poner('main', activos(c) + (PESTANAS[ui.pestana] || PESTANAS.resumen)[1](c));
}

// ---------- acciones ----------
const filtrar = (k, v) => { ui.f = alternar(ui.f, k, NUMERICOS.includes(k) ? Number(v) : v); };
function cambiarEquipo(eq) {
  if (eq === ui.eq) return;
  ui.eq = eq;
  ui.f = { ...ui.f, jugadores: [], rot: ui.f.rotRival, rotRival: ui.f.rot };
}

const acciones = {
  pestana({ v }) { ui.pestana = v; guardado.poner('pestana', v); app.querySelector('main').scrollTop = 0; },
  equipo({ v }) { cambiarEquipo(v); guardado.poner('equipo', datos.partido.equipos[v].nombre); },
  filtro: ({ k, v }) => filtrar(k, v),
  limpiar() { ui.f = { ...SIN_FILTROS }; },
  jugador({ eq, v }) {
    if (eq !== ui.eq) cambiarEquipo(eq);
    filtrar('jugadores', v);
    if (ui.pestana === 'resumen') { ui.pestana = 'jugadores'; app.querySelector('main').scrollTop = 0; }
  },
  valor: ({ v }) => filtrar('valores', v),
  zona: ({ v }) => filtrar('llegada', v),
  rot: ({ v }) => filtrar('rot', v),
  tras({ v }) { ui.f = { ...ui.f, tras: v ? [v] : [] }; },
  ordenar({ v }) { ui.orden = v; },
  mapa({ v }) { ui.mapa = v; },
  mapaF({ v }) { ui.mapaF = v; },
  punto({ v }) { ui.punto = Number(v); },
  panel() { ui.panel = !ui.panel; },
  menu() { ui.menu = !ui.menu; },
  partido({ v }) { ui.menu = false; conexion.elegir(v); },
  tema() {
    const t = getComputedStyle(document.documentElement).colorScheme.includes('dark') ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('vs.tema', t); } catch { /* sin almacenamiento */ }
  },
  salir() {
    guardado.poner('codigo', null);
    history.replaceState(null, '', location.pathname);
    entrada();
  }
};
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  if (!b) { if (ui.menu) { ui.menu = false; pintar(); } return; }
  acciones[b.dataset.a]?.(b.dataset);
  pintar();
});

// La pantalla de la tablet no se apaga mientras se ve el partido
async function despierta() {
  if (!document.hidden) await navigator.wakeLock?.request('screen').catch(() => {});
}
document.addEventListener('visibilitychange', despierta);
despierta();
setInterval(() => { if (red) pintar(); }, 20_000);

const deEnlace = () => limpiar(location.hash.slice(1));
window.addEventListener('hashchange', () => { if (deEnlace()) empezar(deEnlace()); });
const inicial = deEnlace() || guardado.leer('codigo');
if (inicial) empezar(inicial); else entrada();
