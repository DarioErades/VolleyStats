// El partido de la tablet tal y como lo espera el marcador de la retransmisión (E es engine.js).
export function partidoParaMarcador(m, E, invertido) {
  const L = m.live;
  const fin = m.status === 'done';
  const par = (local, rival) => (invertido ? [rival, local] : [local, rival]);
  const lado = (eq) => (eq === 'local' || eq === 'rival' ? Number((eq === 'rival') !== invertido) : null);
  const tm = E.contarTiemposMuertos(m, L.set);
  const ultimo = m.events.filter((e) => e.kind !== 'sub').at(-1);
  return {
    puntos: fin ? [0, 0] : par(L.score.l, L.score.r),
    sets: m.setsPlayed.map((s) => par(s.l, s.r)),
    saque: fin ? null : lado(L.serving),
    tiempos: fin ? [0, 0] : par(tm.local, tm.rival),
    tiempoEnCurso: !fin && ultimo?.kind === 'timeout' && ultimo.set === L.set ? lado(ultimo.team) : null,
    reglas: { mejorDe: m.bestOf, puntosSet: 25, puntosTie: 15 }
  };
}
