import test from 'node:test';
import assert from 'node:assert/strict';
import { decodificarDVW, esContenidoDVW, parsearDVW } from '../src/utils/dvw-import.js';
import {
  FORMATO_PARTIDO_PISTA,
  esPartidoPistaExportado,
  importarPartidoPista,
  resumenMarcadorPista
} from '../src/utils/partido-transfer.js';
import { resumirRallies, vistaLocal, vistaRival } from '../src/utils/rallies-pista.js';
import { calcularStatsPista } from '../src/utils/stats-calculator-pista.js';

const DVW_EJEMPLO = `[3DATAVOLLEYSCOUT]
FILEFORMAT: 2.0
[3MATCH]
12/28/2012;20.00.00;2012/2013;Copa Liga;Semifinal;;1;PM06;1;1;Z;0;
[3TEAMS]
67;ACH Volley;2;;;16711680;
71;Maribor;0;;;16744448;
[3COMMENTS]
no comments
[3SET]
True;8-4;16-7;21-10;25-20;20;
True;8-5;16-13;21-15;25-18;22;
True;;;;;;
[3PLAYERS-H]
0;1;1;6;5;;;;96;Flajs;Andrej;;C;2;False;96;;
0;6;2;5;4;;;;703;Sidibe;Mory;;;3;False;703;;
0;8;3;3;2;;;;142;Klobucar;Jan;;;2;False;142;;
0;10;4;4;3;;;;704;Petrovic;Borislav;;;4;False;704;;
0;13;5;*;*;;;;146;Fabjan;Ales;;L;1;False;146;;
0;15;6;2;1;;;;706;Moreno;Carlos;;;5;False;706;;
0;16;7;1;6;;;;147;Vidic;Matej;;;4;False;147;;
[3PLAYERS-V]
1;1;8;3;4;;;;170;Smitran;Dalibor;;;4;False;170;;
1;4;9;6;1;;;;248;Mlakar;Uros;;;4;False;248;;
1;5;10;1;2;;;;237;Zitnik;Iztok;;C;5;False;237;;
1;7;11;2;3;;;;246;Mikl;Aljaz;;;2;False;246;;
1;8;12;5;6;;;;259;Plesec;Vasja;;;2;False;259;;
1;12;13;*;*;;;;263;Skorc;Sebastijan;;L;1;False;263;;
1;14;14;4;5;;;;203;Mihajlovic;Matej;;;3;False;203;;
[3ATTACKCOMBINATION]
X5;4;T;;Rápida 4;
[3SETTERCALL]
K1;;Corto delante;
[3SCOUT]
*P15>LUp;;;;;;;;1;2;1;;;;16;15;8;10;6;1;5;7;1;14;8;4;
a05SM+;;;;;;;20.10.42;1;2;1;;100;;16;15;8;10;6;1;5;7;1;14;8;4;
*08RM-;;;;;;;20.10.42;1;2;1;;101;;16;15;8;10;6;1;5;7;1;14;8;4;
*15EM#K1;;;;;;;20.10.44;1;2;1;;102;;16;15;8;10;6;1;5;7;1;14;8;4;
*06AT#X5~45BH;;;;;;;20.10.46;1;2;1;;104;;16;15;8;10;6;1;5;7;1;14;8;4;
a$$&H=;;;;;;;20.10.46;1;2;1;;104;;16;15;8;10;6;1;5;7;1;14;8;4;
*p01:00;;;;;;;20.10.47;1;2;1;;105;;16;15;8;10;6;1;5;7;1;14;8;4;
*z1;;;;;;;20.10.47;1;1;1;;105;;15;8;10;6;1;16;5;7;1;14;8;4;
*15SM#;;;;;;;20.11.00;1;1;1;;120;;15;8;10;6;1;16;5;7;1;14;8;4;
a08RM=;;;;;;;20.11.00;1;1;1;;120;;15;8;10;6;1;16;5;7;1;14;8;4;
*p02:00;;;;;;;20.11.01;1;1;1;;121;;15;8;10;6;1;16;5;7;1;14;8;4;
*15SM!;;;;;;;20.11.10;1;1;1;;130;;15;8;10;6;1;16;5;7;1;14;8;4;
a08RM+;;;;;;;20.11.10;1;1;1;;130;;15;8;10;6;1;16;5;7;1;14;8;4;
a14AQ/;;;;;;;20.11.15;1;1;1;;135;;15;8;10;6;1;16;5;7;1;14;8;4;
*16BQ#;;;;;;;20.11.15;1;1;1;;135;;15;8;10;6;1;16;5;7;1;14;8;4;
*p03:00;;;;;;;20.11.16;1;1;1;;136;;15;8;10;6;1;16;5;7;1;14;8;4;
aT;;;;;;;20.11.20;1;1;1;;140;;15;8;10;6;1;16;5;7;1;14;8;4;
ac08:07;;;;;;;20.11.25;1;1;1;;145;;15;8;10;6;1;16;5;7;1;14;7;4;
*15SM=;;;;;;;20.11.30;1;1;1;;150;;15;8;10;6;1;16;5;7;1;14;7;4;
a$$&H#;;;;;;;20.11.30;1;1;1;;150;;15;8;10;6;1;16;5;7;1;14;7;4;
ap03:01;;;;;;;20.11.31;1;1;1;;151;;15;8;10;6;1;16;5;7;1;14;7;4;
a$$&H=;;;;;;;20.11.40;1;1;6;;160;;15;8;10;6;1;16;7;1;14;7;4;5;
*p04:01;;;;;;;20.11.41;1;1;6;;161;;15;8;10;6;1;16;7;1;14;7;4;5;
**1set;;;;;;;20.11.50;2;1;6;;170;;;;;;;;;;;;;;
`;

