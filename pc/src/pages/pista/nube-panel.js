// Tarjeta de Ajustes para vincular el escritorio con VolleyStats Nube y ver el estado de la sincronización.
import { showToast } from '../../utils/helpers.js';
import { icono } from '../../utils/iconos.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function cuando(t) {
  if (!t) return 'nunca';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  return new Date(t).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function tarjetaNube() {
  return `<div class="card settings-card" style="margin-bottom:16px; padding:20px;" id="tarjeta-nube">
    <h3 class="settings-section-title" style="margin-bottom:16px;">${icono('nube', 18)} Nube (sincronizar con tablets, otros ordenadores y la web)</h3>
    <div id="nube-cuerpo"><span class="setting-hint">Cargando…</span></div>
  </div>`;
}

export async function montarNube(container) {
  const cuerpo = container.querySelector('#nube-cuerpo');
  if (!cuerpo || !window.apiNube) return;
  let modo = 'codigo';

  const pintar = (s) => {
    if (!s.vinculado) {
      cuerpo.innerHTML = `
        <p class="setting-hint" style="margin-bottom:12px">Vincula este ordenador a tu club: los partidos y equipos se suben solos y se bajan los de las tablets y otros ordenadores.${s.servidor ? ` Las estadísticas se ven en <b>${esc(s.servidor.replace(/^https?:\/\//, ''))}</b>.` : ''}</p>
        <div class="theme-toggle-group" style="display:flex; gap:8px; margin-bottom:12px">
          <button class="btn ${modo === 'codigo' ? 'btn-primary' : 'btn-secondary'}" data-modo="codigo">Con código</button>
          <button class="btn ${modo === 'cuenta' ? 'btn-primary' : 'btn-secondary'}" data-modo="cuenta">Con email y contraseña</button>
        </div>
        <form id="f-nube" style="display:grid; gap:10px; max-width:460px">
          ${modo === 'codigo'
            ? '<input class="form-input" name="codigo" placeholder="Código de 6 letras (web → Club y dispositivos)" required autocomplete="off" style="text-transform:uppercase; letter-spacing:.15em">'
            : '<input class="form-input" type="email" name="email" placeholder="Email" required><input class="form-input" type="password" name="password" placeholder="Contraseña" required>'}
          <input class="form-input" type="url" name="servidor" value="${esc(s.servidor)}" placeholder="URL de tu servidor (ej. https://voley.tudominio.com)" required>
          <div><button class="btn btn-primary" type="submit">Vincular</button></div>
        </form>`;
      cuerpo.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.modo; pintar(s); }));
      cuerpo.querySelector('#f-nube').addEventListener('submit', async (e) => {
        e.preventDefault();
        const datos = Object.fromEntries(new FormData(e.target));
        const btn = e.target.querySelector('button[type=submit]');
        btn.disabled = true; btn.textContent = 'Vinculando…';
        try {
          const r = modo === 'codigo' ? await window.apiNube.vincular(datos) : await window.apiNube.login(datos);
          showToast('Ordenador vinculado a la nube', 'success');
          pintar(r);
        } catch (err) {
          showToast(err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error');
          btn.disabled = false; btn.textContent = 'Vincular';
        }
      });
      return;
    }
    const r = s.ultimoResumen;
    cuerpo.innerHTML = `
      <div class="setting-row" style="display:flex; justify-content:space-between; align-items:center; gap:16px; margin-bottom:14px">
        <div>
          <div class="setting-label" style="font-weight:500">${esc(s.usuario?.nombre || '')} <span class="setting-hint">· ${esc(s.usuario?.email || '')}</span></div>
          <div class="setting-hint">Servidor ${esc(s.servidor.replace(/^https?:\/\//, ''))}</div>
        </div>
        <button class="btn btn-secondary" id="nube-desvincular">Desvincular</button>
      </div>
      <div class="setting-row" style="display:flex; justify-content:space-between; align-items:center; gap:16px; margin-bottom:14px">
        <div><div class="setting-label" style="font-weight:500">Club</div><div class="setting-hint">Los equipos y partidos de este ordenador se comparten con el club elegido</div></div>
        <select class="form-input" id="nube-club" style="min-width:200px">${s.clubId ? '' : '<option value="">Elige un club…</option>'}${s.clubs.map((c) => `<option value="${c.id}" ${c.id === s.clubId ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select>
      </div>
      ${s.clubs.length ? '' : '<p class="setting-hint" style="color:var(--accent-warning)">Tu cuenta aún no está en ningún club: crea uno o únete desde la web.</p>'}
      <div class="setting-row" style="display:flex; justify-content:space-between; align-items:center; gap:16px; margin-bottom:14px">
        <div><div class="setting-label" style="font-weight:500">Sincronizar automáticamente</div><div class="setting-hint">Al abrir y cerrar la app y cada 2 minutos</div></div>
        <label><input type="checkbox" id="nube-auto" ${s.auto ? 'checked' : ''}> Activado</label>
      </div>
      <div class="setting-row" style="display:flex; justify-content:space-between; align-items:center; gap:16px">
        <div>
          <div class="setting-label" style="font-weight:500">Última sincronización: ${cuando(s.ultimaSync)}</div>
          <div class="setting-hint">${s.ultimoError ? `<span style="color:var(--accent-error)">${esc(s.ultimoError)}</span>`
            : r ? `Subidos ${r.partidosSubidos} partidos y ${r.equiposSubidos} equipos · bajados ${r.partidosBajados} partidos y ${r.equiposBajados} equipos` : ''}</div>
        </div>
        <div style="display:flex; gap:8px">
          <button class="btn btn-secondary" id="nube-web">Abrir web</button>
          <button class="btn btn-primary" id="nube-sync" ${s.sincronizando || !s.clubId ? 'disabled' : ''}>${s.sincronizando ? 'Sincronizando…' : `${icono('recargar')} Sincronizar ahora`}</button>
        </div>
      </div>`;
    cuerpo.querySelector('#nube-desvincular').addEventListener('click', async () => {
      if (!confirm('Este ordenador dejará de sincronizar. Los partidos que ya tienes aquí no se borran. ¿Seguir?')) return;
      pintar(await window.apiNube.desvincular());
    });
    cuerpo.querySelector('#nube-club').addEventListener('change', async (e) => {
      if (!e.target.value) return;
      pintar(await window.apiNube.elegirClub(Number(e.target.value)));
    });
    cuerpo.querySelector('#nube-auto').addEventListener('change', async (e) => pintar(await window.apiNube.setAuto(e.target.checked)));
    cuerpo.querySelector('#nube-web').addEventListener('click', () => window.open(s.servidor, '_blank'));
    cuerpo.querySelector('#nube-sync').addEventListener('click', async () => {
      try {
        const res = await window.apiNube.sincronizar();
        showToast(`Sincronizado: ↑ ${res.partidosSubidos} partidos · ↓ ${res.partidosBajados} partidos`, 'success');
      } catch (err) {
        showToast(err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 'error');
      }
    });
  };

  window.apiNube.onEstado((s) => { if (document.body.contains(cuerpo)) pintar(s); });
  pintar(await window.apiNube.estado());
}
