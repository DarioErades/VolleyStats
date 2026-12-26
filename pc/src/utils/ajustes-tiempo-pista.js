import { cierraPunto } from './rallies-pista.js';

const SIN_TIEMPO_JUEGO = ['fin_set', 'cambio', 'tiempo_muerto'];

const round2 = (n) => Math.round(n * 100) / 100;
const clampOffset = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(-15, Math.min(15, round2(n)));
};

export function esAccionFinalizadora(accion) {
  if (!accion || SIN_TIEMPO_JUEGO.includes(accion.tipo_accion)) return false;
  return cierraPunto(accion);
}

export function esAccionSaque(accion) {
  return accion?.tipo_accion === 'saque';
}

export function esAccionAtaque(accion) {
  return accion?.tipo_accion === 'ataque';
}

export function normalizarConfigTiempos(cfg) {
  return {
    activo: Boolean(cfg?.activo),
    saque: clampOffset(cfg?.saque),
    ataque: clampOffset(cfg?.ataque),
    finalizador: clampOffset(cfg?.finalizador)
  };
}

export function aplicarDesfasesAlGuardar(filas, configTiempos) {
  const cfg = normalizarConfigTiempos(configTiempos);
  const lista = Array.isArray(filas) ? filas : [];
  if (!cfg.activo) return lista.map((f) => ({ ...f }));

  return lista.map((f) => {
    const t = Number(f?.video_timestamp);
    if (!Number.isFinite(t) || t <= 0 || SIN_TIEMPO_JUEGO.includes(f?.tipo_accion)) {
      return { ...f };
    }
    let delta = 0;
    if (esAccionSaque(f)) {
      delta = cfg.saque !== 0 ? cfg.saque : (esAccionFinalizadora(f) ? cfg.finalizador : 0);
    } else if (esAccionAtaque(f)) {
      delta = cfg.ataque !== 0 ? cfg.ataque : (esAccionFinalizadora(f) ? cfg.finalizador : 0);
    } else if (esAccionFinalizadora(f)) {
      delta = cfg.finalizador;
    }
    if (delta === 0) return { ...f };
    return { ...f, video_timestamp: Math.max(0, round2(t + delta)) };
  });
}

function coincideFiltro(accion, tipoFiltro) {
  if (!accion || SIN_TIEMPO_JUEGO.includes(accion.tipo_accion)) return false;
  const t = Number(accion.video_timestamp);
  if (!Number.isFinite(t) || t <= 0) return false;
  if (tipoFiltro === 'saques') return esAccionSaque(accion);
  if (tipoFiltro === 'finalizadoras') return esAccionFinalizadora(accion);
  if (tipoFiltro === 'ataques') return esAccionAtaque(accion);
  return true;
}

export function calcularDesplazamientoLote(acciones, {
  alcance = 'set',
  setNumero = 1,
  tipoFiltro = 'finalizadoras',
  deltaSegundos = 0
} = {}) {
  const delta = Number(deltaSegundos) || 0;
  const setObj = Number(setNumero) || 1;
  const cambios = [];

  (Array.isArray(acciones) ? acciones : []).forEach((a) => {
    if (alcance === 'set' && Number(a.set_numero) !== setObj) return;
    if (!coincideFiltro(a, tipoFiltro)) return;
    const anterior = Number(a.video_timestamp) || 0;
    const nuevo = Math.max(0, round2(anterior + delta));
    cambios.push({ id: a.id, anterior, nuevo, delta: round2(nuevo - anterior), accion: a });
  });

  return { cambios, totalAfectadas: cambios.length };
}

export function alinearSaquesConSilbatos(acciones, silbatos, {
  alcance = 'partido',
  setNumero = 1,
  margenTrasSilbato = 1.5,
  maxAntes = 8,
  maxDespues = 2
} = {}) {
  const pitidos = [...(Array.isArray(silbatos) ? silbatos : [])]
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);

  const setObj = Number(setNumero) || 1;
  const margen = Number(margenTrasSilbato) || 0;
  const cambios = [];
  let sinCoincidencia = 0;

  (Array.isArray(acciones) ? acciones : []).forEach((a) => {
    if (alcance === 'set' && Number(a.set_numero) !== setObj) return;
    if (!coincideFiltro(a, 'saques')) return;
    const t = Number(a.video_timestamp) || 0;
    const previos = pitidos.filter((s) => s <= t + 0.1 && t - s <= maxAntes);
    let silbato = null;
    if (previos.length) {
      silbato = previos[previos.length - 1];
    } else {
      const posteriores = pitidos.filter((s) => s > t + 0.1 && s - t <= maxDespues);
      if (posteriores.length) silbato = posteriores[0];
    }
    if (silbato === null) {
      sinCoincidencia++;
      return;
    }
    const nuevo = Math.max(0, round2(silbato + margen));
    cambios.push({ id: a.id, anterior: t, nuevo, silbato, delta: round2(nuevo - t), accion: a });
  });

  return { cambios, sinCoincidencia };
}
