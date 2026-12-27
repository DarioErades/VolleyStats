import { cuenta, porcentaje } from '../lib/tactile/estadisticas.js';
import { aEquipo, rival } from '../lib/tactile/geometria.js';
import { COMBINACIONES, FUNDAMENTOS, valorar } from '../lib/tactile/jugada.js';
import { codigosJugada, sinHuecos } from '../lib/tactile/dvw.js';
import { calcularEstado, enPista, jugadorDe, nombreCorto, posicionColocador } from '../lib/tactile/partido.js';
import { distribucion, filaDe, filtrarAcciones, metricas, origenPuntos, porJugador, racha, sideOut } from './datos.js';
import { esc } from '../js/util.js';

export const VALORES = ['#', '+', '!', '-', '/', '='];
export const CLASE = { '#': 'v-doble', '+': 'v-mas', '!': 'v-excl', '-': 'v-menos', '/': 'v-barra', '=': 'v-error' };
const NOMBRE_ZONA = { 4: 'Zona 4', 3: 'Centro', 2: 'Zona 2', 5: 'Zaguero 5', 6: 'Pipe', 1: 'Zaguero 1' };
const ORDEN_ROT = [1, 6, 5, 4, 3, 2];
const pct = (n) => (n === null ? '–' : `${n}%`);
const signo = (n) => (n > 0 ? `+${n}` : String(n));
const vacio = (texto) => `<p class="vacio">${texto}</p>`;
const color = (c, eq) => `<i class="equipo-color" style="background:${esc(c.partido.equipos[eq].color)}"></i>`;
const nombreEq = (c, eq) => esc(c.partido.equipos[eq].nombre);
export const nombreJ = (c, eq, d) => esc(nombreCorto(jugadorDe(c.partido, eq, d)));
const tarjeta = (titulo, html, { nota = '', clase = '' } = {}) => `<section class="tarjeta ${clase}"><header><h2>${titulo}</h2>${nota ? `<small>${nota}</small>` : ''}</header>${html}</section>`;

// ---------- resumen ----------
function comparar(c) {
  const otro = rival(c.eq);
  const lado = (eq) => {
    const fila = filaDe(filtrarAcciones(c.puntos, eq, c.f, eq === c.eq ? {} : { jugadores: [] }));
    return { fila, m: metricas(fila), so: sideOut(c.puntos, eq) };
  };
  const a = lado(c.eq);
  const b = lado(otro);
  const filas = [
    ['Ataque', a.m.ataque, b.m.ataque, '%', `${cuenta(a.fila.A, '#')} de ${a.fila.A.total}`, `${cuenta(b.fila.A, '#')} de ${b.fila.A.total}`],
    ['Eficacia en ataque', a.m.eficacia, b.m.eficacia, '%'],
    ['Recepción positiva', a.m.positiva, b.m.positiva, '%', `${a.fila.R.total} rec.`, `${b.fila.R.total} rec.`],
    ['Recepción perfecta', a.m.perfecta, b.m.perfecta, '%'],
    ['Side-out', a.so.so, b.so.so, '%', `${a.so.cambia} de ${a.so.recibe}`, `${b.so.cambia} de ${b.so.recibe}`],
    ['Break', a.so.bp, b.so.bp, '%', `${a.so.mantiene} de ${a.so.saca}`, `${b.so.mantiene} de ${b.so.saca}`],
    ['Saques directos', a.m.aces, b.m.aces, ''],
    ['Saques fallados', a.m.fallosSaque, b.m.fallosSaque, ''],
    ['Bloqueos punto', a.m.bloqueos, b.m.bloqueos, ''],
    ['Errores', a.fila.errores, b.fila.errores, '']
  ];
  const cifra = (v, u) => (v === null ? '–' : `${v}${u}`);
  const barra = (v, max, clase) => `<span class="barra ${clase}"><i style="width:${max ? Math.max(0, Math.min(100, (v || 0) / max * 100)) : 0}%"></i></span>`;
  return tarjeta('Comparación', `<div class="comparar">
    <div class="cab">${color(c, c.eq)}<b>${nombreEq(c, c.eq)}</b></div><span></span><div class="cab der"><b>${nombreEq(c, otro)}</b>${color(c, otro)}</div>
    ${filas.map(([t, x, y, u, sx = '', sy = '']) => {
    const max = u ? 100 : Math.max(x, y);
    return `<div class="lado"><b>${cifra(x, u)}</b><small>${sx}</small>${barra(x, max, 'mio')}</div><span class="que">${t}</span><div class="lado der">${barra(y, max, 'suyo')}<small>${sy}</small><b>${cifra(y, u)}</b></div>`;
  }).join('')}</div>`);
}

