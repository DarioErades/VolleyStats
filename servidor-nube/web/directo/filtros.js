import { COMBINACIONES, FUNDAMENTOS, TEMPOS } from '../lib/tactile/jugada.js';
import { esc } from '../js/util.js';
import { CLASE, nombreJ, VALORES } from './vistas.js';

const NOMBRES = {
  fase: { recibe: 'Recibiendo', saca: 'Sacando' },
  resultado: { gana: 'Puntos ganados', pierde: 'Puntos perdidos' },
  tramo: { ultimos10: 'Últimos 10 puntos', ultimos20: 'Últimos 20 puntos', final: 'A partir del 20', igualado: 'Igualado (2 o menos)' },
  tras: { buena: 'Tras balón bueno', regular: 'Tras balón regular', mala: 'Tras balón malo' },
  origen: { recepcion: 'Tras recepción', contra: 'Contraataque' }
};
const EXCLUYENTES = ['ultimos10', 'ultimos20'];

export const nombreFiltro = (c, k, v) => NOMBRES[k]?.[v] || {
  sets: () => `Set ${v}`, jugadores: () => `${v} ${nombreJ(c, c.eq, v)}`, fundamentos: () => FUNDAMENTOS[v], valores: () => `Valor ${v}`,
  rot: () => `Colocador en P${v}`, rotRival: () => `Rival en P${v}`, combos: () => `${esc(v)} ${esc(COMBINACIONES[v]?.texto || '')}`,
  tempos: () => esc(TEMPOS[v] || v), salida: () => `Sale de zona ${v}`, llegada: () => `Va a zona ${v}`
}[k]();

export const cuantos = (f) => Object.values(f).reduce((n, l) => n + l.length, 0);

// Mismo gesto en todos: tocar pone y tocar otra vez quita
export function alternar(f, k, valor) {
  const quita = f[k].includes(valor);
  let lista = quita ? f[k].filter((x) => x !== valor) : [...f[k], valor];
  if (!quita && k === 'tramo' && EXCLUYENTES.includes(valor)) lista = lista.filter((x) => x === valor || !EXCLUYENTES.includes(x));
  return { ...f, [k]: lista };
}

export function activos(c) {
  const chips = Object.entries(c.f).flatMap(([k, l]) => l.map((v) => `<button class="activo" data-a="filtro" data-k="${k}" data-v="${esc(v)}">${nombreFiltro(c, k, v)}<i aria-hidden="true"></i><span class="oculto">Quitar</span></button>`));
  return chips.length ? `<div class="activos">${chips.join('')}<button class="quitar" data-a="limpiar">Quitar todos</button></div>` : '';
}

export function panelFiltros(c) {
  const chip = (k, v, texto, clase = '') => `<button class="chip ${clase} ${c.f[k].includes(v) ? 'si' : ''}" data-a="filtro" data-k="${k}" data-v="${esc(v)}" aria-pressed="${c.f[k].includes(v)}">${texto}</button>`;
  const grupo = (titulo, html) => (html ? `<div class="grupo-filtro"><h3>${titulo}</h3><div class="chips">${html}</div></div>` : '');
  const nombrados = (k) => Object.entries(NOMBRES[k]).map(([v, t]) => chip(k, v, t)).join('');
  const rejilla = (k) => `<div class="nueve"><small>Red</small>${[4, 3, 2, 7, 8, 9, 5, 6, 1].map((z) => chip(k, z, z)).join('')}</div>`;
  const deEquipo = c.todos.flatMap((p) => p.acciones.filter((a) => a.eq === c.eq));
  const usados = (saca, orden) => [...new Set([...deEquipo.map(saca).filter(Boolean), ...orden])];
  const dorsales = usados((a) => a.j, c.f.jugadores).sort((a, b) => a - b);
  const combos = usados((a) => a.comb, c.f.combos).sort();
  const tempos = Object.keys(TEMPOS).filter((t) => usados((a) => (a.f === 'A' ? a.tempo : ''), c.f.tempos).includes(t));
  const sets = [...new Set(c.todos.map((p) => p.set))];
  return grupo('Set', sets.length > 1 || c.f.sets.length ? sets.map((s) => chip('sets', s, s, 'num')).join('') : '')
    + grupo('Jugador', dorsales.map((d) => chip('jugadores', d, `<b>${d}</b> ${nombreJ(c, c.eq, d)}`)).join(''))
    + grupo('Fundamento', Object.entries(FUNDAMENTOS).map(([k, t]) => chip('fundamentos', k, t)).join(''))
    + grupo('Valoración', VALORES.map((v) => chip('valores', v, v, `num ${CLASE[v]}`)).join(''))
    + grupo('Colocador en', [1, 6, 5, 4, 3, 2].map((n) => chip('rot', n, `P${n}`, 'num')).join(''))
    + grupo('Fase', nombrados('fase'))
    + grupo('Momento', nombrados('tramo'))
    + grupo('Resultado', nombrados('resultado'))
    + grupo('Colocación y ataque', nombrados('tras') + nombrados('origen'))
    + grupo('Tiempo de ataque', tempos.map((t) => chip('tempos', t, TEMPOS[t])).join(''))
    + grupo('Tipo de ataque', combos.map((k) => chip('combos', k, `<b>${esc(k)}</b> ${esc(COMBINACIONES[k]?.texto || '')}`)).join(''))
    + grupo('Sale de la zona', rejilla('salida')) + grupo('Va a la zona', rejilla('llegada'))
    + grupo('Colocador rival en', [1, 6, 5, 4, 3, 2].map((n) => chip('rotRival', n, `P${n}`, 'num')).join(''));
}
