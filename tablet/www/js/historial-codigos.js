// Prepara el partido de la tablet para la lista de códigos (lista-codigos.js, compartida con el PC).
import { exportPayload } from './stats.js';
import { filasListaCodigos, htmlFilasCodigos } from './lista-codigos.js';

function puntosDe(m) {
  const { acciones } = exportPayload(m);
  const puntos = [];
  let actual = null;
  m.events.forEach((e, i) => {
    const a = { ...acciones[i], id: e.id, equipo: e.team === 'rival' ? 'rival' : 'local' };
    if (!actual || actual.set !== a.set_numero) {
      actual = { set: a.set_numero, acciones: [], cerrado: false, ganador: null, saqueInicio: a.saque_inicio, rotacion: null, marcador: null };
      puntos.push(actual);
    }
    actual.acciones.push(a);
    // los tiempos y los cambios no llevan la rotación
    actual.rotacion ||= e.setter || null;
    if (!e.winner) return;
    Object.assign(actual, { cerrado: true, ganador: e.winner, marcador: { local: a.marcador_local, rival: a.marcador_rival } });
    actual = null;
  });
  return puntos;
}

export function filasPartido(m, setN = null) {
  const puntos = puntosDe(m).filter((p) => setN == null || p.set === setN);
  const finSets = m.setsPlayed.filter((s) => setN == null || s.n === setN)
    .map((s) => ({ set_numero: s.n, marcador_local: s.l, marcador_rival: s.r }));
  const alineacion = (set) => m.setsPlayed.find((s) => s.n === set)?.startLineup || (m.live?.set === set ? m.live.startLineup : null);
  const colocador = (set, equipo) => {
    if (equipo !== 'local') return null;
    const zona = puntos.find((p) => p.set === set)?.rotacion;
    const jugador = m.roster.find((p) => p.id === alineacion(set)?.[zona]);
    return jugador?.pos === 'S' ? jugador.dorsal : null;
  };
  return filasListaCodigos(puntos, finSets, { colocador });
}

export function listaCodigosHtml(m, setN = null, ultimas = 0) {
  const todas = filasPartido(m, setN);
  const filas = ultimas ? todas.slice(-ultimas) : todas;
  if (!filas.length) return '';
  return `<div class="lista-codigos">
    <div class="lc-cabecera">${ultimas ? 'Últimos códigos' : `${filas.length} códigos`}</div>
    <div class="lc-columnas"><span>Código</span><span>Set</span></div>
    <div class="lc-filas">${htmlFilasCodigos(filas)}</div>
  </div>`;
}
