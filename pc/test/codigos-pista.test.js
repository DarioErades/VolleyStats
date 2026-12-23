import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parsearCodigos, analizarPunto, estadoEscritura, dorsalPorTecla, lineupTrasGiros, rolesEnPista,
  trocearCodigos, tiempoCodigo, fueraDeCampo, etiquetaZona, formatearCodigoNormalizado, zonaOrigenAtaquePorRol,
  resolverColocadorEnPista, dorsalPorTeclaLocal
} from '../src/utils/codigos-pista.js';
import { vistaLocal, vistaRival, girosRivalEnSet } from '../src/utils/rallies-pista.js';

test('parsea códigos con equipo, subtipo y resultado', () => {
  const [s, r] = parsearCodigos('24Sj.*21R#');
  assert.deepEqual([s.equipo, s.dorsal, s.tipo, s.subtipo, s.resultado], ['local', 24, 'saque', 'Flotante salto', null]);
  assert.deepEqual([r.equipo, r.dorsal, r.tipo, r.resultado, r.separador], ['rival', 21, 'recepcion', '#', '.']);
  assert.equal(parsearCodigos('24X')[0].valido, false);
  assert.equal(parsearCodigos('24Sr')[0].subtipo, 'Potente');
  assert.equal(parsearCodigos('24Sp')[0].subtipo, 'Potente'); // códigos guardados con la tecla antigua
  assert.equal(parsearCodigos('9Ai#')[0].subtipo, 'Pipe');
  const tip = analizarPunto('11Sj.*7R# *10AT#').codigos[2];
  assert.deepEqual([tip.valido, tip.subtipo, tip.subKey, tip.resultado], [true, 'Finta/Tip', 't', '#']);
  assert.equal(parsearCodigos('4S!')[0].valido, false); // el saque no admite «!»
});

test('el resultado del saque se deduce de la recepción rival', () => {
  const res = (t) => analizarPunto(t).codigos[0].resultado;
  assert.equal(res('24Sj.*21R#'), '-');
  assert.equal(res('24S.*21R+'), '-');
  assert.equal(res('24S.*21R-'), '+');
  assert.equal(res('24S.*21R/'), '+');
  assert.equal(res('24S.*21R='), '#');
});

test('ataque-defensa y ataque-bloqueo también se deducen', () => {
  assert.equal(analizarPunto('9A.*4D#').codigos[0].resultado, '-');
  assert.equal(analizarPunto('9A.*4B#').codigos[0].resultado, '/');
  assert.equal(analizarPunto('9A#.*4D').codigos[1].resultado, '=');
  const p = analizarPunto('*4Ad.6D-');
  assert.deepEqual(p.codigos.map((c) => [c.valido, c.resultado]), [[true, '+'], [true, '-']]); // defensa negativa: ataque +
});

test('quién gana el punto y quién sacaba', () => {
  const p = analizarPunto('24S.*21R#.*9C.*4A#');
  assert.equal(p.ganador, 'rival');
  assert.equal(p.saque, 'local');
  assert.equal(p.cierre, 3);
  const q = analizarPunto('*7S.10R+ 3C 9A.*4B=');
  assert.equal(q.ganador, 'local');
  assert.equal(q.saque, 'rival');
  assert.equal(analizarPunto('24S.*21R+ *p').ganador, 'rival');
});

test('tras un punto el siguiente código es del otro equipo', () => {
  assert.equal(estadoEscritura('26Ad.').equipo, 'rival');
  assert.equal(estadoEscritura('*26Ad.').equipo, 'local');
  assert.equal(estadoEscritura('*26Ad ').equipo, 'rival');
  assert.equal(estadoEscritura('').equipo, 'local');
  assert.equal(estadoEscritura('26A').fase, 'accion');
  assert.equal(estadoEscritura('*26Ad').fase, 'subtipo');
  assert.equal(estadoEscritura('*2').fase, 'dorsal');
  assert.deepEqual(trocearCodigos('1S . 2R').piezas.map((p) => p.separador), [null, '.']);
});