const ultimaAccion = (c, p) => {
  const a = [...p.acciones].reverse().find((x) => ['#', '=', '/'].includes(x.v) && !x.auto) || p.acciones.at(-1);
  return a ? `${FUNDAMENTOS[a.f]} ${a.v} del ${a.j} ${nombreJ(c, a.eq, a.j)} (${nombreEq(c, a.eq)})` : 'Sin acciones anotadas';
};
const tanteo = (c, m) => `${m[c.eq]}-${m[rival(c.eq)]}`;

function evolucion(c) {
  const sets = [...new Set(c.puntos.map((p) => p.set))];
  const dif = (p) => p.despues[c.eq] - p.despues[rival(c.eq)];
  const tope = Math.max(4, ...c.puntos.map((p) => Math.abs(dif(p))));
  const elegido = c.puntos.find((p) => p.n === c.ui.punto) || c.puntos.at(-1);
  const graficas = sets.map((s) => {
    const lista = c.puntos.filter((p) => p.set === s);
    return `<div class="set-ev" style="flex:${Math.max(10, lista.length)}"><div class="columnas-ev">${lista.map((p) => {
      const d = dif(p);
      const alto = Math.abs(d) / tope * 50;
      return `<button data-a="punto" data-v="${p.n}" class="${p === elegido ? 'si' : ''}" aria-label="${tanteo(c, p.despues)}"><i class="${d > 0 ? 'mio' : d < 0 ? 'suyo' : 'cero'}" style="height:${alto}%;${d < 0 ? 'top' : 'bottom'}:50%"></i></button>`;
    }).join('')}</div><small>Set ${s} · ${tanteo(c, lista.at(-1).despues)}</small></div>`;
  });
  return tarjeta('Ventaja punto a punto', c.puntos.length ? `<div class="leyenda-ev"><span><i class="mio"></i>Por delante</span><span><i class="suyo"></i>Por detrás</span><small>Máximo ${tope}</small></div><div class="evolucion">${graficas.join('')}</div>
    <p class="pie-ev"><b>${tanteo(c, elegido.despues)}</b> ${ultimaAccion(c, elegido)}</p>` : vacio('Aún no hay puntos.'));
}

function comoSePuntua(c) {
  const NOMBRES = { ataque: 'Ataque', saque: 'Saque', bloqueo: 'Bloqueo', regalo: 'Error rival' };
  const fila = (eq) => {
    const o = origenPuntos(c.puntos, eq);
    const total = Object.values(o).reduce((n, x) => n + x, 0);
    return `<div class="origen"><div class="cab">${color(c, eq)}<b>${nombreEq(c, eq)}</b><span>${total} puntos</span></div><div class="partes">${Object.entries(o).map(([k, n]) => `<div><b>${n}</b><small>${NOMBRES[k]}</small><span class="barra ${eq === c.eq ? 'mio' : 'suyo'}"><i style="width:${total ? n / total * 100 : 0}%"></i></span></div>`).join('')}</div></div>`;
  };
  return tarjeta('De dónde salen los puntos', fila(c.eq) + fila(rival(c.eq)));
}

