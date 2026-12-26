import test from 'node:test';
import assert from 'node:assert/strict';
import { aBytes, generarDVW } from '../www/js/dvw.js';
import { resumen } from '../www/js/estadisticas.js';
import { parsearDVW } from '../../pc/src/utils/dvw-import.js';
import { anotar, en, partidoPrueba } from './util.js';

const saque = (eq) => [en(eq, 7.6, 9.8), en(eq === 'L' ? 'V' : 'L', 4.5, 6.8)];

function partidoCorto() {
  const p = partidoPrueba();
  anotar(p, saque('L'));
  anotar(p, saque('L'), [en('V', 4.5, 6.8), en('V', 6, 0.8)], [en('V', 6, 0.8), en('V', 1, 2.4)], [en('V', 1, 2.4), en('L', 2, 7)]);
  p.eventos.push({ t: 'tiempo', eq: 'L', hora: 1e12 + 70000 }, { t: 'cambio', eq: 'V', sale: 14, entra: 19, hora: 1e12 + 80000 });
  anotar(p, [en('V', 7.6, 9.8), en('L', 4, 11)]);
  return p;
}

test('las líneas del dvw tienen la forma de Data Volley', () => {
  const texto = generarDVW(partidoCorto());
  const scout = texto.split('[3SCOUT]\r\n')[1].split('\r\n').filter(Boolean);
  const codigos = scout.map((l) => l.split(';')[0]);
  assert.deepEqual(codigos.slice(0, 7), ['*P01>LUp', '*z1>LUp', 'aP11>LUp', 'az1>LUp', '*01SM#~~~16B', 'a17RM=~~~16B~4', '*p01:00']);
  assert.ok(codigos.includes('a14AT#X5~45BH'), codigos.join(' '));
  assert.ok(codigos.includes('*$$&H='));
  assert.ok(codigos.includes('ac14:19'));
  assert.ok(codigos.includes('*T'));
  assert.ok(scout.every((l) => l.split(';').length === 27), 'todas las filas con 26 campos');
});

test('VolleyStats PC importa el dvw con el mismo marcador y jugadores', () => {
  const p = partidoCorto();
  const leido = parsearDVW(aBytes(generarDVW(p)));
  assert.equal(leido.partido.equipo_nombre, 'Alicante');
  assert.equal(leido.partido.fecha, '2026-12-26');
  assert.equal(leido.roster.length, 9);
  assert.equal(leido.roster[0].apellidos, 'Ñúñez1');
  assert.equal(leido.partido.resultado, '2-1');
  assert.deepEqual(JSON.parse(leido.partido.rotaciones_iniciales)['1'], { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 });
  const toques = p.eventos.flatMap((e) => e.toques || []);
  const leidos = leido.acciones.filter((a) => ['saque', 'recepcion', 'colocacion', 'ataque', 'bloqueo', 'defensa'].includes(a.tipo_accion));
  assert.equal(leidos.length, toques.length);
});

test('un set completo acaba con el parcial correcto', () => {
  const p = partidoPrueba();
  for (let i = 0; i < 25; i++) anotar(p, saque('L'));
  const leido = parsearDVW(generarDVW(p));
  assert.equal(leido.partido.resultado, '1-0');
  assert.equal(leido.partido.resultado_parciales, '25-0');
  assert.match(generarDVW(p), /True;8-0;16-0;21-0;25-0;/);
});

test('el resumen suma puntos, errores y rotaciones', () => {
  const r = resumen(partidoCorto());
  assert.equal(r.L.equipo.S['#'], 1);
  assert.equal(r.V.equipo.R['='], 1);
  assert.equal(r.V.equipo.A['#'], 1);
  assert.equal(r.V.equipo.errores, 2);
  assert.equal(r.V.rotaciones[1].recibe, 2);
  assert.equal(r.V.rotaciones[1].cambia, 1);
});
