import { api, sesion } from '../api.js';
import { estado } from '../estado.js';

export function vistaAcceso(app, render) {
  let modo = 'login';
  const pintar = () => {
    app.innerHTML = `<div class="acceso"><div class="acceso-caja">
      <div class="marca"><img src="/img/icono.png" alt="">VolleyStats</div>
      <form id="f-directo" class="acceso-directo">
        <label class="campo">Ver un partido en directo<input type="text" name="codigo" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="7" placeholder="ABC234" aria-describedby="ayuda-directo" required></label>
        <span id="ayuda-directo" class="muted">El código sale en la tablet que anota, en Tactile Stats. No hace falta cuenta.</span>
        <button class="btn btn-primario" type="submit">Ver el partido</button>
      </form>
      <p>O entra con tu cuenta para ver la temporada</p>
      <div class="pestanas" role="tablist">
        <button class="${modo === 'login' ? 'activo' : ''}" data-modo="login" role="tab">Entrar</button>
        <button class="${modo === 'registro' ? 'activo' : ''}" data-modo="registro" role="tab">Crear cuenta</button>
      </div>
      <form id="f-acceso" novalidate>
        ${modo === 'registro' ? '<label class="campo">Nombre<input type="text" name="nombre" autocomplete="name" required></label>' : ''}
        <label class="campo">Email<input type="email" name="email" autocomplete="email" required></label>
        <label class="campo">Contraseña<input type="password" name="password" autocomplete="${modo === 'login' ? 'current-password' : 'new-password'}" minlength="8" required></label>
        <div class="error-form" id="error"></div>
        <button class="btn" type="submit">${modo === 'login' ? 'Entrar' : 'Crear cuenta'}</button>
      </form>
    </div></div>`;
    app.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.modo; pintar(); }));
    const directo = app.querySelector('#f-directo');
    const limpio = () => directo.codigo.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    directo.codigo.addEventListener('input', () => { if (limpio().length === 6) directo.requestSubmit(); });
    directo.addEventListener('submit', (e) => { e.preventDefault(); location.href = `/directo#${limpio()}`; });
    app.querySelector('#f-acceso').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      const btn = e.target.querySelector('button[type=submit]');
      btn.disabled = true;
      try {
        const r = await api('POST', modo === 'login' ? '/api/login' : '/api/registro', { ...f, tipo: 'web', dispositivo: navegador() });
        sesion.set({ token: r.token });
        estado.yo = null;
        location.hash = '#/';
        render();
      } catch (err) {
        app.querySelector('#error').textContent = err.message;
        btn.disabled = false;
      }
    });
    app.querySelector(modo === 'login' ? 'input[name=codigo]' : 'input[name=nombre]').focus();
  };
  pintar();
}

function navegador() {
  const ua = navigator.userAgent;
  const nav = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
  const so = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return `Web · ${nav}${so ? ` en ${so}` : ''}`;
}
