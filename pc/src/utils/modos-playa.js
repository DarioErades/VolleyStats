// Modo simple y modo avanzado de playa: qué se pregunta en cada acción y cómo se agrupan las
// acciones ya registradas. Sin DOM, para poder probarlo y reutilizarlo.
//
// En cada acción: `subtipo` dice qué se ha hecho («Pokey - Línea Corta», «Manos») y `detalle`
// cómo ha quedado («En sistema», «Buena»). Lo que no se detalla se guarda vacío.

export const MODOS = { simple: 'Simple', avanzado: 'Avanzado' };

// Cada golpe con sus direcciones. Una misma dirección conserva la misma tecla en todos los golpes.
export const GOLPES = [
    { label: 'Ataque', atajo: 'wizard-attack', direcciones: [['Línea', '1'], ['Diagonal', '2'], ['Medio', '3']] },
    { label: 'Toque', atajo: 'wizard-touch', direcciones: [['Línea Larga', '1'], ['Línea Corta', '2'], ['Rainbow', '3'], ['Diago Corta', '4']] },
    { label: 'Acelerada', atajo: 'wizard-accelerated', direcciones: [['Línea', '1'], ['Diago Larga', '3'], ['Diago Corta', '4'], ['Medio', '5']] },
    { label: 'Pokey', atajo: 'wizard-pokey', direcciones: [['Línea Larga', '1'], ['Línea Corta', '2'], ['Diago Larga', '3'], ['Diago Corta', '4']] }
];
const DIRECCIONES_DEFENSA = [['Línea', '1'], ['Diagonal', '2'], ['Medio', '3']];

const numerar = (opciones) => opciones.map((opcion, i) => ({ key: String(i + 1), ...opcion }));

const PUNTO = { label: 'Punto', resultado: 'punto' };
const ERROR = { label: 'Error', resultado: 'error' };
const SIGUE = { label: 'Sigue en juego', resultado: 'continuidad' };

const RESULTADOS_ATAQUE = {
    simple: numerar([PUNTO, ERROR, SIGUE, { label: 'Bloqueado (Punto Rival)', resultado: 'bloqueado' }]),
    avanzado: numerar([
        PUNTO, ERROR,
        { label: 'Continuidad (En sistema)', resultado: 'continuidad', detalle: 'En sistema' },
        { label: 'Continuidad (Fuera de sistema)', resultado: 'continuidad', detalle: 'Fuera de sistema' },
        { label: 'Bloqueado (Punto Rival)', resultado: 'bloqueado' },
        { label: 'Bloqueado (Sigue en juego)', resultado: 'continuidad', detalle: 'Bloqueado y sigue' }
    ])
};
const RESULTADOS_SAQUE = {
    simple: numerar([
        { label: 'Punto (Ace)', subtipo: 'Punto (Ace)', resultado: 'punto' },
        { label: 'Error', subtipo: 'Error', resultado: 'error' },
        { label: 'Sigue en juego', subtipo: 'Sigue en juego', resultado: 'continuidad' }
    ]),
    avanzado: numerar([
        { label: 'Punto (Ace)', subtipo: 'Punto (Ace)', resultado: 'punto' },
        { label: 'Error', subtipo: 'Error', resultado: 'error' },
        { label: 'En Sistema', subtipo: 'En Sistema', resultado: 'continuidad' },
        { label: 'Fuera de Sistema', subtipo: 'Fuera de Sistema', resultado: 'continuidad' }
    ])
};
const RESULTADOS_BLOQUEO = numerar([
    { label: 'Punto (Bloqueo)', subtipo: 'Punto (Bloqueo)', resultado: 'punto' },
    { label: 'Error', subtipo: 'Error', resultado: 'error' },
    { label: 'Continuidad', subtipo: 'Continuidad', resultado: 'continuidad' }
]);
const calidades = (nombres) => numerar(nombres.map(nombre => ({ label: nombre, detalle: nombre, resultado: nombre === 'Error' ? 'error' : 'continuidad' })));

// Cómo queda el balón. En la defensa y la colocación el resultado de la acción sale de aquí.
export const CALIDADES = {
    colocacion: calidades(['Buena', 'Mala', 'Error']),
    defensa: calidades(['Buena', 'Fuera de sistema', 'Error'])
};

const TIPOS_COLOCACION = ['Manos', 'Antebrazos', 'Salto'];

export const DETALLES = {
    ataque: RESULTADOS_ATAQUE.avanzado.filter(o => o.detalle).map(o => o.detalle),
    colocacion: CALIDADES.colocacion.map(o => o.detalle),
    defensa: CALIDADES.defensa.map(o => o.detalle)
};

const unir = (...partes) => partes.filter(Boolean).join(' - ');

const opcionesGolpe = () => GOLPES.map(({ label, atajo }) => ({ label, atajo, golpe: label }));
const opcionesDireccion = (direcciones, golpe) => direcciones.map(([label, key]) => ({ label, key, subtipo: unir(golpe, label) }));

