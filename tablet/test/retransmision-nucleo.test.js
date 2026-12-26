import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DURACION_VINCULO, crearConexion, crearEnviador, crearRetransmision, equipoQueCoincide, normalizarCodigo, normalizarDireccion, sustituyeMarcador
} from '../www/js/retransmision-nucleo.js';

const tick = () => new Promise((r) => setImmediate(r));

// Reloj de mentira y un servidor al que se responde a mano
function banco() {
  const relojes = new Map();
  let n = 0;
  const peticiones = [];
  return {
    peticiones,
    setTimeout: (f, ms) => { relojes.set(++n, { f, ms }); return n; },
    clearTimeout: (id) => relojes.delete(id),
    esperas: () => [...relojes.values()].map((r) => r.ms),
    async pasa() { const [[id, r]] = relojes; relojes.delete(id); r.f(); await tick(); },
    enviar: (datos) => new Promise((ok, mal) => peticiones.push({ datos, ok, falla: (status) => mal(Object.assign(new Error('no'), { status })) }))
  };
}

function enviadorDePrueba() {
  const b = banco();
  const e = { b, estado: 1 };
  e.enviador = crearEnviador({ ...b, obtener: () => e.estado && { puntos: [e.estado, 0] } });
  e.cambia = (n) => { e.estado = n; e.enviador.avisar(); };
  e.enviados = () => b.peticiones.map((p) => p.datos.puntos[0]);
  e.responde = async (status) => { const p = b.peticiones.at(-1); if (status === undefined) p.ok(); else p.falla(status); await tick(); };
  return e;
}

test('no repite un estado ya confirmado, salvo que se fuerce', async () => {
  const e = enviadorDePrueba();
  e.cambia(1);
  assert.equal(e.enviador.envio().estado, 'enviando');
  await e.responde();
  e.cambia(1);
  assert.deepEqual(e.enviados(), [1]);
  assert.equal(e.enviador.envio().estado, 'conectado');
  e.enviador.avisar({ forzar: true });
  assert.deepEqual(e.enviados(), [1, 1]);
});

test('con una petición en vuelo solo sale después el último estado', async () => {
  const e = enviadorDePrueba();
  [1, 2, 3, 4].forEach(e.cambia);
  assert.deepEqual(e.enviados(), [1]);
  await e.responde();
  assert.deepEqual(e.enviados(), [1, 4]);
  await e.responde();
  assert.deepEqual(e.enviados(), [1, 4]);
});

test('tras un fallo de red reintenta cada vez más tarde con el estado más reciente', async () => {
  const e = enviadorDePrueba();
  e.cambia(1);
  const vistas = [];
  for (const status of [0, 500, 0, 503, 0]) {
    await e.responde(status);
    assert.equal(e.enviador.envio().estado, 'sin conexión');
    vistas.push(...e.b.esperas());
    e.enviador.avisar();
    e.estado++;
    await e.b.pasa();
  }
  assert.deepEqual(vistas, [2000, 5000, 10000, 15000, 15000]);
  assert.deepEqual(e.enviados(), [1, 2, 3, 4, 5, 6]);
  await e.responde();
  assert.equal(e.enviador.envio().estado, 'conectado');
  assert.deepEqual(e.b.esperas(), []);
});

test('al volver la conexión reintenta sin esperar', async () => {
  const e = enviadorDePrueba();
  e.cambia(1);
  await e.responde(0);
  e.enviador.reintentar();
  assert.deepEqual(e.enviados(), [1, 1]);
  assert.deepEqual(e.b.esperas(), []);
});

test('si vuelve al estado de antes de un fallo, lo envía otra vez', async () => {
  const e = enviadorDePrueba();
  e.cambia(1);
  await e.responde();
  e.cambia(2);
  await e.responde(0);
  e.cambia(1);
  assert.deepEqual(e.enviados(), [1, 2, 1]);
});

