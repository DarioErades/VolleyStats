// Lógica pura de marcador, saque y rotación del scouting de pista (sin DOM ni estado global).

// La rotación R es la posición del colocador (R6 = colocador en P6...). Al rotar el equipo
// pasa de P6 a P5, P4... P1 y vuelve a P6. El lineup guardado es la colocación con el
// colocador en P1 (R1); al fijar titulares se "deshace" la rotación r.
export const rotarAdelante = (r) => (r === 1 ? 6 : r - 1);
export const rotarAtras = (r) => (r === 6 ? 1 : r + 1);
export const giros = (r) => (7 - r) % 6;
export const slotEnPosicion = (posNum, r) => ((posNum - 1 + giros(r)) % 6) + 1;

// Quién anota con una acción y cómo queda normalizada (resultado y subtipo).
export function resolverPunto(tipoAccion, resultado, subtipo) {
  let anota = null;
  if (tipoAccion === 'rival') {
    if (resultado === '#' || subtipo === 'Acierto Rival') {
      anota = 'rival'; resultado = '#'; subtipo = subtipo || 'Acierto Rival';
    } else if (resultado === '=' || subtipo === 'Error Rival') {
      anota = 'local'; resultado = '='; subtipo = subtipo || 'Error Rival';
    }
  } else if (tipoAccion === 'error_general') {
    anota = 'rival'; // el error general del equipo suma punto al rival
  } else if (resultado === '#' && ['ataque', 'saque', 'bloqueo'].includes(tipoAccion)) {
    anota = 'local'; // solo ataque, saque o bloqueo ganadores dan punto directo
  } else if (resultado === '=') {
    anota = 'rival'; // cualquier error propio suma punto al rival
  } else if (resultado === '/' && (tipoAccion === 'ataque' || tipoAccion === 'bloqueo')) {
    anota = 'rival'; // ataque bloqueado o falta de red en bloqueo (DataVolley B/)
  }
  return { anota, resultado, subtipo };
}

// Aplica un punto al estado: marcador, quién saca y rotación (al recuperar el saque se rota).
export function aplicarPunto({ marcadorLocal, marcadorRival, equipoAlSaque, rotacionActual }, anota) {
  const s = { marcadorLocal, marcadorRival, equipoAlSaque, rotacionActual };
  if (anota === 'local') {
    s.marcadorLocal++;
    if (s.equipoAlSaque === 'rival') s.rotacionActual = rotarAdelante(s.rotacionActual);
    s.equipoAlSaque = 'local';
  } else if (anota === 'rival') {
    s.marcadorRival++;
    s.equipoAlSaque = 'rival';
  } else if (!s.equipoAlSaque) {
    s.equipoAlSaque = 'local';
  }
  return s;
}

export function desplazarRotacion(r, delta) {
  let actual = Number(r) || 1;
  const pasos = Math.trunc(delta) || 0;
  if (pasos > 0) for (let i = 0; i < pasos; i++) actual = rotarAdelante(actual);
  else if (pasos < 0) for (let i = 0; i < -pasos; i++) actual = rotarAtras(actual);
  return actual;
}

const SIN_RALLY_SET = ['tiempo_muerto', 'cambio', 'fin_set'];

export function ganadorDeAccionEquipo(a) {
  if (!a || SIN_RALLY_SET.includes(a.tipo_accion)) return null;
  const { anota } = resolverPunto(a.tipo_accion, a.resultado, a.subtipo);
  if (!anota || a.equipo !== 'rival') return anota;
  return anota === 'local' ? 'rival' : 'local';
}

