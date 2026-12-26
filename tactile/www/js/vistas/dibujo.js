import { girar } from '../geometria.js';
import { ANILLOS } from '../jugada.js';
import { nombreCorto, jugadorDe } from '../partido.js';
import { esc, tinta } from '../ui.js';

// El dibujo va en centímetros
export const VISTA = { x: -340, y: -165, ancho: 2480, alto: 1230 };

export const aDibujo = (p, girado) => {
  const q = girado ? girar(p) : p;
  return { x: Math.round(q.x * 100), y: Math.round(q.y * 100) };
};
export const deDibujo = (p, girado) => {
  const q = { x: p.x / 100, y: p.y / 100 };
  return girado ? girar(q) : q;
};

export const suelo = `
  <rect class="libre" x="-340" y="-165" width="2480" height="1230"/>
  <rect class="zaguera" width="1800" height="900"/>
  <rect class="ataque" x="600" width="600" height="900"/>
  <g class="lineas"><rect width="1800" height="900"/><path d="M600 0v900M1200 0v900"/><path class="corta" d="M600 -110v110M1200 -110v110M600 900v110M1200 900v110"/></g>
  <g class="red"><path d="M900 -60v1020"/><circle cx="900" cy="-60" r="14"/><circle cx="900" cy="960" r="14"/></g>`;

export function anillos(eq, girado, tolerancia) {
  const izquierda = (eq === 'L') !== girado;
  const centroY = izquierda ? 600 : 300;
  const recorte = izquierda ? 'M0 0H900V900H0Z' : 'M900 0H1800V900H900Z';
  return `<clipPath id="medio"><path d="${recorte}"/></clipPath><g class="anillos" clip-path="url(#medio)">
    ${ANILLOS.map(([, ancho, fondo]) => `<ellipse cx="900" cy="${centroY}" rx="${fondo * 100 * tolerancia}" ry="${ancho * 100 * tolerancia}"/>`).join('')}
    ${ANILLOS.map(([v, , fondo]) => `<text x="${900 + (izquierda ? -1 : 1) * (fondo * 100 * tolerancia - 42)}" y="${centroY + 14}">${v}</text>`).join('')}</g>`;
}

export function fichas(partido, sitio, { girado, saca, conBalon, resaltado }) {
  return ['L', 'V'].flatMap((eq) => sitio[eq].map((j) => {
    const { x, y } = aDibujo(j.p, girado);
    const color = partido.equipos[eq].color;
    const clases = ['ficha', j.libero && 'libero', j.colocador && 'colocador', !j.delantero && 'zaguero', resaltado === `${eq}${j.dorsal}` && 'resaltada'].filter(Boolean).join(' ');
    return {
      clave: `${eq}${j.pos}`, clases, x, y,
      html: `<circle class="halo" r="66"/><circle class="disco" r="46" fill="${j.libero ? tinta(color) : color}" stroke="${j.libero ? color : tinta(color)}"/>
        <text class="numero" y="17" fill="${j.libero ? color : tinta(color)}">${j.dorsal}</text>
        <text class="nombre" y="78">${esc(nombreCorto(jugadorDe(partido, eq, j.dorsal)))}</text>
        ${j.colocador ? `<g class="marca-c" transform="translate(36 -36)"><circle r="17"/><text y="8">C</text></g>` : ''}
        ${conBalon && saca === eq && j.pos === 1 ? '<g class="balon" transform="translate(-40 -38)"><circle r="19"/><path d="M-17 -7Q0 4 17 -7M-17 8Q0 -2 17 8"/></g>' : ''}`
    };
  }));
}

export function trazos(toques, girado) {
  return toques.map((t, i) => {
    if (t.auto) return '';
    const a = aDibujo(t.ini, girado);
    const b = aDibujo(t.fin, girado);
    const reciente = i >= toques.length - 2;
    return `<g class="trazo f-${t.f} ${reciente ? '' : 'viejo'}"><path d="M${a.x} ${a.y}L${b.x} ${b.y}"/><circle cx="${b.x}" cy="${b.y}" r="${i === toques.length - 1 ? 20 : 9}"/></g>`;
  }).join('');
}