test('con 400, 401 o 404 enseña el error y espera a otro cambio', async () => {
  for (const status of [400, 401, 404]) {
    const e = enviadorDePrueba();
    e.cambia(1);
    await e.responde(status);
    assert.deepEqual(e.enviador.envio(), { estado: 'error', mensaje: 'no' });
    assert.deepEqual(e.b.esperas(), []);
    e.cambia(1);
    assert.deepEqual(e.enviados(), [1]);
    e.cambia(2);
    assert.deepEqual(e.enviados(), [1, 2]);
  }
});

function retransmisionDePrueba({ agrupar = 0 } = {}) {
  const r = { b: banco(), vinculos: {}, hora: 0, partidos: { 1: 5, 2: 8 }, enviados: [] };
  r.r = crearRetransmision({
    ...r.b, agrupar, ahora: () => r.hora, leerVinculos: () => r.vinculos, guardarVinculos: (v) => { r.vinculos = v; },
    construir: (id, invertido) => (r.partidos[id] == null ? null : { puntos: invertido ? [0, r.partidos[id]] : [r.partidos[id], 0] }),
    enviar: async (id, e) => { r.enviados.push([id, ...e.puntos]); }
  });
  r.vincula = (id, marcadorId, invertido = false) => r.r.vincular(id, { marcadorId, nombre: 'M', equipos: ['A', 'B'], invertido });
  return r;
}

test('no envía nada sin vínculo ni cuando ha caducado', async () => {
  const p = retransmisionDePrueba();
  p.r.avisar(1);
  assert.deepEqual(p.enviados, []);
  p.vincula(1, 'a');
  await tick();
  p.hora = DURACION_VINCULO;
  p.partidos[1] = 6;
  p.r.avisar(1);
  p.r.abrir(1);
  await tick();
  assert.deepEqual(p.enviados, [['a', 5, 0]]);
  assert.equal(p.r.estado(1).caducado, true);
  assert.equal(p.r.estado(1).vinculo, null);
});

test('si caduca o se desvincula mientras reintenta, deja de enviar', async () => {
  const p = retransmisionDePrueba();
  let intentos = 0;
  p.r = crearRetransmision({
    ...p.b, ahora: () => p.hora, leerVinculos: () => p.vinculos, guardarVinculos: (v) => { p.vinculos = v; },
    construir: () => ({ puntos: [1, 0] }), enviar: async () => { intentos++; throw new Error('sin red'); }
  });
  p.vincula(1, 'a');
  await tick();
  p.hora = DURACION_VINCULO + 1;
  await p.b.pasa();
  assert.equal(intentos, 1);
  assert.deepEqual(p.b.esperas(), []);
});

test('un marcador solo lleva un partido: al vincularlo a otro suelta el anterior', async () => {
  const p = retransmisionDePrueba();
  p.vincula(1, 'a');
  await tick();
  p.vincula(2, 'a', true);
  await tick();
  assert.deepEqual(Object.keys(p.vinculos), ['2']);
  p.r.avisar(1);
  p.r.intercambiar(2);
  await tick();
  assert.deepEqual(p.enviados, [['a', 5, 0], ['a', 0, 8], ['a', 8, 0]]);
});

test('agrupa los avisos seguidos y lee el partido al final', async () => {
  const p = retransmisionDePrueba({ agrupar: 150 });
  p.vincula(1, 'a');
  await tick();
  p.partidos[1] = 0;
  p.r.avisar(1);
  p.partidos[1] = 6;
  p.r.avisar(1);
  assert.deepEqual(p.b.esperas(), [150]);
  await p.b.pasa();
  assert.deepEqual(p.enviados, [['a', 5, 0], ['a', 6, 0]]);
});

test('un fallo al preparar el estado no llega a la anotación', () => {
  const p = retransmisionDePrueba();
  const callado = console.warn;
  console.warn = () => {};
  p.r = crearRetransmision({ leerVinculos: () => p.vinculos, guardarVinculos: (v) => { p.vinculos = v; }, construir: () => { throw new Error('roto'); }, enviar: async () => {} });
  try { p.vincula(1, 'a'); p.r.avisar(1); } finally { console.warn = callado; }
});

