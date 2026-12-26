import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aAccionesPista, aAccionesPlaya, calcularEstadisticas, construirPromptTramo, estimarConsumo,
  leerRespuestaTramo, planificarTramos, reconstruirPartido, resultadoParaGuardar, unirTramos, ventanaTramo
} from '../src/utils/estadisticas-video.js';
import { calcularStatsPista } from '../src/utils/stats-calculator-pista.js';
import { calcularStats } from '../src/utils/stats-calculator.js';
import { resumirRallies } from '../src/utils/rallies-pista.js';
import { estadoTrasAcciones, setsGanados } from '../src/utils/marcador-playa.js';

const otro = (e) => (e === 'local' ? 'rival' : 'local');
const azar = (semilla) => () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };

function simularSets({ sets, meta, semilla = 7 }) {
  const rnd = azar(semilla);
  const puntos = [];
  const finesDeSet = [];
  const parciales = [];
  let t = 20;
  for (let s = 0; s < sets; s++) {
    const m = { local: 0, rival: 0 };
    let saca = s % 2 ? 'rival' : 'local';
    while (!(Math.max(m.local, m.rival) >= meta && Math.abs(m.local - m.rival) >= 2)) {
      const gana = rnd() < 0.55 ? otro(saca) : saca;
      const r = rnd();
      const motivo = gana !== saca && r < 0.2 ? 'error_saque' : gana === saca && r < 0.15 ? 'ace' : r < 0.7 ? 'ataque' : r < 0.8 ? 'bloqueo' : 'error_ataque';
      puntos.push({ id: `p${puntos.length}`, inicio: t, fin: t + 7, saca, gana, motivo, visto: null, completo: true, confianza: 90, acciones: [] });
      m[gana]++;
      saca = gana;
      t += 28;
    }
    parciales.push(`${m.local}-${m.rival}`);
    finesDeSet.push(t - 20);
    t += 170;
  }
  return { puntos, finesDeSet, parciales };
}
const parcialesDe = (partido) => partido.sets.map((s) => `${s.local}-${s.rival}`);

test('planifica tramos que cubren todo el vídeo y se solapan', () => {
  const tramos = planificarTramos({ desde: 60, hasta: 5460, nivel: 'normal' });
  assert.equal(tramos.length, 30);
  assert.equal(tramos[0].desde, 60);
  assert.equal(tramos.at(-1).hasta, 5460);
  tramos.slice(1).forEach((t, i) => assert.equal(t.desde, tramos[i].hasta));
  assert.deepEqual(ventanaTramo({ desde: 180, hasta: 360 }), { inicio: 176, duracion: 214 });
  assert.equal(ventanaTramo({ desde: 0, hasta: 180 }, 190).duracion, 190);
  assert.deepEqual(planificarTramos({ desde: 100, hasta: 50 }), []);
});

test('estima el gasto y no inventa precio de un modelo que no conoce', () => {
  const tramos = planificarTramos({ hasta: 3600 });
  const conocido = estimarConsumo(tramos, { modelo: 'gemini-3.8-flash' });
  assert.equal(conocido.peticiones, 20);
  assert.ok(conocido.dolares > 1 && conocido.dolares < 4);
  assert.equal(estimarConsumo(tramos, { modelo: 'gemini-9-ultra' }).dolares, null);
  assert.ok(estimarConsumo(tramos, { modelo: 'gemini-3.5-flash-lite' }).dolares < conocido.dolares);
});

test('el prompt describe a los equipos y cambia entre pista y playa', () => {
  const pista = construirPromptTramo({ local: { nombre: 'CV A', color: 'azul' }, rival: { color: 'rojo' }, duracion: 200, conReloj: true });
  assert.match(pista, /Equipo A \(CV A\): azul/);
  assert.match(pista, /dorsal/);
  assert.match(pista, /franja negra/);
  const playa = construirPromptTramo({ deporte: 'playa', local: { color: 'x', jugadores: [{ rasgo: 'gorra' }, {}] }, rival: { color: 'y', jugadores: [{}, {}] } });
  assert.match(playa, /A1 = gorra; A2; B1; B2/);
  assert.doesNotMatch(playa, /dorsal/);
});

