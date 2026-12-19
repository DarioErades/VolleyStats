// Barra de filtros de partidos (fechas, rival, competición, resultado, últimos N), común a las vistas de equipo.
import { filtrosDe, ponerFiltros, aplicarFiltros } from '../estado.js';
import { esc } from '../util.js';

export function barraFiltros(eq) {
  const f = filtrosDe(eq.clave);
  const rivales = [...new Set(eq.partidos.map((p) => p.rival_nombre))].sort((a, b) => a.localeCompare(b, 'es'));
  const torneos = [...new Set(eq.partidos.map((p) => p.torneo).filter(Boolean))].sort();
  const activos = Object.values(f).filter(Boolean).length;
  const html = `<form class="filtros" id="f-filtros">
    <label class="campo">Desde<input type="date" name="desde" value="${esc(f.desde || '')}"></label>
    <label class="campo">Hasta<input type="date" name="hasta" value="${esc(f.hasta || '')}"></label>
    <label class="campo">Rival<select name="rival"><option value="">Todos</option>${rivales.map((r) => `<option ${f.rival === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
    ${torneos.length ? `<label class="campo">Competición<select name="torneo"><option value="">Todas</option>${torneos.map((t) => `<option ${f.torneo === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
    <label class="campo">Resultado<select name="resultado"><option value="">Todos</option><option value="v" ${f.resultado === 'v' ? 'selected' : ''}>Victorias</option><option value="d" ${f.resultado === 'd' ? 'selected' : ''}>Derrotas</option></select></label>
    <label class="campo">Partidos<select name="ultimos"><option value="">Todos</option>${[3, 5, 10, 15, 20].map((n) => `<option value="${n}" ${Number(f.ultimos) === n ? 'selected' : ''}>Últimos ${n}</option>`).join('')}</select></label>
    <span class="espaciador"></span>
    ${activos ? '<button type="button" class="btn btn-sm" id="btn-limpiar">Quitar filtros</button>' : ''}
  </form>`;
  const montar = (alCambiar) => {
    const form = document.getElementById('f-filtros');
    form?.addEventListener('change', () => {
      ponerFiltros(eq.clave, Object.fromEntries([...new FormData(form)].filter(([, v]) => v)));
      alCambiar();
    });
    document.getElementById('btn-limpiar')?.addEventListener('click', () => { ponerFiltros(eq.clave, {}); alCambiar(); });
  };
  return { html, montar, partidos: aplicarFiltros(eq.partidos, f), activos };
}
