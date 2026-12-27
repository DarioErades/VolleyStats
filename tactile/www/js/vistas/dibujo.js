import { SUBZONAS, ZONAS } from '../criterio.js';
import { dePista, girar } from '../geometria.js';
import { nombreCorto, jugadorDe } from '../partido.js';
import { esperaBloqueo } from '../jugada.js';
import { claseValor, esc, tinta } from '../ui.js';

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

const TEXTURAS = {
  liso: '',
  parque: '<pattern id="textura" width="480" height="120" patternUnits="userSpaceOnUse"><path d="M0 0H480M0 30H480M0 60H480M0 90H480M120 0V30M360 30V60M220 60V90M460 90V120" stroke="#000" stroke-width="2.5" opacity=".17"/><path d="M120 0H480V30H120ZM0 60H220V90H0Z" fill="#fff" opacity=".07"/><path d="M0 30H360V60H0Z" fill="#000" opacity=".05"/></pattern>',
  arena: '<pattern id="textura" width="130" height="110" patternUnits="userSpaceOnUse"><path d="M12 14h.1M48 32h.1M95 12h.1M118 50h.1M70 66h.1M22 74h.1M104 92h.1M52 100h.1" stroke="#6b4a1c" stroke-width="6" stroke-linecap="round" opacity=".28"/><path d="M30 50h.1M80 38h.1M112 24h.1M10 98h.1M84 86h.1" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".4"/></pattern>',
  franjas: '<pattern id="textura" width="300" height="900" patternUnits="userSpaceOnUse"><path d="M0 0H150V900H0Z" fill="#fff" opacity=".09"/></pattern>'
};

export const suelo = (textura = 'liso') => `${TEXTURAS[textura] ? `<defs>${TEXTURAS[textura]}</defs>` : ''}
  <rect class="libre" x="-340" y="-165" width="2480" height="1230"/>
  <rect class="zaguera" width="1800" height="900"/>
  <rect class="ataque" x="600" width="600" height="900"/>
  ${TEXTURAS[textura] ? '<rect width="1800" height="900" fill="url(#textura)"/>' : ''}
  <g class="lineas"><rect width="1800" height="900"/><path d="M600 0v900M1200 0v900"/><path class="corta" d="M600 -110v110M1200 -110v110M600 900v110M1200 900v110"/></g>
  <g class="red"><path d="M900 -60v1020"/><circle cx="900" cy="-60" r="14"/><circle cx="900" cy="960" r="14"/></g>`;

// Las nueve zonas de cada campo con sus subzonas; en la recepción cada una enseña el símbolo que daría
export function rejilla(girado, modo, criterio, activa) {
  if (modo === 'nada' && !activa) return '';
  let lineas = '';
  let textos = '';
  for (const eq of ['L', 'V']) {
    ZONAS.forEach((filaZonas, f) => filaZonas.forEach((z, c) => {
      const centro = aDibujo(dePista({ u: c * 3 + 1.5, d: f * 3 + 1.5 }, eq), girado);
      const mapa = activa?.eq === eq ? (activa.f === 'D' && criterio.defensa) || criterio.recepcion : null;
      if (!mapa) textos += `<text class="zona-num" x="${centro.x}" y="${centro.y + 27}">${z}</text>`;
      if (modo !== 'letras' && !mapa) return;
      SUBZONAS.forEach((par, sf) => par.forEach((letra, sc) => {
        const p = aDibujo(dePista({ u: c * 3 + sc * 1.5 + 0.75, d: f * 3 + sf * 1.5 + 0.75 }, eq), girado);
        if (mapa) {
          const v = mapa[z + letra];
          lineas += `<rect class="celda ${claseValor(v)}" x="${p.x - 75}" y="${p.y - 75}" width="150" height="150"/>`;
          textos += `<text class="zona-valor" x="${p.x}" y="${p.y + 12}">${z}${letra} ${v}</text>`;
        } else textos += `<text class="zona-letra" x="${p.x}" y="${p.y + 10}">${letra}</text>`;
      }));
    }));
  }
  const finas = modo === 'letras' ? [1.5, 4.5, 7.5] : [];
  const cortes = (lista, largo, dir) => lista.map((m) => (dir === 'h' ? `M0 ${m * 100}H${largo}` : `M${m * 100} 0V${largo}`)).join('');
  return `${lineas}<path class="corte-zona" d="${cortes([3, 6], 1800, 'h')}${cortes([3, 15], 900, 'v')}"/>
    <path class="corte-sub" d="${cortes(finas, 1800, 'h')}${cortes([...finas, ...finas.map((m) => m + 9)], 900, 'v')}"/>${textos}`;
}

