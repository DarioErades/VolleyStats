import { register, go } from '../nav.js';
import { getMatch, saveMatch, getVistaLive, setVistaLive, getHistorial } from '../store.js';
import * as E from '../engine.js';
import { computeStats, describeEvent, exportPayload, resumenTiempoMuerto, pct, eff } from '../stats.js';
import { alRecibirRemoto } from '../nube.js';
import { icon, esc, toast, openSheet, confirmDlg, menuGrupos, saveFile } from '../ui.js';
import { listaCodigosHtml } from '../historial-codigos.js';
import { openReport } from './report.js';
import { retransmision } from '../retransmision.js';
import { hojaRetransmision, indicadorRetransmision } from './retransmision.js';

let root, m;
let soltarIndicador = null;
let open = null;        // { pid, skill } — fila con los resultados desplegados
let suppress = false;   // ignora el clic que sigue a una pulsación larga
let lpTimer = null;
let avisoFinSetClave = '';
let alcanceStats = 'set'; // 'set' | 'partido'

const COURT_ORDER = [4, 3, 2, 5, 6, 1];
// Acciones de cada recuadro en la vista de campo. El saque solo lo tiene P1 cuando sacamos.
const SKILLS_CAMPO = ['ataque', 'rece', 'defensa', 'bloqueo'];
const SKILLS_LIBERO = ['rece', 'defensa'];

// ---------- pintado ----------
function draw() {
  const scrollRows = root.querySelector('.rows')?.scrollTop || 0;
  const scrollSide = root.querySelector('.side')?.scrollTop || 0;
  const L = m.live;
  const st = computeStats(m, alcanceStats === 'set' ? L.set : null);
  const stPartido = alcanceStats === 'set' ? computeStats(m) : st;
  const byId = Object.fromEntries(stPartido.rows.map((r) => [r.p.id, r]));
  const won = E.setsWon(m);
  const rows = E.liveRows(m);
  const last = m.events.slice(-6).reverse();
  const campo = getVistaLive() === 'campo';
  const infoLib = E.liberoEnPista(m);
  const hayLiberos = E.liberosDe(m).length > 0;
  const tms = E.contarTiemposMuertos(m, L.set);

  root.innerHTML = `<div class="live">
    <header class="topbar">
      <div class="left">
        <button class="icon-btn" data-act="home" aria-label="Inicio">${icon('home')}</button>
        <div class="live-match-id"><div class="live-team">${esc(m.team)}</div><div class="muted live-rival">vs ${esc(m.rival)}</div><div class="retra-hueco"></div></div>
      </div>
      <div class="board">
        <div class="team-side local ${L.serving === 'local' ? 'serving' : ''}">
          <div class="tn">${L.serving === 'local' ? `<span class="serve">${icon('ball', 15)}</span>` : ''}${esc(m.team)}</div>
          <button class="score-btn num" data-score="local" title="Toca +1 · Mantén pulsado -1">${L.score.l}</button>
        </div>
        <div class="mid"><span class="setno">Set ${L.set}</span><span class="sets num">${won.local} – ${won.rival}</span><span class="target">a ${E.setTarget(m)}</span></div>
        <div class="team-side rival ${L.serving === 'rival' ? 'serving' : ''}">
          <div class="tn">${esc(m.rival)}${L.serving === 'rival' ? `<span class="serve">${icon('ball', 15)}</span>` : ''}</div>
          <button class="score-btn num" data-score="rival" title="Toca +1 · Mantén pulsado -1">${L.score.r}</button>
        </div>
      </div>
      <div class="right">
        ${hayLiberos ? `<button class="pill lib-pill" data-act="libero" title="Configurar líbero">${etiquetaLibero(infoLib)}</button>` : ''}
        <button class="pill mode-pill" data-act="menu" title="Toca para cambiar el modo de registro">${m.modo === 'simple' ? 'Simple' : 'Complejo'}</button>
        <button class="icon-btn ${campo ? 'active' : ''}" data-act="vista" aria-label="${campo ? 'Ver en filas' : 'Ver en el campo'}" title="${campo ? 'Cambiar a vista filas' : 'Cambiar a vista campo'}">${icon(campo ? 'list' : 'court')}</button>
        <button class="icon-btn" data-act="undo" ${m.undo.length ? '' : 'disabled'} aria-label="Deshacer" title="Deshacer última acción">${icon('undo')}</button>
        <button class="icon-btn" data-act="sub" aria-label="Cambio" title="Cambio de jugador">${icon('swap')}</button>
        <button class="icon-btn" data-act="report" aria-label="Informe" title="Ver informe">${icon('chart')}</button>
        <button class="icon-btn" data-act="menu" aria-label="Menú" title="Más opciones">${icon('dots')}</button>
      </div>
    </header>

    <main class="livemain">
      ${campo ? campoHtml(byId, infoLib) : `<section class="rows">${rows.map(({ p, slot }) => row(p, slot, byId[p.id], infoLib)).join('')}</section>`}
      <aside class="side">
        <div class="card">
          ${campo ? '' : `<div class="mini-court">${COURT_ORDER.map((n) => miniSlot(n, infoLib)).join('')}</div>`}
          <div class="rot-bar">
            <button class="icon-btn" data-act="rot-back" aria-label="Rotar atrás">${icon('rotL')}</button>
            <div class="lbl">Rotación ${E.rotacionEfectiva(m)}${E.estadoColocador(m).ok ? '' : ` <span title="No se detecta un único colocador en pista: se mantiene la última rotación conocida">${icon('alert', 16)}</span>`}<br><span style="font-weight:600">${L.serving === 'local' ? 'Sacamos nosotros' : 'Saca el rival'}</span></div>
            <button class="icon-btn" data-act="rot-fwd" aria-label="Rotar adelante">${icon('rotR')}</button>
          </div>
        </div>
        <div class="card">
          <div style="display:flex;align-items:center;justify-content:space-between;margin:0 0 10px;gap:6px">
            <div class="section-title" style="margin:0">En directo · ${alcanceStats === 'set' ? `Set ${L.set}` : 'Partido'}</div>
            <button class="btn sm" data-act="alcance" style="min-height:28px;padding:3px 9px;font-size:11px">${alcanceStats === 'set' ? 'Ver partido' : `Ver set ${L.set}`}</button>
          </div>
          <div class="grid-2" style="gap:8px">
            ${liveStat(st.pointsFor, 'Puntos', 'var(--good)')}
            ${liveStat(ownErrors(st), 'Errores propios', 'var(--bad-ink)')}
            ${liveStat(eff(st.tot.ataque.win - st.tot.ataque.err - st.tot.ataque.blocked, st.tot.ataque.t), 'Efic. ataque', 'var(--accent-2)')}
            ${liveStat(pct(st.so.won, st.so.total), 'Side-out', 'var(--accent-2)')}
          </div>
        </div>
        <div class="card">
          <div class="team-actions">
            <button class="btn danger" data-act="rival-point">Punto rival<small class="muted">ace / ataque</small></button>
            <button class="btn t-good" data-act="rival-error">Error rival<small class="muted">punto para nosotros</small></button>
            <button class="btn wide t-warn" data-act="team-error">${icon('alert', 20)} Error general del equipo</button>
            <button class="btn wide t-neutral" data-act="timeout">${icon('clock', 20)} Tiempo muerto <small class="muted">(${tms.local}/2 · ${tms.rival}/2)</small></button>
          </div>
        </div>
        <div class="card">
          <div class="section-title" style="margin:0 0 10px">Últimas acciones</div>
          ${(getHistorial() === 'datavolley' && listaCodigosHtml(m, L.set, 12)) || `<div class="hist">${last.length ? last.map(histRow).join('') : '<span class="muted" style="font-size:13px">Aún no hay acciones.</span>'}</div>`}
        </div>
      </aside>
    </main>
  </div>`;
  soltarIndicador?.();
  soltarIndicador = indicadorRetransmision(root.querySelector('.retra-hueco'), m);
  const elRows = root.querySelector('.rows');
  const elSide = root.querySelector('.side');
  if (elRows && scrollRows) elRows.scrollTop = scrollRows;
  if (elSide && scrollSide) elSide.scrollTop = scrollSide;
}

