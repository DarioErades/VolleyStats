import { aEquipo, subzona, zona } from './geometria.js';

export const ZONAS = [[4, 3, 2], [7, 8, 9], [5, 6, 1]];
export const SUBZONAS = [['C', 'B'], ['D', 'A']];

const mapa = (grupos) => {
  const m = {};
  for (const z of ZONAS.flat()) for (const s of 'ABCD') m[z + s] = '-';
  for (const [v, sitios] of Object.entries(grupos)) sitios.split(' ').forEach((s) => { m[s] = v; });
  return m;
};

export const MAPAS = {
  Murcia: mapa({ '#': '3B', '+': '3C 3D 3A 2D 2C', '!': '4A 4B 2B 2A' }),
  Exigente: mapa({ '#': '3B', '+': '3A 3C 2C', '!': '3D 2D 2B' }),
  Flexible: mapa({ '#': '3B 3A 2C', '+': '3C 3D 2B 2D 4B', '!': '4A 4C 4D 2A 8B 8C 9C' })
};

export const CRITERIO = {
  recepcion: MAPAS.Murcia,
  defensa: null,
  saque: { '#': '-', '+': '-', '!': '!', '-': '+', '/': '/' },
  ataque: { '#': '-', '+': '-', '!': '-', '-': '+', '/': '+' }
};

export function valorPorZona(fin, eq, criterio = CRITERIO, f = 'R') {
  if (aEquipo(fin, eq).d < 0) return '/';
  const sitios = (f === 'D' && criterio.defensa) || criterio.recepcion;
  return sitios[zona(fin, eq) + subzona(fin, eq)];
}
