// Cálculos extra para la web, sobre los mismos datos y reglas que la app (lib/).
import { resumirRallies, cierraPunto } from '../lib/rallies-pista.js';
import { calcularStatsPista } from '../lib/stats-calculator-pista.js';

export const FUNDAMENTOS = [
  { k: 'saque', t: 'Saque' }, { k: 'recepcion', t: 'Recepción' }, { k: 'ataque', t: 'Ataque' },
  { k: 'bloqueo', t: 'Bloqueo' }, { k: 'defensa', t: 'Defensa' }, { k: 'colocacion', t: 'Colocación' }, { k: 'freeball', t: 'Free ball' }
];
const CODIGOS = ['#', '+', '!', '-', '/', '='];

// Cuántas acciones de cada código (#, +, !...) por fundamento. dorsal opcional.
export function distribucionCodigos(partidos, dorsal = null) {
  const r = Object.fromEntries(FUNDAMENTOS.map((f) => [f.k, { total: 0, ...Object.fromEntries(CODIGOS.map((c) => [c, 0])) }]));
  partidos.forEach((p) => p.acciones.forEach((a) => {
    if (!r[a.tipo_accion] || (dorsal != null && Number(a.dorsal) !== Number(dorsal))) return;
    if (!CODIGOS.includes(a.resultado)) return;
    r[a.tipo_accion][a.resultado]++;
    r[a.tipo_accion].total++;
  }));
  return r;
}

// Estadísticas de un jugador en cada partido (para las gráficas de evolución).
export function evolucionJugador(partidos, dorsal) {
  return partidos.map((p) => {
    const roster = p.roster.some((j) => Number(j.dorsal) === Number(dorsal)) ? p.roster : [...p.roster, { dorsal: Number(dorsal) }];
    const s = calcularStatsPista(p.acciones, roster).porJugador[dorsal];
    if (!s) return { p, s: null };
    const totalAcc = s.saque.total + s.recepcion.total + s.ataque.total + s.bloqueo.total + s.defensa.total;
    return { p, s: totalAcc ? s : null };
  }).filter((x) => x.s);
}

// Ataques del jugador por rotación y por tipo de ataque / colocación.
export function ataqueDetalleJugador(partidos, dorsal) {
  const celda = () => ({ total: 0, puntos: 0, err: 0, bloq: 0 });
  const sumar = (c, r) => { c.total++; if (r === '#') c.puntos++; if (r === '=') c.err++; if (r === '/') c.bloq++; };
  const porRot = [1, 2, 3, 4, 5, 6].map(() => celda());
  const porTipo = {};
  const porFuente = { recBuena: celda(), recMala: celda(), defensa: celda(), otro: celda() };
  const porSet = {};
  partidos.forEach((p) => resumirRallies(p.acciones).forEach((r) => {
    let previa = null;
    r.acciones.forEach((a) => {
      if (a.tipo_accion === 'recepcion') previa = ['#', '+'].includes(a.resultado) ? 'recBuena' : 'recMala';
      else if (a.tipo_accion === 'defensa') previa = 'defensa';
      else if (a.tipo_accion === 'ataque') {
        if (Number(a.dorsal) === Number(dorsal)) {
          sumar(porFuente[previa || 'otro'], a.resultado);
          if (r.rotacion >= 1 && r.rotacion <= 6) sumar(porRot[r.rotacion - 1], a.resultado);
          const t = (a.subtipo || '').trim() || 'Sin tipo';
          sumar(porTipo[t] || (porTipo[t] = celda()), a.resultado);
          const s = Number(a.set_numero) || 1;
          sumar(porSet[s] || (porSet[s] = celda()), a.resultado);
        }
        previa = null;
      } else if (a.tipo_accion !== 'colocacion') previa = null;
    });
  }));
  return { porRot, porTipo, porFuente, porSet };
}

// Marcador punto a punto de cada set: [{ set, puntos: [{ n, l, r, gana }] }].
export function evolucionMarcador(acciones) {
  const sets = new Map();
  resumirRallies(acciones).forEach((r) => {
    if (!r.cerrado || !r.marcador) return;
    if (!sets.has(r.set)) sets.set(r.set, []);
    sets.get(r.set).push({ n: sets.get(r.set).length + 1, l: r.marcador.local, r: r.marcador.rival, gana: r.ganador, rot: r.rotacion, saque: r.saqueInicio });
  });
  return [...sets.entries()].map(([set, puntos]) => ({ set, puntos }));
}

// Lista de rallies con su descripción para el historial.
const ABR = { saque: 'S', recepcion: 'R', colocacion: 'C', ataque: 'A', bloqueo: 'B', defensa: 'D', freeball: 'F' };
export function historial(acciones) {
  return resumirRallies(acciones).map((r) => ({
    ...r,
    texto: r.acciones.filter((a) => a.tipo_accion !== 'tiempo_muerto' && a.tipo_accion !== 'cambio').map((a) => {
      if (ABR[a.tipo_accion]) return `${a.dorsal}${ABR[a.tipo_accion]}${a.resultado}`;
      if (a.tipo_accion === 'rival') return a.subtipo === 'Error Rival' ? 'Error rival' : 'Punto rival';
      if (a.tipo_accion === 'error_general') return `Error ${a.subtipo || 'general'}`.trim();
      return a.tipo_accion;
    }),
    cierre: [...r.acciones].reverse().find(cierraPunto) || null
  }));
}

// Medias del equipo por jugador "tipo" para comparar (percentiles 0-100 frente al resto).
export function percentil(valor, lista) {
  const v = lista.filter((x) => x != null);
  if (valor == null || !v.length) return null;
  return (v.filter((x) => x < valor).length + v.filter((x) => x === valor).length / 2) / v.length * 100;
}

export const efAtaque = (c) => (c.total ? ((c.puntos - c.err - c.bloq) / c.total) * 100 : null);
export const ptsAtaque = (c) => (c.total ? (c.puntos / c.total) * 100 : null);

// Media móvil para suavizar evolución.
export function mediaMovil(serie, n = 3) {
  return serie.map((_, i) => {
    const v = serie.slice(Math.max(0, i - n + 1), i + 1).filter((x) => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  });
}
