import { api } from '../api.js';
import { estado, elegirClub, cargarYo } from '../estado.js';
import { esc, toast } from '../util.js';

export async function vistaClubs(cont, { render }) {
  const clubs = estado.yo.clubs;
  cont.innerHTML = `
    <div class="titulo-vista"><div>
      <h1>${clubs.length ? 'Tus clubes' : 'Bienvenido a VolleyStats'}</h1>
      <p>Un club agrupa a los entrenadores y dispositivos que comparten equipos y partidos.</p>
    </div></div>
    ${clubs.length ? `<div class="rejilla r3" style="margin-bottom:24px">${clubs.map((c) => `
      <button class="tarjeta" data-club="${c.id}" style="text-align:left;cursor:pointer">
        <h3>${esc(c.nombre)}</h3>
        <p class="muted" style="margin:6px 0 0">${c.partidos} partidos · ${c.rol === 'admin' ? 'Administrador' : 'Miembro'}</p>
      </button>`).join('')}</div>` : ''}
    <div class="rejilla r2">
      <form class="tarjeta" id="f-crear">
        <h3>Crear un club</h3>
        <p class="muted" style="margin:-8px 0 14px">Serás su administrador y podrás invitar a otros entrenadores con un código.</p>
        <div style="display:flex;gap:8px"><input type="text" name="nombre" placeholder="Nombre del club" required style="flex:1"><button class="btn btn-primario">Crear</button></div>
      </form>
      <form class="tarjeta" id="f-unirse">
        <h3>Unirme a un club</h3>
        <p class="muted" style="margin:-8px 0 14px">Pide el código de invitación al administrador del club.</p>
        <div style="display:flex;gap:8px"><input type="text" name="codigo" placeholder="Código (8 letras)" required style="flex:1;text-transform:uppercase"><button class="btn btn-primario">Unirme</button></div>
      </form>
    </div>`;
  const entrar = async (c) => { await cargarYo(); elegirClub(c.id); location.hash = '#/'; render(); };
  cont.querySelectorAll('[data-club]').forEach((b) => b.addEventListener('click', () => { elegirClub(Number(b.dataset.club)); location.hash = '#/'; }));
  cont.querySelector('#f-crear').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const c = await api('POST', '/api/clubs', { nombre: e.target.nombre.value }); toast('Club creado', 'ok'); await entrar(c); } catch (err) { toast(err.message, 'bad'); }
  });
  cont.querySelector('#f-unirse').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const c = await api('POST', '/api/clubs/unirse', { codigo: e.target.codigo.value }); toast(`Te has unido a ${c.nombre}`, 'ok'); await entrar(c); } catch (err) { toast(err.message, 'bad'); }
  });
}
