import { rival } from './geometria.js';
import { CRITERIO } from './criterio.js';
import { esDelantero, formacion, ordenDeSeis, puestoDesdeColocador, rolDePuesto } from './formaciones.js';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const ROLES_JUGADOR = ['Colocador', 'Receptor', 'Central', 'Opuesto', 'Líbero'];

export function crearPartido({ local, visitante, fecha, torneo = '', fase = '', mejorDe = 5, puntosSet = 25, puntosUltimo = 15, criterio = CRITERIO }) {
  const copiar = (e) => ({
    equipoId: e.id, nombre: e.nombre, color: e.color, entrenador: e.entrenador || '',
    jugadores: structuredClone(e.jugadores)
  });
  return {
    id: uid(), creado: Date.now(), modificado: Date.now(), fecha, torneo, fase, mejorDe,
    criterio: structuredClone(criterio), puntosSet, puntosUltimo,
    equipos: { L: copiar(local), V: copiar(visitante) },
    formaciones: { L: {}, V: {} },
    eventos: [], enCurso: []
  };
}

export const jugadorDe = (partido, eq, dorsal) =>
  partido.equipos[eq].jugadores.find((j) => j.dorsal === Number(dorsal));

// Sin puestos asignados, cualquiera que no sea titular puede hacer de líbero
export function posiblesLiberos(partido, eq, titulares) {
  const { jugadores } = partido.equipos[eq];
  const liberos = jugadores.filter((j) => j.rol === 'Líbero');
  return liberos.length ? liberos : jugadores.filter((j) => !titulares.includes(j.dorsal));
}

export const nombreCorto = (j) => (j ? (j.apellidos || j.nombre || '').split(' ')[0] : '');

// El puesto que tiene en ese momento del partido: se puede cambiar sin tocar el de la plantilla
export const rolDe = (partido, eq, dorsal, roles) => roles?.[dorsal] || jugadorDe(partido, eq, dorsal)?.rol || '';

const rotar = (a, sentido = 1) => (sentido > 0 ? [...a.slice(1), a[0]] : [a[5], ...a.slice(0, 5)]);

export const posicionColocador = (campo) => Math.max(0, campo.jugadores.indexOf(campo.colocador)) + 1;

function campoNuevo(partido, eq, { jugadores, libero, liberoSaque, colocador }, roles) {
  const deRol = jugadores.find((d) => rolDe(partido, eq, d, roles) === 'Colocador');
  return { roles, jugadores: [...jugadores], libero: libero || null, liberoSaque: (liberoSaque === undefined ? libero : liberoSaque) || null, colocador: colocador || deRol || jugadores[0] };
}

function aplicarCambio(partido, campo, { eq, sale, entra, colocador }) {
  const i = campo.jugadores.indexOf(sale);
  if (i < 0) return;
  campo.jugadores[i] = entra;
  const esColocador = (d) => rolDe(partido, eq, d, campo.roles) === 'Colocador';
  if (sale === campo.colocador) campo.colocador = campo.jugadores.find(esColocador) || entra;
  else if (esColocador(entra) && !esColocador(campo.colocador)) campo.colocador = entra;
  if (colocador && colocador !== campo.colocador && campo.jugadores.includes(colocador)) aplicarPuesto(partido, campo, { eq, dorsal: colocador, rol: 'Colocador' });
}

// Quien pasa a colocar le deja su puesto al colocador anterior
function aplicarPuesto(partido, campo, { eq, dorsal, rol }) {
  const antes = campo.jugadores.includes(dorsal) ? campo.colocador : null;
  if (rol === 'Colocador' && antes && antes !== dorsal) {
    const heredado = rolDe(partido, eq, dorsal, campo.roles);
    if (!heredado) delete campo.roles[antes];
    else if (heredado !== 'Colocador') campo.roles[antes] = heredado;
    campo.colocador = dorsal;
  } else if (dorsal === antes && rol !== 'Colocador') {
    campo.colocador = campo.jugadores.find((d) => d !== dorsal && rolDe(partido, eq, d, campo.roles) === 'Colocador') || antes;
  }
  campo.roles[dorsal] = rol;
}

const setsParaGanar = (partido) => Math.ceil(partido.mejorDe / 2);

