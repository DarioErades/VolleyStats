// Guía interactiva de códigos (DataVolley 4 y VolleyStats), mapa de zonas/subzonas/conos,
// probador de códigos en tiempo real y referencias de cursos oficiales.
import {
  obtenerCombinacionesDV, obtenerLlamadasDV, analizarPunto, etiquetaZona
} from './codigos-pista.js';
import { TIPOS_ACCION_PISTA, SUBTIPOS_PISTA } from './constants-pista.js';
import { escapeHtml } from './helpers.js';
import { getPrefs } from './theme.js';
import { icono } from './iconos.js';

function svgDiagramaZonasGuia() {
  const zonas = [
    [4, 3, 2, 'Red (0–3 m)'],
    [7, 8, 9, 'Centro (3–6 m)'],
    [5, 6, 1, 'Fondo (6–9 m)']
  ];
  const celdas = zonas.map((fila, f) => fila.slice(0, 3).map((z, c) => {
    const x = 16 + c * 76;
    const y = 24 + f * 72;
    return `
      <rect x="${x}" y="${y}" width="76" height="72" fill="${f === 0 ? 'rgba(59,130,246,0.16)' : f === 1 ? 'rgba(245,158,11,0.12)' : 'rgba(16,185,129,0.12)'}" stroke="#64748b" stroke-width="1.2"/>
      <line x1="${x + 38}" y1="${y}" x2="${x + 38}" y2="${y + 72}" stroke="rgba(148,163,184,0.25)" stroke-dasharray="2,2"/>
      <line x1="${x}" y1="${y + 36}" x2="${x + 76}" y2="${y + 36}" stroke="rgba(148,163,184,0.25)" stroke-dasharray="2,2"/>
      <text x="${x + 38}" y="${y + 42}" text-anchor="middle" fill="#f8fafc" font-size="18" font-weight="800" font-family="monospace">${z}</text>
      <text x="${x + 8}" y="${y + 13}" fill="#94a3b8" font-size="8.5" font-family="monospace">D</text>
      <text x="${x + 63}" y="${y + 13}" fill="#94a3b8" font-size="8.5" font-family="monospace">A</text>
      <text x="${x + 8}" y="${y + 67}" fill="#94a3b8" font-size="8.5" font-family="monospace">C</text>
      <text x="${x + 63}" y="${y + 67}" fill="#94a3b8" font-size="8.5" font-family="monospace">B</text>`;
  }).join('')).join('');

  const saques = [[5, 38], [7, 84], [6, 130], [9, 176], [1, 222]].map(([z, x]) => `
    <rect x="${x - 20}" y="246" width="40" height="22" rx="4" fill="#1e293b" stroke="#475569"/>
    <text x="${x}" y="261" text-anchor="middle" fill="#60a5fa" font-size="11" font-weight="700" font-family="monospace">S${z}</text>
  `).join('');

  return `
    <svg viewBox="0 0 260 278" style="width:100%;max-width:260px;height:auto;display:block;margin:0 auto">
      <rect x="4" y="4" width="252" height="270" rx="8" fill="#0f172a" stroke="#334155"/>
      <text x="130" y="17" text-anchor="middle" fill="#ef4444" font-size="10" font-weight="800">RED</text>
      <line x1="10" y1="24" x2="250" y2="24" stroke="#ef4444" stroke-width="3.5"/>
      ${celdas}
      <line x1="16" y1="96" x2="244" y2="96" stroke="#f8fafc" stroke-width="1.6" stroke-dasharray="4,3"/>
      ${saques}
    </svg>`;
}

