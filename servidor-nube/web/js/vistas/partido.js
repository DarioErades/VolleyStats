// Informe completo de un partido: marcador punto a punto, estadísticas por jugador y set,
// rotaciones, cómo se ganaron los puntos, patrones e historial. En modo complejo, también el rival.
import { rendimientoPorRotacion, resumenSet } from '../../lib/rallies-pista.js';
import { estado, victoria, equipos } from '../estado.js';
import { api } from '../api.js';
import { esc, pct, fPct, fNum, fFecha, kpi, tabla, calor, vacio, barraCodigos, jugadorHtml, toast, descargarCsv, formatoTiempo, urlVideoEnSegundo } from '../util.js';
import { grafica, lienzo, color, COLORES } from '../graficas.js';
import { evolucionMarcador, historial, estadisticasPartido, FUNDAMENTOS } from '../calculos.js';
import { abrirModalPdf } from '../pdf.js';
import { icono } from '../../lib/iconos.js';

const ICONO_OCULTAR = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

export function vistaPartido(cont, ctx) {
  const soloLectura = !!ctx.soloLectura;
  const p = ctx.partidoExterno || estado.datos?.get(ctx.partido);
  if (!p) { cont.innerHTML = vacio('Partido no encontrado', 'Puede que se haya borrado.'); return; }
  let lado = 'local';
  let setSel = 0;
  let soloFavoritos = false;
  const ocultos = new Set();
  let menuJugAbierto = false;

  const cerrarMenu = (e) => {
    if (!cont.isConnected) {
      document.removeEventListener('click', cerrarMenu);
      document.removeEventListener('keydown', alTecla);
      return;
    }
    if (menuJugAbierto && !e.target.closest('.filtro-jugadores')) {
      menuJugAbierto = false;
      cont.querySelector('.filtro-jugadores')?.classList.remove('abierto');
      cont.querySelector('#btn-jugadores')?.setAttribute('aria-expanded', 'false');
    }
  };
  const alTecla = (e) => {
    if (!cont.isConnected) {
      document.removeEventListener('click', cerrarMenu);
      document.removeEventListener('keydown', alTecla);
      return;
    }
    if (e.key === 'Escape' && menuJugAbierto) {
      menuJugAbierto = false;
      cont.querySelector('.filtro-jugadores')?.classList.remove('abierto');
      cont.querySelector('#btn-jugadores')?.setAttribute('aria-expanded', 'false');
    }
  };
  document.addEventListener('click', cerrarMenu);
  document.addEventListener('keydown', alTecla);

  const pintar = () => {
    const accionesLado = lado === 'local' ? p.acciones : p.accionesRival;
    const roster = lado === 'local' ? p.roster : rosterRival(p);
    const sets = [...new Set(accionesLado.filter((a) => a.tipo_accion !== 'fin_set').map((a) => Number(a.set_numero)))].sort((a, b) => a - b);
    const acciones = setSel ? accionesLado.filter((a) => Number(a.set_numero) === setSel) : accionesLado;
    const finSets = p.accionesOriginales.filter((a) => a.tipo_accion === 'fin_set');
    const v = victoria(p);
    const ganados = finSets.filter((a) => a.resultado === 'local').length;
    const nombreLado = lado === 'local' ? p.equipo_nombre : p.rival_nombre;

    const { st, r, rallies, patrones, dist, jugadores, todosJugadores } = estadisticasPartido(p, { acciones, roster, ocultos });
    const porRot = rendimientoPorRotacion(rallies);
    const evol = evolucionMarcador(accionesLado);
    const hist = historial(acciones);
    const histFiltrado = soloFavoritos ? hist.filter((h) => h.esFavorito) : hist;
    const eq = soloLectura ? null : equipos().find((e) => e.partidos.includes(p));
    const tiempo = p.tiempo_jugado ? (() => { try { return JSON.parse(p.tiempo_jugado); } catch { return null; } })() : null;
    const so = pct(r.global.so.ganados, r.global.so.total);
    const bp = pct(r.global.bp.ganados, r.global.bp.total);
    const T = st.totalEquipo;

    const mapaJug = new Map(todosJugadores.map((j) => [Number(j.dorsal), j.nombre || '']));
    ocultos.forEach((d) => { if (!mapaJug.has(d)) mapaJug.set(d, roster.find((x) => Number(x.dorsal) === d)?.nombre || ''); });
    const listaFiltro = [...mapaJug.entries()].sort((a, b) => a[0] - b[0]).map(([dorsal, nombre]) => ({ dorsal, nombre }));
    const ocultosOrdenados = [...ocultos].sort((a, b) => a - b);
    const etiquetaJug = (d) => (mapaJug.get(d) ? `#${d} ${mapaJug.get(d)}` : `#${d}`);

    const tJug = tabla({
      id: 'tabla-jugadores-partido',
      grupos: [{ n: 2, t: '' }, { n: 2, t: 'Puntos' }, { n: 4, t: 'Saque' }, { n: 4, t: 'Recepción' }, { n: 5, t: 'Ataque' }, { n: 2, t: 'Bloqueo' }, { n: 2, t: 'Defensa' }],
      columnas: [
        { k: 'dorsal', t: 'Jugador', clase: 'txt', v: (j) => Number(j.dorsal), f: (j) => `<span class="celda-jugador">${eq && lado === 'local' ? `<a href="#/equipo/${encodeURIComponent(eq.clave)}/jugador/${j.dorsal}">${jugadorHtml(j.dorsal, j.nombre)}</a>` : jugadorHtml(j.dorsal, j.nombre)}<button type="button" class="btn-ocultar" data-ocultar="${j.dorsal}" title="Ocultar jugador de las estadísticas" aria-label="Ocultar jugador ${esc(j.dorsal)}">${ICONO_OCULTAR}</button></span>` },
        { k: 'voto', t: 'Voto', f: (j) => calor(j.voto, 4.5, 7.5, fNum(j.voto, 1)) },
        { k: 'pt', t: 'Tot', clase: 'sep', v: (j) => j.puntos.total - j.puntos.errorAdversario, f: (j) => j.puntos.saque + j.puntos.ataque + j.puntos.bloqueo },
        { k: 'gp', t: 'G−P', v: (j) => j.gananciasPerdidas, f: (j) => `<span class="${j.gananciasPerdidas > 0 ? 'ok' : j.gananciasPerdidas < 0 ? 'bad' : ''}">${j.gananciasPerdidas > 0 ? '+' : ''}${j.gananciasPerdidas}</span>` },
        { k: 'st', t: 'Tot', clase: 'sep', v: (j) => j.saque.total, f: (j) => j.saque.total || '–' },
        { k: 'sp', t: 'Ace', v: (j) => j.saque.puntos, f: (j) => j.saque.puntos || '–' },
        { k: 'se', t: 'Err', v: (j) => j.saque.errores, f: (j) => j.saque.errores || '–' },
        { k: 'spos', t: '+', v: (j) => j.saque.positivos, f: (j) => j.saque.positivos || '–' },
        { k: 'rt', t: 'Tot', clase: 'sep', v: (j) => j.recepcion.total, f: (j) => j.recepcion.total || '–' },
        { k: 're', t: 'Err', v: (j) => j.recepcion.errores, f: (j) => j.recepcion.errores || '–' },
        { k: 'rp', t: 'Pos%', v: (j) => (j.recepcion.total ? j.recepcion.posPct : null), f: (j) => (j.recepcion.total ? calor(j.recepcion.posPct, 35, 70) : '–') },
        { k: 'rx', t: 'Perf%', v: (j) => (j.recepcion.total ? j.recepcion.excPct : null), f: (j) => (j.recepcion.total ? `${j.recepcion.excPct}%` : '–') },
        { k: 'at', t: 'Tot', clase: 'sep', v: (j) => j.ataque.total, f: (j) => j.ataque.total || '–' },
        { k: 'ap', t: 'Pts', v: (j) => j.ataque.puntos, f: (j) => j.ataque.puntos || '–' },
        { k: 'ae', t: 'Err', v: (j) => j.ataque.errores, f: (j) => j.ataque.errores || '–' },
        { k: 'ab', t: 'Blq', v: (j) => j.ataque.bloqueados, f: (j) => j.ataque.bloqueados || '–' },
        { k: 'apc', t: 'Pts%', v: (j) => (j.ataque.total ? j.ataque.ptsPct : null), f: (j) => (j.ataque.total ? calor(j.ataque.ptsPct, 30, 55) : '–') },
        { k: 'bp', t: 'Pts', clase: 'sep', v: (j) => j.bloqueo.puntos, f: (j) => j.bloqueo.puntos || '–' },
        { k: 'be', t: 'Err', v: (j) => j.bloqueo.errores, f: (j) => j.bloqueo.errores || '–' },
        { k: 'dt', t: 'Tot', clase: 'sep', v: (j) => j.defensa.total, f: (j) => j.defensa.total || '–' },
        { k: 'dp', t: 'Pos%', v: (j) => (j.defensa.total ? j.defensa.posPct : null), f: (j) => (j.defensa.total ? `${j.defensa.posPct}%` : '–') }
      ],
      filas: jugadores,
      ordenInicial: { i: 0, dir: 'asc' },
      pie: {
        dorsal: `<b class="txt">${ocultos.size ? `Equipo (sin ${ocultos.size})` : 'Equipo'}</b>`, voto: fNum(T.voto, 1), pt: T.puntos.saque + T.puntos.ataque + T.puntos.bloqueo, gp: T.gananciasPerdidas,
        st: T.saque.total, sp: T.saque.puntos, se: T.saque.errores, spos: T.saque.positivos,
        rt: T.recepcion.total, re: T.recepcion.errores, rp: T.recepcion.total ? `${T.recepcion.posPct}%` : '–', rx: T.recepcion.total ? `${T.recepcion.excPct}%` : '–',
        at: T.ataque.total, ap: T.ataque.puntos, ae: T.ataque.errores, ab: T.ataque.bloqueados, apc: T.ataque.total ? `${T.ataque.ptsPct}%` : '–',
        bp: T.bloqueo.puntos, be: T.bloqueo.errores, dt: T.defensa.total, dp: T.defensa.total ? `${T.defensa.posPct}%` : '–'
      }
    });

    const filasTiempo = tiempo ? Object.entries(tiempo)
      .map(([d, t]) => ({ dorsal: Number(d), nombre: p.roster.find((x) => Number(x.dorsal) === Number(d))?.nombre || '', ...t }))
      .filter((j) => !ocultos.has(j.dorsal)) : [];
    const tTiempo = tabla({
      columnas: [
        { k: 'dorsal', t: 'Jugador', clase: 'txt', f: (j) => jugadorHtml(j.dorsal, j.nombre) },
        { k: 'sets', t: 'Sets' }, { k: 'puntosJugados', t: 'Puntos jugados' },
        { k: 'ganados', t: 'Ganados' }, { k: 'perdidos', t: 'Perdidos' },
        { k: 'pct', t: '% ganados', v: (j) => pct(j.ganados, j.puntosJugados), f: (j) => calor(pct(j.ganados, j.puntosJugados), 40, 60) },
        { k: 'dif', t: '+/−', v: (j) => j.ganados - j.perdidos, f: (j) => `<span class="${j.ganados - j.perdidos > 0 ? 'ok' : 'bad'}">${j.ganados - j.perdidos > 0 ? '+' : ''}${j.ganados - j.perdidos}</span>` }
      ],
      filas: filasTiempo, ordenInicial: { i: 2, dir: 'desc' }
    });

    const resSet = sets.map((s) => ({ s, ...resumenSet(rallies.filter((x) => x.set === s)) }));

    cont.innerHTML = `
      <div class="migas">${eq ? `<a href="#/equipo/${encodeURIComponent(eq.clave)}/partidos">${esc(eq.nombre)} · Partidos</a> /` : ''} ${fFecha(p.fecha)}</div>
      <div class="titulo-vista">
        <div>
          <h1>${esc(p.equipo_nombre)} <span class="muted">vs</span> ${esc(p.rival_nombre)}</h1>
          <p>${fFecha(p.fecha)}${p.torneo ? ` · ${esc(p.torneo)}` : ''}${p.fase ? ` · ${esc(p.fase)}` : ''} · ${p.origen === 'tablet' ? 'Apuntado en tablet' : 'Apuntado en escritorio'}${p.modo_scouting === 'complejo' ? ' · Modo complejo (los dos equipos)' : ''}</p>
          <div class="sets-mini" style="margin-top:10px">${finSets.map((a) => `<span class="${a.resultado === 'local' ? 'g' : 'p'}">${a.marcador_local}–${a.marcador_rival}</span>`).join('')}</div>
        </div>
        <div class="marcador-grande"><span class="resultado-badge ${v === true ? 'v' : v === false ? 'd' : 'n'}" style="font-size:28px;padding:8px 16px">${finSets.length ? `${ganados}–${finSets.length - ganados}` : esc(p.resultado || 'En juego')}</span></div>
      </div>

      <div class="filtros">
        ${p.modo_scouting === 'complejo' ? `<div class="segmentado" id="sel-lado"><button data-lado="local" class="${lado === 'local' ? 'activo' : ''}">${esc(p.equipo_nombre)}</button><button data-lado="rival" class="${lado === 'rival' ? 'activo' : ''}">${esc(p.rival_nombre)}</button></div>` : ''}
        <div class="segmentado" id="sel-set"><button data-set="0" class="${!setSel ? 'activo' : ''}">Partido</button>${sets.map((s) => `<button data-set="${s}" class="${setSel === s ? 'activo' : ''}">Set ${s}</button>`).join('')}</div>
        ${listaFiltro.length ? `<div class="filtro-jugadores ${menuJugAbierto ? 'abierto' : ''}">
          <button type="button" class="btn btn-sm ${ocultos.size ? 'btn-activo' : ''}" id="btn-jugadores" aria-haspopup="true" aria-expanded="${menuJugAbierto}">
            Ocultar jugadores${ocultos.size ? ` (${ocultos.size})` : ''} ${icono('desplegar', 13)}
          </button>
          <div class="menu-jugadores" role="menu">
            <div class="menu-jugadores-cab">
              <span>Jugadores en las estadísticas</span>
              ${ocultos.size ? '<button type="button" class="btn-enlace" data-mostrar-todos>Mostrar todos</button>' : ''}
            </div>
            <div class="menu-jugadores-lista">
              ${listaFiltro.map((j) => {
                const oculto = ocultos.has(j.dorsal);
                return `<button type="button" class="jug-opcion ${oculto ? 'oculto' : ''}" data-alternar-jugador="${j.dorsal}">
                  <span class="check-box">${oculto ? '' : icono('ok', 12)}</span>
                  ${jugadorHtml(j.dorsal, j.nombre)}
                </button>`;
              }).join('')}
            </div>
          </div>
        </div>` : ''}
        <span class="espaciador"></span>
        <button type="button" class="btn btn-sm btn-primario" id="btn-pdf">Exportar PDF</button>
        <button type="button" class="btn btn-sm" id="btn-csv">CSV</button>
        ${!soloLectura ? '<button type="button" class="btn btn-sm" id="btn-compartir">Compartir enlace</button>' : ''}
        ${p.video_url && /^https?:/.test(p.video_url) ? `<a class="btn btn-sm" href="${esc(p.video_url)}" target="_blank" rel="noopener">Ver vídeo</a>` : ''}
        ${!soloLectura && estado.yo?.clubs.find((c) => c.id === estado.clubId)?.rol === 'admin' ? '<button class="btn btn-sm btn-peligro" id="btn-borrar">Borrar de la nube</button>' : ''}
      </div>

      ${ocultosOrdenados.length ? `<div class="barra-ocultos">
        <span class="muted">Estadísticas globales sin contar a:</span>
        ${ocultosOrdenados.map((d) => `<button type="button" class="chip acc chip-btn" data-mostrar-jugador="${d}" title="Volver a incluir en las estadísticas">${esc(etiquetaJug(d))} ${icono('cerrar', 12)}</button>`).join('')}
        <button type="button" class="btn btn-sm" data-mostrar-todos>Mostrar todos</button>
      </div>` : ''}

      <div class="kpis">
        ${kpi('Side-out', fPct(so), `${r.global.so.ganados}/${r.global.so.total}`, { barra: so, destacado: true })}
        ${kpi('Break-point', fPct(bp), `${r.global.bp.ganados}/${r.global.bp.total}`, { barra: bp })}
        ${kpi('Puntos', `${r.global.puntosFavor}–${r.global.puntosContra}`, esc(nombreLado))}
        ${kpi('Ataque', T.ataque.total ? `${T.ataque.ptsPct}%` : '–', `${T.ataque.puntos} pts · ${T.ataque.errores} err · ${T.ataque.bloqueados} blq`)}
        ${kpi('Recepción +', T.recepcion.total ? `${T.recepcion.posPct}%` : '–', `Perfecta ${T.recepcion.excPct}% · ${T.recepcion.errores} err`)}
        ${kpi('Saque', `${T.saque.puntos} / ${T.saque.errores}`, `aces / errores en ${T.saque.total}`)}
        ${kpi('Bloqueo', T.bloqueo.puntos, 'puntos de bloqueo')}
        ${kpi('Errores rival', T.puntos.errorAdversario, 'puntos regalados')}
      </div>

      <div class="seccion tarjeta">
        <div class="tarjeta-cab"><div><h3>Marcador punto a punto</h3><p>Diferencia en el marcador (arriba: ${esc(nombreLado)} por delante)</p></div>
          <div class="leyenda-mini">${resSet.map((x) => `<span>Set ${x.s}: racha máx. <b class="mono">${x.rachaLocal}</b>/<b class="mono">${x.rachaRival}</b> · ventaja máx. <b class="mono">+${x.ventajaLocal}</b>/<b class="mono">+${x.ventajaRival}</b></span>`).join('')}</div>
        </div>
        ${lienzo('g-marcador', 'alta')}
      </div>

      <div class="seccion"><h2>Estadísticas por jugador${setSel ? ` · Set ${setSel}` : ''}</h2>${tJug.html}</div>

      <div class="rejilla r3 seccion">
        <div class="tarjeta"><h3>Rotaciones</h3>
          ${tabla({ columnas: [
            { k: 'rot', t: 'Rot', f: (z) => `<b>R${z.rot}</b>` },
            { k: 'so', t: 'Side-out', f: (z) => (z.recibiendo.total ? `${calor(pct(z.recibiendo.ganados, z.recibiendo.total), 40, 70)} <span class="muted">${z.recibiendo.ganados}/${z.recibiendo.total}</span>` : '–') },
            { k: 'bp', t: 'Break', f: (z) => (z.sacando.total ? `${calor(pct(z.sacando.ganados, z.sacando.total), 25, 55)} <span class="muted">${z.sacando.ganados}/${z.sacando.total}</span>` : '–') },
            { k: 'd', t: '+/−', f: (z) => { const g = z.recibiendo.ganados + z.sacando.ganados; const t = z.recibiendo.total + z.sacando.total; const d = g - (t - g); return `<span class="${d > 0 ? 'ok' : d < 0 ? 'bad' : ''}">${d > 0 ? '+' : ''}${d}</span>`; } }
          ], filas: porRot }).html}
        </div>
        <div class="tarjeta"><h3>Cómo se ganaron los puntos</h3>${lienzo('g-gan', 'baja')}</div>
        <div class="tarjeta"><h3>Cómo se perdieron</h3>${lienzo('g-per', 'baja')}</div>
      </div>

      <div class="rejilla r2 seccion">
        <div class="tarjeta"><h3>Ataque según la recepción</h3>
          ${tabla({ columnas: [
            { k: 'n', t: 'Situación', clase: 'txt' }, { k: 'tot', t: 'Ataques' }, { k: 'err', t: 'Err' }, { k: 'blq', t: 'Blq' }, { k: 'ptsPct', t: 'Puntos %' }
          ], filas: [
            { n: 'Tras recepción positiva', ...st.avanzadas.ataquePos },
            { n: 'Tras recepción negativa', ...st.avanzadas.ataqueNeg },
            { n: 'Contraataque (transición)', ...st.avanzadas.contraataque }
          ] }).html}
        </div>
        <div class="tarjeta"><h3>Calidad por fundamento</h3>
          ${FUNDAMENTOS.filter((f) => dist[f.k].total).map((f) => `<div class="fila-dist"><span>${f.t}</span>${barraCodigos(dist[f.k], dist[f.k].total)}<span class="num">${dist[f.k].total}</span></div>`).join('') || '<p class="muted">Sin acciones.</p>'}
        </div>
      </div>

      ${filasTiempo.length && lado === 'local' ? `<div class="seccion"><h2>Puntos jugados</h2>${tTiempo.html}</div>` : ''}

      <div class="rejilla r2 seccion">
        <div class="tarjeta"><h3>Lo más destacado</h3>${patrones.length ? patrones.map((x) => `<div class="patron"><span>${icono(x.icon, 18)}</span><span>${esc(x.text)}</span></div>`).join('') : '<p class="muted">Nada fuera de lo normal.</p>'}</div>
        <div class="tarjeta"><div class="tarjeta-cab"><h3>Historial de puntos</h3>
          <div style="display:flex;align-items:center;gap:8px">
            ${hist.some((h) => h.esFavorito) ? `<button type="button" class="btn btn-sm ${soloFavoritos ? 'btn-activo' : ''}" id="btn-favoritos">${icono('estrellaLlena', 13)} Solo favoritos</button>` : ''}
            <span class="muted">${histFiltrado.filter((h) => h.cerrado).length} puntos</span>
          </div></div>
          <div class="historial">${histFiltrado.map((h) => {
            const enlaceVid = h.videoTimestamp && p.video_url ? urlVideoEnSegundo(p.video_url, h.videoTimestamp) : '';
            return `<div class="rally ${h.ganador === 'local' ? 'gana' : h.ganador === 'rival' ? 'pierde' : ''}">
              <span class="marc">${h.marcador ? `${h.marcador.local}–${h.marcador.rival}` : '…'}</span>
              <span class="acc">${h.esFavorito ? `<span title="Favorito">${icono('estrellaLlena', 13)}</span>` : ''}${h.texto.map((t) => `<span>${esc(t)}</span>`).join('')}</span>
              <span class="muted mono" style="font-size:12px;display:flex;align-items:center;gap:6px">
                ${enlaceVid ? `<a href="${esc(enlaceVid)}" target="_blank" rel="noopener" class="chip acc" title="Abrir vídeo en este punto">${icono('reproducir', 11)} ${formatoTiempo(h.videoTimestamp)}</a>` : ''}
                S${h.set}${h.rotacion ? ` · R${h.rotacion}` : ''} · ${h.saqueInicio === 'local' ? 'saca' : 'recibe'}
              </span>
            </div>`;
          }).join('') || '<p class="muted" style="padding:12px">Sin puntos.</p>'}</div>
        </div>
      </div>
      ${p.notas ? `<div class="tarjeta seccion"><h3>Notas</h3><p style="white-space:pre-wrap;margin:0">${esc(p.notas)}</p></div>` : ''}`;

    tJug.montar();
    if (filasTiempo.length && lado === 'local') tTiempo.montar();
    cont.querySelectorAll('[data-set]').forEach((b) => b.addEventListener('click', () => { setSel = Number(b.dataset.set); pintar(); }));
    cont.querySelectorAll('[data-lado]').forEach((b) => b.addEventListener('click', () => { lado = b.dataset.lado; setSel = 0; ocultos.clear(); menuJugAbierto = false; pintar(); }));
    cont.querySelector('#btn-jugadores')?.addEventListener('click', (e) => {
      e.stopPropagation();
      menuJugAbierto = !menuJugAbierto;
      const caja = cont.querySelector('.filtro-jugadores');
      caja?.classList.toggle('abierto', menuJugAbierto);
      e.currentTarget.setAttribute('aria-expanded', String(menuJugAbierto));
    });
    cont.querySelectorAll('[data-alternar-jugador]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const d = Number(b.dataset.alternarJugador);
      if (ocultos.has(d)) ocultos.delete(d); else ocultos.add(d);
      pintar();
    }));
    cont.querySelectorAll('[data-mostrar-jugador]').forEach((b) => b.addEventListener('click', () => {
      ocultos.delete(Number(b.dataset.mostrarJugador));
      pintar();
    }));
    cont.querySelectorAll('[data-mostrar-todos]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      ocultos.clear();
      menuJugAbierto = false;
      pintar();
    }));
    cont.querySelector('#tabla-jugadores-partido')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ocultar]');
      if (!btn) return;
      e.preventDefault();
      ocultos.add(Number(btn.dataset.ocultar));
      pintar();
    });
    cont.querySelector('#btn-pdf')?.addEventListener('click', () => {
      abrirModalPdf({ partido: p, rosterRival, ladoInicial: lado, setInicial: setSel, ocultosInicial: new Set(ocultos) });
    });
    cont.querySelector('#btn-favoritos')?.addEventListener('click', () => { soloFavoritos = !soloFavoritos; pintar(); });
    cont.querySelector('#btn-csv')?.addEventListener('click', () => {
      descargarCsv(
        `partido_${(p.equipo_nombre || 'equipo').replace(/\s+/g, '_')}_vs_${(p.rival_nombre || 'rival').replace(/\s+/g, '_')}.csv`,
        ['Dorsal', 'Jugador', 'Voto', 'Pts', 'Err', '+/-', 'Saque Tot', 'Ace', 'Saque Err', 'Rec Tot', 'Rec Pos%', 'Rec Perf%', 'Rec Err', 'At Tot', 'At Pts', 'At Err', 'At Blq', 'At Pts%', 'Blq Pts', 'Def Tot', 'Def Pos%'],
        jugadores.map((j) => [j.dorsal, `${j.nombre || ''} ${j.apellidos || ''}`.trim(), j.voto, j.puntos.total, j.errores, j.gananciasPerdidas, j.saque.total, j.saque.puntos, j.saque.errores, j.recepcion.total, j.recepcion.posPct, j.recepcion.excPct, j.recepcion.errores, j.ataque.total, j.ataque.puntos, j.ataque.errores, j.ataque.bloqueados, j.ataque.ptsPct, j.bloqueo.puntos, j.defensa.total, j.defensa.posPct])
      );
      toast('CSV descargado', 'ok');
    });
    cont.querySelector('#btn-compartir')?.addEventListener('click', async () => {
      try {
        const res = await api('POST', `/api/clubs/${estado.clubId}/enlaces`, { tipo: 'partido', objetivo: p.uid });
        const url = `${location.origin}/#/compartir/${res.token}`;
        await navigator.clipboard?.writeText(url).catch(() => {});
        toast(`Enlace copiado: ${url}`, 'ok');
      } catch (e) { toast(e.message, 'bad'); }
    });
    cont.querySelector('#btn-borrar')?.addEventListener('click', async () => {
      if (!confirm('¿Borrar este partido de la nube? Se borrará también en los dispositivos vinculados al sincronizar.')) return;
      try {
        await api('DELETE', `/api/clubs/${estado.clubId}/partidos/${encodeURIComponent(p.uid)}`);
        estado.datos.delete(p.uid);
        estado.resumen.partidos = estado.resumen.partidos.filter((x) => x.uid !== p.uid);
        toast('Partido borrado', 'ok');
        location.hash = eq ? `#/equipo/${encodeURIComponent(eq.clave)}/partidos` : '#/';
      } catch (e) { toast(e.message, 'bad'); }
    });

    // Gráfica del marcador: diferencia acumulada, un trazo por set.
    const c = COLORES();
    const setsGraf = setSel ? evol.filter((x) => x.set === setSel) : evol;
    const max = Math.max(0, ...setsGraf.map((x) => x.puntos.length));
    grafica('g-marcador', { type: 'line', data: {
      labels: Array.from({ length: max }, (_, i) => i + 1),
      datasets: setsGraf.map((x, i) => ({
        label: `Set ${x.set}`, data: x.puntos.map((pt) => pt.l - pt.r), borderColor: c[i % c.length], backgroundColor: c[i % c.length],
        stepped: true, pointRadius: 0, pointHoverRadius: 4, borderWidth: 2, fill: false
      }))
    }, options: {
      plugins: { tooltip: { callbacks: { title: (it) => `Punto ${it[0].label}`, label: (it) => { const pt = setsGraf[it.datasetIndex].puntos[it.dataIndex]; return `Set ${setsGraf[it.datasetIndex].set}: ${pt.l}–${pt.r}${pt.rot ? ` (R${pt.rot})` : ''}`; } } } },
      scales: { x: { title: { display: true, text: 'Punto', color: color('--muted') } }, y: { ticks: { callback: (v) => (v > 0 ? `+${v}` : v) } } }
    } });
    const dona = (id, datos, paleta) => {
      const ent = Object.entries(datos).sort((a, b) => b[1] - a[1]);
      grafica(id, { type: 'doughnut', data: { labels: ent.map(([k]) => k), datasets: [{ data: ent.map(([, x]) => x), backgroundColor: paleta, borderColor: color('--card'), borderWidth: 2 }] }, options: { cutout: '60%', plugins: { legend: { position: 'bottom' } } } });
    };
    dona('g-gan', r.ganamos, ['#22c55e', '#4ade80', '#86efac', '#14b8a6', '#60a5fa']);
    dona('g-per', r.perdemos, ['#ef4444', '#f87171', '#fb923c', '#fbbf24', '#f472b6', '#a78bfa', '#94a3b8']);
  };
  pintar();
}

function rosterRival(p) {
  try {
    const r = JSON.parse(p.rival_roster || '[]');
    if (Array.isArray(r) && r.length) return r.map((j) => ({ dorsal: Number(j.dorsal), nombre: j.nombre || '', apellidos: j.apellidos || '', posicion: j.posicion || '', es_libero: j.es_libero }));
  } catch { /* sin plantilla rival */ }
  const dorsales = [...new Set(p.accionesRival.map((a) => Number(a.dorsal)).filter(Boolean))];
  return dorsales.map((d) => ({ dorsal: d, nombre: '' }));
}
