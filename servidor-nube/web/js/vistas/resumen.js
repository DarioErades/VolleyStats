// Resumen del equipo: indicadores, evolución, cómo se ganan y pierden los puntos, fundamentos y líderes.
import { analizarEquipo } from '../../lib/estadisticas-equipo-pista.js';
import { esc, pct, fPct, fNum, fSigno, fFecha, kpi, vacio, barraCodigos, jugadorHtml } from '../util.js';
import { grafica, lienzo, linea, COLORES, color } from '../graficas.js';
import { distribucionCodigos, FUNDAMENTOS, mediaMovil } from '../calculos.js';
import { victoria } from '../estado.js';
import { barraFiltros } from './filtros.js';

export function vistaResumen(cont, ctx) {
  const { eq } = ctx;
  const filtros = barraFiltros(eq);
  const partidos = filtros.partidos;
  const cab = `<div class="titulo-vista"><div>
    <h1>${esc(eq.nombre)}</h1>
    <p>${eq.partidos.length} partidos en la nube${eq.partidos.length ? ` · del ${fFecha(eq.partidos[0].fecha)} al ${fFecha(eq.partidos.at(-1).fecha)}` : ''}</p>
  </div></div>`;
  if (!partidos.length) {
    cont.innerHTML = cab + filtros.html + vacio('No hay partidos con estos filtros', 'Cambia los filtros para ver datos.');
    filtros.montar(() => vistaResumen(cont, ctx));
    return;
  }

  const r = analizarEquipo(partidos, eq.jugadores);
  const e = r.equipo;
  const setsJugados = r.sets.ganados + r.sets.perdidos;
  const so = pct(r.global.so.ganados, r.global.so.total);
  const bp = pct(r.global.bp.ganados, r.global.bp.total);
  const atEf = pct(e.ataque.puntos - e.ataque.err - e.ataque.bloq, e.ataque.total);
  const atPts = pct(e.ataque.puntos, e.ataque.total);
  const recPos = pct(e.recepcion.positiva, e.recepcion.total);
  const recPerf = pct(e.recepcion.perfecta, e.recepcion.total);
  const aces = pct(e.saque.ace, e.saque.total);
  const errSaque = pct(e.saque.err, e.saque.total);
  const erroresPropios = e.saque.err + e.recepcion.err + e.ataque.err + e.ataque.bloq + e.bloqueo.err + e.defensa.err;
  const forma = partidos.slice(-10).map((p) => victoria(p));
  const pctVict = pct(r.victorias, r.victorias + r.derrotas);

  const dist = distribucionCodigos(partidos);
  const lideres = liderazgo(r.jugadores);

  cont.innerHTML = `${cab}${filtros.html}
    <div class="kpis">
      ${kpi('Balance', `${r.victorias}–${r.derrotas}`, `${fPct(pctVict)} de victorias${r.sinSetsCerrados ? ` · ${r.sinSetsCerrados} sin terminar` : ''}`, { barra: pctVict, destacado: true })}
      ${kpi('Sets', `${r.sets.ganados}–${r.sets.perdidos}`, `${fPct(pct(r.sets.ganados, setsJugados))} ganados`, { barra: pct(r.sets.ganados, setsJugados) })}
      ${kpi('Puntos', `${r.global.puntosFavor}–${r.global.puntosContra}`, `Diferencia ${fSigno(r.global.puntosFavor - r.global.puntosContra)}`)}
      ${kpi('Side-out', fPct(so), `${r.global.so.ganados} de ${r.global.so.total} recibiendo`, { barra: so })}
      ${kpi('Break-point', fPct(bp), `${r.global.bp.ganados} de ${r.global.bp.total} sacando`, { barra: bp })}
      ${kpi('Ataque', fPct(atPts), `Eficacia ${fPct(atEf)} · ${e.ataque.total} ataques`, { barra: atPts })}
      ${kpi('Recepción +', fPct(recPos), `Perfecta ${fPct(recPerf)} · ${e.recepcion.total} rec.`, { barra: recPos })}
      ${kpi('Saque (aces)', fPct(aces), `Errores ${fPct(errSaque)} · ${e.saque.total} saques`, { barra: aces })}
      ${kpi('Bloqueo', fNum(setsJugados ? e.bloqueo.puntos / setsJugados : null, 2), `puntos por set · ${e.bloqueo.puntos} en total`)}
      ${kpi('Errores propios', fNum(setsJugados ? erroresPropios / setsJugados : null, 1), `por set · ${erroresPropios} en total`)}
    </div>

    <div class="tarjeta" style="margin-top:16px;display:flex;align-items:center;gap:14px;flex-wrap:wrap">
      <h4>Forma (últimos ${forma.length})</h4>
      <div class="sets-mini">${forma.map((v) => `<span class="${v === true ? 'g' : v === false ? 'p' : ''}">${v === true ? 'V' : v === false ? 'D' : '–'}</span>`).join('')}</div>
      <span class="espaciador" style="flex:1"></span>
      <span class="muted">Racha ganadora máx. <b class="mono">${r.rachas.ganadora}</b> puntos · perdedora máx. <b class="mono">${r.rachas.perdedora}</b> · mayor ventaja <b class="mono">+${r.rachas.ventajaMax}</b></span>
    </div>

    <div class="rejilla r2 seccion">
      <div class="tarjeta"><div class="tarjeta-cab"><div><h3>Side-out y break-point por partido</h3><p>Línea discontinua: media móvil de 3 partidos</p></div></div>${lienzo('g-sobp')}</div>
      <div class="tarjeta"><div class="tarjeta-cab"><div><h3>Ataque y recepción por partido</h3><p>Puntos de ataque, eficacia (puntos − errores − bloqueados) y recepción positiva</p></div></div>${lienzo('g-atrec')}</div>
      <div class="tarjeta"><div class="tarjeta-cab"><div><h3>Puntos a favor y en contra</h3><p>Puntos cerrados con datos de cada partido</p></div></div>${lienzo('g-puntos')}</div>
      <div class="tarjeta"><div class="tarjeta-cab"><div><h3>Rendimiento por set</h3><p>Sets ganados y diferencia media según el número de set</p></div></div>${lienzo('g-sets')}</div>
    </div>

    <div class="rejilla r2 seccion">
      <div class="tarjeta"><h3>Cómo ganamos los puntos</h3>${lienzo('g-ganamos', 'baja')}</div>
      <div class="tarjeta"><h3>Cómo perdemos los puntos</h3>${lienzo('g-perdemos', 'baja')}</div>
    </div>

    <div class="rejilla r2 seccion">
      <div class="tarjeta">
        <div class="tarjeta-cab"><div><h3>Calidad por fundamento</h3><p>Reparto de códigos: # perfecto/punto · + positivo · ! regular · − negativo · / malo o bloqueado · = error</p></div></div>
        ${FUNDAMENTOS.filter((f) => dist[f.k].total).map((f) => `<div class="fila-dist"><span>${f.t}</span>${barraCodigos(dist[f.k], dist[f.k].total)}<span class="num">${dist[f.k].total}</span></div>`).join('') || '<p class="muted">Sin acciones.</p>'}
      </div>
      <div class="tarjeta">
        <h3>Líderes</h3>
        <div class="rejilla r2">${lideres.map((l) => `<a class="kpi" href="#/equipo/${encodeURIComponent(eq.clave)}/jugador/${l.j.dorsal}" style="color:inherit;text-decoration:none">
          <div class="etq">${esc(l.t)}</div>
          <div style="margin:6px 0 2px">${jugadorHtml(l.j.dorsal, l.j.nombre)}</div>
          <div class="sub mono">${l.v}</div></a>`).join('') || '<p class="muted">Aún no hay suficientes acciones.</p>'}</div>
      </div>
    </div>

    <div class="rejilla r2 seccion">
      <div class="tarjeta"><div class="tarjeta-cab"><div><h3>Final de set (desde 20–20 o 11–11 en el 5º)</h3><p>Los puntos que deciden sets</p></div></div>
        <div class="kpis">
          ${kpi('Ganados', fPct(pct(r.clutch.ganados, r.clutch.total)), `${r.clutch.ganados} de ${r.clutch.total}`)}
          ${kpi('Side-out', fPct(pct(r.clutch.so.ganados, r.clutch.so.total)), `${r.clutch.so.total} puntos`)}
          ${kpi('Break-point', fPct(pct(r.clutch.bp.ganados, r.clutch.bp.total)), `${r.clutch.bp.total} puntos`)}
        </div>
      </div>
      <div class="tarjeta"><div class="tarjeta-cab"><div><h3>Duración del rally</h3><p>Según el número de contactos propios</p></div></div>
        <div class="kpis">
          ${kpi('Cortos (≤2)', fPct(pct(r.largo.corto.ganados, r.largo.corto.total)), `${r.largo.corto.total} puntos`)}
          ${kpi('Medios (3-4)', fPct(pct(r.largo.medio.ganados, r.largo.medio.total)), `${r.largo.medio.total} puntos`)}
          ${kpi('Largos (5+)', fPct(pct(r.largo.largo.ganados, r.largo.largo.total)), `${r.largo.largo.total} puntos`)}
        </div>
      </div>
    </div>

    <div class="seccion"><div class="tarjeta-cab" style="margin-bottom:12px"><h2>Últimos partidos</h2><a href="#/equipo/${encodeURIComponent(eq.clave)}/partidos">Ver todos →</a></div>
      <div class="lista-partidos">${[...r.partidos].reverse().slice(0, 6).map((p) => filaPartido(p)).join('')}</div>
    </div>`;

  filtros.montar(() => vistaResumen(cont, ctx));
  const c = COLORES();
  const etiquetas = r.partidos.map((p) => `${fFecha(p.fecha, true)} · ${p.rival}`);
  const sos = r.partidos.map((p) => p.so); const bps = r.partidos.map((p) => p.bp);
  grafica('g-sobp', { type: 'line', data: { labels: etiquetas, datasets: [
    linea('Side-out %', sos, c[0]), linea('Break-point %', bps, c[1]),
    linea('SO media', mediaMovil(sos), c[0], { borderDash: [5, 4], pointRadius: 0, borderWidth: 1.5 }),
    linea('BP media', mediaMovil(bps), c[1], { borderDash: [5, 4], pointRadius: 0, borderWidth: 1.5 })
  ] }, options: { scales: { y: { suggestedMin: 0, suggestedMax: 100, ticks: { callback: (v) => `${v}%` } }, x: { ticks: { maxRotation: 0, autoSkip: true } } } } });
  grafica('g-atrec', { type: 'line', data: { labels: etiquetas, datasets: [
    linea('Ataque puntos %', r.partidos.map((p) => p.ataquePuntos), c[0]), linea('Ataque eficacia %', r.partidos.map((p) => p.ataqueEf), c[4]),
    linea('Recepción + %', r.partidos.map((p) => p.recPos), c[2])
  ] }, options: { scales: { y: { ticks: { callback: (v) => `${v}%` } }, x: { ticks: { maxRotation: 0, autoSkip: true } } } } });
  grafica('g-puntos', { type: 'bar', data: { labels: etiquetas, datasets: [
    { label: 'A favor', data: r.partidos.map((p) => p.favor), backgroundColor: color('--ok'), borderRadius: 4 },
    { label: 'En contra', data: r.partidos.map((p) => p.contra), backgroundColor: color('--bad'), borderRadius: 4 }
  ] }, options: { scales: { x: { ticks: { maxRotation: 0, autoSkip: true } } } } });
  const setsN = Object.keys(r.porSetNum).sort();
  grafica('g-sets', { type: 'bar', data: { labels: setsN.map((s) => `Set ${s}`), datasets: [
    { label: '% sets ganados', data: setsN.map((s) => pct(r.porSetNum[s].ganados, r.porSetNum[s].jugados)), backgroundColor: c[0], borderRadius: 4, yAxisID: 'y' },
    { type: 'line', label: 'Diferencia media', data: setsN.map((s) => r.porSetNum[s].dif / r.porSetNum[s].jugados), borderColor: c[1], backgroundColor: c[1], yAxisID: 'y1', tension: 0.3 }
  ] }, options: { scales: { y: { min: 0, max: 100, ticks: { callback: (v) => `${v}%` } }, y1: { position: 'right', grid: { display: false }, ticks: { color: color('--text-2') } } } } });
  const dona = (id, datos, paleta) => {
    const ent = Object.entries(datos).sort((a, b) => b[1] - a[1]);
    grafica(id, { type: 'doughnut', data: { labels: ent.map(([k]) => k), datasets: [{ data: ent.map(([, v]) => v), backgroundColor: paleta, borderColor: color('--card'), borderWidth: 2 }] }, options: { cutout: '62%' } });
  };
  dona('g-ganamos', r.ganamos, ['#22c55e', '#4ade80', '#86efac', '#14b8a6', '#60a5fa', '#a78bfa']);
  dona('g-perdemos', r.perdemos, ['#ef4444', '#f87171', '#fb923c', '#fbbf24', '#f472b6', '#a78bfa', '#94a3b8', '#64748b']);
}

