// Club: código de invitación, miembros, vincular dispositivos (código de 6 letras) y sesiones abiertas.
import { api } from '../api.js';
import { estado, cargarYo, cargarClub, club, equipos } from '../estado.js';
import { esc, toast, fFecha } from '../util.js';
import { qrSVG } from '../../lib/tactile/qr.js';

const TIPO = { web: 'Navegador', escritorio: 'VolleyStats escritorio', tablet: 'VolleyStats Tablet' };
const hace = (t) => {
  const s = (Date.now() - t) / 1000;
  if (s < 120) return 'ahora mismo';
  if (s < 3600) return `hace ${Math.round(s / 60)} min`;
  if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
  return `el ${fFecha(new Date(t).toISOString().slice(0, 10))}`;
};

export async function vistaClub(cont, ctx) {
  const c = club();
  const [info, sesiones, directo] = await Promise.all([api('GET', `/api/clubs/${c.id}`), api('GET', '/api/sesiones'), api('GET', `/api/clubs/${c.id}/directo`)]);
  const enlaceDirecto = `${location.origin}/directo#${directo.codigo}`;
  const admin = info.rol === 'admin';
  cont.innerHTML = `<div class="titulo-vista"><div><h1>${esc(info.nombre)}</h1><p>${info.miembros.length} miembros · ${estado.resumen?.partidos.length ?? 0} partidos en la nube</p></div></div>
    <div class="rejilla r2">
      <div class="tarjeta">
        <h3>Vincular un dispositivo</h3>
        <p class="muted" style="margin:-6px 0 14px">En la app de escritorio (Ajustes de pista → Nube) o en la tablet (Ajustes → Nube) elige <b>Vincular con código</b>, o en Tactile Stats (Ajustes → Directo), y escribe este código. Caduca en 15 minutos y sirve una sola vez.</p>
        <div id="codigo-disp"><button class="btn btn-primario" id="btn-codigo">Generar código</button></div>
        <p class="muted" style="font-size:12px;margin:14px 0 0">Servidor: <span class="mono">${esc(location.origin)}</span></p>
      </div>
      <div class="tarjeta">
        <h3>Invitar a otros entrenadores</h3>
        ${admin ? `<p class="muted" style="margin:-6px 0 14px">Con este código otra persona se une al club desde su cuenta y ve los mismos equipos y partidos.</p>
          <div class="codigo-grande" style="font-size:24px">${esc(info.codigo)}</div>
          <div style="display:flex;gap:8px;margin-top:12px"><button class="btn btn-sm" id="btn-copiar">Copiar</button><button class="btn btn-sm" id="btn-nuevo-codigo">Cambiar código</button></div>`
        : '<p class="muted">Solo los administradores ven el código de invitación.</p>'}
      </div>
    </div>

    <div class="tarjeta seccion"><h3>Directo para el entrenador</h3>
      <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:center">
        ${qrSVG(enlaceDirecto, 150)}
        <div style="flex:1;min-width:260px"><p class="muted" style="margin:0 0 10px">Escanéalo con la tablet del entrenador, o entra en <b>${esc(location.host)}/directo</b> y escribe el código. Quien lo tenga ve los partidos en directo de Tactile Stats sin necesitar cuenta.</p>
          <div class="codigo-grande" style="font-size:24px">${esc(directo.codigo)}</div>
          <div style="display:flex;gap:8px;margin-top:12px"><a class="btn btn-sm" href="${esc(enlaceDirecto)}" target="_blank" rel="noopener">Abrir</a>${admin ? '<button class="btn btn-sm" id="btn-codigo-directo">Cambiar código</button>' : ''}</div></div>
      </div>
      ${directo.partidos.length ? `<div class="dispositivos" style="margin-top:16px">${directo.partidos.map((p) => `<div class="dispositivo"><div><b>${esc(p.equipos.L.nombre)} - ${esc(p.equipos.V.nombre)}</b><br><span class="muted" style="font-size:12px">${fFecha(p.fecha)} · ${p.marcador.sets.L}-${p.marcador.sets.V} · último dato ${hace(p.actualizado)}</span></div>
        ${admin ? `<button class="btn btn-sm btn-peligro" data-borrar-directo="${esc(p.uid)}">Borrar</button>` : ''}</div>`).join('')}</div>` : ''}
    </div>

    <div class="rejilla r2 seccion">
      <div class="tarjeta"><h3>Miembros</h3>
        <div class="dispositivos">${info.miembros.map((m) => `<div class="dispositivo">
          <div><b>${esc(m.nombre)}</b> <span class="chip ${m.rol === 'admin' ? 'acc' : ''}">${esc(m.rol)}</span><br><span class="muted" style="font-size:12px">${esc(m.email)}</span></div>
          ${admin && m.id !== estado.yo.usuario.id ? `<div style="display:flex;gap:6px;align-items:center">
            <select data-rol-sel="${m.id}" aria-label="Rol">${['admin', 'entrenador', 'scout', 'jugador', 'miembro'].map((rol) => `<option value="${rol}" ${m.rol === rol ? 'selected' : ''}>${rol}</option>`).join('')}</select>
            <button class="btn btn-sm btn-peligro" data-quitar="${m.id}">Quitar</button></div>` : ''}
        </div>`).join('')}</div>
        <button class="btn btn-sm btn-peligro" id="btn-salir-club" style="margin-top:14px">Salir del club</button>
      </div>
      <div class="tarjeta"><h3>Mis dispositivos y sesiones</h3>
        <div class="dispositivos">${sesiones.map((s) => `<div class="dispositivo">
          <div><b>${esc(s.dispositivo || TIPO[s.tipo])}</b>${s.actual ? ' <span class="chip ok">Este</span>' : ''}<br><span class="muted" style="font-size:12px">${TIPO[s.tipo] || s.tipo} · última conexión ${hace(s.visto)}</span></div>
          ${s.actual ? '' : `<button class="btn btn-sm btn-peligro" data-sesion="${s.id}">Desvincular</button>`}
        </div>`).join('')}</div>
      </div>
    </div>

    <div class="tarjeta seccion"><h3>Equipos del club</h3>
      <p class="muted" style="margin:-6px 0 14px">Un club puede tener todos los equipos que quieras. Si un mismo equipo aparece dos veces (por ejemplo, con otro nombre en la tablet), fusiónalo: sus partidos y jugadores pasan al otro en todos los dispositivos. Los equipos con el mismo nombre se unen solos.</p>
      <div class="dispositivos">${equipos().map((e) => `<div class="dispositivo">
        <div><b>${esc(e.nombre)}</b><br><span class="muted" style="font-size:12px">${e.partidos.length} partidos · ${e.jugadores.length || new Set(e.partidos.flatMap((p) => p.roster.map((j) => j.dorsal))).size} jugadores${e.uid ? '' : ' · sin equipo guardado en ningún dispositivo'}</span></div>
        ${admin && e.uid && equipos().filter((x) => x.uid && x.uid !== e.uid).length ? `<div style="display:flex;gap:6px;align-items:center">
          <select data-fusionar-de="${esc(e.uid)}"><option value="">Fusionar en…</option>${equipos().filter((x) => x.uid && x.uid !== e.uid).map((x) => `<option value="${esc(x.uid)}">${esc(x.nombre)}</option>`).join('')}</select></div>` : ''}
      </div>`).join('') || '<p class="muted">Aún no hay equipos en la nube.</p>'}</div>
    </div>

    <div class="rejilla r2 seccion">
      <form class="tarjeta" id="f-pass"><h3>Cambiar contraseña</h3>
        <div style="display:grid;gap:10px">
          <input type="password" name="actual" placeholder="Contraseña actual" autocomplete="current-password" required>
          <input type="password" name="nueva" placeholder="Nueva contraseña (mín. 8)" autocomplete="new-password" minlength="8" required>
          <button class="btn">Cambiar</button>
          <p class="muted" style="font-size:12px;margin:0">Se cerrarán las demás sesiones (habrá que volver a vincular los dispositivos).</p>
        </div>
      </form>
      ${admin ? `<form class="tarjeta" id="f-nombre"><h3>Nombre del club</h3><div style="display:flex;gap:8px"><input type="text" name="nombre" value="${esc(info.nombre)}" required style="flex:1"><button class="btn">Guardar</button></div></form>` : ''}
    </div>`;

  const recargar = () => vistaClub(cont, ctx);
  cont.querySelector('#btn-codigo').addEventListener('click', async () => {
    try {
      const r = await api('POST', `/api/clubs/${c.id}/codigo-dispositivo`);
      cont.querySelector('#codigo-disp').innerHTML = `<div class="codigo-grande">${esc(r.codigo)}</div><p class="muted" style="font-size:12px">Caduca a las ${new Date(r.expira).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}</p>`;
    } catch (e) { toast(e.message, 'bad'); }
  });
  cont.querySelector('#btn-copiar')?.addEventListener('click', () => { navigator.clipboard?.writeText(info.codigo); toast('Código copiado', 'ok'); });
  cont.querySelector('#btn-nuevo-codigo')?.addEventListener('click', async () => {
    if (!confirm('El código actual dejará de funcionar. ¿Seguir?')) return;
    try { await api('PATCH', `/api/clubs/${c.id}`, { nuevoCodigo: true }); recargar(); } catch (e) { toast(e.message, 'bad'); }
  });
  cont.querySelector('#btn-codigo-directo')?.addEventListener('click', async () => {
    if (!confirm('Las tablets que usan el código actual dejarán de ver el directo hasta que pongan el nuevo. ¿Seguir?')) return;
    try { await api('POST', `/api/clubs/${c.id}/directo/codigo`); recargar(); } catch (e) { toast(e.message, 'bad'); }
  });
  cont.querySelectorAll('[data-borrar-directo]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('El partido se quita de esta web. En la tablet que lo anotó no se borra. ¿Seguir?')) return;
    try { await api('DELETE', `/api/clubs/${c.id}/directo/${encodeURIComponent(b.dataset.borrarDirecto)}`); recargar(); } catch (e) { toast(e.message, 'bad'); }
  }));
  cont.querySelectorAll('[data-fusionar-de]').forEach((sel) => sel.addEventListener('change', async () => {
    if (!sel.value) return;
    const de = equipos().find((x) => x.uid === sel.dataset.fusionarDe);
    const en = equipos().find((x) => x.uid === sel.value);
    if (!confirm(`¿Fusionar «${de.nombre}» en «${en.nombre}»? Los ${de.partidos.length} partidos y los jugadores de «${de.nombre}» pasarán a «${en.nombre}» en la web y en todos los dispositivos al sincronizar.`)) { sel.value = ''; return; }
    try {
      await api('POST', `/api/clubs/${c.id}/equipos/${encodeURIComponent(de.uid)}/fusionar`, { en: en.uid });
      await cargarClub(true);
      toast('Equipos fusionados', 'ok');
      recargar();
    } catch (e) { toast(e.message, 'bad'); sel.value = ''; }
  }));
  cont.querySelectorAll('[data-rol-sel]').forEach((sel) => sel.addEventListener('change', async () => {
    try { await api('POST', `/api/clubs/${c.id}/miembros/${sel.dataset.rolSel}`, { rol: sel.value }); toast('Rol actualizado', 'ok'); recargar(); } catch (e) { toast(e.message, 'bad'); recargar(); }
  }));
  cont.querySelectorAll('[data-quitar]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('¿Quitar a esta persona del club?')) return;
    try { await api('POST', `/api/clubs/${c.id}/miembros/${b.dataset.quitar}`, { quitar: true }); recargar(); } catch (e) { toast(e.message, 'bad'); }
  }));
  cont.querySelectorAll('[data-sesion]').forEach((b) => b.addEventListener('click', async () => {
    if (!confirm('El dispositivo dejará de sincronizar hasta que lo vuelvas a vincular. ¿Seguir?')) return;
    try { await api('DELETE', `/api/sesiones/${b.dataset.sesion}`); recargar(); } catch (e) { toast(e.message, 'bad'); }
  }));
  cont.querySelector('#btn-salir-club').addEventListener('click', async () => {
    if (!confirm(`¿Salir de ${info.nombre}?${info.miembros.length === 1 ? ' Eres el único miembro: el club y sus partidos se borrarán.' : ''}`)) return;
    try { await api('POST', `/api/clubs/${c.id}/salir`); estado.clubId = null; await cargarYo(); location.hash = '#/'; ctx.render(); } catch (e) { toast(e.message, 'bad'); }
  });
  cont.querySelector('#f-pass').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('POST', '/api/password', Object.fromEntries(new FormData(e.target))); toast('Contraseña cambiada', 'ok'); recargar(); } catch (err) { toast(err.message, 'bad'); }
  });
  cont.querySelector('#f-nombre')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('PATCH', `/api/clubs/${c.id}`, { nombre: e.target.nombre.value }); await cargarYo(); toast('Guardado', 'ok'); ctx.render(); } catch (err) { toast(err.message, 'bad'); }
  });
}
