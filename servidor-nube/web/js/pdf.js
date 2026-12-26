// Generador de informe PDF para la vista de partido en la web.
// Abre un diálogo para elegir alcance (partido o set) y secciones, construye un HTML A4 apaisado
// autocontenido y lanza el diálogo de impresión del navegador ("Guardar como PDF").
import { rendimientoPorRotacion, resumenSet } from '../lib/rallies-pista.js';
import { icono } from '../lib/iconos.js';
import { esc, pct, fPct, fNum, fFecha, COLORES_CODIGO } from './util.js';
import { evolucionMarcador, historial, estadisticasPartido, FUNDAMENTOS } from './calculos.js';

const PDF_KEY = 'vs.web.pdf';

const SECCIONES = [
  { id: 'kpis', label: 'Indicadores del partido', def: true },
  { id: 'puntos', label: 'Cómo se ganaron y perdieron los puntos · sets', def: true },
  { id: 'jugadores', label: 'Tabla de estadísticas por jugador', def: true },
  { id: 'rotaciones', label: 'Rendimiento por rotación', def: true },
  { id: 'avanzadas', label: 'Ataque según recepción y calidad por fundamento', def: true },
  { id: 'tiempo', label: 'Puntos jugados (tiempo de juego)', def: true },
  { id: 'marcador', label: 'Marcador punto a punto', def: true },
  { id: 'patrones', label: 'Lo más destacado y notas', def: true },
  { id: 'historial', label: 'Historial de puntos', def: false }
];

function leerSecciones() {
  try {
    const g = JSON.parse(localStorage.getItem(PDF_KEY));
    if (Array.isArray(g)) return new Set(g);
  } catch { /* sin preferencia guardada */ }
  return new Set(SECCIONES.filter((s) => s.def).map((s) => s.id));
}

function guardarSecciones(sel) {
  try { localStorage.setItem(PDF_KEY, JSON.stringify([...sel])); } catch { /* nada */ }
}

function imprimirHtml(nombre, html) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;width:1047px;height:718px;left:-10000px;top:0;border:0';
  document.body.appendChild(f);
  f.onload = () => {
    const prev = document.title;
    document.title = nombre;
    try { f.contentWindow.focus(); f.contentWindow.print(); } finally {
      document.title = prev;
      setTimeout(() => f.remove(), 1200);
    }
  };
  f.srcdoc = html;
}

