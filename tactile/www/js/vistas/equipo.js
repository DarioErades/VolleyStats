import * as almacen from '../almacen.js';
import { ROLES_JUGADOR } from '../partido.js';
import { alTocar, aviso, confirmar, esc, icono } from '../ui.js';

export const COLORES = ['#f4f1ea', '#ffc933', '#1f2a44', '#c8283c', '#2f7de1', '#2e9e5b', '#7a3fa0', '#1a1a1a'];

export default function equipo(app, { id, nuevo }, ir) {
  const guardado = almacen.equipo(id);
  const e = guardado ? structuredClone(guardado) : { id, nombre: '', color: COLORES[almacen.equipos().length % 2], entrenador: '', jugadores: [] };

  const fila = (j, i) => `<tr data-i="${i}">
    <td><input inputmode="numeric" maxlength="2" data-c="dorsal" value="${j.dorsal || ''}" aria-label="Dorsal"></td>
    <td><input data-c="nombre" value="${esc(j.nombre)}" aria-label="Nombre"></td>
    <td><input data-c="apellidos" value="${esc(j.apellidos)}" aria-label="Apellidos"></td>
    <td><div class="segmentos roles">${ROLES_JUGADOR.map((r) => `<button data-a="rol" data-i="${i}" data-rol="${r}" class="${j.rol === r ? 'si' : ''}">${r}</button>`).join('')}</div></td>
    <td><button class="boton cuadrado" data-a="quitar" data-i="${i}" aria-label="Quitar jugador">${icono('borrar')}</button></td>
  </tr>`;

  const pintar = () => {
    app.innerHTML = `
      <header class="barra">
        <button class="boton cuadrado" data-a="volver" aria-label="Volver">${icono('atras')}</button>
        <h1>${nuevo ? 'Nuevo equipo' : 'Editar equipo'}</h1>
        ${nuevo ? '' : `<button class="boton" data-a="borrar">${icono('borrar')} Borrar</button>`}
        <button class="boton principal" data-a="guardar">${icono('ok')} Guardar</button>
      </header>
      <main class="formulario">
        <div class="fila-campos">
          <label class="campo"><span>Nombre del equipo</span><input data-e="nombre" value="${esc(e.nombre)}"></label>
          <label class="campo"><span>Entrenador</span><input data-e="entrenador" value="${esc(e.entrenador)}"></label>
          <div class="campo"><span>Color en la pista</span><div class="colores">${COLORES.map((c) => `<button data-a="color" data-color="${c}" style="background:${c}" class="${c === e.color ? 'si' : ''}" aria-label="Color ${c}"></button>`).join('')}</div></div>
        </div>
        <div class="fila-campos">
          <label class="campo crece"><span>Añadir varios de golpe</span><input data-varios inputmode="text" placeholder="Dorsales separados por espacios: 1 4 6 8 10 12 14"></label>
          <button class="boton" data-a="varios">${icono('mas')} Añadir</button>
        </div>
        <table class="plantilla"><thead><tr><th>Dorsal</th><th>Nombre</th><th>Apellidos</th><th>Puesto</th><th></th></tr></thead>
          <tbody>${e.jugadores.map(fila).join('')}</tbody></table>
        <button class="boton" data-a="mas">${icono('mas')} Añadir jugador</button>
      </main>`;
  };

  app.oninput = ({ target }) => {
    if (target.dataset.e) e[target.dataset.e] = target.value;
    if (!target.dataset.c) return;
    const j = e.jugadores[target.closest('tr').dataset.i];
    j[target.dataset.c] = target.dataset.c === 'dorsal' ? Number(target.value.replace(/\D/g, '')) : target.value;
  };

  const acciones = {
    volver: () => ir('inicio'),
    color({ color }) { e.color = color; pintar(); },
    rol({ i, rol }, boton) {
      e.jugadores[i].rol = rol;
      boton.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('si', b === boton));
    },
    quitar({ i }) { e.jugadores.splice(i, 1); pintar(); },
    mas() {
      e.jugadores.push({ dorsal: 0, nombre: '', apellidos: '', rol: '' });
      pintar();
      app.querySelector('tbody tr:last-child input').focus();
    },
    varios() {
      const dorsales = (app.querySelector('[data-varios]').value.match(/\d{1,2}/g) || []).map(Number);
      for (const dorsal of new Set(dorsales)) {
        if (dorsal && !e.jugadores.some((j) => j.dorsal === dorsal)) e.jugadores.push({ dorsal, nombre: '', apellidos: '', rol: '' });
      }
      pintar();
    },
    async guardar() {
      const dorsales = e.jugadores.map((j) => j.dorsal);
      if (!e.nombre.trim()) return aviso('Ponle nombre al equipo', 'mal');
      if (dorsales.some((d) => !d)) return aviso('Hay jugadores sin dorsal', 'mal');
      const repetido = dorsales.find((d, i) => dorsales.indexOf(d) !== i);
      if (repetido) return aviso(`El dorsal ${repetido} está repetido`, 'mal');
      e.nombre = e.nombre.trim();
      e.jugadores.sort((a, b) => a.dorsal - b.dorsal);
      await almacen.guardarEquipo(e);
      ir('inicio');
    },
    async borrar() {
      if (!(await confirmar({ titulo: 'Borrar equipo', texto: `${e.nombre}. Los partidos ya jugados se conservan.`, si: 'Borrar', peligro: true }))) return;
      await almacen.borrarEquipo(id);
      ir('inicio');
    }
  };
  pintar();
  alTocar(app, (a, datos, boton) => acciones[a]?.(datos, boton));
  return { volver: acciones.volver, salir: () => { app.oninput = null; } };
}
