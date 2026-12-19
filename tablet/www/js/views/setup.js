import { register, go } from '../nav.js';
import { listTeams, getUltimoModo, setUltimoModo, getUltimoEquipoId, setUltimoEquipo, saveMatch } from '../store.js';
import { newMatch, uid, POS, POS_SHORT } from '../engine.js';
import { icon, esc, toast } from '../ui.js';

let draft;

const blank = () => ({ id: uid(), dorsal: '', dorsalOriginal: '', name: '', pos: 'OH', convocado: true, extra: true });

function elegirEquipo(team) {
  draft.teamId = team.id;
  draft.team = team.name;
  draft.roster = [...team.roster]
    .sort((a, b) => Number(a.dorsal) - Number(b.dorsal))
    .map((p) => ({
      ...p,
      id: uid(),
      dorsal: p.dorsal ?? '',
      dorsalOriginal: p.dorsal ?? '',
      convocado: true,
      extra: false
    }));
}

function initDraft() {
  draft = {
    teamId: '',
    team: '',
    rival: '',
    date: new Date().toISOString().slice(0, 10),
    bestOf: 5,
    modo: getUltimoModo(),
    roster: []
  };
  const teams = listTeams();
  const ultimo = teams.find((t) => t.id === getUltimoEquipoId()) || teams[0];
  if (ultimo) elegirEquipo(ultimo);
}

function dorsalesDuplicados() {
  const counts = {};
  draft.roster.forEach((p) => {
    if (!p.convocado) return;
    const d = String(p.dorsal).trim();
    if (d === '') return;
    const n = String(Number(d));
    counts[n] = (counts[n] || 0) + 1;
  });
  return new Set(Object.entries(counts).filter(([, c]) => c > 1).map(([k]) => k));
}

function convocadoCard(p, dups) {
  const dStr = String(p.dorsal).trim();
  const isDup = p.convocado && dStr !== '' && dups.has(String(Number(dStr)));
  const isChanged = !p.extra && String(p.dorsalOriginal) !== '' && dStr !== String(p.dorsalOriginal);
  const isLib = p.pos === 'L';

  return `<div class="conv-card ${p.convocado ? 'on' : 'off'} ${isLib ? 'is-lib' : ''} ${isDup ? 'has-dup' : ''}" data-id="${p.id}">
    <button type="button" class="conv-check" data-act="toggle" aria-pressed="${p.convocado}" aria-label="${p.convocado ? 'Quitar de convocados' : 'Convocar'}">
      ${p.convocado ? icon('check', 16) : ''}
    </button>
    <div class="conv-num-wrap">
      <input class="conv-dorsal num ${isDup ? 'dup' : ''}" data-f="dorsal" type="number" inputmode="numeric" min="0" max="99" placeholder="Nº" value="${esc(p.dorsal)}" aria-label="Dorsal">
      <span class="conv-orig" data-orig>${isChanged ? `antes #${esc(p.dorsalOriginal)}` : ''}</span>
    </div>
    <div class="conv-info" ${p.extra ? '' : 'data-act="toggle"'}>
      ${p.extra
        ? `<input class="input conv-name-in" data-f="name" placeholder="Nombre del jugador invitado" value="${esc(p.name)}">`
        : `<div class="conv-name">${esc(p.name || 'Sin nombre')}</div>
           <div class="conv-meta">
             <span class="pos-badge ${isLib ? 'lib' : ''}">${POS_SHORT[p.pos] || p.pos}</span>
             <span class="conv-state">${p.convocado ? 'Convocado' : 'No convocado'}</span>
           </div>`}
    </div>
    <select class="conv-pos" data-f="pos" aria-label="Posición">
      ${Object.entries(POS).map(([k, v]) => `<option value="${k}" ${p.pos === k ? 'selected' : ''}>${v}</option>`).join('')}
    </select>
    ${p.extra ? `<button type="button" class="icon-btn sm" data-act="rm" aria-label="Quitar">${icon('trash', 18)}</button>` : ''}
  </div>`;
}

function syncConvocatoriaUI(root) {
  const total = draft.roster.length;
  const activos = draft.roster.filter((p) => p.convocado);
  const validos = activos.filter((p) => String(p.dorsal).trim() !== '');
  const dups = dorsalesDuplicados();

  const badge = root.querySelector('#conv-count');
  if (badge) {
    badge.textContent = `${activos.length} / ${total} convocados`;
    badge.className = `pill ${validos.length >= 6 && dups.size === 0 ? 'good' : 'warn'}`;
  }

  const warn = root.querySelector('#conv-warn');
  if (warn) {
    if (dups.size > 0) {
      warn.textContent = `Dorsal repetido entre convocados: #${[...dups].join(', #')}`;
      warn.style.display = '';
    } else if (validos.length < 6) {
      warn.textContent = `Faltan ${6 - validos.length} jugador${6 - validos.length === 1 ? '' : 'es'} convocado${6 - validos.length === 1 ? '' : 's'} con dorsal (mín. 6).`;
      warn.style.display = '';
    } else {
      warn.style.display = 'none';
    }
  }

  draft.roster.forEach((p) => {
    const card = root.querySelector(`.conv-card[data-id="${p.id}"]`);
    if (!card) return;
    const dStr = String(p.dorsal).trim();
    const isDup = p.convocado && dStr !== '' && dups.has(String(Number(dStr)));
    const isChanged = !p.extra && String(p.dorsalOriginal) !== '' && dStr !== String(p.dorsalOriginal);
    card.classList.toggle('has-dup', isDup);
    card.classList.toggle('is-lib', p.pos === 'L');
    const inp = card.querySelector('.conv-dorsal');
    if (inp) inp.classList.toggle('dup', isDup);
    const orig = card.querySelector('[data-orig]');
    if (orig) orig.textContent = isChanged ? `antes #${p.dorsalOriginal}` : '';
    const posBadge = card.querySelector('.pos-badge');
    if (posBadge) {
      posBadge.textContent = POS_SHORT[p.pos] || p.pos;
      posBadge.classList.toggle('lib', p.pos === 'L');
    }
  });
}

