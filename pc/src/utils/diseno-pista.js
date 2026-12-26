// Diseño del scouting de pista: los módulos (ventanas) que se ven, en qué columna y con qué tamaño.
// Lógica pura: el guardado (preferencias) y el DOM viven en scouting-pista.js.
//
// diseño = { anchoIzq: px, columnas: { izq: [modulo], der: [modulo] } }
// modulo = { id, alto: 'auto' | 'llenar' | px, min: bool }

// modos: en qué modo de scouting existe. obligatorio: modos en los que no se puede quitar.
export const MODULOS_PISTA = {
  video: { titulo: 'Vídeo', icono: 'video', alto: 'llenar' },
  // con el módulo a la vista el marcador sale de la barra superior (en el modo toma, esa barra se oculta)
  marcador: { titulo: 'Marcador', icono: 'trofeo', alto: 'auto' },
  historial: { titulo: 'Historial de acciones', icono: 'pergamino', alto: 220 },
  estadisticas: { titulo: 'Estadísticas en vivo', icono: 'grafico', alto: 200 },
  // en modo complejo lleva el campo entero: el rival arriba y nuestro equipo abajo
  campo: { titulo: 'Campo y rotaciones', icono: 'balon', alto: 'auto' },
  registro: { titulo: 'Registro', icono: 'registro', alto: 'auto', obligatorio: ['complejo', 'avanzado'] },
  ayuda: { titulo: 'Ayuda de códigos', icono: 'ayuda', alto: 'auto', modos: ['complejo', 'avanzado'] },
  mapaZonas: { titulo: 'Mapa de zonas DataVolley', icono: 'mapa', alto: 'auto' },
  puntos: { titulo: 'Puntos del set', icono: 'numero', alto: 'auto' },
  resumenSet: { titulo: 'Resumen del set', icono: 'lista', alto: 'auto' },
  rotaciones: { titulo: 'Rendimiento por rotación', icono: 'recargar', alto: 'auto' },
  reparto: { titulo: 'Reparto de ataque', icono: 'ataque', alto: 'auto' },
  estadisticasRival: { titulo: 'Estadísticas del rival', icono: 'tendencia', alto: 200, modos: ['complejo'] },
  iaAtaques: { titulo: 'IA Ataques y Tiempos', icono: 'ia', alto: 'auto', modos: ['avanzado'] },
  ultimas: { titulo: 'Últimas acciones', icono: 'historial', alto: 'auto' },
  notas: { titulo: 'Notas del partido', icono: 'notas', alto: 160 },
  atajos: { titulo: 'Atajos de teclado', icono: 'teclado', alto: 'auto' }
};

export const ANCHO_MIN = 260;
export const ANCHO_MAX = 1400;
const COLUMNAS = ['izq', 'der'];

export const disponibleEn = (id, modo) => !!MODULOS_PISTA[id] && (!MODULOS_PISTA[id].modos || MODULOS_PISTA[id].modos.includes(modo));
export const esObligatorio = (id, modo) => !!MODULOS_PISTA[id]?.obligatorio?.includes(modo);
export const modulosDisponibles = (modo) => Object.keys(MODULOS_PISTA).filter((id) => disponibleEn(id, modo));

const nuevo = (id) => ({ id, alto: MODULOS_PISTA[id].alto, min: false });

export function disenoPorDefecto(modo) {
  const izq = (modo === 'complejo' || modo === 'avanzado') ? ['campo', 'registro', 'ayuda'] : ['campo', 'registro'];
  return { anchoIzq: 400, columnas: { izq: izq.map(nuevo), der: ['video', 'historial', 'estadisticas'].map(nuevo) } };
}

const altoValido = (a) => a === 'auto' || a === 'llenar' || (Number.isFinite(a) && a >= 40);

// Arregla un diseño guardado: quita módulos desconocidos, repetidos o de otro modo, y añade los obligatorios.
export function normalizarDiseno(diseno, modo) {
  const base = disenoPorDefecto(modo);
  if (!diseno || typeof diseno !== 'object' || !diseno.columnas) return base;
  const vistos = new Set();
  const columnas = {};
  COLUMNAS.forEach((col) => {
    columnas[col] = (Array.isArray(diseno.columnas[col]) ? diseno.columnas[col] : [])
      .filter((m) => m && disponibleEn(m.id, modo) && !vistos.has(m.id) && vistos.add(m.id))
      .map((m) => ({ id: m.id, alto: altoValido(m.alto) ? m.alto : MODULOS_PISTA[m.id].alto, min: !!m.min }));
  });
  modulosDisponibles(modo).filter((id) => esObligatorio(id, modo) && !vistos.has(id)).forEach((id) => columnas.izq.push(nuevo(id)));
  const ancho = Number(diseno.anchoIzq);
  return { anchoIzq: Number.isFinite(ancho) ? Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, ancho)) : base.anchoIzq, columnas };
}

const copiar = (d) => ({ anchoIzq: d.anchoIzq, columnas: { izq: d.columnas.izq.map((m) => ({ ...m })), der: d.columnas.der.map((m) => ({ ...m })) } });

export function buscarModulo(diseno, id) {
  for (const col of COLUMNAS) {
    const i = diseno.columnas[col].findIndex((m) => m.id === id);
    if (i >= 0) return { col, indice: i, modulo: diseno.columnas[col][i] };
  }
  return null;
}

export const estaVisible = (diseno, id) => !!buscarModulo(diseno, id);

// Mueve (o añade, si no estaba) un módulo a una columna y posición.
export function moverModulo(diseno, id, col, indice) {
  const d = copiar(diseno);
  const actual = buscarModulo(d, id);
  let modulo = actual ? actual.modulo : nuevo(id);
  if (actual) {
    d.columnas[actual.col].splice(actual.indice, 1);
    if (actual.col === col && actual.indice < indice) indice--;
  }
  const destino = d.columnas[col];
  destino.splice(Math.max(0, Math.min(indice ?? destino.length, destino.length)), 0, modulo);
  return d;
}

export function anadirModulo(diseno, id) {
  if (estaVisible(diseno, id)) return diseno;
  // a la columna con menos módulos
  const col = diseno.columnas.izq.length <= diseno.columnas.der.length ? 'izq' : 'der';
  return moverModulo(diseno, id, col, diseno.columnas[col].length);
}

export function quitarModulo(diseno, id, modo) {
  if (esObligatorio(id, modo)) return diseno;
  const d = copiar(diseno);
  COLUMNAS.forEach((col) => { d.columnas[col] = d.columnas[col].filter((m) => m.id !== id); });
  return d;
}

export function cambiarModulo(diseno, id, cambios) {
  const d = copiar(diseno);
  const encontrado = buscarModulo(d, id);
  if (encontrado) Object.assign(encontrado.modulo, cambios);
  return d;
}

export function cambiarAncho(diseno, ancho) {
  return { ...copiar(diseno), anchoIzq: Math.min(ANCHO_MAX, Math.max(ANCHO_MIN, Math.round(ancho))) };
}