test('roles 5-1 desde el colocador y teclas de posición', () => {
  // colocador (1) en P1: P2 receptor, P3 central, P4 opuesto, P5 receptor, P6 central
  const lineup = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 };
  assert.deepEqual(rolesEnPista(lineup, 1), { 1: 'colocador', 2: 'receptor', 3: 'central', 4: 'opuesto', 5: 'receptor', 6: 'central' });
  const ctx = { lineup, colocador: 1, liberos: [12] };
  assert.equal(dorsalPorTecla(1, ctx), 1);   // colocador zaguero
  assert.equal(dorsalPorTecla(2, ctx), 4);   // opuesto delantero
  assert.equal(dorsalPorTecla(4, ctx), 2);   // receptor delantero
  assert.equal(dorsalPorTecla(6, ctx), 5);   // receptor zaguero
  assert.equal(dorsalPorTecla(5, ctx), 12);  // el líbero sustituye al central zaguero
  assert.equal(dorsalPorTecla(7, ctx), 12);
  // tras una rotación el de P2 pasa a P1
  assert.deepEqual(lineupTrasGiros(lineup, 1), { 1: 2, 2: 3, 3: 4, 4: 5, 5: 6, 6: 1 });
});

const acc = (id, equipo, tipo, resultado, pre, post, extra = {}) => ({
  id, equipo, set_numero: 1, tipo_accion: tipo, resultado, subtipo: '', rotacion: 1, rotacion_rival: 3, scouting_version: 2, dorsal: 5,
  marcador_pre_local: String(pre[0]), marcador_pre_rival: String(pre[1]), marcador_local: String(post[0]), marcador_rival: String(post[1]),
  equipo_al_saque: 'local', ...extra
});

test('vistaLocal deja solo nuestras acciones y el cierre del rival como punto', () => {
  const acciones = [
    acc(1, 'local', 'saque', '-', [0, 0], [0, 0], { punto_num: 1, saque_inicio: 'local' }),
    acc(2, 'rival', 'recepcion', '#', [0, 0], [0, 0], { punto_num: 1, saque_inicio: 'local' }),
    acc(3, 'rival', 'ataque', '#', [0, 0], [0, 1], { punto_num: 1, saque_inicio: 'local' })
  ];
  const v = vistaLocal(acciones);
  assert.deepEqual(v.map((a) => [a.tipo_accion, a.resultado]), [['saque', '-'], ['rival', '#']]);
  const r = vistaRival(acciones);
  assert.deepEqual(r.map((a) => [a.tipo_accion, a.marcador_local, a.rotacion]), [['recepcion', '0', 3], ['ataque', '1', 3]]);
  assert.equal(girosRivalEnSet(acciones), 1);
});

