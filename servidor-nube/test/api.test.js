import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PUERTO = 39871;
const URL_BASE = `http://127.0.0.1:${PUERTO}`;
let proc; let dir;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vsnube-'));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/index.js'], { env: { ...process.env, PORT: String(PUERTO), DATOS: dir }, stdio: 'inherit' });
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(`${URL_BASE}/api/salud`)).ok) return; } catch { /* aún arrancando */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('El servidor no arrancó');
});
after(async () => {
  await new Promise((r) => { proc.once('exit', r); proc.kill(); });
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* Windows puede tardar en soltar el archivo */ }
});

async function api(metodo, ruta, cuerpo, token) {
  const r = await fetch(URL_BASE + ruta, { method: metodo, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status });
  return j;
}

const tabletPayload = {
  format: 'volleystats-tablet', version: 1,
  partido: { equipo: 'Norte', rival: 'Rival FC', fecha: '2026-11-20', resultado_sets: '25-20', origen_uid: 'tab1', equipo_uid: 'eq1', terminado: true },
  roster: [{ dorsal: 7, nombre: 'Ana', posicion: 'Receptor', es_libero: 0 }],
  acciones: [
    { set_numero: 1, dorsal: 7, tipo_accion: 'saque', resultado: '#', marcador_local: 1, marcador_rival: 0, punto_num: 1 },
    { set_numero: 1, dorsal: 7, tipo_accion: 'ataque', resultado: '=', marcador_local: 1, marcador_rival: 1, punto_num: 2 }
  ],
  tabletMatch: { id: 'tab1', events: [] }
};

test('flujo completo: registro, club, vincular, subir y bajar', async () => {
  const a = await api('POST', '/api/registro', { email: 'A@x.es', password: 'secreta123', nombre: 'Ana', tipo: 'web' });
  await assert.rejects(api('POST', '/api/login', { email: 'a@x.es', password: 'mal' }), /incorrectos/);
  const club = await api('POST', '/api/clubs', { nombre: 'CV Norte' }, a.token);
  assert.equal(club.rol, 'admin');
  assert.match(club.codigo, /^[A-Z2-9]{8}$/);

  const b = await api('POST', '/api/registro', { email: 'b@x.es', password: 'secreta123' });
  await assert.rejects(api('GET', `/api/clubs/${club.id}/cambios`, null, b.token), /No perteneces/);
  await api('POST', '/api/clubs/unirse', { codigo: club.codigo.toLowerCase() }, b.token);

  const { codigo } = await api('POST', `/api/clubs/${club.id}/codigo-dispositivo`, null, a.token);
  const tablet = await api('POST', '/api/vincular', { codigo, tipo: 'tablet', dispositivo: 'Tablet 1' });
  assert.equal(tablet.club_id, club.id);
  await assert.rejects(api('POST', '/api/vincular', { codigo }), /caducado/);

  const sub = await api('POST', `/api/clubs/${club.id}/cambios`, {
    equipos: [{ uid: 'eq1', actualizado: 1000, nombre: 'Norte', jugadores: [{ dorsal: 7, nombre: 'Ana' }] }],
    partidos: [{ uid: 'tab1', actualizado: 1000, tablet: tabletPayload }]
  }, tablet.token);
  assert.equal(sub.partidos.length, 1);
  assert.equal(sub.equipos.length, 1);

  const bajada = await api('GET', `/api/clubs/${club.id}/cambios?desde=0`, null, b.token);
  assert.equal(bajada.partidos.length, 1);
  const p = bajada.partidos[0];
  assert.equal(p.partido.resultado, '1-0');
  assert.equal(p.acciones.at(-1).tipo_accion, 'fin_set');
  assert.equal(p.tablet, undefined);
  const conTablet = await api('GET', `/api/clubs/${club.id}/cambios?desde=0&tablet=1`, null, tablet.token);
  assert.equal(conTablet.partidos[0].tablet.id, 'tab1');

  // Una versión más antigua se rechaza y devuelve la actual
  const vieja = await api('POST', `/api/clubs/${club.id}/cambios`, { partidos: [{ uid: 'tab1', actualizado: 500, partido: { fecha: 'x' }, acciones: [] }] }, b.token);
  assert.equal(vieja.rechazados.partidos.length, 1);

  // Escritorio edita (más nuevo): se acepta y el cursor avanza
  const nueva = await api('POST', `/api/clubs/${club.id}/cambios`, { partidos: [{ uid: 'tab1', actualizado: 2000, partido: { ...p.partido, notas: 'con vídeo' }, roster: p.roster, acciones: p.acciones }] }, b.token);
  const tras = await api('GET', `/api/clubs/${club.id}/cambios?desde=${bajada.cursor}`, null, a.token);
  assert.equal(tras.partidos[0].partido.notas, 'con vídeo');
  assert.equal(tras.cursor, nueva.partidos[0].seq);

  const res = await api('GET', `/api/clubs/${club.id}/resumen`, null, a.token);
  assert.equal(res.partidos[0].n_acciones, 2);
  assert.equal(res.equipos[0].nombre, 'Norte');

  await api('DELETE', `/api/clubs/${club.id}/partidos/tab1`, null, a.token);
  const borr = await api('GET', `/api/clubs/${club.id}/cambios?desde=${tras.cursor}`, null, b.token);
  assert.equal(borr.partidos[0].borrado, true);
  await assert.rejects(api('DELETE', `/api/clubs/${club.id}/partidos/tab1`, null, b.token), /administradores/);
});