const ownErrors = (st) => { const a = st.team.against; return a.ataque + a.bloqueado + a.saque + a.rece + a.defensa + a.bloqueo + a.general; };
const liveStat = (v, l, c) => `<div style="background:var(--sunken);border-radius:var(--r-sm);padding:10px 12px"><div class="num" style="font-size:26px;font-weight:var(--fw-black);color:${c};line-height:1.1">${v}</div><div class="muted" style="font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase">${l}</div></div>`;

// El chip de cada acción muestra dos números en vez del total: aciertos (verde) y fallos (rojo).
function chipHtml(skill, s) {
  const buenas = s.win + s.good;
  const malas = s.err + s.blocked;
  const badge = (buenas || malas) ? `<span class="cnt-wrap"><span class="cnt-good num">${buenas}</span><span class="cnt-bad num">${malas}</span></span>` : '';
  return `<button class="chip" style="--c:${E.SKILLS[skill].color}" data-act="skill" data-skill="${skill}">${E.SKILLS[skill].label}${badge}</button>`;
}

function etiquetaLibero(infoLib) {
  if (!infoLib) return 'Líbero · fuera';
  const l = E.playerById(m, infoLib.liberoId);
  const c = E.playerById(m, infoLib.reemplazaId);
  const fase = infoLib.modo === 'doble' ? (infoLib.fase === 'rece' ? ' · Rece' : ' · Def') : '';
  return `L #${l?.dorsal ?? '?'} por #${c?.dorsal ?? '?'}${fase}`;
}