// Todo el estado sale de repasar los eventos: deshacer o corregir un punto antiguo recoloca marcador y rotaciones
export function calcularEstado(partido, hasta = partido.eventos.length) {
  const roles = { L: {}, V: {} };
  const e = {
    roles,
    set: 0, puntos: { L: 0, V: 0 }, sets: { L: 0, V: 0 }, parciales: [], saca: null, campo: null,
    tiempos: { L: 0, V: 0 }, cambios: { L: 0, V: 0 }, setTerminado: true, terminado: false, sacoPrimero: null
  };
  for (const ev of partido.eventos.slice(0, hasta)) {
    if (ev.t === 'set') {
      // una corrección antigua puede dejar un set sin llegar a la meta: se lo queda quien iba por delante
      if (e.set && !e.setTerminado) {
        e.sets[e.puntos.L > e.puntos.V ? 'L' : 'V']++;
        e.parciales.push({ ...e.puntos });
      }
      Object.assign(e, {
        set: e.set + 1, puntos: { L: 0, V: 0 }, saca: ev.saca, sacoPrimero: ev.saca, setTerminado: false,
        tiempos: { L: 0, V: 0 }, cambios: { L: 0, V: 0 },
        campo: { L: campoNuevo(partido, 'L', ev.L, roles.L), V: campoNuevo(partido, 'V', ev.V, roles.V) }
      });
    } else if (e.setTerminado) {
      continue;
    } else if (ev.t === 'punto') {
      e.puntos[ev.gana]++;
      if (e.saca !== ev.gana) {
        e.saca = ev.gana;
        e.campo[ev.gana].jugadores = rotar(e.campo[ev.gana].jugadores);
      }
      const meta = e.set === partido.mejorDe ? partido.puntosUltimo : partido.puntosSet;
      const otro = rival(ev.gana);
      if (e.puntos[ev.gana] >= meta && e.puntos[ev.gana] - e.puntos[otro] >= 2) {
        e.sets[ev.gana]++;
        e.parciales.push({ ...e.puntos });
        e.setTerminado = true;
        e.terminado = e.sets[ev.gana] >= setsParaGanar(partido);
      }
    } else if (ev.t === 'cambio') {
      aplicarCambio(partido, e.campo[ev.eq], ev);
      e.cambios[ev.eq]++;
    } else if (ev.t === 'tiempo') {
      e.tiempos[ev.eq]++;
    } else if (ev.t === 'libero') {
      if (ev.cuando !== 'saque') e.campo[ev.eq].libero = ev.dorsal;
      if (ev.cuando !== 'recepcion') e.campo[ev.eq].liberoSaque = ev.dorsal;
    } else if (ev.t === 'rotar') {
      e.campo[ev.eq].jugadores = rotar(e.campo[ev.eq].jugadores, ev.sentido);
    } else if (ev.t === 'puesto') {
      aplicarPuesto(partido, e.campo[ev.eq], ev);
    } else if (ev.t === 'orden') {
      Object.assign(e.campo[ev.eq], { jugadores: [...ev.jugadores], colocador: ev.colocador });
    } else if (ev.t === 'saque') {
      e.saca = ev.eq;
    }
  }
  return e;
}

const esCentral = (partido, eq, dorsal, puesto, orden, roles) => {
  const rol = rolDe(partido, eq, dorsal, roles);
  if (rol) return rol === 'Central';
  return orden === 'B' ? puesto === 1 || puesto === 4 : puesto === 2 || puesto === 5;
};

export function ordenEquipo(partido, eq, campo) {
  const posCol = posicionColocador(campo);
  return ordenDeSeis(campo.jugadores.map((_, i) => rolDe(partido, eq, campo.jugadores[(posCol - 1 + i) % 6], campo.roles)));
}

// Los seis que pisan la pista: el líbero entra solo por el central zaguero, menos cuando ese central saca.
// Hay uno para los puntos que empiezan recibiendo y otro para los que empiezan sacando
export function enPista(partido, eq, campo, sirve) {
  const orden = ordenEquipo(partido, eq, campo);
  const posCol = posicionColocador(campo);
  const libero = sirve ? campo.liberoSaque : campo.libero;
  let dentro = false;
  return campo.jugadores.map((dorsal, i) => {
    const pos = i + 1;
    const puesto = puestoDesdeColocador(pos, posCol);
    const central = esCentral(partido, eq, dorsal, puesto, orden, campo.roles);
    const entraLibero = !dentro && libero && central && !esDelantero(pos) && !(sirve && pos === 1);
    if (entraLibero) dentro = true;
    return { pos, dorsal: entraLibero ? libero : dorsal, titular: dorsal,
      rol: entraLibero ? 'Líbero' : rolDe(partido, eq, dorsal, campo.roles) || rolDePuesto(orden, puesto), libero: Boolean(entraLibero) };
  });
}

export function colocar(partido, eq, campo, { fase, sirve = false, primerAtaque = false }) {
  const posColocador = posicionColocador(campo);
  const orden = ordenEquipo(partido, eq, campo);
  const base = formacion({ fase, posColocador, orden, primerAtaque, sirve, roles: campo.jugadores.map((d) => campo.roles?.[d]) });
  const propia = partido.formaciones?.[eq]?.[`${fase}-${posColocador}`];
  if (!propia) return base;
  return sirve ? { ...base, ...propia, 1: base[1] } : { ...base, ...propia };
}

export const inicioPartido = (partido, enCurso = []) =>
  partido.eventos.find((e) => e.toques?.length)?.toques[0].hora || enCurso[0]?.hora || null;

// Tiempo desde el primer saque, en segundos. Con adelanto todo se resta menos ese saque, que sigue en 0
export const segundosDe = (inicio, hora, adelanto = 0) =>
  (inicio && hora ? Math.max(0, Math.round((hora - inicio) / 1000) - Number(adelanto)) : 0);
export const reloj = (s, entre = ':') =>
  [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(entre);

export const tocaCambiarDeCampo = (estado, partido) =>
  estado.set === partido.mejorDe && Math.max(estado.puntos.L, estado.puntos.V) >= Math.ceil(partido.puntosUltimo / 2);

// L empieza a la izquierda; se cambia de campo en cada set y a mitad del último
export const ladoGirado = (estado, partido) =>
  ((estado.set + 1) % 2 === 1) !== tocaCambiarDeCampo(estado, partido);
