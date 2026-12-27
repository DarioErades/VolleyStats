import * as almacen from '../almacen.js';
import { equiposDeEjemplo } from '../ejemplo.js';
import { calcularEstado, uid } from '../partido.js';
import { alTocar, aviso, confirmar, esc, fechaTexto, icono } from '../ui.js';
import { importarEquipos, importarTodo } from './importar.js';

const tarjetaPartido = (p) => {
  const e = calcularEstado(p);
  const parciales = e.parciales.map((s) => `${s.L}-${s.V}`).join('  ');
  const situacion = e.terminado ? 'Terminado' : e.set ? `Set ${e.set}` : 'Sin empezar';
  return `<li class="partido">
    <button class="partido-abrir" data-a="abrir" data-id="${p.id}">
      <span class="partido-fecha">${fechaTexto(p.fecha)}${p.torneo ? ` · ${esc(p.torneo)}` : ''}</span>
      <span class="partido-equipos">
        <i class="punto-color" style="background:${p.equipos.L.color}"></i>${esc(p.equipos.L.nombre)}
        <b>${e.sets.L}-${e.sets.V}</b>
        <i class="punto-color" style="background:${p.equipos.V.color}"></i>${esc(p.equipos.V.nombre)}
      </span>
      <span class="partido-fecha">${situacion}${parciales ? ` · ${parciales}` : ''}</span>
    </button>
    <button class="boton cuadrado" data-a="informe" data-id="${p.id}" aria-label="Informe">${icono('informe')}</button>
    <button class="boton cuadrado" data-a="borrar" data-id="${p.id}" aria-label="Borrar partido">${icono('borrar')}</button>
  </li>`;
};

const tarjetaEquipo = (e) => `<li><button class="equipo" data-a="equipo" data-id="${e.id}">
  <i class="punto-color" style="background:${e.color}"></i><span>${esc(e.nombre)}</span><small>${e.jugadores.length} jugadores</small>
</button></li>`;

export default function inicio(app, _, ir) {
  const pintar = () => {
    const partidos = almacen.partidos();
    const equipos = almacen.equipos();
    app.innerHTML = `
      <header class="portada">
        <div class="marca"><svg viewBox="0 0 64 40" width="56" height="35" aria-hidden="true"><rect x="2" y="4" width="60" height="32" fill="#c65f38"/><path d="M32 0v40M22 4v32M42 4v32" stroke="#f4f1ea" stroke-width="2.500"/><path d="M8 28C20 6 36 8 52 24" fill="none" stroke="#ffc933" stroke-width="4" stroke-linecap="round"/></svg><h1>Tactile Stats</h1></div>
        <button class="boton" data-a="ajustes">${icono('opciones')} Ajustes</button>
        <button class="boton" data-a="abrirArchivo">${icono('abrir')} Abrir archivo</button>
        <button class="boton principal" data-a="nuevo">${icono('mas')} Nuevo partido</button>
      </header>
      <main class="columnas">
        <section><h2>Partidos</h2>
          ${partidos.length ? `<ul class="lista">${partidos.map(tarjetaPartido).join('')}</ul>` : `<p class="vacio">Aún no hay partidos. ${equipos.length < 2 ? 'Crea primero los dos equipos.' : 'Pulsa «Nuevo partido» para empezar.'}</p>`}
        </section>
        <section><h2>Equipos <span class="acciones"><button class="boton" data-a="importarEquipo">${icono('abrir')} Importar</button><button class="boton" data-a="nuevoEquipo">${icono('mas')} Nuevo</button></span></h2>
          ${equipos.length ? `<ul class="lista">${equipos.map(tarjetaEquipo).join('')}</ul>` : `<p class="vacio">Crea un equipo, impórtalo de un archivo o prueba la app con dos equipos inventados.</p><button class="boton" data-a="ejemplo">Cargar equipos de ejemplo</button>`}
        </section>
      </main>`;
  };

  const acciones = {
    nuevo() {
      if (almacen.equipos().length < 2) return aviso('Hacen falta dos equipos para crear un partido', 'mal');
      ir('nuevo-partido');
    },
    abrir: ({ id }) => ir('pista', { id }),
    informe: ({ id }) => ir('informe', { id }),
    equipo: ({ id }) => ir('equipo', { id }),
    nuevoEquipo: () => ir('equipo', { id: uid(), nuevo: true }),
    async ejemplo() {
      await Promise.all(equiposDeEjemplo().map(almacen.guardarEquipo));
      pintar();
    },
    async borrar({ id }) {
      const p = almacen.partido(id);
      const si = await confirmar({ titulo: 'Borrar partido', texto: `${p.equipos.L.nombre} - ${p.equipos.V.nombre}. No se puede recuperar.`, si: 'Borrar', peligro: true });
      if (!si) return;
      await almacen.borrarPartido(id);
      pintar();
    },
    async abrirArchivo() { if (await importarTodo()) pintar(); },
    async importarEquipo() { if ((await importarEquipos()).length) pintar(); },
    ajustes: () => ir('ajustes')
  };
  pintar();
  alTocar(app, (a, datos) => acciones[a]?.(datos));
}