function pistaAhora(c) {
  const e = c.estado;
  if (!e.campo || e.setTerminado) return '';
  const media = (eq) => {
    const seis = enPista(c.partido, eq, e.campo[eq], e.saca === eq);
    const de = (pos) => seis.find((j) => j.pos === pos);
    return `<div><div class="cab">${color(c, eq)}<b>${nombreEq(c, eq)}</b><span>Colocador en P${posicionColocador(e.campo[eq])}${e.saca === eq ? ' · saca' : ''}</span></div>
      <div class="seis">${[4, 3, 2, 5, 6, 1].map((pos) => {
      const j = de(pos);
      const { fila } = porJugador(c.setActual.flatMap((p) => p.acciones.filter((a) => a.eq === eq && a.j === j.dorsal)))[0] || { fila: filaDe([]) };
      return `<button data-a="jugador" data-eq="${eq}" data-v="${j.dorsal}" class="${j.libero ? 'libero' : ''}"><b>${j.dorsal}</b><span>${nombreJ(c, eq, j.dorsal)}</span><small>${fila.A.total ? `At. ${cuenta(fila.A, '#')}/${fila.A.total}` : fila.R.total ? `Rec. ${pct(porcentaje(cuenta(fila.R, '#', '+'), fila.R.total))}` : esc(j.rol)}</small></button>`;
    }).join('')}</div></div>`;
  };
  return tarjeta('Ahora en pista', `<div class="dos">${media(c.eq)}${media(rival(c.eq))}</div>`, { nota: `Números del set ${e.set}` });
}

function avisos(c) {
  const lista = [];
  const r = racha(c.todos);
  if (r?.n >= 3 && !c.estado.setTerminado) lista.push(`<b>${nombreEq(c, r.eq)}</b> lleva ${r.n} puntos seguidos`);
  const rots = ORDEN_ROT.map((n) => ({ n, ...sideOut(c.puntos.filter((p) => p.rot[c.eq] === n), c.eq) })).filter((x) => x.recibe + x.saca >= 5);
  const peor = rots.sort((a, b) => a.saldo - b.saldo)[0];
  if (peor?.saldo <= -2) lista.push(`Con el colocador en <b>P${peor.n}</b> el saldo es ${signo(peor.saldo)}`);
  const recepcion = porJugador(filtrarAcciones(c.puntos, c.eq, c.f).filter((a) => a.f === 'R')).filter((x) => x.fila.R.total >= 5)
    .map((x) => ({ ...x, p: porcentaje(cuenta(x.fila.R, '#', '+'), x.fila.R.total) })).sort((a, b) => a.p - b.p)[0];
  if (recepcion && recepcion.p < 45) lista.push(`El <b>${recepcion.dorsal} ${nombreJ(c, c.eq, recepcion.dorsal)}</b> recibe con un ${recepcion.p}% de positivas (${recepcion.fila.R.total})`);
  const peligro = porJugador(filtrarAcciones(c.puntos, rival(c.eq), c.f, { jugadores: [] }).filter((a) => a.f === 'A')).filter((x) => x.fila.A.total >= 5)
    .map((x) => ({ ...x, n: cuenta(x.fila.A, '#') })).sort((a, b) => b.n - a.n)[0];
  if (peligro?.n >= 3) lista.push(`Del rival, el <b>${peligro.dorsal} ${nombreJ(c, rival(c.eq), peligro.dorsal)}</b> lleva ${peligro.n} de ${peligro.fila.A.total} en ataque`);
  return lista.length ? `<ul class="avisos">${lista.map((t) => `<li>${t}</li>`).join('')}</ul>` : '';
}

export const resumen = (c) => `${avisos(c)}<div class="rejilla-resumen">${comparar(c)}<div class="pila">${evolucion(c)}${comoSePuntua(c)}</div></div>${pistaAhora(c)}`;

