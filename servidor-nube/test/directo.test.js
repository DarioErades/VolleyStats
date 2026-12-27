import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { anotar, en, partidoPrueba } from '../../tactile/test/util.js';
import { prepararEnvio } from '../../tactile/www/js/directo.js';
import { aplanar, aplicarCambio, conCriterio, distribucion, filaDe, filtrarAcciones, filtrarPuntos, sideOut, SIN_FILTROS } from '../web/directo/datos.js';
import { resumen } from '../../tactile/www/js/estadisticas.js';

const PUERTO = 39872;
const BASE = `http://127.0.0.1:${PUERTO}`;
let proc; let dir; let token; let club; let codigo;

async function api(metodo, ruta, cuerpo, t = token) {
  const r = await fetch(BASE + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status });
  return j;
}

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsdirecto-'));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/index.js'], { env: { ...process.env, PORT: String(PUERTO), DATOS: dir }, stdio: 'inherit' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${BASE}/api/salud`)).ok) break; } catch { /* aún arrancando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  token = (await api('POST', '/api/registro', { email: 'd@x.es', password: 'secreta123' }, null)).token;
  club = (await api('POST', '/api/clubs', { nombre: 'CV Norte' })).id;
  ({ codigo } = await api('GET', `/api/clubs/${club}/directo`));
});
after(async () => {
  await new Promise((r) => { proc.once('exit', r); proc.kill(); });
  fs.rmSync(dir, { recursive: true, force: true });
});

const ace = [en('L', 8, 9.5), en('V', 4, 7)];
const jugada = [[en('L', 8, 9.5), en('V', 4, 7)], [en('V', 4, 7), en('V', 5.5, 0.8)], [en('V', 5.5, 0.8), en('V', 1, 1.5)], [en('V', 1, 1.5), en('L', 5, 7)]];

async function escuchar(c) {
  const corte = new AbortController();
  const r = await fetch(`${BASE}/api/directo/${c}/flujo`, { signal: corte.signal });
  const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
  let resto = '';
  return {
    estado: r.status, cerrar: () => corte.abort(),
    async siguiente(tipo) {
      for (;;) {
        const fin = resto.indexOf('\n\n');
        if (fin >= 0) {
          const bloque = resto.slice(0, fin);
          resto = resto.slice(fin + 2);
          if (bloque.includes(`event: ${tipo}\n`)) return JSON.parse(/^data: (.*)$/m.exec(bloque)[1]);
          continue;
        }
        const { value, done } = await lector.read();
        if (done) return null;
        resto += value;
      }
    }
  };
}

test('el entrenador recibe solo lo que cambia y acaba con el mismo partido', async () => {
  const p = partidoPrueba();
  const ruta = `/api/clubs/${club}/directo/${p.id}`;
  const pantalla = await escuchar(codigo.toLowerCase());
  assert.deepEqual((await pantalla.siguiente('lista')).partidos, []);

  let previo = null;
  let doc = null;
  const mandar = async () => {
    const { cuerpo, copia } = prepararEnvio(p, previo);
    const { version } = await api('POST', ruta, cuerpo);
    previo = { ...copia, version };
    doc = aplicarCambio(doc, await pantalla.siguiente('cambio'));
    assert.deepEqual(doc.eventos, JSON.parse(JSON.stringify(p.eventos)));
    return cuerpo;
  };
  assert.equal((await mandar()).version, null);
  anotar(p, ace);
  anotar(p, ...jugada);
  const segundo = await mandar();
  assert.equal(segundo.eventos.length, 2);
  assert.equal(segundo.ficha, undefined);
  assert.deepEqual(doc.marcador.puntos, { L: 1, V: 1 });

  p.eventos[1].gana = 'V';
  assert.equal((await mandar()).desde, 1);
  p.eventos.pop();
  assert.equal((await mandar()).eventos.length, 0);

  const entero = await api('GET', `/api/directo/${codigo}/partidos/${p.id}`, null, null);
  assert.deepEqual(entero.eventos, doc.eventos);
  assert.equal(entero.version, doc.version);
  await assert.rejects(api('POST', ruta, { ...segundo }), { status: 409 });
  pantalla.cerrar();
});

test('rechaza datos raros y limpia lo que se enseña', async () => {
  const p = partidoPrueba();
  const ruta = `/api/clubs/${club}/directo/${p.id}`;
  p.equipos.L.color = '"><script>';
  const { cuerpo } = prepararEnvio(p, null);
  await api('POST', ruta, cuerpo);
  assert.match((await api('GET', `/api/directo/${codigo}/partidos/${p.id}`)).ficha.equipos.L.color, /^#[0-9a-f]{6}$/);
  await assert.rejects(api('POST', ruta, { ...cuerpo, eventos: [{ t: 'otro' }] }), { status: 400 });
  await assert.rejects(api('POST', ruta, { ...cuerpo, eventos: [{ t: 'constructor' }] }), { status: 400 });
  await assert.rejects(api('POST', ruta, { ...cuerpo, enCurso: [{ eq: 'L', f: 'S', j: '<b>' }] }), { status: 400 });
  await assert.rejects(api('POST', ruta, { ...cuerpo, ficha: null }), { status: 400 });
  await assert.rejects(api('POST', ruta, cuerpo, null), { status: 401 });
});

test('solo entra quien tiene el código y al cambiarlo se corta', async () => {
  const otro = (await api('POST', '/api/registro', { email: 'otro@x.es', password: 'secreta123' }, null)).token;
  await assert.rejects(api('GET', `/api/clubs/${club}/directo`, null, otro), { status: 404 });
  assert.equal((await escuchar('ZZZZ2222')).estado, 404);
  const pantalla = await escuchar(codigo);
  await pantalla.siguiente('lista');
  const nuevo = await api('POST', `/api/clubs/${club}/directo/codigo`);
  assert.notEqual(nuevo.codigo, codigo);
  assert.equal(await pantalla.siguiente('cambio'), null);
  assert.equal((await escuchar(codigo)).estado, 404);
  codigo = nuevo.codigo;
});

test('los números de la web son los de Tactile Stats y los filtros recortan bien', () => {
  const p = partidoPrueba();
  anotar(p, ace);
  anotar(p, ...jugada);
  anotar(p, ...jugada.map((t) => t.map((q) => ({ x: 18 - q.x, y: 9 - q.y }))));
  const puntos = aplanar(conCriterio({ ficha: p, eventos: p.eventos }));
  for (const eq of ['L', 'V']) assert.deepEqual(filaDe(filtrarAcciones(puntos, eq, SIN_FILTROS)), resumen(p)[eq].equipo);
  const con = (f, eq = 'V') => filtrarAcciones(filtrarPuntos(puntos, eq, { ...SIN_FILTROS, ...f }), eq, { ...SIN_FILTROS, ...f });
  assert.ok(con({ fundamentos: ['A'], origen: ['recepcion'] }).every((a) => a.f === 'A' && a.punto.saca === 'L'));
  assert.equal(con({ fundamentos: ['A'], salida: [4] }).length, 1);
  assert.equal(con({ fundamentos: ['A'], salida: [2] }).length, 0);
  assert.equal(filtrarPuntos(puntos, 'V', { ...SIN_FILTROS, fase: ['recibe'] }).length, 2);
  assert.equal(filtrarPuntos(puntos, 'V', { ...SIN_FILTROS, resultado: ['pierde'] }).length, 2);
  assert.deepEqual([sideOut(puntos, 'V').recibe, sideOut(puntos, 'V').cambia], [2, 1]);
  assert.equal(distribucion(con({})).zonas[4].total, 1);
});