test('la conexión comprueba el código antes de guardarlo y ordena primero el que está en emisión', async () => {
  let guardado = {};
  const pedidas = [];
  let respuesta = { ok: false, status: 401, json: async () => ({ error: 'Código de vinculación no válido' }) };
  const c = crearConexion({ leer: () => guardado, guardar: (x) => { guardado = { ...guardado, ...x }; }, fetch: async (url, o) => { pedidas.push([url, o]); return respuesta; } });
  await assert.rejects(c.conectar({ direccion: 'https://m.es/', codigo: 'abcde-fgh23' }), { message: 'Código de vinculación no válido', status: 401 });
  assert.deepEqual(guardado, {});
  respuesta = { ok: true, status: 200, json: async () => ({ marcadores: [{ id: 'a' }, { id: 'b', activo: true }] }) };
  assert.deepEqual((await c.conectar({ direccion: 'https://m.es/', codigo: 'abcde-fgh23' })).marcadores.map((m) => m.id), ['b', 'a']);
  assert.deepEqual(guardado, { direccion: 'https://m.es', codigo: 'ABCDEFGH23' });
  assert.deepEqual(c.estado(), { direccion: 'https://m.es', hayCodigo: true });
  // el código guardado no se manda a otra dirección sin escribirlo de nuevo
  await assert.rejects(c.conectar({ direccion: 'https://otra.es', codigo: '' }));
  await c.enviar('a', { puntos: [1, 0] });
  const [url, o] = pedidas.at(-1);
  assert.equal(url, 'https://m.es/api/vinculo/marcadores/a/estado');
  assert.deepEqual([o.method, o.headers.Authorization, o.body], ['PUT', 'Bearer ABCDEFGH23', '{"puntos":[1,0]}']);
});

test('una petición que no responde se corta a los 8 segundos', async () => {
  const b = banco();
  const c = crearConexion({
    ...b, leer: () => ({}), guardar: () => {},
    fetch: (_url, { signal }) => new Promise((_ok, mal) => signal.addEventListener('abort', () => mal(signal.reason)))
  });
  const espera = assert.rejects(c.enviar('a', {}), { status: 0, message: 'Sin conexión con el marcador' });
  assert.deepEqual(b.esperas(), [8000]);
  await b.pasa();
  await espera;
});

test('dirección, código y reconocimiento del equipo', () => {
  assert.equal(normalizarDireccion(' https://marcador.es// '), 'https://marcador.es');
  assert.equal(normalizarDireccion('http://localhost:3470/'), 'http://localhost:3470');
  assert.throws(() => normalizarDireccion('http://marcador.es'));
  assert.throws(() => normalizarDireccion('marcador'));
  assert.equal(normalizarCodigo('abcde fgh-23'), 'ABCDEFGH23');
  assert.throws(() => normalizarCodigo('abc'));
  const equipos = [{ nombre: 'CV Uno' }, { nombre: 'C.V. Málaga' }];
  assert.equal(equipoQueCoincide('cv uno', equipos), 0);
  assert.equal(equipoQueCoincide('CV MALAGA', [{ nombre: 'Otro' }, { nombre: 'cv Málaga' }]), 1);
  assert.equal(equipoQueCoincide('Elche', equipos), null);
  assert.equal(equipoQueCoincide('', [{ nombre: '' }, { nombre: 'B' }]), null);
});

test('avisa solo si el marcador lleva algo distinto', () => {
  const partido = { puntos: [3, 1], sets: [] };
  assert.equal(sustituyeMarcador({ puntos: [0, 0], sets: [] }, partido), false);
  assert.equal(sustituyeMarcador({ puntos: [3, 1], sets: [] }, partido), false);
  assert.equal(sustituyeMarcador({ puntos: [0, 0], sets: [[25, 20]] }, partido), true);
});
