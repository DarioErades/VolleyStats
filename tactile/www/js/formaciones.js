// Sistema 5-1. Los puestos se cuentan desde el colocador en el orden de saque: 0 es el colocador y 3 el opuesto.
// Orden A: receptor junto al colocador. Orden B: central junto al colocador.
const ROLES = {
  A: ['Colocador', 'Receptor', 'Central', 'Opuesto', 'Receptor', 'Central'],
  B: ['Colocador', 'Central', 'Receptor', 'Opuesto', 'Central', 'Receptor']
};

// [metros desde la banda izquierda, metros hasta la red] para las posiciones 1 a 6
const RECEPCION = {
  A: {
    1: [[8.3, 7.4], [7.2, 6.0], [2.6, 1.0], [0.8, 1.0], [1.8, 6.3], [4.5, 6.8]],
    6: [[7.4, 6.3], [7.9, 1.0], [5.4, 0.9], [1.7, 5.8], [4.3, 6.8], [5.3, 2.6]],
    5: [[7.3, 6.4], [8.2, 1.1], [1.9, 5.8], [0.9, 0.9], [0.8, 2.6], [4.5, 6.8]],
    4: [[8.4, 8.2], [7.3, 6.0], [2.2, 1.3], [0.8, 0.8], [1.8, 6.2], [4.5, 6.8]],
    3: [[7.4, 6.3], [7.2, 1.2], [5.4, 0.8], [1.7, 5.8], [4.3, 6.7], [5.6, 8.3]],
    2: [[7.4, 6.3], [6.8, 0.8], [2.3, 5.8], [1.1, 1.0], [0.8, 8.1], [4.8, 6.8]]
  },
  B: {
    1: [[8.4, 2.4], [7.6, 1.0], [2.2, 5.8], [0.8, 1.0], [4.3, 6.8], [7.0, 6.3]],
    6: [[4.7, 6.8], [7.4, 5.8], [3.9, 0.9], [1.2, 1.0], [1.8, 6.4], [3.8, 2.5]],
    5: [[7.4, 6.4], [8.0, 1.1], [3.4, 1.0], [1.7, 5.7], [0.7, 7.4], [4.5, 6.8]],
    4: [[8.5, 8.1], [3.8, 1.2], [2.0, 5.8], [0.9, 0.8], [4.3, 6.8], [7.1, 6.3]],
    3: [[4.7, 6.8], [7.4, 5.8], [5.2, 0.8], [1.5, 1.0], [1.8, 6.4], [3.2, 8.4]],
    2: [[7.3, 6.4], [6.9, 0.8], [4.2, 1.0], [1.8, 5.8], [0.8, 8.2], [4.5, 6.8]]
  }
};

const ATAQUE = {
  delante: { Receptor: [0.9, 2.5], Central: [4.4, 2.1], Opuesto: [8.2, 2.5], Colocador: [5.4, 0.9] },
  detras: { Receptor: [4.5, 4.8], Central: [2.0, 5.8], Opuesto: [7.7, 4.6], Colocador: [5.4, 0.9] }
};
const DEFENSA = {
  delante: { Receptor: [1.5, 1.1], Central: [4.5, 1.1], Opuesto: [7.5, 1.1], Colocador: [7.5, 1.1] },
  detras: { Receptor: [4.5, 7.6], Central: [1.7, 6.2], Opuesto: [7.4, 6.2], Colocador: [7.4, 6.2] }
};

export const esDelantero = (pos) => pos >= 2 && pos <= 4;
export const puestoDesdeColocador = (pos, posColocador) => (pos - posColocador + 6) % 6;

export const rolDePuesto = (orden, puesto) => ROLES[orden][puesto];

// Los seis girados hasta dejar a uno en la posición que se pide
export function girarHasta(seis, dorsal, pos) {
  const k = (seis.indexOf(dorsal) - pos + 7) % 6;
  return seis.map((_, i) => seis[(i + k) % 6]);
}

// Reordena a los seis en 5-1 sin mover al colocador. Quien no encaja en ningún puesto ocupa los huecos
export function montar51(seis, puestoDe, colocador, orden = 'A') {
  const inicio = seis.indexOf(colocador);
  const resto = [1, 2, 3, 4, 5].map((i) => seis[(inicio + i) % 6]);
  const sacar = (i) => (i < 0 ? null : resto.splice(i, 1)[0]);
  const sitios = ROLES[orden].map((rol, i) => (i ? sacar(resto.findIndex((d) => puestoDe(d) === rol)) : colocador));
  const llenos = sitios.map((d) => d ?? resto.shift());
  return seis.map((_, i) => llenos[(i - inicio + 6) % 6]);
}

// El orden que más se parece a los puestos que tienen; si no dicen nada, el A
export function ordenDeSeis(roles) {
  const parecido = (orden) => roles.filter((rol, i) => i && rol === ROLES[orden][i]).length;
  return parecido('B') > parecido('A') ? 'B' : 'A';
}

const punto = ([u, d]) => ({ u, d });

// Quien ha cambiado de puesto ocupa el sitio de su puesto nuevo y su compañero de línea se queda el que deja
function repartir(posColocador, orden, roles) {
  const reparto = {};
  for (let pos = 1; pos <= 6; pos++) reparto[pos] = rolDePuesto(orden, puestoDesdeColocador(pos, posColocador));
  for (let pos = 1; pos <= 6; pos++) {
    const rol = roles[pos - 1];
    if (!rol || rol === reparto[pos]) continue;
    const otro = [1, 2, 3, 4, 5, 6].find((p) => p !== pos && esDelantero(p) === esDelantero(pos) && reparto[p] === rol && roles[p - 1] !== rol);
    if (otro && rol !== 'Colocador' && reparto[pos] !== 'Colocador') [reparto[pos], reparto[otro]] = [reparto[otro], reparto[pos]];
  }
  return reparto;
}

export function formacion({ fase, posColocador, orden = 'A', primerAtaque = false, sirve = false, roles = [] }) {
  const reparto = repartir(posColocador, orden, roles);
  const salida = {};
  for (let pos = 1; pos <= 6; pos++) {
    if (fase === 'recepcion') {
      salida[pos] = punto(RECEPCION[orden][posColocador][pos - 1]);
      continue;
    }
    const rol = reparto[pos];
    const linea = esDelantero(pos) ? 'delante' : 'detras';
    salida[pos] = punto((fase === 'ataque' ? ATAQUE : DEFENSA)[linea][rol]);
  }
  // Con el colocador en 1 el opuesto recibe en zona 4, así que en el primer ataque pega desde ahí
  if (fase === 'ataque' && primerAtaque && posColocador === 1 && orden === 'A') {
    const [r, o] = ['Receptor', 'Opuesto'].map((rol) => [2, 3, 4].find((pos) => reparto[pos] === rol));
    [salida[r], salida[o]] = [salida[o], salida[r]];
  }
  if (sirve) salida[1] = { u: 7.6, d: 9.9 };
  return salida;
}

export function faltasDePosicion(f) {
  const faltas = [];
  const izquierda = (a, b) => { if (f[a].u >= f[b].u) faltas.push(`${a} a la izquierda de ${b}`); };
  const delante = (a, b) => { if (f[a].d >= f[b].d) faltas.push(`${a} delante de ${b}`); };
  izquierda(4, 3); izquierda(3, 2); izquierda(5, 6); izquierda(6, 1);
  delante(4, 5); delante(3, 6); delante(2, 1);
  return faltas;
}
