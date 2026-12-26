// gestion de preferencias de tema (modo claro/oscuro + color de acento + densidad)

const CLAVE_PREFS = 'volleystats_prefs';
const CLAVE_PREFS_HEREDADA = 'bvscouter_prefs';

let activeMode = null; // 'playa' | 'pista' | null

export function setActiveThemeMode(mode) {
    activeMode = mode;
    applyPrefs();
}

export const ACCENT_PRESETS = [
    { name: 'Ámbar', value: '#f59e0b' },
    { name: 'Azul', value: '#3b82f6' },
    { name: 'Esmeralda', value: '#10b981' },
    { name: 'Violeta', value: '#8b5cf6' },
    { name: 'Rosa', value: '#ec4899' },
    { name: 'Rojo', value: '#ef4444' },
    { name: 'Cian', value: '#06b6d4' },
    { name: 'Lima', value: '#84cc16' }
];

// 'dark' y 'light' conservan su nombre para no perder lo que cada uno ya tenía elegido
export const TEMAS = [
    { id: 'dark', base: 'dark', nombre: 'Noche', desc: 'Azul oscuro, el de siempre', icono: 'luna', fondo: '#060a12', panel: '#0d1524', borde: '#24324f', texto: '#e4ecf8' },
    { id: 'grafito', base: 'dark', nombre: 'Grafito', desc: 'Gris neutro, cansa menos', icono: 'luna', fondo: '#121314', panel: '#1c1d1f', borde: '#393b3f', texto: '#ececee' },
    { id: 'light', base: 'light', nombre: 'Pabellón', desc: 'Claro y con contraste', icono: 'sol', fondo: '#e9eef5', panel: '#ffffff', borde: '#c3cfdf', texto: '#0d1830' },
    { id: 'arena', base: 'light', nombre: 'Arena', desc: 'Claro cálido, para el sol', icono: 'sol', fondo: '#f1eadd', panel: '#fffcf5', borde: '#d8cab0', texto: '#2b2113' },
    { id: 'auto', nombre: 'Automático', desc: 'Sigue al sistema', icono: 'portatil' }
];

const sistemaClaro = window.matchMedia?.('(prefers-color-scheme: light)');

export function temaAplicado(id) {
    const elegido = id === 'auto' ? (sistemaClaro?.matches ? 'light' : 'dark') : id;
    return TEMAS.find(t => t.id === elegido) || TEMAS[0];
}

const DEFAULT_PREFS = {
    uiStyle: 'nuevo',    // 'nuevo' | 'clasico'
    theme: 'dark',       // id de TEMAS
    accentPlaya: '#f59e0b', // Ámbar por defecto para Playa
    accentPista: '#3b82f6', // Azul por defecto para Pista
    density: 'normal',   // 'normal' | 'compact'
    fontScale: 'normal', // 'compact' | 'normal' | 'large'
    reduceMotion: false,
    videoSeekSeconds: 5,
    videoDefaultSpeed: 1,
    // scouting de playa
    modoEstadisticas: 'simple', // 'simple' | 'avanzado' (ver modos-playa.js)
    selectoresPantallaCompleta: true,
    avisarPrimerToque: true, // el punto debe empezar por saque o recepción
    confirmarBorrado: true,
    pasarAlOtroJugador: true, // tras una recepción o colocación que no es error
    avisarFinSet: true,
    puntosSet: 21,
    puntosSetDecisivo: 15,
    saqueInicial: 'local', // 'local' | 'rival'
    // valores de partida del generador de vídeos de playa
    clipAntes: 3,
    clipDespues: 1,
    clipMarcador: true,
    clipAcciones: false,
    keybindings: {},
    playerSelectMode: 'dorsales', // 'dorsales' | 'posiciones' (solo pista)
    historialPista: 'tarjetas', // 'tarjetas' | 'datavolley' (lista de códigos)
    sistemaCodigos: 'volleystats', // 'volleystats' | 'datavolley' (solo pista)
    direccionAtaqueDV: 'zonas', // 'zonas' | 'conos' (solo pista en modo DataVolley)
    subtiposPorDefectoDV: {},
    llamadasColocadorDV: null, // null = usar predeterminadas (K1, K2, K7, KC, KM, KP, KE, K0, KN)
    combinacionesAtaqueDV: null, // null = usar predeterminadas (X1, X2, XC, V5, X5, XP, ...)
    iaTiemposAuto: false,
    iaOffsetSaque: -1.5,
    iaOffsetAtaque: -1.0,
    iaOffsetFinalizador: -1.5,
    iaVentanaAntes: 4.5,
    iaVentanaDespues: 1.0,
    iaUmbralAuto: 75,
    iaAutoAnalizarAlGuardar: false,
    iaAjustarTiempoAtaque: true,
    iaMotor: 'gemini',
    iaUmbralRapida: 0.85,
    iaUmbralAlta: 1.35,
    iaAutoBolaAlta: false,
    iaMostrarTrayectoriaColocacion: true,
    iaAutoTiemposEnVivo: false,
    iaAutoColocacionEnVivo: false,
    iaAutoSaqueEnVivo: false,
    keyAtaque: 'a',
    keyAcelerada: 'q'
};