export const marcasCentral = (sitios, girado) => sitios.map(({ llamada, p, si }) => {
  const { x, y } = aDibujo(p, girado);
  return `<g class="central ${si ? 'si' : ''}" transform="translate(${x} ${y})"><rect x="-46" y="-34" width="92" height="68" rx="14"/><text y="13">${llamada}</text></g>`;
}).join('');

const FORMAS = {
  circulo: '<circle class="disco" r="46"',
  cuadrado: '<rect class="disco" x="-43" y="-43" width="86" height="86" rx="18"',
  hexagono: '<path class="disco" d="M0 -51L45 -26V26L0 51L-45 26V-26Z"',
  camiseta: '<path class="disco" d="M-19 -46Q0 -32 19 -46L56 -28L46 2L34 -3V46H-34V-3L-46 2L-56 -28Z"'
};

export function fichas(partido, sitio, { girado, saca, conBalon, resaltado, nombres = true, forma = 'circulo', tamano = 1 }) {
  return ['L', 'V'].flatMap((eq) => sitio[eq].map((j) => {
    const { x, y } = aDibujo(j.p, girado);
    const color = partido.equipos[eq].color;
    const clases = ['ficha', j.libero && 'libero', j.colocador && 'colocador', !j.delantero && 'zaguero', resaltado === `${eq}${j.dorsal}` && 'resaltada'].filter(Boolean).join(' ');
    return {
      clave: `${eq}${j.pos}`, clases, x, y,
      html: `<g transform="scale(${tamano})"><circle class="halo" r="66"/>${FORMAS[forma]} fill="${j.libero ? tinta(color) : color}" stroke="${j.libero ? color : tinta(color)}"/>
        <text class="numero" y="17" fill="${j.libero ? color : tinta(color)}">${j.dorsal}</text>
        ${nombres ? `<text class="nombre" y="78">${esc(nombreCorto(jugadorDe(partido, eq, j.dorsal)))}</text>` : ''}
        ${j.colocador ? `<g class="marca-c" transform="translate(36 -36)"><circle r="17"/><text y="8">C</text></g>` : ''}
        ${conBalon && saca === eq && j.pos === 1 ? '<g class="balon" transform="translate(-40 -38)"><circle r="19"/><path d="M-17 -7Q0 4 17 -7M-17 8Q0 -2 17 8"/></g>' : ''}</g>`
    };
  }));
}

export function marcaSaque(p, girado) {
  const { x, y } = aDibujo(p, girado);
  return `<g class="trazo"><circle cx="${x}" cy="${y}" r="24"/></g>`;
}

export function trazos(toques, girado, soloUltimos) {
  const visibles = toques.filter((t) => !t.auto && !t.implicito);
  return visibles.map((t, i) => {
    const ultimo = i === visibles.length - 1;
    if (soloUltimos && i < visibles.length - 2) return '';
    const a = aDibujo(t.ini, girado);
    const b = aDibujo(t.fin, girado);
    const clase = ultimo ? '' : soloUltimos ? 'tenue' : i === visibles.length - 2 ? '' : 'viejo';
    const rejuego = ultimo && esperaBloqueo(toques);
    return `<g class="trazo f-${t.f} ${clase}"><path d="M${a.x} ${a.y}L${b.x} ${b.y}"/><circle cx="${b.x}" cy="${b.y}" r="${ultimo && !rejuego ? 20 : 9}"/>${rejuego ? `<circle cx="${a.x}" cy="${a.y}" r="20"/>` : ''}</g>`;
  }).join('');
}
