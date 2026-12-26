import { dividirEnArcos } from './ia-fisica.js';

const TOLERANCIA_GOLPEO = 0.6;
const TOLERANCIA_TOQUE = 0.35;
const CONFIANZA_BALON = 60;

const redondear = (n) => Math.round(n * 100) / 100;

export function toqueMasCercano(trazas, tiempo, tolerancia = TOLERANCIA_TOQUE) {
  let mejor = null;
  for (const traza of trazas || []) {
    for (const arco of dividirEnArcos(traza)) {
      if (!arco.toqueIni) continue;
      const d = Math.abs(arco.tIni - tiempo);
      if (d <= tolerancia && (mejor === null || d < Math.abs(mejor - tiempo))) mejor = arco.tIni;
    }
  }
  return mejor === null ? null : redondear(mejor);
}

export function referenciaDesdeGemini(gemini, { tReferencia = 0, esRecepcion = false } = {}) {
  if (!gemini?.detectado || !(gemini.tiempoGolpeo > 0)) return { tReferencia };
  const t = esRecepcion && gemini.tiempoImpacto > 0 ? gemini.tiempoImpacto : gemini.tiempoGolpeo;
  return { tReferencia: t, retraso: { media: 0, sigma: 0.35 } };
}

export function afinarConBalon(gemini, balon, trazas = []) {
  if (!gemini?.detectado) {
    return balon?.detectado && balon.confianza >= CONFIANZA_BALON ? { ...balon, afinado: true } : gemini;
  }

  const cuadra = balon?.detectado && Math.abs(balon.tiempoGolpeo - gemini.tiempoGolpeo) <= TOLERANCIA_GOLPEO;
  if (!cuadra) {
    const toque = toqueMasCercano(trazas, gemini.tiempoGolpeo);
    if (toque === null) return gemini;
    const pase = gemini.tiempoColocacion > 0 ? toqueMasCercano(trazas, gemini.tiempoColocacion) : null;
    return {
      ...gemini,
      afinado: true,
      tiempoGolpeo: toque,
      ...(pase !== null && pase < toque ? { tiempoColocacion: pase } : {})
    };
  }

  const salida = {
    ...gemini,
    afinado: true,
    tiempoGolpeo: balon.tiempoGolpeo,
    tiempoImpacto: balon.tiempoImpacto,
    puntoGolpeo: balon.puntoGolpeo,
    puntoOrigen: balon.puntoOrigen,
    trayectoria: balon.trayectoria
  };
  if (balon.trayectoriaColocacion?.length >= 2) {
    salida.trayectoriaColocacion = balon.trayectoriaColocacion;
    salida.tiempoColocacion = balon.tiempoColocacion;
    salida.puntoColocador = balon.puntoColocador;
  }

  if (!(gemini.zonaDestino > 0) && !(gemini.conoDestino > 0)) return salida;

  const mismaDireccion = balon.zonaDestino === gemini.zonaDestino && (balon.conoDestino || 0) === (gemini.conoDestino || 0);
  if (mismaDireccion || balon.confianza >= CONFIANZA_BALON) {
    salida.zonaOrigen = balon.zonaOrigen;
    salida.zonaOrigenDetectada = balon.zonaOrigenDetectada;
    salida.zonaDestino = balon.zonaDestino;
    salida.conoDestino = balon.conoDestino;
    salida.puntoDestino = balon.puntoDestino;
    salida.fueraDePista = balon.fueraDePista;
    salida.confianza = mismaDireccion ? Math.max(balon.confianza, gemini.confianza) : balon.confianza;
  } else {
    salida.confianza = Math.min(gemini.confianza, 55);
  }
  return salida;
}
