import {
  CENTRAL, COMBINACIONES, completar, corregirValor, FUNDAMENTOS, ganadorPorValor, GOLPES, NOMBRE_VALOR, soltarContradicciones, TEMPOS, TIPOS_SAQUE, valorar, VALORES_DE
} from '../jugada.js';
import { ajustes } from '../almacen.js';
import { codigoToque, sinHuecos } from '../dvw.js';
import { enPista, inicioPartido, jugadorDe, nombreCorto, reloj, segundosDe } from '../partido.js';
import { abrirHoja, alTocar, claseValor, esc, icono, tinta } from '../ui.js';

const segmentos = (accion, opciones, actual) => `<div class="segmentos">${opciones.map(([v, t]) => `<button data-a="${accion}" data-v="${v}" class="${String(actual) === String(v) ? 'si' : ''}">${t}</button>`).join('')}</div>`;

const dorsalHtml = (partido, t) => {
  const { color } = partido.equipos[t.eq];
  return `<b class="dorsal" style="background:${color};color:${tinta(color)}">${t.j}</b>`;
};

export const codigoVisible = (c) => (ajustes().ocultarHuecos ? sinHuecos(c) : c);

export const botonesValor = (t, v, i) => VALORES_DE[t.f].map((x) =>
  `<button class="valor ${claseValor(x)} ${x === v ? 'si' : ''}" data-a="valor" data-i="${i}" data-v="${x}" aria-label="${NOMBRE_VALOR[x]}" aria-pressed="${x === v}">${x}</button>`).join('');

// Resumen al acabar el punto: devuelve los toques corregidos y quién gana
export function revisarPunto({ partido, estado, toques, gana, titulo = 'Fin del punto', alGuardar, alBorrar, alSeguir }) {
  let lista = toques;
  let ganador = gana;
  let guardado = false;

  const inicio = inicioPartido(partido, toques);

  const pintar = (hoja) => {
    const v = valorar(lista, ganador, partido.criterio);
    const boton = (eq) => {
      const { nombre, color } = partido.equipos[eq];
      return `<button class="ganador ${ganador === eq ? 'si' : ''}" data-a="gana" data-eq="${eq}" style="--c:${color};--t:${tinta(color)}">${ganador === eq ? icono('ok') : ''}<span>Punto de ${esc(nombre)}</span></button>`;
    };
    hoja.cuerpo.innerHTML = `<div class="ganadores">${boton('L')}${boton('V')}</div>
      ${lista.length ? `<ol class="toques">${lista.map((t, i) => `<li>
        <button class="toque-jugador" data-a="detalle" data-i="${i}" aria-label="Cambiar jugador y detalles">${dorsalHtml(partido, t)}<span><b>${FUNDAMENTOS[t.f]}</b><small>${[reloj(segundosDe(inicio, t.hora, ajustes().restarSegundo)), esc(nombreCorto(jugadorDe(partido, t.eq, t.j))), codigoVisible(codigoToque(lista, i, v[i]))].filter(Boolean).join(' · ')}</small></span></button>
        ${t.f === 'A' ? `<select data-golpe="${i}" aria-label="Golpe del ataque">${Object.entries(GOLPES).map(([k, x]) => `<option value="${k}" ${k === (t.golpe || 'H') ? 'selected' : ''}>${x}</option>`).join('')}</select>` : ''}
        <div class="valores">${botonesValor(t, v[i], i)}</div>
        <button class="boton cuadrado" data-a="detalle" data-i="${i}" aria-label="Más detalles">${icono('editar')}</button>
        <button class="boton cuadrado" data-a="quitar" data-i="${i}" aria-label="Borrar acción">${icono('borrar')}</button></li>`).join('')}</ol>`
        : '<p class="vacio">Sin acciones dibujadas. Elige quién se lleva el punto y guárdalo.</p>'}`;
    const guardar = hoja.el.querySelector('[data-guardar]');
    guardar.disabled = !ganador;
  };

  return abrirHoja({
    titulo, ancha: true, clase: 'revision',
    pie: `${alBorrar ? `<button class="boton peligro" data-borrar>${icono('borrar')} Borrar punto</button>` : ''}
      <button class="boton" data-cerrar>${alBorrar ? 'Cancelar' : 'Seguir jugando'}</button>
      <button class="boton principal grande" data-guardar>${icono('ok')} Guardar punto</button>`,
    alMontar(hoja) {
      pintar(hoja);
      hoja.el.querySelector('[data-guardar]').onclick = () => { guardado = true; hoja.cerrar(); alGuardar(lista, ganador); };
      const borrar = hoja.el.querySelector('[data-borrar]');
      if (borrar) borrar.onclick = () => { guardado = true; hoja.cerrar(); alBorrar(); };
      const acciones = {
        gana({ eq }) {
          ganador = eq;
          lista = completar(partido, estado, soltarContradicciones(lista.filter((t) => !t.auto), eq), eq);
        },
        valor({ i, v }) {
          i = Number(i);
          lista = corregirValor(lista, i, v);
          const terminal = ganadorPorValor(lista[i], v);
          if (terminal && i >= lista.length - 2) ganador = terminal;
          const dibujados = lista.filter((t) => !t.auto);
          if (lista[i].auto) { if (!terminal) lista = lista.map((t, k) => (k === i ? { ...t, auto: undefined } : t)); }
          else if (i === dibujados.length - 1 && ganador) lista = completar(partido, estado, dibujados, ganador);
        },
        quitar({ i }) { lista = lista.filter((_, k) => k !== Number(i)); },
        detalle({ i }) {
          editarToque({ partido, estado, toques: lista, i: Number(i), gana: ganador, alCambiar: (n) => { lista = n; pintar(hoja); } });
        }
      };
      hoja.cuerpo.onchange = ({ target }) => {
        lista = lista.map((t, k) => (k === Number(target.dataset.golpe) ? { ...t, golpe: target.value } : t));
        pintar(hoja);
      };
      alTocar(hoja.cuerpo, (a, d) => { acciones[a](d); if (a !== 'detalle') pintar(hoja); });
    },
    alCerrar() { if (!guardado) alSeguir?.(lista.filter((t) => !t.auto)); }
  });
}

