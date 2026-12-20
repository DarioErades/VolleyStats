// Sistema de juego: rotaciones, a quién se colocan los balones según la situación, tipos de ataque y rivales.
import { analizarEquipoCache } from '../estado.js';
import { esc, pct, fPct, tabla, calor, jugadorHtml, vacio, toast } from '../util.js';
import { grafica, lienzo, COLORES, color } from '../graficas.js';
import { barraFiltros } from './filtros.js';
import { scoutingRivalesComplejo } from '../calculos.js';

const FUENTES = [
  { k: 'recBuena', t: 'Tras recepción buena (# +)' },
  { k: 'recMala', t: 'Tras recepción mala' },
  { k: 'defensa', t: 'En contraataque' },
  { k: 'clutch', t: 'Final de set (recepción buena)' }
];

export function vistaJuego(cont, ctx) {
  const { eq } = ctx;
  const filtros = barraFiltros(eq);
  if (!filtros.partidos.length) {
    cont.innerHTML = filtros.html + vacio('No hay partidos', 'Cambia los filtros.');
    filtros.montar(() => vistaJuego(cont, ctx));
    return;
  }
  const r = analizarEquipoCache(`juego:${eq.clave}`, filtros.partidos, eq.jugadores);
  const rivalesComplejo = scoutingRivalesComplejo(filtros.partidos);
  const nombre = new Map(r.jugadores.map((j) => [j.dorsal, j.nombre]));
  let fuente = 'recBuena';

  const tRot = tabla({
    columnas: [
      { k: 'rot', t: 'Rot', f: (z) => `<b>R${z.rot}</b>` },
      { k: 'puntos', t: 'Puntos' },
      { k: 'pct', t: '% ganados', f: (z) => calor(z.pct, 40, 60) },
      { k: 'dif', t: '+/−', f: (z) => `<span class="${z.dif > 0 ? 'ok' : z.dif < 0 ? 'bad' : ''}">${z.dif > 0 ? '+' : ''}${z.dif}</span>` },
      { k: 'soPct', t: 'Side-out', clase: 'sep', f: (z) => `${calor(z.soPct, 40, 70)} <span class="muted">${z.so.ganados}/${z.so.total}</span>` },
      { k: 'bpPct', t: 'Break', f: (z) => `${calor(z.bpPct, 25, 55)} <span class="muted">${z.bp.ganados}/${z.bp.total}</span>` },
      { k: 'recPos', t: 'Rec +', clase: 'sep', f: (z) => calor(z.recPos, 35, 70) },
      { k: 'recErr', t: 'Rec err', f: (z) => fPct(z.recErr) },
      { k: 'ataquePts', t: 'At pts', f: (z) => calor(z.ataquePts, 30, 55) },
      { k: 'ataqueEf', t: 'At efic', f: (z) => calor(z.ataqueEf, 5, 35) },
      { k: 'saq', t: 'Err saque', v: (z) => pct(z.saqueErr, z.saqueTotal), f: (z) => (z.saqueTotal ? `${fPct(pct(z.saqueErr, z.saqueTotal))} <span class="muted">${z.saqueErr}/${z.saqueTotal}</span>` : '–') },
      { k: 'col', t: 'A quién se coloca (rec. buena)', clase: 'txt sep', v: () => 0, f: (z) => z.colocacion.map((c) => `<span class="chip" title="${esc(nombre.get(c.dorsal) || '')}">${c.dorsal} · ${fPct(c.reparto)}</span>`).join(' ') || '–' },
      { k: 'cierre', t: 'Más puntos perdidos por', clase: 'txt', v: () => 0, f: (z) => { const top = Object.entries(z.cierres).sort((a, b) => b[1] - a[1])[0]; return top && top[1] ? `${esc(top[0])} <span class="muted">(${top[1]})</span>` : '–'; } }
    ],
    filas: r.rotaciones
  });

  const tRival = tabla({
    columnas: [
      { k: 'rival', t: 'Rival', clase: 'txt' },
      { k: 'pj', t: 'PJ', v: (x) => x.v + x.d, f: (x) => x.v + x.d },
      { k: 'v', t: 'V' }, { k: 'd', t: 'D' },
      { k: 'favor', t: 'Pts +' }, { k: 'contra', t: 'Pts −' },
      { k: 'dif', t: 'Dif', v: (x) => x.favor - x.contra, f: (x) => `<span class="${x.favor > x.contra ? 'ok' : 'bad'}">${x.favor - x.contra > 0 ? '+' : ''}${x.favor - x.contra}</span>` },
      { k: 'pp', t: '% puntos', v: (x) => pct(x.favor, x.favor + x.contra), f: (x) => calor(pct(x.favor, x.favor + x.contra), 42, 58) }
    ],
    filas: r.porRival, ordenInicial: { i: 1, dir: 'desc' }
  });

  const tTipos = tabla({
    columnas: [
      { k: 'n', t: 'Tipo', clase: 'txt' }, { k: 'total', t: 'Ataques' }, { k: 'puntos', t: 'Pts' }, { k: 'err', t: 'Err' }, { k: 'bloq', t: 'Blq' },
      { k: 'p', t: 'Pts%', v: (x) => pct(x.puntos, x.total), f: (x) => calor(pct(x.puntos, x.total), 30, 55) },
      { k: 'e', t: 'Efic%', v: (x) => pct(x.puntos - x.err - x.bloq, x.total), f: (x) => calor(pct(x.puntos - x.err - x.bloq, x.total), 5, 35) }
    ],
    filas: Object.entries(r.tiposAtaque).map(([n, c]) => ({ n, ...c })), ordenInicial: { i: 1, dir: 'desc' }
  });

  const pintar = () => {
    const grupo = r.colocacion[fuente];
    const tCol = tabla({
      columnas: [
        { k: 'dorsal', t: 'Atacante', clase: 'txt', f: (x) => `<a href="#/equipo/${encodeURIComponent(eq.clave)}/jugador/${x.dorsal}">${jugadorHtml(x.dorsal, nombre.get(x.dorsal))}</a>` },
        { k: 'total', t: 'Balones' },
        { k: 'reparto', t: 'Reparto', f: (x) => `<div style="display:flex;align-items:center;gap:8px;justify-content:flex-end"><div class="medidor" style="width:80px"><span style="width:${x.reparto || 0}%"></span></div>${fPct(x.reparto)}</div>` },
        { k: 'puntos', t: 'Pts' }, { k: 'err', t: 'Err' }, { k: 'bloq', t: 'Blq' },
        { k: 'puntosPct', t: 'Pts%', f: (x) => calor(x.puntosPct, 30, 55) },
        { k: 'ef', t: 'Efic%', f: (x) => calor(x.ef, 5, 35) }
      ],
      filas: grupo.jugadores, ordenInicial: { i: 1, dir: 'desc' }
    });
    const ft = r.fuenteTotales;
    cont.innerHTML = `<div class="titulo-vista"><div><h1>Sistema de juego</h1><p>Rotaciones, distribución de la colocación y rendimiento por rival en ${filtros.partidos.length} partidos</p></div>
      <button type="button" class="btn btn-sm btn-primario" id="btn-ficha-pre">Ficha pre-partido (PDF)</button></div>
      ${filtros.html}
      <h2 style="margin-bottom:12px">Rotaciones</h2>
      <div class="rotaciones">${r.rotaciones.map((z) => `<div class="rot ${z.rot === r.rotacionMejor ? 'mejor' : z.rot === r.rotacionPeor ? 'peor' : ''}">
        <div class="n">R${z.rot}${z.rot === r.rotacionMejor ? ' · mejor' : z.rot === r.rotacionPeor ? ' · peor' : ''}</div>
        <div class="p ${z.dif > 0 ? 'ok' : z.dif < 0 ? 'bad' : ''}">${z.dif > 0 ? '+' : ''}${z.dif}</div>
        <div class="d"><span>SO ${fPct(z.soPct)}</span><span>BP ${fPct(z.bpPct)}</span><span class="muted">${z.puntos} puntos</span></div>
      </div>`).join('')}</div>
      <div class="seccion">${tRot.html}</div>
      <div class="rejilla r2 seccion">
        <div class="tarjeta"><h3>Side-out y break-point por rotación</h3>${lienzo('g-rot')}</div>
        <div class="tarjeta"><h3>Ataque según de dónde viene el balón</h3>
          ${tabla({ columnas: [
            { k: 'n', t: 'Situación', clase: 'txt' }, { k: 'total', t: 'Ataques' }, { k: 'puntos', t: 'Pts' }, { k: 'err', t: 'Err' }, { k: 'bloq', t: 'Blq' },
            { k: 'p', t: 'Pts%', f: (x) => calor(pct(x.puntos, x.total), 30, 55) }, { k: 'e', t: 'Efic%', f: (x) => calor(pct(x.puntos - x.err - x.bloq, x.total), 5, 35) }
          ], filas: [{ n: 'Recepción buena', ...ft.recBuena }, { n: 'Recepción mala', ...ft.recMala }, { n: 'Contraataque', ...ft.defensa }, { n: 'Otras', ...ft.otro }].filter((x) => x.total) }).html}
        </div>
      </div>

      <div class="seccion tarjeta">
        <div class="tarjeta-cab"><div><h3>Distribución de la colocación</h3><p>A quién va el primer ataque de cada situación y qué rinde</p></div>
          <div class="segmentado">${FUENTES.map((f) => `<button data-fuente="${f.k}" class="${fuente === f.k ? 'activo' : ''}">${f.t}</button>`).join('')}</div></div>
        <div class="rejilla r2"><div>${lienzo('g-col')}</div><div>${grupo.total ? tCol.html : '<p class="muted">Sin ataques en esta situación.</p>'}</div></div>
      </div>

      <div class="rejilla r2 seccion">
        <div class="tarjeta"><h3>Por tipo de ataque</h3>${Object.keys(r.tiposAtaque).length ? tTipos.html : '<p class="muted">Los partidos no tienen tipo de ataque anotado.</p>'}</div>
        <div class="tarjeta"><h3>Contra cada rival</h3>${tRival.html}</div>
      </div>

      ${rivalesComplejo.length ? `<div class="tarjeta seccion">
        <h3>Scouting agregado de rivales (modo complejo)</h3>
        <p class="muted" style="margin:-4px 0 12px">Datos recopilados de los equipos rivales en partidos apuntados en modo complejo.</p>
        <div class="rejilla r2">${rivalesComplejo.map((rv) => `<div class="tarjeta" style="background:var(--bg2)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
            <b>${esc(rv.rival)}</b><span class="chip">${rv.partidos} partido${rv.partidos === 1 ? '' : 's'}</span>
          </div>
          <div style="font-size:13px;display:grid;gap:6px">
            <div><span class="muted">Rotación más débil:</span> ${rv.peorRot ? `<b>R${rv.peorRot.rot}</b> (SO ${fPct(rv.peorRot.soPct)} · ${rv.peorRot.so.ganados}/${rv.peorRot.so.total})` : '–'}</div>
            <div><span class="muted">Peor receptor:</span> ${rv.peorRec ? `<b>#${rv.peorRec.dorsal}</b> (${fPct(rv.peorRec.recepcion.posPct)} pos en ${rv.peorRec.recepcion.total})` : '–'}</div>
            <div><span class="muted">Principales atacantes:</span> ${rv.atacantes.length ? rv.atacantes.map((a) => `<span class="chip">#${a.dorsal} · ${a.ataque.total} at (${fPct(pct(a.ataque.puntos, a.ataque.total))})</span>`).join(' ') : '–'}</div>
          </div>
        </div>`).join('')}</div>
      </div>` : ''}`;

    filtros.montar(() => vistaJuego(cont, ctx));
    tRot.montar(); tRival.montar(); if (grupo.total) tCol.montar(); if (Object.keys(r.tiposAtaque).length) tTipos.montar();
    cont.querySelectorAll('[data-fuente]').forEach((b) => b.addEventListener('click', () => { fuente = b.dataset.fuente; pintar(); }));
    cont.querySelector('#btn-ficha-pre')?.addEventListener('click', () => imprimirFichaPrePartido(eq, r, nombre, filtros.partidos.length));
    const c = COLORES();
    grafica('g-rot', { type: 'bar', data: { labels: r.rotaciones.map((z) => `R${z.rot}`), datasets: [
      { label: 'Side-out %', data: r.rotaciones.map((z) => z.soPct), backgroundColor: c[0], borderRadius: 4 },
      { label: 'Break-point %', data: r.rotaciones.map((z) => z.bpPct), backgroundColor: c[1], borderRadius: 4 }
    ] }, options: { scales: { y: { min: 0, max: 100, ticks: { callback: (v) => `${v}%` } } } } });
    if (grupo.total) {
      grafica('g-col', { type: 'doughnut', data: { labels: grupo.jugadores.map((x) => `${x.dorsal} ${nombre.get(x.dorsal) || ''}`.trim()),
        datasets: [{ data: grupo.jugadores.map((x) => x.total), backgroundColor: [...c, '#94a3b8', '#f472b6', '#38bdf8'], borderColor: color('--card'), borderWidth: 2 }] }, options: { cutout: '55%' } });
    }
  };
  pintar();
}

function imprimirFichaPrePartido(eq, r, nombre, nPartidos) {
  const clutch = r.colocacion?.clutch?.jugadores?.slice(0, 4) || [];
  const recBuena = r.colocacion?.recBuena?.jugadores?.slice(0, 5) || [];
  const mejorSacador = [...r.jugadores].filter((j) => j.saque.total >= 5).sort((a, b) => (b.saque.ace / b.saque.total) - (a.saque.ace / a.saque.total))[0];
  const peorReceptor = [...r.jugadores].filter((j) => j.recepcion.total >= 5).sort((a, b) => (a.recepcion.positiva / a.recepcion.total) - (b.recepcion.positiva / b.recepcion.total))[0];
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Ficha Scouting · ${esc(eq.nombre)}</title>
    <style>
      body{font-family:Inter,system-ui,sans-serif;color:#0f172a;margin:18px;font-size:12px}
      h1{font-size:18px;margin:0 0 4px} h2{font-size:13px;margin:14px 0 6px;border-bottom:1px solid #cbd5e1;padding-bottom:3px}
      .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      table{width:100%;border-collapse:collapse;font-size:11px} th,td{border:1px solid #cbd5e1;padding:4px 6px;text-align:right}
      th:first-child,td:first-child{text-align:left} th{background:#f1f5f9}
      .kpi{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:8px 10px}
      @page{size:A4 landscape;margin:10mm}
    </style></head><body>
    <h1>Ficha de Scouting · ${esc(eq.nombre)}</h1>
    <div style="color:#475569;margin-bottom:10px">Basada en ${nPartidos} partido(s) · Mejor rotación: R${r.rotacionMejor || '–'} · Peor rotación: R${r.rotacionPeor || '–'}</div>
    <div class="grid">
      <div class="kpi"><b>Mejor sacador:</b> ${mejorSacador ? `#${mejorSacador.dorsal} ${esc(mejorSacador.nombre || '')} (${mejorSacador.saque.ace} aces / ${mejorSacador.saque.total})` : '–'}</div>
      <div class="kpi"><b>Objetivo de saque (peor receptor):</b> ${peorReceptor ? `#${peorReceptor.dorsal} ${esc(peorReceptor.nombre || '')} (${fPct(pct(peorReceptor.recepcion.positiva, peorReceptor.recepcion.total))} pos en ${peorReceptor.recepcion.total})` : '–'}</div>
    </div>
    <h2>Rotaciones (R1–R6)</h2>
    <table><thead><tr><th>Rot</th><th>Pts</th><th>+/-</th><th>Side-Out</th><th>Break</th><th>Rec +</th><th>At Pts%</th><th>Colocación (rec buena)</th></tr></thead><tbody>
      ${r.rotaciones.map((z) => `<tr><td><b>R${z.rot}</b></td><td>${z.puntos}</td><td>${z.dif > 0 ? '+' : ''}${z.dif}</td><td>${fPct(z.soPct)}</td><td>${fPct(z.bpPct)}</td><td>${fPct(z.recPos)}</td><td>${fPct(z.ataquePts)}</td><td style="text-align:left">${z.colocacion.map((c) => `#${c.dorsal} ${fPct(c.reparto)}`).join(' · ') || '–'}</td></tr>`).join('')}
    </tbody></table>
    <div class="grid">
      <div><h2>Tendencias del colocador (recepción buena)</h2>
        <table><thead><tr><th>Atacante</th><th>Balones</th><th>Reparto</th><th>Pts%</th><th>Efic%</th></tr></thead><tbody>
          ${recBuena.map((x) => `<tr><td>#${x.dorsal} ${esc(nombre.get(x.dorsal) || '')}</td><td>${x.total}</td><td>${fPct(x.reparto)}</td><td>${fPct(x.puntosPct)}</td><td>${fPct(x.ef)}</td></tr>`).join('') || '<tr><td colspan="5">Sin datos</td></tr>'}
        </tbody></table>
      </div>
      <div><h2>Atacantes en Clutch (final de set)</h2>
        <table><thead><tr><th>Atacante</th><th>Balones</th><th>Reparto</th><th>Pts%</th><th>Efic%</th></tr></thead><tbody>
          ${clutch.map((x) => `<tr><td>#${x.dorsal} ${esc(nombre.get(x.dorsal) || '')}</td><td>${x.total}</td><td>${fPct(x.reparto)}</td><td>${fPct(x.puntosPct)}</td><td>${fPct(x.ef)}</td></tr>`).join('') || '<tr><td colspan="5">Sin datos</td></tr>'}
        </tbody></table>
      </div>
    </div>
    <script>window.onload=()=>setTimeout(()=>window.print(),150);</script>
  </body></html>`;
  const iframe = document.createElement('iframe');
  iframe.style.cssText = 'position:fixed;left:-9999px;width:0;height:0;border:0';
  iframe.srcdoc = html;
  document.body.appendChild(iframe);
  setTimeout(() => iframe.remove(), 60000);
  toast('Abriendo ficha pre-partido para imprimir/PDF', 'ok');
}
