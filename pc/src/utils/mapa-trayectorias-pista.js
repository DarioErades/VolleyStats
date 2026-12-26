import { escapeHtml } from './helpers.js';
import { etiquetaVelocidadColocacion } from './ia-pista-geometria.js';
import { icono } from './iconos.js';

const COLOR_VEL = {
  rapida: '#10b981',
  media: '#38bdf8',
  alta: '#f59e0b'
};

function parsearPuntos(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function filtrarTrayectoriasColocacion(acciones, filtros = {}) {
  const lista = Array.isArray(acciones) ? acciones : [];
  return lista.filter((a) => {
    if (a.tipo_accion !== 'ataque' || a.equipo === 'rival') return false;
    const pts = parsearPuntos(a.trayectoria_colocacion);
    if (pts.length < 2 && !(Number(a.tiempo_vuelo) > 0)) return false;
    if (filtros.set && Number(a.set_numero) !== Number(filtros.set)) return false;
    if (filtros.velocidad && a.velocidad_colocacion !== filtros.velocidad) return false;
    if (filtros.rotacion && Number(a.rotacion) !== Number(filtros.rotacion)) return false;
    if (filtros.dorsal && Number(a.dorsal) !== Number(filtros.dorsal)) return false;
    if (filtros.zonaOrigen && Number(a.zona_origen) !== Number(filtros.zonaOrigen)) return false;
    return true;
  });
}

export function montarMapaTrayectoriasColocacion(container, acciones, roster = []) {
  if (!container) return;
  const conDatos = filtrarTrayectoriasColocacion(acciones, {});
  if (!conDatos.length) {
    container.innerHTML = `<p class="report-stat-sublabel">Aún no hay trayectorias de colocación analizadas en este partido. Puedes medirlas desde la pantalla <strong>${icono('ia')} IA → ${icono('trayectorias')} Colocación</strong>.</p>`;
    return;
  }

  const sets = [...new Set(conDatos.map((a) => Number(a.set_numero)).filter(Boolean))].sort((a, b) => a - b);
  const dorsales = [...new Set(conDatos.map((a) => Number(a.dorsal)).filter(Boolean))].sort((a, b) => a - b);
  const zonas = [...new Set(conDatos.map((a) => Number(a.zona_origen)).filter((z) => z >= 1 && z <= 9))].sort((a, b) => a - b);
  const nombrePorDorsal = new Map((roster || []).map((j) => [Number(j.dorsal), j.nombre || '']));

  const estado = { set: '', velocidad: '', rotacion: '', dorsal: '', zonaOrigen: '' };

  function render() {
    const filtradas = filtrarTrayectoriasColocacion(acciones, estado);
    const total = filtradas.length;
    const nRap = filtradas.filter((a) => a.velocidad_colocacion === 'rapida').length;
    const nMed = filtradas.filter((a) => a.velocidad_colocacion === 'media').length;
    const nAlt = filtradas.filter((a) => a.velocidad_colocacion === 'alta').length;
    const vuelos = filtradas.map((a) => Number(a.tiempo_vuelo) || 0).filter((v) => v > 0);
    const mediaVuelo = vuelos.length ? (vuelos.reduce((x, y) => x + y, 0) / vuelos.length).toFixed(2) : '—';
    const pct = (n) => (total ? `${Math.round((n / total) * 100)}%` : '0%');

    const arcosSvg = filtradas.map((a) => {
      const pts = parsearPuntos(a.trayectoria_colocacion);
      if (pts.length < 2) return '';
      const color = COLOR_VEL[a.velocidad_colocacion] || '#94a3b8';
      const coords = pts.map((p) => `${(p.u * 1000).toFixed(1)},${(p.v * 562).toFixed(1)}`).join(' ');
      const ini = pts[0];
      const fin = pts[pts.length - 1];
      const tip = `#${a.dorsal} · S${a.set_numero} R${a.rotacion || '?'} · ${Number(a.tiempo_vuelo || 0).toFixed(2)}s (${etiquetaVelocidadColocacion(a.velocidad_colocacion)})`;
      return `
        <g>
          <title>${escapeHtml(tip)}</title>
          <polyline points="${coords}" fill="none" stroke="${color}" stroke-width="3.2" stroke-opacity="0.72" stroke-linecap="round" stroke-linejoin="round" />
          <circle cx="${(ini.u * 1000).toFixed(1)}" cy="${(ini.v * 562).toFixed(1)}" r="4.5" fill="${color}" fill-opacity="0.85" />
          <circle cx="${(fin.u * 1000).toFixed(1)}" cy="${(fin.v * 562).toFixed(1)}" r="6" fill="none" stroke="${color}" stroke-width="2.5" />
        </g>`;
    }).join('');

    container.innerHTML = `
      <div class="tray-col-filtros">
        <select data-tf="set" class="form-input" style="width:auto;padding:4px 8px;font-size:12px;">
          <option value="">Todos los sets</option>
          ${sets.map((s) => `<option value="${s}" ${String(estado.set) === String(s) ? 'selected' : ''}>Set ${s}</option>`).join('')}
        </select>
        <select data-tf="velocidad" class="form-input" style="width:auto;padding:4px 8px;font-size:12px;">
          <option value="">Todas las velocidades</option>
          <option value="rapida" ${estado.velocidad === 'rapida' ? 'selected' : ''}>Rápida</option>
          <option value="media" ${estado.velocidad === 'media' ? 'selected' : ''}>Media</option>
          <option value="alta" ${estado.velocidad === 'alta' ? 'selected' : ''}>Bola alta</option>
        </select>
        <select data-tf="rotacion" class="form-input" style="width:auto;padding:4px 8px;font-size:12px;">
          <option value="">Todas las rotaciones</option>
          ${[1, 2, 3, 4, 5, 6].map((r) => `<option value="${r}" ${String(estado.rotacion) === String(r) ? 'selected' : ''}>R${r}</option>`).join('')}
        </select>
        <select data-tf="dorsal" class="form-input" style="width:auto;padding:4px 8px;font-size:12px;">
          <option value="">Todos los atacantes</option>
          ${dorsales.map((d) => `<option value="${d}" ${String(estado.dorsal) === String(d) ? 'selected' : ''}>#${d}${nombrePorDorsal.get(d) ? ` ${escapeHtml(nombrePorDorsal.get(d))}` : ''}</option>`).join('')}
        </select>
        <select data-tf="zonaOrigen" class="form-input" style="width:auto;padding:4px 8px;font-size:12px;">
          <option value="">Todas las zonas</option>
          ${zonas.map((z) => `<option value="${z}" ${String(estado.zonaOrigen) === String(z) ? 'selected' : ''}>Zona ${z}</option>`).join('')}
        </select>
      </div>
      <div class="tray-col-resumen">
        <div class="tray-col-stat"><strong>${total}</strong> colocaciones</div>
        <div class="tray-col-stat">Vuelo medio: <strong>${mediaVuelo} s</strong></div>
        <div class="tray-col-stat" style="border-color:#10b981;"><i class="punto-leyenda" style="background:#10b981"></i> Rápida: <strong>${nRap}</strong> (${pct(nRap)})</div>
        <div class="tray-col-stat" style="border-color:#38bdf8;"><i class="punto-leyenda" style="background:#38bdf8"></i> Media: <strong>${nMed}</strong> (${pct(nMed)})</div>
        <div class="tray-col-stat" style="border-color:#f59e0b;"><i class="punto-leyenda" style="background:#f59e0b"></i> Bola alta: <strong>${nAlt}</strong> (${pct(nAlt)})</div>
      </div>
      <div class="tray-col-svg-wrap">
        <svg viewBox="0 0 1000 562" style="width:100%;height:auto;display:block;">
          <rect x="0" y="0" width="1000" height="562" fill="#0f172a" rx="8" />
          <line x1="80" y1="260" x2="920" y2="260" stroke="rgba(239,68,68,0.65)" stroke-width="3" stroke-dasharray="10 6" />
          <text x="90" y="248" fill="rgba(248,113,113,0.8)" font-size="13" font-weight="700">RED</text>
          <polygon points="180,260 820,260 930,520 70,520" fill="rgba(59,130,246,0.08)" stroke="rgba(148,163,184,0.35)" stroke-width="2" />
          ${arcosSvg || '<text x="500" y="290" text-anchor="middle" fill="#64748b" font-size="16">Sin trayectorias para este filtro</text>'}
        </svg>
      </div>`;

    container.querySelectorAll('[data-tf]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        estado[sel.dataset.tf] = e.target.value;
        render();
      });
    });
  }

  render();
}
