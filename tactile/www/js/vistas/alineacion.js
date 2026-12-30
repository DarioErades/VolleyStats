import * as almacen from '../almacen.js';
import { girarHasta, montar51 } from '../formaciones.js';
import { rival } from '../geometria.js';
import { calcularEstado, jugadorDe as buscarJugador, rolDe, nombreCorto, posiblesLiberos } from '../partido.js';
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
  const jugadorDe = (eq, d) => {
    const j = buscarJugador(partido, eq, d);
    return j && { ...j, rol: rolDe(partido, eq, d, estado.roles[eq]) };
  };
  const anterior = partido.eventos.filter((e) => e.t === 'set').at(-1);
  const inicial = (eq) => {
    if (anterior) {
      const { jugadores, libero, liberoSaque = libero, colocador } = anterior[eq];
      const sigue = rolDe(partido, eq, colocador, estado.roles[eq]) === 'Colocador' || !Object.keys(estado.roles[eq]).length;
      return { jugadores: [...jugadores], libero, liberoSaque, colocador: sigue ? colocador ?? null : null };
    }
    const liberos = partido.equipos[eq].jugadores.filter((j) => j.rol === 'Líbero').map((j) => j.dorsal);
    return { jugadores: rellenar(partido.equipos[eq].jugadores), libero: liberos[0] || null, liberoSaque: liberos[1] || liberos[0] || null, colocador: null };
  };
  const datos = { L: inicial('L'), V: inicial('V'), saca: anterior ? rival(anterior.saca) : 'L', hueco: null };

  const colocadores = (eq) => datos[eq].jugadores.filter((d) => jugadorDe(eq, d)?.rol === 'Colocador');
  const colocador = (eq) => {
    const { jugadores, colocador: elegido } = datos[eq];
    return jugadores.includes(elegido) ? elegido : colocadores(eq)[0] ?? jugadores[0];
  };
  const montado = (eq, orden) => montar51(datos[eq].jugadores, (d) => jugadorDe(eq, d)?.rol, colocador(eq), orden);
  const hayPuestos = (eq) => datos[eq].jugadores.some((d) => d !== colocador(eq) && jugadorDe(eq, d)?.rol);
  const chipDe = (accion, eq, d, si, extra = '') =>
    `<button class="chip ${si ? 'si' : ''}" data-a="${accion}" data-eq="${eq}" data-dorsal="${d}" ${extra}><b>${d}</b> ${esc(nombreCorto(jugadorDe(eq, d)))}</button>`;

  const casilla = (eq, pos) => {
    const dorsal = datos[eq].jugadores[pos - 1];
    const j = jugadorDe(eq, dorsal);
    const elegida = datos.hueco?.eq === eq && datos.hueco.pos === pos;
    const { color } = partido.equipos[eq];
    return `<button class="casilla ${elegida ? 'si' : ''}" data-a="hueco" data-eq="${eq}" data-pos="${pos}">
      <small>P${pos}${pos === 1 ? ' saca' : ''}</small>
      ${j ? `<b class="dorsal" style="background:${color};color:${tinta(color)}">${j.dorsal}</b><span>${esc(nombreCorto(j))}</span><small>${j.dorsal === colocador(eq) ? 'Colocador' : j.rol || '&nbsp;'}</small>` : '<b class="dorsal vacia">?</b>'}
    </button>`;
  };
  const banquillo = (eq) => partido.equipos[eq].jugadores.filter((j) => j.rol !== 'Líbero' || datos[eq].jugadores.includes(j.dorsal)).map((j) =>
    `<button class="chip ${datos[eq].jugadores.includes(j.dorsal) ? 'usado' : ''}" data-a="jugador" data-eq="${eq}" data-dorsal="${j.dorsal}"><b>${j.dorsal}</b> ${esc(nombreCorto(j))}</button>`).join('');

  const lado = (eq) => {
    const liberos = posiblesLiberos(partido, eq, datos[eq].jugadores);
    const seis = datos[eq].jugadores.filter((d) => d != null);
    return `<section class="alineacion-equipo">
      <h2><i class="punto-color" style="background:${partido.equipos[eq].color}"></i>${esc(partido.equipos[eq].nombre)}
        <button class="boton ${datos.saca === eq ? 'principal' : ''}" data-a="saca" data-eq="${eq}">${icono('balon')} ${datos.saca === eq ? 'Saca primero' : 'Que saque'}</button></h2>
      <div class="rejilla">${CASILLAS.map((p) => casilla(eq, p)).join('')}</div>
      <div class="acciones">
        <button class="boton" data-a="rotar" data-eq="${eq}" data-sentido="-1">${icono('girarIzq')} Rotar atrás</button>
        <button class="boton" data-a="rotar" data-eq="${eq}" data-sentido="1">${icono('girar')} Rotar</button>
        <button class="boton" data-a="rellenar" data-eq="${eq}">Rellenar 5-1</button>
      </div>
      ${seis.length < 6 ? '' : `<div class="chips"><small class="rotulo">Colocador en</small><div class="segmentos">${[1, 2, 3, 4, 5, 6].map((p) => `<button data-a="girarA" data-eq="${eq}" data-pos="${p}" class="${seis[p - 1] === colocador(eq) ? 'si' : ''}">P${p}</button>`).join('')}</div></div>
      <div class="chips"><small class="rotulo">5-1, junto a él</small><div class="segmentos">${[['A', 'Un receptor'], ['B', 'Un central']].map(([o, texto]) => `<button data-a="montar" data-eq="${eq}" data-orden="${o}" class="${hayPuestos(eq) && String(montado(eq, o)) === String(seis) ? 'si' : ''}">${texto}</button>`).join('')}</div></div>`}
      <p class="ayuda">${datos.hueco?.eq === eq ? `Elige quién va en P${datos.hueco.pos}` : 'Toca una posición y luego un jugador'}</p>
      <div class="chips">${banquillo(eq)}</div>
      ${seis.length < 6 ? '' : `<div class="chips"><small class="rotulo">Quién coloca</small>${seis.map((d) => chipDe('colocador', eq, d, d === colocador(eq))).join('')}</div>`}
      ${liberos.length ? [['libero', 'Líbero al recibir'], ['liberoSaque', 'Líbero al sacar']].map(([cual, texto]) => `<div class="chips"><small class="rotulo">${texto}</small>${liberos.map((j) => chipDe('libero', eq, j.dorsal, datos[eq][cual] === j.dorsal, `data-cual="${cual}"`)).join('')}</div>`).join('') : ''}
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
    colocador({ eq, dorsal }) { datos[eq].colocador = Number(dorsal); },
    libero({ eq, dorsal, cual }) { datos[eq][cual] = datos[eq][cual] === Number(dorsal) ? null : Number(dorsal); },
    rotar({ eq, sentido }) {
      const l = datos[eq].jugadores;
      datos[eq].jugadores = sentido > 0 ? [...l.slice(1), l[0]] : [l[5], ...l.slice(0, 5)];
    },
    girarA({ eq, pos }) { datos[eq].jugadores = girarHasta(datos[eq].jugadores, colocador(eq), Number(pos)); },
    montar({ eq, orden }) {
      if (!hayPuestos(eq)) return aviso('Este equipo no tiene puestos: se ponen al editar el equipo o ya en la pista');
      datos[eq].jugadores = montado(eq, orden);
    },
    rellenar({ eq }) { datos[eq].jugadores = rellenar(partido.equipos[eq].jugadores); },
    async empezar() {
      for (const eq of ['L', 'V']) {
        if (datos[eq].jugadores.some((d) => d == null)) return aviso(`Falta gente en ${partido.equipos[eq].nombre}`, 'mal');
      }
      const equipo = (eq) => {
        const { jugadores, libero, liberoSaque } = datos[eq];
        const valido = (d) => (jugadores.includes(d) ? null : d);
        return { jugadores, libero: valido(libero), liberoSaque: valido(liberoSaque), colocador: colocador(eq) };
      };
      partido.eventos.push({ t: 'set', L: equipo('L'), V: equipo('V'), saca: datos.saca, hora: Date.now() });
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