// Paso siguiente del asistente según lo ya elegido. Una opción con `resultado` registra la acción;
// las demás llevan a otro paso. `saltar` es el paso al que se va sin detallar el actual.
export function pasoAsistente(tipo, modo, elegido = {}) {
    const avanzado = modo === 'avanzado';
    const resultado = (opciones) => ({ titulo: 'Resultado', opciones });

    if (tipo === 'saque') return resultado(RESULTADOS_SAQUE[modo]);
    if (tipo === 'bloqueo') return resultado(RESULTADOS_BLOQUEO);

    if (tipo === 'ataque') {
        if (elegido.subtipo) return resultado(RESULTADOS_ATAQUE[modo]);
        if (!avanzado) {
            return {
                titulo: 'Golpe y dirección',
                opciones: numerar(['Ataque', 'Toque'].flatMap(golpe => ['Línea', 'Diagonal'].map(direccion => ({
                    label: `${golpe} ${direccion.toLowerCase()}`, subtipo: unir(golpe, direccion)
                }))))
            };
        }
        if (elegido.golpe === 'Lucha') return resultado(numerar([PUNTO, ERROR, SIGUE]).map(o => ({ ...o, subtipo: 'Lucha' })));
        if (elegido.golpe) {
            return { titulo: 'Dirección', opciones: opcionesDireccion(GOLPES.find(g => g.label === elegido.golpe).direcciones, elegido.golpe) };
        }
        return {
            titulo: 'Tipo de golpe',
            opciones: [
                ...opcionesGolpe(),
                { label: 'Rejuego', atajo: 'wizard-replay', subtipo: 'Rejuego', resultado: 'continuidad' },
                { label: 'Lucha', atajo: 'wizard-fight', golpe: 'Lucha' }
            ]
        };
    }

    if (tipo === 'colocacion') {
        if (!avanzado || elegido.subtipo || elegido.saltado) return { titulo: 'Cómo queda', opciones: CALIDADES.colocacion };
        return {
            titulo: 'Con qué se coloca',
            opciones: TIPOS_COLOCACION.map((label, i) => ({ label, atajo: `subtype-colocacion-${i}`, subtipo: label })),
            saltar: true
        };
    }

    if (tipo === 'defensa') {
        if (!avanzado || elegido.subtipo || elegido.saltado) return { titulo: 'Cómo queda', opciones: CALIDADES.defensa };
        if (elegido.golpe) return { titulo: 'Hacia dónde iba', opciones: opcionesDireccion(DIRECCIONES_DEFENSA, elegido.golpe) };
        return { titulo: 'Qué golpe se defiende', opciones: opcionesGolpe(), saltar: true };
    }
    return null;
}

// Todos los subtipos que se pueden elegir al editar una acción
export function subtiposEditables(tipo) {
    if (tipo === 'ataque') {
        const avanzados = GOLPES.flatMap(g => g.direcciones.map(([d]) => unir(g.label, d)));
        const simples = pasoAsistente('ataque', 'simple').opciones.map(o => o.subtipo);
        return [...new Set([...avanzados, ...simples, 'Rejuego', 'Lucha'])];
    }
    if (tipo === 'defensa') return GOLPES.flatMap(g => DIRECCIONES_DEFENSA.map(([d]) => unir(g.label, d)));
    if (tipo === 'colocacion') return TIPOS_COLOCACION;
    if (tipo === 'saque') return [...new Set([...RESULTADOS_SAQUE.avanzado, ...RESULTADOS_SAQUE.simple].map(o => o.subtipo))];
    if (tipo === 'bloqueo') return RESULTADOS_BLOQUEO.map(o => o.subtipo);
    return null;
}

// ---- lectura de las acciones ya registradas ----

const SEGUNDO_TOQUE = ' (2º Toque)';

// «Toque - Diago Larga (2º Toque)» -> { golpe, direccion, segundo }, con los nombres de ahora
export function leerGolpe(subtipo) {
    const texto = String(subtipo || '');
    const segundo = texto.endsWith(SEGUNDO_TOQUE);
    const [golpe, direccion = ''] = (segundo ? texto.slice(0, -SEGUNDO_TOQUE.length) : texto).split(' - ');
    let dir = direccion === 'Centro / Medio' ? 'Medio' : direccion;
    if (golpe === 'Toque' && dir === 'Diago Larga') dir = 'Rainbow';
    if (golpe === 'Acelerada' && ['Línea Larga', 'Línea Corta'].includes(dir)) dir = 'Línea';
    return { golpe, direccion: dir, segundo };
}

const GOLPES_DE_TOQUE = ['Toque', 'Acelerada', 'Pokey'];

function direccionSimple(direccion) {
    if (direccion.startsWith('Línea')) return 'Línea';
    if (direccion.startsWith('Diago') || direccion === 'Rainbow') return 'Diagonal';
    return direccion;
}

// En el modo simple «Toque» incluye aceleradas y pokeys, y no distingue larga de corta
const esToqueSimple = ({ golpe, direccion }) => golpe === 'Toque' && ['Línea', 'Diagonal'].includes(direccion);

