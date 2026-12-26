import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../www/js/engine.js';
import { filasPartido } from '../www/js/historial-codigos.js';

const id = (skill, i) => E.SKILLS[skill].results[i].id;

function partido() {
  const roster = [['s1', '1', 'S'], ['oh1', '6', 'OH'], ['mb1', '4', 'MB'], ['op', '3', 'OP'], ['oh2', '7', 'OH'], ['mb2', '5', 'MB']]
    .map(([id, dorsal, pos]) => ({ id, dorsal, name: id, pos }));
  const m = E.newMatch({ team: 'Local', rival: 'Rival', date: '2026-12-20', bestOf: 5, roster, modo: 'complejo' });
  E.startSet(m, { 1: 's1', 2: 'oh1', 3: 'mb1', 4: 'op', 5: 'oh2', 6: 'mb2' }, 'rival');
  return m;
}

test('el historial de la tablet sale con los códigos de Data Volley', () => {
  const m = partido();
  E.recordSkill(m, 'oh1', 'rece', id('rece', 1));
  E.recordSkill(m, 'oh2', 'ataque', id('ataque', 0));
  E.recordTimeout(m, 'rival');
  E.recordSkill(m, 's1', 'saque', id('saque', 3));
  assert.deepEqual(filasPartido(m).map((f) => f.texto), [
    '*P01>LUp', '*z1>LUp', '*06RH+', '*07AH#', '*p01:00', '*z6', 'aT', '*01SH=', 'ap01:01'
  ]);
  assert.equal(filasPartido(m, 2).length, 0);
});

test('la lista de códigos es la misma en el PC y en la tablet', () => {
  const leer = (ruta) => readFileSync(new URL(ruta, import.meta.url), 'utf8');
  assert.equal(leer('../www/js/lista-codigos.js'), leer('../../pc/src/utils/lista-codigos.js'));
});
