// La pista se guarda siempre con el equipo L a la izquierda: x de 0 a 18 y de 0 a 9, con la red en x = 9.
export const LARGO = 18;
export const ANCHO = 9;
export const RED = 9;

export const rival = (eq) => (eq === 'L' ? 'V' : 'L');
export const ladoDe = (p) => (p.x < RED ? 'L' : 'V');
export const distancia = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// u: metros desde la banda izquierda mirando a la red; d: metros hasta la red (negativo si está en el otro campo)
export const aEquipo = (p, eq) => (eq === 'L' ? { u: p.y, d: RED - p.x } : { u: ANCHO - p.y, d: p.x - RED });
export const dePista = ({ u, d }, eq) => (eq === 'L' ? { x: RED - d, y: u } : { x: RED + d, y: ANCHO - u });

export const girar = (p) => ({ x: LARGO - p.x, y: ANCHO - p.y });

export const dentro = (p, margen = 0.12) =>
  p.x >= -margen && p.x <= LARGO + margen && p.y >= -margen && p.y <= ANCHO + margen;

const REJILLA = [[4, 3, 2], [7, 8, 9], [5, 6, 1]];
const tope = (v, max) => Math.max(0, Math.min(max, v));

export function zona(p, eq) {
  const { u, d } = aEquipo(p, eq);
  return REJILLA[tope(Math.floor(d / 3), 2)][tope(Math.floor(u / 3), 2)];
}

export function subzona(p, eq) {
  const { u, d } = aEquipo(p, eq);
  const derecha = tope(u, 8.99) % 3 >= 1.5;
  const fondo = tope(d, 8.99) % 3 >= 1.5;
  if (fondo) return derecha ? 'A' : 'D';
  return derecha ? 'B' : 'C';
}

export function zonaSaque(p, eq) {
  const { u } = aEquipo(p, eq);
  return [5, 7, 6, 9, 1][tope(Math.floor(u / 1.8), 4)];
}

// Índice de la rejilla 100×101 de Data Volley, con el equipo que toca siempre en la mitad de abajo
export function indiceDV(p, eq) {
  const { u, d } = aEquipo(p, eq);
  const col = Math.max(1, Math.min(100, Math.floor((u / 9) * 80) + 11));
  const fila = Math.max(1, Math.min(101, Math.floor(((9 - d) / 18) * 81) + 11));
  return String(col + (fila - 1) * 100).padStart(4, '0');
}