// Lo que vuelve a su valor original al restablecer los ajustes de playa
const CLAVES_PLAYA = ['uiStyle', 'theme', 'density', 'fontScale', 'reduceMotion', 'videoSeekSeconds', 'videoDefaultSpeed',
    'selectoresPantallaCompleta', 'avisarPrimerToque', 'pasarAlOtroJugador', 'confirmarBorrado', 'avisarFinSet', 'puntosSet', 'puntosSetDecisivo',
    'saqueInicial', 'clipAntes', 'clipDespues', 'clipMarcador', 'clipAcciones'];
export const PREFS_PLAYA = {
    ...Object.fromEntries(CLAVES_PLAYA.map(clave => [clave, DEFAULT_PREFS[clave]])),
    accent: DEFAULT_PREFS.accentPlaya
};

export function getPrefs() {
    try {
        let raw = localStorage.getItem(CLAVE_PREFS);
        if (!raw) {
            raw = localStorage.getItem(CLAVE_PREFS_HEREDADA);
            if (raw) {
                localStorage.setItem(CLAVE_PREFS, raw);
                localStorage.removeItem(CLAVE_PREFS_HEREDADA);
            }
        }
        let parsed = raw ? JSON.parse(raw) : {};
        const res = {
            ...DEFAULT_PREFS,
            ...parsed,
            accentPlaya: parsed.accentPlaya || parsed.accent || DEFAULT_PREFS.accentPlaya,
            accentPista: parsed.accentPista || DEFAULT_PREFS.accentPista
        };
        res.accent = activeMode === 'pista' ? res.accentPista : res.accentPlaya;
        return res;
    } catch (e) {
        const res = { ...DEFAULT_PREFS };
        res.accent = activeMode === 'pista' ? res.accentPista : res.accentPlaya;
        return res;
    }
}

export function savePrefs(newPrefs) {
    const current = getPrefs();
    const toSave = { ...current, ...newPrefs };
    if (newPrefs.accent !== undefined) {
        if (activeMode === 'pista') {
            toSave.accentPista = newPrefs.accent;
        } else {
            toSave.accentPlaya = newPrefs.accent;
            toSave.accent = newPrefs.accent; // fallback backward compat
        }
    }
    toSave.accent = activeMode === 'pista' ? toSave.accentPista : toSave.accentPlaya;
    
    localStorage.setItem(CLAVE_PREFS, JSON.stringify(toSave));
    applyPrefs(toSave);
    return toSave;
}

function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    return {
        r: parseInt(full.slice(0, 2), 16),
        g: parseInt(full.slice(2, 4), 16),
        b: parseInt(full.slice(4, 6), 16)
    };
}

function luminancia(hex) {
    const { r, g, b } = hexToRgb(hex);
    const [lr, lg, lb] = [r, g, b].map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function shade(hex, percent) {
    const { r, g, b } = hexToRgb(hex);
    const t = percent < 0 ? 0 : 255;
    const p = Math.abs(percent);
    const nr = Math.round((t - r) * p) + r;
    const ng = Math.round((t - g) * p) + g;
    const nb = Math.round((t - b) * p) + b;
    return `#${[nr, ng, nb].map(x => x.toString(16).padStart(2, '0')).join('')}`;
}

export function applyPrefs(prefs = getPrefs()) {
    const root = document.documentElement;

    // modo claro/oscuro
    root.setAttribute('data-ui', prefs.uiStyle === 'clasico' ? 'clasico' : 'nuevo');
    const tema = temaAplicado(prefs.theme);
    root.setAttribute('data-theme', tema.base);
    root.setAttribute('data-paleta', tema.id);
    root.style.colorScheme = tema.base;
    root.setAttribute('data-density', prefs.density);
    root.setAttribute('data-font-scale', prefs.fontScale || 'normal');
    root.setAttribute('data-reduce-motion', prefs.reduceMotion ? 'true' : 'false');

    // color de acento y derivados según modalidad
    const accent = activeMode === 'pista' 
        ? (prefs.accentPista || DEFAULT_PREFS.accentPista) 
        : (prefs.accentPlaya || prefs.accent || DEFAULT_PREFS.accentPlaya);
    
    const { r, g, b } = hexToRgb(accent);
    root.style.setProperty('--accent-primary', accent);
    root.style.setProperty('--sobre-acento', luminancia(accent) > 0.3 ? '#14100a' : '#ffffff');
    root.style.setProperty('--accent-primary-hover', shade(accent, -0.15));
    root.style.setProperty('--accent-primary-glow', `rgba(${r}, ${g}, ${b}, 0.3)`);
    root.style.setProperty('--text-accent', accent);
    root.style.setProperty('--border-focus', accent);
    root.style.setProperty('--shadow-glow', `0 0 20px rgba(${r}, ${g}, ${b}, 0.15)`);
}

// El modo simple es para quien instala la app por primera vez: quien ya la usaba sigue con el
// avanzado, que es lo que tenía. Se decide una sola vez, al arrancar.
function fijarModoInicial() {
    const guardadas = localStorage.getItem(CLAVE_PREFS) || localStorage.getItem(CLAVE_PREFS_HEREDADA);
    if (guardadas?.includes('"modoEstadisticas"')) return;
    const yaLaUsaba = guardadas || localStorage.getItem('volleystats_marcador_playa');
    savePrefs({ modoEstadisticas: yaLaUsaba ? 'avanzado' : 'simple' });
}

export function initTheme() {
    fijarModoInicial();
    applyPrefs(getPrefs());
    sistemaClaro?.addEventListener('change', () => applyPrefs());
}
