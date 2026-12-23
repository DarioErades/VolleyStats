import test from 'node:test';
import assert from 'node:assert/strict';
import { agruparPuntos, crearPartida } from '../src/partida.js';

const PREFS = { modoEstadisticas: 'simple', puntosSet: 21, puntosSetDecisivo: 15, saqueInicial: 'local', pasarAlOtroJugador: true };

function nueva({ prefs = {}, acciones = [], recordado, resultado = '' } = {}) {
    const guardadas = new Map(acciones.map(a => [a.id, a]));
    let id = 0;
    const api = {
        createAccion: async (a) => { guardadas.set(++id, { ...a }); return id; },
        updateAccion: async (i, datos) => Object.assign(guardadas.get(i), datos),
        deleteAccion: async (i) => guardadas.delete(i),
        updatePartido: async () => {}
    };
    const partido = { id: 1, jugador1_nombre: 'Ana', jugador2_nombre: 'Bea', resultado };
    return { guardadas, partida: crearPartida({ partido, acciones, api, recordado, prefs: () => ({ ...PREFS, ...prefs }) }) };
}

test('un punto completo mueve el marcador, el saque y el jugador', async () => {
    const { partida } = nueva();
    assert.equal(partida.primerToque(), 'saque');
    await partida.registrar('saque', { subtipo: 'Error', resultado: 'error' });
    assert.deepEqual(partida.marcador(), { set: 1, local: 0, rival: 1 });
    assert.equal(partida.saque, 'rival');
    assert.equal(partida.primerToque(), 'recepcion');

    await partida.registrar('recepcion', { subtipo: 'Perfecta (3)' });
    assert.equal(partida.jugador, 'Bea');
    assert.equal(partida.primerToque(), null);
    await partida.registrar('colocacion', { detalle: 'Buena' });
    assert.equal(partida.jugador, 'Ana');
    const ataque = await partida.registrar('ataque', { subtipo: 'Toque - Línea', resultado: 'punto' });
    assert.equal(ataque.subtipo, 'Toque - Línea');
    assert.equal(ataque.complejo, 'K1');
    assert.equal(ataque.tipo_saque, '');
    assert.equal(partida.saque, 'local');
    assert.equal(partida.partido.resultado, '1-1');
});

test('marca el ataque de segundo toque solo si ataca el compañero sin colocación', async () => {
    const { partida } = nueva({ prefs: { saqueInicial: 'rival' } });
    await partida.registrar('recepcion', { subtipo: 'Buena (2)' });
    const ataque = await partida.registrar('ataque', { subtipo: 'Ataque - Línea', resultado: 'continuidad' });
    assert.equal(ataque.subtipo, 'Ataque - Línea (2º Toque)');
});

test('guarda el tipo de saque de cada jugador en el modo avanzado', async () => {
    const { partida } = nueva({ prefs: { modoEstadisticas: 'avanzado' } });
    partida.saques.Ana = 'Rosca';
    assert.equal((await partida.registrar('saque', { subtipo: 'En Sistema' })).tipo_saque, 'Rosca');
    partida.jugador = 'Bea';
    assert.equal((await partida.registrar('saque', { subtipo: 'En Sistema' })).tipo_saque, 'Flotante');
});

test('deshacer devuelve marcador, saque y jugador, y reabre un set cerrado', async () => {
    const { partida, guardadas } = nueva();
    partida.jugador = 'Bea';
    await partida.registrar('saque', { subtipo: 'Punto (Ace)', resultado: 'punto' });
    await partida.cerrarSet();
    assert.deepEqual(partida.marcador(), { set: 2, local: 0, rival: 0 });
    await partida.deshacer();
    assert.deepEqual(partida.marcador(), { set: 1, local: 1, rival: 0 });
    partida.jugador = 'Ana';
    await partida.deshacer();
    assert.deepEqual(partida.marcador(), { set: 1, local: 0, rival: 0 });
    assert.equal(partida.jugador, 'Bea');
    assert.equal(partida.saque, 'local');
    assert.equal(guardadas.size, 0);
    assert.equal(await partida.deshacer(), null);
});

test('puntos sueltos y correcciones a mano se recuerdan al reabrir', async () => {
    const { partida } = nueva();
    await partida.puntoSuelto('error-rival');
    await partida.puntoSuelto('acierto-rival');
    await partida.puntoSuelto('error-propio');
    await partida.corregirMarcador('local', 1);
    assert.deepEqual(partida.marcador(), { set: 1, local: 2, rival: 2 });

    const reabierto = nueva({ acciones: partida.acciones, recordado: partida.paraRecordar() }).partida;
    assert.deepEqual(reabierto.marcador(), partida.marcador());
    assert.equal(reabierto.saque, partida.saque);
    // en otro dispositivo no está lo recordado: vale el resultado guardado con el partido
    assert.deepEqual(nueva({ acciones: partida.acciones, resultado: '2-2' }).partida.marcador(), partida.marcador());
});

test('al borrar una acción del medio se recalcula lo siguiente', async () => {
    const { partida, guardadas } = nueva();
    const primero = await partida.puntoSuelto('error-rival');
    const segundo = await partida.puntoSuelto('error-rival');
    await partida.modificar({ borrar: [primero.id] });
    assert.deepEqual(partida.marcador(), { set: 1, local: 1, rival: 0 });
    assert.equal(guardadas.get(segundo.id).marcador_local, '0');
});

test('el historial agrupa las acciones por puntos', async () => {
    const { partida } = nueva();
    await partida.registrar('saque', { subtipo: 'Sigue en juego' });
    await partida.registrar('defensa', { detalle: 'Error', resultado: 'error' });
    await partida.registrar('recepcion', { subtipo: 'Buena (2)' });
    await partida.cerrarSet();
    assert.deepEqual(agruparPuntos(partida.acciones).map(g => g.acciones?.length ?? 'fin'), [2, 1, 'fin']);
});
