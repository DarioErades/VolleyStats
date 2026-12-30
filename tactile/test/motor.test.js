import test from 'node:test';
import assert from 'node:assert/strict';
import { faltasDePosicion, formacion, girarHasta, montar51 } from '../www/js/formaciones.js';
import { calcularEstado, colocar, enPista, ordenEquipo, posicionColocador } from '../www/js/partido.js';
import { completar, corregirValor, llamadaEn, quitarUltimo, ganadorPorValor, interpretar, proponerGanador, situar, valorar } from '../www/js/jugada.js';
import { crearCortador } from '../www/js/trazo.js';
import { MAPAS } from '../www/js/criterio.js';
import { indiceDV, subzona, zona, zonaSaque } from '../www/js/geometria.js';
import { generarDVW } from '../www/js/dvw.js';
import { parsearDVW } from '../../pc/src/utils/dvw-import.js';
import { anotar, en, jugar, partidoPrueba } from './util.js';

const SAQUE = [en('L', 7.6, 9.8), en('V', 4.5, 6.8)];
const RECIBE_BIEN = [en('V', 4.5, 6.8), en('V', 5.2, 0.8)];

test('las doce formaciones de recepción respetan el orden de rotación', () => {
  for (const orden of ['A', 'B']) {
    for (let r = 1; r <= 6; r++) {
      assert.deepEqual(faltasDePosicion(formacion({ fase: 'recepcion', posColocador: r, orden })), [], `${orden}${r}`);
    }
  }
});

test('zonas, subzonas y zona de saque vistas desde cada equipo', () => {
  for (const eq of ['L', 'V']) {
    assert.equal(zona(en(eq, 1, 1), eq), 4);
    assert.equal(zona(en(eq, 8, 1), eq), 2);
    assert.equal(zona(en(eq, 4.5, 4), eq), 8);
    assert.equal(zona(en(eq, 8, 8.5), eq), 1);
    assert.equal(subzona(en(eq, 0.5, 0.5), eq), 'C');
    assert.equal(subzona(en(eq, 2.5, 2.5), eq), 'A');
    assert.equal(zonaSaque(en(eq, 8.5, 9.9), eq), 1);
    assert.equal(zonaSaque(en(eq, 0.3, 9.9), eq), 5);
    assert.ok(Number(indiceDV(en(eq, 4.5, 9), eq)) < 1200);
    assert.ok(Number(indiceDV(en(eq, 4.5, -8), eq)) > 8000);
  }
});

test('el trazo de saque encuentra al receptor y la recepción se valora por dónde cae', () => {
  const casos = [[5.2, 0.8, '#'], [3.5, 1.4, '+'], [6.5, 2, '+'], [2.4, 0.8, '!'], [8, 2, '!'], [0.6, 1, '-'], [5, 4, '-'], [5, -1.5, '/']];
  for (const [u, d, esperado] of casos) {
    const { toques } = jugar(partidoPrueba(), SAQUE, [en('V', 4.6, 6.7), en('V', u, d)]);
    assert.equal(toques[0].j, 1);
    assert.equal(toques[1].f, 'R');
    assert.equal(toques[1].j, 17, 'recibe el líbero');
    assert.equal(valorar(toques)[1], esperado);
  }
  const { toques } = jugar(partidoPrueba(), SAQUE, RECIBE_BIEN);
  assert.equal(valorar(toques)[0], '-');
});

test('después de recibir el equipo pasa a ataque y el colocador va al balón', () => {
  const p = partidoPrueba();
  const { estado, toques } = jugar(p, SAQUE, RECIBE_BIEN);
  const sitio = situar(p, estado, toques);
  const colocador = sitio.V.find((j) => j.colocador);
  assert.deepEqual(colocador.p, toques[1].fin);
  assert.ok(sitio.V.filter((j) => j.delantero).every((j) => Math.abs(j.p.x - 9) < 3));
});

