import { register, go } from '../nav.js';
import { listMatches, deleteMatch, saveMatch, saveTeam, setUltimoEquipo } from '../store.js';
import { icon, esc, fmtDate, confirmDlg, menuGrupos, toast, saveFile } from '../ui.js';
import { matchResult } from '../engine.js';
import { exportPayload, setScores } from '../stats.js';
import { openReport } from './report.js';
import { uid } from '../engine.js';

function card(m) {
  const done = m.status === 'done';
  const sets = setScores(m).filter((s) => s.done);
  const setPills = sets.length
    ? `<div class="set-pills">${sets.map((s) => `<span class="set-pill num ${s.l > s.r ? 'won' : 'lost'}">${s.l}–${s.r}</span>`).join('')}</div>`
    : '<span class="muted" style="font-size:13px">Sin sets cerrados</span>';
  return `<article class="card match-card" data-id="${m.id}">
    <div class="row">
      <span class="pill ${done ? 'good' : 'warn'}">${done ? 'Terminado' : 'En juego'}</span>
      <span class="pill">${m.modo === 'simple' ? 'Simple' : 'Complejo'}</span>
      <span class="muted" style="font-size:12.5px">${fmtDate(m.date)} · Bo${m.bestOf}</span>
      <span class="spacer"></span>
      <button class="icon-btn sm" data-act="mas" aria-label="Más opciones">${icon('dots', 18)}</button>
    </div>
    <div class="vs">${esc(m.team)} <span class="muted" style="font-weight:600">vs</span> ${esc(m.rival)}</div>
    <div class="row">
      <div class="res num">${matchResult(m)}</div>
      <div style="flex:1;min-width:0">${setPills}</div>
    </div>
    <div class="row">
      ${done
        ? `<button class="btn primary" data-act="report" style="flex:1">${icon('chart', 20)} Informe</button>`
        : `<button class="btn primary" data-act="resume" style="flex:1">${icon('play', 20)} Continuar</button>
           <button class="btn" data-act="report">${icon('chart', 20)} Informe</button>`}
    </div>
  </article>`;
}

function mount(root) {
  const matches = listMatches();
  root.innerHTML = `<div class="screen">
    <div class="hero">
      <div class="logo">${icon('ball', 28)}</div>
      <div><h1>VolleyStats <span class="muted" style="font-weight:600">Tablet</span></h1><p>Estadísticas de partido en tiempo real</p></div>
      <span class="spacer"></span>
      <nav class="hero-nav">
        <button class="btn" data-act="equipos">${icon('users', 20)} Equipos</button>
        <label class="btn" style="cursor:pointer">${icon('upload', 20)} Importar<input type="file" id="imp" accept=".json,application/json" hidden></label>
        <button class="btn" data-act="ajustes">${icon('settings', 20)} Ajustes</button>
      </nav>
      <button class="btn primary big" data-act="new">${icon('plus', 22)} Nuevo partido</button>
    </div>
    <div class="screen-body">
      ${matches.length
        ? `<div class="section-title">Partidos <span class="pill">${matches.length}</span></div><div class="match-grid">${matches.map(card).join('')}</div>`
        : `<div class="empty"><div class="logo">${icon('ball', 44)}</div><h2 style="color:var(--text);margin:0 0 6px">Todavía no hay partidos</h2><p>Crea tu primer partido, marca convocados, elige la alineación y empieza a apuntar. Se guarda en la tablet y, si la vinculas en Ajustes → Nube, también en la nube.</p></div>`}
    </div>
  </div>`;

  root.onclick = async (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const id = t.closest('[data-id]')?.dataset.id;
    let act = t.dataset.act;
    const m = matches.find((x) => x.id === id);
    if (t.dataset.act === 'new') return go('setup');
    if (t.dataset.act === 'ajustes') return go('ajustes');
    if (t.dataset.act === 'equipos') return go('equipos');
    if (!m) return;
    if (t.dataset.act === 'resume') return go(m.status === 'lineup' ? 'lineup' : 'live', m.id);
    if (t.dataset.act === 'report') return openReport(m);
    if (act === 'mas') {
      act = await menuGrupos(`${esc(m.team)} vs ${esc(m.rival)}`, [
        { opciones: [
          { id: 'report', icono: 'chart', texto: 'Ver informe' },
          { id: 'export', icono: 'download', texto: 'Exportar partido', detalle: 'Archivo para la app del PC' }
        ] },
        { opciones: [{ id: 'del', icono: 'trash', texto: 'Borrar partido', clase: 'peligro' }] }
      ]);
      if (act === 'report') return openReport(m);
    }
    if (act === 'export') {
      const name = `partido_${m.team}_vs_${m.rival}_${m.date}.json`.replace(/[^\w.-]+/g, '_');
      try { await saveFile(name, JSON.stringify(exportPayload(m), null, 2)); toast('Partido exportado', 'good'); } catch (err) { toast('No se pudo exportar', 'bad'); }
    }
    if (act === 'del' && await confirmDlg({ title: 'Borrar partido', msg: `Se borrará ${esc(m.team)} vs ${esc(m.rival)} y todas sus estadísticas.`, ok: 'Borrar', danger: true })) {
      deleteMatch(m.id);
      mount(root);
    }
  };

  root.querySelector('#imp')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.format === 'volleystats-roster' && Array.isArray(data.roster)) {
        const nombre = data.team || 'Equipo importado';
        const t = saveTeam({ id: data.teamUid, name: nombre, roster: data.roster });
        setUltimoEquipo(t.id);
        toast(`Equipo ${esc(nombre)} importado`, 'good');
        go('setup');
        return;
      }
      if (data.format === 'volleystats-tablet-bulk') {
        let nEq = 0; let nPart = 0;
        (data.equipos || []).forEach((eq) => {
          saveTeam({ id: eq.uid || uid(), name: eq.nombre || 'Equipo', roster: (eq.roster || []).map((j) => ({ id: uid(), dorsal: String(j.dorsal), name: j.nombre || '', pos: j.pos || 'OH' })) });
          nEq++;
        });
        (data.partidos || []).forEach((p) => {
          if (p.tabletMatch) {
            const id = p.tabletMatch.id || p.partido?.origen_uid || uid();
            saveMatch({ ...p.tabletMatch, id, undo: [] });
            nPart++;
          }
        });
        toast(`Importados ${nEq} equipo(s) y ${nPart} partido(s)`, 'good');
        mount(root);
        return;
      }
      if (!data.tabletMatch) throw new Error('formato');
      const id = data.tabletMatch.id || uid();
      const m = { ...data.tabletMatch, id, createdAt: data.tabletMatch.createdAt || Date.now(), undo: [] };
      saveMatch(m);
      toast('Partido importado', 'good');
      mount(root);
    } catch (err) {
      toast('Ese archivo no es de VolleyStats Tablet (ni un partido ni una plantilla)', 'bad');
    }
  });
}

register('home', mount);
