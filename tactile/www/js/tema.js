import { tinta } from './ui.js';

const APPS = {
  noche: { fondo: '#0f1d20', panel: '#17292d', 'panel-2': '#20373c', linea: '#345057', texto: '#f2f5ef', tenue: '#a3b8b8' },
  negro: { fondo: '#050607', panel: '#121518', 'panel-2': '#1e2328', linea: '#3a424a', texto: '#f4f6f7', tenue: '#a6afb7' },
  azul: { fondo: '#0b1730', panel: '#13233f', 'panel-2': '#1d3356', linea: '#36537f', texto: '#f1f5fb', tenue: '#a9bad6' },
  morado: { fondo: '#170f26', panel: '#221739', 'panel-2': '#31234f', linea: '#523f7d', texto: '#f6f2fb', tenue: '#bcb0d6' },
  claro: { fondo: '#e9eef0', panel: '#ffffff', 'panel-2': '#dbe4e7', linea: '#aebdc3', texto: '#14211f', tenue: '#4d6066' }
};
const VALORES = {
  oscuro: { doble: '#3ddc84', mas: '#a6e36b', excl: '#f4d35e', menos: '#f39b4a', barra: '#c79bff', error: '#ff7b75', 'sobre-valor': '#14211f' },
  claro: { doble: '#0b7a43', mas: '#3d7a11', excl: '#846500', menos: '#ab4f0f', barra: '#7336c4', error: '#c62828', 'sobre-valor': '#ffffff' }
};

const tema = (nombre, app, [suelo, ataque, libre, lineas, balon, acento], textura = 'liso') =>
  ({ nombre, app, suelo, ataque, libre, lineas, balon, acento, textura, forma: 'circulo', tamano: 1, grosor: 1 });

export const TEMAS = {
  clasico: tema('Clásico', 'noche', ['#c65f38', '#d3734a', '#1c5560', '#f7f3ea', '#ffe27a', '#ffc933']),
  pabellon: tema('Pabellón', 'noche', ['#c08a4e', '#cf9c60', '#7a4a26', '#ffffff', '#fff04d', '#ffb347'], 'parque'),
  mundial: tema('Mundial', 'azul', ['#e07b2e', '#ec9147', '#1f3f8f', '#ffffff', '#fff04d', '#ffd23f']),
  playa: tema('Playa', 'azul', ['#e9cf98', '#f1dcae', '#2a8fb0', '#1d4fa3', '#e0452b', '#ffb02e'], 'arena'),
  neon: tema('Neón', 'negro', ['#14181d', '#1c222a', '#07090b', '#19e3d2', '#f6ff3d', '#19e3d2']),
  pizarra: tema('Pizarra', 'noche', ['#2c5a45', '#35694f', '#1f3f31', '#f1f4ec', '#ffd95a', '#ffd95a']),
  cesped: tema('Césped', 'noche', ['#3c8a3f', '#489a4a', '#27602b', '#ffffff', '#fff04d', '#c5f04a'], 'franjas'),
  violeta: tema('Violeta', 'morado', ['#6d46b8', '#7f58ca', '#33215c', '#ffffff', '#ffe27a', '#ff8fc7']),
  dia: tema('Día', 'claro', ['#8fc1dc', '#a5cfe6', '#dfe9ed', '#ffffff', '#c2303a', '#0b63b5'])
};

export const NOMBRES_APP = { noche: 'Verde noche', negro: 'Negro', azul: 'Azul', morado: 'Morado', claro: 'Claro' };
export const TEXTURAS = { liso: 'Liso', parque: 'Parqué', arena: 'Arena', franjas: 'Franjas' };
export const FORMAS = { circulo: 'Círculo', camiseta: 'Camiseta', cuadrado: 'Cuadrado', hexagono: 'Hexágono' };
export const PARTES = {
  suelo: ['Suelo', ['#c65f38', '#e07b2e', '#c08a4e', '#e9cf98', '#3c8a3f', '#2f6fae', '#6d46b8', '#14181d']],
  ataque: ['Zona de ataque', ['#d3734a', '#ec9147', '#cf9c60', '#f1dcae', '#489a4a', '#4a8ac8', '#7f58ca', '#1c222a']],
  libre: ['Zona libre', ['#1c5560', '#1f3f8f', '#7a4a26', '#2a8fb0', '#27602b', '#33215c', '#8a2432', '#07090b']],
  lineas: ['Líneas del campo', ['#ffffff', '#f7f3ea', '#ffe27a', '#19e3d2', '#1d4fa3', '#14211f']],
  balon: ['Balón y flecha', ['#ffe27a', '#fff04d', '#ffffff', '#ff9d3c', '#e0452b', '#19e3d2', '#ff8fc7', '#14211f']],
  acento: ['Botones de la app', ['#ffc933', '#ff9d3c', '#ff7b75', '#ff8fc7', '#c5f04a', '#19e3d2', '#5aa9ff', '#0b63b5']]
};

const luz = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
};

// Lo que se escribe encima del suelo se aclara u oscurece solo para que se lea con cualquier color
export function variables(t) {
  const claroApp = t.app === 'claro';
  const sobre = tinta(t.suelo);
  const trazoAtaque = sobre !== '#ffffff' ? '#a3162a' : luz(t.suelo) < 85 ? '#ff7a59' : '#14211f';
  return {
    ...APPS[t.app], ...VALORES[claroApp ? 'claro' : 'oscuro'],
    suelo: t.suelo, 'suelo-ataque': t.ataque, libre: t.libre, lineas: t.lineas, balon: t.balon, acento: t.acento,
    'sobre-acento': tinta(t.acento), 'acento-texto': claroApp ? `color-mix(in srgb, ${t.acento} 65%, #000)` : t.acento,
    'sobre-suelo': sobre, 'sobre-libre': tinta(t.libre), 'trazo-ataque': trazoAtaque, grosor: t.grosor
  };
}

export const estilo = (t) => Object.entries(variables(t)).map(([k, v]) => `--${k}:${v}`).join(';');

export function aplicarTema(t) {
  const raiz = document.documentElement.style;
  Object.entries(variables(t)).forEach(([k, v]) => raiz.setProperty(`--${k}`, v));
  raiz.colorScheme = t.app === 'claro' ? 'light' : 'dark';
}
