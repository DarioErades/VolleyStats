// Diseño del scouting de playa: en qué columna va cada panel y con qué tamaño.
// Lógica pura; el DOM y el guardado viven en pages/paneles-playa.js. Las operaciones de mover y
// redimensionar son las mismas que en pista (diseno-pista.js), con el mismo formato de datos.
import { ANCHO_MIN, ANCHO_MAX } from './diseno-pista.js';

export const PANELES_PLAYA = {
    registro: { titulo: 'Registro', icono: 'registro', alto: 'auto' },
    video: { titulo: 'Vídeo', icono: 'video', alto: 'llenar' },
    historial: { titulo: 'Historial de Acciones', icono: 'pergamino', alto: 'llenar' },
    estadisticas: { titulo: 'Estadísticas en vivo', icono: 'grafico', alto: 'auto' }
};

const panel = (id) => ({ id, alto: PANELES_PLAYA[id].alto, min: false });

export function disenoPlayaPorDefecto(conVideo) {
    const columnas = conVideo
        ? { izq: ['registro', 'historial'], der: ['video', 'estadisticas'] }
        : { izq: ['registro'], der: ['historial', 'estadisticas'] };
    return { anchoIzq: 400, columnas: { izq: columnas.izq.map(panel), der: columnas.der.map(panel) } };
}

const altoValido = (a) => a === 'auto' || a === 'llenar' || (Number.isFinite(a) && a >= 40);

// Un diseño guardado con paneles que faltan, sobran o se repiten se arregla; todos los paneles son fijos.
export function normalizarDisenoPlaya(diseno, conVideo) {
    const base = disenoPlayaPorDefecto(conVideo);
    if (!diseno?.columnas) return base;
    const validos = new Set([...base.columnas.izq, ...base.columnas.der].map((p) => p.id));
    const vistos = new Set();
    const limpiar = (lista) => (Array.isArray(lista) ? lista : [])
        .filter((p) => p && validos.has(p.id) && !vistos.has(p.id) && vistos.add(p.id))
        .map((p) => ({ id: p.id, alto: altoValido(p.alto) ? p.alto : PANELES_PLAYA[p.id].alto, min: !!p.min }));
    const columnas = { izq: limpiar(diseno.columnas.izq), der: limpiar(diseno.columnas.der) };
    ['izq', 'der'].forEach((col) => base.columnas[col].forEach((p) => { if (!vistos.has(p.id)) columnas[col].push(p); }));
    const ancho = Number(diseno.anchoIzq);
    return { anchoIzq: Number.isFinite(ancho) ? Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, ancho)) : base.anchoIzq, columnas };
}
