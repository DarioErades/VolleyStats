// El partido de pista o de playa tal y como lo espera el marcador de la retransmisión.
export function partidoParaMarcador({ acciones, setActual, marcadorLocal, marcadorRival, equipoAlSaque }, { invertido = false, conTiempos = true, reglas } = {}) {
  const par = (local, rival) => (invertido ? [Number(rival) || 0, Number(local) || 0] : [Number(local) || 0, Number(rival) || 0]);
  const lado = (eq) => (eq === 'local' || eq === 'rival' ? Number((eq === 'rival') !== invertido) : null);
  const equipoDe = (a) => (/rival/i.test(a.subtipo || '') ? 'rival' : 'local');
  const tms = acciones.filter((a) => a.tipo_accion === 'tiempo_muerto' && Number(a.set_numero) === Number(setActual)).map(equipoDe);
  const ultima = acciones.filter((a) => a.tipo_accion !== 'cambio').at(-1);
  const enTiempo = ultima?.tipo_accion === 'tiempo_muerto' && Number(ultima.set_numero) === Number(setActual)
    && Number(ultima.marcador_local) === Number(marcadorLocal) && Number(ultima.marcador_rival) === Number(marcadorRival);
  return {
    puntos: par(marcadorLocal, marcadorRival),
    sets: acciones.filter((a) => a.tipo_accion === 'fin_set').sort((a, b) => a.set_numero - b.set_numero).map((a) => par(a.marcador_local, a.marcador_rival)),
    saque: lado(equipoAlSaque),
    ...(conTiempos ? { tiempos: par(tms.filter((e) => e === 'local').length, tms.filter((e) => e === 'rival').length), tiempoEnCurso: enTiempo ? lado(equipoDe(ultima)) : null } : {}),
    ...(reglas ? { reglas } : {})
  };
}

export const paraPista = (estado, invertido) => partidoParaMarcador(estado, { invertido, reglas: { puntosSet: 25, puntosTie: 15 } });

export const paraPlaya = (estado, invertido, prefs) => partidoParaMarcador(estado, {
  invertido, conTiempos: false, reglas: { mejorDe: 3, puntosSet: prefs.puntosSet, puntosTie: prefs.puntosSetDecisivo }
});
