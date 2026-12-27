import { indiceDV, rival, subzona, zona, zonaSaque } from './geometria.js';
import { calcularEstado, colocar, enPista, inicioPartido, posicionColocador, reloj, rolDe, segundosDe } from './partido.js';
import { COMBINACIONES, valorar } from './jugada.js';

const ROL_DV = { Líbero: 1, Receptor: 2, Opuesto: 3, Central: 4, Colocador: 5 };
const SIGNO = { L: '*', V: 'a' };
const LADO_COMBINACION = { X1: 'R', X2: 'L', X7: 'R', XC: 'R', CF: 'L', X5: 'R', V5: 'R', X9: 'R', X6: 'L', V6: 'L', X4: 'L', X8: 'L', V8: 'L', V0: 'R' };
const LLAMADAS = { X1: 'K1', X2: 'K2', X7: 'K7', XC: 'KC' };
const NOMBRES_LLAMADA = { K1: 'Corto delante', K2: 'Corto detras', K7: 'Alma', KC: 'Corto separado', KE: 'No hay primer tiempo' };

const dos = (n) => String(n).padStart(2, '0');
const limpio = (s) => String(s ?? '').replace(/[;\r\n]+/g, ' ').trim();
const horaTexto = (ms) => {
  const f = new Date(ms);
  return `${dos(f.getHours())}.${dos(f.getMinutes())}.${dos(f.getSeconds())}`;
};
const fechaDV = (iso) => {
  const [a, m, d] = String(iso).split('-');
  return `${m}/${d}/${a}`;
};
const colorDV = (hex) => {
  const n = parseInt(String(hex || '#ffffff').slice(1), 16);
  return ((n & 255) << 16) | (n & 0xff00) | (n >> 16);
};

const zonaBloqueo = (p, eq) => ({ 4: 4, 7: 4, 5: 4, 3: 3, 8: 3, 6: 3 }[zona(p, eq)] || 2);

// Código completo de un toque: *12AT#X5~46AH
export function codigoToque(toques, i, valor) {
  const t = toques[i];
  const previo = toques[i - 1];
  const otro = rival(t.eq);
  const c = { comb: '~~', destino: '~', ini: '~', fin: '~', sub: '~', golpe: '~', jugadores: '~' };

  if (t.f === 'S') Object.assign(c, { ini: zonaSaque(t.ini, t.eq), fin: zona(t.fin, otro), sub: subzona(t.fin, otro) });
  if (t.f === 'A') Object.assign(c, { comb: t.comb || '~~', ini: zona(t.ini, t.eq), fin: zona(t.fin, otro), sub: subzona(t.fin, otro), golpe: t.golpe || '~', jugadores: t.bloqueadores ?? '~' });
  if (t.f === 'B') Object.assign(c, { fin: zonaBloqueo(t.ini, t.eq), jugadores: previo?.bloqueadores ?? '~' });
  if (t.f === 'E') {
    const ataque = toques[i + 1]?.f === 'A' ? toques[i + 1] : null;
    const llamada = t.llamada === 'KE' ? LLAMADAS[ataque?.comb] || 'KE' : t.llamada || LLAMADAS[ataque?.comb];
    Object.assign(c, { comb: llamada || '~~', destino: COMBINACIONES[ataque?.comb]?.destino || '~' });
  }
  if ((t.f === 'R' && previo?.f === 'S') || (t.f === 'D' && previo?.f === 'A')) {
    Object.assign(c, {
      ini: t.f === 'R' ? zonaSaque(previo.ini, previo.eq) : zona(previo.ini, previo.eq),
      fin: zona(previo.fin, t.eq), sub: subzona(previo.fin, t.eq)
    });
    if (t.f === 'R' && t.linea) c.jugadores = t.linea;
  }
  if (t.f === 'D' && t.cobertura) c.golpe = 'C';
  const cola = `${c.comb}${c.destino}${c.ini}${c.fin}${c.sub}${c.golpe}${c.jugadores}`.replace(/~+$/, '');
  return `${SIGNO[t.eq]}${dos(t.j)}${t.f}${t.tempo || 'H'}${valor}${cola}`;
}

// En pantalla los huecos vacíos se pueden esconder; en el archivo van siempre
export const sinHuecos = (codigo) => codigo.replace(/~+/g, ' ');

