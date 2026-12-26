// La retransmisión en el móvil: al ser una web, las peticiones salen directamente de aquí.
import { crearConexion } from '../../pc/src/utils/retransmision-nucleo.js';
import { prepararRetransmision } from '../../pc/src/utils/retransmision-partidos.js';

const CLAVE = 'volleystats_retransmision';
const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch { return {}; } };

export const retransmision = prepararRetransmision(crearConexion({
    leer,
    guardar: (cambios) => localStorage.setItem(CLAVE, JSON.stringify({ ...leer(), ...cambios })),
    fetch: (...a) => fetch(...a)
}));
