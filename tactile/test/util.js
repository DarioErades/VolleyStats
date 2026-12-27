import { crearPartido, calcularEstado } from '../www/js/partido.js';
import { completar, interpretar, proponerGanador } from '../www/js/jugada.js';
import { dePista } from '../www/js/geometria.js';

const plantilla = (base) => [
  ['Colocador', 1], ['Receptor', 2], ['Central', 3], ['Opuesto', 4], ['Receptor', 5], ['Central', 6], ['Líbero', 7], ['Colocador', 8], ['Opuesto', 9]
].map(([rol, n]) => ({ dorsal: base + n, nombre: `Nombre${n}`, apellidos: `Ñúñez${base + n}`, rol }));

export function partidoPrueba() {
  const p = crearPartido({
    local: { id: 'a', nombre: 'Alicante', color: '#f4f1ea', jugadores: plantilla(0) },
    visitante: { id: 'b', nombre: 'Benidorm', color: '#ffb000', jugadores: plantilla(10) },
    fecha: '2026-12-26'
  });
  p.eventos.push({
    t: 'set', saca: 'L', hora: 1e12,
    L: { jugadores: [1, 2, 3, 4, 5, 6], libero: 7, colocador: 1 },
    V: { jugadores: [11, 12, 13, 14, 15, 16], libero: 17, colocador: 11 }
  });
  return p;
}

export const en = (eq, u, d) => dePista({ u, d }, eq);

export function jugar(p, ...trazos) {
  const e = calcularEstado(p);
  let toques = [];
  for (const [ini, fin] of trazos) {
    const r = interpretar(p, e, toques, ini, fin, 1e12 + p.eventos.length * 20000 + toques.length * 1500);
    if (r.error) throw new Error(r.error);
    toques = [...toques, ...(r.previo ? [r.previo] : []), r.toque];
  }
  return { estado: e, toques };
}

export function anotar(p, ...trazos) {
  const { estado, toques } = jugar(p, ...trazos);
  const gana = proponerGanador(toques);
  p.eventos.push({ t: 'punto', gana, toques: completar(p, estado, toques, gana), hora: 1e12 + p.eventos.length * 20000 + 9000 });
  return p.eventos.at(-1);
}
