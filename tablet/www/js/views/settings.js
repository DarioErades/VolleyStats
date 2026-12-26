import { register, go } from '../nav.js';
import { icon, esc, toast, saveFile } from '../ui.js';
import { listMatches, listTeams, getHistorial, setHistorial } from '../store.js';
import { exportTodo } from '../stats.js';
import { filasListaCodigos, htmlFilasCodigos } from '../lista-codigos.js';
import { TEMAS, temaActual, aplicarTema } from '../tema.js';
import { suscribir, comprobarActualizacion, descargarEInstalar } from '../actualizador.js';
import { suscribirNube, estadoNube, vincularConCodigo, vincularConCuenta, elegirClub, desvincular, sincronizar } from '../nube.js';

let modoVinculo = 'codigo';
let seccion = 'aspecto';
const SECCIONES = [
  { titulo: 'General', opciones: [['aspecto', 'sol', 'Aspecto'], ['version', 'rotR', 'Actualizaciones']] },
  { titulo: 'Partido', opciones: [['historial', 'list', 'Historial de puntos']] },
  { titulo: 'Datos', opciones: [['nube', 'upload', 'Nube'], ['datos', 'download', 'Exportar datos']] }
];

const MUESTRA_CODIGOS = filasListaCodigos([
  { set: 1, cerrado: true, ganador: 'local', saqueInicio: 'rival', rotacion: 1, marcador: { local: 1, rival: 0 }, acciones: [
    { id: 1, tipo_accion: 'recepcion', dorsal: 8, resultado: '#' },
    { id: 2, tipo_accion: 'ataque', dorsal: 11, resultado: '#' }
  ] },
  { set: 1, cerrado: true, ganador: 'rival', saqueInicio: 'local', rotacion: 6, marcador: { local: 1, rival: 1 }, acciones: [
    { id: 3, tipo_accion: 'saque', dorsal: 7, resultado: '=' }
  ] }
], [], { colocador: (set, equipo) => (equipo === 'local' ? 6 : null) });

const LEYENDA = [
  ['* y a', 'Nuestro equipo y el rival'],
  ['*08RH#', 'Dorsal 08, recepción, tipo de balón y valoración'],
  ['S R E A B D', 'Saque, recepción, colocación, ataque, bloqueo y defensa'],
  ['# + ! - / =', 'De perfecta o punto a error'],
  ['*p01:00', 'Punto nuestro y cómo queda el marcador'],
  ['*z6', 'Zona del colocador al rotar'],
  ['*P06', 'Colocador que empieza el set'],
  ['1', 'A la derecha, el número de set']
];

function historialHtml(actual) {
  const opcion = (id, titulo, texto, muestra) => `<button class="hist-op${id === actual ? ' on' : ''}" data-act="historial" data-valor="${id}" aria-pressed="${id === actual}">
      <span class="hist-op-txt"><b>${titulo}</b><small class="muted">${texto}</small></span>${muestra}
    </button>`;
  return `${opcion('tarjetas', 'Con nombres', 'Una línea por acción, la última arriba.', `<span class="hist">
      <span class="h"><span class="tone bad"></span><b>7 Ana</b> <span class="muted">Saque fallado</span><span class="sc num">1 – 1</span></span>
      <span class="h"><span class="tone good"></span><b>11 Eva</b> <span class="muted">Punto de ataque</span><span class="sc num">1 – 0</span></span>
      <span class="h"><span class="tone good"></span><b>8 Sara</b> <span class="muted">Recepción perfecta</span><span class="sc num">0 – 0</span></span></span>`)}
    ${opcion('datavolley', 'Lista de códigos', 'Como en Data Volley, la última abajo.', `<span class="lista-codigos"><span class="lc-filas">${htmlFilasCodigos(MUESTRA_CODIGOS)}</span></span>`)}
    <div class="card caja leyenda-codigos">${LEYENDA.map(([codigo, texto]) => `<code>${codigo}</code><span>${texto}</span>`).join('')}</div>`;
}