test('jugada completa: saque, recepción, colocación, ataque y punto', () => {
  const p = partidoPrueba();
  const ev = anotar(p, SAQUE, RECIBE_BIEN, [en('V', 5.2, 0.8), en('V', 4.4, 2)], [en('V', 4.4, 2), en('L', 2, 7)]);
  assert.equal(ev.gana, 'V');
  assert.equal(ev.toques.map((t) => t.f).join(''), 'SREA');
  assert.equal(ev.toques[3].j, 13);
  assert.equal(ev.toques[3].tempo, 'Q');
  assert.equal(ev.toques[3].comb, 'X1');
  assert.equal(valorar(ev.toques, 'V').join(''), '-###');
  const e = calcularEstado(p);
  assert.deepEqual(e.puntos, { L: 0, V: 1 });
  assert.equal(e.saca, 'V');
  assert.equal(posicionColocador(e.campo.V), 6);
  assert.equal(posicionColocador(e.campo.L), 1);
});

test('defensa y contraataque cambian los símbolos del ataque', () => {
  const ataque = [[en('V', 5.2, 0.8), en('V', 1, 2.4)], [en('V', 1, 2.4), en('L', 1.8, 6.2)]];
  const { toques } = jugar(partidoPrueba(), SAQUE, RECIBE_BIEN, ...ataque, [en('L', 1.8, 6.2), en('L', 5.2, 1)]);
  assert.equal(toques[4].f, 'D');
  assert.equal(toques[4].j, 7);
  assert.equal(valorar(toques).join(''), '-#+-#');
});

test('ataque que acaba en la red: bloqueo punto, bloqueo fuera y cobertura', () => {
  const hastaRed = [SAQUE, RECIBE_BIEN, [en('V', 5.2, 0.8), en('V', 1, 2.4)], [en('V', 1, 2.4), en('L', 8, 0.3)]];
  const punto = anotar(partidoPrueba(), ...hastaRed);
  assert.equal(punto.gana, 'L');
  assert.equal(punto.toques.at(-1).f, 'B');
  assert.equal(valorar(punto.toques, 'L').slice(-2).join(''), '/#');

  const fuera = anotar(partidoPrueba(), ...hastaRed, [en('L', 8, 0.3), en('L', 11, 3)]);
  assert.equal(fuera.gana, 'V');
  assert.equal(valorar(fuera.toques, 'V').slice(-2).join(''), '#=');

  const { toques } = jugar(partidoPrueba(), ...hastaRed, [en('L', 8, 0.3), en('V', 1.5, 4)], [en('V', 1.5, 4), en('V', 5.2, 1)]);
  assert.equal(toques.at(-1).f, 'D');
  assert.equal(toques.at(-1).cobertura, true);
  assert.equal(valorar(toques).slice(-3).join(''), '!!#');
});

test('ace, saque fuera y ataque fuera', () => {
  const ace = anotar(partidoPrueba(), SAQUE);
  assert.equal(ace.gana, 'L');
  assert.equal(valorar(ace.toques, 'L').join(''), '#=');
  const fuera = anotar(partidoPrueba(), [SAQUE[0], en('V', 4, 10.5)]);
  assert.equal(fuera.gana, 'V');
  assert.equal(valorar(fuera.toques, 'V').join(''), '=');
});

test('corregir un símbolo a mano manda y cambia al ganador', () => {
  const { toques } = jugar(partidoPrueba(), SAQUE, RECIBE_BIEN, [en('V', 5.2, 0.8), en('V', 1, 2.4)], [en('V', 1, 2.4), en('L', 2, 7)]);
  const corregido = corregirValor(toques, 3, '=');
  assert.equal(ganadorPorValor(corregido[3], '='), 'L');
  assert.equal(proponerGanador(corregido), 'L');
  assert.equal(valorar(corregido, 'L')[3], '=');
});

test('el líbero entra por el central zaguero menos cuando saca', () => {
  const p = partidoPrueba();
  const e = calcularEstado(p);
  e.campo.L.jugadores = [6, 1, 2, 3, 4, 5];
  assert.equal(enPista(p, 'L', e.campo.L, true)[0].dorsal, 6);
  assert.equal(enPista(p, 'L', e.campo.L, false)[0].dorsal, 7);
  assert.equal(enPista(p, 'L', e.campo.L, false).filter((j) => j.libero).length, 1);
});