export function codigosJugada(toques, gana, criterio) {
  const v = valorar(toques, gana, criterio);
  return toques.map((_, i) => codigoToque(toques, i, v[i]));
}

// 3, 4 o 5: receptor de la izquierda, del centro o de la derecha en una línea de tres
function lineaRecepcion(partido, estado, toque) {
  const campo = estado.campo[toque.eq];
  const sitios = colocar(partido, toque.eq, campo, { fase: 'recepcion' });
  const linea = enPista(partido, toque.eq, campo, false)
    .map((j) => ({ dorsal: j.dorsal, ...sitios[j.pos] }))
    .filter((j) => j.d > 4.5 && j.d < 7.3)
    .sort((a, b) => a.u - b.u);
  const i = linea.findIndex((j) => j.dorsal === toque.j);
  return linea.length === 3 && i >= 0 ? String(3 + i) : null;
}

function coordenadas(toques, i) {
  const t = toques[i];
  const previo = toques[i - 1];
  if (t.f === 'S' || t.f === 'A') return [indiceDV(t.ini, t.eq), '', indiceDV(t.fin, t.eq)];
  if ((t.f === 'R' || t.f === 'D') && previo && 'SA'.includes(previo.f)) {
    return [indiceDV(previo.ini, previo.eq), '', indiceDV(previo.fin, previo.eq)];
  }
  if (t.f === 'E') return [indiceDV(t.ini, t.eq), '', ''];
  return ['', '', ''];
}

function faseAtaque(toques, i, saca) {
  const t = toques[i];
  if (t.f !== 'A') return '';
  if (t.eq === saca) return 'p';
  return toques.slice(0, i).some((x) => x.f === 'A') ? 's' : 'r';
}

function lineasScout(partido, adelanto) {
  const lineas = [];
  const inicio = inicioPartido(partido);
  let hora = inicio;
  const fila = (codigo, estado, { punto = '', ataque = '', coord = ['', '', ''], ms = hora } = {}) => {
    hora = ms || hora;
    const L = estado.campo.L;
    const V = estado.campo.V;
    const segundos = segundosDe(inicio, hora, adelanto);
    lineas.push([
      codigo, punto, ataque, '', ...coord, reloj(segundos, '.'), estado.set,
      posicionColocador(L), posicionColocador(V), 1, segundos, '', ...L.jugadores, ...V.jugadores, ''
    ].join(';'));
  };

  partido.eventos.forEach((ev, n) => {
    const antes = calcularEstado(partido, n);
    const despues = calcularEstado(partido, n + 1);
    const ms = ev.hora || hora;
    if (ev.t !== 'set' && antes.setTerminado) return;
    if (ev.t === 'set') {
      for (const eq of ['L', 'V']) {
        fila(`${SIGNO[eq]}P${dos(despues.campo[eq].colocador)}>LUp`, despues, { ms });
        fila(`${SIGNO[eq]}z${posicionColocador(despues.campo[eq])}>LUp`, despues, { ms });
      }
    } else if (ev.t === 'cambio') {
      fila(`${SIGNO[ev.eq]}c${dos(ev.sale)}:${dos(ev.entra)}`, despues, { ms });
      const nuevo = despues.campo[ev.eq].colocador;
      if (nuevo !== antes.campo[ev.eq].colocador) {
        fila(`${SIGNO[ev.eq]}P${dos(nuevo)}`, despues, { ms });
        fila(`${SIGNO[ev.eq]}z${posicionColocador(despues.campo[ev.eq])}`, despues, { ms });
      }
    } else if (ev.t === 'tiempo') {
      fila(`${SIGNO[ev.eq]}T`, antes, { ms });
    } else if (ev.t === 'orden') {
      const { colocador } = despues.campo[ev.eq];
      if (colocador !== antes.campo[ev.eq].colocador) fila(`${SIGNO[ev.eq]}P${dos(colocador)}`, despues, { ms });
      fila(`${SIGNO[ev.eq]}z${posicionColocador(despues.campo[ev.eq])}`, despues, { ms });
    } else if (ev.t === 'rotar') {
      fila(`${SIGNO[ev.eq]}z${posicionColocador(despues.campo[ev.eq])}`, despues, { ms });
    } else if (ev.t === 'punto') {
      escribirPunto(partido, ev, antes, despues, fila, ms);
    }
  });
  return lineas;
}