function row(p, slot, r, infoLib) {
  const lib = p.pos === 'L';
  const esLibActivo = infoLib && infoLib.liberoId === p.id;
  const esReemplazado = infoLib && infoLib.reemplazaId === p.id;
  const isOpen = open?.pid === p.id;
  const sk = isOpen ? E.SKILLS[open.skill] : null;
  const results = isOpen ? E.resultsFor(m, open.skill) : null;
  let sub = `${E.POS_SHORT[p.pos]} ${slot ? `<b>P${slot}</b>` : '<span>Banquillo</span>'}`;
  if (esLibActivo) {
    const c = E.playerById(m, infoLib.reemplazaId);
    const fase = infoLib.modo === 'doble' ? (infoLib.fase === 'rece' ? ' · Rece' : ' · Def') : '';
    sub = `${E.POS_SHORT[p.pos]} <b>P${infoLib.slot}</b> · por #${c?.dorsal ?? '?'}${fase}`;
  } else if (esReemplazado) {
    sub = `${E.POS_SHORT[p.pos]} <span>P${slot} (fuera · L)</span>`;
  }
  return `<div class="prow card ${esLibActivo ? 'lib-activo' : ''} ${esReemplazado ? 'lib-fuera' : ''}" data-pid="${p.id}">
    <div class="pinfo">
      <div class="dot ${lib ? 'lib' : ''}">${p.dorsal}</div>
      <div style="min-width:0"><div class="nm">${esc(p.name || 'Jugador')}</div>
        <div class="sub">${sub}</div></div>
      <div class="mini"><b class="num">${r.pts}</b> pts<br><span class="e num">${r.err} err</span></div>
    </div>
    ${isOpen
      ? `<div class="results" style="--c:${sk.color}">
          <div class="tag">${sk.label}</div>
          ${results.map((x) => `<button class="res ${x.kind}" data-act="res" data-res="${x.id}">${x.label}</button>`).join('')}
          <button class="res close" data-act="close" aria-label="Cancelar">${icon('x', 20)}</button>
        </div>`
      : `<div class="chips">${(lib ? SKILLS_LIBERO : E.SKILL_KEYS).map((k) => chipHtml(k, r[k])).join('')}</div>`}
  </div>`;
}

// ---------- vista de campo ----------
function campoHtml(byId, infoLib) {
  const liberos = E.liberosDe(m);
  const otrosLiberos = liberos.filter((p) => !infoLib || p.id !== infoLib.liberoId);
  const centralFuera = infoLib ? E.playerById(m, infoLib.reemplazaId) : null;
  return `<section class="campo-live">
    <div class="campo-pista">${COURT_ORDER.map((n) => celdaCampo(n, byId, infoLib)).join('')}</div>
    <div class="campo-liberos">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px">
        <div class="section-title" style="margin:0">Líberos</div>
        ${liberos.length ? '<button class="btn sm" data-act="libero" style="min-height:28px;padding:3px 9px;font-size:11px">Configurar</button>' : ''}
      </div>
      ${otrosLiberos.map((p) => tarjetaJugador(p, null, byId[p.id], SKILLS_LIBERO, true)).join('')}
      ${centralFuera ? `<div class="card" style="padding:10px;opacity:.75;font-size:12px"><b>#${centralFuera.dorsal} ${esc(centralFuera.name || 'Central')}</b><div class="muted">Descansando · reemplazado en P${infoLib.slot}</div></div>` : ''}
      ${!otrosLiberos.length && !centralFuera ? '<span class="muted" style="font-size:13px">Sin líberos en banquillo.</span>' : ''}
    </div>
  </section>`;
}

function celdaCampo(n, byId, infoLib) {
  if (infoLib && infoLib.slot === n) {
    const lib = E.playerById(m, infoLib.liberoId);
    const cent = E.playerById(m, infoLib.reemplazaId);
    if (lib) {
      const fase = infoLib.modo === 'doble' ? (infoLib.fase === 'rece' ? ' · Rece' : ' · Def') : '';
      return tarjetaJugador(lib, n, byId[lib.id], SKILLS_LIBERO, true, false, `por #${cent?.dorsal ?? '?'}${fase}`);
    }
  }
  const p = E.playerById(m, m.live.lineup[n]);
  if (!p) return `<div class="campo-celda vacia"><small class="cp">P${n}</small>–</div>`;
  const sacando = n === 1 && m.live.serving === 'local';
  const skills = sacando ? ['saque', ...SKILLS_CAMPO] : SKILLS_CAMPO;
  return tarjetaJugador(p, n, byId[p.id], skills, false, sacando);
}

function tarjetaJugador(p, slot, r, skills, libero, sacando = false, extraMeta = '') {
  const isOpen = open?.pid === p.id;
  const sk = isOpen ? E.SKILLS[open.skill] : null;
  const nombre = p.name?.trim() || `Jugador ${p.dorsal}`;
  return `<div class="campo-celda card ${p.pos === 'L' ? 'lib' : ''} ${libero ? 'libero' : ''} ${sacando ? 'sacando' : ''}" data-pid="${p.id}">
    <div class="cc-head">
      <div class="cc-top">
        <div class="dot ${p.pos === 'L' ? 'lib' : ''}">${p.dorsal}</div>
        <div class="nm" title="${esc(nombre)}">${esc(nombre)}</div>
        ${slot && p.pos !== 'L' ? `<button class="icon-btn cc-sub" data-act="sub-slot" data-slot="${slot}" aria-label="Cambiar a ${esc(nombre)}" title="Cambio">${icon('swap', 17)}</button>` : ''}
      </div>
      <div class="cc-meta">
        <span class="cc-pos">${E.POS_SHORT[p.pos]}${slot ? ` · <b>P${slot}</b>` : ''}${extraMeta ? ` · ${esc(extraMeta)}` : ''}${sacando ? ` <span class="serve" title="Al saque">${icon('ball', 13)}</span>` : ''}</span>
        <span class="cc-stats num"><b class="p">${r.pts}</b> pts · <span class="e">${r.err}</span> err</span>
      </div>
    </div>
    ${isOpen
      ? `<div class="cc-results" style="--c:${sk.color}">
          <div class="tag">${sk.label}</div>
          ${E.resultsFor(m, open.skill).map((x) => `<button class="res ${x.kind}" data-act="res" data-res="${x.id}">${x.label}</button>`).join('')}
          <button class="res close" data-act="close" aria-label="Cancelar">${icon('x', 20)}</button>
        </div>`
      : `<div class="cc-chips">${skills.map((k) => chipHtml(k, r[k])).join('')}</div>`}
  </div>`;
}