function crearDbMemoria() {
  const tablas = {
    equipos_pista: [],
    jugadores_pista: [],
    partidos_pista: [],
    roster_partido: [],
    acciones_pista: []
  };
  const seq = Object.fromEntries(Object.keys(tablas).map((k) => [k, 0]));
  const insertar = (tabla, fila) => {
    const id = ++seq[tabla];
    tablas[tabla].push({ id, ...fila });
    return { lastInsertRowid: id };
  };
  return {
    tablas,
    prepare(sql) {
      const q = sql.replace(/\s+/g, ' ').trim();
      return {
        run(arg) {
          const ins = q.match(/^INSERT INTO (\w+)\s*\(([^)]+)\)/i);
          if (!ins) throw new Error(`SQL no soportado: ${q}`);
          const cols = ins[2].split(',').map((c) => c.trim());
          const fila = {};
          cols.forEach((c) => { fila[c] = c in arg ? arg[c] : null; });
          return insertar(ins[1], fila);
        },
        get(id) {
          const m = q.match(/^SELECT \* FROM (\w+) WHERE id = \?/i);
          return m ? tablas[m[1]].find((r) => r.id === id) : null;
        },
        all(id) {
          const m = q.match(/^SELECT .+ FROM (\w+) WHERE (\w+) = \?/i);
          return m ? tablas[m[1]].filter((r) => r[m[2]] === id).map((r) => ({ ...r })) : [];
        }
      };
    }
  };
}

test('detecta y decodifica contenido DVW limpiando bytes nulos', () => {
  const buf = Buffer.concat([Buffer.from(DVW_EJEMPLO, 'utf-8'), Buffer.from([0, 0])]);
  const texto = decodificarDVW(buf);
  assert.equal(esContenidoDVW(texto), true);
  assert.equal(esContenidoDVW('{"format":"otro"}'), false);
  assert.equal(texto.includes('\0'), false);
});

