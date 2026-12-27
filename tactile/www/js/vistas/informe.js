import * as almacen from '../almacen.js';
import { cuenta, porcentaje, resumen, toquesDelPartido } from '../estadisticas.js';
import { calcularEstado, inicioPartido, jugadorDe, nombreCorto, reloj, segundosDe } from '../partido.js';
import { codigosJugada } from '../dvw.js';
import { FUNDAMENTOS } from '../jugada.js';
import { aEquipo } from '../geometria.js';
import { alTocar, claseValor, esc, icono } from '../ui.js';
import { codigoVisible, revisarPunto } from './revision.js';
import { ajustes } from '../almacen.js';
import { hojaExportar } from './pista.js';

const PESTANAS = { tabla: 'Estadísticas', rotaciones: 'Rotaciones', mapa: 'Direcciones', historial: 'Historial' };
const COLOR_VALOR = { '#': '#3ddc84', '+': '#a6e36b', '!': '#f4d35e', '-': '#f39b4a', '/': '#c79bff', '=': '#ff5a5f' };

export default function informe(app, { id, desdePista }, ir) {
  const partido = almacen.partido(id);
  const ver = { pestana: 'tabla', set: 0, eq: 'L', f: 'A', jugador: 0 };
  const estado = () => calcularEstado(partido);
  const pct = (n) => (n == null ? '' : `${n}%`);

  function tabla() {
    const { equipo, jugadores } = resumen(partido, ver.set)[ver.eq];
    const fila = (titulo, f, clase = '') => {
      const { S, R, A, B, D } = f;
      return `<tr class="${clase}"><th>${titulo}</th><td class="fuerte">${f.puntos}</td><td>${f.errores}</td>
        <td class="corte">${S.total}</td><td>${cuenta(S, '#')}</td><td>${cuenta(S, '=')}</td>
        <td class="corte">${R.total}</td><td>${cuenta(R, '=')}</td><td>${pct(porcentaje(cuenta(R, '#', '+'), R.total))}</td><td>${pct(porcentaje(cuenta(R, '#'), R.total))}</td>
        <td class="corte">${A.total}</td><td>${cuenta(A, '#')}</td><td>${cuenta(A, '=')}</td><td>${cuenta(A, '/')}</td><td>${pct(porcentaje(cuenta(A, '#'), A.total))}</td>
        <td class="corte">${cuenta(B, '#')}</td><td class="corte">${D.total}</td></tr>`;
    };
    const filas = [...jugadores].sort((a, b) => a[0] - b[0]).map(([d, f]) => fila(`<b>${d}</b> ${esc(nombreCorto(jugadorDe(partido, ver.eq, d)))}`, f));
    return `<div class="desliza"><table class="datos"><thead>
      <tr><th></th><th colspan="2">Balance</th><th colspan="3" class="corte">Saque</th><th colspan="4" class="corte">Recepción</th><th colspan="5" class="corte">Ataque</th><th class="corte">Bloqueo</th><th class="corte">Defensa</th></tr>
      <tr><th>Jugador</th><th>Puntos</th><th>Errores</th><th class="corte">Total</th><th>#</th><th>=</th><th class="corte">Total</th><th>=</th><th>#+</th><th>#</th><th class="corte">Total</th><th>#</th><th>=</th><th>/</th><th>Punto</th><th class="corte">#</th><th class="corte">Total</th></tr></thead>
      <tbody>${filas.join('')}${fila('Equipo', equipo, 'total')}</tbody></table></div>`;
  }

  function rotaciones() {
    const { rotaciones: r } = resumen(partido, ver.set)[ver.eq];
    return `<div class="desliza"><table class="datos"><thead><tr><th>Colocador en</th><th>Recibe</th><th>Gana recibiendo</th><th>Side-out</th><th class="corte">Saca</th><th>Gana sacando</th><th>Break</th></tr></thead>
      <tbody>${[1, 6, 5, 4, 3, 2].map((n) => `<tr><th>P${n}</th><td>${r[n].recibe}</td><td>${r[n].cambia}</td><td class="fuerte">${pct(porcentaje(r[n].cambia, r[n].recibe))}</td><td class="corte">${r[n].saca}</td><td>${r[n].mantiene}</td><td class="fuerte">${pct(porcentaje(r[n].mantiene, r[n].saca))}</td></tr>`).join('')}</tbody></table></div>`;
  }

  // El equipo elegido siempre abajo, atacando hacia arriba
  function mapa() {
    const todos = toquesDelPartido(partido, ver.set).filter((t) => t.eq === ver.eq && t.f === ver.f && !t.auto);
    const lista = todos.filter((t) => !ver.jugador || t.j === ver.jugador);
    const xy = (p) => { const { u, d } = aEquipo(p, ver.eq); return [Math.round(u * 100), Math.round(900 + d * 100)]; };
    const lineas = lista.map((t) => {
      const [x1, y1] = xy(t.ini);
      const [x2, y2] = xy(t.fin);
      return `<g stroke="${COLOR_VALOR[t.v]}" fill="${COLOR_VALOR[t.v]}"><path d="M${x1} ${y1}L${x2} ${y2}"/><circle cx="${x2}" cy="${y2}" r="13"/></g>`;
    }).join('');
    const recuento = contar(lista);
    const quienes = [...new Set(todos.map((t) => t.j))].sort((a, b) => a - b);
    return `<div class="mapa"><svg viewBox="-160 -140 1220 2120" aria-label="Direcciones"><rect class="libre" x="-160" y="-140" width="1220" height="2120"/><rect class="zaguera" width="900" height="1800"/><rect class="ataque" y="600" width="900" height="600"/>
        <path class="rayas" d="M0 0H900V1800H0ZM0 600H900M0 1200H900"/><path class="malla" d="M-50 900H950"/><g class="direcciones">${lineas}</g></svg>
      <div><div class="campo"><span>Fundamento</span><div class="segmentos">${['S', 'R', 'E', 'A', 'D'].map((f) => `<button data-a="f" data-v="${f}" class="${ver.f === f ? 'si' : ''}">${FUNDAMENTOS[f]}</button>`).join('')}</div></div>
        <div class="campo"><span>Jugador</span><div class="chips"><button class="chip ${ver.jugador ? '' : 'si'}" data-a="jugador" data-v="0">Todos</button>${quienes.map((d) => `<button class="chip ${ver.jugador === d ? 'si' : ''}" data-a="jugador" data-v="${d}"><b>${d}</b> ${esc(nombreCorto(jugadorDe(partido, ver.eq, d)))}</button>`).join('')}</div></div>
        <div class="campo"><span>${lista.length} ${lista.length === 1 ? 'acción' : 'acciones'}</span><div class="leyenda">${Object.keys(COLOR_VALOR).map((v) => `<b class="codigo ${claseValor(v)}">${v} ${cuenta(recuento, v)}</b>`).join('')}</div></div></div></div>`;
  }
  const contar = (lista) => lista.reduce((n, t) => ({ ...n, [t.v]: (n[t.v] || 0) + 1 }), {});

  function historial() {
    const inicio = inicioPartido(partido);
    let set = 0;
    const filas = partido.eventos.map((ev, i) => {
      if (ev.t === 'set') set++;
      if (ver.set && ver.set !== set) return '';
      const e = calcularEstado(partido, i + 1);
      const nombre = (eq) => esc(partido.equipos[eq].nombre);
      const color = (eq) => `<i class="punto-color" style="background:${partido.equipos[eq].color}"></i>`;
      if (ev.t === 'set') return `<li class="titulo">Set ${set}</li>`;
      if (ev.t === 'cambio') return `<li class="nota">${color(ev.eq)}Cambio de ${nombre(ev.eq)}: entra el ${ev.entra} por el ${ev.sale}</li>`;
      if (ev.t === 'puesto') return `<li class="nota">${color(ev.eq)}${nombre(ev.eq)}: el ${ev.dorsal} pasa a ${ev.rol.toLowerCase()}</li>`;
      if (ev.t === 'orden') return `<li class="nota">${color(ev.eq)}Rotación de ${nombre(ev.eq)} corregida: ${ev.jugadores.join(' ')}</li>`;
      if (ev.t === 'tiempo') return `<li class="nota">${color(ev.eq)}Tiempo de ${nombre(ev.eq)}</li>`;
      if (ev.t !== 'punto') return '';
      const codigos = codigosJugada(ev.toques, ev.gana, partido.criterio);
      return `<li><button data-a="punto" data-i="${i}"><b>${e.puntos.L}-${e.puntos.V}</b><small>${reloj(segundosDe(inicio, ev.toques[0]?.hora || ev.hora, ajustes().restarSegundo))}</small>${color(ev.gana)}<span class="codigos">${codigos.map((c) => `<i class="codigo">${codigoVisible(c)}</i>`).join('') || 'Sin acciones'}</span>${icono('editar', 18)}</button></li>`;
    });
    return `<ol class="historial">${filas.reverse().join('')}</ol>`;
  }

  const contenido = { tabla, rotaciones, mapa, historial };
  const pintar = () => {
    const e = estado();
    const conEquipo = ver.pestana !== 'historial';
    app.innerHTML = `
      <header class="barra">
        <button class="boton cuadrado" data-a="volver" aria-label="Volver">${icono('atras')}</button>
        <h1>${esc(partido.equipos.L.nombre)} ${e.sets.L}-${e.sets.V} ${esc(partido.equipos.V.nombre)}</h1>
        <button class="boton principal" data-a="exportar">${icono('enviar')} Exportar .dvw</button>
      </header>
      <nav class="filtros">
        <div class="segmentos">${Object.entries(PESTANAS).map(([k, t]) => `<button data-a="pestana" data-v="${k}" class="${ver.pestana === k ? 'si' : ''}">${t}</button>`).join('')}</div>
        ${conEquipo ? `<div class="segmentos">${['L', 'V'].map((eq) => `<button data-a="eq" data-v="${eq}" class="${ver.eq === eq ? 'si' : ''}"><i class="punto-color" style="background:${partido.equipos[eq].color}"></i>${esc(partido.equipos[eq].nombre)}</button>`).join('')}</div>` : ''}
        ${e.set > 1 ? `<div class="segmentos">${Array.from({ length: e.set + 1 }, (_, s) => `<button data-a="set" data-v="${s}" class="${ver.set === s ? 'si' : ''}">${s ? `Set ${s}` : 'Todo'}</button>`).join('')}</div>` : ''}
      </nav>
      <main class="informe">${contenido[ver.pestana]()}</main>`;
  };

  const acciones = {
    volver: () => ir(desdePista ? 'pista' : 'inicio', { id }),
    exportar: () => hojaExportar(partido),
    pestana({ v }) { ver.pestana = v; pintar(); },
    eq({ v }) { ver.eq = v; ver.jugador = 0; pintar(); },
    set({ v }) { ver.set = Number(v); pintar(); },
    f({ v }) { ver.f = v; ver.jugador = 0; pintar(); },
    jugador({ v }) { ver.jugador = Number(v); pintar(); },
    punto({ i }) {
      const n = Number(i);
      const ev = partido.eventos[n];
      revisarPunto({
        partido, estado: calcularEstado(partido, n), toques: ev.toques, gana: ev.gana, titulo: 'Corregir punto',
        async alGuardar(lista, gana) { Object.assign(ev, { toques: lista, gana }); await almacen.guardarPartido(partido); pintar(); },
        async alBorrar() { partido.eventos.splice(n, 1); await almacen.guardarPartido(partido); pintar(); }
      });
    }
  };
  pintar();
  alTocar(app, (a, d) => acciones[a]?.(d));
  return { volver: acciones.volver };
}