// ---------- jugadores ----------
const COLUMNAS = [
  ['puntos', 'Puntos', (f) => f.puntos], ['errores', 'Errores', (f) => f.errores], ['saldo', '+/-', (f) => f.puntos - f.errores, signo],
  ['sT', 'Total', (f) => f.S.total, null, 'Saque'], ['s#', '#', (f) => cuenta(f.S, '#')], ['s=', '=', (f) => cuenta(f.S, '=')],
  ['rT', 'Total', (f) => f.R.total, null, 'Recepción'], ['r=', '=', (f) => cuenta(f.R, '=')], ['r+', '#+', (f) => porcentaje(cuenta(f.R, '#', '+'), f.R.total), pct], ['r#', '#', (f) => porcentaje(cuenta(f.R, '#'), f.R.total), pct],
  ['aT', 'Total', (f) => f.A.total, null, 'Ataque'], ['a#', '#', (f) => cuenta(f.A, '#')], ['a=', '=', (f) => cuenta(f.A, '=')], ['a/', '/', (f) => cuenta(f.A, '/')], ['a%', 'Punto', (f) => porcentaje(cuenta(f.A, '#'), f.A.total), pct], ['aE', 'Eficacia', (f) => (f.A.total ? Math.round((cuenta(f.A, '#') - cuenta(f.A, '=', '/')) / f.A.total * 100) : null), pct],
  ['b#', '#', (f) => cuenta(f.B, '#'), null, 'Bloqueo'], ['dT', 'Total', (f) => f.D.total, null, 'Defensa']
];

export function jugadores(c) {
  const lista = porJugador(c.acciones);
  if (!lista.length) return vacio('Ninguna acción cumple estos filtros.');
  const col = COLUMNAS.find(([k]) => k === c.ui.orden);
  if (col) lista.sort((a, b) => (col[2](b.fila) ?? -999) - (col[2](a.fila) ?? -999));
  const celdas = (f) => COLUMNAS.map(([k, , v, fmt, grupo]) => { const x = v(f); return `<td class="${grupo ? 'corte' : ''} ${k === c.ui.orden ? 'orden' : ''}">${fmt ? fmt(x) : x || '<span class="nada">0</span>'}</td>`; }).join('');
  const grupos = [];
  COLUMNAS.forEach(([, , , , g], i) => { if (g || !i) grupos.push({ t: g || 'Balance', n: 0 }); grupos.at(-1).n++; });
  const total = filaDe(c.acciones);
  return tarjeta('Jugadores', `<div class="desliza"><table class="datos"><thead><tr><th></th>${grupos.map((g, i) => `<th colspan="${g.n}" class="${i ? 'corte' : ''}">${g.t}</th>`).join('')}</tr>
      <tr><th><button data-a="ordenar" data-v="" class="${c.ui.orden ? '' : 'si'}">Dorsal</button></th>${COLUMNAS.map(([k, t, , , g]) => `<th class="${g ? 'corte' : ''}"><button data-a="ordenar" data-v="${k}" class="${c.ui.orden === k ? 'si' : ''}">${t}</button></th>`).join('')}</tr></thead>
      <tbody>${lista.map(({ dorsal, fila }) => `<tr data-a="jugador" data-eq="${c.eq}" data-v="${dorsal}" class="${c.f.jugadores.includes(dorsal) ? 'si' : ''}"><th><b>${dorsal}</b> ${nombreJ(c, c.eq, dorsal)}</th>${celdas(fila)}</tr>`).join('')}
      <tr class="total"><th>${c.f.jugadores.length ? 'Selección' : 'Equipo'}</th>${celdas(total)}</tr></tbody></table></div>`, { nota: 'Toca a un jugador para filtrar por él' })
    + tarjeta('Reparto de valoraciones', `<div class="repartos">${Object.keys(FUNDAMENTOS).filter((k) => total[k].total).map((k) => `<div><span>${FUNDAMENTOS[k]}</span><div class="reparto">${VALORES.filter((v) => total[k][v]).map((v) => `<b class="${CLASE[v]}" style="flex:${total[k][v]}">${v} ${total[k][v]}</b>`).join('')}</div></div>`).join('')}</div>`);
}

// ---------- direcciones ----------
const CELDAS = [[4, 3, 2], [7, 8, 9], [5, 6, 1]];