test('parsea un archivo DVW completo con equipos, rotaciones, zonas, cambios y marcador exacto', () => {
  const payload = parsearDVW(DVW_EJEMPLO);

  assert.equal(payload.format, FORMATO_PARTIDO_PISTA);
  assert.equal(esPartidoPistaExportado(payload), true);
  assert.equal(payload.partido.fecha, '2012-12-28');
  assert.equal(payload.partido.torneo, 'Copa Liga');
  assert.equal(payload.partido.fase, 'Semifinal');
  assert.equal(payload.partido.equipo_nombre, 'ACH Volley');
  assert.equal(payload.partido.rival_nombre, 'Maribor');
  assert.equal(payload.partido.modo_scouting, 'complejo');
  assert.equal(payload.partido.resultado, '1-0');
  assert.equal(payload.partido.resultado_parciales, '4-1');
  assert.equal(payload.partido.finalizado, 1);

  assert.equal(payload.roster.length, 7);
  assert.equal(payload.roster.find((j) => j.dorsal === 13).es_libero, 1);
  assert.equal(payload.roster.find((j) => j.dorsal === 15).posicion, 'Colocador');

  const rotLocal = JSON.parse(payload.partido.rotaciones_iniciales);
  assert.deepEqual(rotLocal['1'], { '1': 16, '2': 15, '3': 8, '4': 10, '5': 6, '6': 1 });

  const ataque = payload.acciones.find((a) => a.tipo_accion === 'ataque' && a.dorsal === 6);
  assert.equal(ataque.zona_origen, 4);
  assert.equal(ataque.zona_destino, 5);
  assert.equal(ataque.subzona_destino, 'B');
  assert.equal(ataque.video_timestamp, 104);
  assert.match(ataque.subtipo, /Rápida 4 \(X5\)/);
  assert.match(ataque.subtipo, /Fuerte/);

  const colocacion = payload.acciones.find((a) => a.tipo_accion === 'colocacion' && a.dorsal === 15);
  assert.match(colocacion.subtipo, /K1/);

  assert.equal(payload.acciones.some((a) => a.tipo_accion === 'tiempo_muerto'), true);
  assert.equal(payload.acciones.some((a) => a.tipo_accion === 'cambio' && a.dorsal === 7), true);
  assert.equal(payload.acciones.some((a) => a.tipo_accion === 'fin_set' && a.resultado === 'local'), true);

  const resumen = resumenMarcadorPista(payload.partido, payload.acciones);
  assert.equal(resumen.sets_local, 1);
  assert.equal(resumen.sets_rival, 0);
  assert.deepEqual(resumen.parciales, ['4-1']);
});

test('los puntos del DVW cuadran exactamente para local y rival sin duplicar bloqueos ni aces', () => {
  const payload = parsearDVW(DVW_EJEMPLO);
  const vLocal = vistaLocal(payload.acciones);
  const vRival = vistaRival(payload.acciones);

  assert.equal(resumirRallies(vLocal).length, 5);
  assert.equal(resumirRallies(vRival).length, 5);

  const statsLocal = calcularStatsPista(vLocal, payload.roster);
  const statsRival = calcularStatsPista(vRival, JSON.parse(payload.partido.rival_roster));

  assert.deepEqual(statsLocal.totalEquipo.puntos, {
    saque: 1, ataque: 1, bloqueo: 1, errorAdversario: 1, total: 4
  });
  assert.deepEqual(statsRival.totalEquipo.puntos, {
    saque: 0, ataque: 0, bloqueo: 0, errorAdversario: 1, total: 1
  });
});

test('importarPartidoPista inserta en BD el payload generado por parsearDVW', () => {
  const db = crearDbMemoria();
  const payload = parsearDVW(DVW_EJEMPLO);
  const res = importarPartidoPista(db, payload);

  assert.ok(res.partidoId > 0);
  assert.equal(res.finalizado, true);
  assert.equal(db.tablas.partidos_pista.length, 1);
  assert.equal(db.tablas.roster_partido.length, 7);
  assert.equal(db.tablas.acciones_pista.length, payload.acciones.length);
  assert.deepEqual(res.estadoScouting.liberos, { activo: 13, recepcion: 13, defensa: 13 });
  assert.deepEqual(res.estadoScouting.saquesIniciales, { 1: 'rival' });
});

test('rechaza archivos que no son DVW válidos', () => {
  assert.throws(() => parsearDVW('hola mundo'), /DataVolley/);
});
