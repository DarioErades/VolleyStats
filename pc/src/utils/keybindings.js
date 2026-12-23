// Atajos configurables. Se guardan por modalidad para que playa y pista no se interfieran.
import { getPrefs, savePrefs } from './theme.js';
import { TIPOS_ACCION, SUBTIPOS } from './constants.js';
import { TIPOS_ACCION_PISTA, SUBTIPOS_PISTA } from './constants-pista.js';
import { TECLAS_ANTIGUAS } from './codigos-pista.js';

const COMMON_PLAYA = [
    ['whistle-previous', 'Silbato anterior', 'MouseBack'], ['whistle-next', 'Siguiente silbato', 'MouseForward'],
    ['player-1', 'Jugador 1', '1'], ['player-2', 'Jugador 2', '2'],
    ['result-point', 'Resultado: punto', 'Enter'], ['result-error', 'Resultado: error', 'Backspace'],
    ['result-blocked', 'Resultado: bloqueado', '7'], ['result-positive', 'Resultado: positiva', '+'],
    ['result-negative', 'Resultado: negativa', '!'], ['undo', 'Deshacer última acción', 'z'],
    ['video-play', 'Vídeo: reproducir / pausar', ' '], ['video-forward', 'Vídeo: avanzar', 'ArrowRight'],
    ['video-backward', 'Vídeo: retroceder', 'ArrowLeft'],
    ['video-fullscreen', 'Vídeo: pantalla completa', 'f'], ['video-speed-3x', 'Vídeo: 3× mientras se mantiene', 'p']
];
const ESPECIALES_PLAYA = [
    ['open-settings', 'Abrir ajustes', ''],
    ['video-frame-forward', 'Vídeo: avanzar fotograma', ''],
    ['video-slower', 'Vídeo: bajar velocidad', ''],
    ['video-faster', 'Vídeo: subir velocidad', ''],
    ['video-reverse', 'Vídeo: reversa', '']
];
const WIZARD_PLAYA = [
    ['wizard-attack', 'Asistente de ataque: ataque', 'a'], ['wizard-touch', 'Asistente de ataque: toque', 't'],
    ['wizard-accelerated', 'Asistente de ataque: acelerada', 'q'], ['wizard-pokey', 'Asistente de ataque: pokey', 'k'],
    ['wizard-replay', 'Asistente de ataque: rejuego', 'r'],
    ['wizard-fight', 'Asistente de ataque: lucha', 'l'],
    ['wizard-serve-float', 'Asistente de saque: flotante', 'f'], ['wizard-serve-spin', 'Asistente de saque: rosca', 'r']
];

const COMMON_PISTA = [
    ['whistle-previous', 'Silbato anterior', 'MouseBack'], ['whistle-next', 'Siguiente silbato', 'MouseForward'],
    ['result-point', 'Resultado: punto (#)', 'Enter'], ['result-error', 'Resultado: error (=)', '='],
    ['result-blocked', 'Resultado: barra (/)', '/'],
    ['result-positive', 'Resultado: positiva (+)', '+'], ['result-negative', 'Resultado: exclamativa (!)', '!'], ['result-poor', 'Resultado: negativa (-)', '-'], ['undo', 'Deshacer última acción', 'z'],
    ['video-play', 'Vídeo: reproducir / pausar', ' '], ['video-forward', 'Vídeo: avanzar', 'ArrowRight'],
    ['video-backward', 'Vídeo: retroceder', 'ArrowLeft'], ['timeout', 'Registrar tiempo muerto', 't'],
    ['video-speed-3x', 'Vídeo: 3× mientras se mantiene', 'p']
];
const ESPECIALES_PISTA = [
    ['open-settings', 'Abrir ajustes', '']
];
const SUBTIPOS_ESPECIALES = {
    pista: new Set(['defensa', 'recepcion', 'colocacion', 'bloqueo', 'error_general']),
    playa: new Set(['saque', 'colocacion', 'ataque', 'bloqueo'])
};

// Solo en el modo complejo: Shift solo (sin otra tecla) escribe el resultado #.
// Las flechas ← y → quedan libres para mover el cursor dentro del código.
const COMPLEJO_PISTA = [
    ['complex-perfect', 'Resultado # (doble positiva / punto)', 'Shift'],
    ['complex-positive', 'Resultado + (positiva)', '+'],
    ['complex-exclamative', 'Resultado ! (exclamativa)', '!'],
    ['complex-negative', 'Resultado - (negativa)', '-'],
    ['complex-slash', 'Resultado / (barra / vendida)', '/'],
    ['complex-error', 'Resultado = (error)', "'"],
    ['complex-rival', 'Cambiar el código en curso al otro equipo (* / a)', 'º'],
    ['complex-video-play', 'Vídeo: reproducir / pausar', 'Tab'],
    ['complex-video-backward', 'Vídeo: retroceder (modo códigos)', 'ArrowDown'],
    ['complex-video-forward', 'Vídeo: avanzar (modo códigos)', 'ArrowUp']
];

function definitions(mode) {
    const types = mode === 'pista' ? TIPOS_ACCION_PISTA : TIPOS_ACCION;
    const subtypes = mode === 'pista' ? SUBTIPOS_PISTA : SUBTIPOS;
    const common = mode === 'pista' ? COMMON_PISTA : COMMON_PLAYA;
    const especialesTipo = SUBTIPOS_ESPECIALES[mode] || new Set();
    const actions = Object.entries(types)
        .filter(([id]) => !['cambio', 'tiempo_muerto'].includes(id))
        .map(([id, value]) => [`action-${id}`, `Acción: ${value.label}`, value.key]);
    const subtypeRows = [];
    const especialesSub = [];
    Object.entries(subtypes).forEach(([type, entries]) => {
        const esEspecial = especialesTipo.has(type);
        entries.forEach((entry, index) => {
            const fila = [`subtype-${type}-${index}`, `${types[type]?.label || type}: ${entry.label}`, esEspecial ? '' : entry.key];
            (esEspecial ? especialesSub : subtypeRows).push(fila);
        });
    });
    const especiales = [...(mode === 'pista' ? ESPECIALES_PISTA : ESPECIALES_PLAYA), ...especialesSub];
    return {
        actions,
        common: mode === 'playa' ? [...common, ...WIZARD_PLAYA] : common,
        subtypeRows,
        complejo: mode === 'pista' ? COMPLEJO_PISTA : [],
        especiales
    };
}

