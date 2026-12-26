// Vincula los partidos de esta tablet con el marcador de la retransmisión.
import * as E from './engine.js';
import { getMatch, alCambiar, getRetransmision, setRetransmision } from './store.js';
import { alRecibirRemoto } from './nube.js';
import { crearConexion, crearRetransmision } from './retransmision-nucleo.js';
import { partidoParaMarcador } from './partido-marcador.js';

export const conexion = crearConexion({ leer: getRetransmision, guardar: setRetransmision, fetch: (...a) => fetch(...a) });

export const retransmision = crearRetransmision({
  leerVinculos: () => getRetransmision().vinculos || {},
  guardarVinculos: (vinculos) => setRetransmision({ vinculos }),
  construir: (id, invertido) => { const m = getMatch(id); return m ? partidoParaMarcador(m, E, invertido) : null; },
  enviar: conexion.enviar
});

export function escucharPartidos() {
  alCambiar((id) => {
    if (!id) return;
    if (getMatch(id)) retransmision.avisar(id);
    else if (retransmision.estado(id).vinculo) retransmision.desvincular(id);
  });
  alRecibirRemoto((id) => retransmision.avisar(id));
}

export function iniciarRetransmision() {
  escucharPartidos();
  window.addEventListener('online', retransmision.reconectado);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retransmision.volver(); });
  try { window.Capacitor?.Plugins?.App?.addListener?.('resume', retransmision.volver); } catch (e) { /* solo en nativo */ }
}
