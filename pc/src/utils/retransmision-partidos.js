// Une los partidos que se anotan con el marcador de la retransmisión (PC y móvil). Los vínculos se
// guardan en localStorage: son de este dispositivo y no van en el partido.
import { crearRetransmision } from './retransmision-nucleo.js';
import { montarIndicador, montarRetransmision } from './retransmision-ui.js';
import { icono } from './iconos.js';

const CLAVE = 'volleystats_retransmision_vinculos';
const ICONOS = { retransmision: 'television' };
const estilo = { icono: (n) => icono(ICONOS[n] || n, 18), boton: 'btn btn-sm btn-secondary', principal: 'btn btn-primary', campo: 'form-input' };

export function prepararRetransmision(conexion) {
  const lectores = new Map();
  const retransmision = crearRetransmision({
    leerVinculos: () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch { return {}; } },
    guardarVinculos: (v) => localStorage.setItem(CLAVE, JSON.stringify(v)),
    construir: (id, invertido) => lectores.get(id)?.(invertido) || null,
    enviar: conexion.enviar,
    agrupar: 150 // al cerrar un set o deshacer, el partido cambia por partes
  });
  window.addEventListener('online', retransmision.reconectado);
  window.addEventListener('focus', retransmision.volver);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retransmision.volver(); });

  return {
    avisar: retransmision.avisar,
    // leer(invertido) da el estado del partido, o null si ya no es el que está abierto
    abrir(id, leer) { lectores.set(id, leer); retransmision.abrir(id); },
    indicador: (hueco, partidoId, alTocar) => montarIndicador(hueco, { partidoId, retransmision, estilo, alTocar }),
    seccion: (caja, partidoId, nuestro) => montarRetransmision(caja, { partidoId, nuestro, retransmision, conexion, estilo })
  };
}