function renderPestanaDV() {
  return `
    <div style="display:grid;gap:14px;font-size:13px;line-height:1.55">
      <div style="padding:12px 14px;border-radius:8px;background:rgba(59,130,246,0.1);border:1px solid rgba(59,130,246,0.3)">
        <strong>Estructura de un código DataVolley 4:</strong><br>
        <code style="font-size:13.5px">[Equipo: * | a][Dorsal][Fundamento | Combinación][Tempo][Evaluación][Origen][Destino][Subzona][Golpe]</code>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px">
        <div style="padding:12px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
          <strong>1. Prefijos de equipo y puntos</strong>
          <ul style="margin:6px 0 0 18px;padding:0">
            <li>Sin prefijo o <code>*</code> → <strong>Nuestro equipo</strong> (Local / Home), ej. <code>12SM1</code> o <code>*12SM1</code></li>
            <li><code>a</code> delante → <strong>Equipo rival</strong> (Away), ej. <code>a8R#</code>, <code>a4V5#</code></li>
            <li><code>.</code> (Compound code) → cambia al otro equipo y enlaza la acción correlacionada</li>
            <li><code>*p</code> o <code>p</code> → punto directo nuestro · <code>ap</code> → punto directo rival</li>
          </ul>
        </div>
        <div style="padding:12px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
          <strong>2. Fundamentos (Skills) e implícitos</strong>
          <ul style="margin:6px 0 0 18px;padding:0">
            <li><code>S</code> Saque · <code>R</code> Recepción · <code>E</code> Colocación (Set)</li>
            <li><code>A</code> Ataque · <code>B</code> Bloqueo · <code>D</code> Defensa (Dig) · <code>F</code> Freeball</li>
            <li><strong>Tras <code>S.</code></strong> la <code>R</code> es implícita: <code>12SM1.8#6B</code> = recibe rival #8</li>
            <li><strong>Tras <code>A.</code></strong> la <code>D</code> es implícita: <code>4V5+46.5+</code> = defiende rival #5</li>
            <li><strong>Sin letra</strong> tras dorsal = Ataque (<code>A</code>): <code>8R# 4+</code> o <code>4V5#</code></li>
          </ul>
        </div>
      </div>

      <div style="padding:12px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
        <strong>3. Símbolos de evaluación DataVolley 4 (válidos en todos los fundamentos)</strong>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:6px 14px;margin-top:8px">
          <div><code style="color:#10b981;font-weight:800">#</code> <strong>Doble positiva / Punto:</strong> Ace, ataque punto, bloqueo punto, recepción/defensa perfecta</div>
          <div><code style="color:#3b82f6;font-weight:800">+</code> <strong>Positiva:</strong> Saque que fuerza bola alta, recepción buena, ataque peligroso, soft-block</div>
          <div><code style="color:#06b6d4;font-weight:800">!</code> <strong>Exclamativa:</strong> Recepción a 3 m (sin primer tiempo o limitada), bloqueo reciclado, ataque tocado</div>
          <div><code style="color:#a78bfa;font-weight:800">-</code> <strong>Negativa:</strong> Saque fácil (rec. rival #/+), recepción mala (solo bola alta), ataque defendido fácil</div>
          <div><code style="color:#f59e0b;font-weight:800">/</code> <strong>Barra (/):</strong> Depende del fundamento: <code>S/</code> y <code>R/</code> vendida/overpass; <code>A/</code> bloqueado; <code>B/</code> falta de red</div>
          <div><code style="color:#ef4444;font-weight:800">=</code> <strong>Error directo:</strong> Fallo que cierra el punto para el rival (red, fuera, block-out <code>B=</code>)</div>
        </div>
      </div>

      <div style="padding:12px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
        <strong>4. Tempos, colocación con llamada y tipo de golpeo</strong><br>
        <span><strong>Saque / Recepción:</strong> <code>Q</code> Potente salto · <code>M</code> Flotante salto · <code>H</code> Flotante pie · <code>T</code> Topspin · <code>O</code> Otro</span><br>
        <span><strong>Juego / Ataque:</strong> <code>H</code> Alta · <code>M</code> Media · <code>Q</code> 1er tiempo · <code>T</code> Rápida/Shoot · <code>U</code> Súper · <code>N</code> Fast/Slide · <code>O</code> 2º toque/Otro</span><br>
        <span><strong>Colocación + zona + llamada + destino:</strong> <code>a18eh3bk1f</code> (colocador #18, alta, desde Z3B, llamada K1, destino Front) o sin colocador <code>3BK1F</code> (asigna el colocador automático).</span><br>
        <span><strong>Golpeo final en ataque (opcional al final):</strong> <code>H</code> Fuerte · <code>P</code> Colocado/Suave · <code>T</code> Finta/Tip (ej. <code>4V5#5AT</code>)</span>
      </div>

      <div style="padding:12px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
        <strong>5. Ejemplos reales de rallies completos en DataVolley 4</strong>
        <ul style="margin:6px 0 0 18px;padding:0">
          <li><code>77sq16a.12# a18eh3bk1f a23V54a7d.4D=</code> → Saque en salto #77 de Z1 a Z6A, rec. #12 perfecta, colocador rival #18 desde Z3B con llamada K1 a Front, ataque V5 de #23 desde Z4A a Z7D, error defensa #4.</li>
          <li><code>2S16A.6# 3BK1F a5V54A7D.9D=</code> → Mismo formato sin escribir el dorsal del colocador: <code>3BK1F</code> asigna automáticamente al colocador del equipo que recibe.</li>
          <li><code>12SM15.8- a4V6/.15B#</code> → Saque flotante salto de #12 de Z1 a Z5 (se deduce <code>S+</code>), mala recepción rival #8, ataque alto Z2 de rival #4 bloqueado (<code>A/</code>) por nuestro #15 (<code>B#</code>).</li>
        </ul>
      </div>
    </div>`;
}

