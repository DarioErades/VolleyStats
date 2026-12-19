// Gráficas con Chart.js, con colores sacados del tema (claro u oscuro).
const activas = new Map();

const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
export const COLORES = () => ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6'].map(css);
export const color = (v) => css(v);

function base() {
  const texto = css('--text-2'); const borde = css('--border');
  return {
    responsive: true, maintainAspectRatio: false, animation: { duration: 300 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { labels: { color: texto, boxWidth: 10, boxHeight: 10, usePointStyle: true, font: { family: 'Inter', size: 12 } } },
      tooltip: { backgroundColor: css('--card-2'), borderColor: borde, borderWidth: 1, titleColor: css('--text'), bodyColor: texto, padding: 10, titleFont: { family: 'Inter', weight: '600' }, bodyFont: { family: 'JetBrains Mono', size: 12 } }
    },
    scales: {
      x: { ticks: { color: texto, font: { size: 11 } }, grid: { color: borde, display: false }, border: { color: borde } },
      y: { ticks: { color: texto, font: { size: 11 } }, grid: { color: borde }, border: { display: false } }
    }
  };
}

const fusionar = (a, b) => {
  const r = { ...a };
  Object.entries(b || {}).forEach(([k, v]) => { r[k] = v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' ? fusionar(a[k], v) : v; });
  return r;
};

export function grafica(id, config) {
  const lienzo = document.getElementById(id);
  if (!lienzo || !window.Chart) return null;
  activas.get(id)?.destroy();
  const sinEjes = ['doughnut', 'pie', 'radar', 'polarArea'].includes(config.type);
  let opciones = fusionar(base(), config.options || {});
  if (sinEjes) delete opciones.scales;
  if (config.type === 'radar') {
    opciones.scales = { r: { min: 0, max: 100, angleLines: { color: css('--border') }, grid: { color: css('--border') }, pointLabels: { color: css('--text-2'), font: { size: 11 } }, ticks: { display: false, stepSize: 25 } } };
    opciones = fusionar(opciones, config.options || {});
  }
  if (config.type === 'doughnut') opciones.plugins.legend.position = 'right';
  const g = new window.Chart(lienzo, { ...config, options: opciones });
  activas.set(id, g);
  return g;
}

export function destruirTodas() {
  activas.forEach((g) => g.destroy());
  activas.clear();
}

export const lienzo = (id, clase = '') => `<div class="grafica ${clase}"><canvas id="${id}"></canvas></div>`;

export const alfa = (c, a) => {
  if (c.startsWith('#') && c.length === 7) return `${c}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
  return c;
};

export function linea(etiqueta, datos, c, extra = {}) {
  return { label: etiqueta, data: datos, borderColor: c, backgroundColor: alfa(c, 0.15), pointRadius: 3, pointHoverRadius: 5, tension: 0.3, spanGaps: true, borderWidth: 2, ...extra };
}
