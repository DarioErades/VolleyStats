import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularStats } from '../src/utils/stats-calculator.js';
import { actionsForReview, reviewCategories } from '../src/utils/scouting-review.js';

test('el cálculo de estadísticas no muta las acciones de entrada', () => {
  const acciones = [
    { jugador_nombre: 'Ana', tipo_accion: 'recepcion', resultado: 'continuidad', set_numero: 1, marcador_local: '0', marcador_rival: '0', complejo: 'K1' },
    { jugador_nombre: 'Ana', tipo_accion: 'ataque', resultado: 'punto', set_numero: 1, marcador_local: '0', marcador_rival: '0', complejo: 'K1' }
  ];
  calcularStats(acciones, 'Ana', 'Bea');
  assert.ok(acciones.every(action => !Object.hasOwn(action, '_fase')));
});

test('las colas de revisión clasifican favoritos y errores K1', () => {
  const acciones = [
    { id: 1, es_favorito: 1, resultado: 'punto', complejo: 'K2' },
    { id: 2, es_favorito: 0, resultado: 'error', complejo: 'K1' },
    { id: 3, es_favorito: 0, resultado: 'continuidad', complejo: 'K1' }
  ];
  assert.equal(actionsForReview(acciones, 'favorites').length, 1);
  assert.deepEqual(actionsForReview(acciones, 'k1-errors').map(a => a.id), [2]);
  assert.equal(reviewCategories(acciones).find(c => c.id === 'errors').count, 1);
});

test('los errores de bloqueo son fallos de la pareja y los bloqueados no bajan la eficacia de ataque', () => {
  const base = { jugador_nombre: 'Ana', set_numero: 1, marcador_local: '0', marcador_rival: '0', complejo: 'K2' };
  const { jugador1, general } = calcularStats([
    { ...base, tipo_accion: 'bloqueo', resultado: 'error' },
    { ...base, tipo_accion: 'ataque', resultado: 'punto' },
    { ...base, tipo_accion: 'ataque', resultado: 'bloqueado' }
  ], 'Ana', 'Bea');
  assert.equal(jugador1.erroresPropios, 2);
  assert.equal(general.erroresPropiosEquipo, 2);
  assert.equal(jugador1.eficaciaAtaque, 50);
});

test('los saques se agrupan por tipo', () => {
  const saque = { jugador_nombre: 'Ana', tipo_accion: 'saque', set_numero: 1, marcador_local: '0', marcador_rival: '0', complejo: 'K2' };
  const { jugador1 } = calcularStats([
    { ...saque, tipo_saque: 'Flotante', resultado: 'punto' },
    { ...saque, tipo_saque: 'Rosca', resultado: 'error' },
    { ...saque, tipo_saque: 'Rosca', resultado: 'continuidad', subtipo: 'Fuera de Sistema' },
    { ...saque, resultado: 'continuidad' }
  ], 'Ana', 'Bea');
  assert.deepEqual(jugador1.saquesPorTipo.Rosca, { total: 2, puntos: 0, errores: 1, fueraSistema: 1 });
  assert.deepEqual(Object.keys(jugador1.saquesPorTipo), ['Flotante', 'Rosca', 'Sin anotar']);
});
