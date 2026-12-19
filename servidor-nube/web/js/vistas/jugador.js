// Ficha de un jugador: indicadores, evolución partido a partido, calidad por fundamento frente
// al equipo, ataque por rotación / situación / tipo, perfil comparado y tabla por partido.
import { analizarEquipo } from '../../lib/estadisticas-equipo-pista.js';
import { esc, pct, fPct, fNum, fFecha, kpi, tabla, calor, vacio, barraCodigos } from '../util.js';
import { grafica, lienzo, linea, COLORES, color } from '../graficas.js';
import { distribucionCodigos, evolucionJugador, ataqueDetalleJugador, FUNDAMENTOS, efAtaque, ptsAtaque, percentil, mediaMovil } from '../calculos.js';
import { barraFiltros } from './filtros.js';

const METRICAS = [
  { k: 'voto', t: 'Voto (0-10)', f: (s) => s.voto, max: 10 },
  { k: 'atq', t: 'Ataque puntos %', f: (s) => (s.ataque.total ? s.ataque.ptsPct : null), pct: true },
  { k: 'atqef', t: 'Ataque eficacia %', f: (s) => (s.ataque.total ? ((s.ataque.puntos - s.ataque.errores - s.ataque.bloqueados) / s.ataque.total) * 100 : null), pct: true },
  { k: 'rec', t: 'Recepción positiva %', f: (s) => (s.recepcion.total ? s.recepcion.posPct : null), pct: true },
  { k: 'pts', t: 'Puntos anotados', f: (s) => s.puntos.saque + s.puntos.ataque + s.puntos.bloqueo },
  { k: 'gp', t: 'Ganados − perdidos', f: (s) => s.gananciasPerdidas }
];

