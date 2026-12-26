import * as almacen from '../almacen.js';
import { elegirArchivo, leerArchivo } from '../archivos.js';
import { abrirHoja, alTocar, aviso, esc } from '../ui.js';

async function leer() {
  const bytes = await elegirArchivo('*/*');
  if (!bytes) return null;
  try {
    return leerArchivo(bytes);
  } catch {
    aviso('No encuentro equipos en ese archivo. Valen .dvw, VolleyStats, Tactile Stats o una lista con un dorsal por línea', 'mal');
    return null;
  }
}

const listaNombres = (equipos) => equipos.map((e) => `${e.nombre} (${e.jugadores.length})`).join(' y ');

export async function importarTodo() {
  const leido = await leer();
  if (!leido) return false;
  const { equipos, partidos } = leido;
  await Promise.all([...equipos.map(almacen.guardarEquipo), ...partidos.map(almacen.guardarPartido)]);
  aviso(partidos.length ? `Importado: ${equipos.length} equipos y ${partidos.length} partidos` : `Importado: ${listaNombres(equipos)}`);
  return true;
}

// Un .dvw o una copia traen varios equipos: se guardan solo los que se elijan
export async function importarEquipos() {
  const leido = await leer();
  if (!leido) return [];
  const { equipos } = leido;
  if (!equipos.length) { aviso('Ese archivo no trae equipos', 'mal'); return []; }
  const elegidos = equipos.length === 1 ? equipos : await elegirEquipos(equipos, true);
  await Promise.all(elegidos.map(almacen.guardarEquipo));
  if (elegidos.length) aviso(`Importado: ${listaNombres(elegidos)}`);
  return elegidos;
}

export async function importarPlantilla() {
  const leido = await leer();
  if (!leido?.equipos.length) return null;
  return leido.equipos.length === 1 ? leido.equipos[0] : (await elegirEquipos(leido.equipos, false))[0] || null;
}

const elegirEquipos = (equipos, varios) => new Promise((resolver) => {
  const marcados = new Set(varios ? equipos : []);
  let resultado = [];
  abrirHoja({
    titulo: varios ? 'Equipos que quieres importar' : 'Elige el equipo',
    pie: varios ? '<button class="boton" data-cerrar>Cancelar</button><button class="boton principal" data-si>Importar</button>' : '',
    alMontar(h) {
      const pintar = () => {
        h.cuerpo.innerHTML = `<ul class="lista">${equipos.map((e, i) => `<li><button class="equipo ${marcados.has(e) ? 'si' : ''}" data-a="elegir" data-i="${i}"><span>${esc(e.nombre)}</span><small>${e.jugadores.length} jugadores</small></button></li>`).join('')}</ul>`;
      };
      pintar();
      alTocar(h.cuerpo, (_, { i }) => {
        const e = equipos[i];
        if (!varios) { resultado = [e]; return h.cerrar(); }
        if (!marcados.delete(e)) marcados.add(e);
        pintar();
      });
      const si = h.el.querySelector('[data-si]');
      if (si) si.onclick = () => { resultado = [...marcados]; h.cerrar(); };
    },
    alCerrar: () => resolver(resultado)
  });
});