function cuando(t) {
  if (!t) return 'nunca';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  return new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function nubeHtml(n) {
  if (!n.vinculado) {
    return `<p class="muted">Vincula la tablet a tu club: los partidos se suben solos a la nube, se ven en la web con todas las estadísticas y llegan al ordenador y a las demás tablets.</p>
      <div class="row" style="margin-bottom:12px">
        <button class="btn sm ${modoVinculo === 'codigo' ? 'primary' : ''}" data-act="modo-vinculo" data-modo="codigo">Con código</button>
        <button class="btn sm ${modoVinculo === 'cuenta' ? 'primary' : ''}" data-act="modo-vinculo" data-modo="cuenta">Con email y contraseña</button>
      </div>
      ${modoVinculo === 'codigo'
        ? '<div class="field"><label>Código</label><input class="input" id="nube-codigo" placeholder="6 letras (web → Club y dispositivos)" autocomplete="off" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:.15em"></div>'
        : '<div class="field"><label>Email</label><input class="input" id="nube-email" type="email" autocomplete="email"></div><div class="field" style="margin-top:10px"><label>Contraseña</label><input class="input" id="nube-pass" type="password" autocomplete="current-password"></div>'}
      <div class="field" style="margin-top:10px"><label>Servidor</label><input class="input" id="nube-servidor" value="${esc(n.servidor)}" placeholder="https://voley.tudominio.com" autocomplete="off"></div>
      <div class="row" style="margin-top:14px"><button class="btn primary" data-act="vincular">${icon('upload', 20)} Vincular</button></div>`;
  }
  return `<p><b>${esc(n.usuario?.nombre || '')}</b> <span class="muted">· ${esc(n.usuario?.email || '')} · ${esc(n.servidor.replace(/^https?:\/\//, ''))}</span></p>
    <div class="field"><label>Club</label><select class="input" id="nube-club">${n.clubId ? '' : '<option value="">Elige un club…</option>'}${(n.clubs || []).map((c) => `<option value="${c.id}" ${c.id === n.clubId ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></div>
    ${(n.clubs || []).length ? '' : '<p class="muted">Tu cuenta aún no está en ningún club: crea uno o únete desde la web.</p>'}
    <p class="muted" style="margin-top:12px">Última sincronización: ${cuando(n.ultimaSync)}${n.ultimoError ? ` · <span style="color:var(--bad-ink)">${esc(n.ultimoError)}</span>` : ''}</p>
    <div class="row">
      <button class="btn primary" data-act="sincronizar" ${n.sincronizando || !n.clubId ? 'disabled' : ''}>${icon('rotR', 20)} ${n.sincronizando ? 'Sincronizando…' : 'Sincronizar ahora'}</button>
      <button class="btn" data-act="desvincular">Desvincular</button>
    </div>`;
}

function textoFase(s) {
  if (s.fase === 'comprobando') return 'Buscando actualizaciones…';
  if (s.fase === 'al_dia') return 'Ya tienes la última versión.';
  if (s.fase === 'disponible') return `Hay una versión nueva disponible (${esc(s.versionName)}).`;
  if (s.fase === 'descargando') return `Descargando… ${s.porcentaje}%`;
  if (s.fase === 'error') return s.error;
  return 'Pulsa "Buscar actualización" para comprobar si hay una versión nueva.';
}

function temasHtml(actual) {
  return TEMAS.map((t) => `<button class="tema-opt${t.id === actual ? ' on' : ''}" data-act="tema" data-tema="${t.id}" aria-pressed="${t.id === actual}">
      <span class="tema-prev" style="background:${t.bg}">
        <span style="background:${t.surface}"></span><span style="background:${t.court}"></span><span style="background:${t.accent}"></span>
      </span>
      <span class="tema-txt"><b>${t.nombre}</b><small class="muted">${t.desc}</small></span>
      <span class="check">${t.id === actual ? icon('check', 16) : ''}</span>
    </button>`).join('');
}

function mount(root) {
  root.innerHTML = `<div class="screen">
    <div class="screen-head">
      <button class="icon-btn" data-act="back" aria-label="Volver">${icon('back')}</button>
      <h1>Ajustes</h1>
    </div>
    <div class="screen-body ajustes">
      <nav class="ajustes-nav" aria-label="Secciones de ajustes">
        ${SECCIONES.map((g) => `<div class="section-title">${g.titulo}</div>${g.opciones.map(([id, icono, texto]) => `<button data-act="seccion" data-seccion="${id}">${icon(icono, 20)} ${texto}</button>`).join('')}`).join('')}
      </nav>
      <div class="ajustes-panel">
        <section data-panel="aspecto">
          <h2>Aspecto</h2>
          <div class="tema-grid" id="temas">${temasHtml(temaActual())}</div>
        </section>
        <section data-panel="historial">
          <h2>Historial de puntos</h2>
          <p class="muted">Cómo se ven las acciones al anotar y en el historial del informe.</p>
          <div class="hist-opciones" id="historial">${historialHtml(getHistorial())}</div>
        </section>
        <section data-panel="nube">
          <h2>Nube</h2>
          <div class="card caja" id="nube"></div>
        </section>
        <section data-panel="datos">
          <h2>Exportar datos</h2>
          <div class="card caja">
            <p class="muted">Genera un solo archivo con todos los partidos y equipos de esta tablet para importarlo en la app de escritorio y sacar estadísticas conjuntas del equipo.</p>
            <p class="muted" id="exp-info"></p>
            <div class="row">
              <button class="btn primary" data-act="exportar-todo">${icon('download', 20)} Exportar todos los partidos</button>
            </div>
          </div>
        </section>
        <section data-panel="version">
          <h2>Actualizaciones</h2>
          <div class="card caja">
            <p class="muted" id="act-info">Versión instalada: …</p>
            <p id="act-estado">${textoFase({ fase: 'inicial' })}</p>
            <p class="muted" id="act-notas" style="display:none"></p>
            <div class="row">
              <button class="btn primary" data-act="buscar">${icon('download', 20)} Buscar actualización</button>
              <button class="btn primary" data-act="instalar" style="display:none">${icon('download', 20)} Descargar e instalar</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>`;

  const verSeccion = (id) => {
    seccion = id;
    root.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== id; });
    root.querySelectorAll('[data-seccion]').forEach((b) => b.classList.toggle('on', b.dataset.seccion === id));
  };
  verSeccion(seccion);

  const n = listMatches().length;
  root.querySelector('#exp-info').textContent = `${n} partido${n === 1 ? '' : 's'} · ${listTeams().length} equipo(s) guardado(s)`;

  window.Capacitor?.Plugins?.App?.getInfo?.()
    ?.then((i) => { root.querySelector('#act-info').textContent = `Versión instalada: ${i.version} (build ${i.build})`; })
    ?.catch(() => { root.querySelector('#act-info').textContent = ''; });

  const quitar = suscribir((s) => {
    const elEstado = root.querySelector('#act-estado');
    if (!elEstado) return;
    elEstado.textContent = textoFase(s);
    const notas = root.querySelector('#act-notas');
    notas.style.display = (s.fase === 'disponible' && s.notas) ? '' : 'none';
    notas.textContent = s.notas || '';
    const instalar = root.querySelector('[data-act="instalar"]');
    instalar.style.display = (s.fase === 'disponible' || s.fase === 'descargando') ? '' : 'none';
    instalar.disabled = s.fase === 'descargando';
    root.querySelector('[data-act="buscar"]').disabled = s.fase === 'comprobando' || s.fase === 'descargando';
  });

  const quitarNube = suscribirNube((n) => {
    const caja = root.querySelector('#nube');
    if (caja && !caja.contains(document.activeElement)) caja.innerHTML = nubeHtml(n);
  });

  root.onchange = (e) => {
    if (e.target.id === 'nube-club' && e.target.value) elegirClub(Number(e.target.value));
  };

  root.onclick = async (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    if (t.dataset.act === 'back') { quitar(); quitarNube(); return go('home'); }
    if (t.dataset.act === 'seccion') return verSeccion(t.dataset.seccion);
    if (t.dataset.act === 'historial') {
      setHistorial(t.dataset.valor);
      root.querySelector('#historial').innerHTML = historialHtml(t.dataset.valor);
      return;
    }
    if (t.dataset.act === 'modo-vinculo') {
      modoVinculo = t.dataset.modo;
      root.querySelector('#nube').innerHTML = nubeHtml(estadoNube());
      return;
    }
    if (t.dataset.act === 'vincular') {
      const servidor = root.querySelector('#nube-servidor').value;
      t.disabled = true;
      try {
        if (modoVinculo === 'codigo') await vincularConCodigo(servidor, root.querySelector('#nube-codigo').value);
        else await vincularConCuenta(servidor, root.querySelector('#nube-email').value, root.querySelector('#nube-pass').value);
        toast('Tablet vinculada a la nube', 'good');
      } catch (err) { toast(err.message || 'No se pudo vincular', 'bad'); t.disabled = false; }
      return;
    }
    if (t.dataset.act === 'sincronizar') {
      try { const r = await sincronizar(); if (r) toast(`Sincronizado: ${r.partidos} partido(s) subido(s)`, 'good'); } catch (err) { toast(err.message, 'bad'); }
      return;
    }
    if (t.dataset.act === 'desvincular') {
      await desvincular();
      toast('Tablet desvinculada');
      return;
    }
    if (t.dataset.act === 'tema') {
      aplicarTema(t.dataset.tema);
      root.querySelector('#temas').innerHTML = temasHtml(t.dataset.tema);
      return;
    }
    if (t.dataset.act === 'exportar-todo') {
      const matches = listMatches();
      if (!matches.length) return toast('No hay partidos que exportar', 'bad');
      try {
        await saveFile(`volleystats_todos_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(exportTodo(matches, listTeams())));
        toast(`${matches.length} partidos exportados`, 'good');
      } catch (err) { toast('No se pudo exportar', 'bad'); }
      return;
    }
    if (t.dataset.act === 'buscar') comprobarActualizacion();
    if (t.dataset.act === 'instalar') descargarEInstalar();
  };

  return () => { quitar(); quitarNube(); };
}

register('ajustes', mount);