test('la otra cara de una jugada ya puntuada no es un marcador incoherente', async () => {
  const { validarDatosPista } = await import('../src/utils/data-validation-pista.js');
  const fila = (id, tipo, res, pre, post, extra = {}) => ({ id, set_numero: 1, punto_num: 12, scouting_version: 2, rotacion: 1, equipo_al_saque: 'local', dorsal: 18, tipo_accion: tipo, resultado: res,
    marcador_pre_local: String(pre[0]), marcador_pre_rival: String(pre[1]), marcador_local: String(post[0]), marcador_rival: String(post[1]), ...extra });
  // *21Ad/ (vista local: «error rival» que suma) y 18B#: mismo punto, mismo ganador
  const bien = [fila(1, 'rival', '=', [4, 7], [5, 7], { dorsal: 0, subtipo: 'Error Rival' }), fila(2, 'bloqueo', '#', [5, 7], [5, 7])];
  assert.equal(validarDatosPista(bien, [{ dorsal: 18 }]).issues.filter((i) => i.key.startsWith('marcador')).length, 0);
  // si la segunda acción da el punto al otro equipo sí es un error, y el texto dice cuál es
  const mal = [fila(1, 'rival', '=', [4, 7], [5, 7], { dorsal: 0, subtipo: 'Error Rival' }), fila(2, 'ataque', '=', [5, 7], [5, 7], { codigo: '18A=' })];
  const avisos = validarDatosPista(mal, [{ dorsal: 18 }]).issues.filter((i) => i.key.startsWith('marcador'));
  assert.equal(avisos.length, 1);
  assert.match(avisos[0].text, /Set 1 · 5-7 · #18 Ataque = \(18A=\)/);
});

test('tiempoCodigo: punto medio si se tarda hasta 3 s, si no el final menos medio segundo', () => {
  assert.equal(tiempoCodigo(100, 102), 101);
  assert.equal(tiempoCodigo(100, 103), 101.5);
  assert.equal(tiempoCodigo(100, 100), 100);
  assert.equal(tiempoCodigo(100, 105), 104.5);
  assert.equal(tiempoCodigo(100, 90), 89.5); // vídeo movido hacia atrás
  assert.equal(tiempoCodigo(0.2, 4), 3.5);
  assert.equal(tiempoCodigo(100, undefined), 100);
});

test('fueraDeCampo: solo los seis en pista y los líberos pueden tener estadísticas', () => {
  const enCampo = [1, 4, 7, 9, 12, 15];
  assert.equal(fueraDeCampo(7, enCampo, [5]), false);
  assert.equal(fueraDeCampo(5, enCampo, [5]), false); // líbero
  assert.equal(fueraDeCampo(3, enCampo, [5]), true);
  assert.equal(fueraDeCampo('3', ['1', '4', '7', '9', '12', '15']), true);
  assert.equal(fueraDeCampo(3, [], [5]), false); // sin alineación no se comprueba
  assert.equal(fueraDeCampo(0, enCampo), false); // acciones sin jugador (punto rival)
});

test('sin subtipo se usa el de por defecto de los ajustes', () => {
  const defecto = { saque: 'j', ataque: 'd' };
  const [s, r, a] = analizarPunto('24S.*21R+ *9A#', defecto).codigos;
  assert.deepEqual([s.subtipo, s.subKey, s.subtipoDefecto], ['Flotante salto', 'j', true]);
  assert.equal(r.subtipo, ''); // recepción sin subtipo por defecto
  assert.equal(a.subtipo, 'Diagonal');
  assert.equal(parsearCodigos('24Sr', defecto)[0].subtipo, 'Potente'); // el escrito manda
  assert.equal(parsearCodigos('24S', { saque: 'x' })[0].subtipo, ''); // tecla desconocida: sin subtipo
  assert.equal(parsearCodigos('24S')[0].subtipo, '');
});

test('DataVolley 4: compound codes saque-recepción, equipos (* y a), zonas y subzonas', () => {
  const dv = { sistema: 'datavolley' };
  const p1 = analizarPunto('a4SQ1.8#6', {}, dv);
  assert.equal(p1.saque, 'rival');
  assert.deepEqual(
    p1.codigos.map((c) => [c.equipo, c.dorsal, c.tipo, c.tempo, c.resultado, c.zonaOrigen, c.zonaDestino]),
    [['rival', 4, 'saque', 'Q', '-', 1, 6], ['local', 8, 'recepcion', 'Q', '#', 1, 6]]
  );

  const p2 = analizarPunto('12SM15C.8+', {}, dv);
  assert.equal(p2.saque, 'local');
  assert.deepEqual(
    p2.codigos.map((c) => [c.equipo, c.tipo, c.resultado, c.zonaOrigen, c.zonaDestino, c.subzonaDestino]),
    [['local', 'saque', '-', 1, 5, 'C'], ['rival', 'recepcion', '+', 1, 5, 'C']]
  );

  const p3 = analizarPunto('*19SM+~78A', {}, dv);
  assert.deepEqual([p3.codigos[0].equipo, p3.codigos[0].dorsal, p3.codigos[0].zonaOrigen, p3.codigos[0].zonaDestino, p3.codigos[0].subzonaDestino], ['local', 19, 7, 8, 'A']);
  assert.equal(etiquetaZona(p3.codigos[0]), 'Z7→Z8A');
});

test('DataVolley 4: combinaciones de ataque, llamadas K, ataque/defensa implícitos y conos', () => {
  const dv = { sistema: 'datavolley', colocadores: { local: 3 } };
  const p = analizarPunto('8R#6B K1 4V5#5AT', {}, dv);
  assert.equal(p.ganador, 'local');
  assert.deepEqual(
    p.codigos.map((c) => [c.dorsal, c.tipo, c.combinacion || c.llamada || '', c.zonaOrigen, c.zonaDestino, c.subzonaDestino, c.tipoGolpe || '']),
    [[8, 'recepcion', '', 0, 6, 'B', ''], [3, 'colocacion', 'K1', 0, 0, '', ''], [4, 'ataque', 'V5', 4, 5, 'A', 'T']]
  );
  assert.equal(formatearCodigoNormalizado(p.codigos[2]), '4V5#5AT');

  // Ataque implícito (sin letra A) y compound ataque -> defensa implícita
  const q = analizarPunto('6S! a8R! a4+46.5- a10X1#', {}, dv);
  assert.equal(q.ganador, 'rival');
  assert.deepEqual(q.codigos.map((c) => [c.equipo, c.tipo, c.resultado]), [
    ['local', 'saque', '!'],
    ['rival', 'recepcion', '!'],
    ['rival', 'ataque', '+'],
    ['local', 'defensa', '-'],
    ['rival', 'ataque', '#']
  ]);
  assert.equal(q.codigos[3].zonaDestino, 6);

  // S/ <-> R/ (overpass) y B/ (invasión de bloqueo)
  const ov = analizarPunto('12S/.8 3PR#', {}, dv);
  assert.deepEqual(ov.codigos.map((c) => [c.equipo, c.tipo, c.resultado]), [['local', 'saque', '/'], ['rival', 'recepcion', '/'], ['local', 'ataque', '#']]);
  const inv = analizarPunto('4V5.12B/', {}, dv);
  assert.equal(inv.ganador, 'local');
  assert.equal(inv.codigos[0].resultado, '#');

  // Conos de ataque en DataVolley (1-8)
  const conConos = analizarPunto('4V5#5', {}, { sistema: 'datavolley', direccionAtaque: 'conos' });
  assert.deepEqual([conConos.codigos[0].zonaOrigen, conConos.codigos[0].conoDestino, etiquetaZona(conConos.codigos[0])], [4, 5, 'Z4→C5']);
});

test('DataVolley 4 y VolleyStats: estadoEscritura y modo avanzado (solo un equipo)', () => {
  const dv = { sistema: 'datavolley' };
  assert.equal(estadoEscritura('12SM1.', dv).equipo, 'rival');
  assert.equal(estadoEscritura('12SM1.', dv).accionImplicita, 'recepcion');
  assert.equal(estadoEscritura('12SM1.8# ', dv).equipo, 'rival');
  assert.equal(estadoEscritura('12SM1.8#.', dv).equipo, 'local');
  assert.equal(estadoEscritura('a4SQ1.', dv).equipo, 'local');

  // Modo avanzado (1 equipo): rechaza códigos de jugadores rivales pero acepta punto rival (*p / ap)
  assert.equal(analizarPunto('10R#6B 4V5#5A', {}, { sistema: 'datavolley', modo: 'avanzado' }).ganador, 'local');
  assert.equal(analizarPunto('12SM-15 ap', {}, { sistema: 'datavolley', modo: 'avanzado' }).ganador, 'rival');
  assert.equal(parsearCodigos('a8R#', {}, { sistema: 'datavolley', modo: 'avanzado' })[0].valido, false);
  assert.equal(parsearCodigos('*21R#', {}, { sistema: 'volleystats', modo: 'avanzado' })[0].valido, false);
  assert.equal(analizarPunto('24Sj+15 *p', {}, { sistema: 'volleystats', modo: 'avanzado' }).ganador, 'rival');

  // Zonas en VolleyStats
  const vsZ = analizarPunto('24Sj1.*21R#5B *9Ad#46A');
  assert.deepEqual([vsZ.codigos[0].zonaOrigen, vsZ.codigos[0].zonaDestino, vsZ.codigos[0].subzonaDestino], [1, 5, 'B']);
  assert.deepEqual([vsZ.codigos[2].zonaOrigen, vsZ.codigos[2].zonaDestino, vsZ.codigos[2].subzonaDestino], [4, 6, 'A']);
});

test('DataVolley 4: una sola zona en ataque asigna zona de salida automática según rol y fila', () => {
  assert.equal(zonaOrigenAtaquePorRol('receptor', false), 4);
  assert.equal(zonaOrigenAtaquePorRol('receptor', true), 6);
  assert.equal(zonaOrigenAtaquePorRol('opuesto', false), 2);
  assert.equal(zonaOrigenAtaquePorRol('colocador', true), 1);
  assert.equal(zonaOrigenAtaquePorRol('central', false), 3);
  assert.equal(zonaOrigenAtaquePorRol('central', true), 5);

  const dv = {
    sistema: 'datavolley',
    origenesAtaque: {
      local: { 4: 4, 9: 6, 12: 2, 1: 1, 7: 3, 15: 5 }
    }
  };
  const atq = analizarPunto('4at5#', {}, dv).codigos[0];
  assert.deepEqual([atq.dorsal, atq.tipo, atq.tempo, atq.zonaOrigen, atq.zonaDestino, atq.resultado], [4, 'ataque', 'T', 4, 5, '#']);

  const zag = analizarPunto('9AH#1B', {}, dv).codigos[0];
  assert.deepEqual([zag.zonaOrigen, zag.zonaDestino, zag.subzonaDestino], [6, 1, 'B']);

  // Si se escriben las dos zonas explícitas, la escrita manda sobre el rol
  const explicito = analizarPunto('4AT25#', {}, dv).codigos[0];
  assert.deepEqual([explicito.zonaOrigen, explicito.zonaDestino], [2, 5]);

  // Sin zona destino no se inventa zona origen
  assert.equal(analizarPunto('4AT#', {}, dv).codigos[0].zonaOrigen, 0);
});

test('DataVolley 4: códigos completos reales con colocación, zona origen, llamada al central y subzonas de origen/destino', () => {
  const dv = { sistema: 'datavolley', colocadores: { local: 3, rival: 18 } };

  // Ejemplo 1 con colocador explícito: 77sq16a.12# a18eh3bk1f a23V54a7d.4D=
  const p1 = analizarPunto('77sq16a.12# a18eh3bk1f a23V54a7d.4D=', {}, dv);
  assert.equal(p1.avisos.length, 0);
  assert.equal(p1.saque, 'local');
  assert.equal(p1.ganador, 'rival');
  assert.equal(p1.codigos.every((c) => c.valido), true);
  assert.deepEqual(
    p1.codigos.map((c) => [c.equipo, c.dorsal, c.tipo, c.resultado, etiquetaZona(c)]),
    [
      ['local', 77, 'saque', '-', 'Z1→Z6A'],
      ['rival', 12, 'recepcion', '#', 'Z1→Z6A'],
      ['rival', 18, 'colocacion', '+', 'Z3B'],
      ['rival', 23, 'ataque', '#', 'Z4A→Z7D'],
      ['local', 4, 'defensa', '=', 'Z7D']
    ]
  );
  assert.equal(p1.codigos[2].llamada, 'K1');
  assert.equal(p1.codigos[2].destinoColocacion, 'F');
  assert.equal(p1.codigos[2].tempo, 'H');
  assert.equal(p1.codigos[3].combinacion, 'V5');
  assert.equal(p1.codigos[3].subzonaOrigen, 'A');
  assert.equal(p1.codigos[3].subzonaDestino, 'D');

  // Ejemplo 2 sin dorsal ni E del colocador (automático): 2S16A.6# 3BK1F a5V54A7D.9D=
  const p2 = analizarPunto('2S16A.6# 3BK1F a5V54A7D.9D=', {}, dv);
  assert.equal(p2.avisos.length, 0);
  assert.equal(p2.saque, 'local');
  assert.equal(p2.ganador, 'rival');
  assert.equal(p2.codigos.every((c) => c.valido), true);
  assert.deepEqual(
    p2.codigos.map((c) => [c.equipo, c.dorsal, c.tipo, c.resultado, etiquetaZona(c)]),
    [
      ['local', 2, 'saque', '-', 'Z1→Z6A'],
      ['rival', 6, 'recepcion', '#', 'Z1→Z6A'],
      ['rival', 18, 'colocacion', '+', 'Z3B'],
      ['rival', 5, 'ataque', '#', 'Z4A→Z7D'],
      ['local', 9, 'defensa', '=', 'Z7D']
    ]
  );
  assert.equal(p2.codigos[2].llamada, 'K1');
  assert.equal(p2.codigos[2].destinoColocacion, 'F');
});

test('DataVolley 4: todas las llamadas del colocador, combinaciones nuevas y personalización', () => {
  const dv = { sistema: 'datavolley', colocadores: { local: 3, rival: 18 } };
  for (const call of ['K1', 'K2', 'K7', 'KC', 'KM', 'KP', 'KE', 'K0', 'KN']) {
    const res = analizarPunto(`8R#6B 3B${call}F`, {}, dv);
    assert.equal(res.codigos[1].valido, true, `Llamada ${call} debe ser válida`);
    assert.equal(res.codigos[1].llamada, call);
    assert.equal(res.codigos[1].zonaOrigen, 3);
    assert.equal(res.codigos[1].subzonaOrigen, 'B');
  }
  for (const comb of ['XC', 'XB', 'XR', 'P2', 'CD', 'CF', 'CB', 'X0', 'X9', 'X4']) {
    const res = analizarPunto(`10${comb}#5A`, {}, dv);
    assert.equal(res.codigos[0].valido, true, `Combinación ${comb} debe ser válida`);
    assert.equal(res.codigos[0].combinacion, comb);
    assert.equal(res.codigos[0].tipo, 'ataque');
  }
  // Llamada y combinación personalizadas desde ajustes
  const custom = analizarPunto('8R#6B 2CKZ 10ZZ#5A', {}, {
    ...dv,
    llamadasColocador: { KZ: 'Jugada especial' },
    combinacionesAtaque: { ZZ: { codigo: 'ZZ', tempo: 'T', origen: 4, label: 'Especial (ZZ)' } }
  });
  assert.equal(custom.codigos[1].valido, true);
  assert.equal(custom.codigos[1].llamada, 'KZ');
  assert.equal(custom.codigos[2].valido, true);
  assert.equal(custom.codigos[2].combinacion, 'ZZ');
});

test('dos colocadores en pista no rompen las teclas de posición 1-6', () => {
  const lineupActual = { 1: 3, 2: 7, 3: 8, 4: 12, 5: 9, 6: 10 };
  const roster = [
    { dorsal: 3, posicion: 'Colocador' },
    { dorsal: 7, posicion: 'Receptor' },
    { dorsal: 8, posicion: 'Central' },
    { dorsal: 12, posicion: 'Colocador' },
    { dorsal: 9, posicion: 'Receptor' },
    { dorsal: 10, posicion: 'Central' }
  ];

  const sinElegir = resolverColocadorEnPista({ lineupActual, roster, colocadorActivo: null, rotacionActual: 1 });
  assert.equal(sinElegir.pos, 1);
  assert.equal(sinElegir.dorsal, 3);
  assert.equal(sinElegir.ambiguo, true);
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map((k) => dorsalPorTeclaLocal(k, { lineupActual, roster, colocadorActivo: null, rotacionActual: 1 })),
    [3, 12, 8, 7, 10, 9]
  );

  // si el nuevo colocador (#12 en P4) pasa a ser el colocador activo, se recalculan los roles desde P4
  const nuevoCol = resolverColocadorEnPista({ lineupActual, roster, colocadorActivo: 12, rotacionActual: 1 });
  assert.equal(nuevoCol.pos, 4);
  assert.equal(nuevoCol.dorsal, 12);
  assert.equal(nuevoCol.ambiguo, false);
  assert.equal(dorsalPorTeclaLocal(2, { lineupActual, roster, colocadorActivo: 12, rotacionActual: 1 }), 12);
  assert.equal(dorsalPorTeclaLocal(1, { lineupActual, roster, colocadorActivo: 12, rotacionActual: 1 }), 3);

  // con cero colocadores en pista también sigue funcionando usando rotacionActual
  const rosterSinCol = roster.map((j) => ({ ...j, posicion: 'Receptor' }));
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6].map((k) => dorsalPorTeclaLocal(k, { lineupActual, roster: rosterSinCol, colocadorActivo: null, rotacionActual: 1 })),
    [3, 12, 8, 7, 10, 9]
  );
});