test('doble cambio, cierre de set a 25 con dos de ventaja y deshacer', () => {
  const p = partidoPrueba();
  p.eventos.push({ t: 'cambio', eq: 'L', sale: 1, entra: 9 }, { t: 'cambio', eq: 'L', sale: 4, entra: 8 });
  assert.equal(calcularEstado(p).campo.L.colocador, 8);
  for (let i = 0; i < 24; i++) p.eventos.push({ t: 'punto', gana: 'L', toques: [] }, { t: 'punto', gana: 'V', toques: [] });
  p.eventos.push({ t: 'punto', gana: 'L', toques: [] });
  assert.equal(calcularEstado(p).setTerminado, false);
  p.eventos.push({ t: 'punto', gana: 'L', toques: [] });
  assert.equal(calcularEstado(p).setTerminado, true);
  assert.deepEqual(calcularEstado(p).parciales, [{ L: 26, V: 24 }]);
  p.eventos.pop();
  assert.equal(calcularEstado(p).setTerminado, false);
});

test('dos partidos con trazos al azar no rompen el motor y el dvw conserva el resultado', () => {
  let semilla = 7;
  const azar = () => { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647; };
  for (let n = 0; n < 2; n++) {
    const p = partidoPrueba();
    while (!calcularEstado(p).terminado) {
      const e = calcularEstado(p);
      if (e.setTerminado) { p.eventos.push({ ...p.eventos[0], saca: azar() > 0.5 ? 'L' : 'V' }); continue; }
      let toques = [];
      const total = 1 + Math.floor(azar() * 14);
      for (let i = 0; i < total; i++) {
        const desde = toques.length ? toques.at(-1).fin : en(e.saca, 7.5, 9.8);
        const r = interpretar(p, e, toques, desde, { x: azar() * 20 - 1, y: azar() * 11 - 1 });
        if (r.toque) toques = [...toques, r.toque];
      }
      const gana = proponerGanador(toques);
      const lista = completar(p, e, toques, gana);
      assert.ok(valorar(lista, gana).every((v) => '#+!-/='.includes(v)));
      p.eventos.push({ t: 'punto', gana, toques: lista, hora: 1e12 + p.eventos.length * 9000 });
    }
    const fin = calcularEstado(p);
    const leido = parsearDVW(generarDVW(p));
    assert.equal(leido.partido.resultado, `${fin.sets.L}-${fin.sets.V}`);
    assert.equal(leido.partido.resultado_parciales, fin.parciales.map((s) => `${s.L}-${s.V}`).join(', '));
  }
});

test('calidades de recepción de serie por zona y subzona', () => {
  const de = (v) => Object.keys(MAPAS.Murcia).filter((k) => MAPAS.Murcia[k] === v).sort().join(' ');
  assert.equal(de('#'), '3B');
  assert.equal(de('+'), '2C 2D 3A 3C 3D');
  assert.equal(de('!'), '2A 2B 4A 4B');
  assert.equal(Object.keys(MAPAS.Murcia).length, 36);
});

test('líbero distinto para los puntos que empiezan recibiendo y sacando', () => {
  const p = partidoPrueba();
  p.equipos.L.jugadores.push({ dorsal: 10, nombre: '', apellidos: '', rol: 'Líbero' });
  p.eventos[0].L.liberoSaque = 10;
  const { campo } = calcularEstado(p);
  assert.equal(enPista(p, 'L', campo.L, false).find((j) => j.libero).dorsal, 7);
  assert.equal(enPista(p, 'L', campo.L, true).find((j) => j.libero).dorsal, 10);
  p.eventos.push({ t: 'libero', eq: 'L', dorsal: null, cuando: 'saque' });
  const e = calcularEstado(p);
  assert.equal(enPista(p, 'L', e.campo.L, true).some((j) => j.libero), false);
  assert.equal(enPista(p, 'L', e.campo.L, false).some((j) => j.libero), true);
});

test('la llamada del central depende del lado del colocador', () => {
  for (const [u, esperado] of [[4.2, 'K1'], [6.3, 'K2'], [2, 'K7']]) {
    const { toques } = jugar(partidoPrueba(), SAQUE, RECIBE_BIEN);
    assert.equal(llamadaEn(toques, en('V', u, 0.6)), esperado);
    assert.equal(llamadaEn(toques, en('L', u, 0.6)), null);
  }
  assert.equal(llamadaEn(jugar(partidoPrueba(), SAQUE).toques, en('V', 4, 1)), null);
});

