import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cambiarDorsalPartido, unificarNombresPartido, completaNombre, sinBajas, sugerirDuplicados, dorsalesUsados } from '../src/jugadores.js';

const partido = () => ({
  partido: { rotaciones_iniciales: JSON.stringify({ 1: { 1: 29, 2: 4 } }), tiempo_jugado: JSON.stringify({ 29: { sets: 1, puntosJugados: 10 } }) },
  roster: [{ dorsal: 29, nombre: 'Saulo Gasco' }, { dorsal: 4, nombre: 'Denys' }],
  acciones: [
    { dorsal: 29, tipo_accion: 'ataque', resultado: '#', codigo: '29A#', equipo: 'local' },
    { dorsal: 29, tipo_accion: 'saque', resultado: '=', codigo: '*29S=', equipo: 'rival' },
    { dorsal: 4, tipo_accion: 'cambio', subtipo: '🔄 Entra #4, Sale #29', equipo: 'local' }
  ]
});

test('cambia el dorsal en plantilla, acciones propias, códigos, cambios, alineación, tiempo y tablet', () => {
  const d = partido();
  const tablet = { roster: [{ id: 'a', dorsal: '29', name: 'Saulo' }] };
  assert.deepEqual(cambiarDorsalPartido(d, tablet, 29, 6, 'Saulo Gasco'), { cambia: true });
  assert.equal(d.roster[0].dorsal, 6);
  assert.equal(d.acciones[0].dorsal, 6);
  assert.equal(d.acciones[0].codigo, '6A#');
  assert.equal(d.acciones[1].dorsal, 29, 'las acciones del rival no se tocan');
  assert.equal(d.acciones[1].codigo, '*29S=');
  assert.equal(d.acciones[2].subtipo, '🔄 Entra #4, Sale #6');
  assert.deepEqual(JSON.parse(d.partido.rotaciones_iniciales), { 1: { 1: 6, 2: 4 } });
  assert.ok(JSON.parse(d.partido.tiempo_jugado)[6]);
  assert.equal(tablet.roster[0].dorsal, '6');
  assert.ok(!dorsalesUsados(d).has(29));
});

test('no se toca si el dorsal destino ya lo usa otro o si en ese partido es otra persona', () => {
  assert.equal(cambiarDorsalPartido(partido(), null, 29, 4, 'Saulo Gasco').cambia, false);
  const r = cambiarDorsalPartido(partido(), null, 29, 66, 'Tiziano Ortega');
  assert.equal(r.cambia, false);
  assert.match(r.motivo, /el 29 es Saulo Gasco/);
  assert.equal(cambiarDorsalPartido(partido(), null, 30, 66, 'X').motivo, 'no juega con ese dorsal');
});

test('los nombres solo se completan, nunca se acortan', () => {
  assert.equal(completaNombre('Saulo', 'Saulo Gasco'), true);
  assert.equal(completaNombre('Saulo Gasco', 'Saulo'), false);
  assert.equal(completaNombre('Saulo', 'Tiziano Ortega'), false);
  const d = { roster: [{ dorsal: 6, nombre: 'Saulo' }, { dorsal: 7, nombre: 'Salvador Pastor' }] };
  const nombres = new Map([[6, { nombre: 'Saulo Gasco', apellidos: '', completo: 'Saulo Gasco' }], [7, { nombre: 'Salva', apellidos: '', completo: 'Salva' }]]);
  assert.equal(unificarNombresPartido(d, null, nombres), true);
  assert.equal(d.roster[0].nombre, 'Saulo Gasco');
  assert.equal(d.roster[1].nombre, 'Salvador Pastor');
});

test('las bajas impiden volver a meter al jugador unido, pero no a otro con su antiguo dorsal', () => {
  const bajas = [{ dorsal: 29, nombre: 'Saulo Gasco', en: 6 }];
  assert.deepEqual(sinBajas([{ dorsal: 29, nombre: 'Saulo' }, { dorsal: 29, nombre: 'Lucas Nuevo' }, { dorsal: 6, nombre: 'Saulo Gasco' }], bajas).map((j) => j.nombre), ['Lucas Nuevo', 'Saulo Gasco']);
});

test('sugiere duplicados por nombre completo y separa a dos personas con el mismo dorsal', () => {
  const equipo = { jugadores: [{ dorsal: 6, nombre: 'Saulo' }, { dorsal: 29, nombre: 'Saulo Gasco' }, { dorsal: 30, nombre: 'Tiziano Ortega' }, { dorsal: 66, nombre: 'Tiziano Ortega' }, { dorsal: 77, nombre: 'Jose Chica' }] };
  const partidos = [
    { uid: 'a', doc: { roster: [{ dorsal: 6, nombre: 'Saulo Gasco' }, { dorsal: 30, nombre: 'Jose Chica' }] } },
    { uid: 'b', doc: { roster: [{ dorsal: 6, nombre: 'Saulo' }, { dorsal: 77, nombre: 'Jose Chica' }] } }
  ];
  const grupos = sugerirDuplicados(equipo, partidos).map((g) => `${g[0].nombre}: ${g.map((x) => x.dorsal).sort((p, q) => p - q).join('/')}`).sort();
  assert.deepEqual(grupos, ['Jose Chica: 30/77', 'Saulo Gasco: 6/29', 'Tiziano Ortega: 30/66']);
});