test('lee la respuesta, pasa los tiempos al vídeo completo y descarta lo que no vale', () => {
  const { puntos, finesDeSet } = leerRespuestaTramo({
    puntos: [
      { inicio: 10, fin: 16.4, saca: 'A', gana: 'B', motivo: 'inventado', marcador_a: 3, marcador_b: 2, completo: true, confianza: 300, acciones: [
        { segundo: 10, equipo: 'A', tipo: 'saque', efecto: 'sigue', jugador: '#07' },
        { segundo: 15, equipo: 'B', tipo: 'ataque', efecto: 'punto', jugador: 'el alto' },
        { segundo: 15, equipo: '?', tipo: 'ataque', efecto: 'punto', jugador: '' }] },
      { inicio: 900, fin: 910, saca: 'A', gana: 'A', motivo: 'ace', acciones: [] },
      { inicio: '1:05', fin: '1:10', saca: '?', gana: '?', motivo: 'ataque', marcador_a: -1, marcador_b: -1 }
    ],
    fines_de_set: [70, 5000]
  }, { inicio: 100, duracion: 120 });
  assert.equal(puntos.length, 2);
  assert.deepEqual([puntos[0].inicio, puntos[0].fin, puntos[0].saca, puntos[0].gana, puntos[0].motivo, puntos[0].confianza], [110, 116.4, 'local', 'rival', 'desconocido', 100]);
  assert.deepEqual(puntos[0].acciones.map((a) => a.jugador), ['7', '']);
  assert.deepEqual(puntos[0].visto, { local: 3, rival: 2 });
  assert.deepEqual([puntos[1].inicio, puntos[1].saca, puntos[1].visto], [165, null, null]);
  assert.deepEqual(finesDeSet, [170]);
  assert.deepEqual(leerRespuestaTramo(null), { puntos: [], finesDeSet: [] });
});

test('un punto visto en dos tramos se cuenta una vez y se queda el completo', () => {
  const p = (inicio, extra = {}) => ({ inicio, fin: inicio + 8, saca: 'local', gana: 'local', completo: true, ...extra });
  const { puntos } = unirTramos([
    { desde: 0, hasta: 180, estado: 'listo', puntos: [p(20), p(178, { completo: false, gana: null }), p(200)] },
    { desde: 180, hasta: 360, estado: 'listo', puntos: [p(178.6), p(200.4), p(230)] }
  ]);
  assert.deepEqual(puntos.map((x) => x.inicio), [20, 178.6, 200.4, 230]);
});

test('reconstruye sets y parciales de pista y playa', () => {
  for (const [deporte, meta] of [['pista', 25], ['playa', 21]]) {
    const { puntos, finesDeSet, parciales } = simularSets({ sets: 2, meta });
    assert.deepEqual(parcialesDe(reconstruirPartido({ puntos, finesDeSet }, { deporte })), parciales);
    assert.deepEqual(parcialesDe(reconstruirPartido({ puntos }, { deporte })), parciales);
  }
});

test('corrige ganadores mal leídos con el saque siguiente', () => {
  const { puntos, finesDeSet, parciales } = simularSets({ sets: 2, meta: 25 });
  const rnd = azar(99);
  const ruidosos = puntos.map((p) => {
    const r = rnd();
    if (p.motivo === 'ace' || p.motivo === 'error_saque') return p;
    return r < 0.15 ? { ...p, gana: otro(p.gana) } : r < 0.25 ? { ...p, gana: null } : p;
  });
  const partido = reconstruirPartido({ puntos: ruidosos, finesDeSet });
  const aciertos = partido.puntos.filter((p, i) => p.gana === puntos[i].gana).length;
  assert.ok(aciertos >= puntos.length - 2, `${aciertos} de ${puntos.length}`);
  assert.equal(partido.sets.length, parciales.length);
  assert.ok(partido.puntos.some((p) => p.avisos.some((a) => a.startsWith('Corregido'))));
});

test('con marcador en pantalla recupera los puntos que no se vieron', () => {
  const { puntos, parciales } = simularSets({ sets: 1, meta: 25 });
  const m = { local: 0, rival: 0 };
  const vistos = puntos.map((p) => { const visto = { ...m }; m[p.gana]++; return { ...p, visto }; }).filter((_, i) => ![6, 7, 15].includes(i));
  const partido = reconstruirPartido({ puntos: vistos });
  assert.equal(partido.perdidos, 3);
  assert.deepEqual(parcialesDe(partido), parciales);
});

test('una lectura suelta equivocada del marcador no descoloca la cuenta', () => {
  const { puntos, parciales } = simularSets({ sets: 1, meta: 25 });
  const m = { local: 0, rival: 0 };
  const vistos = puntos.map((p, i) => { const visto = i === 10 ? { local: m.local + 3, rival: m.rival } : { ...m }; m[p.gana]++; return { ...p, visto }; });
  const partido = reconstruirPartido({ puntos: vistos });
  assert.deepEqual(parcialesDe(partido), parciales);
  assert.equal(partido.perdidos, 0);
});

test('lo que corrige el usuario manda sobre todo lo demás', () => {
  const { puntos } = simularSets({ sets: 1, meta: 25 });
  const gana = otro(puntos[3].gana);
  const partido = reconstruirPartido({ puntos }, { ediciones: { p3: { gana, motivo: 'ataque' }, p5: { borrado: true }, p8: { nuevoSet: true } } });
  assert.equal(partido.puntos[3].gana, gana);
  assert.deepEqual(partido.puntos[3].avisos, []);
  assert.equal(partido.puntos.length, puntos.length - 1);
  assert.equal(partido.puntos.find((p) => p.id === 'p8').set, 2);
});