test('un arrastre continuo se parte en cada cambio de dirección', () => {
  const esquinas = [[-1, 7.6], [15.8, 4.5], [10, 3.8], [11.5, 8], [2, 2]];
  const cortes = [];
  const c = crearCortador({ pausa: 1e6, alCortar: (a, b) => cortes.push([a, b]) });
  let t = 0;
  c.empezar({ x: -1, y: 7.6, t });
  for (let i = 1; i < esquinas.length; i++) {
    const [a, b] = [esquinas[i - 1], esquinas[i]];
    for (let k = 1; k <= 24; k++) c.mover({ x: a[0] + ((b[0] - a[0]) * k) / 24, y: a[1] + ((b[1] - a[1]) * k) / 24, t: ++t });
  }
  c.parar();
  assert.equal(cortes.length, 3);
  cortes.forEach(([, b], i) => assert.ok(Math.hypot(b.x - esquinas[i + 1][0], b.y - esquinas[i + 1][1]) < 0.5));
});

test('equipo sin nombres ni puestos: la rotación funciona solo con dorsales', () => {
  const p = partidoPrueba();
  p.equipos.V.jugadores = p.equipos.V.jugadores.map((j) => ({ dorsal: j.dorsal, nombre: '', apellidos: '', rol: '' }));
  const { toques } = jugar(p, SAQUE, RECIBE_BIEN, [en('V', 5.2, 0.8), en('V', 4.4, 2)], [en('V', 4.4, 2), en('L', 2, 7)]);
  assert.equal(toques[3].tempo, 'Q');
  assert.match(generarDVW(p), /1;11;10;1;;;;;V11-;Jugador 11;/);
});

const AL_BLOQUEO = [SAQUE, RECIBE_BIEN, [en('V', 5.2, 0.8), en('V', 1, 2.4)], [en('V', 1, 2.4), en('L', 8, 0.3)]];

test('una colocación arrastrada vale todo el partido para esa rotación, también con el equipo sacando', () => {
  const p = partidoPrueba();
  p.formaciones.V['recepcion-1'] = { 5: { u: 1, d: 8 } };
  p.formaciones.L['defensa-1'] = { 1: { u: 5, d: 5 }, 3: { u: 6, d: 2 } };
  const sitio = (eq, pos, ...resto) => situar(p, calcularEstado(p), ...resto)[eq].find((j) => j.pos === pos).p;
  assert.deepEqual(sitio('V', 5), en('V', 1, 8));
  assert.deepEqual(sitio('L', 3), en('L', 6, 2));
  assert.deepEqual(sitio('L', 1), en('L', 7.6, 9.9));
  const { toques } = jugar(p, SAQUE);
  assert.deepEqual(sitio('L', 1, toques), en('L', 5, 5));
  p.eventos.push({ ...p.eventos[0] });
  assert.deepEqual(sitio('V', 5), en('V', 1, 8));
});

test('corregir la rotación cambia las posiciones y se conserva al rotar', () => {
  const p = partidoPrueba();
  p.eventos.push({ t: 'orden', eq: 'V', jugadores: [12, 11, 13, 14, 15, 16], colocador: 11 });
  assert.equal(calcularEstado(p).campo.V.colocador, 11);
  p.eventos.push({ t: 'punto', gana: 'V', toques: [] });
  assert.deepEqual(calcularEstado(p).campo.V.jugadores, [11, 13, 14, 15, 16, 12]);
  assert.match(generarDVW(p), /az2;/);
});