export function recalcularSet(accionesDelSet, { saqueInicial = null, rotacionInicial = null, rotacionRivalInicial = null } = {}) {
  const orden = [...(accionesDelSet || [])].sort((a, b) => (a.id || 0) - (b.id || 0));
  const finSet = orden.find((a) => a.tipo_accion === 'fin_set') || null;
  const resto = orden.filter((a) => a.tipo_accion !== 'fin_set');
  const jugadas = resto.filter((a) => !SIN_RALLY_SET.includes(a.tipo_accion));
  const primeraJugada = jugadas[0] || null;

  let marcadorLocal = primeraJugada && Number(primeraJugada.scouting_version) >= 2 && Number.isFinite(Number(primeraJugada.marcador_pre_local))
    ? Number(primeraJugada.marcador_pre_local)
    : 0;
  let marcadorRival = primeraJugada && Number(primeraJugada.scouting_version) >= 2 && Number.isFinite(Number(primeraJugada.marcador_pre_rival))
    ? Number(primeraJugada.marcador_pre_rival)
    : 0;
  let equipoAlSaque = saqueInicial
    || (['local', 'rival'].includes(primeraJugada?.saque_inicio) ? primeraJugada.saque_inicio : null)
    || (primeraJugada?.tipo_accion === 'recepcion' ? (primeraJugada.equipo === 'rival' ? 'local' : 'rival') : null)
    || (primeraJugada?.tipo_accion === 'saque' ? (primeraJugada.equipo === 'rival' ? 'rival' : 'local') : null)
    || 'local';
  let rotacion = rotacionInicial ?? (Number(primeraJugada?.rotacion) || Number(resto[0]?.rotacion) || 1);
  let rotacionRival = rotacionRivalInicial ?? (primeraJugada?.rotacion_rival != null ? Number(primeraJugada.rotacion_rival) : null);
  let girosLocal = 0;
  let girosRival = 0;

  const conNumero = jugadas.length > 0 && jugadas.every((a) => Number(a.punto_num) > 0);
  const segmentos = [];
  if (conNumero) {
    const porPunto = new Map();
    resto.forEach((a) => {
      if (SIN_RALLY_SET.includes(a.tipo_accion)) {
        segmentos.push({ tipo: 'suelta', accion: a });
        return;
      }
      const n = Number(a.punto_num);
      let seg = porPunto.get(n);
      if (!seg) {
        seg = { tipo: 'rally', acciones: [] };
        porPunto.set(n, seg);
        segmentos.push(seg);
      }
      seg.acciones.push(a);
    });
  } else {
    let actual = [];
    resto.forEach((a) => {
      if (SIN_RALLY_SET.includes(a.tipo_accion)) {
        if (actual.length) { segmentos.push({ tipo: 'rally', acciones: actual }); actual = []; }
        segmentos.push({ tipo: 'suelta', accion: a });
        return;
      }
      actual.push(a);
      if (ganadorDeAccionEquipo(a)) {
        segmentos.push({ tipo: 'rally', acciones: actual });
        actual = [];
      }
    });
    if (actual.length) segmentos.push({ tipo: 'rally', acciones: actual });
  }

  const cambios = [];
  const registrarCambio = (accion, propuestos) => {
    const diff = {};
    for (const [k, v] of Object.entries(propuestos)) {
      if (String(accion[k] ?? '') !== String(v ?? '')) diff[k] = v;
    }
    if (Object.keys(diff).length > 0) cambios.push({ id: accion.id, data: diff });
  };

  for (const seg of segmentos) {
    if (seg.tipo === 'suelta') {
      const a = seg.accion;
      const prop = {
        marcador_pre_local: marcadorLocal,
        marcador_pre_rival: marcadorRival,
        marcador_local: marcadorLocal,
        marcador_rival: marcadorRival,
        equipo_al_saque: equipoAlSaque,
        rotacion
      };
      if (rotacionRival != null) prop.rotacion_rival = rotacionRival;
      registrarCambio(a, prop);
      continue;
    }

    const lista = seg.acciones;
    const saqueInicio = equipoAlSaque;
    const pre = { local: marcadorLocal, rival: marcadorRival };
    const rotPre = rotacion;
    const rotRivalPre = rotacionRival;

    let cierreIdx = -1;
    let ganador = null;
    for (let i = 0; i < lista.length; i++) {
      const g = ganadorDeAccionEquipo(lista[i]);
      if (g) { cierreIdx = i; ganador = g; break; }
    }

    if (ganador) {
      const post = aplicarPunto({ marcadorLocal: pre.local, marcadorRival: pre.rival, equipoAlSaque: saqueInicio, rotacionActual: rotPre }, ganador);
      if (ganador === 'local' && saqueInicio === 'rival') girosLocal++;
      if (ganador === 'rival' && saqueInicio === 'local') {
        girosRival++;
        if (rotacionRival != null) rotacionRival = rotarAdelante(rotacionRival);
      }
      marcadorLocal = post.marcadorLocal;
      marcadorRival = post.marcadorRival;
      equipoAlSaque = post.equipoAlSaque;
      rotacion = post.rotacionActual;
    }

    const postScore = { local: marcadorLocal, rival: marcadorRival };
    lista.forEach((a, i) => {
      const antes = cierreIdx < 0 || i <= cierreIdx ? pre : postScore;
      const despues = cierreIdx < 0 || i < cierreIdx ? pre : postScore;
      const saqueTras = cierreIdx < 0 || i < cierreIdx ? saqueInicio : equipoAlSaque;
      const prop = {
        marcador_pre_local: antes.local,
        marcador_pre_rival: antes.rival,
        marcador_local: despues.local,
        marcador_rival: despues.rival,
        equipo_al_saque: saqueTras,
        saque_inicio: saqueInicio,
        rotacion: rotPre
      };
      if (rotRivalPre != null) prop.rotacion_rival = rotRivalPre;
      registrarCambio(a, prop);
    });
  }

  if (finSet) {
    registrarCambio(finSet, {
      marcador_local: String(marcadorLocal),
      marcador_rival: String(marcadorRival),
      resultado: marcadorLocal >= marcadorRival ? 'local' : 'rival',
      equipo_al_saque: equipoAlSaque,
      rotacion
    });
  }

  return {
    cambios,
    estadoFinal: {
      marcadorLocal,
      marcadorRival,
      equipoAlSaque,
      rotacion,
      rotacionRival,
      girosLocal,
      girosRival
    }
  };
}