export function abrirModalPdf({ partido, rosterRival, ladoInicial = 'local', setInicial = 0, ocultosInicial = new Set() }) {
  const sel = leerSecciones();
  let lado = ladoInicial;
  let setSel = setInicial;
  let aplicarOcultos = ocultosInicial.size > 0;
  const dorsalesOcultos = [...ocultosInicial].sort((a, b) => a - b);

  const ov = document.createElement('div');
  ov.className = 'modal-fondo';
  const cerrar = () => {
    document.removeEventListener('keydown', onKey);
    ov.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') cerrar(); };
  document.addEventListener('keydown', onKey);

  const pintar = () => {
    const accionesLado = lado === 'local' ? partido.acciones : partido.accionesRival;
    const sets = [...new Set(accionesLado.filter((a) => a.tipo_accion !== 'fin_set').map((a) => Number(a.set_numero)))].sort((a, b) => a - b);
    if (setSel && !sets.includes(setSel)) setSel = 0;

    ov.innerHTML = `<div class="modal-caja" role="dialog" aria-modal="true" aria-label="Exportar informe en PDF">
      <div class="modal-cab">
        <h3>Exportar informe en PDF</h3>
        <button type="button" class="btn btn-sm btn-icono" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button>
      </div>
      <div class="modal-cuerpo">
        ${partido.modo_scouting === 'complejo' ? `
          <div class="modal-bloque">
            <div class="modal-etq">Equipo</div>
            <div class="segmentado">
              <button type="button" data-plado="local" class="${lado === 'local' ? 'activo' : ''}">${esc(partido.equipo_nombre)}</button>
              <button type="button" data-plado="rival" class="${lado === 'rival' ? 'activo' : ''}">${esc(partido.rival_nombre)}</button>
            </div>
          </div>` : ''}
        <div class="modal-bloque">
          <div class="modal-etq">Alcance</div>
          <div class="segmentado">
            <button type="button" data-pset="0" class="${!setSel ? 'activo' : ''}">Partido</button>
            ${sets.map((s) => `<button type="button" data-pset="${s}" class="${setSel === s ? 'activo' : ''}">Set ${s}</button>`).join('')}
          </div>
        </div>
        ${lado === ladoInicial && dorsalesOcultos.length ? `
          <div class="modal-bloque">
            <div class="modal-etq">Jugadores ocultos</div>
            <button type="button" class="check-fila ${aplicarOcultos ? 'on' : ''}" data-pocultos>
              <span class="check-box">${aplicarOcultos ? icono('ok', 13) : ''}</span>
              <span>Excluir ${esc(dorsalesOcultos.map((d) => `#${d}`).join(', '))} de las estadísticas</span>
            </button>
          </div>` : ''}
        <div class="modal-bloque">
          <div class="modal-etq">Qué incluir</div>
          <div class="modal-checks">
            ${SECCIONES.map((x) => `<button type="button" class="check-fila ${sel.has(x.id) ? 'on' : ''}" data-sec="${x.id}">
              <span class="check-box">${sel.has(x.id) ? icono('ok', 13) : ''}</span>
              <span>${x.label}</span>
            </button>`).join('')}
          </div>
        </div>
      </div>
      <div class="modal-pie">
        <button type="button" class="btn" data-cerrar>Cancelar</button>
        <button type="button" class="btn btn-primario" data-gen ${sel.size ? '' : 'disabled'}>Generar PDF</button>
      </div>
    </div>`;
  };

  ov.addEventListener('click', (e) => {
    if (e.target === ov || e.target.closest('[data-cerrar]')) return cerrar();
    const pl = e.target.closest('[data-plado]');
    if (pl) { lado = pl.dataset.plado; setSel = 0; return pintar(); }
    const ps = e.target.closest('[data-pset]');
    if (ps) { setSel = Number(ps.dataset.pset); return pintar(); }
    if (e.target.closest('[data-pocultos]')) { aplicarOcultos = !aplicarOcultos; return pintar(); }
    const sec = e.target.closest('[data-sec]');
    if (sec) {
      const id = sec.dataset.sec;
      if (sel.has(id)) sel.delete(id); else sel.add(id);
      return pintar();
    }
    if (e.target.closest('[data-gen]')) {
      guardarSecciones(sel);
      cerrar();
      const alcance = setSel ? `set${setSel}` : 'partido';
      const nombre = `informe_${partido.equipo_nombre}_vs_${partido.rival_nombre}_${partido.fecha || ''}_${alcance}`.replace(/[^\w.-]+/g, '_');
      const ocultosPdf = lado === ladoInicial && aplicarOcultos ? ocultosInicial : new Set();
      imprimirHtml(nombre, htmlPdf({ partido, rosterRival, lado, setSel, sel, ocultos: ocultosPdf }));
    }
  });

  pintar();
  document.body.appendChild(ov);
}

const barRow = (label, value, max, cls) => `<div class="bar-row">
  <div class="lab">${esc(label)}</div>
  <div class="bar-track"><div class="bar-fill ${cls}" style="width:${max ? Math.max(value ? 3 : 0, (value / max) * 100) : 0}%"></div></div>
  <div class="n num">${value}</div>
</div>`;

function barPanel(titulo, obj, cls) {
  const items = Object.entries(obj || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...items.map(([, v]) => v));
  return `<div class="card panel"><h3>${esc(titulo)}</h3>${items.length
    ? items.map(([k, v]) => barRow(k, v, max, cls)).join('')
    : '<span class="muted">Sin datos.</span>'}</div>`;
}

function barraCodigosPdf(cuenta, total) {
  if (!total) return '<div class="barra-apilada"></div>';
  return `<div class="barra-apilada">${['#', '+', '!', '-', '/', '='].map((c) => {
    const n = cuenta[c] || 0;
    if (!n) return '';
    const p = (n / total) * 100;
    return `<span style="width:${p}%;background:${COLORES_CODIGO[c]}">${p >= 9 ? c : ''}</span>`;
  }).join('')}</div>`;
}

function marcadorPdf(evol, resSet, setSel) {
  const lista = setSel ? evol.filter((x) => x.set === setSel) : evol;
  if (!lista.length) return '<div class="card panel"><span class="muted">Sin puntos registrados.</span></div>';
  const anchoUtil = 980;
  const maxPorLinea = 65;
  return lista.map((s) => {
    const info = resSet.find((x) => x.s === s.set);
    const porFila = s.puntos.length > maxPorLinea ? Math.ceil(s.puntos.length / 2) : Math.max(1, s.puntos.length);
    const caja = Math.min(17, Math.max(12, Math.floor(anchoUtil / porFila) - 2));
    const fs = caja < 15 ? 7.5 : 8.5;
    const bloques = [];
    for (let i = 0; i < s.puntos.length; i += porFila) {
      const trozo = s.puntos.slice(i, i + porFila);
      bloques.push(`<div class="flow" style="--pt:${caja}px;--pt-fs:${fs}px">
        <div class="flow-row">
          <div class="flow-lab">LOC</div>
          ${trozo.map((pt) => pt.gana === 'local' ? `<div class="pt local">${pt.l}</div>` : '<div class="pt"></div>').join('')}
        </div>
        <div class="flow-row">
          <div class="flow-lab">RIV</div>
          ${trozo.map((pt) => pt.gana === 'rival' ? `<div class="pt rival">${pt.r}</div>` : '<div class="pt"></div>').join('')}
        </div>
        <div class="flow-row idx">
          <div class="flow-lab"></div>
          ${trozo.map((pt) => `<div class="pt-idx">${pt.n}</div>`).join('')}
        </div>
      </div>`);
    }
    const ultimo = s.puntos[s.puntos.length - 1];
    return `<div class="card panel flow-card">
      <div class="flow-head">
        <h3 style="margin:0">Set ${s.set}</h3>
        ${ultimo ? `<span class="pill ${ultimo.l > ultimo.r ? 'good' : ultimo.l < ultimo.r ? 'bad' : ''}">${ultimo.l} – ${ultimo.r}</span>` : ''}
        ${info ? `<span class="muted" style="font-size:9.5px">Racha máx. ${info.rachaLocal}/${info.rachaRival} · Ventaja máx. +${info.ventajaLocal}/+${info.ventajaRival}</span>` : ''}
      </div>
      ${bloques.join('')}
    </div>`;
  }).join('');
}

function htmlPdf({ partido: p, rosterRival, lado, setSel, sel, ocultos = new Set() }) {
  const accionesLado = lado === 'local' ? p.acciones : p.accionesRival;
  const roster = lado === 'local' ? p.roster : rosterRival(p);
  const sets = [...new Set(accionesLado.filter((a) => a.tipo_accion !== 'fin_set').map((a) => Number(a.set_numero)))].sort((a, b) => a - b);
  const acciones = setSel ? accionesLado.filter((a) => Number(a.set_numero) === setSel) : accionesLado;
  const finSets = p.accionesOriginales.filter((a) => a.tipo_accion === 'fin_set');
  const ganados = finSets.filter((a) => a.resultado === 'local').length;
  const nombreLado = lado === 'local' ? p.equipo_nombre : p.rival_nombre;
  const ocultosOrdenados = [...ocultos].sort((a, b) => a - b);

  const { st, r, rallies, patrones, dist, jugadores } = estadisticasPartido(p, { acciones, roster, ocultos });
  const porRot = rendimientoPorRotacion(rallies);
  const evol = evolucionMarcador(accionesLado);
  const hist = historial(acciones);
  const tiempo = p.tiempo_jugado ? (() => { try { return JSON.parse(p.tiempo_jugado); } catch { return null; } })() : null;
  const filasTiempo = tiempo && lado === 'local'
    ? Object.entries(tiempo)
      .map(([d, t]) => ({ dorsal: Number(d), nombre: p.roster.find((x) => Number(x.dorsal) === Number(d))?.nombre || '', ...t }))
      .filter((j) => !ocultos.has(j.dorsal))
      .sort((a, b) => b.puntosJugados - a.puntosJugados)
    : [];
  const resSet = sets.map((s) => ({ s, ...resumenSet(rallies.filter((x) => x.set === s)) }));
  const so = pct(r.global.so.ganados, r.global.so.total);
  const bp = pct(r.global.bp.ganados, r.global.bp.total);
  const T = st.totalEquipo;

  const bloque = (id, titulo, html) => (sel.has(id) && html ? `<section>${titulo ? `<h2>${titulo}</h2>` : ''}${html}</section>` : '');

  const kpisHtml = `<div class="kpis">
    <div class="card kpi info"><div class="v num">${fPct(so)}</div><div class="l">Side-out</div><div class="s">${r.global.so.ganados}/${r.global.so.total} al recibir</div></div>
    <div class="card kpi info"><div class="v num">${fPct(bp)}</div><div class="l">Break-point</div><div class="s">${r.global.bp.ganados}/${r.global.bp.total} al sacar</div></div>
    <div class="card kpi good"><div class="v num">${r.global.puntosFavor}–${r.global.puntosContra}</div><div class="l">Puntos</div><div class="s">${esc(nombreLado)}</div></div>
    <div class="card kpi info"><div class="v num">${T.ataque.total ? `${T.ataque.ptsPct}%` : '–'}</div><div class="l">Ataque</div><div class="s">${T.ataque.puntos} pts · ${T.ataque.errores} err · ${T.ataque.bloqueados} blq</div></div>
    <div class="card kpi info"><div class="v num">${T.recepcion.total ? `${T.recepcion.posPct}%` : '–'}</div><div class="l">Recepción +</div><div class="s">Perfecta ${T.recepcion.excPct}% · ${T.recepcion.errores} err</div></div>
    <div class="card kpi"><div class="v num">${T.saque.puntos} / ${T.saque.errores}</div><div class="l">Saque</div><div class="s">aces / errores en ${T.saque.total}</div></div>
    <div class="card kpi good"><div class="v num">${T.bloqueo.puntos}</div><div class="l">Bloqueo</div><div class="s">puntos de bloqueo</div></div>
    <div class="card kpi"><div class="v num">${T.puntos.errorAdversario}</div><div class="l">Errores rival</div><div class="s">puntos regalados</div></div>
  </div>`;

  const puntosHtml = `<div class="two">
    ${barPanel('Cómo se ganaron los puntos', r.ganamos, 'good')}
    ${barPanel('Cómo se perdieron los puntos', r.perdemos, 'bad')}
  </div>
  ${finSets.length ? `<div class="card panel"><h3>Marcador por sets</h3>${finSets.map((a, idx) => `<div class="bar-row" style="grid-template-columns:80px 1fr 70px">
    <div class="lab">Set ${a.set_numero || idx + 1}</div>
    <div class="bar-track"><div class="bar-fill ${a.resultado === 'local' ? 'good' : 'bad'}" style="width:${Math.min(100, (a.marcador_local / Math.max(25, a.marcador_local, a.marcador_rival)) * 100)}%"></div></div>
    <div class="n num">${a.marcador_local} – ${a.marcador_rival}</div>
  </div>`).join('')}</div>` : ''}`;

  const jugadoresHtml = `<div class="tbl-wrap"><table>
    <thead>
      <tr>
        <th class="grp" colspan="2"></th><th class="grp" colspan="2">Puntos</th><th class="grp" colspan="4">Saque</th>
        <th class="grp" colspan="4">Recepción</th><th class="grp" colspan="5">Ataque</th><th class="grp" colspan="2">Bloqueo</th><th class="grp" colspan="2">Defensa</th>
      </tr>
      <tr>
        <th class="l">Jugador</th><th>Voto</th><th>Tot</th><th>G−P</th>
        <th>Tot</th><th>Ace</th><th>Err</th><th>+</th>
        <th>Tot</th><th>Err</th><th>Pos%</th><th>Perf%</th>
        <th>Tot</th><th>Pts</th><th>Err</th><th>Blq</th><th>Pts%</th>
        <th>Pts</th><th>Err</th><th>Tot</th><th>Pos%</th>
      </tr>
    </thead>
    <tbody>
      ${jugadores.map((j) => {
        const pts = j.puntos.saque + j.puntos.ataque + j.puntos.bloqueo;
        return `<tr>
          <td class="l"><b>#${esc(j.dorsal)}</b> ${esc(j.nombre || '')}</td>
          <td>${fNum(j.voto, 1)}</td>
          <td class="${pts ? 'pos strong' : ''}">${pts}</td>
          <td class="${j.gananciasPerdidas > 0 ? 'pos' : j.gananciasPerdidas < 0 ? 'neg' : ''}">${j.gananciasPerdidas > 0 ? '+' : ''}${j.gananciasPerdidas}</td>
          <td>${j.saque.total || '–'}</td><td>${j.saque.puntos || '–'}</td><td>${j.saque.errores || '–'}</td><td>${j.saque.positivos || '–'}</td>
          <td>${j.recepcion.total || '–'}</td><td>${j.recepcion.errores || '–'}</td><td>${j.recepcion.total ? `${j.recepcion.posPct}%` : '–'}</td><td>${j.recepcion.total ? `${j.recepcion.excPct}%` : '–'}</td>
          <td>${j.ataque.total || '–'}</td><td>${j.ataque.puntos || '–'}</td><td>${j.ataque.errores || '–'}</td><td>${j.ataque.bloqueados || '–'}</td><td>${j.ataque.total ? `${j.ataque.ptsPct}%` : '–'}</td>
          <td>${j.bloqueo.puntos || '–'}</td><td>${j.bloqueo.errores || '–'}</td>
          <td>${j.defensa.total || '–'}</td><td>${j.defensa.total ? `${j.defensa.posPct}%` : '–'}</td>
        </tr>`;
      }).join('') || '<tr><td colspan="21" class="muted">Sin estadísticas de jugadores.</td></tr>'}
    </tbody>
    <tfoot>
      <tr>
        <td class="l">${ocultosOrdenados.length ? `Equipo (sin ${ocultosOrdenados.length})` : 'Equipo'}</td><td>${fNum(T.voto, 1)}</td><td>${T.puntos.saque + T.puntos.ataque + T.puntos.bloqueo}</td><td>${T.gananciasPerdidas > 0 ? '+' : ''}${T.gananciasPerdidas}</td>
        <td>${T.saque.total}</td><td>${T.saque.puntos}</td><td>${T.saque.errores}</td><td>${T.saque.positivos}</td>
        <td>${T.recepcion.total}</td><td>${T.recepcion.errores}</td><td>${T.recepcion.total ? `${T.recepcion.posPct}%` : '–'}</td><td>${T.recepcion.total ? `${T.recepcion.excPct}%` : '–'}</td>
        <td>${T.ataque.total}</td><td>${T.ataque.puntos}</td><td>${T.ataque.errores}</td><td>${T.ataque.bloqueados}</td><td>${T.ataque.total ? `${T.ataque.ptsPct}%` : '–'}</td>
        <td>${T.bloqueo.puntos}</td><td>${T.bloqueo.errores}</td>
        <td>${T.defensa.total}</td><td>${T.defensa.total ? `${T.defensa.posPct}%` : '–'}</td>
      </tr>
    </tfoot>
  </table></div>`;

  const rotHtml = `<div class="tbl-wrap"><table>
    <thead><tr><th>Rotación</th><th>Side-out</th><th>Break-point</th><th>+/−</th></tr></thead>
    <tbody>${porRot.map((z) => {
      const g = z.recibiendo.ganados + z.sacando.ganados;
      const tot = z.recibiendo.total + z.sacando.total;
      const d = g - (tot - g);
      return `<tr>
        <td><b>R${z.rot}</b></td>
        <td>${z.recibiendo.total ? `<b>${fPct(pct(z.recibiendo.ganados, z.recibiendo.total))}</b> <span class="muted">(${z.recibiendo.ganados}/${z.recibiendo.total})</span>` : '–'}</td>
        <td>${z.sacando.total ? `<b>${fPct(pct(z.sacando.ganados, z.sacando.total))}</b> <span class="muted">(${z.sacando.ganados}/${z.sacando.total})</span>` : '–'}</td>
        <td class="${d > 0 ? 'pos' : d < 0 ? 'neg' : ''}">${d > 0 ? '+' : ''}${d}</td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>`;

  const avanzadasHtml = `<div class="two">
    <div class="card panel"><h3>Ataque según la recepción</h3>
      <div class="tbl-wrap"><table>
        <thead><tr><th class="l">Situación</th><th>Ataques</th><th>Err</th><th>Blq</th><th>Puntos %</th></tr></thead>
        <tbody>${[
          { n: 'Tras recepción positiva', ...st.avanzadas.ataquePos },
          { n: 'Tras recepción negativa', ...st.avanzadas.ataqueNeg },
          { n: 'Contraataque (transición)', ...st.avanzadas.contraataque }
        ].map((x) => `<tr><td class="l">${x.n}</td><td>${x.tot}</td><td>${x.err}</td><td>${x.blq}</td><td><b>${x.ptsPct}</b></td></tr>`).join('')}</tbody>
      </table></div>
    </div>
    <div class="card panel"><h3>Calidad por fundamento</h3>
      ${FUNDAMENTOS.filter((f) => dist[f.k].total).map((f) => `<div class="fila-dist"><span>${f.t}</span>${barraCodigosPdf(dist[f.k], dist[f.k].total)}<span class="n num">${dist[f.k].total}</span></div>`).join('') || '<span class="muted">Sin acciones.</span>'}
    </div>
  </div>`;

  const tiempoHtml = filasTiempo.length ? `<div class="tbl-wrap"><table>
    <thead><tr><th class="l">Jugador</th><th>Sets</th><th>Puntos jugados</th><th>Ganados</th><th>Perdidos</th><th>% ganados</th><th>+/−</th></tr></thead>
    <tbody>${filasTiempo.map((j) => {
      const dif = j.ganados - j.perdidos;
      return `<tr>
        <td class="l"><b>#${esc(j.dorsal)}</b> ${esc(j.nombre)}</td>
        <td>${j.sets}</td><td><b>${j.puntosJugados}</b></td><td>${j.ganados}</td><td>${j.perdidos}</td>
        <td>${fPct(pct(j.ganados, j.puntosJugados))}</td>
        <td class="${dif > 0 ? 'pos' : dif < 0 ? 'neg' : ''}">${dif > 0 ? '+' : ''}${dif}</td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>` : '';

  const patronesHtml = (patrones.length || p.notas) ? `<div class="${p.notas ? 'two' : ''}">
    ${patrones.length ? `<div class="card panel"><h3>Lo más destacado</h3>${patrones.map((x) => `<div class="patron"><span>${icono(x.icon, 16)}</span><span>${esc(x.text)}</span></div>`).join('')}</div>` : ''}
    ${p.notas ? `<div class="card panel"><h3>Notas</h3><p style="white-space:pre-wrap;margin:0">${esc(p.notas)}</p></div>` : ''}
  </div>` : '';

  const historialHtml = hist.length ? `<div class="card panel"><div class="hist">
    ${hist.map((h) => `<div class="h">
      <span class="tone ${h.ganador === 'local' ? 'good' : h.ganador === 'rival' ? 'bad' : ''}"></span>
      <span class="sc num" style="min-width:44px;margin-left:0">${h.marcador ? `${h.marcador.local}–${h.marcador.rival}` : '…'}</span>
      <span style="flex:1">${h.texto.map((t) => `<span class="tag-acc">${esc(t)}</span>`).join(' ')}</span>
      <span class="muted num">S${h.set}${h.rotacion ? ` · R${h.rotacion}` : ''} · ${h.saqueInicio === 'local' ? 'saca' : 'recibe'}</span>
    </div>`).join('')}
  </div></div>` : '';

  const parciales = finSets.map((a) => `${a.marcador_local}-${a.marcador_rival}`).join(' · ');
  const marcadorFinal = finSets.length ? `${ganados}–${finSets.length - ganados}` : (p.resultado || 'En juego');

  const partes = [
    bloque('kpis', 'Resumen', kpisHtml),
    bloque('puntos', '', puntosHtml),
    bloque('jugadores', `Estadísticas por jugador${setSel ? ` · Set ${setSel}` : ''}`, jugadoresHtml),
    bloque('rotaciones', 'Rendimiento por rotación', rotHtml),
    bloque('avanzadas', '', avanzadasHtml),
    bloque('tiempo', 'Puntos jugados', tiempoHtml),
    bloque('marcador', 'Marcador punto a punto', marcadorPdf(evol, resSet, setSel)),
    bloque('patrones', '', patronesHtml),
    bloque('historial', 'Historial de puntos', historialHtml)
  ].join('');

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(p.equipo_nombre)} vs ${esc(p.rival_nombre)}</title><style>${CSS_PDF}</style></head><body>
    <header class="cab">
      <div>
        <h1>${esc(p.equipo_nombre)} <span class="muted">vs</span> ${esc(p.rival_nombre)}</h1>
        <div class="muted">${esc(fFecha(p.fecha))}${p.torneo ? ` · ${esc(p.torneo)}` : ''}${p.fase ? ` · ${esc(p.fase)}` : ''} · ${setSel ? `Set ${setSel}` : 'Partido completo'}${p.modo_scouting === 'complejo' ? ` · ${esc(nombreLado)}` : ''}${ocultosOrdenados.length ? ` · Sin ${esc(ocultosOrdenados.map((d) => `#${d}`).join(', '))}` : ''}</div>
      </div>
      <div class="res"><b class="num">${esc(marcadorFinal)}</b><div class="muted num">${esc(parciales)}</div></div>
    </header>
    ${partes}
    <footer class="muted">Generado con VolleyStats Web · ${new Date().toLocaleString('es-ES')}</footer>
    <script>
      document.querySelectorAll('table, .flow').forEach(function (t) {
        var ancho = t.scrollWidth, max = t.clientWidth || document.body.clientWidth;
        if (ancho > max) t.style.zoom = String(max / ancho);
      });
    </script>
  </body></html>`;
}

const CSS_PDF = `
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; font-family: 'Inter', system-ui, Roboto, sans-serif; color: #0f172a; background: #fff; font-size: 11px; }
  .muted { color: #64748b; } .num { font-variant-numeric: tabular-nums; }
  .cab { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #f59e0b; padding-bottom: 8px; margin-bottom: 12px; }
  .cab h1 { margin: 0 0 2px; font-size: 20px; } .cab .res { text-align: right; } .cab .res b { font-size: 26px; }
  section { margin-bottom: 12px; }
  h2 { font-size: 12.5px; text-transform: uppercase; letter-spacing: .06em; margin: 14px 0 8px; color: #334155; border-bottom: 1px solid #e2e8f0; padding-bottom: 3px; }
  .card { border: 1px solid #e2e8f0; border-radius: 8px; background: #fff; }
  .panel { padding: 10px 12px; margin-bottom: 10px; break-inside: avoid; }
  .panel h3 { margin: 0 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #475569; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 10px; }
  .kpi { padding: 8px 10px; break-inside: avoid; }
  .kpi .v { font-size: 21px; font-weight: 800; line-height: 1.1; }
  .kpi .l { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em; color: #64748b; margin-top: 2px; }
  .kpi .s { font-size: 9px; color: #64748b; }
  .kpi.good .v { color: #15803d; } .kpi.bad .v { color: #be123c; } .kpi.info .v { color: #0e7490; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .bar-row { display: grid; grid-template-columns: 150px 1fr 38px; align-items: center; gap: 8px; margin: 4px 0; }
  .bar-row .lab { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .bar-row .n { text-align: right; font-weight: 800; }
  .bar-track { height: 9px; border-radius: 5px; background: #f1f5f9; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 5px; background: #f59e0b; }
  .bar-fill.good { background: #22c55e; } .bar-fill.bad { background: #f43f5e; }
  .fila-dist { display: grid; grid-template-columns: 82px 1fr 36px; gap: 8px; align-items: center; margin: 5px 0; font-size: 10px; }
  .fila-dist .n { text-align: right; color: #475569; font-weight: 700; }
  .barra-apilada { display: flex; height: 15px; border-radius: 4px; overflow: hidden; background: #f1f5f9; }
  .barra-apilada span { display: grid; place-items: center; font-size: 9px; font-weight: 800; color: #0f172a; }
  .tbl-wrap { border: 1px solid #e2e8f0; border-radius: 8px; overflow: hidden; }
  table { border-collapse: collapse; width: 100%; font-size: 10px; }
  th, td { padding: 4px 5px; text-align: center; white-space: nowrap; border-bottom: 1px solid #eef2f7; }
  th { font-size: 8.5px; text-transform: uppercase; letter-spacing: .04em; color: #475569; background: #f8fafc; }
  th.grp { border-bottom: 1px solid #e2e8f0; } td.l, th.l { text-align: left; }
  tbody tr:nth-child(even) { background: #fafbfd; } tr { break-inside: avoid; }
  tfoot td { font-weight: 900; background: #fffbeb; border-top: 2px solid #f59e0b; }
  td.pos { color: #15803d; font-weight: 800; } td.neg { color: #be123c; font-weight: 800; } td.strong { font-weight: 900; }
  .pill { display: inline-block; padding: 1px 7px; border-radius: 999px; font-size: 9px; font-weight: 700; background: #f1f5f9; color: #475569; }
  .pill.good { background: #dcfce7; color: #15803d; } .pill.bad { background: #ffe4e6; color: #be123c; }
  .flow-card { break-inside: avoid; }
  .flow-head { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 6px; }
  .flow { margin-bottom: 6px; } .flow:last-child { margin-bottom: 0; }
  .flow-row { display: flex; align-items: center; }
  .flow-row + .flow-row { margin-top: 2px; }
  .flow-lab { flex: none; width: 26px; font-size: 8.5px; font-weight: 900; color: #475569; }
  .pt { flex: none; width: var(--pt, 17px); height: var(--pt, 17px); margin: 0 1px; border-radius: 3px; display: grid; place-items: center; font-size: var(--pt-fs, 8.5px); font-weight: 800; color: #fff; }
  .pt.local { background: #22c55e; } .pt.rival { background: #f43f5e; }
  .pt-idx { flex: none; width: var(--pt, 17px); margin: 0 1px; text-align: center; font-size: 7.5px; color: #94a3b8; }
  .patron { display: flex; gap: 6px; padding: 4px 0; border-bottom: 1px solid #f1f5f9; font-size: 10.5px; }
  .patron:last-child { border-bottom: 0; }
  .hist { display: flex; flex-direction: column; }
  .hist .h { display: flex; align-items: center; gap: 8px; padding: 3px 4px; font-size: 10px; border-bottom: 1px solid #f1f5f9; break-inside: avoid; }
  .hist .h .sc { font-weight: 800; color: #334155; }
  .tag-acc { display: inline-block; padding: 1px 4px; border-radius: 3px; background: #f1f5f9; font-family: ui-monospace, Consolas, monospace; font-size: 9px; }
  .tone { width: 7px; height: 7px; border-radius: 50%; background: #94a3b8; flex: none; }
  .tone.good { background: #22c55e; } .tone.bad { background: #f43f5e; }
  footer { margin-top: 14px; font-size: 9px; text-align: right; }
`;