function escribirPunto(partido, ev, antes, despues, fila, ms) {
  const { gana } = ev;
  const pierde = rival(gana);
  const toques = ev.toques.map((t) => (t.f === 'R' ? { ...t, linea: lineaRecepcion(partido, antes, t) } : t));
  const v = valorar(toques, gana, partido.criterio);
  const signoPunto = gana === antes.saca ? 'p' : 's';
  const terminal = (i) => i >= toques.length - 2 && ((v[i] === '#' && 'SAB'.includes(toques[i].f)) || v[i] === '=' || (v[i] === '/' && 'AB'.includes(toques[i].f)));

  toques.forEach((t, i) => fila(codigoToque(toques, i, v[i]), antes, {
    punto: terminal(i) ? signoPunto : '', ataque: faseAtaque(toques, i, antes.saca), coord: coordenadas(toques, i), ms: t.hora
  }));

  // Códigos verdes: el punto que se gana o se pierde sin que lo toque nadie más
  const ultimo = toques.at(-1);
  const pareja = toques.length > 1 && terminal(toques.length - 2);
  if (!ultimo || !terminal(toques.length - 1)) fila(`${SIGNO[pierde]}$$&H=`, antes, { punto: signoPunto, ms });
  else if (!pareja) fila(`${SIGNO[rival(ultimo.eq)]}$$&H${ultimo.eq === gana ? '=' : '#'}`, antes, { punto: signoPunto, ms });

  fila(`${SIGNO[gana]}p${dos(despues.puntos.L)}:${dos(despues.puntos.V)}`, antes, { ms });
  if (antes.saca !== gana) fila(`${SIGNO[gana]}z${posicionColocador(despues.campo[gana])}`, despues, { ms });
  if (despues.setTerminado) fila(`**${despues.set}set`, despues, { ms });
}

function parcialesIntermedios(partido) {
  const cortes = (set) => (set === partido.mejorDe ? [5, 10, 12] : [8, 16, 21]);
  const sets = [];
  partido.eventos.forEach((ev, n) => {
    if (ev.t === 'set') sets.push({ marcas: [], inicio: null, fin: null });
    if (ev.t !== 'punto') return;
    const e = calcularEstado(partido, n + 1);
    const s = sets.at(-1);
    s.inicio ||= ev.toques[0]?.hora || ev.hora;
    s.fin = ev.hora;
    const corte = cortes(e.set)[s.marcas.length];
    if (corte && Math.max(e.puntos.L, e.puntos.V) >= corte) s.marcas.push(`${e.puntos.L}-${e.puntos.V}`);
    if (e.setTerminado) s.final = `${e.puntos.L}-${e.puntos.V}`;
  });
  return Array.from({ length: 5 }, (_, i) => {
    const s = sets[i];
    if (!s?.final) return 'True;;;;;;';
    const minutos = s.inicio && s.fin ? Math.max(1, Math.round((s.fin - s.inicio) / 60000)) : '';
    return `True;${s.marcas[0] || ''};${s.marcas[1] || ''};${s.marcas[2] || ''};${s.final};${minutos};`;
  });
}

function lineasJugadores(partido, eq, desde) {
  const { roles } = calcularEstado(partido);
  const sets = partido.eventos.filter((e) => e.t === 'set');
  const entradas = [];
  let set = -1;
  for (const e of partido.eventos) {
    if (e.t === 'set') set++;
    if (e.t === 'cambio' && e.eq === eq) (entradas[set] ||= new Set()).add(e.entra);
    if (e.t === 'orden' && e.eq === eq) e.jugadores.forEach((d) => (entradas[set] ||= new Set()).add(d));
    if (e.t === 'libero' && e.eq === eq && e.dorsal) (entradas[set] ||= new Set()).add(e.dorsal);
  }
  const jugadores = [...partido.equipos[eq].jugadores].sort((a, b) => a.dorsal - b.dorsal);
  return jugadores.map((j, i) => {
    const puestos = Array.from({ length: 5 }, (_, s) => {
      const alineacion = sets[s]?.[eq];
      if (!alineacion) return '';
      const pos = alineacion.jugadores.indexOf(j.dorsal) + 1;
      return pos || ([alineacion.libero, alineacion.liberoSaque].includes(j.dorsal) || entradas[s]?.has(j.dorsal) ? '*' : '');
    });
    const id = `${eq}${dos(j.dorsal)}-${limpio(j.apellidos || j.nombre).slice(0, 3).toUpperCase()}`;
    const rol = rolDe(partido, eq, j.dorsal, roles[eq]);
    const especial = rol === 'Líbero' ? 'L' : '';
    return [eq === 'L' ? 0 : 1, j.dorsal, desde + i, ...puestos, id, limpio(j.apellidos || j.nombre) || `Jugador ${j.dorsal}`, j.apellidos ? limpio(j.nombre) : '', '', especial, ROL_DV[rol] || '', 'False', '', '', ''].join(';');
  });
}