test('cambiar de puesto a mitad de partido vale desde ahí y no toca lo anterior', () => {
  const p = partidoPrueba();
  const jugadaRapida = [SAQUE, RECIBE_BIEN, [en('V', 5.2, 0.8), en('V', 4.4, 2)]];
  const cerca = (e, toques) => situar(p, e, toques).V;
  const antes = jugar(p, ...jugadaRapida);
  const opuesto = cerca(antes.estado, antes.toques).find((j) => j.dorsal === 14).p;
  p.eventos.push({ t: 'punto', gana: 'L', toques: [] }, { t: 'puesto', eq: 'V', dorsal: 14, rol: 'Central' });
  const { estado, toques } = jugar(p, ...jugadaRapida);
  const sitio = cerca(estado, toques);
  assert.equal(sitio.find((j) => j.dorsal === 14).rol, 'Central');
  assert.notDeepEqual(sitio.find((j) => j.dorsal === 14).p, opuesto);
  assert.equal(new Set(sitio.map((j) => `${j.p.x} ${j.p.y}`)).size, 6);
  assert.equal(sitio.filter((j) => j.libero).length, 1);
  assert.equal(calcularEstado(p, 2).roles.V[14], undefined);
  p.eventos.push({ t: 'puesto', eq: 'V', dorsal: 12, rol: 'Colocador' });
  const { campo } = calcularEstado(p);
  assert.equal(campo.V.colocador, 12);
  assert.equal(campo.V.roles[11], 'Receptor');
});

test('en las seis rotaciones hay seis jugadores distintos aunque sobren centrales', () => {
  const p = partidoPrueba();
  for (const dorsal of [14, 12]) p.eventos.push({ t: 'puesto', eq: 'V', dorsal, rol: 'Central' });
  for (let i = 0; i < 6; i++) {
    const e = calcularEstado(p);
    for (const fase of ['recepcion', 'ataque', 'defensa']) {
      const s = situar(p, e, [], fase).V;
      assert.equal(new Set(s.map((j) => j.dorsal)).size, 6);
      assert.equal(new Set(s.map((j) => `${j.p.x} ${j.p.y}`)).size, 6);
    }
    p.eventos.push({ t: 'rotar', eq: 'V', sentido: 1 });
  }
});

test('rejuego: tras atacar al bloqueo defiende el mismo equipo desde donde atacó', () => {
  const { toques } = jugar(partidoPrueba(), ...AL_BLOQUEO, [en('V', 1, 2.4), en('V', 5.2, 1)], [en('V', 5.2, 1), en('V', 8, 2.4)]);
  assert.equal(toques.slice(3).map((t) => t.eq + t.f).join(' '), 'VA LB VD VE');
  assert.equal(valorar(toques).slice(3, 6).join(''), '!!#');
  assert.equal(toques[5].j, toques[3].j);
  assert.equal(quitarUltimo(toques.slice(0, 6)).length, 4);
});

test('si el balón pasa el bloqueo defiende el otro campo', () => {
  const { toques } = jugar(partidoPrueba(), ...AL_BLOQUEO, [en('L', 4, 6), en('L', 5.2, 1)]);
  assert.equal(toques.slice(3).map((t) => t.eq + t.f).join(' '), 'VA LB LD');
});

test('ataque y bloqueo se corrigen en pareja', () => {
  const p = partidoPrueba();
  const { estado, toques } = jugar(p, ...AL_BLOQUEO);
  const fin = (gana) => valorar(completar(p, estado, toques, gana), gana).slice(-2).join('');
  assert.equal(fin('L'), '/#');
  assert.equal(fin('V'), '#=');
  const lista = completar(p, estado, corregirValor(toques, 3, '/'), 'L');
  assert.equal(valorar(corregirValor(lista, 4, '='), 'V').slice(-2).join(''), '#=');
});

test('tras recepción o defensa negativa el ataque es bola alta, también el del central', () => {
  const { toques } = jugar(partidoPrueba(), SAQUE, [RECIBE_BIEN[0], en('V', 4.5, 5)], [en('V', 4.5, 5), en('V', 4.4, 2)], [en('V', 4.4, 2), en('L', 2, 7)]);
  assert.equal(valorar(toques)[1], '-');
  assert.equal(toques[3].tempo, 'H');
});