function mount(root) {
  if (!draft) initDraft();
  const teams = listTeams();
  const dups = dorsalesDuplicados();
  const activos = draft.roster.filter((p) => p.convocado).length;

  root.innerHTML = `<div class="screen">
    <div class="screen-head">
      <button class="icon-btn" data-act="back" aria-label="Volver">${icon('back')}</button>
      <div>
        <h1>Nuevo partido</h1>
        <div class="muted" style="font-size:13px">Configura el encuentro, marca convocados y ajusta dorsales</div>
      </div>
      <span class="spacer"></span>
      <button class="btn primary big" data-act="create">Elegir alineación ${icon('back', 20).replace('<svg', '<svg style="transform:scaleX(-1)"')}</button>
    </div>
    <div class="screen-body setup-body">
      <div class="card setup-card">
        <div class="setup-team-row">
          <div class="field" style="flex:1;min-width:220px">
            <label>Mi equipo</label>
            ${teams.length
              ? `<div class="seg wrap" id="f-team-pick">${teams.map((t) => `<button type="button" data-team="${t.id}" class="${draft.teamId === t.id ? 'on' : ''}">${esc(t.name)}</button>`).join('')}</div>`
              : `<p class="muted" style="margin:4px 0 0">Todavía no tienes equipos guardados.</p>`}
          </div>
          <button type="button" class="btn" data-act="equipos">${icon('users', 18)} ${teams.length ? 'Gestionar equipos' : 'Crear equipo'}</button>
        </div>

        <div class="form-grid" style="margin-top:16px;margin-bottom:0">
          <div class="field"><label>Rival</label><input class="input" id="f-rival" placeholder="Nombre del rival" value="${esc(draft.rival)}"></div>
          <div class="field"><label>Fecha</label><input class="input" id="f-date" type="date" value="${draft.date}"></div>
          <div class="field"><label>Formato</label>
            <div class="seg full-seg" id="f-best"><button type="button" data-best="3" class="${draft.bestOf === 3 ? 'on' : ''}">Mejor de 3</button><button type="button" data-best="5" class="${draft.bestOf === 5 ? 'on' : ''}">Mejor de 5</button></div>
          </div>
          <div class="field">
            <label>Modo de registro</label>
            <div class="seg full-seg" id="f-modo"><button type="button" data-modo="complejo" class="${draft.modo === 'complejo' ? 'on' : ''}">Complejo</button><button type="button" data-modo="simple" class="${draft.modo === 'simple' ? 'on' : ''}">Simple</button></div>
          </div>
        </div>
        <p class="mode-hint muted">
          ${draft.modo === 'simple'
            ? 'Modo simple: solo anotas la acción que termina cada punto (Acierto o Fallo). Más rápido y directo.'
            : 'Modo complejo: cada acción con su valoración (Punto, Positiva, Negativa, Pobre, Bloqueado, Error…), igual que en PC.'}
        </p>
      </div>

      <div class="conv-head">
        <div class="section-title" style="margin:0">${icon('users', 18)} Convocatoria y dorsales</div>
        <span id="conv-count" class="pill ${activos >= 6 && dups.size === 0 ? 'good' : 'warn'}">${activos} / ${draft.roster.length} convocados</span>
        <span class="spacer"></span>
        <button type="button" class="btn sm" data-act="sel-all">Todos</button>
        <button type="button" class="btn sm" data-act="sel-none">Ninguno</button>
        <button type="button" class="btn sm" data-act="add">${icon('plus', 16)} Invitado</button>
      </div>
      <p class="muted" style="margin:0 0 10px;font-size:13px">Toca un jugador para marcarlo o desmarcarlo como convocado y edita su dorsal si juega con otro número hoy. No modifica el equipo guardado.</p>
      <div id="conv-warn" class="conv-warn" style="display:none"></div>

      <div class="conv-grid" id="roster">
        ${draft.roster.length
          ? draft.roster.map((p) => convocadoCard(p, dups)).join('')
          : '<div class="card" style="padding:20px;text-align:center;grid-column:1/-1"><span class="muted">Selecciona un equipo o añade jugadores invitados para empezar.</span></div>'}
      </div>
    </div>
  </div>`;

  syncConvocatoriaUI(root);

  root.oninput = (e) => {
    const t = e.target;
    if (t.id === 'f-rival') draft.rival = t.value;
    else if (t.id === 'f-date') draft.date = t.value;
    else if (t.dataset.f) {
      const card = t.closest('[data-id]');
      const p = draft.roster.find((x) => x.id === card?.dataset.id);
      if (p) {
        p[t.dataset.f] = t.value;
        syncConvocatoriaUI(root);
      }
    }
  };
  root.onchange = root.oninput;

  root.onclick = (e) => {
    const b = e.target.closest('[data-best]');
    if (b) { draft.bestOf = Number(b.dataset.best); return mount(root); }
    const mo = e.target.closest('[data-modo]');
    if (mo) { draft.modo = mo.dataset.modo; return mount(root); }
    const eq = e.target.closest('[data-team]');
    if (eq) { elegirEquipo(teams.find((x) => x.id === eq.dataset.team)); return mount(root); }
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;
    if (act === 'back') { draft = null; return go('home'); }
    if (act === 'equipos') return go('equipos', 'setup');
    if (act === 'sel-all') {
      draft.roster.forEach((p) => { p.convocado = true; });
      return mount(root);
    }
    if (act === 'sel-none') {
      draft.roster.forEach((p) => { p.convocado = false; });
      return mount(root);
    }
    if (act === 'toggle') {
      const card = t.closest('[data-id]');
      const p = draft.roster.find((x) => x.id === card?.dataset.id);
      if (p) {
        p.convocado = !p.convocado;
        return mount(root);
      }
    }
    if (act === 'add') {
      draft.roster.push(blank());
      mount(root);
      root.querySelector('.screen-body').scrollTo(0, 99999);
      return;
    }
    if (act === 'rm') {
      draft.roster = draft.roster.filter((x) => x.id !== t.closest('[data-id]').dataset.id);
      return mount(root);
    }
    if (act === 'create') crear();
  };
}