export function vistaJugador(cont, ctx) {
  const { eq, dorsal } = ctx;
  const filtros = barraFiltros(eq);
  const partidos = filtros.partidos;
  const r = analizarEquipo(partidos, eq.jugadores);
  const j = r.jugadores.find((x) => x.dorsal === dorsal);
  const base = `#/equipo/${encodeURIComponent(eq.clave)}`;
  const migas = `<div class="migas"><a href="${base}/jugadores">${esc(eq.nombre)} · Jugadores</a></div>`;
  if (!j) {
    cont.innerHTML = migas + filtros.html + vacio(`Sin datos del ${dorsal}`, 'Este jugador no tiene acciones en los partidos filtrados.');
    filtros.montar(() => vistaJugador(cont, ctx));
    return;
  }
  let metrica = sessionStorage.getItem('vs.jug.metrica') || 'voto';
  const evol = evolucionJugador(partidos, dorsal);
  const dist = distribucionCodigos(partidos, dorsal);
  const distEq = distribucionCodigos(partidos);
  const det = ataqueDetalleJugador(partidos, dorsal);
  const pos = eq.jugadores.find((x) => Number(x.dorsal) === dorsal)?.posicion
    || partidos.flatMap((p) => p.roster).find((x) => Number(x.dorsal) === dorsal)?.posicion || '';

  // Perfil: percentil del jugador frente al resto del equipo (con un mínimo de acciones).
  const otros = r.jugadores;
  const ejes = [
    { t: 'Saque', v: (x) => (x.saque.total >= 10 ? pct(x.saque.ace * 2 + x.saque.pos - x.saque.err * 2, x.saque.total) : null) },
    { t: 'Recepción', v: (x) => (x.recepcion.total >= 10 ? pct(x.recepcion.positiva - x.recepcion.err, x.recepcion.total) : null) },
    { t: 'Ataque', v: (x) => (x.ataque.total >= 10 ? x.ataqueEf : null) },
    { t: 'Bloqueo', v: (x) => (x.setsJugados ? x.bloqueo.puntos / x.setsJugados : null) },
    { t: 'Defensa', v: (x) => (x.defensa.total >= 5 ? pct(x.defensa.positiva, x.defensa.total) : null) },
    { t: 'Anotación', v: (x) => (x.setsJugados ? x.anotados / x.setsJugados : null) },
    { t: 'Fiabilidad', v: (x) => (x.votoN ? 100 - pct(x.errores, x.votoN) : null) }
  ];
  const perfil = ejes.map((e) => ({ t: e.t, p: percentil(e.v(j), otros.map(e.v)), v: e.v(j) }));

  const filasRot = det.porRot.map((c, i) => ({ rot: i + 1, ...c }));
  const tRot = tabla({ columnas: [
    { k: 'rot', t: 'Rotación', f: (x) => `<b>R${x.rot}</b>` }, { k: 'total', t: 'Ataques' }, { k: 'puntos', t: 'Pts' }, { k: 'err', t: 'Err' }, { k: 'bloq', t: 'Blq' },
    { k: 'p', t: 'Pts%', v: ptsAtaque, f: (x) => calor(ptsAtaque(x), 30, 55) }, { k: 'e', t: 'Efic%', v: efAtaque, f: (x) => calor(efAtaque(x), 5, 35) }
  ], filas: filasRot });
  const FUENTES = { recBuena: 'Tras recepción buena (# +)', recMala: 'Tras recepción mala', defensa: 'Contraataque (tras defensa)', otro: 'Otras situaciones' };
  const tFuente = tabla({ columnas: [
    { k: 'n', t: 'Situación', clase: 'txt' }, { k: 'total', t: 'Ataques' }, { k: 'puntos', t: 'Pts' }, { k: 'err', t: 'Err' }, { k: 'bloq', t: 'Blq' },
    { k: 'p', t: 'Pts%', v: ptsAtaque, f: (x) => calor(ptsAtaque(x), 30, 55) }, { k: 'e', t: 'Efic%', v: efAtaque, f: (x) => calor(efAtaque(x), 5, 35) }
  ], filas: Object.entries(det.porFuente).filter(([, c]) => c.total).map(([k, c]) => ({ n: FUENTES[k], ...c })) });
  const tTipo = tabla({ columnas: [
    { k: 'n', t: 'Tipo de ataque', clase: 'txt' }, { k: 'total', t: 'Ataques' }, { k: 'puntos', t: 'Pts' }, { k: 'err', t: 'Err' }, { k: 'bloq', t: 'Blq' },
    { k: 'p', t: 'Pts%', v: ptsAtaque, f: (x) => calor(ptsAtaque(x), 30, 55) }, { k: 'e', t: 'Efic%', v: efAtaque, f: (x) => calor(efAtaque(x), 5, 35) }
  ], filas: Object.entries(det.porTipo).map(([n, c]) => ({ n, ...c })), ordenInicial: { i: 1, dir: 'desc' } });
  const tPartidos = tabla({
    columnas: [
      { k: 'fecha', t: 'Fecha', v: (x) => x.p.fecha, f: (x) => `<a class="mono" href="#/partido/${encodeURIComponent(x.p.id)}">${fFecha(x.p.fecha)}</a>` },
      { k: 'rival', t: 'Rival', clase: 'txt', v: (x) => x.p.rival_nombre, f: (x) => esc(x.p.rival_nombre) },
      { k: 'sets', t: 'Sets', v: (x) => x.s.setsJugados.length, f: (x) => x.s.setsJugados.length },
      { k: 'voto', t: 'Voto', v: (x) => x.s.voto, f: (x) => calor(x.s.voto, 4.5, 7.5, fNum(x.s.voto, 1)) },
      { k: 'pts', t: 'Pts', v: (x) => x.s.puntos.saque + x.s.puntos.ataque + x.s.puntos.bloqueo, f: (x) => x.s.puntos.saque + x.s.puntos.ataque + x.s.puntos.bloqueo },
      { k: 'gp', t: 'G−P', v: (x) => x.s.gananciasPerdidas, f: (x) => `<span class="${x.s.gananciasPerdidas > 0 ? 'ok' : x.s.gananciasPerdidas < 0 ? 'bad' : ''}">${x.s.gananciasPerdidas > 0 ? '+' : ''}${x.s.gananciasPerdidas}</span>` },
      { k: 'saq', t: 'Saque', clase: 'sep', v: (x) => x.s.saque.total, f: (x) => (x.s.saque.total ? `${x.s.saque.total} <span class="muted">(${x.s.saque.puntos}/${x.s.saque.errores})</span>` : '–') },
      { k: 'rec', t: 'Rec.', clase: 'sep', v: (x) => x.s.recepcion.total, f: (x) => x.s.recepcion.total || '–' },
      { k: 'recp', t: 'Rec+%', v: (x) => (x.s.recepcion.total ? x.s.recepcion.posPct : null), f: (x) => (x.s.recepcion.total ? calor(x.s.recepcion.posPct, 35, 70) : '–') },
      { k: 'at', t: 'Ataque', clase: 'sep', v: (x) => x.s.ataque.total, f: (x) => (x.s.ataque.total ? `${x.s.ataque.puntos}/${x.s.ataque.total} <span class="muted">(${x.s.ataque.errores}e ${x.s.ataque.bloqueados}b)</span>` : '–') },
      { k: 'atp', t: 'At%', v: (x) => (x.s.ataque.total ? x.s.ataque.ptsPct : null), f: (x) => (x.s.ataque.total ? calor(x.s.ataque.ptsPct, 30, 55) : '–') },
      { k: 'blq', t: 'Blq', clase: 'sep', v: (x) => x.s.bloqueo.puntos, f: (x) => x.s.bloqueo.puntos || '–' },
      { k: 'def', t: 'Def', v: (x) => x.s.defensa.total, f: (x) => (x.s.defensa.total ? `${x.s.defensa.total} <span class="muted">(${x.s.defensa.posPct}%)</span>` : '–') }
    ],
    filas: [...evol].reverse()
  });

  const pintar = () => {
    const recPos = pct(j.recepcion.positiva, j.recepcion.total);
    const recPosEq = pct(r.equipo.recepcion.positiva, r.equipo.recepcion.total);
    const atEfEq = pct(r.equipo.ataque.puntos - r.equipo.ataque.err - r.equipo.ataque.bloq, r.equipo.ataque.total);
    cont.innerHTML = `${migas}
      <div class="titulo-vista"><div style="display:flex;gap:16px;align-items:center">
        <span class="dorsal" style="width:56px;height:56px;font-size:22px;border-radius:14px;margin:0;background:var(--accent);color:var(--on-accent)">${dorsal}</span>
        <div><h1>${esc(j.nombre || `Jugador ${dorsal}`)}</h1><p>${esc(pos || (j.libero ? 'Líbero' : ''))}${pos || j.libero ? ' · ' : ''}${j.partidos} partidos · ${j.setsJugados} sets${j.tiempo.puntosJugados ? ` · ${j.tiempo.puntosJugados} puntos en pista` : ''}</p></div>
      </div></div>
      ${filtros.html}
      <div class="kpis">
        ${kpi('Voto', fNum(j.voto, 1), `${j.votoN} acciones valoradas`, { barra: j.voto != null ? j.voto * 10 : null, destacado: true })}
        ${kpi('Puntos anotados', j.anotados, `${fNum(j.setsJugados ? j.anotados / j.setsJugados : null, 2)} por set`)}
        ${kpi('Saldo', `${j.saldo > 0 ? '+' : ''}${j.saldo}`, `${j.anotados} anotados · ${j.errores} errores`, { clase: j.saldo > 0 ? 'ok' : j.saldo < 0 ? 'bad' : '' })}
        ${j.ataque.total ? kpi('Ataque', fPct(pct(j.ataque.puntos, j.ataque.total)), `Eficacia ${fPct(j.ataqueEf)} (equipo ${fPct(atEfEq)})`, { barra: pct(j.ataque.puntos, j.ataque.total) }) : ''}
        ${j.recepcion.total ? kpi('Recepción +', fPct(recPos), `Equipo ${fPct(recPosEq)} · ${j.recepcion.total} rec.`, { barra: recPos }) : ''}
        ${j.saque.total ? kpi('Saque', `${j.saque.ace} / ${j.saque.err}`, `aces / errores en ${j.saque.total}`) : ''}
        ${j.bloqueo.total ? kpi('Bloqueo', j.bloqueo.puntos, `${fNum(j.setsJugados ? j.bloqueo.puntos / j.setsJugados : null, 2)} por set`) : ''}
        ${j.sacando.total ? kpi('Con su saque', fPct(pct(j.sacando.ganados, j.sacando.total)), `${j.sacando.ganados} de ${j.sacando.total} puntos ganados`) : ''}
        ${j.tiempo.puntosJugados ? kpi('En pista', fPct(pct(j.tiempo.ganados, j.tiempo.puntosJugados)), `+/− ${j.tiempo.ganados - j.tiempo.perdidos} en ${j.tiempo.puntosJugados} puntos`) : ''}
      </div>

      <div class="rejilla r2 seccion">
        <div class="tarjeta span2"><div class="tarjeta-cab"><div><h3>Evolución partido a partido</h3><p>Línea discontinua: media móvil de 3 partidos</p></div>
          <select id="sel-metrica">${METRICAS.map((m) => `<option value="${m.k}" ${m.k === metrica ? 'selected' : ''}>${m.t}</option>`).join('')}</select></div>
          ${lienzo('g-evol')}</div>
      </div>

      <div class="rejilla r2 seccion">
        <div class="tarjeta"><div class="tarjeta-cab"><div><h3>Perfil frente al equipo</h3><p>Percentil dentro del equipo (50 = jugador medio)</p></div></div>${lienzo('g-perfil', 'alta')}</div>
        <div class="tarjeta"><div class="tarjeta-cab"><div><h3>Calidad por fundamento</h3><p>Arriba el jugador, debajo el equipo</p></div></div>
          ${FUNDAMENTOS.filter((f) => dist[f.k].total).map((f) => `<div style="margin-bottom:12px"><div class="fila-dist" style="margin-bottom:4px"><span>${f.t}</span>${barraCodigos(dist[f.k], dist[f.k].total)}<span class="num">${dist[f.k].total}</span></div>
            <div class="fila-dist" style="opacity:.55"><span class="muted" style="font-size:12px">equipo</span>${barraCodigos(distEq[f.k], distEq[f.k].total)}<span class="num">${distEq[f.k].total}</span></div></div>`).join('') || '<p class="muted">Sin acciones.</p>'}
        </div>
      </div>

      ${j.ataque.total ? `<div class="rejilla r2 seccion">
        <div class="tarjeta"><h3>Ataque por rotación</h3>${tRot.html}</div>
        <div class="tarjeta"><h3>Ataque según la situación</h3>${tFuente.html}${Object.keys(det.porTipo).length > 1 || !det.porTipo['Sin tipo'] ? `<div style="height:18px"></div><h3 style="margin-bottom:14px">Por tipo de ataque</h3>${tTipo.html}` : ''}</div>
      </div>` : ''}

      <div class="seccion"><h2>Partido a partido</h2>${tPartidos.html}</div>`;

    filtros.montar(() => vistaJugador(cont, ctx));
    tPartidos.montar();
    if (j.ataque.total) { tRot.montar(); tFuente.montar(); tTipo.montar(); }
    cont.querySelector('#sel-metrica').addEventListener('change', (e) => { metrica = e.target.value; try { sessionStorage.setItem('vs.jug.metrica', metrica); } catch { /* nada */ } pintar(); });

    const m = METRICAS.find((x) => x.k === metrica) || METRICAS[0];
    const c = COLORES();
    const serie = evol.map((x) => m.f(x.s));
    grafica('g-evol', { type: 'line', data: { labels: evol.map((x) => `${fFecha(x.p.fecha, true)} · ${x.p.rival_nombre}`), datasets: [
      linea(m.t, serie, c[0], { fill: true }), linea('Media móvil', mediaMovil(serie), c[1], { borderDash: [5, 4], pointRadius: 0, borderWidth: 1.5 })
    ] }, options: { scales: { y: m.pct ? { ticks: { callback: (v) => `${v}%` } } : m.max ? { min: 0, max: m.max } : {}, x: { ticks: { maxRotation: 0, autoSkip: true } } } } });
    grafica('g-perfil', { type: 'radar', data: { labels: perfil.map((x) => x.t), datasets: [
      { label: j.nombre || `Jugador ${dorsal}`, data: perfil.map((x) => x.p), borderColor: c[0], backgroundColor: `${c[0]}33`, pointBackgroundColor: c[0], spanGaps: true },
      { label: 'Media del equipo', data: perfil.map(() => 50), borderColor: color('--muted'), borderDash: [4, 4], backgroundColor: 'transparent', pointRadius: 0 }
    ] }, options: { plugins: { tooltip: { callbacks: { label: (it) => (it.datasetIndex ? 'Media' : `Percentil ${fNum(it.raw, 0)}`) } } } } });
  };
  pintar();
}
