// Tabla completa de los jugadores del equipo en los partidos filtrados.
import { analizarEquipoCache } from '../estado.js';
import { pct, fPct, fNum, tabla, calor, jugadorHtml, vacio, descargarCsv, toast } from '../util.js';
import { barraFiltros } from './filtros.js';
import { grafica, lienzo, COLORES } from '../graficas.js';
import { panelDuplicados, montarDuplicados } from './duplicados.js';

export function vistaJugadores(cont, ctx) {
  const { eq } = ctx;
  const filtros = barraFiltros(eq);
  const r = analizarEquipoCache(`jug:${eq.clave}`, filtros.partidos, eq.jugadores);
  const jugadores = r.jugadores.filter((j) => j.partidos > 0);
  let modo = sessionStorage.getItem('vs.jug.modo') || 'totales';

  const pintar = () => {
    const porSet = (v, j) => (modo === 'porSet' ? (j.setsJugados ? v / j.setsJugados : null) : v);
    const n = (v, j) => (modo === 'porSet' ? fNum(porSet(v, j), 2) : v || '–');
    const t = tabla({
      grupos: [{ n: 5, t: '' }, { n: 4, t: 'Puntos' }, { n: 4, t: 'Saque' }, { n: 4, t: 'Recepción' }, { n: 6, t: 'Ataque' }, { n: 2, t: 'Bloqueo' }, { n: 2, t: 'Defensa' }, { n: 2, t: 'Sacando' }],
      columnas: [
        { k: 'dorsal', t: 'Jugador', clase: 'txt', f: (j) => `<a href="#/equipo/${encodeURIComponent(eq.clave)}/jugador/${j.dorsal}">${jugadorHtml(j.dorsal, j.nombre)}</a>${j.libero ? ' <span class="chip">L</span>' : ''}` },
        { k: 'partidos', t: 'PJ', ayuda: 'Partidos jugados' },
        { k: 'setsJugados', t: 'Sets' },
        { k: 'pj', t: 'Pts jug.', ayuda: 'Puntos en pista (si el partido lleva rotaciones o es de tablet)', v: (j) => j.tiempo.puntosJugados || null, f: (j) => j.tiempo.puntosJugados || '–' },
        { k: 'voto', t: 'Voto', f: (j) => calor(j.voto, 4.5, 7.5, fNum(j.voto, 1)) },
        { k: 'anotados', t: 'Anot.', clase: 'sep', v: (j) => porSet(j.anotados, j), f: (j) => n(j.anotados, j) },
        { k: 'errores', t: 'Err', v: (j) => porSet(j.errores, j), f: (j) => n(j.errores, j) },
        { k: 'saldo', t: 'Saldo', f: (j) => `<span class="${j.saldo > 0 ? 'ok' : j.saldo < 0 ? 'bad' : ''}">${j.saldo > 0 ? '+' : ''}${j.saldo}</span>` },
        { k: 'app', t: '% anot.', ayuda: 'Puntos anotados por cada 100 puntos jugados', v: (j) => j.anotadosPorPunto, f: (j) => fPct(j.anotadosPorPunto, 1) },
        { k: 'st', t: 'Tot', clase: 'sep', v: (j) => porSet(j.saque.total, j), f: (j) => n(j.saque.total, j) },
        { k: 'sa', t: 'Ace', v: (j) => porSet(j.saque.ace, j), f: (j) => n(j.saque.ace, j) },
        { k: 'se', t: 'Err', v: (j) => porSet(j.saque.err, j), f: (j) => n(j.saque.err, j) },
        { k: 'sap', t: 'Ace%', v: (j) => pct(j.saque.ace, j.saque.total), f: (j) => fPct(pct(j.saque.ace, j.saque.total)) },
        { k: 'rt', t: 'Tot', clase: 'sep', v: (j) => porSet(j.recepcion.total, j), f: (j) => n(j.recepcion.total, j) },
        { k: 'rp', t: 'Pos%', v: (j) => pct(j.recepcion.positiva, j.recepcion.total), f: (j) => (j.recepcion.total ? calor(pct(j.recepcion.positiva, j.recepcion.total), 35, 70) : '–') },
        { k: 'rpf', t: 'Perf%', v: (j) => pct(j.recepcion.perfecta, j.recepcion.total), f: (j) => fPct(pct(j.recepcion.perfecta, j.recepcion.total)) },
        { k: 're', t: 'Err%', v: (j) => pct(j.recepcion.err, j.recepcion.total), f: (j) => fPct(pct(j.recepcion.err, j.recepcion.total)) },
        { k: 'at', t: 'Tot', clase: 'sep', v: (j) => porSet(j.ataque.total, j), f: (j) => n(j.ataque.total, j) },
        { k: 'ap', t: 'Pts', v: (j) => porSet(j.ataque.puntos, j), f: (j) => n(j.ataque.puntos, j) },
        { k: 'ae', t: 'Err', v: (j) => porSet(j.ataque.err, j), f: (j) => n(j.ataque.err, j) },
        { k: 'ab', t: 'Blq', v: (j) => porSet(j.ataque.bloq, j), f: (j) => n(j.ataque.bloq, j) },
        { k: 'apc', t: 'Pts%', v: (j) => pct(j.ataque.puntos, j.ataque.total), f: (j) => (j.ataque.total ? calor(pct(j.ataque.puntos, j.ataque.total), 30, 55) : '–') },
        { k: 'aef', t: 'Efic%', v: (j) => j.ataqueEf, f: (j) => (j.ataque.total ? calor(j.ataqueEf, 5, 35) : '–') },
        { k: 'bp', t: 'Pts', clase: 'sep', v: (j) => porSet(j.bloqueo.puntos, j), f: (j) => n(j.bloqueo.puntos, j) },
        { k: 'be', t: 'Err', v: (j) => porSet(j.bloqueo.err, j), f: (j) => n(j.bloqueo.err, j) },
        { k: 'dt', t: 'Tot', clase: 'sep', v: (j) => porSet(j.defensa.total, j), f: (j) => n(j.defensa.total, j) },
        { k: 'dp', t: 'Pos%', v: (j) => pct(j.defensa.positiva, j.defensa.total), f: (j) => fPct(pct(j.defensa.positiva, j.defensa.total)) },
        { k: 'sac', t: 'Puntos', clase: 'sep', ayuda: 'Puntos jugados con este jugador al saque', v: (j) => j.sacando.total, f: (j) => j.sacando.total || '–' },
        { k: 'sacp', t: 'Gan%', ayuda: '% de puntos ganados con este jugador al saque', v: (j) => pct(j.sacando.ganados, j.sacando.total), f: (j) => (j.sacando.total ? calor(pct(j.sacando.ganados, j.sacando.total), 30, 55) : '–') }
      ],
      filas: jugadores,
      ordenInicial: { i: 0, dir: 'asc' },
      clicFila: null
    });
    cont.innerHTML = `<div class="titulo-vista"><div><h1>Jugadores</h1><p>${jugadores.length} jugadores en ${filtros.partidos.length} partidos</p></div>
        <div style="display:flex;gap:8px;align-items:center">
          <button type="button" class="btn btn-sm" id="btn-csv-jug">Exportar CSV</button>
          <div class="segmentado" id="sel-modo"><button data-modo="totales" class="${modo === 'totales' ? 'activo' : ''}">Totales</button><button data-modo="porSet" class="${modo === 'porSet' ? 'activo' : ''}">Por set</button></div>
        </div></div>
      ${panelDuplicados()}
      ${filtros.html}
      ${jugadores.length ? `${t.html}
      <div class="rejilla r2 seccion">
        <div class="tarjeta"><h3>Puntos anotados por jugador</h3>${lienzo('g-anot', 'alta')}</div>
        <div class="tarjeta"><h3>Ataque: volumen y eficacia</h3>${lienzo('g-ataque', 'alta')}</div>
      </div>` : vacio('Sin jugadores', 'No hay acciones de jugadores en estos partidos.')}`;
    t.montar();
    montarDuplicados(eq, () => ctx.render());
    filtros.montar(() => vistaJugadores(cont, ctx));
    cont.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.modo; try { sessionStorage.setItem('vs.jug.modo', modo); } catch { /* nada */ } pintar(); }));
    cont.querySelector('#btn-csv-jug')?.addEventListener('click', () => {
      descargarCsv(
        `jugadores_${(eq.nombre || 'equipo').replace(/\s+/g, '_')}.csv`,
        ['Dorsal', 'Jugador', 'PJ', 'Sets', 'Voto', 'Anotados', 'Errores', 'Saldo', 'Saque Tot', 'Ace', 'Saque Err', 'Rec Tot', 'Rec Pos%', 'Rec Perf%', 'At Tot', 'At Pts', 'At Err', 'At Blq', 'At Efic%', 'Blq Pts', 'Def Tot'],
        jugadores.map((j) => [j.dorsal, j.nombre || '', j.partidos, j.setsJugados, j.voto, j.anotados, j.errores, j.saldo, j.saque.total, j.saque.ace, j.saque.err, j.recepcion.total, pct(j.recepcion.positiva, j.recepcion.total) ?? '', pct(j.recepcion.perfecta, j.recepcion.total) ?? '', j.ataque.total, j.ataque.puntos, j.ataque.err, j.ataque.bloq, j.ataqueEf ?? '', j.bloqueo.puntos, j.defensa.total])
      );
      toast('CSV descargado', 'ok');
    });
    if (!jugadores.length) return;
    const c = COLORES();
    const orden = [...jugadores].sort((a, b) => b.anotados - a.anotados).filter((j) => j.anotados > 0);
    const et = orden.map((j) => `${j.dorsal} ${j.nombre || ''}`.trim());
    grafica('g-anot', { type: 'bar', data: { labels: et, datasets: [
      { label: 'Ataque', data: orden.map((j) => j.ataque.puntos), backgroundColor: c[0], borderRadius: 3 },
      { label: 'Saque', data: orden.map((j) => j.saque.ace), backgroundColor: c[1], borderRadius: 3 },
      { label: 'Bloqueo', data: orden.map((j) => j.bloqueo.puntos), backgroundColor: c[2], borderRadius: 3 }
    ] }, options: { indexAxis: 'y', scales: { x: { stacked: true }, y: { stacked: true } } } });
    const atac = jugadores.filter((j) => j.ataque.total >= 5);
    grafica('g-ataque', { type: 'bubble', data: { datasets: atac.map((j, i) => ({
      label: `${j.dorsal} ${j.nombre || ''}`.trim(),
      data: [{ x: j.ataque.total, y: j.ataqueEf, r: Math.max(5, Math.min(22, Math.sqrt(j.ataque.puntos) * 2.5)) }],
      backgroundColor: `${c[i % c.length]}aa`, borderColor: c[i % c.length]
    })) }, options: { interaction: { mode: 'nearest', intersect: true }, plugins: { legend: { display: atac.length <= 12 }, tooltip: { callbacks: { label: (it) => `${it.dataset.label}: ${it.raw.x} ataques · ${fNum(it.raw.y, 0)}% eficacia` } } },
      scales: { x: { title: { display: true, text: 'Ataques' } }, y: { title: { display: true, text: 'Eficacia %' }, ticks: { callback: (v) => `${v}%` } } } } });
  };
  pintar();
}
