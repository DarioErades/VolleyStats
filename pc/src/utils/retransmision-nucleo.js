// Lleva el marcador de la retransmisión desde el partido que se anota. Sin DOM.
// Es el mismo archivo en tablet/www/js y en pc/src/utils: si cambias uno, copia el otro.
export const DIRECCION_POR_DEFECTO = 'https://marcador.darioerades.es';
export const DURACION_VINCULO = 12 * 60 * 60 * 1000;
const ESPERAS = [2000, 5000, 10000, 15000];

const poner = (f, ms) => globalThis.setTimeout(f, ms);
const quitar = (id) => globalThis.clearTimeout(id);

export function normalizarDireccion(texto) {
  let url;
  try { url = new URL(String(texto || '').trim()); } catch { throw new Error('Escribe la dirección completa, por ejemplo https://marcador.tudominio.es'); }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost')) throw new Error('La dirección tiene que empezar por https://');
  return (url.origin + url.pathname).replace(/\/+$/, '');
}

export function normalizarCodigo(texto) {
  const codigo = String(texto || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (codigo.length !== 10) throw new Error('El código tiene 10 caracteres, como ABCDE-FGH23');
  return codigo;
}

const fallo = (mensaje, status = 0) => Object.assign(new Error(mensaje), { status });

// ---------- conexión con el servidor ----------
// leer() devuelve { direccion, codigo } y guardar() los conserva en el dispositivo.
export function crearConexion({ leer, guardar, fetch, setTimeout = poner, clearTimeout = quitar, limite = 8000 }) {
  const actual = () => ({ direccion: leer().direccion || DIRECCION_POR_DEFECTO, codigo: leer().codigo || '' });

  async function pedir({ direccion, codigo }, ruta, opciones = {}) {
    const control = new AbortController();
    const tope = setTimeout(() => control.abort(), limite);
    let r;
    let datos;
    try {
      r = await fetch(`${direccion}/api/vinculo/marcadores${ruta}`, {
        ...opciones, cache: 'no-store', signal: control.signal,
        headers: { Authorization: `Bearer ${codigo}`, ...(opciones.body ? { 'Content-Type': 'application/json' } : {}) }
      });
      datos = await r.json().catch((e) => { if (control.signal.aborted) throw e; return null; });
    } catch {
      throw fallo('Sin conexión con el marcador');
    } finally {
      clearTimeout(tope);
    }
    if (!r.ok) throw fallo(datos?.error || `El marcador ha respondido con un error ${r.status}`, r.status);
    if (!datos) throw fallo('Esa dirección no responde como un marcador');
    return datos;
  }

  async function listar(con = actual()) {
    const { marcadores } = await pedir(con, '');
    if (!Array.isArray(marcadores)) throw fallo('Esa dirección no responde como un marcador');
    return [...marcadores].sort((a, b) => Number(!!b.activo) - Number(!!a.activo));
  }

  return {
    estado: () => ({ direccion: actual().direccion, hayCodigo: !!actual().codigo }),
    listar: () => listar(),
    async conectar({ direccion, codigo }) {
      const antes = actual();
      const nueva = { direccion: normalizarDireccion(direccion) };
      const cambiaDireccion = nueva.direccion !== antes.direccion;
      nueva.codigo = !String(codigo || '').trim() && antes.codigo && !cambiaDireccion ? antes.codigo : normalizarCodigo(codigo);
      const marcadores = await listar(nueva);
      guardar(nueva);
      return { marcadores, cambiaDireccion };
    },
    enviar: (marcadorId, estado) => pedir(actual(), `/${encodeURIComponent(marcadorId)}/estado`, { method: 'PUT', body: JSON.stringify(estado) })
  };
}

// ---------- enviador ----------
// obtener() da el estado que hay que enviar ahora mismo, o null si ya no toca enviar nada.
export function crearEnviador({ obtener, enviar, alCambiar = () => {}, setTimeout = poner, clearTimeout = quitar }) {
  let confirmado = null;
  let fallido = null;
  let enVuelo = false;
  let otraVez = false;
  let reenviar = false;
  let intentos = 0;
  let espera = null;
  let envio = { estado: 'conectado', mensaje: '' };

  const mostrar = (estado, mensaje = '') => {
    if (envio.estado === estado && envio.mensaje === mensaje) return;
    envio = { estado, mensaje };
    alCambiar(envio);
  };
  const dejarDeEsperar = () => { clearTimeout(espera); espera = null; };

  async function lanzar() {
    dejarDeEsperar();
    const datos = obtener();
    if (!datos) return;
    const clave = JSON.stringify(datos);
    if (clave === confirmado) { fallido = null; intentos = 0; return mostrar('conectado'); }
    enVuelo = true;
    otraVez = false;
    if (!intentos) mostrar('enviando');
    reenviar = false;
    let error = null;
    try { await enviar(datos); } catch (e) { error = e; }
    enVuelo = false;
    if (!error) {
      confirmado = reenviar ? null : clave;
      fallido = null;
      intentos = 0;
      if (otraVez) return lanzar();
      return mostrar('conectado');
    }
    confirmado = null;
    fallido = clave;
    const status = error.status || 0;
    if (status >= 400 && status < 500 && ![408, 429].includes(status)) {
      intentos = 0;
      mostrar('error', error.message);
      if (otraVez) avisar({ forzar: reenviar });
      return;
    }
    mostrar('sin conexión', status ? error.message : '');
    espera = setTimeout(lanzar, ESPERAS[Math.min(intentos++, ESPERAS.length - 1)]);
  }

  function avisar({ forzar = false } = {}) {
    if (enVuelo) {
      otraVez = true;
      reenviar ||= forzar;
      return;
    }
    if (forzar) { confirmado = null; fallido = null; }
    if (fallido && fallido === JSON.stringify(obtener())) return;
    lanzar();
  }

  return {
    avisar,
    reintentar() { if (espera) { intentos = 0; lanzar(); } },
    envio: () => envio
  };
}

// ---------- vínculos entre partidos y marcadores ----------
// construir(partidoId, invertido) da el estado del partido, o null si no se puede leer ahora.
export function crearRetransmision({ leerVinculos, guardarVinculos, construir, enviar, agrupar = 0, ahora = Date.now, setTimeout = poner, clearTimeout = quitar }) {
  const fotos = new Map();
  const enviadores = new Map();
  const oyentes = new Set();
  const avisados = new Map();
  let abierto = null;
  let espera = null;

  const emitir = () => oyentes.forEach((f) => { try { f(); } catch { /* una vista que ya no está */ } });
  const vigente = (v) => !!v && ahora() - v.desde < DURACION_VINCULO;
  const vinculoDe = (id) => leerVinculos()[id] || null;
  const activo = (id) => { const v = vinculoDe(id); return vigente(v) ? v : null; };

  function enviadorDe(marcadorId) {
    if (!enviadores.has(marcadorId)) {
      enviadores.set(marcadorId, crearEnviador({
        obtener: () => {
          const id = Object.keys(leerVinculos()).find((k) => activo(k)?.marcadorId === marcadorId);
          return (id && fotos.get(id)) || null;
        },
        enviar: (estado) => enviar(marcadorId, estado),
        alCambiar: emitir, setTimeout, clearTimeout
      }));
    }
    return enviadores.get(marcadorId);
  }

  function leerYEnviar(id, forzar) {
    const v = activo(id);
    if (!v) return;
    let foto = null;
    try { foto = construir(id, v.invertido); } catch (e) { console.warn('No se pudo preparar el marcador', e); }
    if (!foto) return;
    fotos.set(id, foto);
    enviadorDe(v.marcadorId).avisar({ forzar });
  }

  function avisar(partidoId, { forzar = false } = {}) {
    const id = String(partidoId);
    if (!activo(id)) return;
    if (!agrupar) return leerYEnviar(id, forzar);
    avisados.set(id, forzar || avisados.get(id) || false);
    clearTimeout(espera);
    espera = setTimeout(() => {
      const lista = [...avisados];
      avisados.clear();
      lista.forEach(([k, f]) => leerYEnviar(k, f));
    }, agrupar);
  }

  function cambiar(partidoId, vinculo) {
    const id = String(partidoId);
    const otros = Object.entries(leerVinculos()).filter(([k, v]) => k !== id && vigente(v) && v.marcadorId !== vinculo?.marcadorId);
    guardarVinculos({ ...Object.fromEntries(otros), ...(vinculo ? { [id]: vinculo } : {}) });
    fotos.delete(id);
    if (vinculo) leerYEnviar(id, true);
    emitir();
  }

  return {
    avisar,
    vincular: (id, { marcadorId, nombre, equipos, invertido }) => cambiar(id, { marcadorId, nombre, equipos, invertido: !!invertido, desde: ahora() }),
    intercambiar(id) { const v = activo(id); if (v) cambiar(id, { ...v, invertido: !v.invertido }); },
    desvincular: (id) => cambiar(id, null),
    desvincularTodo() { guardarVinculos({}); fotos.clear(); emitir(); },
    enviarAhora: (id) => leerYEnviar(String(id), true),
    abrir(id) { abierto = id; avisar(id, { forzar: true }); },
    volver() { if (abierto != null) avisar(abierto, { forzar: true }); },
    reconectado: () => enviadores.forEach((e) => e.reintentar()),
    previsualizar: (id, invertido) => construir(String(id), invertido),
    estado(id) {
      const vinculo = vinculoDe(id);
      const v = activo(id);
      return { vinculo: v, caducado: !!vinculo && !v, envio: v ? enviadorDe(v.marcadorId).envio() : null };
    },
    suscribir(f) { oyentes.add(f); return () => oyentes.delete(f); }
  };
}

// ---------- ayudas para elegir el equipo ----------
const simplificar = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Cuál de los dos equipos del marcador es el nuestro (0 o 1), o null si el nombre no lo aclara.
export function equipoQueCoincide(nuestro, equipos) {
  const iguales = [0, 1].filter((i) => simplificar(nuestro) && simplificar(equipos[i]?.nombre) === simplificar(nuestro));
  return iguales.length === 1 ? iguales[0] : null;
}

export const textoMarcador = ({ puntos, sets }) => [...sets, puntos].map((p) => p.join('-')).join(' · ');

// El marcador ya lleva algo que no es lo de este partido.
export function sustituyeMarcador(marcador, partido) {
  const vacio = !marcador.sets.length && !marcador.puntos.some(Boolean);
  return !vacio && textoMarcador(marcador) !== textoMarcador(partido);
}