function subtipoPara(accion, modo) {
    const { subtipo } = accion;
    if (!subtipo) return subtipo;
    if (accion.tipo_accion === 'recepcion') return subtipo === 'Mala (1)' ? 'Fuera de sistema (1)' : subtipo;
    if (accion.tipo_accion === 'saque') return modo === 'simple' && ['En Sistema', 'Fuera de Sistema'].includes(subtipo) ? 'Sigue en juego' : subtipo;
    if (accion.tipo_accion !== 'ataque') return subtipo;

    const leido = leerGolpe(subtipo);
    if (modo === 'simple') {
        return unir(GOLPES_DE_TOQUE.includes(leido.golpe) ? 'Toque' : leido.golpe, direccionSimple(leido.direccion));
    }
    const golpe = esToqueSimple(leido) ? 'Toque sin detallar' : leido.golpe;
    return unir(golpe, leido.direccion) + (leido.segundo ? SEGUNDO_TOQUE : '');
}

// Copia de las acciones con los nombres con los que se cuentan en cada modo. No toca lo guardado.
export function prepararAcciones(acciones, modo = 'avanzado') {
    return acciones.map(accion => ({ ...accion, subtipo: subtipoPara(accion, modo) }));
}

const nuevaCuenta = () => ({ total: 0, puntos: 0, errores: 0, bloqueados: 0, enSistema: 0, fueraSistema: 0, bloqueadoSigue: 0 });

function contarAtaque(cuenta, { resultado, detalle }) {
    cuenta.total++;
    if (resultado === 'punto') cuenta.puntos++;
    else if (resultado === 'error') cuenta.errores++;
    else if (resultado === 'bloqueado') cuenta.bloqueados++;
    else if (detalle === 'En sistema') cuenta.enSistema++;
    else if (detalle === 'Fuera de sistema') cuenta.fueraSistema++;
    else if (detalle === 'Bloqueado y sigue') cuenta.bloqueadoSigue++;
}

export const porcentaje = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : 0);
// Los bloqueados cuentan en el total, pero no restan
export const eficacia = ({ puntos, errores, total }) => porcentaje(puntos - errores, total);

const ordenar = (nombres, orden) => nombres.sort((a, b) => (orden.indexOf(a) + 1 || 99) - (orden.indexOf(b) + 1 || 99));
const ORDEN_GOLPES = ['Ataque', 'Toque', 'Acelerada', 'Pokey', 'Toque sin detallar', 'Rejuego', 'Lucha'];
const ORDEN_DIRECCIONES = ['Línea', 'Línea Larga', 'Línea Corta', 'Medio', 'Diagonal', 'Diago Larga', 'Rainbow', 'Diago Corta'];

// Ataques (ya preparados) agrupados por golpe, por dirección y por la combinación de ambos.
export function resumenGolpes(ataques) {
    const golpes = {};
    const direcciones = {};
    ataques.forEach(ataque => {
        const { golpe, direccion } = leerGolpe(ataque.subtipo);
        const grupo = golpes[golpe || 'Sin detallar'] ||= { ...nuevaCuenta(), direcciones: {} };
        contarAtaque(grupo, ataque);
        if (!direccion) return;
        contarAtaque(grupo.direcciones[direccion] ||= nuevaCuenta(), ataque);
        contarAtaque(direcciones[direccionSimple(direccion)] ||= nuevaCuenta(), ataque);
    });
    return {
        golpes: ordenar(Object.keys(golpes), ORDEN_GOLPES).map(nombre => ({
            nombre, ...golpes[nombre],
            direcciones: ordenar(Object.keys(golpes[nombre].direcciones), ORDEN_DIRECCIONES).map(d => ({ nombre: d, ...golpes[nombre].direcciones[d] }))
        })),
        direcciones: ordenar(Object.keys(direcciones), ORDEN_DIRECCIONES).map(nombre => ({ nombre, ...direcciones[nombre] }))
    };
}

// Defensas o colocaciones contadas por cómo quedan. Las antiguas no lo tienen anotado y no entran:
// sus notas del 1 al 10 van aparte (defensaPromedio).
export function resumenCalidad(acciones, tipo) {
    const cuenta = () => ({ total: 0, buenas: 0, regulares: 0, errores: 0 });
    const sumar = (c, { detalle }) => {
        c.total++;
        if (detalle === 'Buena') c.buenas++;
        else if (detalle === 'Error') c.errores++;
        else c.regulares++;
    };
    const total = cuenta();
    const grupos = {};
    const direcciones = {};
    acciones.filter(a => a.tipo_accion === tipo && DETALLES[tipo].includes(a.detalle)).forEach(a => {
        sumar(total, a);
        const [grupo, direccion] = String(a.subtipo || '').split(' - ');
        sumar(grupos[grupo || 'Sin detallar'] ||= cuenta(), a);
        if (direccion) sumar(direcciones[direccion] ||= cuenta(), a);
    });
    const lista = (obj, orden) => ordenar(Object.keys(obj), orden).map(nombre => ({ nombre, ...obj[nombre] }));
    return { ...total, grupos: lista(grupos, [...ORDEN_GOLPES, ...TIPOS_COLOCACION]), direcciones: lista(direcciones, ORDEN_DIRECCIONES) };
}
