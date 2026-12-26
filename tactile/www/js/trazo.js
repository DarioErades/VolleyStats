import { distancia } from './geometria.js';

const MINIMO = 0.8;
const GIRO = Math.cos((48 * Math.PI) / 180);

function giro(a, q, p) {
  const v1 = { x: q.x - a.x, y: q.y - a.y };
  const v2 = { x: p.x - q.x, y: p.y - q.y };
  return (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y));
}

const separacion = (a, b, q) => {
  const largo = distancia(a, b);
  if (largo < 0.2) return distancia(a, q);
  return Math.abs((b.x - a.x) * (a.y - q.y) - (a.x - q.x) * (b.y - a.y)) / largo;
};

// Parte un arrastre continuo en toques: hay toque donde el dedo cambia de dirección o se para un momento
export function crearCortador({ pausa, alCortar }) {
  let ancla = null;
  let camino = [];
  let quieto = null;
  let espera = 0;

  const cortar = (q) => {
    const inicio = ancla;
    camino = camino.filter((p) => p.t > q.t);
    ancla = q;
    alCortar(inicio, q);
  };
  const vigilar = () => {
    clearTimeout(espera);
    espera = setTimeout(() => { if (quieto && distancia(ancla, quieto) >= MINIMO) cortar(quieto); }, pausa);
  };

  return {
    empezar(p) { ancla = p; quieto = p; camino = []; },
    get ancla() { return ancla; },
    mover(p) {
      camino.push(p);
      if (distancia(p, quieto) > 0.22) { quieto = p; vigilar(); }
      let esquina = null;
      let lejos = 0;
      for (const q of camino) {
        const s = separacion(ancla, p, q);
        const vuelta = distancia(ancla, q) > distancia(ancla, p) + 0.3 ? distancia(ancla, q) : 0;
        if (Math.max(s, vuelta) > lejos) { lejos = Math.max(s, vuelta); esquina = q; }
      }
      if (esquina && distancia(ancla, esquina) >= MINIMO && distancia(esquina, p) >= MINIMO && giro(ancla, esquina, p) < GIRO) {
        cortar(esquina);
        quieto = p;
      }
    },
    parar() { clearTimeout(espera); quieto = null; }
  };
}