function miniSlot(n, infoLib) {
  const esLib = infoLib && infoLib.slot === n;
  const p = esLib ? E.playerById(m, infoLib.liberoId) : E.playerById(m, m.live.lineup[n]);
  return `<div class="mc ${p?.pos === 'L' ? 'lib' : ''}"><small>P${n}</small>${n === 1 && m.live.serving === 'local' ? `<span class="ball">${icon('ball', 14)}</span>` : ''}${p ? `<span class="num">${p.dorsal}</span><span class="nn">${esc(p.name)}</span>` : '–'}</div>`;
}

function histRow(e) {
  const d = describeEvent(m, e);
  return `<div class="h"><span class="tone ${d.tone}"></span><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${esc(d.who)}</b> <span class="muted">${esc(d.what)}</span></span>${e.sc ? `<span class="sc num">${e.sc.l}-${e.sc.r}</span>` : ''}</div>`;
}

// ---------- acciones ----------
async function afterChange(msg, tone) {
  saveMatch(m);
  draw();
  if (msg) toast(msg, tone);
  const w = E.setWinner(m);
  const clave = w ? `${m.live.set}:${m.live.score.l}-${m.live.score.r}` : '';
  if (w && clave !== avisoFinSetClave) {
    avisoFinSetClave = clave;
    await askEndSet(w);
  } else if (!w) {
    avisoFinSetClave = '';
  }
}

async function askEndSet(w) {
  const { l, r } = m.live.score;
  const ok = await confirmDlg({
    title: `Set ${m.live.set} para ${esc(w === 'local' ? m.team : m.rival)}`,
    msg: `Marcador ${l} – ${r}. ¿Cerramos el set?`, ok: 'Cerrar set', cancel: 'Seguir jugando'
  });
  if (ok) closeSet();
}

function closeSet() {
  const res = E.endSet(m);
  saveMatch(m);
  if (res === 'done') return finished();
  toast(`Set cerrado · ${E.matchResult(m)} en sets`, 'good');
  go('lineup', m.id);
}

function finished() {
  const won = E.matchResult(m);
  openSheet({
    title: null, center: true,
    html: `<div style="text-align:center;padding:14px 8px">
      <div class="logo" style="margin:0 auto 14px;width:72px;height:72px;border-radius:24px">${icon('trophy', 38)}</div>
      <h2 style="margin:0 0 4px;font-size:26px">Partido terminado</h2>
      <div class="num" style="font-size:54px;font-weight:900;margin:6px 0">${won}</div>
      <div class="muted">${esc(m.team)} vs ${esc(m.rival)}</div></div>`,
    foot: `<button class="btn" data-home>Inicio</button><button class="btn primary" data-rep>${icon('chart', 20)} Ver informe</button>`,
    onMount: (ov, api) => {
      ov.querySelector('[data-home]').onclick = () => { api.close(); go('home'); };
      ov.querySelector('[data-rep]').onclick = () => { api.close(); go('home'); openReport(m); };
    }
  });
}

function teamErrorSheet() {
  openSheet({
    title: 'Error general del equipo',
    html: `<p class="muted" style="margin:0 0 12px">Suma un punto al rival. ¿Qué ha pasado?</p><div class="grid-2">${E.GENERAL_ERRORS.map((g) => `<button class="btn" style="min-height:64px" data-g="${g}">${g}</button>`).join('')}</div>`,
    onMount: (ov, api) => {
      ov.addEventListener('click', (e) => {
        const g = e.target.closest('[data-g]')?.dataset.g;
        if (!g) return;
        api.close();
        E.recordTeamEvent(m, 'teamError', g);
        afterChange(`Error general · ${g}`, 'bad');
      });
    }
  });
}

function timeoutSheet() {
  const tms = E.contarTiemposMuertos(m, m.live.set);
  openSheet({
    title: `Tiempo muerto · Set ${m.live.set}`,
    html: `<p class="muted" style="margin:0 0 12px">No suma punto ni cambia el saque. Al registrarlo se abrirá el resumen del set actual.</p>
      <div class="grid-2">
        <button class="btn" style="min-height:68px;flex-direction:column;gap:4px" data-team="local"><b>${esc(m.team)}</b><small class="muted">TM usados: ${tms.local}/2</small></button>
        <button class="btn" style="min-height:68px;flex-direction:column;gap:4px" data-team="rival"><b>${esc(m.rival)}</b><small class="muted">TM usados: ${tms.rival}/2</small></button>
      </div>`,
    onMount: (ov, api) => {
      ov.addEventListener('click', (e) => {
        const team = e.target.closest('[data-team]')?.dataset.team;
        if (!team) return;
        api.close();
        E.recordTimeout(m, team);
        saveMatch(m);
        draw();
        abrirBriefingTM(team);
      });
    }
  });
}

