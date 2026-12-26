import test from 'node:test';
import assert from 'node:assert/strict';
import { crearConexion } from '../src/utils/retransmision-nucleo.js';
import { prepararRetransmision } from '../src/utils/retransmision-partidos.js';
import { paraPista } from '../src/utils/partido-marcador.js';
import { serializarPartidoPista, serializarPartidoPlaya } from '../src/utils/partido-transfer.js';

const guardado = new Map();
globalThis.localStorage = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, String(v)) };
globalThis.window = { addEventListener() {} };
globalThis.document = { addEventListener() {}, visibilityState: 'visible' };

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

test('envía el partido abierto agrupando los avisos, y el vínculo no sale en las exportaciones', async () => {
  const enviados = [];
  let config = {};
  const conexion = crearConexion({
    leer: () => config, guardar: (c) => { config = { ...config, ...c }; },
    fetch: async (_url, { body }) => {
      if (body) enviados.push(JSON.parse(body));
      return { ok: true, status: 200, json: async () => (body ? { ok: true } : { marcadores: [] }) };
    }
  });
  await conexion.conectar({ direccion: 'https://marcador.prueba', codigo: 'ABCDE-FGH23' });
  localStorage.setItem('volleystats_retransmision_vinculos', JSON.stringify({ 'pista-1': { marcadorId: 'P7kW18aZ', nombre: 'Jornada secreta', invertido: true, desde: Date.now() } }));

  const partido = { id: 1, partido_id: 1, equipo_nombre: 'CV Dos', rival_nombre: 'CV Uno', jugador1_nombre: 'A', jugador2_nombre: 'B', resultado: '25-20' };
  const estado = { acciones: [], setActual: 1, marcadorLocal: 25, marcadorRival: 20, equipoAlSaque: 'local' };
  const r = prepararRetransmision(conexion);
  r.abrir('pista-1', (invertido) => paraPista(estado, invertido));
  await esperar(200);
  // cerrar el set cambia el marcador antes que las acciones: ese estado a medias no debe salir
  Object.assign(estado, { setActual: 2, marcadorLocal: 0, marcadorRival: 0 });
  r.avisar('pista-1');
  await esperar(20);
  estado.acciones = [{ id: 1, partido_id: 1, tipo_accion: 'fin_set', set_numero: 1, marcador_local: '25', marcador_rival: '20' }];
  r.avisar('pista-1');
  r.avisar('pista-1');
  await esperar(200);
  assert.deepEqual(enviados.map((e) => [e.puntos, e.sets]), [[[20, 25], []], [[0, 0], [[20, 25]]]]);

  const db = { prepare: () => ({ get: () => partido, all: () => estado.acciones }) };
  const fuera = JSON.stringify([serializarPartidoPista(db, 1), serializarPartidoPlaya(db, 1), partido, estado]);
  for (const privado of ['P7kW18aZ', 'Jornada secreta', 'ABCDEFGH23', 'marcador.prueba']) assert.ok(!fuera.includes(privado), privado);
  assert.ok(![...guardado.values()].join('').includes('ABCDEFGH23'));
});