export function direcciones(c) {
  const con = 'SREAD'.split('').filter((k) => !c.f.fundamentos.length || c.f.fundamentos.includes(k));
  const f = con.includes(c.ui.mapaF) ? c.ui.mapaF : con[0];
  const lista = f ? c.acciones.filter((a) => a.f === f && !a.auto && !a.implicito) : [];
  const xy = (p) => { const { u, d } = aEquipo(p, c.eq); return [Math.round(u * 100), Math.round(900 + d * 100)]; };
  const enRival = 'SA'.includes(f);
  let encima = '';
  if (c.ui.mapa === 'zonas') {
    const max = Math.max(1, ...CELDAS.flat().map((z) => lista.filter((a) => a.llegada === z).length));
    encima = CELDAS.flatMap((fila, y) => fila.map((z, x) => {
      const suyas = lista.filter((a) => a.llegada === z);
      const [px, py] = enRival ? [(2 - x) * 300, (2 - y) * 300] : [x * 300, 900 + y * 300];
      const buenas = suyas.filter((a) => a.v === '#' || (!enRival && a.v === '+')).length;
      return `<g class="celda" data-a="zona" data-v="${z}"><rect x="${px + 4}" y="${py + 4}" width="292" height="292" style="fill-opacity:${suyas.length ? 0.25 + 0.7 * suyas.length / max : 0}"/><text class="n-zona" x="${px + 24}" y="${py + 48}">${z}</text>
        ${suyas.length ? `<text class="n-total" x="${px + 150}" y="${py + 165}">${suyas.length}</text><text class="n-pct" x="${px + 150}" y="${py + 225}">${porcentaje(buenas, suyas.length)}% ${enRival ? 'punto' : 'buenas'}</text>` : ''}</g>`;
    })).join('');
  } else {
    encima = lista.map((a) => {
      const [x1, y1] = xy(a.ini);
      const [x2, y2] = xy(a.fin);
      return `<g class="flecha ${CLASE[a.v]}"><path d="M${x1} ${y1}L${x2} ${y2}"/><circle cx="${x2}" cy="${y2}" r="24"/><text x="${x2}" y="${y2 + 11}">${a.v}</text></g>`;
    }).join('');
  }
  const segmento = (accion, opciones, actual) => `<div class="segmentos">${opciones.map(([v, t]) => `<button data-a="${accion}" data-v="${v}" class="${v === actual ? 'si' : ''}">${t}</button>`).join('')}</div>`;
  const quienes = porJugador(lista);
  return `<div class="mandos">${segmento('mapaF', con.map((k) => [k, FUNDAMENTOS[k]]), f)}${segmento('mapa', [['flechas', 'Flechas'], ['zonas', 'Zonas']], c.ui.mapa)}</div>
    <div class="mapa"><section class="tarjeta"><svg viewBox="-170 -170 1240 2140" role="img" aria-label="Direcciones"><rect class="libre" x="-170" y="-170" width="1240" height="2140" rx="24"/><rect class="suelo" width="900" height="1800"/><rect class="ataque" y="600" width="900" height="600"/>
      <path class="rayas" d="M0 0H900V1800H0ZM0 600H900M0 1200H900"/><path class="malla" d="M-60 900H960"/>${encima}
      <text class="rotulo" x="450" y="-60">${nombreEq(c, rival(c.eq))}</text><text class="rotulo" x="450" y="1900">${nombreEq(c, c.eq)}</text></svg></section>
    <div class="pila">${tarjeta(`${lista.length} ${lista.length === 1 ? 'acción' : 'acciones'}`, lista.length ? `<div class="valores-mapa">${VALORES.map((v) => { const n = lista.filter((a) => a.v === v).length; return `<button data-a="valor" data-v="${v}" class="${c.f.valores.includes(v) ? 'si' : ''}"><b class="simbolo ${CLASE[v]}">${v}</b><span>${n}</span><small>${pct(porcentaje(n, lista.length))}</small></button>`; }).join('')}</div>` : vacio('Ninguna acción cumple estos filtros.'))}
      ${quienes.length ? tarjeta('Quién', `<ul class="quienes">${quienes.sort((a, b) => b.fila[f].total - a.fila[f].total).map(({ dorsal, fila }) => `<li><button data-a="jugador" data-eq="${c.eq}" data-v="${dorsal}" class="${c.f.jugadores.includes(dorsal) ? 'si' : ''}"><b>${dorsal}</b><span>${nombreJ(c, c.eq, dorsal)}</span><small>${fila[f].total}</small><small>${pct(porcentaje(enRival ? cuenta(fila[f], '#') : cuenta(fila[f], '#', '+'), fila[f].total))}</small></button></li>`).join('')}</ul>`, { nota: enRival ? '% de punto' : '% positivas' }) : ''}</div></div>`;
}