function renderPestanaCombinaciones() {
  const prefs = getPrefs();
  const combinaciones = obtenerCombinacionesDV(prefs.combinacionesAtaqueDV);
  const llamadas = obtenerLlamadasDV(prefs.llamadasColocadorDV);
  const filasComb = Object.values(combinaciones).map((c) => `
    <tr style="border-bottom:1px solid rgba(148,163,184,0.14)">
      <td style="padding:5px 8px"><code><strong>${escapeHtml(c.codigo)}</strong></code></td>
      <td style="padding:5px 8px;text-align:left">${escapeHtml(c.label)}</td>
      <td style="padding:5px 8px">${escapeHtml(c.grupo || 'Otros')}</td>
      <td style="padding:5px 8px"><code>${escapeHtml(c.tempo)}</code></td>
      <td style="padding:5px 8px">${c.origen ? `Z${c.origen}${c.subzonaOrigen || ''}` : '—'}${c.zaguero ? ' (Zag.)' : ''}</td>
      <td style="padding:5px 8px"><code>4${escapeHtml(c.codigo)}#5A</code></td>
    </tr>`).join('');

  const filasCalls = Object.entries(llamadas).map(([k, desc]) => `
    <tr style="border-bottom:1px solid rgba(148,163,184,0.14)">
      <td style="padding:5px 8px"><code><strong>${escapeHtml(k)}</strong></code></td>
      <td style="padding:5px 8px;text-align:left">${escapeHtml(desc)}</td>
      <td style="padding:5px 8px"><code>3B${escapeHtml(k)}F</code> o <code>18EH3B${escapeHtml(k)}F</code></td>
    </tr>`).join('');

  return `
    <div style="display:grid;gap:16px;font-size:12.5px">
      <p style="margin:0;color:var(--text-secondary)">Al escribir una combinación detrás del dorsal (p. ej. <code>10V5#6B</code> o <code>a23V54a7d</code>), DataVolley asigna automáticamente la acción <strong>Ataque (A)</strong>, el <strong>tempo</strong> y la <strong>zona de origen</strong>. Puedes personalizar estas tablas en <strong>Ajustes → Llamadas del colocador y Combinaciones</strong>.</p>
      <div style="overflow-x:auto;max-height:280px">
        <table class="data-table" style="width:100%;text-align:center;border-collapse:collapse">
          <thead><tr style="background:rgba(255,255,255,0.05)"><th>Código</th><th style="text-align:left">Ataque</th><th>Grupo</th><th>Tempo</th><th>Origen auto.</th><th>Ejemplo</th></tr></thead>
          <tbody>${filasComb}</tbody>
        </table>
      </div>
      <div>
        <strong style="display:block;margin-bottom:6px">Llamadas del colocador (Setter Calls)</strong>
        <table class="data-table" style="width:100%;text-align:center;border-collapse:collapse">
          <thead><tr style="background:rgba(255,255,255,0.05)"><th>Llamada</th><th style="text-align:left">Significado táctico</th><th>Cómo escribirla</th></tr></thead>
          <tbody>${filasCalls}</tbody>
        </table>
      </div>
    </div>`;
}