test('las estadísticas cuadran con los puntos', () => {
  const { puntos, finesDeSet } = simularSets({ sets: 3, meta: 25 });
  const partido = reconstruirPartido({ puntos, finesDeSet });
  const st = calcularEstadisticas(partido);
  assert.equal(st.local.ganados + st.rival.ganados, puntos.length);
  assert.equal(st.local.sideOut.total + st.local.conSaque.total, puntos.length);
  assert.equal(st.local.saque.total + st.rival.saque.total, puntos.length);
  for (const e of ['local', 'rival']) {
    assert.equal(Object.values(st[e].vias).reduce((a, b) => a + b), st[e].ganados);
    assert.equal(st[e].puntos + st[otro(e)].saque.errores + st[otro(e)].ataque.errores, st[e].ganados);
  }
  const porSets = [1, 2, 3].map((set) => calcularEstadisticas(partido, { set }).puntos);
  assert.equal(porSets.reduce((a, b) => a + b), puntos.length);
  assert.equal(calcularEstadisticas({ puntos: [], sets: [] }).puntos, 0);
});

test('el resultado se guarda como lo espera cada modalidad', () => {
  const s = (local, rival, acabado) => ({ local, rival, acabado });
  assert.deepEqual(resultadoParaGuardar({ resultado: { local: 1, rival: 0 }, sets: [s(25, 20, true), s(12, 9, false)] }, 'pista'), { resultado: '12-9', finalizado: 0 });
  assert.deepEqual(resultadoParaGuardar({ resultado: { local: 1, rival: 0 }, sets: [s(25, 20, true)] }, 'pista'), { resultado: '0-0', finalizado: 0 });
  assert.deepEqual(resultadoParaGuardar({ resultado: { local: 1, rival: 0 }, sets: [s(21, 9, true), s(4, 5, false)] }, 'playa'), { resultado: '1-0', finalizado: 0 });
  assert.deepEqual(resultadoParaGuardar({ resultado: { local: 0, rival: 2 }, sets: [s(9, 21, true), s(9, 21, true)] }, 'playa'), { resultado: '0-2', finalizado: 1 });
});

test('en playa deduce quién coloca y quién ataca por el primer toque', () => {
  const accion = (tipo, jugador = '', efecto = 'buena') => ({ t: 1, equipo: 'local', tipo, jugador, efecto });
  const { puntos } = reconstruirPartido({ puntos: [{ id: 'a', inicio: 0, fin: 8, saca: 'rival', gana: 'local', motivo: 'ataque', completo: true, confianza: 90,
    acciones: [accion('recepcion', '1'), accion('colocacion'), accion('ataque', '', 'punto')] }] }, { deporte: 'playa' });
  assert.deepEqual(puntos[0].acciones.filter((a) => a.equipo === 'local').map((a) => a.jugador), ['1', '2', '1']);
});

test('guardado como partido de pista, la app cuenta los mismos puntos', () => {
  const { puntos, finesDeSet } = simularSets({ sets: 3, meta: 25 });
  puntos.forEach((p) => { p.acciones = [{ t: p.inicio + 1, equipo: otro(p.saca), tipo: 'recepcion', efecto: 'error', jugador: '4' }, { t: p.fin, equipo: 'local', tipo: 'ataque', efecto: 'punto', jugador: '9' }]; });
  const partido = reconstruirPartido({ puntos, finesDeSet });
  const acciones = aAccionesPista(partido).map((a, i) => ({ id: i + 1, scouting_version: 2, rotacion: 1, ...a }));
  const rallies = resumirRallies(acciones);
  assert.equal(rallies.length, puntos.length);
  rallies.forEach((r, i) => assert.deepEqual([r.set, r.ganador, r.saqueInicio, r.cerrado], [partido.puntos[i].set, puntos[i].gana, puntos[i].saca, true]));
  const st = calcularEstadisticas(partido).local;
  const app = calcularStatsPista(acciones, [{ dorsal: 9, nombre: 'X' }, { dorsal: 4, nombre: 'Y' }, { dorsal: 0, nombre: '' }]);
  assert.deepEqual([app.sideOut.total, app.sideOut.puntos, app.breakPoint.total, app.breakPoint.puntos], [st.sideOut.total, st.sideOut.ganados, st.conSaque.total, st.conSaque.ganados]);
  assert.equal(acciones.filter((a) => a.tipo_accion === 'fin_set').length, 3);
});

test('guardado como partido de playa, el marcador de la app sale igual', () => {
  const { puntos, finesDeSet, parciales } = simularSets({ sets: 2, meta: 21, semilla: 21 });
  const partido = reconstruirPartido({ puntos, finesDeSet }, { deporte: 'playa' });
  const acciones = aAccionesPlaya(partido, ['Ana', 'Eva']).map((a, i) => ({ id: i + 1, ...a }));
  assert.deepEqual(acciones.filter((a) => a.tipo_accion === 'fin_set').map((a) => `${a.marcador_local}-${a.marcador_rival}`), parciales);
  assert.deepEqual(setsGanados(acciones), partido.resultado);
  assert.equal(estadoTrasAcciones(acciones).set, 3);
  assert.equal(acciones.filter((a) => ['punto', 'error', 'bloqueado'].includes(a.resultado)).length, puntos.length);
  assert.ok(calcularStats(acciones, 'Ana', 'Eva').general);
});