export function generarDVW(partido, { adelanto = 0 } = {}) {
  const final = calcularEstado(partido);
  const ahora = new Date();
  const sello = `${fechaDV(ahora.toISOString().slice(0, 10))} ${horaTexto(ahora)}`;
  const [anio, mes] = partido.fecha.split('-').map(Number);
  const temporada = mes >= 7 ? `${anio}/${anio + 1}` : `${anio - 1}/${anio}`;
  const equipo = (eq) => {
    const e = partido.equipos[eq];
    return `${limpio(e.nombre).replace(/\s/g, '').slice(0, 3).toUpperCase()};${limpio(e.nombre)};${final.sets[eq]};${limpio(e.entrenador)};;${colorDV(e.color)};`;
  };
  const firma = (tipo) => [`${tipo}-DAY: ${sello}`, `${tipo}-IDP: DVW`, `${tipo}-PRG: Tactile Stats`, `${tipo}-REL: 0.5.1`, `${tipo}-VER: `, `${tipo}-NAM: `];

  return [
    '[3DATAVOLLEYSCOUT]', 'FILEFORMAT: 2.0', ...firma('GENERATOR'), ...firma('LASTCHANGE'),
    '[3MATCH]', `${fechaDV(partido.fecha)};;${temporada};${limpio(partido.torneo)};${limpio(partido.fase)};;;;1;1;Z;0;`, ';;;;;;;;',
    '[3TEAMS]', equipo('L'), equipo('V'),
    '[3MORE]', ';;;;;;', ';;;',
    '[3COMMENTS]', 'Hecho con Tactile Stats', '',
    '[3SET]', ...parcialesIntermedios(partido),
    '[3PLAYERS-H]', ...lineasJugadores(partido, 'L', 1),
    '[3PLAYERS-V]', ...lineasJugadores(partido, 'V', partido.equipos.L.jugadores.length + 1),
    '[3ATTACKCOMBINATION]',
    ...Object.entries(COMBINACIONES).map(([c, k]) => `${c};${k.zona};${LADO_COMBINACION[c] || 'C'};${k.tempo};${k.texto};;16711680;${k.indice};${k.destino === '~' ? '' : k.destino};${k.zaguero ? 1 : ''};`),
    '[3SETTERCALL]',
    ...Object.entries(NOMBRES_LLAMADA).map(([c, t]) => `${c};;${t};;16711680;3949;4454;4958;;;`),
    '[3WINNINGSYMBOLS]', '=~~~#~~~=~~~~~~~=/~~#~~~=/~~#~~~=~~~~~~~=~~~~~~~=~~~~~~~',
    '[3RESERVE]', '[3VIDEO]',
    '[3SCOUT]', ...lineasScout(partido, adelanto), ''
  ].join('\r\n');
}

const EXTRA_1252 = { '€': 128, '‚': 130, '„': 132, '…': 133, 'Š': 138, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '–': 150, '—': 151, 'š': 154, 'œ': 156, 'ž': 158, 'Ÿ': 159 };

// Data Volley lee los nombres en windows-1252
export function aBytes(texto) {
  return Uint8Array.from(texto, (c) => {
    const n = c.charCodeAt(0);
    if (n < 256) return n;
    if (EXTRA_1252[c]) return EXTRA_1252[c];
    const base = c.normalize('NFD').charCodeAt(0);
    return base < 256 ? base : 63;
  });
}

export function nombreArchivo(partido, extension) {
  const parte = (s) => limpio(s).normalize('NFD').replace(/[^\w ]/g, '').trim().replace(/\s+/g, '-') || 'equipo';
  return `${extension === 'dvw' ? '&' : ''}${partido.fecha} ${parte(partido.equipos.L.nombre)}-${parte(partido.equipos.V.nombre)}.${extension}`;
}
