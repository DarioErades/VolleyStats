import { icon, openSheet } from '../ui.js';
import { retransmision, conexion } from '../retransmision.js';
import { montarIndicador, montarRetransmision } from '../retransmision-ui.js';

const ICONOS = { retransmision: 'tv', aviso: 'alert', ok: 'check' };
const estilo = { icono: (n) => icon(ICONOS[n], 20), boton: 'btn sm', principal: 'btn primary', campo: 'input' };

export function hojaRetransmision(m) {
  let soltar = null;
  openSheet({
    title: 'Retransmisión',
    onMount: (_ov, api) => { soltar = montarRetransmision(api.body, { partidoId: m.id, nuestro: m.team, retransmision, conexion, estilo }); },
    onClose: () => soltar?.()
  });
}

export const indicadorRetransmision = (hueco, m) => montarIndicador(hueco, { partidoId: m.id, retransmision, estilo, alTocar: () => hojaRetransmision(m) });