export function editarToque({ partido, estado, toques, i, gana = null, alCambiar }) {
  let lista = toques;
  const poner = (cambios) => { lista = lista.map((t, k) => (k === i ? { ...t, ...cambios } : t)); };

  const pintar = (hoja) => {
    const t = lista[i];
    const v = valorar(lista, gana, partido.criterio)[i];
    const dentro = enPista(partido, t.eq, estado.campo[t.eq], estado.saca === t.eq).map((j) => j.dorsal);
    const resto = partido.equipos[t.eq].jugadores.map((j) => j.dorsal).filter((d) => !dentro.includes(d));
    const chip = (d) => `<button class="chip ${d === t.j ? 'si' : ''}" data-a="jugador" data-v="${d}"><b>${d}</b> ${esc(nombreCorto(jugadorDe(partido, t.eq, d)))}</button>`;
    const { color } = partido.equipos[t.eq];
    hoja.cuerpo.innerHTML = `
      <div class="campo"><span>Jugador</span><div class="chips" style="--c:${color};--t:${tinta(color)}">${dentro.map(chip).join('')}</div>
        ${resto.length ? `<div class="chips tenue">${resto.map(chip).join('')}</div>` : ''}</div>
      <div class="campo"><span>Valoración</span><div class="valores">${botonesValor(t, v, i)}</div></div>
      <div class="campo"><span>Fundamento</span>${segmentos('f', Object.entries(FUNDAMENTOS), t.f)}</div>
      ${t.f === 'S' ? `<div class="campo"><span>Tipo de saque</span>${segmentos('tempo', Object.entries(TIPOS_SAQUE), t.tempo)}</div>` : ''}
      ${t.f === 'E' ? `<div class="campo"><span>Central</span>${segmentos('llamada', Object.entries(CENTRAL).map(([k, x]) => [k, `${k} ${x}`]), t.llamada)}</div>` : ''}
      ${t.f === 'A' ? `
        <div class="campo"><span>Tiempo</span>${segmentos('tempo', Object.entries(TEMPOS), t.tempo)}</div>
        <div class="campo"><span>Golpe</span>${segmentos('golpe', Object.entries(GOLPES), t.golpe)}</div>
        <div class="campo"><span>Bloqueadores</span>${segmentos('bloqueadores', [[0, 'Sin bloqueo'], [1, '1'], [2, '2'], [3, '3']], t.bloqueadores)}</div>
        <div class="campo"><span>Combinación</span><div class="chips">${Object.entries(COMBINACIONES).map(([c, k]) => `<button class="chip ${c === t.comb ? 'si' : ''}" data-a="comb" data-v="${c}"><b>${c}</b> ${k.texto}</button>`).join('')}</div></div>` : ''}`;
  };

  abrirHoja({
    titulo: `${FUNDAMENTOS[toques[i].f]} de ${partido.equipos[toques[i].eq].nombre}`, ancha: true,
    pie: '<button class="boton principal" data-cerrar>Listo</button>',
    alMontar(hoja) {
      pintar(hoja);
      const acciones = {
        jugador: ({ v }) => poner({ j: Number(v), auto: undefined }),
        valor({ v }) { lista = corregirValor(lista, i, v); },
        f: ({ v }) => poner(v === 'A' ? { f: v, comb: lista[i].comb || 'V5', tempo: lista[i].comb ? lista[i].tempo : 'H', golpe: 'H' } : { f: v, comb: undefined, golpe: undefined, evm: undefined, tempo: v === 'S' ? 'M' : lista[i].tempo }),
        tempo: ({ v }) => poner({ tempo: v }),
        llamada: ({ v }) => poner({ llamada: v }),
        golpe: ({ v }) => poner({ golpe: v }),
        bloqueadores: ({ v }) => poner({ bloqueadores: Number(v) }),
        comb: ({ v }) => poner({ comb: v, tempo: COMBINACIONES[v].tempo })
      };
      alTocar(hoja.cuerpo, (a, d) => { acciones[a](d); pintar(hoja); alCambiar(lista); });
    }
  });
}
