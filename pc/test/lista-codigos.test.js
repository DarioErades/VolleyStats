import test from 'node:test';
import assert from 'node:assert/strict';
import { filasListaCodigos } from '../src/utils/lista-codigos.js';
import { resumirRallies } from '../src/utils/rallies-pista.js';
import { parsearDVW } from '../src/utils/dvw-import.js';
import { COMBINACIONES_ATAQUE_DV } from '../src/utils/codigos-pista.js';

const texto = (f) => [f.texto, f.combi, (f.origen || f.destino) && `${f.origen}>${f.destino}`].filter(Boolean).join(' ');
const listar = (acciones, opciones = {}) => {
  const conId = acciones.map((a, i) => ({ id: i + 1, ...a }));
  return filasListaCodigos(resumirRallies(conId), conId.filter((a) => a.tipo_accion === 'fin_set'), { combinaciones: COMBINACIONES_ATAQUE_DV, ...opciones });
};

const SCOUT = [
  ['a07ST+~~~11C', 2, 6], ['*05RT-~~~11C', 2, 6], ['*77EH+KEF~8B', 2, 6], ['*07AH#V5~42B', 2, 6], ['a11BH=~~~~2', 2, 6], ['*p01:00', 2, 6],
  ['*77ST-~~~95B', 1, 6], ['a04RT+~~~95B', 1, 6], ['a02EH+K1B~3A', 1, 6], ['a15AH#~~~24C', 1, 6], ['*07BH=~~~~4', 1, 6], ['ap01:01', 1, 6],
  ['*T', 1, 5], ['*c22:09', 1, 5], ['a11ST=~~~51C', 1, 5], ['*p02:01', 1, 5], ['**1set', 1, 5]
];
const DVW = `[3DATAVOLLEYSCOUT]
[3MATCH]
12/20/2026;;;;;
[3TEAMS]
1;Niza;
2;Servalia;
[3SCOUT]
${SCOUT.map(([c, l, r], i) => `${c};;;;;;;;1;${l};${r};1;${10 + i};`).join('\n')}
`;

test('la lista de códigos sale como en Data Volley', () => {
  const filas = listar(parsearDVW(DVW).acciones, { colocador: (_set, equipo) => (equipo === 'local' ? 77 : 2) });
  assert.deepEqual(filas.map(texto), [
    '*P77>LUp', '*z2>LUp', 'aP02>LUp', 'az6>LUp',
    'a07ST+ 1>1C', '*05RT- 1>1C', '*77EH+ KEF >8B', '*07AH# V5 4>2B', 'a11BH= >2', '*p01:00', '*z1',
    '*77ST- 9>5B', 'a04RT+ 9>5B', 'a02EH+ K1B >3A', 'a15AH# 2>4C', '*07BH= >4', 'ap01:01', 'az5',
    '*T', '*c22:09', 'a11ST= 5>1C', '*p02:01', '**1set'
  ]);
  assert.ok(filas.every((f) => f.set === 1));
  assert.equal(filas.find((f) => f.texto === '*07AH#').trayectoria, true);
  assert.equal(filas.find((f) => f.texto === 'a11BH=').trayectoria, false);
});

const punto = { set_numero: 1, scouting_version: 2, punto_num: 1, saque_inicio: 'rival', rotacion: 1, marcador_pre_local: 4, marcador_pre_rival: 9, marcador_local: 4, marcador_rival: 9 };

test('lo anotado con botones o códigos propios se traduce y hereda del golpe anterior', () => {
  const filas = listar([
    { ...punto, equipo: 'rival', dorsal: 7, tipo_accion: 'saque', subtipo: 'Flotante salto', resultado: '-', zona_origen: 1, zona_destino: 5, subzona_destino: 'B', codigo: '*7Sj-15B' },
    { ...punto, dorsal: 5, tipo_accion: 'recepcion', subtipo: 'Antebrazos', resultado: '+', codigo: '5Ra+' },
    { ...punto, dorsal: 18, tipo_accion: 'colocacion', subtipo: 'K1 · Corto delante · Delante (F)', resultado: '+', zona_origen: 3, codigo: '18E3BK1F+' },
    { ...punto, dorsal: 9, tipo_accion: 'ataque', subtipo: 'Rápida 4 (X5)', resultado: '#', zona_origen: 4, cono_destino: 6, codigo: '9X5#^6', marcador_local: 5 }
  ]);
  assert.deepEqual(filas.map(texto), ['*z1>LUp', 'a07SM- 1>5B', '*05RM+ 1>5B', '*18EH+ K1F >3B', '*09AT# X5 4>C6', '*p05:09', '*z6']);
});

test('puntos sin detallar, cambios de la tablet y partidos sin rotaciones', () => {
  const filas = listar([
    { ...punto, dorsal: 9, tipo_accion: 'cambio', subtipo: '9->12', resultado: '+' },
    { ...punto, dorsal: 0, tipo_accion: 'rival', subtipo: 'Acierto Rival', resultado: '#', marcador_rival: 10 },
    { ...punto, punto_num: 2, marcador_pre_rival: 10, marcador_rival: 11, dorsal: 0, tipo_accion: 'error_general', subtipo: 'Red / Invasión', resultado: '=' }
  ], { rotaciones: false });
  assert.deepEqual(filas.map(texto), ['*c09:12', 'a$$&H#', 'ap04:10', '*$$&H=', 'ap04:11']);
});

test('un punto sin terminar no lleva fila de marcador', () => {
  assert.deepEqual(listar([{ ...punto, saque_inicio: 'local', dorsal: 3, tipo_accion: 'saque', subtipo: '', resultado: '+' }], { rotaciones: false }).map(texto), ['*03SH+']);
});
