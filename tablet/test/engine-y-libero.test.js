import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../www/js/engine.js';
import { computeTiempoJugado, exportPayload, resumenTiempoMuerto } from '../www/js/stats.js';

function crearPartidoPrueba() {
  const roster = [
    { id: 's1', dorsal: '1', name: 'Col1', pos: 'S' },
    { id: 's2', dorsal: '2', name: 'Col2', pos: 'S' },
    { id: 'op', dorsal: '3', name: 'Opu', pos: 'OP' },
    { id: 'mb1', dorsal: '4', name: 'Cen1', pos: 'MB' },
    { id: 'mb2', dorsal: '5', name: 'Cen2', pos: 'MB' },
    { id: 'oh1', dorsal: '6', name: 'Rec1', pos: 'OH' },
    { id: 'oh2', dorsal: '7', name: 'Rec2', pos: 'OH' },
    { id: 'l1', dorsal: '10', name: 'LibRece', pos: 'L' },
    { id: 'l2', dorsal: '11', name: 'LibDef', pos: 'L' }
  ];
  const m = E.newMatch({ team: 'Local', rival: 'Rival', date: '2026-12-20', bestOf: 5, roster, modo: 'complejo' });
  E.startSet(m, { 1: 's1', 2: 'oh1', 3: 'mb1', 4: 'op', 5: 'oh2', 6: 'mb2' }, 'rival');
  return m;
}

test('no congela rotFijada cuando hay doble cambio con 2 colocadores', () => {
  const m = crearPartidoPrueba();
  assert.equal(E.rotacionEfectiva(m), 1);
  // Entra segundo colocador por opuesto en P4 -> 2 colocadores en pista
  const sub = E.substitute(m, 4, 's2');
  assert.equal(sub.ambiguo, true);
  assert.equal(E.rotacionEfectiva(m), 1);
  // Ganamos side-out -> debe avanzar de R1 a R6
  E.recordTeamEvent(m, 'rivalError');
  assert.equal(E.rotacionEfectiva(m), 6);
});

test('prohíbe meter o sacar un líbero en cambios reglamentarios', () => {
  const m = crearPartidoPrueba();
  const r = E.substitute(m, 6, 'l1');
  assert.equal(r.rechazado, true);
  assert.equal(m.live.lineup[6], 'mb2');
});

test('líbero vinculado al central funciona en modo 1 líbero y 2 líberos Rece/Defensa', () => {
  const m = crearPartidoPrueba();
  // mb2 está en P6 (zaguero) y recibimos (serving = rival)
  let info = E.liberoEnPista(m);
  assert.equal(info.liberoId, 'l1');
  assert.equal(info.reemplazaId, 'mb2');
  assert.equal(info.slot, 6);

  // Activamos modo 2 líberos: l1 en recepción (K1), l2 en defensa (K2)
  E.configurarLibero(m, { modo: 'doble', rece: 'l1', defensa: 'l2' });
  info = E.liberoEnPista(m);
  assert.equal(info.liberoId, 'l1');
  assert.equal(info.fase, 'rece');

  // Ganamos el punto (recibiendo -> juega l1 todo el punto) -> ahora sacamos y rotamos (mb2 pasa a P5)
  E.recordSkill(m, 'oh1', 'ataque', 'punto');
  info = E.liberoEnPista(m);
  assert.equal(info.liberoId, 'l2');
  assert.equal(info.fase, 'defensa');
  assert.equal(info.slot, 5);

  // Ganamos punto al saque -> juega l2 todo el punto
  E.recordSkill(m, 'oh1', 'saque', 'punto');

  // Comprobar tiempo jugado: l1 jugó 1 punto, l2 jugó 1 punto, mb2 jugó 0 puntos
  const tj = computeTiempoJugado(m, 1);
  assert.equal(tj.porJugador.l1.puntosJugados, 1);
  assert.equal(tj.porJugador.l2.puntosJugados, 1);
  assert.equal(tj.porJugador.mb2.puntosJugados, 0);
});

test('resumenTiempoMuerto devuelve últimos 8 puntos y datos del set actual', () => {
  const m = crearPartidoPrueba();
  for (let i = 0; i < 10; i++) {
    if (i % 2 === 0) E.recordSkill(m, 'oh1', 'ataque', 'punto');
    else E.recordSkill(m, 'oh1', 'ataque', 'error');
  }
  const r = resumenTiempoMuerto(m, 1);
  assert.equal(r.ultimos8.length, 8);
  assert.equal(r.parcial.l, 4);
  assert.equal(r.parcial.r, 4);
  assert.equal(r.st.pointsFor, 5);
  assert.equal(r.erroresPropios, 5);
});

test('exportPayload exporta punto manual rival y sustituciones correctamente', () => {
  const m = crearPartidoPrueba();
  E.manualPoint(m, 'rival');
  E.substitute(m, 4, 's2');
  const payload = exportPayload(m);
  const manual = payload.acciones.find((a) => a.subtipo === 'Manual');
  assert.equal(manual.tipo_accion, 'rival');
  assert.equal(manual.resultado, '#');
  const cambio = payload.acciones.find((a) => a.tipo_accion === 'cambio');
  assert.ok(cambio);
  assert.equal(cambio.subtipo, '3->2');
});
