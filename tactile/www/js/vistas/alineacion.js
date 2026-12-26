import * as almacen from '../almacen.js';
import { rival } from '../geometria.js';
import { calcularEstado, jugadorDe, nombreCorto } from '../partido.js';
import { alTocar, aviso, esc, icono, tinta } from '../ui.js';

const ORDEN_51 = ['Colocador', 'Receptor', 'Central', 'Opuesto', 'Receptor', 'Central'];
const CASILLAS = [4, 3, 2, 5, 6, 1];

function rellenar(jugadores) {
  const libres = jugadores.filter((j) => j.rol !== 'Líbero');
  const usados = new Set();
  const coger = (rol) => {
    const j = libres.find((x) => !usados.has(x.dorsal) && (!rol || x.rol === rol));
    if (j) usados.add(j.dorsal);
    return j?.dorsal ?? null;
  };
  const seis = ORDEN_51.map(coger);
  return seis.map((d) => d ?? coger());
}

export default function alineacion(app, { id }, ir) {
  const partido = almacen.partido(id);
  const estado = calcularEstado(partido);
  const anterior = partido.eventos.filter((e) => e.t === 'set').at(-1);
  const inicial = (eq) => (anterior ? { jugadores: [...anterior[eq].jugadores], libero: anterior[eq].libero } : {
    jugadores: rellenar(partido.equipos[eq].jugadores),
    libero: partido.equipos[eq].jugadores.find((j) => j.rol === 'Líbero')?.dorsal || null
  });
  const datos = { L: inicial('L'), V: inicial('V'), saca: anterior ? rival(anterior.saca) : 'L', hueco: null };

  const casilla = (eq, pos) => {
    const dorsal = datos[eq].jugadores[pos - 1];
    const j = jugadorDe(partido, eq, dorsal);
    const elegida = datos.hueco?.eq === eq && datos.hueco.pos === pos;
    const { color } = partido.equipos[eq];
    return `<button class="casilla ${elegida ? 'si' : ''}" data-a="hueco" data-eq="${eq}" data-pos="${pos}">
      <small>P${pos}${pos === 1 ? ' saca' : ''}</small>
      ${j ? `<b class="dorsal" style="background:${color};color:${tinta(color)}">${j.dorsal}</b><span>${esc(nombreCorto(j))}</span><small>${j.rol || 'Sin puesto'}</small>` : '<b class="dorsal vacia">?</b>'}
    </button>`;
  };
  const banquillo = (eq) => partido.equipos[eq].jugadores.filter((j) => j.rol !== 'Líbero' || datos[eq].jugadores.includes(j.dorsal)).map((j) =>
    `<button class="chip ${datos[eq].jugadores.includes(j.dorsal) ? 'usado' : ''}" data-a="jugador" data-eq="${eq}" data-dorsal="${j.dorsal}"><b>${j.dorsal}</b> ${esc(nombreCorto(j))}</button>`).join('');

  const lado = (eq) => {
    const liberos = partido.equipos[eq].jugadores.filter((j) => j.rol === 'Líbero');
    return `<section class="alineacion-equipo">
      <h2><i class="punto-color" style="background:${partido.equipos[eq].color}"></i>${esc(partido.equipos[eq].nombre)}
        <button class="boton ${datos.saca === eq ? 'principal' : ''}" data-a="saca" data-eq="${eq}">${icono('balon')} ${datos.saca === eq ? 'Saca primero' : 'Que saque'}</button></h2>
      <div class="rejilla">${CASILLAS.map((p) => casilla(eq, p)).join('')}</div>
      <div class="acciones">
        <button class="boton" data-a="rotar" data-eq="${eq}" data-sentido="-1">${icono('girarIzq')} Rotar atrás</button>
        <button class="boton" data-a="rotar" data-eq="${eq}" data-sentido="1">${icono('girar')} Rotar</button>
        <button class="boton" data-a="rellenar" data-eq="${eq}">Rellenar 5-1</button>
      </div>
      <p class="ayuda">${datos.hueco?.eq === eq ? `Elige quién va en P${datos.hueco.pos}` : 'Toca una posición y luego un jugador'}</p>
      <div class="chips">${banquillo(eq)}</div>
      ${liberos.length ? `<div class="chips"><small>Líbero</small>${liberos.map((j) => `<button class="chip ${datos[eq].libero === j.dorsal ? 'si' : ''}" data-a="libero" data-eq="${eq}" data-dorsal="${j.dorsal}"><b>${j.dorsal}</b> ${esc(nombreCorto(j))}</button>`).join('')}</div>` : ''}
    </section>`;
  };

  const pintar = () => {
    app.innerHTML = `
      <header class="barra">
        <button class="boton cuadrado" data-a="volver" aria-label="Volver">${icono('atras')}</button>
        <h1>Alineaciones del set ${estado.set + 1}</h1>
        <button class="boton principal" data-a="empezar">Empezar set</button>
      </header>
      <main class="columnas alineaciones">${lado('L')}${lado('V')}</main>`;
  };

  const acciones = {
    volver: () => ir('inicio'),
    saca({ eq }) { datos.saca = eq; },
    hueco({ eq, pos }) { datos.hueco = { eq, pos: Number(pos) }; },
    jugador({ eq, dorsal }) {
      const lista = datos[eq].jugadores;
      if (datos.hueco?.eq !== eq) return aviso('Toca antes la posición en la que va');
      const destino = datos.hueco.pos - 1;
      const origen = lista.indexOf(Number(dorsal));
      if (origen >= 0) lista[origen] = lista[destino];
      lista[destino] = Number(dorsal);
      datos.hueco = null;
    },
    libero({ eq, dorsal }) { datos[eq].libero = datos[eq].libero === Number(dorsal) ? null : Number(dorsal); },
    rotar({ eq, sentido }) {
      const l = datos[eq].jugadores;
      datos[eq].jugadores = sentido > 0 ? [...l.slice(1), l[0]] : [l[5], ...l.slice(0, 5)];
    },
    rellenar({ eq }) { datos[eq].jugadores = rellenar(partido.equipos[eq].jugadores); },
    async empezar() {
      for (const eq of ['L', 'V']) {
        if (datos[eq].jugadores.some((d) => d == null)) return aviso(`Falta gente en ${partido.equipos[eq].nombre}`, 'mal');
      }
      partido.eventos.push({ t: 'set', L: datos.L, V: datos.V, saca: datos.saca, hora: Date.now() });
      await almacen.guardarPartido(partido);
      ir('pista', { id });
    }
  };
  pintar();
  alTocar(app, async (a, d) => {
    await acciones[a]?.(d);
    if (!['volver', 'empezar'].includes(a)) pintar();
  });
  return { volver: acciones.volver };
}
