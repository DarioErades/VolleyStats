import * as almacen from './almacen.js';
import { calcularEstado } from './partido.js';

export const SERVIDOR = 'https://voley.darioerades.es';
const ESPERAS = [2000, 4000, 8000, 15000, 30000];

// Lo último que el servidor ha confirmado de cada partido: de ahí sale qué hay que mandar
const confirmado = new Map();
const pendientes = new Set();
const oyentes = new Set();
let situacion = 'aldia';
let detalle = '';
let ocupado = false;
let fallos = 0;
let espera = null;

export function enlace() {
  const d = almacen.ajustes().directo;
  return d?.token && !d.clubId ? d : null;
}
export const urlEntrenador = () => (enlace() ? `${enlace().servidor}/directo#${enlace().codigo}` : '');
export const seEmite = (p) => Boolean(enlace() && p?.directo);

export function estadoDirecto(p) {
  if (!enlace() || (p && !p.directo)) return { clave: 'apagado', texto: 'No se está emitiendo' };
  if (situacion === 'sinred') return { clave: 'sinred', texto: 'Sin conexión. Se guarda aquí y se manda solo al volver' };
  if (situacion === 'error') return { clave: 'error', texto: detalle };
  if (situacion === 'enviando') return { clave: 'aldia', texto: 'Enviando' };
  return { clave: 'aldia', texto: 'En directo' };
}
export function alCambiarDirecto(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}
function situar(nueva, texto = '') {
  situacion = nueva;
  detalle = texto;
  oyentes.forEach((fn) => fn());
}

async function pedir(metodo, ruta, cuerpo, { servidor, token } = enlace()) {
  const cabeceras = { 'Content-Type': 'application/json' };
  if (token) cabeceras.Authorization = `Bearer ${token}`;
  let body = cuerpo && JSON.stringify(cuerpo);
  if (body?.length > 2048 && 'CompressionStream' in window) {
    body = await new Response(new Blob([body]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    cabeceras['Content-Encoding'] = 'gzip';
  }
  const r = await fetch(servidor + ruta, { method: metodo, headers: cabeceras, body, signal: AbortSignal.timeout(15000) });
  const datos = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(new Error(datos?.error || `Error ${r.status}`), { status: r.status });
  return datos;
}

// La tablet consigue su código sola la primera vez que se abre Directo
export async function crearCodigo() {
  const servidor = almacen.ajustes().servidorDirecto || SERVIDOR;
  const { token, codigo } = await pedir('POST', '/api/directo', null, { servidor });
  confirmado.clear();
  await almacen.guardarAjustes({ directo: { servidor, token, codigo, auto: enlace()?.auto ?? true, enviados: {} } });
  fallos = 0;
  situar('aldia');
  almacen.partidos().filter((p) => seEmite(p) && !calcularEstado(p).terminado).forEach(programar);
}

export async function cambiarCodigo() {
  try {
    await guardarEnlace(await pedir('POST', '/api/directo/codigo'));
  } catch (e) {
    if (e.status !== 401) throw e;
    await crearCodigo();
  }
}

export const guardarEnlace = (cambios) => almacen.guardarAjustes({ directo: { ...enlace(), ...cambios } });

export function prepararEnvio(p, previo) {
  const { fecha, torneo, fase, mejorDe, puntosSet, puntosUltimo, criterio, equipos } = p;
  const ficha = JSON.stringify({ fecha, torneo, fase, mejorDe, puntosSet, puntosUltimo, criterio, equipos });
  const eventos = p.eventos.map((e) => JSON.stringify(e));
  let desde = 0;
  while (previo && desde < eventos.length && eventos[desde] === previo.eventos[desde]) desde++;
  const { set, puntos, sets, terminado } = calcularEstado(p);
  return {
    copia: { ficha, eventos },
    cuerpo: {
      version: previo?.version ?? null, desde, eventos: structuredClone(p.eventos.slice(desde)), enCurso: structuredClone(p.enCurso || []),
      marcador: { set, puntos, sets, terminado }, ...(previo?.ficha === ficha ? {} : { ficha: JSON.parse(ficha) })
    }
  };
}

async function mandar(p) {
  const { copia, cuerpo } = prepararEnvio(p, confirmado.get(p.id));
  const { modificado } = p;
  const { version } = await pedir('POST', `/api/directo/partidos/${encodeURIComponent(p.id)}`, cuerpo);
  confirmado.set(p.id, { ...copia, version });
  if (enlace()) enlace().enviados[p.id] = modificado;
}

async function vaciar() {
  if (ocupado || !enlace()) return;
  ocupado = true;
  clearTimeout(espera);
  while (pendientes.size && enlace()) {
    const [id] = pendientes;
    pendientes.delete(id);
    const p = almacen.partido(id);
    if (!seEmite(p)) continue;
    try {
      if (situacion === 'aldia') situar('enviando');
      await mandar(p);
      fallos = 0;
    } catch (e) {
      if (e.status === 409 && confirmado.delete(id)) { pendientes.add(id); continue; }
      if (e.status === 401) situar('error', 'Este código ya no vale. Pulsa «Código nuevo»');
      else if (e.status >= 400 && e.status < 500 && ![408, 409, 429].includes(e.status)) situar('error', e.message);
      else {
        pendientes.add(id);
        situar('sinred');
        espera = setTimeout(vaciar, ESPERAS[Math.min(fallos++, ESPERAS.length - 1)]);
      }
      ocupado = false;
      return;
    }
  }
  ocupado = false;
  if (enlace()) {
    situar('aldia');
    guardarEnlace({}).catch(() => {});
  }
}

function programar(p) {
  if (!seEmite(p)) return;
  pendientes.add(p.id);
  if (situacion === 'sinred') return;
  clearTimeout(espera);
  espera = setTimeout(vaciar, 120);
}

export function emitir(p, si = true) {
  p.directo = si;
  if (!si) {
    pendientes.delete(p.id);
    confirmado.delete(p.id);
    if (enlace()) pedir('DELETE', `/api/directo/partidos/${encodeURIComponent(p.id)}`).catch(() => {});
  }
  return almacen.guardarPartido(p).finally(() => oyentes.forEach((fn) => fn()));
}

export function alAbrirPartido(p) {
  if (enlace()?.auto && p.directo == null && !calcularEstado(p).terminado) emitir(p);
  else programar(p);
}

export function iniciarDirecto() {
  almacen.alGuardarPartido(programar);
  window.addEventListener('online', () => { fallos = 0; vaciar(); });
  const enviados = enlace()?.enviados || {};
  almacen.partidos().filter((p) => seEmite(p) && p.modificado > (enviados[p.id] || 0)).forEach(programar);
}
