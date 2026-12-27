import { formatTimestamp } from './helpers.js';

const round2 = (n) => Math.round(n * 100) / 100;

export function normalizarInicio(valor) {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? round2(n) : 0;
}

export function formatoReloj(segundos, { decimas = false } = {}) {
  const total = Math.abs(Number(segundos) || 0);
  const decimasTotales = decimas ? Math.round(total * 10) : Math.floor(total + 0.001) * 10;
  const enteros = Math.floor(decimasTotales / 10);
  const resto = decimasTotales % 10;
  const dos = (n) => String(n).padStart(2, '0');
  const reloj = `${dos(Math.floor(enteros / 3600))}:${dos(Math.floor(enteros / 60) % 60)}:${dos(enteros % 60)}${resto ? `.${resto}` : ''}`;
  return segundos < 0 && decimasTotales > 0 ? `-${reloj}` : reloj;
}

export function leerReloj(texto) {
  const partes = String(texto ?? '').trim().replace(',', '.').split(':');
  if (partes.length > 3 || !partes.every((p, i) => (i === partes.length - 1 ? /^\d+(\.\d+)?$/ : /^\d+$/).test(p))) return null;
  const numeros = partes.map(Number);
  if (numeros.slice(1).some((n) => n >= 60)) return null;
  return round2(numeros.reduce((total, n) => total * 60 + n, 0));
}

// sin inicio marcado todo se ve como siempre, en minuto de vídeo
export function minutoPartido(tiempoVideo, inicio) {
  const desde = normalizarInicio(inicio);
  return desde ? formatoReloj((Number(tiempoVideo) || 0) - desde) : formatTimestamp(tiempoVideo);
}

export function minutoAccion(tiempoVideo, inicio) {
  if (normalizarInicio(inicio) && !(Number(tiempoVideo) > 0)) return '--:--:--';
  return minutoPartido(tiempoVideo, inicio);
}

export function aSegundosPartido(tiempoVideo, inicio) {
  const t = Number(tiempoVideo) || 0;
  const desde = normalizarInicio(inicio);
  if (desde && t <= 0) return '';
  return (t - desde).toFixed(2);
}

export function aSegundosVideo(valor, inicio) {
  const desde = normalizarInicio(inicio);
  if (String(valor ?? '').trim() === '') return desde ? 0 : NaN;
  const t = round2(Number(valor) + desde);
  return t >= 0 ? t : NaN;
}

const conTiempo = (acciones) => (acciones || []).filter((a) => Number(a.video_timestamp) > 0);

export function comprobarInicio(acciones, inicioActual, inicioNuevo, { mover = false, duracion = 0 } = {}) {
  if (duracion > 0 && inicioNuevo >= duracion) return 'Ese minuto está más allá del final del vídeo.';
  const delta = round2(normalizarInicio(inicioNuevo) - normalizarInicio(inicioActual));
  if (mover && conTiempo(acciones).some((a) => Number(a.video_timestamp) + delta <= 0)) {
    return 'Con ese inicio, alguna acción quedaría antes del principio del vídeo.';
  }
  return '';
}

export function moverAcciones(acciones, delta) {
  return (acciones || []).map((a) => (Number(a.video_timestamp) > 0
    ? { ...a, video_timestamp: round2(Number(a.video_timestamp) + delta) }
    : a));
}

export function guardarInicioPartido(db, tablas, partidoId, inicio, mover) {
  const nuevo = normalizarInicio(inicio);
  return db.transaction(() => {
    const partido = db.prepare(`SELECT video_inicio FROM ${tablas.partidos} WHERE id = ?`).get(partidoId);
    if (!partido) throw new Error('Partido no encontrado');
    const delta = round2(nuevo - normalizarInicio(partido.video_inicio));
    if (mover && delta) {
      const acciones = db.prepare(`SELECT id, video_timestamp FROM ${tablas.acciones} WHERE partido_id = ? AND video_timestamp > 0`).all(partidoId);
      const problema = comprobarInicio(acciones, partido.video_inicio, nuevo, { mover });
      if (problema) throw new Error(problema);
      const actualizar = db.prepare(`UPDATE ${tablas.acciones} SET video_timestamp = ? WHERE id = ?`);
      moverAcciones(acciones, delta).forEach((a) => actualizar.run(a.video_timestamp, a.id));
    }
    db.prepare(`UPDATE ${tablas.partidos} SET video_inicio = ? WHERE id = ?`).run(nuevo, partidoId);
    return nuevo;
  })();
}
