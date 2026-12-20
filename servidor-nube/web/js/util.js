// Utilidades de presentación compartidas por las vistas.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const pct = (a, b) => (b ? (a / b) * 100 : null);
export const fPct = (v, dec = 0) => (v == null || Number.isNaN(v) ? '–' : `${v.toFixed(dec)}%`);
export const fNum = (v, dec = 0) => (v == null || Number.isNaN(v) ? '–' : Number(v).toFixed(dec));
export const fSigno = (v) => (v == null ? '–' : v > 0 ? `+${v}` : String(v));

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function fFecha(f, corta = false) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(f || '');
  if (!m) return f || '–';
  return corta ? `${Number(m[3])} ${MESES[Number(m[2]) - 1]}` : `${Number(m[3])} ${MESES[Number(m[2]) - 1]} ${m[1]}`;
}

export function toast(msg, tipo = '') {
  const t = document.createElement('div');
  t.className = `toast ${tipo}`;
  t.textContent = msg;
  document.getElementById('toasts').appendChild(t);
  setTimeout(() => t.remove(), 4200);
}

export const cargando = () => '<div class="cargando-pantalla"><div class="spinner"></div></div>';

export function kpi(etq, val, sub = '', { barra = null, destacado = false, clase = '' } = {}) {
  return `<div class="kpi ${destacado ? 'destacado' : ''}">
    <div class="etq">${esc(etq)}</div>
    <div class="val ${clase}">${val}</div>
    ${sub ? `<div class="sub">${sub}</div>` : ''}
    ${barra != null ? `<div class="barra" style="width:${Math.max(0, Math.min(100, barra))}%"></div>` : ''}
  </div>`;
}

// Fondo de color según lo bueno que es un porcentaje dentro de un rango [malo, bueno].
export function calor(v, malo, bueno, texto = fPct(v)) {
  if (v == null) return '<span class="muted">–</span>';
  const t = Math.max(0, Math.min(1, (v - malo) / (bueno - malo)));
  const color = t >= 0.5 ? 'var(--ok)' : 'var(--bad)';
  const fuerza = Math.round(Math.abs(t - 0.5) * 2 * 32);
  return `<span class="celda-calor" style="background:color-mix(in srgb, ${color} ${fuerza}%, transparent)">${texto}</span>`;
}

export const nombreJugador = (j) => [j?.nombre, j?.apellidos].filter(Boolean).join(' ').trim();
export const jugadorHtml = (dorsal, nombre) => `<span class="jug-nombre"><span class="dorsal">${esc(dorsal)}</span>${esc(nombre || `Jugador ${dorsal}`)}</span>`;

// Tabla con columnas ordenables. columnas: [{ k, t, f?(fila) => html, v?(fila) => valor para ordenar, clase, grupo }]
export function tabla({ columnas, filas, id = '', pie = null, clicFila = null, ordenInicial = null, grupos = null }) {
  const tid = id || `t${Math.random().toString(36).slice(2, 8)}`;
  const ordenar = (orden) => {
    const datos = [...filas];
    if (!orden) return datos;
    const c = columnas[orden.i];
    const val = c.v || ((f) => f[c.k]);
    return datos.sort((a, b) => {
      const x = val(a); const y = val(b);
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(y, 'es') : x - y) * (orden.dir === 'asc' ? 1 : -1);
    });
  };
  const cuerpo = (datos) => datos.map((f, i) => `<tr class="${clicFila ? 'clic' : ''}" data-i="${filas.indexOf(f)}">${columnas.map((c) => `<td class="${c.clase || ''}">${c.f ? c.f(f, i) : esc(f[c.k] ?? '–')}</td>`).join('')}</tr>`).join('')
    || `<tr><td colspan="${columnas.length}" class="txt muted" style="text-align:center;padding:20px">Sin datos</td></tr>`;
  const html = `<div class="tabla-env"><table class="tabla" id="${tid}">
    <thead>
      ${grupos ? `<tr class="grupo">${grupos.map((g) => `<th colspan="${g.n}" class="${g.t ? 'sep' : ''}">${esc(g.t || '')}</th>`).join('')}</tr>` : ''}
      <tr>${columnas.map((c, i) => `<th data-ord="${i}" class="${c.clase || ''}" title="${esc(c.ayuda || '')}">${esc(c.t)}</th>`).join('')}</tr>
    </thead>
    <tbody>${cuerpo(ordenar(ordenInicial))}</tbody>
    ${pie ? `<tfoot><tr>${columnas.map((c) => `<td class="${c.clase || ''}">${pie[c.k] ?? ''}</td>`).join('')}</tr></tfoot>` : ''}
  </table></div>`;
  const montar = () => {
    const t = document.getElementById(tid);
    if (!t) return;
    let orden = ordenInicial ? { ...ordenInicial } : null;
    const pintar = () => {
      t.querySelector('tbody').innerHTML = cuerpo(ordenar(orden));
      t.querySelectorAll('thead th[data-ord]').forEach((th) => {
        th.classList.toggle('ord-asc', orden?.i === Number(th.dataset.ord) && orden.dir === 'asc');
        th.classList.toggle('ord-desc', orden?.i === Number(th.dataset.ord) && orden.dir === 'desc');
      });
    };
    t.querySelectorAll('thead th[data-ord]').forEach((th) => th.addEventListener('click', () => {
      const i = Number(th.dataset.ord);
      orden = orden?.i === i ? { i, dir: orden.dir === 'desc' ? 'asc' : 'desc' } : { i, dir: i === 0 ? 'asc' : 'desc' };
      pintar();
    }));
    if (clicFila) t.querySelector('tbody').addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-i]');
      if (tr) clicFila(filas[Number(tr.dataset.i)]);
    });
    pintar();
  };
  return { html, montar };
}

export function vacio(titulo, texto, accion = '') {
  return `<div class="vacio"><h2>${esc(titulo)}</h2><p>${texto}</p>${accion}</div>`;
}

// Barra apilada con la distribución de códigos (#, +, !, -, /, =).
export const COLORES_CODIGO = { '#': '#22c55e', '+': '#86efac', '!': '#facc15', '-': '#fb923c', '/': '#f87171', '=': '#ef4444' };
export function barraCodigos(cuenta, total) {
  if (!total) return '<div class="barra-apilada"></div>';
  return `<div class="barra-apilada">${['#', '+', '!', '-', '/', '='].map((c) => {
    const n = cuenta[c] || 0;
    if (!n) return '';
    const p = (n / total) * 100;
    return `<span style="width:${p}%;background:${COLORES_CODIGO[c]}" title="${c}: ${n} (${p.toFixed(0)}%)">${p >= 8 ? c : ''}</span>`;
  }).join('')}</div>`;
}

export function descargarCsv(nombre, cabeceras, filas) {
  const escCsv = (v) => {
    const s = String(v ?? '');
    return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lineas = [cabeceras.map(escCsv).join(';'), ...filas.map((f) => f.map(escCsv).join(';'))];
  const blob = new Blob([`\uFEFF${lineas.join('\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function formatoTiempo(seg) {
  const s = Math.max(0, Math.floor(Number(seg) || 0));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function urlVideoEnSegundo(url, seg) {
  if (!url || !/^https?:\/\//i.test(url)) return '';
  const t = Math.max(0, Math.floor((Number(seg) || 0) - 2));
  if (!t) return url;
  try {
    const u = new URL(url);
    if (/youtube\.com|youtu\.be/i.test(u.hostname)) {
      u.searchParams.set('t', `${t}s`);
      return u.toString();
    }
    return url;
  } catch {
    return url;
  }
}
