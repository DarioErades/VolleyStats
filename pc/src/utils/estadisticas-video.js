// Del vídeo a las estadísticas: qué se le pide a Gemini y cómo se convierte su respuesta en
// puntos, sets y números. Sin DOM ni red. 'local' es nuestro equipo (A) y 'rival' el otro (B).

export const NIVELES = {
  rapido: { nombre: 'Rápido', fps: 2, duracion: 300, resolucion: 'baja', ayuda: 'Marcador y cómo acaba cada punto' },
  normal: { nombre: 'Normal', fps: 4, duracion: 180, resolucion: 'baja', ayuda: 'También saques, recepciones y ataques' },
  fino: { nombre: 'Detallado', fps: 4, duracion: 90, resolucion: 'alta', ayuda: 'Mejor para dorsales y acciones, gasta más' }
};
export const SOLAPE = 30;
export const PREVIO = 4;

const REGLAS = {
  pista: { meta: 25, metaDecisivo: 15, setDecisivo: 5, setsParaGanar: 3 },
  playa: { meta: 21, metaDecisivo: 15, setDecisivo: 3, setsParaGanar: 2 }
};

export const MOTIVOS = {
  ace: 'Saque directo',
  error_saque: 'Error de saque',
  ataque: 'Ataque ganador',
  bloqueo: 'Bloqueo',
  error_ataque: 'Error de ataque',
  otro_error: 'Otro error',
  desconocido: 'Sin identificar'
};
const TIPOS = ['saque', 'recepcion', 'colocacion', 'ataque', 'bloqueo', 'defensa'];
const EFECTOS = ['punto', 'error', 'bloqueado', 'buena', 'regular', 'mala', 'sigue'];
const EQUIPOS = ['A', 'B', '?'];

const otro = (e) => (e === 'local' ? 'rival' : e === 'rival' ? 'local' : null);
const redondear = (n) => Math.round(n * 10) / 10;
const pct = (n, total) => (total ? Math.round((n / total) * 100) : null);
const metaDelSet = (deporte, set) => {
  const r = REGLAS[deporte] || REGLAS.pista;
  return set >= r.setDecisivo ? r.metaDecisivo : r.meta;
};
export const setAcabado = (deporte, set, { local, rival }) => Math.max(local, rival) >= metaDelSet(deporte, set) && Math.abs(local - rival) >= 2;

// ---- tramos, coste y prompt ----

export function planificarTramos({ desde = 0, hasta = 0, nivel = 'normal' } = {}) {
  const { duracion } = NIVELES[nivel] || NIVELES.normal;
  const total = hasta - desde;
  if (!(total > 0)) return [];
  const n = Math.max(1, Math.ceil(total / duracion - 0.15));
  const paso = total / n;
  return Array.from({ length: n }, (_, i) => ({
    desde: redondear(desde + i * paso), hasta: redondear(i === n - 1 ? hasta : desde + (i + 1) * paso), estado: 'pendiente'
  }));
}

export const ventanaTramo = (tramo, limite = Infinity) => {
  const inicio = Math.max(0, tramo.desde - PREVIO);
  return { inicio, duracion: redondear(Math.min(limite, tramo.hasta + SOLAPE) - inicio) };
};

// Dólares por millón de tokens, tarifa oficial desde el 1 de enero de 2027
const PRECIOS = [
  [/^gemini-3\.[68]-flash(?!-lite)/, 1.5, 7.5],
  [/^gemini-3\.5-flash-lite/, 0.3, 2.5],
  [/^gemini-3\.1-flash-lite/, 0.25, 1.5],
  [/^gemini-3-flash/, 0.5, 3]
];
const TOKENS_AUDIO = 32;
const TOKENS_SALIDA_POR_MINUTO = 2500;

export const esGemini2 = (modelo) => /^gemini-[12]\b/.test(String(modelo));
export function estimarConsumo(tramos, { nivel = 'normal', modelo = '' } = {}) {
  const { fps, resolucion } = NIVELES[nivel] || NIVELES.normal;
  const alta = resolucion === 'alta';
  const porFotograma = esGemini2(modelo) ? (alta ? 258 : 66) : (alta ? 280 : 70);
  const segundos = tramos.reduce((s, t) => s + ventanaTramo(t).duracion, 0);
  const tokens = Math.round(segundos * (fps * porFotograma + TOKENS_AUDIO));
  const precio = PRECIOS.find(([patron]) => patron.test(modelo));
  const salida = (segundos / 60) * TOKENS_SALIDA_POR_MINUTO;
  return {
    peticiones: tramos.length,
    tokens,
    dolares: precio ? (tokens * precio[1] + salida * precio[2]) / 1e6 : null
  };
}