function abrirBriefingTM(team) {
  const setN = m.live.set;
  const { st, ultimos8, parcial, erroresPropios, topAnotador, masErrores } = resumenTiempoMuerto(m, setN);
  const rot = E.rotacionEfectiva(m);
  const rotStats = st.byRot.find((x) => x.rot === rot);
  const f = st.team.for;
  const a = st.team.against;
  const aciertosDetalle = [
    ['Ataque', f.ataque], ['Saque (aces)', f.saque], ['Bloqueo', f.bloqueo],
    ['Error rival', f.rivalError], ...(f.manual ? [['Manual', f.manual]] : [])
  ].filter(([, v]) => v > 0);
  const erroresDetalle = [
    ['Error ataque', a.ataque], ['Ataque bloqueado', a.bloqueado], ['Error saque', a.saque],
    ['Error recepción', a.rece], ['Error defensa', a.defensa], ['Error bloqueo', a.bloqueo],
    ['Error general', a.general]
  ].filter(([, v]) => v > 0);

  let restante = 30;
  let pausado = false;
  let iv = null;

  openSheet({
    title: `Tiempo muerto · ${esc(team === 'local' ? m.team : m.rival)} (Set ${setN})`,
    full: true,
    html: `<div class="tm-brief">
      <div class="tm-top card">
        <div class="tm-reloj">
          <span class="num tm-seg" id="tm-seg">00:30</span>
          <button class="btn sm" id="tm-pausa">Pausar</button>
        </div>
        <div class="tm-score">
          <div class="muted" style="font-size:12px;text-transform:uppercase;font-weight:700">Marcador Set ${setN}</div>
          <div class="num" style="font-size:32px;font-weight:900">${m.live.score.l} – ${m.live.score.r}</div>
          <div class="muted" style="font-size:12px">Rotación R${rot} · ${m.live.serving === 'local' ? 'Sacamos' : 'Recibimos'}</div>
        </div>
        <div class="tm-parcial">
          <div class="muted" style="font-size:12px;text-transform:uppercase;font-weight:700">Últimos ${ultimos8.length} puntos</div>
          <div class="num" style="font-size:28px;font-weight:900;color:${parcial.l >= parcial.r ? 'var(--good-ink)' : 'var(--bad-ink)'}">${parcial.l} – ${parcial.r}</div>
        </div>
      </div>

      <div class="tm-kpis">
        ${liveStat(st.pointsFor, 'Aciertos / Pts', 'var(--good-ink)')}
        ${liveStat(erroresPropios, 'Errores propios', 'var(--bad-ink)')}
        ${liveStat(pct(st.so.won, st.so.total), 'Side-out set', 'var(--accent-2)')}
        ${liveStat(rotStats ? pct(rotStats.so.won, rotStats.so.total) : '–', `Side-out R${rot}`, 'var(--accent-2)')}
        ${liveStat(eff(st.tot.ataque.win - st.tot.ataque.err - st.tot.ataque.blocked, st.tot.ataque.t), 'Efic. ataque', 'var(--accent-2)')}
        ${liveStat(pct(st.tot.rece.good, st.tot.rece.t), 'Recepción +', 'var(--accent-2)')}
      </div>

      <div class="card" style="padding:14px">
        <div class="section-title" style="margin:0 0 10px">Últimos ${ultimos8.length} puntos del set</div>
        ${ultimos8.length
          ? `<div class="tm-pts">${ultimos8.map((p) => `<div class="tm-pt ${p.winner === 'local' ? 'good' : 'bad'}">
              <div class="tm-pt-sc num">${p.sc}</div>
              <div class="tm-pt-who">${esc(p.who)}</div>
              <div class="tm-pt-what">${esc(p.what)}</div>
            </div>`).join('')}</div>`
          : '<span class="muted">Todavía no hay puntos en este set.</span>'}
      </div>

      <div class="two">
        <div class="card" style="padding:14px">
          <div class="section-title" style="margin:0 0 8px">Aciertos en este set (${st.pointsFor})</div>
          ${aciertosDetalle.length
            ? aciertosDetalle.map(([l, v]) => `<div class="tm-row"><span>${l}</span><b class="num" style="color:var(--good-ink)">${v}</b></div>`).join('')
            : '<span class="muted">Sin puntos a favor todavía.</span>'}
        </div>
        <div class="card" style="padding:14px">
          <div class="section-title" style="margin:0 0 8px">Errores propios en este set (${erroresPropios})</div>
          ${erroresDetalle.length
            ? erroresDetalle.map(([l, v]) => `<div class="tm-row"><span>${l}</span><b class="num" style="color:var(--bad-ink)">${v}</b></div>`).join('')
            : '<span class="muted">Sin errores propios todavía.</span>'}
        </div>
      </div>

      ${(topAnotador || masErrores) ? `<div class="two">
        <div class="card" style="padding:12px 14px"><span class="muted" style="font-size:12px">Máximo anotador del set</span><div style="font-weight:800;margin-top:2px">${topAnotador ? `#${topAnotador.p.dorsal} ${esc(topAnotador.p.name || '')} · <span style="color:var(--good-ink)">${topAnotador.pts} pts</span> (${topAnotador.net >= 0 ? '+' : ''}${topAnotador.net})` : '–'}</div></div>
        <div class="card" style="padding:12px 14px"><span class="muted" style="font-size:12px">Más errores en el set</span><div style="font-weight:800;margin-top:2px">${masErrores ? `#${masErrores.p.dorsal} ${esc(masErrores.p.name || '')} · <span style="color:var(--bad-ink)">${masErrores.err} err</span> (${masErrores.net >= 0 ? '+' : ''}${masErrores.net})` : 'Sin errores'}</div></div>
      </div>` : ''}
    </div>`,
    foot: '<button class="btn primary" data-close>Volver al partido</button>',
    onClose: () => clearInterval(iv),
    onMount: (ov) => {
      const elSeg = ov.querySelector('#tm-seg');
      const btnPausa = ov.querySelector('#tm-pausa');
      const pintar = () => {
        if (!elSeg) return;
        elSeg.textContent = `00:${String(restante).padStart(2, '0')}`;
        elSeg.style.color = restante <= 5 ? 'var(--bad-ink)' : 'var(--accent-2)';
      };
      iv = setInterval(() => {
        if (pausado || restante <= 0) return;
        restante--;
        pintar();
      }, 1000);
      btnPausa?.addEventListener('click', () => {
        pausado = !pausado;
        btnPausa.textContent = pausado ? 'Reanudar' : 'Pausar';
      });
    }
  });
}

