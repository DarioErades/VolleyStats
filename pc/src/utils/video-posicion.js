const CLAVE_STORAGE = 'volleystats_video_posicion';
const MAX_ENTRADAS = 100;

function obtenerStorage(storage) {
    if (storage) return storage;
    try { return globalThis.localStorage || null; } catch { return null; }
}

function leerMapa(storage) {
    const st = obtenerStorage(storage);
    if (!st) return {};
    try {
        const raw = st.getItem(CLAVE_STORAGE);
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}

function escribirMapa(mapa, storage) {
    const st = obtenerStorage(storage);
    if (!st) return;
    try {
        const recientes = Object.entries(mapa)
            .sort((a, b) => (a[1]?.cuando || 0) - (b[1]?.cuando || 0))
            .slice(-MAX_ENTRADAS);
        st.setItem(CLAVE_STORAGE, JSON.stringify(Object.fromEntries(recientes)));
    } catch {
    }
}

export function claveVideo(ambito, partidoId) {
    return `${ambito}:${partidoId}`;
}

export function leerPosicionVideo(ambito, partidoId, url, storage) {
    if (partidoId == null || !url) return null;
    const entrada = leerMapa(storage)[claveVideo(ambito, partidoId)];
    if (!entrada || entrada.url !== url) return null;
    if (!Number.isFinite(entrada.tiempo) || entrada.tiempo < 0) return null;
    return entrada;
}

export function guardarPosicionVideo(ambito, partidoId, datos, storage) {
    if (partidoId == null || !datos?.url) return false;
    const tiempo = Number(datos.tiempo);
    if (!Number.isFinite(tiempo) || tiempo < 0) return false;

    const clave = claveVideo(ambito, partidoId);
    const mapa = leerMapa(storage);
    const previa = mapa[clave];

    // no machacar con 0 si se salió antes de que cargara el vídeo
    if (tiempo < 0.5 && previa?.url === datos.url && previa.tiempo >= 0.5 && !datos.forzarCero) {
        return false;
    }

    mapa[clave] = {
        url: datos.url,
        tiempo,
        ...(datos.modo ? { modo: datos.modo } : {}),
        ...(Number.isFinite(datos.speed) ? { speed: datos.speed } : {}),
        ...(datos.localUrl ? { localUrl: datos.localUrl } : {}),
        cuando: Date.now()
    };
    escribirMapa(mapa, storage);
    return true;
}

export function aplicarPosicionEnVideo(video, tiempo, { speed, onAplicado } = {}) {
    if (!video) return;
    const aplicar = () => {
        if (Number.isFinite(tiempo) && tiempo > 0) {
            const dur = video.duration;
            const objetivo = (Number.isFinite(dur) && dur > 0) ? Math.min(tiempo, Math.max(0, dur - 0.1)) : tiempo;
            video.currentTime = objetivo;
        }
        if (Number.isFinite(speed) && speed > 0) {
            video.playbackRate = speed;
        }
        onAplicado?.();
    };
    if (video.readyState >= 1) aplicar();
    else video.addEventListener('loadedmetadata', aplicar, { once: true });
}