export const ESQUEMA_TRAMO = {
  type: 'OBJECT',
  properties: {
    puntos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          inicio: { type: 'NUMBER' },
          fin: { type: 'NUMBER' },
          saca: { type: 'STRING', enum: EQUIPOS },
          acciones: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                segundo: { type: 'NUMBER' },
                equipo: { type: 'STRING', enum: EQUIPOS },
                tipo: { type: 'STRING', enum: TIPOS },
                efecto: { type: 'STRING', enum: EFECTOS },
                jugador: { type: 'STRING' }
              },
              required: ['segundo', 'equipo', 'tipo', 'efecto', 'jugador']
            }
          },
          motivo: { type: 'STRING', enum: Object.keys(MOTIVOS) },
          gana: { type: 'STRING', enum: EQUIPOS },
          marcador_a: { type: 'INTEGER' },
          marcador_b: { type: 'INTEGER' },
          completo: { type: 'BOOLEAN' },
          confianza: { type: 'INTEGER' }
        },
        required: ['inicio', 'fin', 'saca', 'acciones', 'motivo', 'gana', 'marcador_a', 'marcador_b', 'completo', 'confianza']
      }
    },
    fines_de_set: { type: 'ARRAY', items: { type: 'NUMBER' } }
  },
  required: ['puntos', 'fines_de_set']
};

const describirJugadores = (jugadores, prefijo) => (jugadores || [])
  .map((j, i) => ({ id: `${prefijo}${i + 1}`, rasgo: String(j?.rasgo || '').trim() }))
  .map(({ id, rasgo }) => `${id}${rasgo ? ` = ${rasgo}` : ''}`).join('; ');

export function construirPromptTramo({ deporte = 'pista', local = {}, rival = {}, duracion = 0, conReloj = false } = {}) {
  const playa = deporte === 'playa';
  const equipo = (letra, e) => `Equipo ${letra}${e.nombre ? ` (${e.nombre})` : ''}: ${e.color || 'sin descripción'}.`;
  return [
    `Eres un estadístico profesional de ${playa ? 'vóley playa (2 contra 2)' : 'voleibol de pista (6 contra 6)'}. Mira este tramo de partido y apunta TODOS los puntos jugados, en orden.`,
    `El vídeo dura ${Math.round(duracion)} segundos.${conReloj ? ' En la franja negra de arriba está el segundo exacto del vídeo: léelo para dar los tiempos.' : ''} Todos los tiempos van en segundos desde el principio de este vídeo, con un decimal (no en minutos).`,
    '',
    'EQUIPOS. Reconócelos SIEMPRE por la ropa, nunca por el lado de la pista, porque cambian de campo:',
    `- ${equipo('A', local)}`,
    `- ${equipo('B', rival)}`,
    playa
      ? `- Jugadores: ${describirJugadores(local.jugadores, 'A')}; ${describirJugadores(rival.jugadores, 'B')}. En "jugador" escribe solo ese código, o "" si no lo distingues.`
      : '- El líbero lleva una camiseta de otro color: es del equipo de sus compañeros de campo. En "jugador" escribe solo el dorsal si lo lees con claridad, o "" si no. No adivines dorsales.',
    '',
    'QUÉ ES UN PUNTO: empieza cuando se golpea el saque y acaba cuando el balón toca el suelo, sale fuera o hay falta. No apuntes calentamientos, repeticiones a cámara lenta, balones pasados entre puntos ni tiempos muertos.',
    '- Si al empezar el vídeo ya se está jugando un punto y no se ve el saque, no lo apuntes.',
    '- Si el vídeo se corta antes de que acabe el último punto, apúntalo con completo=false.',
    '- inicio: golpeo del saque. fin: cuando se acaba la jugada.',
    '- saca: equipo que saca. Mira quién golpea el balón desde detrás de la línea de fondo.',
    '- gana: equipo que gana el punto. Fíjate también en quién lo celebra, en la señal del árbitro y en quién saca el punto siguiente. "?" si no se puede saber.',
    '- motivo: ace (saque directo o recepción que no se puede jugar), error_saque, ataque (ataque que gana el punto), bloqueo (el bloqueo gana el punto), error_ataque (ataque fuera, a la red o antena), otro_error (red, invasión, dobles, balón perdido sin ataque rival), desconocido.',
    '- marcador_a y marcador_b: puntos de A y de B que se leen en un marcador en pantalla o en el pabellón ANTES de ese punto. -1 en los dos si no se lee ninguno.',
    '- confianza: de 0 a 100, en quién saca y quién gana.',
    '',
    'ACCIONES de cada punto, en orden, solo las que ves:',
    '- saque, recepcion (primer toque tras el saque), colocacion, ataque (también fintas y toques al otro campo), bloqueo (solo si toca el balón), defensa.',
    '- efecto: punto si gana el punto, error si lo pierde, bloqueado para un ataque parado por el bloqueo que pierde el punto. Si se sigue jugando: buena, regular o mala en recepcion, colocacion y defensa (buena = el equipo puede atacar con todas sus opciones); sigue en saque, ataque y bloqueo.',
    '',
    'fines_de_set: segundos en los que se acaba un set. Vacío si no acaba ninguno.',
    'No inventes nada: es mejor "?" o "" que un dato dudoso. Si no hay ningún punto, devuelve puntos vacío.'
  ].join('\n');
}

