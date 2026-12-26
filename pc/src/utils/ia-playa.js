import { ladoEquipoEnAccion, orientarACampoPropioAbajo } from './ia-pista-geometria.js';
import { leerGolpe } from './modos-playa.js';

const ANCHO = 8;
const FONDO = 8;
const CORTA = 4;
const VELOCIDAD_REMATE = 45;
const SEGUNDO_TOQUE = ' (2º Toque)';

const RESULTADOS = { punto: '#', error: '=', bloqueado: '/' };

// la dirección de lo que se defiende solo se apunta en el modo avanzado
const tiposPara = (modo, avanzado) => {
  if (modo === 'tiempos') return ['saque', 'recepcion', 'ataque', 'defensa'];
  return avanzado ? ['ataque', 'defensa'] : ['ataque'];
};

export function ladoParejaPlaya(iaConfig, accion) {
  const set = Math.max(1, Number(accion.set_numero) || 1);
  const jugados = (Number(accion.marcador_local) || 0) + (Number(accion.marcador_rival) || 0);
  const cambios = Math.floor(jugados / (set === 3 ? 5 : 7));
  const inicial = ladoEquipoEnAccion(iaConfig, set);
  if (cambios % 2 === 0) return inicial;
  return inicial === 'cerca' ? 'lejos' : 'cerca';
}

function sinDireccion(accion) {
  const { golpe, direccion } = leerGolpe(accion.subtipo);
  return !['Rejuego', 'Lucha'].includes(golpe) && !direccion;
}

export function accionesParaIA(acciones, { modo, set = 0, soloPendientes = false, avanzado = false } = {}) {
  const tipos = tiposPara(modo, avanzado);
  return acciones.filter((a) => tipos.includes(a.tipo_accion)
    && Number(a.video_timestamp) > 0
    && (!set || Number(a.set_numero) === Number(set))
    && !(modo === 'direcciones' && ['Rejuego', 'Lucha'].includes(leerGolpe(a.subtipo).golpe))
    && !(modo === 'direcciones' && soloPendientes && !sinDireccion(a)));
}

export function adaptarAccionPlaya(accion, iaConfig) {
  return {
    id: accion.id,
    tipo_accion: accion.tipo_accion,
    set_numero: accion.set_numero,
    video_timestamp: accion.video_timestamp,
    resultado: accion.detalle === 'Bloqueado y sigue' ? '/' : (RESULTADOS[accion.resultado] || '+'),
    lado: ladoParejaPlaya(iaConfig, accion)
  };
}

export function tiempoParaGuardar(tipoAccion, det) {
  const t = ['recepcion', 'defensa'].includes(tipoAccion) ? det.tiempoImpacto : det.tiempoGolpeo;
  return t > 0 ? t : 0;
}

function lecturaDelVuelo({ origenPista, destinoPista }, ladoGolpeo) {
  const o = orientarACampoPropioAbajo(origenPista.x, origenPista.y, ladoGolpeo);
  const d = orientarACampoPropioAbajo(destinoPista.x, destinoPista.y, ladoGolpeo);
  const xo = o.x * ANCHO / 9;
  const xd = d.x * ANCHO / 9;
  const lateral = xo < ANCHO / 2 ? xd : ANCHO - xd;
  return {
    franja: lateral < ANCHO / 3 ? 'linea' : (lateral > ANCHO * 2 / 3 ? 'diagonal' : 'medio'),
    cruza: lateral > ANCHO / 2,
    corta: FONDO - d.y * FONDO / 9 < CORTA
  };
}

function nombreDireccion(golpe, { franja, cruza, corta }, simple) {
  if (simple) return cruza ? 'Diagonal' : 'Línea';
  if (golpe === 'Ataque') return { linea: 'Línea', diagonal: 'Diagonal', medio: 'Medio' }[franja];
  if (golpe === 'Acelerada') {
    if (franja === 'medio') return 'Medio';
    return franja === 'linea' ? 'Línea' : (corta ? 'Diago Corta' : 'Diago Larga');
  }
  if (!cruza) return corta ? 'Línea Corta' : 'Línea Larga';
  if (corta) return 'Diago Corta';
  return golpe === 'Toque' ? 'Rainbow' : 'Diago Larga';
}

export function subtipoDesdeVuelo(accion, vuelo, { modo = 'simple', ladoPareja = 'cerca' } = {}) {
  if (!vuelo?.origenPista || !vuelo?.destinoPista) return '';
  const esDefensa = accion.tipo_accion === 'defensa';
  const ladoGolpeo = esDefensa ? (ladoPareja === 'cerca' ? 'lejos' : 'cerca') : ladoPareja;
  const lectura = lecturaDelVuelo(vuelo, ladoGolpeo);
  const anotado = leerGolpe(accion.subtipo);
  const golpe = anotado.golpe || (vuelo.velocidadKmh >= VELOCIDAD_REMATE ? 'Ataque' : 'Toque');
  const direccion = esDefensa
    ? nombreDireccion('Ataque', lectura)
    : nombreDireccion(golpe, lectura, modo === 'simple');
  return `${golpe} - ${direccion}${anotado.segundo ? SEGUNDO_TOQUE : ''}`;
}