function liberoSheet() {
  const libs = E.liberosDe(m);
  if (!libs.length) return toast('No hay líberos en la convocatoria', 'bad');
  const cfg = { ...E.asegurarConfigLibero(m), vinculados: [...(E.asegurarConfigLibero(m).vinculados || [])] };
  const jugadoresCampo = m.roster.filter((p) => p.pos !== 'L').sort((a, b) => (a.pos === 'MB' ? 0 : 1) - (b.pos === 'MB' ? 0 : 1) || Number(a.dorsal) - Number(b.dorsal));

  const body = () => `
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="card" style="padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px">
        <div><b>Líbero activo en zaguero</b><div class="muted" style="font-size:12px">Entra automáticamente cuando un jugador vinculado pasa a zaguero</div></div>
        <button class="btn sm ${cfg.enPista ? 'primary' : ''}" data-l-toggle>${cfg.enPista ? 'Activado' : 'Desactivado'}</button>
      </div>

      ${libs.length >= 2 ? `<div class="card" style="padding:12px 14px">
        <div class="section-title" style="margin:0 0 8px">Modo de líberos</div>
        <div class="seg" style="width:100%">
          <button style="flex:1" class="${cfg.modo === 'uno' ? 'on' : ''}" data-l-modo="uno">1 líbero jugando</button>
          <button style="flex:1" class="${cfg.modo === 'doble' ? 'on' : ''}" data-l-modo="doble">2 líberos (Rece / Defensa)</button>
        </div>
        <p class="muted" style="margin:8px 0 0;font-size:12px">${cfg.modo === 'doble' ? 'El líbero de recepción juega todo el punto cuando recibimos (K1); el de defensa juega todo el punto cuando sacamos (K2).' : 'Un único líbero juega en ambas fases.'}</p>
      </div>` : ''}

      ${cfg.modo === 'uno' ? `<div class="card" style="padding:12px 14px">
        <div class="section-title" style="margin:0 0 8px">Líbero que está jugando</div>
        <div class="pick-list">${libs.map((l) => `<button class="pickable ${cfg.activo === l.id ? 'on' : ''}" data-l-activo="${l.id}"><div class="dot lib">${l.dorsal}</div><div><b>${esc(l.name || 'Líbero')}</b><div class="muted" style="font-size:12px">Líbero</div></div></button>`).join('')}</div>
      </div>` : `<div class="two">
        <div class="card" style="padding:12px 14px">
          <div class="section-title" style="margin:0 0 8px">Líbero de Recepción (K1)</div>
          <div class="pick-list">${libs.map((l) => `<button class="pickable ${cfg.rece === l.id ? 'on' : ''}" data-l-rece="${l.id}"><div class="dot lib">${l.dorsal}</div><div><b>${esc(l.name || 'Líbero')}</b></div></button>`).join('')}</div>
        </div>
        <div class="card" style="padding:12px 14px">
          <div class="section-title" style="margin:0 0 8px">Líbero de Defensa (K2)</div>
          <div class="pick-list">${libs.map((l) => `<button class="pickable ${cfg.defensa === l.id ? 'on' : ''}" data-l-def="${l.id}"><div class="dot lib">${l.dorsal}</div><div><b>${esc(l.name || 'Líbero')}</b></div></button>`).join('')}</div>
        </div>
      </div>`}

      <div class="card" style="padding:12px 14px">
        <div class="section-title" style="margin:0 0 8px">Vinculado a (centrales / jugadores)</div>
        <div class="pick-list">${jugadoresCampo.map((p) => {
          const on = cfg.vinculados.includes(p.id);
          return `<button class="pickable ${on ? 'on' : ''}" data-l-vinc="${p.id}"><div class="dot">${p.dorsal}</div><div><b>${esc(p.name || 'Jugador')}</b><div class="muted" style="font-size:12px">${E.POS_SHORT[p.pos]}</div></div></button>`;
        }).join('')}</div>
      </div>
    </div>`;

  openSheet({
    title: 'Configuración de Líbero',
    html: body(),
    foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" data-l-ok>Guardar</button>',
    onMount: (ov, api) => {
      const refrescar = () => api.setBody(body());
      ov.addEventListener('click', (e) => {
        if (e.target.closest('[data-l-toggle]')) { cfg.enPista = !cfg.enPista; return refrescar(); }
        const modo = e.target.closest('[data-l-modo]')?.dataset.lModo;
        if (modo) { cfg.modo = modo; return refrescar(); }
        const act = e.target.closest('[data-l-activo]')?.dataset.lActivo;
        if (act) { cfg.activo = act; return refrescar(); }
        const rec = e.target.closest('[data-l-rece]')?.dataset.lRece;
        if (rec) { cfg.rece = rec; return refrescar(); }
        const def = e.target.closest('[data-l-def]')?.dataset.lDef;
        if (def) { cfg.defensa = def; return refrescar(); }
        const vinc = e.target.closest('[data-l-vinc]')?.dataset.lVinc;
        if (vinc) {
          cfg.vinculados = cfg.vinculados.includes(vinc) ? cfg.vinculados.filter((x) => x !== vinc) : [...cfg.vinculados, vinc];
          return refrescar();
        }
        if (e.target.closest('[data-l-ok]')) {
          E.configurarLibero(m, cfg);
          saveMatch(m);
          api.close();
          draw();
          toast('Configuración de líbero guardada', 'good');
        }
      });
    }
  });
}