// ---------- rotaciones ----------
export function rotaciones(c) {
  if (!c.puntos.length) return vacio('Ningún punto cumple estos filtros.');
  const actual = c.estado.campo && !c.estado.setTerminado ? posicionColocador(c.estado.campo[c.eq]) : 0;
  const tarjetas = ORDEN_ROT.map((n) => {
    const puntos = c.puntos.filter((p) => p.rot[c.eq] === n);
    const s = sideOut(puntos, c.eq);
    const m = metricas(filaDe(filtrarAcciones(puntos, c.eq, c.f)));
    const linea = (t, v, detalle) => `<div class="linea"><span>${t}</span><b>${pct(v)}</b><small>${detalle}</small><span class="barra mio"><i style="width:${v || 0}%"></i></span></div>`;
    return `<button class="rotacion ${n === actual ? 'actual' : ''} ${c.f.rot.includes(n) ? 'si' : ''}" data-a="rot" data-v="${n}"><header><b>P${n}</b>${n === actual ? '<em>Ahora</em>' : ''}<strong class="${s.saldo > 0 ? 'bien' : s.saldo < 0 ? 'mal' : ''}">${signo(s.saldo)}</strong></header>
      ${linea('Side-out', s.so, `${s.cambia} de ${s.recibe}`)}${linea('Break', s.bp, `${s.mantiene} de ${s.saca}`)}${linea('Ataque', m.ataque, '')}${linea('Recepción positiva', m.positiva, '')}</button>`;
  });
  return `<p class="ayuda">P1 es con el colocador en la posición 1. El número grande es puntos ganados menos perdidos. Toca una rotación para filtrar.</p><div class="rotaciones">${tarjetas.join('')}</div>`;
}

