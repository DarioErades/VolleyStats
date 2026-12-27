import * as almacen from '../almacen.js';
import { crearPartido } from '../partido.js';
import { alTocar, aviso, esc, icono } from '../ui.js';
import { COLORES } from './equipo.js';
import { importarEquipos } from './importar.js';

export default function nuevoPartido(app, _, ir) {
  const { mejorDe, puntosSet, puntosUltimo, criterio } = almacen.ajustes();
  const hoy = new Date();
  const datos = {
    L: null, V: null, mejorDe, torneo: '', fase: '',
    fecha: new Date(hoy - hoy.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  };
  const columna = (lado, titulo) => `<section><h2>${titulo}<button class="boton" data-a="importar" data-lado="${lado}">${icono('abrir')} Importar</button></h2><ul class="lista">${almacen.equipos().map((e) => `
    <li><button class="equipo ${datos[lado] === e.id ? 'si' : ''}" data-a="elegir" data-lado="${lado}" data-id="${e.id}">
      <i class="punto-color" style="background:${e.color}"></i><span>${esc(e.nombre)}</span><small>${e.jugadores.length} jugadores</small></button></li>`).join('')}</ul></section>`;

  const pintar = () => {
    app.innerHTML = `
      <header class="barra">
        <button class="boton cuadrado" data-a="volver" aria-label="Volver">${icono('atras')}</button>
        <h1>Nuevo partido</h1>
        <button class="boton principal" data-a="crear">Alineaciones</button>
      </header>
      <main class="formulario">
        <div class="fila-campos">
          <label class="campo"><span>Fecha</span><input type="date" data-e="fecha" value="${datos.fecha}"></label>
          <label class="campo crece"><span>Competición</span><input data-e="torneo" value="${esc(datos.torneo)}"></label>
          <label class="campo"><span>Fase o jornada</span><input data-e="fase" value="${esc(datos.fase)}"></label>
          <div class="campo"><span>Al mejor de</span><div class="segmentos">${[3, 5].map((n) => `<button data-a="mejorDe" data-n="${n}" class="${datos.mejorDe === n ? 'si' : ''}">${n} sets</button>`).join('')}</div></div>
        </div>
        <div class="columnas">${columna('L', 'Local')}${columna('V', 'Visitante')}</div>
      </main>`;
  };
  app.oninput = ({ target }) => { if (target.dataset.e) datos[target.dataset.e] = target.value; };

  const acciones = {
    volver: () => ir('inicio'),
    mejorDe({ n }) { datos.mejorDe = Number(n); pintar(); },
    elegir({ lado, id }) { datos[lado] = id; pintar(); },
    async importar({ lado }) {
      const [e] = await importarEquipos();
      if (e) { datos[lado] = e.id; pintar(); }
    },
    async crear() {
      if (!datos.L || !datos.V) return aviso('Elige el equipo local y el visitante', 'mal');
      if (datos.L === datos.V) return aviso('El local y el visitante tienen que ser distintos', 'mal');
      const corto = [datos.L, datos.V].map(almacen.equipo).find((e) => e.jugadores.length < 6);
      if (corto) return aviso(`${corto.nombre} tiene menos de seis jugadores`, 'mal');
      const local = almacen.equipo(datos.L);
      let visitante = almacen.equipo(datos.V);
      if (local.color === visitante.color) visitante = { ...visitante, color: COLORES.find((c) => c !== local.color) };
      const p = crearPartido({ ...datos, local, visitante, puntosSet, puntosUltimo, criterio });
      await almacen.guardarPartido(p);
      ir('alineacion', { id: p.id });
    }
  };
  pintar();
  alTocar(app, (a, d) => acciones[a]?.(d));
  return { volver: acciones.volver, salir: () => { app.oninput = null; } };
}
