import { register, go } from '../nav.js';
import { icon, esc, toast, saveFile } from '../ui.js';
import { listMatches, listTeams } from '../store.js';
import { exportTodo } from '../stats.js';
import { TEMAS, temaActual, aplicarTema } from '../tema.js';
import { suscribir, comprobarActualizacion, descargarEInstalar } from '../actualizador.js';
import { suscribirNube, estadoNube, vincularConCodigo, vincularConCuenta, elegirClub, desvincular, sincronizar } from '../nube.js';

let modoVinculo = 'codigo';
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
    <div class="screen-body">
      <div class="section-title">Tema</div>
      <div class="tema-grid" id="temas">${temasHtml(temaActual())}</div>
      <div class="section-title" style="margin-top:24px">Nube</div>
      <div class="card" style="padding:4px 18px 18px" id="nube"></div>
      <div class="section-title" style="margin-top:24px">Datos</div>
      <div class="card" style="padding:4px 18px 18px">
        <p class="muted">Genera un solo archivo con todos los partidos y equipos de esta tablet para importarlo en la app de escritorio y sacar estadísticas conjuntas del equipo.</p>
        <p class="muted" id="exp-info"></p>
        <div class="row">
          <button class="btn primary" data-act="exportar-todo">${icon('download', 20)} Exportar todos los partidos</button>
        </div>
      </div>
      <div class="section-title" style="margin-top:24px">Actualizaciones</div>
      <div class="card" style="padding:4px 18px 18px">
        <p class="muted" id="act-info">Versión instalada: …</p>
        <p id="act-estado">${textoFase({ fase: 'inicial' })}</p>
        <p class="muted" id="act-notas" style="display:none"></p>
        <div class="row">
          <button class="btn primary" data-act="buscar">${icon('download', 20)} Buscar actualización</button>
          <button class="btn primary" data-act="instalar" style="display:none">${icon('download', 20)} Descargar e instalar</button>
        </div>
      </div>
    </div>
  </div>`;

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
