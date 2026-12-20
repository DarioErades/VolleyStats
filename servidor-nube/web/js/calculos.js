// Cálculos extra para la web, sobre los mismos datos y reglas que la app (lib/).
import { resumirRallies, cierraPunto } from '../lib/rallies-pista.js';
import { calcularStatsPista, detectarPatronesPista } from '../lib/stats-calculator-pista.js';
import { analizarEquipo } from '../lib/estadisticas-equipo-pista.js';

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
  return resumirRallies(acciones).map((r) => {
    const ts = r.acciones.map((a) => Number(a.video_timestamp) || 0).find((t) => t > 0) || 0;
    const esFavorito = r.acciones.some((a) => a.es_favorito);
    return {
      ...r,
      videoTimestamp: ts,
      esFavorito,
      texto: r.acciones.filter((a) => a.tipo_accion !== 'tiempo_muerto' && a.tipo_accion !== 'cambio').map((a) => {
        if (ABR[a.tipo_accion]) return `${a.dorsal}${ABR[a.tipo_accion]}${a.resultado}`;
        if (a.tipo_accion === 'rival') return a.subtipo === 'Error Rival' ? 'Error rival' : 'Punto rival';
        if (a.tipo_accion === 'error_general') return `Error ${a.subtipo || 'general'}`.trim();
        return a.tipo_accion;
      }),
      cierre: [...r.acciones].reverse().find(cierraPunto) || null
    };
  });
}

// Scouting agregado de rivales a partir de partidos en modo complejo (con acciones del rival).
export function scoutingRivalesComplejo(partidos) {
  const porRival = new Map();
  partidos.filter((p) => p.modo_scouting === 'complejo' && p.accionesRival?.length).forEach((p) => {
    const nombre = p.rival_nombre || 'Rival';
    if (!porRival.has(nombre)) porRival.set(nombre, []);
    porRival.get(nombre).push({ ...p, acciones: p.accionesRival });
  });
  return [...porRival.entries()].map(([rival, lista]) => {
    const analisis = analizarEquipo(lista, []);
    const atacantes = [...analisis.jugadores].filter((j) => j.ataque.total > 0).sort((a, b) => b.ataque.total - a.ataque.total).slice(0, 4);
    const peorRot = [...analisis.rotaciones].filter((z) => z.so.total > 0).sort((a, b) => (a.soPct ?? 100) - (b.soPct ?? 100))[0] || null;
    const peorRec = [...analisis.jugadores].filter((j) => j.recepcion.total >= 3).sort((a, b) => (a.recepcion.posPct ?? 100) - (b.recepcion.posPct ?? 100))[0] || null;
    return { rival, partidos: lista.length, analisis, atacantes, peorRot, peorRec };
  }).sort((a, b) => b.partidos - a.partidos || a.rival.localeCompare(b.rival, 'es'));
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

const TIPOS_JUGADOR = new Set(['saque', 'recepcion', 'colocacion', 'ataque', 'bloqueo', 'defensa', 'freeball']);

function clasificarCierre(accion, ganador) {
  const t = accion.tipo_accion;
  if (ganador === 'local') {
    if (t === 'ataque') return 'Ataque directo';
    if (t === 'saque') return 'Ace';
    if (t === 'bloqueo') return 'Bloqueo';
    if (t === 'rival' || t === 'error_general') return 'Error del rival';
    return 'Otros';
  }
  if (t === 'saque') return 'Error de saque';
  if (t === 'recepcion') return 'Error de recepción';
  if (t === 'ataque') return accion.resultado === '/' ? 'Ataque bloqueado' : 'Error de ataque';
  if (t === 'defensa') return 'Error de defensa';
  if (t === 'bloqueo') return 'Error de bloqueo';
  if (t === 'error_general') return 'Error general';
  if (t === 'rival') return 'Punto directo del rival';
  return 'Otros';
}

function ataqueSegunRecepcion(rallies, ocultos) {
  const celda = () => ({ tot: 0, err: 0, blq: 0, pts: 0 });
  const sumar = (c, a) => {
    c.tot++;
    if (a.resultado === '=') c.err++;
    if (a.resultado === '/') c.blq++;
    if (a.resultado === '#') c.pts++;
  };
  const pos = celda(); const neg = celda(); const contra = celda();
  rallies.forEach((r) => {
    const rec = r.acciones.find((a) => a.tipo_accion === 'recepcion');
    const ataques = r.acciones.filter((a) => a.tipo_accion === 'ataque');
    if (rec && ataques.length) {
      const primero = ataques[0];
      if (!ocultos.has(Number(primero.dorsal))) {
        const esPos = rec.resultado === '#' || rec.resultado === '+';
        sumar(esPos ? pos : neg, primero);
      }
    } else if (!rec && ataques.length) {
      ataques.forEach((a) => {
        if (!ocultos.has(Number(a.dorsal))) sumar(contra, a);
      });
    }
  });
  const fmt = (c) => ({ tot: c.tot, err: c.err, blq: c.blq, ptsPct: `${c.tot ? Math.round((c.pts / c.tot) * 100) : 0}%` });
  return { ataquePos: fmt(pos), ataqueNeg: fmt(neg), contraataque: fmt(contra) };
}

const tieneActividad = (j) => j.saque.total + j.recepcion.total + j.ataque.total + j.bloqueo.total + j.defensa.total > 0;

// Estadísticas del partido excluyendo las acciones de `ocultos` sin alterar rallies ni marcador.
export function estadisticasPartido(partido, { acciones, roster, ocultos = new Set() }) {
  const rallies = resumirRallies(acciones);
  const stCompleto = calcularStatsPista(acciones, roster);
  const todosJugadores = Object.values(stCompleto.porJugador)
    .filter(tieneActividad)
    .sort((a, b) => Number(a.dorsal) - Number(b.dorsal));
  const rBase = analizarEquipo([{ ...partido, acciones }], []);

  if (!ocultos.size) {
    return {
      st: stCompleto,
      r: rBase,
      rallies,
      patrones: detectarPatronesPista(acciones, roster),
      dist: distribucionCodigos([{ acciones }]),
      jugadores: todosJugadores,
      todosJugadores
    };
  }

  const esOculta = (a) => TIPOS_JUGADOR.has(a.tipo_accion) && ocultos.has(Number(a.dorsal));
  const accionesVisibles = acciones.filter((a) => !esOculta(a));
  const rosterVisible = roster.filter((j) => !ocultos.has(Number(j.dorsal)));
  const stBase = calcularStatsPista(accionesVisibles, rosterVisible);
  const avz = ataqueSegunRecepcion(rallies, ocultos);
  const st = { ...stBase, avanzadas: { ...stBase.avanzadas, ...avz } };

  const ganamos = {};
  const perdemos = {};
  rallies.forEach((rally) => {
    if (!rally.cerrado || !rally.ganador) return;
    const cierre = [...rally.acciones].reverse().find(cierraPunto);
    if (!cierre || esOculta(cierre)) return;
    const cat = clasificarCierre(cierre, rally.ganador);
    const destino = rally.ganador === 'local' ? ganamos : perdemos;
    destino[cat] = (destino[cat] || 0) + 1;
  });

  return {
    st,
    r: { ...rBase, ganamos, perdemos },
    rallies,
    patrones: detectarPatronesPista(acciones, rosterVisible),
    dist: distribucionCodigos([{ acciones: accionesVisibles }]),
    jugadores: Object.values(st.porJugador).filter(tieneActividad).sort((a, b) => Number(a.dorsal) - Number(b.dorsal)),
    todosJugadores
  };
}