// ---------- distribución ----------
export function reparto(c) {
  const { total, zonas } = distribucion(c.acciones);
  const filtro = `<div class="mandos"><span>Con recepción o defensa</span><div class="segmentos">${[['', 'Cualquiera'], ['buena', 'Buena # +'], ['regular', 'Regular !'], ['mala', 'Mala -']].map(([v, t]) => `<button data-a="tras" data-v="${v}" class="${(c.f.tras.length === 1 ? c.f.tras[0] : '') === v && c.f.tras.length < 2 ? 'si' : ''}">${t}</button>`).join('')}</div></div>`;
  if (!total) return filtro + vacio('Ningún ataque cumple estos filtros.');
  const max = Math.max(...Object.values(zonas).map((z) => z.total));
  const campo = `<div class="campo-reparto"><i class="red">Red</i>${[4, 3, 2, 5, 6, 1].map((z) => {
    const { total: n, punto, fallo } = zonas[z];
    return `<div class="${n ? '' : 'nadie'}" style="--f:${Math.round(n / max * 70)}%"><small>${NOMBRE_ZONA[z]}</small><b>${pct(porcentaje(n, total))}</b><span>${n ? `${punto} ${punto === 1 ? 'punto' : 'puntos'} y ${fallo} ${fallo === 1 ? 'fallo' : 'fallos'} en ${n}` : 'Sin ataques'}</span></div>`;
  }).join('')}</div>`;
  const filas = ORDEN_ROT.map((n) => [n, distribucion(c.acciones.filter((a) => a.punto.rot[c.eq] === n))]);
  const tabla = `<div class="desliza"><table class="datos"><thead><tr><th>Colocador en</th>${[4, 3, 2, 5, 6, 1].map((z) => `<th>${NOMBRE_ZONA[z]}</th>`).join('')}<th class="corte">Ataques</th></tr></thead><tbody>${filas.map(([n, d]) => `<tr><th><b>P${n}</b></th>${[4, 3, 2, 5, 6, 1].map((z) => { const p = porcentaje(d.zonas[z].total, d.total); return `<td><span class="calor" style="--f:${p || 0}%">${p ? `${p}%` : '<span class="nada">0</span>'}</span></td>`; }).join('')}<td class="corte">${d.total}</td></tr>`).join('')}</tbody></table></div>`;
  const combos = new Map();
  c.acciones.filter((a) => a.f === 'A' && a.comb).forEach((a) => combos.set(a.comb, [...(combos.get(a.comb) || []), a]));
  const lista = [...combos].sort((a, b) => b[1].length - a[1].length).map(([k, l]) => `<tr><th><b>${esc(k)}</b> ${esc(COMBINACIONES[k]?.texto || '')}</th><td>${l.length}</td><td>${pct(porcentaje(l.length, total))}</td><td>${l.filter((a) => a.v === '#').length}</td><td>${l.filter((a) => a.v === '=' || a.v === '/').length}</td><td>${pct(porcentaje(l.filter((a) => a.v === '#').length, l.length))}</td></tr>`);
  return `${filtro}<div class="rejilla-reparto">${tarjeta('Desde dónde se ataca', campo, { nota: `${total} ataques` })}${tarjeta('Por tipo de ataque', `<div class="desliza"><table class="datos"><thead><tr><th>Ataque</th><th>Total</th><th>Parte</th><th>#</th><th>= /</th><th>Punto</th></tr></thead><tbody>${lista.join('')}</tbody></table></div>`)}</div>${tarjeta('Reparto según la rotación', tabla)}`;
}

// ---------- jugadas ----------
const etiqueta = (codigo, v, clase = '') => `<i class="codigo ${CLASE[v] || ''} ${clase}">${esc(codigo)}</i>`;

export function jugadaEnCurso(c) {
  const { enCurso, criterio } = c.partido;
  if (!enCurso.length) return '';
  const v = valorar(enCurso, null, criterio);
  return codigosJugada(enCurso, null, criterio).map((x, i) => etiqueta(sinHuecos(x), v[i])).join('');
}

export function jugadas(c) {
  const buscadas = new Set(c.acciones);
  const concreto = ['jugadores', 'fundamentos', 'valores', 'tras', 'origen', 'combos', 'tempos', 'salida', 'llegada'].some((k) => c.f[k].length);
  const lista = c.puntos.filter((p) => !concreto || p.acciones.some((a) => buscadas.has(a))).reverse();
  if (!lista.length) return vacio('Ninguna jugada cumple estos filtros.');
  let set = 0;
  return `<p class="ayuda">${lista.length} ${lista.length === 1 ? 'punto' : 'puntos'}, el último primero.${concreto ? ' Resaltadas las acciones que cumplen los filtros.' : ''}</p><ol class="jugadas">${lista.map((p) => {
    const titulo = p.set === set ? '' : `<li class="titulo">Set ${set = p.set}</li>`;
    return `${titulo}<li><b class="${p.gana === c.eq ? 'gana' : 'pierde'}">${tanteo(c, p.despues)}</b>${color(c, p.gana)}<span class="codigos">${p.acciones.map((a) => etiqueta(a.codigo, a.v, concreto && !buscadas.has(a) ? 'apagado' : '')).join('') || 'Sin acciones'}</span></li>`;
  }).join('')}</ol>`;
}

export const estadoDe = calcularEstado;