function renderPestanaZonas() {
  return `
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px;align-items:center;font-size:13px;line-height:1.55">
      <div>${svgDiagramaZonasGuia()}</div>
      <div style="display:grid;gap:10px">
        <div>
          <strong>Las 9 zonas de pista de DataVolley 4</strong>
          <p style="margin:4px 0 0;color:var(--text-secondary)">DataVolley divide cada campo de 9×9 m en una cuadrícula 3×3 de cuadrados de 3×3 m: <strong>4-3-2</strong> junto a la red, <strong>7-8-9</strong> en la franja central (3 a 6 m) y <strong>5-6-1</strong> en el fondo (6 a 9 m). Detrás de la línea de saque se usan <strong>5, 7, 6, 9 y 1</strong>.</p>
        </div>
        <div>
          <strong>Subzonas (A, B, C, D)</strong>
          <p style="margin:4px 0 0;color:var(--text-secondary)">Cada zona se divide en 4 cuadrantes de 1,5×1,5 m mirando a la red: <code>D</code> (delante-izq), <code>A</code> (delante-der), <code>C</code> (fondo-izq) y <code>B</code> (fondo-der). Ej.: <code>8R#6D</code> = recepción clavada delante-izquierda de Z6.</p>
        </div>
        <div>
          <strong>Cómo escribir zonas y conos en los códigos</strong>
          <ul style="margin:4px 0 0 18px;padding:0;color:var(--text-secondary)">
            <li><strong>Dos dígitos + subzona opcional:</strong> <code>&lt;origen&gt;&lt;destino&gt;[A-D]</code> → <code>12SM#15B</code> o <code>9Ad#46A</code> (de Z4 a Z6A).</li>
            <li><strong>Compound saque-recepción:</strong> <code>12SM1.8#6B</code> (<code>1</code> es origen del saque y <code>6B</code> destino; ambos quedan <code>Z1→Z6B</code>).</li>
            <li><strong>Con una sola zona en ataque DataVolley (ej. <code>4AT5#</code>):</strong> la zona de salida se asigna automáticamente según el rol en pista: <strong>Receptor</strong> delantero/trasero <code>4/6</code> · <strong>Opuesto/Colocador</strong> delantero/trasero <code>2/1</code> · <strong>Central</strong> delantero/trasero <code>3/5</code>.</li>
            <li><strong>Con combinación DV4:</strong> como <code>V5</code> ya fija origen Z4, basta un dígito para destino: <code>4V5#5A</code> = <code>Z4→Z5A</code>.</li>
            <li><strong>Comodín <code>~</code>:</strong> <code>~5</code> = solo destino Z5; <code>4~</code> = solo origen Z4.</li>
            <li><strong>Conos de ataque (1–8):</strong> activa «Conos» en Ajustes o escribe <code>^1</code>…<code>^8</code> (ej. <code>4V5#^5</code> = diagonal larga).</li>
          </ul>
        </div>
      </div>
    </div>`;
}

function renderPestanaVSyModos() {
  const subs = Object.entries(SUBTIPOS_PISTA)
    .filter(([k]) => ['saque', 'recepcion', 'colocacion', 'ataque', 'bloqueo', 'defensa'].includes(k))
    .map(([k, lista]) => `<div><strong>${TIPOS_ACCION_PISTA[k]?.label}:</strong> ${lista.map((s) => `<code>${s.key}</code> ${escapeHtml(s.label)}`).join(' · ')}</div>`)
    .join('');

  return `
    <div style="display:grid;gap:14px;font-size:13px;line-height:1.55">
      <div style="padding:12px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
        <strong>Sistema VolleyStats (simplificado + zonas)</strong>
        <p style="margin:6px 0">Formato: <code>[*][Dorsal][Acción: S R C A B D F][subtipo][resultado][zonas]</code>. Aquí <code>*</code> marca al <strong>equipo rival</strong> y <code>C</code> es Colocación.</p>
        <div style="display:grid;gap:4px;font-size:12px;color:var(--text-secondary)">${subs}</div>
        <p style="margin:8px 0 0;font-size:12px;color:var(--text-secondary)">También admite zonas y subzonas igual que DataVolley: <code>24Sj1.*21R#5B</code>, <code>9Ad#45A</code> o <code>9A2#34</code>.</p>
      </div>

      <div style="padding:12px;border-radius:8px;background:rgba(16,185,129,0.08);border:1px solid rgba(16,185,129,0.3)">
        <strong>${icono('rayo')} Modo «Scout Avanzado» (por códigos, solo un equipo)</strong>
        <p style="margin:6px 0 0;color:var(--text-secondary)">Pensado para analizar con la velocidad de los códigos (DataVolley o VolleyStats) pero <strong>únicamente a nuestro equipo</strong>, sin tener que meter rotaciones ni dorsales del rival:</p>
        <ul style="margin:6px 0 0 18px;padding:0;color:var(--text-secondary)">
          <li><strong>En K1 (recibimos):</strong> empieza directamente por nuestra recepción, ej. <code>10R#6B 3EK1 4V5#5A</code>. El sistema detecta solo que sacaba el rival.</li>
          <li><strong>En K2 (sacamos):</strong> escribe nuestro saque y nuestras defensas/contraataques, ej. <code>12SM-15 8D+6 4V5#1</code>.</li>
          <li><strong>Si el rally termina por acción del rival:</strong> añade <code>p</code> / <code>*p</code> (error rival = punto nuestro) o <code>ap</code> en DataVolley / <code>*p</code> en VolleyStats (punto rival), o pulsa Intro y elige quién ganó con <code>L</code> / <code>R</code>.</li>
        </ul>
      </div>
    </div>`;
}