// ---- lectura de la respuesta ----

const aEquipo = (letra) => ({ A: 'local', B: 'rival' }[letra] || null);
const aSegundos = (v) => {
  if (typeof v === 'string' && v.includes(':')) return v.split(':').reduce((s, p) => s * 60 + Number(p), 0);
  return Number(v);
};

function leerJugador(valor, equipo, deporte) {
  const texto = String(valor ?? '').trim();
  if (deporte === 'playa') {
    const m = texto.toUpperCase().match(/^([AB])([12])$/);
    return m && aEquipo(m[1]) === equipo ? m[2] : '';
  }
  const m = texto.match(/^#?(\d{1,2})$/);
  return m ? String(Number(m[1])) : '';
}

export function leerRespuestaTramo(datos, { inicio = 0, duracion = 0, deporte = 'pista' } = {}) {
  const enVideo = (v) => {
    const s = aSegundos(v);
    return Number.isFinite(s) && s >= -1 && s <= duracion + 5 ? redondear(inicio + Math.min(duracion, Math.max(0, s))) : null;
  };
  const puntos = (Array.isArray(datos?.puntos) ? datos.puntos : []).flatMap((p) => {
    const ini = enVideo(p?.inicio);
    if (ini === null) return [];
    const fin = Math.max(ini + 1, enVideo(p.fin) ?? ini + 1);
    const acciones = (Array.isArray(p.acciones) ? p.acciones : []).flatMap((a) => {
      const equipo = aEquipo(a?.equipo);
      if (!equipo || !TIPOS.includes(a.tipo)) return [];
      const t = enVideo(a.segundo) ?? ini;
      return [{
        t: Math.min(fin, Math.max(ini, t)), equipo, tipo: a.tipo,
        efecto: EFECTOS.includes(a.efecto) ? a.efecto : 'sigue',
        jugador: leerJugador(a.jugador, equipo, deporte)
      }];
    });
    const [ma, mb] = [Number(p.marcador_a ?? -1), Number(p.marcador_b ?? -1)];
    const legible = [ma, mb].every((n) => Number.isInteger(n) && n >= 0 && n <= 60);
    return [{
      inicio: ini, fin, saca: aEquipo(p.saca), gana: aEquipo(p.gana),
      motivo: MOTIVOS[p.motivo] ? p.motivo : 'desconocido',
      visto: legible ? { local: ma, rival: mb } : null,
      completo: p.completo !== false,
      confianza: Math.max(0, Math.min(100, Math.round(Number(p.confianza) || 0))),
      acciones
    }];
  });
  const finesDeSet = (Array.isArray(datos?.fines_de_set) ? datos.fines_de_set : []).map(enVideo).filter((t) => t !== null);
  return { puntos: puntos.sort((a, b) => a.inicio - b.inicio), finesDeSet };
}

// Los tramos se solapan para no partir puntos: el que sale en dos se queda una sola vez.
export function unirTramos(tramos) {
  const margen = 3;
  const candidatos = tramos.flatMap((t, i) => {
    const ultimo = !tramos[i + 1] || tramos[i + 1].estado !== 'listo';
    return (t.puntos || [])
      .filter((p) => ultimo || p.inicio < t.hasta + margen)
      .map((p, k) => ({ ...p, id: `${t.desde}-${k}`, tramo: i, propio: p.inicio >= t.desde && p.inicio < t.hasta }));
  }).sort((a, b) => a.inicio - b.inicio);

  const nota = (p) => (p.completo ? 4 : 0) + (p.gana ? 2 : 0) + (p.propio ? 1 : 0);
  const puntos = [];
  candidatos.forEach((p) => {
    const previo = puntos[puntos.length - 1];
    const comun = previo ? Math.min(previo.fin, p.fin) - p.inicio : 0;
    const repetido = previo && previo.tramo !== p.tramo
      && (p.inicio - previo.inicio < 5 || comun > 0.5 * Math.min(previo.fin - previo.inicio, p.fin - p.inicio));
    if (!repetido) puntos.push(p);
    else if (nota(p) > nota(previo)) puntos[puntos.length - 1] = p;
  });
  const finesDeSet = tramos.flatMap((t) => t.finesDeSet || []).sort((a, b) => a - b)
    .filter((t, i, lista) => !i || t - lista[i - 1] > 40);
  return { puntos, finesDeSet };
}

// ---- reconstrucción del partido ----

const GANADOR_POR_MOTIVO = { ace: (p) => p.saca, error_saque: (p) => otro(p.saca) };
const HUECO_SIN_VER = 75;

function motivoCoherente(motivo, saca, gana) {
  if (motivo === 'ace' && gana !== saca) return 'desconocido';
  if (motivo === 'error_saque' && gana === saca) return 'desconocido';
  return motivo;
}

function completarJugadoresPlaya(acciones) {
  const pareja = { 1: '2', 2: '1' };
  const ultimo = { local: {}, rival: {} };
  acciones.forEach((a) => {
    const previo = ultimo[a.equipo];
    if (!a.jugador && a.tipo === 'colocacion') a.jugador = pareja[previo.primero] || '';
    if (!a.jugador && a.tipo === 'ataque') a.jugador = pareja[previo.colocador] || previo.primero || '';
    if (['recepcion', 'defensa'].includes(a.tipo)) ultimo[a.equipo] = { primero: a.jugador };
    else if (a.tipo === 'colocacion') previo.colocador = a.jugador;
    else if (a.tipo === 'ataque') ultimo[a.equipo] = {};
  });
}

// Deja una sola acción que cierra el punto y que cuadra con quién lo gana y por qué.
export function ajustarAcciones(p, deporte = 'pista') {
  const { saca, gana, motivo } = p;
  const pierde = otro(gana);
  const suaves = { punto: 'buena', error: 'mala', bloqueado: 'mala' };
  const acciones = (p.acciones || [])
    .filter((a) => a.tipo !== 'saque' && !(a.tipo === 'recepcion' && saca && a.equipo === saca))
    .map((a) => ({ ...a, efecto: suaves[a.efecto] || a.efecto }));
  if (saca) {
    const visto = (p.acciones || []).find((a) => a.tipo === 'saque' && a.equipo === saca);
    acciones.unshift({ t: p.inicio, equipo: saca, tipo: 'saque', jugador: visto?.jugador || '', efecto: 'sigue' });
  }
  if (motivo === 'error_saque') acciones.length = Math.min(acciones.length, 1);

  const cerrar = (equipo, tipo, efecto, t = p.fin) => {
    if (!equipo) return;
    let accion = acciones.filter((a) => a.equipo === equipo && a.tipo === tipo).pop();
    if (!accion) {
      accion = { t, equipo, tipo, jugador: '' };
      acciones.push(accion);
    }
    accion.efecto = efecto;
  };
  if (motivo === 'ace') {
    cerrar(saca, 'saque', 'punto');
    acciones.splice(1, Infinity, ...acciones.slice(1).filter((a) => a.tipo === 'recepcion').slice(0, 1));
    cerrar(otro(saca), 'recepcion', 'error', p.inicio + 1);
  } else if (motivo === 'error_saque') cerrar(saca, 'saque', 'error');
  else if (motivo === 'ataque') cerrar(gana, 'ataque', 'punto');
  else if (motivo === 'error_ataque') cerrar(pierde, 'ataque', 'error');
  else if (motivo === 'bloqueo') {
    cerrar(pierde, 'ataque', 'bloqueado');
    cerrar(gana, 'bloqueo', 'punto');
  }
  if (deporte === 'playa') completarJugadoresPlaya(acciones);
  return acciones;
}

const marcadorSubeUno = (a, b) => {
  if (!a || !b) return null;
  const [l, r] = [b.local - a.local, b.rival - a.rival];
  if (l === 1 && r === 0) return 'local';
  return l === 0 && r === 1 ? 'rival' : null;
};

// Quién gana cada punto se cruza con el marcador en pantalla y con quién saca el siguiente:
// en voleibol saca siempre el que ha ganado el punto anterior.
export function reconstruirPartido({ puntos: leidos = [], finesDeSet = [] }, { deporte = 'pista', ediciones = {}, extra = [] } = {}) {
  const editados = [...leidos, ...extra]
    .map((p) => ({ ...p, ...ediciones[p.id], editado: Boolean(ediciones[p.id]) || Boolean(p.manual) }))
    .filter((p) => !p.borrado && (p.completo || p.editado || p.gana))
    .sort((a, b) => a.inicio - b.inicio);

  const puntos = [];
  let set = 1;
  let marcador = { local: 0, rival: 0 };
  let perdidos = 0;

  editados.forEach((bruto, i) => {
    const previo = editados[i - 1];
    const siguiente = editados[i + 1];
    const cortaAntes = (a, b) => {
      if (!a || !b) return false;
      if (b.nuevoSet !== undefined) return b.nuevoSet;
      const aviso = finesDeSet.some((t) => t > a.inicio + 1 && t < b.inicio + 1);
      const reinicio = a.visto && b.visto && a.visto.local + a.visto.rival >= 12 && b.visto.local + b.visto.rival <= 3;
      return Boolean(reinicio) || (aviso && Math.max(marcador.local, marcador.rival) >= metaDelSet(deporte, set) * 0.6);
    };
    if (previo && (cortaAntes(previo, bruto) || (bruto.nuevoSet !== false && setAcabado(deporte, set, marcador)))) {
      set += 1;
      marcador = { local: 0, rival: 0 };
    }

    const mismoSetVisto = bruto.visto && siguiente?.visto
      && siguiente.visto.local >= bruto.visto.local && siguiente.visto.rival >= bruto.visto.rival;
    if (bruto.visto && mismoSetVisto) {
      const salto = { local: bruto.visto.local - marcador.local, rival: bruto.visto.rival - marcador.rival };
      const suma = salto.local + salto.rival;
      const empieza = !puntos.length;
      if (empieza || (suma >= 0 && suma <= 4 && Math.abs(salto.local) <= 4)) {
        if (!empieza) perdidos += suma;
        marcador = { ...bruto.visto };
      }
    }

    const p = { ...bruto, set, antes: { ...marcador }, avisos: [] };
    const anterior = puntos[puntos.length - 1];
    if (!p.saca && anterior?.set === set && p.inicio - anterior.fin <= HUECO_SIN_VER) p.saca = anterior.gana;
    const declarado = GANADOR_POR_MOTIVO[p.motivo]?.(p) || p.gana;
    if (declarado && p.gana && declarado !== p.gana) p.avisos.push('No cuadra quién gana con cómo acaba');
    p.gana = p.gana || declarado;

    if (!ediciones[p.id]?.gana && !p.manual) {
      const porMarcador = marcadorSubeUno(p.visto, siguiente?.visto);
      const suma = (g) => ({ ...marcador, [g]: marcador[g] + 1 });
      const acabaria = p.gana && setAcabado(deporte, set, suma(p.gana));
      const seguido = siguiente && siguiente.inicio - p.fin <= HUECO_SIN_VER && !cortaAntes(p, siguiente) && !acabaria;
      const mando = porMarcador || (seguido ? siguiente.saca : null);
      if (mando && mando !== p.gana) {
        if (p.gana) {
          p.avisos.push(porMarcador ? 'Corregido con el marcador en pantalla' : 'Corregido: el punto siguiente lo saca el otro equipo');
          if (GANADOR_POR_MOTIVO[p.motivo]?.(p) !== mando) p.motivo = 'desconocido';
        }
        p.gana = mando;
      } else if (!mando && siguiente?.saca && p.gana && siguiente.saca !== p.gana && !acabaria && !cortaAntes(p, siguiente)) {
        p.avisos.push('Puede faltar algún punto después de este');
      }
    }
    p.motivo = motivoCoherente(p.motivo, p.saca, p.gana);
    if (!p.gana) p.avisos.push('No se sabe quién gana');
    if (!p.saca) p.avisos.push('No se sabe quién saca');
    if (!p.editado && p.confianza < 50) p.avisos.push('La IA no está segura');
    if (p.editado) p.avisos = p.avisos.filter((a) => a.startsWith('No se sabe'));

    if (p.gana) marcador = { ...marcador, [p.gana]: marcador[p.gana] + 1 };
    p.despues = { ...marcador };
    p.acciones = ajustarAcciones(p, deporte);
    puntos.push(p);
  });

  const sets = [];
  puntos.forEach((p) => {
    const s = sets[p.set - 1] ||= { set: p.set, puntos: 0, local: 0, rival: 0, inicio: p.inicio };
    Object.assign(s, { puntos: s.puntos + 1, local: p.despues.local, rival: p.despues.rival, fin: p.fin });
  });
  sets.forEach((s, i) => { s.acabado = Boolean(sets[i + 1]) || setAcabado(deporte, s.set, s); });
  const ganados = (e) => sets.filter((s) => s.acabado && s[e] > s[otro(e)]).length;
  return { puntos, sets, resultado: { local: ganados('local'), rival: ganados('rival') }, perdidos };
}

// ---- estadísticas ----

const nuevoRecuento = () => ({
  saque: { total: 0, puntos: 0, errores: 0 },
  recepcion: { total: 0, buenas: 0, regulares: 0, malas: 0, errores: 0 },
  ataque: { total: 0, puntos: 0, errores: 0, bloqueados: 0 },
  bloqueo: { total: 0, puntos: 0 },
  colocacion: { total: 0 },
  defensa: { total: 0, buenas: 0 }
});

function contar(r, { tipo, efecto }) {
  const c = r[tipo];
  c.total++;
  const clave = { punto: 'puntos', error: 'errores', bloqueado: 'bloqueados', buena: 'buenas', regular: 'regulares', mala: 'malas' }[efecto];
  if (clave in c) c[clave]++;
}

function cerrarRecuento(r) {
  r.ataque.pct = pct(r.ataque.puntos, r.ataque.total);
  r.ataque.eficacia = pct(r.ataque.puntos - r.ataque.errores - r.ataque.bloqueados, r.ataque.total);
  r.recepcion.pct = pct(r.recepcion.buenas, r.recepcion.total);
  r.puntos = r.saque.puntos + r.ataque.puntos + r.bloqueo.puntos;
  r.errores = r.saque.errores + r.recepcion.errores + r.ataque.errores + r.ataque.bloqueados;
  return r;
}

export const DURACIONES = [[5, 'Menos de 5 s'], [10, '5 a 10 s'], [20, '10 a 20 s'], [Infinity, 'Más de 20 s']];

export function calcularEstadisticas(partido, { set = 0 } = {}) {
  const puntos = partido.puntos.filter((p) => !set || p.set === set);
  const equipos = {};
  for (const e of ['local', 'rival']) {
    const total = nuevoRecuento();
    const jugadores = {};
    puntos.forEach((p) => p.acciones.filter((a) => a.equipo === e).forEach((a) => {
      contar(total, a);
      contar(jugadores[a.jugador] ||= nuevoRecuento(), a);
    }));
    const recibe = puntos.filter((p) => p.gana && p.saca === otro(e));
    const saca = puntos.filter((p) => p.gana && p.saca === e);
    const ganados = puntos.filter((p) => p.gana === e);
    const primeras = recibe.filter((p) => {
      const ataques = p.acciones.filter((a) => a.tipo === 'ataque');
      return p.gana === e && p.motivo === 'ataque' && ataques.length === 1;
    });
    let racha = 0;
    let mejorRacha = 0;
    puntos.forEach((p, i) => {
      racha = p.gana === e ? (puntos[i - 1]?.set === p.set ? racha : 0) + 1 : 0;
      mejorRacha = Math.max(mejorRacha, racha);
    });
    const via = (motivos) => ganados.filter((p) => motivos.includes(p.motivo)).length;
    equipos[e] = {
      ...cerrarRecuento(total),
      ganados: ganados.length,
      sideOut: { total: recibe.length, ganados: recibe.filter((p) => p.gana === e).length },
      alPrimerAtaque: primeras.length,
      conSaque: { total: saca.length, ganados: saca.filter((p) => p.gana === e).length },
      mejorRacha,
      vias: {
        ataque: via(['ataque']), bloqueo: via(['bloqueo']), ace: via(['ace']),
        erroresRival: via(['error_saque', 'error_ataque', 'otro_error']), desconocido: via(['desconocido'])
      },
      jugadores: Object.entries(jugadores)
        .map(([jugador, r]) => ({ jugador, ...cerrarRecuento(r) }))
        .sort((a, b) => (!a.jugador) - (!b.jugador) || b.puntos - a.puntos || Number(a.jugador) - Number(b.jugador))
    };
    equipos[e].sideOut.pct = pct(equipos[e].sideOut.ganados, recibe.length);
    equipos[e].conSaque.pct = pct(equipos[e].conSaque.ganados, saca.length);
  }

  const duraciones = puntos.map((p) => p.fin - p.inicio);
  const jugado = duraciones.reduce((s, d) => s + d, 0);
  const porSets = Object.values(Object.groupBy(puntos, (p) => p.set));
  const total = porSets.reduce((s, lista) => s + lista[lista.length - 1].fin - lista[0].inicio, 0);
  let minimo = 0;
  const porDuracion = DURACIONES.map(([maximo, nombre]) => {
    const suyos = puntos.filter((p) => p.fin - p.inicio >= minimo && p.fin - p.inicio < maximo);
    minimo = maximo;
    return { nombre, local: suyos.filter((p) => p.gana === 'local').length, rival: suyos.filter((p) => p.gana === 'rival').length };
  });
  return {
    puntos: puntos.length,
    ...equipos,
    ritmo: {
      media: puntos.length ? redondear(jugado / puntos.length) : 0,
      largo: puntos.reduce((m, p) => (!m || p.fin - p.inicio > m.fin - m.inicio ? p : m), null),
      jugado, total, pct: pct(jugado, total), porDuracion
    },
    porRevisar: puntos.filter((p) => p.avisos.length).length,
    evolucion: puntos.map((p) => ({ set: p.set, id: p.id, local: p.despues.local, rival: p.despues.rival }))
  };
}

// ---- paso a partido de la app ----

const RESULTADO_PISTA = {
  saque: { punto: '#', error: '=', buena: '+' },
  recepcion: { error: '=', buena: '+', regular: '!', mala: '-' },
  colocacion: { error: '=', buena: '+', regular: '!', mala: '-' },
  ataque: { punto: '#', error: '=', bloqueado: '/', buena: '+', mala: '-' },
  bloqueo: { punto: '#', error: '=', mala: '-' },
  defensa: { error: '=', buena: '+', regular: '!', mala: '-' }
};
const RESULTADO_PISTA_SIGUE = { saque: '-', recepcion: '!', colocacion: '!', ataque: '!', bloqueo: '+', defensa: '!' };

const PLAYA = {
  saque: ({ efecto }) => ({ subtipo: { punto: 'Punto (Ace)', error: 'Error' }[efecto] || 'Sigue en juego' }),
  recepcion: ({ efecto }) => ({ subtipo: { buena: 'Perfecta (3)', mala: 'Fuera de sistema (1)', error: 'Error (0)' }[efecto] || 'Buena (2)' }),
  colocacion: ({ efecto }) => ({ detalle: efecto === 'mala' ? 'Mala' : efecto === 'error' ? 'Error' : 'Buena' }),
  ataque: () => ({}),
  bloqueo: ({ efecto }) => ({ subtipo: { punto: 'Punto (Bloqueo)', error: 'Error' }[efecto] || 'Continuidad' }),
  defensa: ({ efecto }) => ({ detalle: efecto === 'buena' ? 'Buena' : efecto === 'error' ? 'Error' : 'Fuera de sistema' })
};
const SIN_NOMBRE = 'Sin identificar';

const esCierre = (a) => ['punto', 'error', 'bloqueado'].includes(a.efecto);

// Acciones de nuestro equipo en un punto y, si no lo cierran ellas, la acción suelta que lo cierra.
function accionesDelPunto(p) {
  const nuestras = p.acciones.filter((a) => a.equipo === 'local');
  const cierre = nuestras.filter(esCierre).pop();
  const lista = [...nuestras.filter((a) => a !== cierre).sort((a, b) => a.t - b.t)];
  if (cierre) return [...lista, cierre];
  if (!p.gana) return lista;
  if (p.gana === 'local') return [...lista, { t: p.fin, suelta: 'error_rival' }];
  return [...lista, { t: p.fin, suelta: ['ataque', 'bloqueo', 'ace', 'desconocido'].includes(p.motivo) ? 'acierto_rival' : 'error_propio' }];
}

const SUELTAS_PISTA = {
  error_rival: { tipo_accion: 'rival', subtipo: 'Error Rival', resultado: '=' },
  acierto_rival: { tipo_accion: 'rival', subtipo: 'Acierto Rival', resultado: '#' },
  error_propio: { tipo_accion: 'error_general', subtipo: '', resultado: '=' }
};
const SUELTAS_PLAYA = {
  error_rival: { tipo_accion: 'rival', subtipo: 'Error Rival', resultado: 'punto' },
  acierto_rival: { tipo_accion: 'rival', subtipo: 'Acierto Rival', resultado: 'error' },
  error_propio: { tipo_accion: 'error_general', subtipo: 'Error', resultado: 'error' }
};

export function aAccionesPista(partido) {
  const acciones = [];
  partido.sets.forEach((s) => {
    partido.puntos.filter((p) => p.set === s.set).forEach((p, i) => {
      const lista = accionesDelPunto(p);
      const malRecibido = p.acciones.some((a) => a.equipo === 'rival' && a.tipo === 'recepcion' && a.efecto === 'mala');
      lista.forEach((a, k) => {
        const ultima = k === lista.length - 1;
        const { local, rival } = ultima ? p.despues : p.antes;
        acciones.push({
          dorsal: 0, ...(a.suelta ? SUELTAS_PISTA[a.suelta] : {
            dorsal: Number(a.jugador) || 0, tipo_accion: a.tipo, subtipo: '',
            resultado: RESULTADO_PISTA[a.tipo][a.efecto] || (a.tipo === 'saque' && malRecibido ? '+' : RESULTADO_PISTA_SIGUE[a.tipo])
          }),
          set_numero: s.set, punto_num: i + 1, saque_inicio: p.saca || 'local', equipo_al_saque: p.saca || 'local',
          marcador_pre_local: String(p.antes.local), marcador_pre_rival: String(p.antes.rival),
          marcador_local: String(local), marcador_rival: String(rival), video_timestamp: a.t
        });
      });
    });
    if (s.acabado && s.local !== s.rival) {
      acciones.push({
        dorsal: 0, tipo_accion: 'fin_set', subtipo: 'Ganador Set', resultado: s.local > s.rival ? 'local' : 'rival',
        set_numero: s.set, marcador_local: String(s.local), marcador_rival: String(s.rival), video_timestamp: s.fin
      });
    }
  });
  return acciones;
}

export function aAccionesPlaya(partido, [jugador1, jugador2]) {
  const nombres = { 1: jugador1, 2: jugador2 };
  const acciones = [];
  partido.sets.forEach((s) => {
    const comun = { set_numero: s.set, zona_campo: '', tipo_saque: '', detalle: '' };
    partido.puntos.filter((p) => p.set === s.set).forEach((p) => {
      accionesDelPunto(p).forEach((a) => {
        acciones.push({
          ...comun, jugador_nombre: a.suelta ? jugador1 : nombres[a.jugador] || SIN_NOMBRE,
          ...(a.suelta ? SUELTAS_PLAYA[a.suelta] : {
            tipo_accion: a.tipo, subtipo: '', resultado: esCierre(a) ? a.efecto : 'continuidad', ...PLAYA[a.tipo](a)
          }),
          complejo: p.saca === 'rival' ? 'K1' : 'K2',
          marcador_local: String(p.antes.local), marcador_rival: String(p.antes.rival), video_timestamp: a.t
        });
      });
    });
    if (s.acabado && s.local !== s.rival) {
      acciones.push({
        ...comun, jugador_nombre: jugador1, complejo: 'K1', tipo_accion: 'fin_set', subtipo: 'Ganador Set',
        resultado: s.local > s.rival ? 'local' : 'rival', marcador_local: String(s.local), marcador_rival: String(s.rival), video_timestamp: s.fin
      });
    }
  });
  return acciones;
}

// En pista, un partido a medias guarda los puntos del set en juego; en playa, los sets en cuanto hay uno.
export function resultadoParaGuardar({ resultado, sets }, deporte) {
  const finalizado = Math.max(resultado.local, resultado.rival) >= REGLAS[deporte].setsParaGanar ? 1 : 0;
  const haySets = resultado.local + resultado.rival > 0;
  const enJuego = sets.at(-1)?.acabado ? null : sets.at(-1);
  const { local, rival } = finalizado || (deporte === 'playa' && haySets) ? resultado : enJuego || { local: 0, rival: 0 };
  return { resultado: `${local}-${rival}`, finalizado };
}

export const partidoDeAnalisis = (analisis) => reconstruirPartido(unirTramos(analisis.tramos), {
  deporte: analisis.deporte, ediciones: analisis.ediciones, extra: analisis.extra
});
export const nombreEnPuntos = (analisis, equipo, jugador) => {
  if (!jugador) return SIN_NOMBRE;
  if (analisis.deporte === 'playa') return analisis[equipo].jugadores?.[Number(jugador) - 1]?.nombre || `Jugador ${jugador}`;
  const ficha = analisis[equipo].jugadores?.find((j) => String(j.dorsal) === jugador);
  return ficha?.nombre ? `${jugador} · ${ficha.nombre}` : `Dorsal ${jugador}`;
};
