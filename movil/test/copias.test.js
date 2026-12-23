import test from 'node:test';
import assert from 'node:assert/strict';
import iniciar from 'sql.js';
import { fusionarCopia } from '../src/copias.js';

const SQL = await iniciar();

function bd({ detalle = true } = {}) {
    const b = new SQL.Database();
    b.run(`CREATE TABLE carpetas (id INTEGER PRIMARY KEY, nombre TEXT);
        CREATE TABLE jugadores (id INTEGER PRIMARY KEY, nombre TEXT, apellidos TEXT);
        CREATE TABLE partidos (id INTEGER PRIMARY KEY, fecha TEXT, jugador1_nombre TEXT, jugador2_nombre TEXT, carpeta_id INTEGER, created_at TEXT);
        CREATE TABLE acciones (id INTEGER PRIMARY KEY, partido_id INTEGER, jugador_nombre TEXT, tipo_accion TEXT${detalle ? ", detalle TEXT DEFAULT ''" : ''});`);
    return b;
}
const partido = (b, id, creado, carpeta = null) => b.run('INSERT INTO partidos VALUES (?, ?, ?, ?, ?, ?)', [id, '2026-12-20', 'Ana', 'Bea', carpeta, creado]);
const valores = (b, sql) => b.exec(sql)[0]?.values ?? [];

test('añade los partidos nuevos con sus acciones y carpeta, sin duplicar', () => {
    const pc = bd({ detalle: false });
    pc.run("INSERT INTO carpetas VALUES (7, 'Torneo'); INSERT INTO jugadores VALUES (1, 'Ana', 'Gil')");
    partido(pc, 1, 'a', 7);
    partido(pc, 2, 'b');
    pc.run("INSERT INTO acciones VALUES (1, 1, 'Ana', 'saque'), (2, 2, 'Bea', 'ataque'), (3, 1, 'Bea', 'defensa')");

    const movil = bd();
    partido(movil, 1, 'del móvil');
    movil.run("INSERT INTO carpetas VALUES (1, 'Otra')");

    assert.deepEqual(fusionarCopia(movil, pc), { nuevos: 2, repetidos: 0 });
    assert.deepEqual(valores(movil, `SELECT p.created_at, c.nombre, a.tipo_accion FROM partidos p
        LEFT JOIN carpetas c ON c.id = p.carpeta_id LEFT JOIN acciones a ON a.partido_id = p.id ORDER BY p.id, a.id`),
    [['del móvil', null, null], ['a', 'Torneo', 'saque'], ['a', 'Torneo', 'defensa'], ['b', null, 'ataque']]);

    assert.deepEqual(fusionarCopia(movil, pc), { nuevos: 0, repetidos: 2 });
    assert.equal(valores(movil, 'SELECT COUNT(*) FROM acciones')[0][0], 3);
    assert.equal(valores(movil, 'SELECT COUNT(*) FROM jugadores')[0][0], 1);
});

test('rechaza un archivo que no es una copia de playa y no cambia nada', () => {
    const movil = bd();
    partido(movil, 1, 'a');
    assert.throws(() => fusionarCopia(movil, new SQL.Database()), /no es una copia/);
    assert.equal(valores(movil, 'SELECT COUNT(*) FROM partidos')[0][0], 1);
});
