import { esAccionTerminal as esTerminal, ganadorAccion } from './rallies-pista.js';
import { TIPOS_ACCION_PISTA } from './constants-pista.js';

// Texto para reconocer la acción en el aviso: set, marcador, jugador y acción (y su código).
function describir(a) {
  const quien = a.tipo_accion === 'rival' ? 'Rival' : a.tipo_accion === 'error_general' ? 'Equipo' : `${a.equipo === 'rival' ? '*' : '#'}${a.dorsal}`;
  const tipo = TIPOS_ACCION_PISTA[a.tipo_accion]?.label || a.tipo_accion;
  const marcador = a.marcador_pre_local != null ? ` · ${a.marcador_pre_local}-${a.marcador_pre_rival}` : '';
  return `Set ${a.set_numero}${marcador} · ${quien} ${tipo} ${a.resultado || ''}${a.codigo ? ` (${a.codigo})` : ''}`.trim();
}

// `key` identifica la incidencia de forma estable (código de la comprobación + acción) para que
// se pueda ignorar de forma persistente (ver `calidad_ignorados` en partidos_pista) sin que el
// texto o el orden de las comprobaciones afecte a qué se está ignorando.
function issueKey(code, actionId) {
  return `${code}:${actionId}`;
}

export function validarDatosPista(acciones, roster = [], ignorados = []) {
  const ignoradosSet = new Set(ignorados);
  const issues = [];
  const dorsales = new Set(roster.map(j => Number(j.dorsal)));
  const ordenadas = [...acciones].sort((a, b) => (a.id || 0) - (b.id || 0));

  const push = (code, level, actionId, text) => {
    const key = issueKey(code, actionId);
    if (ignoradosSet.has(key)) return;
    issues.push({ key, level, actionId, text });
  };

  // Puntos ya cerrados por una acción anterior (en el modo complejo se apuntan las dos caras de la
  // jugada: ataque bloqueado y bloqueo punto, ace y fallo de recepción...; el marcador cambia en la primera).
  const cerrados = new Map();
  const clavePunto = (a) => (a.punto_num ? `${a.set_numero}_${a.punto_num}` : null);

  for (const accion of ordenadas) {
    const rotacion = Number(accion.rotacion);
    if (!Number.isInteger(rotacion) || rotacion < 1 || rotacion > 6) {
      push('rotacion_invalida', 'error', accion.id, `${describir(accion)}: rotación inválida.`);
    }
    if (!['local', 'rival'].includes(accion.equipo_al_saque || '')) {
      push('equipo_saque_faltante', 'warning', accion.id, `${describir(accion)}: falta el equipo al saque (datos anteriores a la migración).`);
    }
    if (accion.dorsal > 0 && !dorsales.has(Number(accion.dorsal))) {
      push('dorsal_fuera_roster', 'warning', accion.id, `${describir(accion)}: el dorsal #${accion.dorsal} no está en la plantilla del partido.`);
    }

    const preLocal = Number(accion.marcador_pre_local);
    const preRival = Number(accion.marcador_pre_rival);
    const postLocal = Number(accion.marcador_local);
    const postRival = Number(accion.marcador_rival);
    const ganador = ganadorAccion(accion);
    const marcadorValido = [preLocal, preRival, postLocal, postRival].every(Number.isFinite);
    const clave = clavePunto(accion);
    const sumo = marcadorValido && (postLocal > preLocal ? 'local' : postRival > preRival ? 'rival' : null);
    const yaCerrado = clave ? cerrados.get(clave) : null;
    if (sumo && clave) cerrados.set(clave, sumo);
    if (Number(accion.scouting_version) >= 2 && ganador && marcadorValido) {
      if (!sumo && yaCerrado) {
        // la otra cara de una jugada que ya dio el punto: solo es un error si da el punto al otro equipo
        if (yaCerrado !== ganador) {
          push('marcador_incoherente', 'error', accion.id, `${describir(accion)}: da el punto a ${ganador === 'local' ? 'nuestro equipo' : 'el rival'}, pero ese punto ya se lo llevó ${yaCerrado === 'local' ? 'nuestro equipo' : 'el rival'}.`);
        }
      } else {
        const esperadoLocal = preLocal + (ganador === 'local' ? 1 : 0);
        const esperadoRival = preRival + (ganador === 'rival' ? 1 : 0);
        if (postLocal !== esperadoLocal || postRival !== esperadoRival) {
          push('marcador_incoherente', 'error', accion.id, `${describir(accion)}: el marcador no cambia como debería (${preLocal}-${preRival} → ${postLocal}-${postRival}).`);
        }
      }
    }
  }

  const ultimaRelevante = [...ordenadas].reverse().find(a => !['tiempo_muerto', 'cambio', 'fin_set'].includes(a.tipo_accion));
  if (ultimaRelevante && !esTerminal(ultimaRelevante)) {
    push('rally_abierto', 'warning', ultimaRelevante.id, `${describir(ultimaRelevante)}: el último punto está abierto (no termina en punto o error).`);
  }

  return {
    issues,
    errors: issues.filter(i => i.level === 'error').length,
    warnings: issues.filter(i => i.level === 'warning').length,
    isValid: !issues.some(i => i.level === 'error')
  };
}