function renderPestanaProbador(sistemaInicial) {
  const ejInicial = sistemaInicial === 'datavolley' ? 'a4SQ1.8#6B 3EK1 10V5#5AT' : '24Sj1.*21R#5B *9Ad#46A';
  return `
    <div style="display:grid;gap:16px;font-size:13px">
      <div style="padding:14px;border-radius:8px;background:rgba(255,255,255,0.03);border:1px solid var(--border)">
        <strong>${icono('probador')} Probador interactivo de códigos en vivo</strong>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">
          <select id="guia-test-sistema" class="form-input" style="width:auto;padding:5px 10px">
            <option value="datavolley" ${sistemaInicial === 'datavolley' ? 'selected' : ''}>Sistema: DataVolley 4</option>
            <option value="volleystats" ${sistemaInicial !== 'datavolley' ? 'selected' : ''}>Sistema: VolleyStats</option>
          </select>
          <select id="guia-test-modo" class="form-input" style="width:auto;padding:5px 10px">
            <option value="complejo">Modo: Complejo (2 equipos)</option>
            <option value="avanzado">Modo: Avanzado (1 equipo)</option>
          </select>
          <button type="button" class="btn btn-sm btn-secondary guia-ejemplo" data-sis="datavolley" data-cod="77sq16a.12# a18eh3bk1f a23V54a7d.4D=">Ej. Completo DV4</button>
          <button type="button" class="btn btn-sm btn-secondary guia-ejemplo" data-sis="datavolley" data-cod="2S16A.6# 3BK1F a5V54A7D.9D=">Ej. Sin colocador DV4</button>
          <button type="button" class="btn btn-sm btn-secondary guia-ejemplo" data-sis="datavolley" data-cod="12SM15.8- a4V6/.15B#">Ej. Bloqueo DV4</button>
          <button type="button" class="btn btn-sm btn-secondary guia-ejemplo" data-sis="volleystats" data-cod="24Sj1.*21R#5B *9Ad#46A">Ej. Zonas VS</button>
        </div>
        <input id="guia-test-input" type="text" class="form-input" value="${escapeHtml(ejInicial)}" style="width:100%;font-family:monospace;font-size:15px" autocomplete="off" spellcheck="false">
        <div id="guia-test-salida" style="margin-top:10px;display:flex;flex-wrap:wrap;gap:6px;align-items:center"></div>
      </div>
    </div>`;
}