// Cambio de jugador. Con slotFijo (botón de cambio de una tarjeta del campo) ya se sabe quién
// sale y solo se pide quién entra. Los líberos no aparecen en ninguna de las dos listas.
function subSheet(slotFijo = null) {
  const courtSlots = [1, 2, 3, 4, 5, 6];
  let out = slotFijo; let inn = null;
  const outPos = () => E.playerById(m, m.live.lineup[out])?.pos;
  const pl = (p) => `<div class="dot ${p.pos === 'L' ? 'lib' : ''}" style="width:38px;height:38px;font-size:16px">${p.dorsal}</div><div><b>${esc(p.name || 'Jugador')}</b><div class="muted" style="font-size:12px">${E.POS_SHORT[p.pos]}</div></div>`;
  const entra = () => {
    const bench = E.candidatosCambio(m, outPos());
    return `<div class="pick-list">${bench.length ? bench.map((p) => `<button class="pickable ${inn === p.id ? 'on' : ''}" data-in="${p.id}">${pl(p)}</button>`).join('') : '<p class="muted">No hay jugadores en el banquillo.</p>'}</div>`;
  };
  const body = () => slotFijo
    ? `<div class="section-title" style="margin-top:0">Entra</div>${entra()}`
    : `<div class="two-col">
    <div><div class="section-title" style="margin-top:0">Sale</div><div class="pick-list">${courtSlots.map((s) => { const p = E.playerById(m, m.live.lineup[s]); return p && p.pos !== 'L' ? `<button class="pickable ${out === s ? 'on' : ''}" data-out="${s}"><span class="pill">P${s}</span>${pl(p)}</button>` : ''; }).join('')}</div></div>
    <div><div class="section-title" style="margin-top:0">Entra</div>${entra()}</div>
  </div>`;
  const sale = slotFijo ? E.playerById(m, m.live.lineup[slotFijo]) : null;
  openSheet({
    title: sale ? `Cambio · sale ${sale.dorsal} ${esc(sale.name || '')} (P${slotFijo})` : 'Cambio de jugador', html: body(),
    foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok disabled>Confirmar cambio</button>',
    onMount: (ov, api) => {
      const refresh = () => { api.setBody(body()); ov.querySelector('[data-ok]').disabled = !(out && inn); };
      ov.addEventListener('click', (e) => {
        const o = e.target.closest('[data-out]'); const i = e.target.closest('[data-in]');
        if (o) { out = Number(o.dataset.out); refresh(); }
        else if (i) { inn = i.dataset.in; refresh(); }
        else if (e.target.closest('[data-ok]')) {
          const { ambiguo, n } = E.substitute(m, out, inn);
          api.close();
          saveMatch(m); draw();
          if (ambiguo) {
            toast(`Cambio en P${out}. No se detecta la rotación (${n} colocadores en pista): se mantiene R${E.rotacionEfectiva(m)}.`, 'bad');
          } else {
            toast(`Cambio en P${out}`, 'good');
          }
        }
      });
    }
  });
}

