import { calcularEstado, posicionColocador } from './partido.js';
import { valorar } from './jugada.js';

export const filaNueva = () => ({
  puntos: 0, errores: 0,
  S: { total: 0 }, R: { total: 0 }, E: { total: 0 }, A: { total: 0 }, B: { total: 0 }, D: { total: 0 }, F: { total: 0 }
});

export const sumar = (fila, t, v) => {
  fila[t.f].total++;
  fila[t.f][v] = (fila[t.f][v] || 0) + 1;
  if (v === '#' && 'SAB'.includes(t.f)) fila.puntos++;
  if (v === '=' || (v === '/' && 'AB'.includes(t.f))) fila.errores++;
};

export const porcentaje = (parte, total) => (total ? Math.round((parte / total) * 100) : null);
export const cuenta = (f, ...valores) => valores.reduce((n, v) => n + (f[v] || 0), 0);

export function toquesDelPartido(partido, set = 0) {
  const lista = [];
  let n = 0;
  partido.eventos.forEach((ev, evento) => {
    if (ev.t === 'set') n++;
    if (ev.t !== 'punto' || (set && n !== set)) return;
    const v = valorar(ev.toques, ev.gana, partido.criterio);
    ev.toques.forEach((t, i) => lista.push({ ...t, v: v[i], set: n, evento }));
  });
  return lista;
}

export function resumen(partido, set = 0) {
  const salida = {};
  for (const eq of ['L', 'V']) {
    salida[eq] = { equipo: filaNueva(), jugadores: new Map(), rotaciones: {} };
    for (let r = 1; r <= 6; r++) salida[eq].rotaciones[r] = { recibe: 0, cambia: 0, saca: 0, mantiene: 0 };
  }
  for (const t of toquesDelPartido(partido, set)) {
    const lado = salida[t.eq];
    if (!lado.jugadores.has(t.j)) lado.jugadores.set(t.j, filaNueva());
    sumar(lado.jugadores.get(t.j), t, t.v);
    sumar(lado.equipo, t, t.v);
  }
  partido.eventos.forEach((ev, i) => {
    if (ev.t !== 'punto') return;
    const e = calcularEstado(partido, i);
    if (set && e.set !== set) return;
    for (const eq of ['L', 'V']) {
      const r = salida[eq].rotaciones[posicionColocador(e.campo[eq])];
      if (e.saca === eq) { r.saca++; if (ev.gana === eq) r.mantiene++; }
      else { r.recibe++; if (ev.gana === eq) r.cambia++; }
    }
  });
  return salida;
}