export function abrirGuiaCodigos(sistemaInicial = 'datavolley') {
  document.getElementById('modal-guia-codigos')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'modal-guia-codigos';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);display:flex;align-items:center;justify-content:center;z-index:10050;padding:16px';

  let pestana = sistemaInicial === 'volleystats' ? 'vs' : 'dv';
  const pestanas = [
    ['dv', `${icono('grafico')} DataVolley 4`],
    ['comb', `${icono('ataque')} Combinaciones y K`],
    ['zonas', `${icono('mapa')} Zonas y Mapas`],
    ['vs', `${icono('balon')} VolleyStats y 1 Equipo`],
    ['test', `${icono('probador')} Probador`]
  ];

  const actualizarProbador = () => {
    const inp = overlay.querySelector('#guia-test-input');
    const out = overlay.querySelector('#guia-test-salida');
    if (!inp || !out) return;
    const sistema = overlay.querySelector('#guia-test-sistema')?.value || 'datavolley';
    const modo = overlay.querySelector('#guia-test-modo')?.value || 'complejo';
    const prefs = getPrefs();
    const p = analizarPunto(inp.value, {}, {
      sistema, modo, colocadores: { local: 3, rival: 18 },
      llamadasColocador: prefs.llamadasColocadorDV || null,
      combinacionesAtaque: prefs.combinacionesAtaqueDV || null
    });
    if (!p.codigos.length) {
      out.innerHTML = '<span style="color:var(--text-muted)">Escribe un código arriba para ver cómo se interpreta…</span>';
      return;
    }
    const chips = p.codigos.map((c) => {
      if (!c.valido) return `<span style="padding:4px 8px;border-radius:6px;border:1px solid #ef4444;color:#ef4444;font-size:12px">${escapeHtml(c.texto)}: ${escapeHtml(c.error)}</span>`;
      if (c.punto) return `<span style="padding:4px 8px;border-radius:6px;background:rgba(16,185,129,0.18);border:1px solid #10b981;font-size:12px">Punto ${c.punto}</span>`;
      const z = etiquetaZona(c);
      const colorBorde = c.equipo === 'rival' ? '#ef4444' : '#3b82f6';
      return `<span style="padding:4px 9px;border-radius:6px;background:var(--bg-secondary,#1e293b);border:1px solid var(--border,#334155);border-left:4px solid ${colorBorde};font-size:12px;display:inline-flex;gap:6px;align-items:center">
        <strong>${c.equipo === 'rival' ? (sistema === 'datavolley' ? 'a' : '*') : '#'}${c.dorsal}</strong>
        <span>${TIPOS_ACCION_PISTA[c.tipo]?.label || c.tipo}${c.subtipo ? ' · ' + escapeHtml(c.subtipo) : ''}</span>
        ${z ? `<code style="color:#38bdf8">${escapeHtml(z)}</code>` : ''}
        <strong style="font-family:monospace">${c.resultado}${c.deducido ? ' (auto)' : ''}</strong>
      </span>`;
    }).join('');
    const resumen = `<span style="margin-left:auto;font-size:12px;color:var(--text-secondary)">${p.saque ? `Saque: <b>${p.saque}</b> · ` : ''}Ganador: <b>${p.ganador || 'en juego'}</b></span>`;
    out.innerHTML = chips + resumen;
  };

  const pintar = () => {
    const cuerpo = pestana === 'dv' ? renderPestanaDV()
      : pestana === 'comb' ? renderPestanaCombinaciones()
        : pestana === 'zonas' ? renderPestanaZonas()
          : pestana === 'vs' ? renderPestanaVSyModos()
            : renderPestanaProbador(sistemaInicial);

    overlay.innerHTML = `
      <div class="card" style="width:100%;max-width:880px;max-height:90vh;display:flex;flex-direction:column;background:var(--bg-card,#0f172a);border:1px solid var(--border,#334155);border-radius:12px;overflow:hidden;box-shadow:0 24px 50px rgba(0,0,0,0.6)">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid var(--border,#334155)">
          <h3 style="margin:0;font-size:17px">${icono('libro', 18)} Guía de Códigos, Zonas y Mapas (DataVolley 4 / VolleyStats)</h3>
          <button type="button" class="btn btn-sm btn-secondary" data-cerrar-guia aria-label="Cerrar">${icono('cerrar')}</button>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;padding:10px 18px;border-bottom:1px solid var(--border,#334155);background:rgba(255,255,255,0.02)">
          ${pestanas.map(([id, txt]) => `<button type="button" class="btn btn-sm ${pestana === id ? 'btn-primary' : 'btn-secondary'}" data-tab-guia="${id}">${txt}</button>`).join('')}
        </div>
        <div style="padding:18px;overflow-y:auto;flex:1 1 auto">${cuerpo}</div>
      </div>`;

    overlay.querySelector('[data-cerrar-guia]')?.addEventListener('click', cerrar);
    overlay.querySelectorAll('[data-tab-guia]').forEach((b) => {
      b.addEventListener('click', () => { pestana = b.dataset.tabGuia; pintar(); });
    });
    if (pestana === 'test') {
      overlay.querySelector('#guia-test-input')?.addEventListener('input', actualizarProbador);
      overlay.querySelector('#guia-test-sistema')?.addEventListener('change', actualizarProbador);
      overlay.querySelector('#guia-test-modo')?.addEventListener('change', actualizarProbador);
      overlay.querySelectorAll('.guia-ejemplo').forEach((btn) => {
        btn.addEventListener('click', () => {
          overlay.querySelector('#guia-test-sistema').value = btn.dataset.sis;
          overlay.querySelector('#guia-test-input').value = btn.dataset.cod;
          actualizarProbador();
        });
      });
      actualizarProbador();
    }
  };

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); }
  };
  function cerrar() {
    document.removeEventListener('keydown', onKey, true);
    overlay.remove();
  }

  overlay.addEventListener('click', (e) => { if (e.target === overlay) cerrar(); });
  document.addEventListener('keydown', onKey, true);
  pintar();
  document.body.appendChild(overlay);
}
