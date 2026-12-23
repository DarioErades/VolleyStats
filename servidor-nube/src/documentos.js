// Normaliza lo que suben los dispositivos a un formato común (el de la app de escritorio:
// fila de partidos_pista + roster + acciones_pista), que es el que usan la web y el escritorio.
// La tablet sube su exportación (stats.js → exportPayload); aquí se convierte igual que hace
// el escritorio al importar un archivo de la tablet, añadiendo el cierre de cada set (fin_set).

const texto = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : v == null ? '' : String(v).slice(0, max));
const entero = (v, def = 0) => (Number.isFinite(Number(v)) ? Math.trunc(Number(v)) : def);
const jsonTexto = (v, def) => {
  if (v == null || v === '') return def;
  if (typeof v === 'string') return v.slice(0, 200000);
  try { return JSON.stringify(v); } catch { return def; }
};

const CAMPOS_ACCION = ['dorsal', 'rotacion', 'tipo_accion', 'subtipo', 'resultado', 'set_numero', 'marcador_local', 'marcador_rival',
  'marcador_pre_local', 'marcador_pre_rival', 'equipo_al_saque', 'punto_num', 'saque_inicio', 'scouting_version', 'video_timestamp',
  'zona_origen', 'zona_destino', 'subzona_destino', 'cono_destino', 'es_favorito', 'equipo', 'codigo', 'rotacion_rival'];

function limpiarAccion(a) {
  const x = {};
  CAMPOS_ACCION.forEach((k) => { if (a[k] !== undefined) x[k] = a[k]; });
  x.dorsal = entero(x.dorsal);
  x.tipo_accion = texto(x.tipo_accion, 40);
  x.resultado = texto(x.resultado ?? '#', 20);
  x.subtipo = texto(x.subtipo, 120);
  x.set_numero = entero(x.set_numero, 1) || 1;
  x.marcador_local = String(x.marcador_local ?? '0');
  x.marcador_rival = String(x.marcador_rival ?? '0');
  if (x.subzona_destino !== undefined) x.subzona_destino = texto(x.subzona_destino, 4).toUpperCase();
  if (x.cono_destino !== undefined) x.cono_destino = entero(x.cono_destino, 0);
  return x;
}

function limpiarRoster(roster) {
  return (Array.isArray(roster) ? roster : []).slice(0, 60).map((j) => ({
    dorsal: entero(j.dorsal),
    nombre: texto(j.nombre, 160),
    apellidos: texto(j.apellidos, 160),
    posicion: texto(j.posicion, 60),
    es_libero: j.es_libero ? 1 : 0
  }));
}

export function partidoDesdeEscritorio(entrada) {
  const p = entrada.partido || {};
  const acciones = (Array.isArray(entrada.acciones) ? entrada.acciones : []).slice(0, 20000).map(limpiarAccion);
  return {
    partido: {
      fecha: texto(p.fecha, 40),
      torneo: texto(p.torneo, 200),
      fase: texto(p.fase, 120),
      equipo_nombre: texto(p.equipo_nombre, 160),
      equipo_uid: texto(p.equipo_uid, 80),
      rival_nombre: texto(p.rival_nombre, 160),
      video_tipo: texto(p.video_tipo, 20),
      video_url: texto(p.video_url, 1000),
      resultado: texto(p.resultado, 40),
      resultado_parciales: texto(p.resultado_parciales, 200),
      notas: texto(p.notas, 5000),
      finalizado: p.finalizado ? 1 : 0,
      llevar_rotaciones: p.llevar_rotaciones ? 1 : 0,
      rotaciones_iniciales: jsonTexto(p.rotaciones_iniciales, '{}'),
      calidad_ignorados: jsonTexto(p.calidad_ignorados, '[]'),
      tiempo_jugado: jsonTexto(p.tiempo_jugado, null),
      modo_scouting: ['complejo', 'avanzado'].includes(p.modo_scouting) ? p.modo_scouting : 'simple',
      rival_roster: jsonTexto(p.rival_roster, '[]'),
      rotaciones_rival: jsonTexto(p.rotaciones_rival, '{}'),
      origen_uid: texto(p.origen_uid, 80) || null
    },
    roster: limpiarRoster(entrada.roster),
    acciones
  };
}

export function partidoDesdeTablet(uid, payload) {
  const p = payload.partido || {};
  const parciales = String(p.resultado_sets || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split('-').map(Number));
  const setsLocal = parciales.filter(([l, r]) => l > r).length;
  const setsRival = parciales.filter(([l, r]) => r > l).length;

  const acciones = [];
  const cerrarSet = (setNum) => {
    const m = parciales[setNum - 1];
    if (!m) return;
    const [l, r] = m;
    acciones.push({
      dorsal: 0, rotacion: 1, tipo_accion: 'fin_set', subtipo: 'Ganador Set', resultado: l > r ? 'local' : 'rival',
      set_numero: setNum, marcador_local: String(l), marcador_rival: String(r), marcador_pre_local: String(l), marcador_pre_rival: String(r),
      equipo_al_saque: 'local', punto_num: null, saque_inicio: null, scouting_version: 2, equipo: 'local'
    });
  };
  let setActual = null;
  (Array.isArray(payload.acciones) ? payload.acciones : []).slice(0, 20000).forEach((a) => {
    const x = limpiarAccion(a);
    if (setActual !== null && x.set_numero !== setActual) cerrarSet(setActual);
    setActual = x.set_numero;
    acciones.push({ scouting_version: 2, equipo: 'local', ...x });
  });
  // Solo se cierran los sets terminados (los que tienen marcador final en resultado_sets).
  if (setActual !== null && setActual <= parciales.length) cerrarSet(setActual);

  return {
    partido: {
      fecha: texto(p.fecha, 40) || new Date().toISOString().slice(0, 10),
      torneo: '', fase: '',
      equipo_nombre: texto(p.equipo, 160) || 'Mi equipo',
      equipo_uid: texto(p.equipo_uid, 80),
      rival_nombre: texto(p.rival, 160) || 'Rival',
      video_tipo: 'ninguno', video_url: '',
      resultado: parciales.length ? `${setsLocal}-${setsRival}` : '',
      resultado_parciales: texto(p.resultado_sets, 200),
      notas: 'Apuntado en VolleyStats Tablet.',
      finalizado: p.terminado ? 1 : 0,
      llevar_rotaciones: 0, rotaciones_iniciales: '{}', calidad_ignorados: '[]',
      tiempo_jugado: payload.tiempoJugado ? JSON.stringify(payload.tiempoJugado) : null,
      modo_scouting: 'simple', rival_roster: '[]', rotaciones_rival: '{}',
      origen_uid: uid
    },
    roster: limpiarRoster(payload.roster),
    acciones
  };
}

export function equipoNormalizado(e) {
  return {
    nombre: texto(e.nombre, 160) || 'Equipo',
    abreviatura: texto(e.abreviatura, 20),
    notas: texto(e.notas, 5000),
    jugadores: (Array.isArray(e.jugadores) ? e.jugadores : []).slice(0, 80).map((j) => ({
      dorsal: entero(j.dorsal),
      nombre: texto(j.nombre, 160),
      apellidos: texto(j.apellidos, 160),
      posicion: texto(j.posicion, 60),
      es_libero: j.es_libero ? 1 : 0,
      activo: j.activo === 0 || j.activo === false ? 0 : 1
    }))
  };
}

export const UID_VALIDO = /^[\w.:-]{3,80}$/;
