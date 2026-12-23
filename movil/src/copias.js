// Pasar partidos entre dispositivos con la copia de seguridad (.db) de la app del PC.

const comoFilas = (resultado) => (resultado.length
    ? resultado[0].values.map(valores => Object.fromEntries(resultado[0].columns.map((c, i) => [c, valores[i]])))
    : []);

const columnas = (bd, tabla) => comoFilas(bd.exec(`PRAGMA table_info(${tabla})`)).map(c => c.name);
const filas = (bd, tabla) => (columnas(bd, tabla).length ? comoFilas(bd.exec(`SELECT * FROM ${tabla} ORDER BY id`)) : []);

// El mismo partido en dos dispositivos: se creó a la misma hora y con los mismos nombres
const huella = (p) => JSON.stringify([p.created_at, p.fecha, p.jugador1_nombre, p.jugador2_nombre]);
const nombreCompleto = (j) => `${j.nombre} ${j.apellidos || ''}`.trim().toLowerCase();

// Añade a `destino` los partidos de `origen` que no tenga, con sus acciones, carpetas y jugadores.
// Los que ya están no se tocan. `destino` y `origen` son bases de datos de sql.js.
export function fusionarCopia(destino, origen) {
    const tiene = columnas(origen, 'partidos');
    if (!tiene.includes('jugador1_nombre') || !columnas(origen, 'acciones').includes('jugador_nombre')) {
        throw new Error('Este archivo no es una copia de vóley playa de VolleyStats');
    }

    const insertar = (tabla, fila) => {
        const comunes = columnas(destino, tabla).filter(c => c !== 'id' && c in fila);
        destino.run(`INSERT INTO ${tabla} (${comunes.join(', ')}) VALUES (${comunes.map(() => '?').join(', ')})`, comunes.map(c => fila[c]));
        return destino.exec('SELECT last_insert_rowid()')[0].values[0][0];
    };

    destino.run('BEGIN');
    try {
        const yaEstan = new Set(filas(destino, 'partidos').map(huella));
        const nuevos = filas(origen, 'partidos').filter(p => !yaEstan.has(huella(p)));
        const acciones = agrupar(filas(origen, 'acciones'));

        const propias = new Map(filas(destino, 'carpetas').map(c => [c.nombre, c.id]));
        const carpetas = new Map(filas(origen, 'carpetas').map(c => [c.id, c]));
        const carpetaDe = (id) => {
            const carpeta = carpetas.get(id);
            if (!carpeta) return null;
            if (!propias.has(carpeta.nombre)) propias.set(carpeta.nombre, insertar('carpetas', carpeta));
            return propias.get(carpeta.nombre);
        };

        nuevos.forEach((partido) => {
            const id = insertar('partidos', { ...partido, carpeta_id: carpetaDe(partido.carpeta_id) });
            (acciones.get(partido.id) || []).forEach(accion => insertar('acciones', { ...accion, partido_id: id }));
        });

        const conocidos = new Set(filas(destino, 'jugadores').map(nombreCompleto));
        filas(origen, 'jugadores').filter(j => !conocidos.has(nombreCompleto(j))).forEach(j => insertar('jugadores', j));
        destino.run('COMMIT');
        return { nuevos: nuevos.length, repetidos: filas(origen, 'partidos').length - nuevos.length };
    } catch (error) {
        destino.run('ROLLBACK');
        throw error;
    }
}

function agrupar(acciones) {
    const grupos = new Map();
    acciones.forEach((a) => {
        if (!grupos.has(a.partido_id)) grupos.set(a.partido_id, []);
        grupos.get(a.partido_id).push(a);
    });
    return grupos;
}