export function getKeybindingDefinitions(mode) {
    return definitions(mode);
}

// En el modo complejo «.» separa códigos: los silbatos que estaban en «,» y «.» pasan a 9 y 0
// (solo si esas teclas están libres). Se hace una única vez.
function migrarSilbatosPista() {
    const prefs = getPrefs();
    if (prefs.silbatosPista90) return;
    const saved = { ...(prefs.keybindings?.pista || {}) };
    const actuales = valoresConDefecto('pista', saved);
    const libre = (tecla) => !Object.values(actuales).includes(tecla);
    if (actuales['whistle-previous'] === ',' && libre('9')) saved['whistle-previous'] = '9';
    if (actuales['whistle-next'] === '.' && libre('0')) saved['whistle-next'] = '0';
    savePrefs({ silbatosPista90: true, keybindings: { ...(prefs.keybindings || {}), pista: saved } });
}

function valoresConDefecto(mode, saved) {
    const rows = Object.values(definitions(mode)).flat();
    return Object.fromEntries(rows.map(([id,, fallback]) => [id, saved[id] ?? fallback]));
}

// «p» queda siempre para el vídeo a 3×: los subtipos que la usaban (saque potente, pipe, plancha,
// posición) pasan a su tecla nueva si nadie más de esa acción la usa.
function migrarSubtiposP() {
    const prefs = getPrefs();
    if (prefs.subtiposSinP) return;
    const saved = { ...(prefs.keybindings?.pista || {}) };
    const actuales = valoresConDefecto('pista', saved);
    Object.entries(TECLAS_ANTIGUAS).forEach(([tipo, cambios]) => {
        Object.entries(cambios).forEach(([vieja, nueva]) => {
            const ids = SUBTIPOS_PISTA[tipo].map((_, i) => `subtype-${tipo}-${i}`);
            const id = ids.find(x => saved[x] === vieja);
            if (id && !ids.some(x => x !== id && actuales[x] === nueva)) saved[id] = nueva;
        });
    });
    savePrefs({ subtiposSinP: true, keybindings: { ...(prefs.keybindings || {}), pista: saved } });
}

export function getKeybindings(mode) {
    if (mode === 'pista') { migrarSilbatosPista(); migrarSubtiposP(); }
    const saved = getPrefs().keybindings?.[mode] || {};
    const rows = Object.values(definitions(mode)).flat();
    return Object.fromEntries(rows.map(([id,, fallback]) => [id, saved[id] ?? fallback]));
}

export function saveKeybindings(mode, bindings) {
    const all = { ...(getPrefs().keybindings || {}) };
    all[mode] = { ...getKeybindings(mode), ...bindings };
    savePrefs({ keybindings: all });
}

export function resetKeybindings(mode) {
    const all = { ...(getPrefs().keybindings || {}) };
    delete all[mode];
    savePrefs({ keybindings: all });
}

export function actionForKey(mode, key) {
    if (!key) return null;
    const bindings = getKeybindings(mode);
    const found = Object.entries(bindings).find(([, value]) => value && value === key);
    if (!found) return null;
    const [id] = found;
    if (id.startsWith('action-')) return { action: 'selectAction', value: id.slice(7) };
    const map = {
        'player-1': { action: 'selectPlayer', value: 1 }, 'player-2': { action: 'selectPlayer', value: 2 },
        'result-point': { action: 'resultPunto' }, 'result-error': { action: 'resultError' },
        'result-blocked': { action: 'resultBloqueado' },
        'result-positive': { action: 'resultPositiva' },
        'result-negative': { action: 'resultNegativa' }, 'result-poor': { action: 'resultPobre' },
        'undo': { action: 'undo' },
        'video-play': { action: 'videoPlayPause' }, 'video-forward': { action: 'videoForward' },
        'video-backward': { action: 'videoBackward' }, 'video-frame-forward': { action: 'videoFrameForward' },
        'video-slower': { action: 'videoSlower' }, 'video-faster': { action: 'videoFaster' },
        'video-fullscreen': { action: 'videoFullscreen' }, 'video-speed-3x': { action: 'videoSpeed3x' },
        'video-reverse': { action: 'videoReverse' }, 'timeout': { action: 'registerTimeout' },
        'whistle-previous': { action: 'whistlePrevious' }, 'whistle-next': { action: 'whistleNext' },
        'open-settings': { action: 'openSettings' }
    };
    return map[id] || null;
}

export function subtypeForKey(mode, type, key) {
    if (!key) return null;
    const { subtypeRows, especiales } = definitions(mode);
    const bindings = getKeybindings(mode);
    const row = [...subtypeRows, ...especiales].find(([id]) => id.startsWith(`subtype-${type}-`) && bindings[id] && bindings[id] === key);
    if (!row) return null;
    const index = Number(row[0].split('-').pop());
    const source = mode === 'pista' ? SUBTIPOS_PISTA : SUBTIPOS;
    return source[type]?.[index] || null;
}

export function keyFor(mode, id) {
    return getKeybindings(mode)[id];
}