test('tocar dónde se apoya tras el bloqueo deja bloqueo, defensa y colocación por separado', () => {
  const hasta = [[en('L', 8, 9.5), en('V', 4.5, 7)], [en('V', 4.5, 7), en('V', 5.8, 1)], [en('V', 5.8, 1), en('V', 1, 2)], [en('V', 1, 2), { x: 9, y: 1.2 }]];
  const mismo = jugar(partidoPrueba(), ...hasta, [{ x: 9, y: 1.2 }, en('V', 2, 4)], [en('V', 2, 4), en('V', 5.5, 1.5)], [en('V', 5.5, 1.5), en('V', 8, 1)]).toques;
  assert.equal(mismo.slice(3).map((t) => t.eq + t.f).join(' '), 'VA LB VD VE');
  assert.deepEqual(mismo[5].ini, en('V', 2, 4));
  assert.equal(valorar(mismo)[3], '!');
  const otro = jugar(partidoPrueba(), ...hasta, [{ x: 9, y: 1.2 }, en('L', 7, 5)], [en('L', 7, 5), en('L', 5.5, 1.5)]).toques;
  assert.equal(otro.slice(3).map((t) => t.eq + t.f).join(' '), 'VA LB LD');
});

test('llevar al colocador a una posición gira a los seis sin cambiar el orden', () => {
  for (let pos = 1; pos <= 6; pos++) {
    const seis = girarHasta([1, 2, 3, 4, 5, 6], 3, pos);
    assert.equal(seis[pos - 1], 3);
    assert.equal(seis[pos % 6], 4);
  }
});

test('montar el 5-1 cruza a los puestos y no mueve al colocador', () => {
  const p = partidoPrueba();
  const { campo } = calcularEstado(p);
  const rol = (d) => p.equipos.L.jugadores.find((j) => j.dorsal === d).rol;
  const lio = [2, 5, 1, 3, 6, 4];
  const a = montar51(lio, rol, 1, 'A');
  const b = montar51(lio, rol, 1, 'B');
  assert.equal(a[2], 1);
  assert.deepEqual([3, 4, 5, 0, 1].map((i) => rol(a[i])), ['Receptor', 'Central', 'Opuesto', 'Receptor', 'Central']);
  assert.deepEqual([3, 4, 5, 0, 1].map((i) => rol(b[i])), ['Central', 'Receptor', 'Opuesto', 'Central', 'Receptor']);
  assert.equal(ordenEquipo(p, 'L', { ...campo.L, jugadores: b }), 'B');
  assert.deepEqual([...montar51([1, 2, 3, 4, 5, 8], rol, 1, 'A')].sort(), [1, 2, 3, 4, 5, 8]);
});

test('doble cambio: coloca el que entra, o quien se elija, y se deshace al volver', () => {
  const p = partidoPrueba();
  p.eventos.push({ t: 'cambio', eq: 'L', sale: 1, entra: 9 }, { t: 'cambio', eq: 'L', sale: 4, entra: 8, colocador: 8, doble: true });
  let { L } = calcularEstado(p).campo;
  assert.deepEqual([L.jugadores, L.colocador, posicionColocador(L)], [[9, 2, 3, 8, 5, 6], 8, 4]);
  p.eventos.push({ t: 'cambio', eq: 'L', sale: 8, entra: 4 }, { t: 'cambio', eq: 'L', sale: 9, entra: 1, colocador: 1, doble: true });
  ({ L } = calcularEstado(p).campo);
  assert.deepEqual([L.jugadores, L.colocador], [[1, 2, 3, 4, 5, 6], 1]);
  p.eventos.splice(-2, 2);
  p.eventos.at(-1).colocador = 9;
  ({ L } = calcularEstado(p).campo);
  assert.equal(L.colocador, 9);
  assert.equal(Object.keys(colocar(p, 'L', L, { fase: 'ataque' })).length, 6);
});

test('puntos sueltos sin jugada: cuentan, rotan y salen en el dvw', () => {
  const p = partidoPrueba();
  for (const gana of ['V', 'V', 'L']) p.eventos.push({ t: 'punto', gana, toques: [], hora: 1e12 });
  const e = calcularEstado(p);
  assert.deepEqual([e.puntos, e.saca], [{ L: 1, V: 2 }, 'L']);
  assert.equal(posicionColocador(e.campo.V), 6);
  assert.match(generarDVW(p), /^\*p01:02/m);
});