function crear() {
  if (!draft.teamId) return toast('Elige o crea un equipo primero', 'bad');
  const convocados = draft.roster.filter((p) => p.convocado);
  const sinDorsal = convocados.filter((p) => String(p.dorsal).trim() === '');
  if (sinDorsal.length) return toast('Todos los convocados deben tener dorsal', 'bad');
  const roster = convocados.map((p) => ({
    id: p.id,
    dorsal: Number(p.dorsal),
    name: p.name.trim(),
    pos: p.pos
  }));
  const dorsales = roster.map((p) => p.dorsal);
  if (roster.length < 6) return toast('Marca al menos 6 jugadores convocados', 'bad');
  if (new Set(dorsales).size !== dorsales.length) return toast('Hay dorsales repetidos entre los convocados', 'bad');
  if (!roster.some((p) => p.pos !== 'L')) return toast('Falta algún jugador de campo', 'bad');
  const m = newMatch({
    team: draft.team.trim(),
    teamId: draft.teamId,
    rival: draft.rival.trim(),
    date: draft.date,
    bestOf: draft.bestOf,
    modo: draft.modo,
    roster
  });
  setUltimoEquipo(draft.teamId);
  setUltimoModo(m.modo);
  saveMatch(m);
  draft = null;
  go('lineup', m.id);
}

register('setup', (root, nav) => { if (nav.id !== 'volver') draft = null; mount(root); });