async function menuSheet() {
  const simple = m.modo === 'simple';
  const campo = getVistaLive() === 'campo';
  const a = await menuGrupos('Partido', [
    { titulo: 'Set', opciones: [
      { id: 'serve', icono: 'ball', texto: 'Cambiar quién saca', detalle: m.live.serving === 'local' ? 'Ahora sacamos nosotros' : 'Ahora saca el rival' },
      { id: 'endset', icono: 'flag', texto: 'Terminar el set ahora', detalle: `Set ${m.live.set}, ${m.live.score.l} – ${m.live.score.r}` }
    ] },
    { titulo: 'Cómo anotar', opciones: [
      { id: 'modo', icono: 'list', texto: `Pasar al modo ${simple ? 'complejo' : 'simple'}`, detalle: simple ? 'Se anotan todas las acciones' : 'Solo la acción que acaba el punto' },
      { id: 'vista', icono: 'court', texto: campo ? 'Ver a los jugadores en filas' : 'Ver a los jugadores en el campo' }
    ] },
    { titulo: 'Compartir', opciones: [
      { id: 'retransmision', icono: 'tv', texto: 'Retransmisión', detalle: 'Marcador en directo' },
      { id: 'export', icono: 'download', texto: 'Exportar partido', detalle: 'Archivo para la app del PC' }
    ] },
    { opciones: [{ id: 'home', icono: 'home', texto: 'Salir al inicio', detalle: 'El partido queda guardado' }] }
  ]);
  if (a === 'modo') {
    const nuevo = E.toggleModo(m);
    open = null;
    saveMatch(m);
    draw();
    toast(`Modo de registro: ${nuevo === 'simple' ? 'Simple' : 'Complejo'}`, 'good');
  }
  if (a === 'vista') cambiarVista();
  if (a === 'serve') { E.toggleServe(m); saveMatch(m); draw(); }
  if (a === 'retransmision') hojaRetransmision(m);
  if (a === 'home') go('home');
  if (a === 'endset' && await confirmDlg({ title: `Terminar el set ${m.live.set}`, msg: `Marcador ${m.live.score.l} – ${m.live.score.r}.`, ok: 'Terminar set' })) closeSet();
  if (a === 'export') {
    const name = `partido_${m.team}_vs_${m.rival}_${m.date}.json`.replace(/[^\w.-]+/g, '_');
    try { await saveFile(name, JSON.stringify(exportPayload(m), null, 2)); toast('Partido exportado', 'good'); } catch { toast('No se pudo exportar', 'bad'); }
  }
}

function cambiarVista() {
  setVistaLive(getVistaLive() === 'campo' ? 'filas' : 'campo');
  open = null;
  draw();
}

async function onClick(e) {
  if (suppress) { suppress = false; return; }
  const sc = e.target.closest('[data-score]');
  if (sc) {
    E.manualPoint(m, sc.dataset.score);
    return afterChange(`Punto para ${sc.dataset.score === 'local' ? m.team : m.rival}`, sc.dataset.score === 'local' ? 'good' : 'bad');
  }
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  const pid = t.closest('[data-pid]')?.dataset.pid;

  if (act === 'home') return go('home');
  if (act === 'vista') return cambiarVista();
  if (act === 'alcance') { alcanceStats = alcanceStats === 'set' ? 'partido' : 'set'; return draw(); }
  if (act === 'libero') return liberoSheet();
  if (act === 'skill') { open = { pid, skill: t.dataset.skill }; return draw(); }
  if (act === 'close') { open = null; return draw(); }
  if (act === 'res') {
    if (!open) return;
    const { skill } = open;
    const ev = E.recordSkill(m, pid, skill, t.dataset.res);
    open = null;
    const d = describeEvent(m, ev);
    return afterChange(`${esc(d.who)} · ${esc(d.what)}`, d.tone);
  }
  if (act === 'rival-point') { E.recordTeamEvent(m, 'rivalPoint'); return afterChange('Punto del rival', 'bad'); }
  if (act === 'rival-error') { E.recordTeamEvent(m, 'rivalError'); return afterChange('Error del rival · punto nuestro', 'good'); }
  if (act === 'team-error') return teamErrorSheet();
  if (act === 'timeout') return timeoutSheet();
  if (act === 'rot-fwd' || act === 'rot-back') { E.rotate(m, act === 'rot-fwd' ? 1 : -1); saveMatch(m); return draw(); }
  if (act === 'sub') return subSheet();
  if (act === 'sub-slot') return subSheet(Number(t.dataset.slot));
  if (act === 'report') return openReport(m);
  if (act === 'menu') return menuSheet();
  if (act === 'undo') {
    if (!E.undo(m)) return;
    open = null;
    saveMatch(m);
    if (m.status === 'lineup') return go('lineup', m.id);
    draw();
    toast('Acción deshecha');
  }
}

// Pulsación larga sobre el marcador: resta un punto (corrección).
function onDown(e) {
  const sc = e.target.closest('[data-score]');
  if (!sc) return;
  clearTimeout(lpTimer);
  lpTimer = setTimeout(() => {
    suppress = true;
    if (E.adjustScore(m, sc.dataset.score, -1)) { saveMatch(m); draw(); toast('Marcador corregido (-1)'); }
  }, 600);
}
function onUp() {
  clearTimeout(lpTimer);
  if (suppress) setTimeout(() => { suppress = false; }, 350);
}

register('live', (r, nav) => {
  root = r;
  m = getMatch(nav.id);
  open = null;
  E.asegurarConfigLibero(m);
  draw();
  retransmision.abrir(m.id);
  root.onclick = onClick;
  root.onpointerdown = onDown;
  root.onpointerup = onUp;
  root.onpointercancel = onUp;
  root.onpointerleave = onUp;
  const quitarRemoto = alRecibirRemoto((id) => {
    if (id === nav.id) {
      const nuevo = getMatch(nav.id);
      if (nuevo) { m = nuevo; draw(); }
    }
  });
  return () => { quitarRemoto(); soltarIndicador?.(); soltarIndicador = null; };
});
