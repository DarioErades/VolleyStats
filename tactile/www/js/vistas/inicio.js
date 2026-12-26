import * as almacen from '../almacen.js';
import { compartirCopia, elegirArchivo, leerArchivo } from '../archivos.js';
import { equiposDeEjemplo } from '../ejemplo.js';
import { calcularEstado, uid } from '../partido.js';
import { abrirHoja, alTocar, aviso, confirmar, esc, fechaTexto, icono } from '../ui.js';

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
        <button class="boton" data-a="abrirArchivo">${icono('abrir')} Importar</button>
        <button class="boton principal" data-a="nuevo">${icono('mas')} Nuevo partido</button>
      </header>
      <main class="columnas">
        <section><h2>Partidos</h2>
          ${partidos.length ? `<ul class="lista">${partidos.map(tarjetaPartido).join('')}</ul>` : `<p class="vacio">Aún no hay partidos. ${equipos.length < 2 ? 'Crea primero los dos equipos.' : 'Pulsa «Nuevo partido» para empezar.'}</p>`}
        </section>
        <section><h2>Equipos <button class="boton" data-a="nuevoEquipo">${icono('mas')} Nuevo equipo</button></h2>
          ${equipos.length ? `<ul class="lista">${equipos.map(tarjetaEquipo).join('')}</ul>` : `<p class="vacio">Crea un equipo, impórtalo de un .dvw o prueba la app con dos equipos inventados.</p><button class="boton" data-a="ejemplo">Cargar equipos de ejemplo</button>`}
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
    async abrirArchivo() {
      const bytes = await elegirArchivo('*/*');
      if (!bytes) return;
      try {
        const { equipos, partidos } = leerArchivo(bytes);
        await Promise.all([...equipos.map(almacen.guardarEquipo), ...partidos.map(almacen.guardarPartido)]);
        aviso(`Importado: ${equipos.length} equipos y ${partidos.length} partidos`);
        pintar();
      } catch {
        aviso('Ese archivo no es una copia de Tactile Stats, una plantilla de VolleyStats ni un .dvw', 'mal');
      }
    },
    ajustes: hojaAjustes
  };
  pintar();
  alTocar(app, (a, datos) => acciones[a]?.(datos));
}

function hojaAjustes() {
  const { finAutomatico, tolerancia } = almacen.ajustes();
  const niveles = [[0.8, 'Exigente'], [1, 'Normal'], [1.25, 'Flexible']];
  abrirHoja({
    titulo: 'Ajustes',
    html: `
      <div class="campo"><span>Valoración de la recepción</span>
        <div class="segmentos">${niveles.map(([v, t]) => `<button class="${v === tolerancia ? 'si' : ''}" data-tolerancia="${v}">${t}</button>`).join('')}</div>
        <small>Tamaño de las zonas de #, + y !. Se aplica a los partidos nuevos.</small></div>
      <label class="interruptor"><input type="checkbox" ${finAutomatico ? 'checked' : ''}><span>Abrir el resumen del punto cuando un saque o un ataque cae fuera</span></label>
      <div class="campo"><span>Copia de seguridad</span><button class="boton" data-copia>${icono('enviar')} Guardar todos los partidos y equipos</button></div>`,
    alMontar({ cuerpo }) {
      cuerpo.querySelector('input').onchange = (e) => almacen.guardarAjustes({ finAutomatico: e.target.checked });
      cuerpo.querySelector('[data-copia]').onclick = () =>
        compartirCopia(almacen.partidos(), almacen.equipos()).catch(() => aviso('No se ha podido guardar la copia', 'mal'));
      cuerpo.querySelectorAll('[data-tolerancia]').forEach((b) => {
        b.onclick = () => {
          almacen.guardarAjustes({ tolerancia: Number(b.dataset.tolerancia) });
          cuerpo.querySelectorAll('[data-tolerancia]').forEach((x) => x.classList.toggle('si', x === b));
        };
      });
    }
  });
}