export function filaPartido(p) {
  const v = p.victoria;
  return `<a class="partido-fila" href="#/partido/${encodeURIComponent(p.id)}">
    <span class="fecha fecha-col">${fFecha(p.fecha)}</span>
    <span><span class="vs">vs ${esc(p.rival)}</span><br><span class="parc">${esc(p.parciales || '')}</span></span>
    <span class="parc">SO ${fPct(p.so)} · BP ${fPct(p.bp)}</span>
    <span class="resultado-badge ${v === true ? 'v' : v === false ? 'd' : 'n'}">${esc(p.sets)}</span>
  </a>`;
}

function liderazgo(jugadores) {
  const mejor = (filtro, valor, fmt, t) => {
    const c = jugadores.filter(filtro);
    if (!c.length) return null;
    const j = c.reduce((a, b) => (valor(b) > valor(a) ? b : a));
    return valor(j) == null ? null : { t, j, v: fmt(j) };
  };
  return [
    mejor((j) => j.anotados > 0, (j) => j.anotados, (j) => `${j.anotados} puntos (${j.ataque.puntos} at · ${j.saque.ace} ace · ${j.bloqueo.puntos} blq)`, 'Máximo anotador'),
    mejor((j) => j.ataque.total >= 15, (j) => j.ataqueEf, (j) => `${fPct(j.ataqueEf)} eficacia en ${j.ataque.total} ataques`, 'Mejor atacante'),
    mejor((j) => j.recepcion.total >= 15, (j) => pct(j.recepcion.positiva, j.recepcion.total), (j) => `${fPct(pct(j.recepcion.positiva, j.recepcion.total))} positiva en ${j.recepcion.total}`, 'Mejor receptor'),
    mejor((j) => j.saque.ace > 0, (j) => j.saque.ace, (j) => `${j.saque.ace} aces en ${j.saque.total} saques`, 'Más aces'),
    mejor((j) => j.bloqueo.puntos > 0, (j) => j.bloqueo.puntos, (j) => `${j.bloqueo.puntos} puntos de bloqueo`, 'Mejor bloqueador'),
    mejor((j) => j.votoN >= 15, (j) => j.voto, (j) => `Voto ${fNum(j.voto, 1)} en ${j.votoN} acciones`, 'Mejor valoración')
  ].filter(Boolean);
}
