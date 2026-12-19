// Lista de partidos del equipo con sus indicadores principales.
import { analizarEquipo } from '../../lib/estadisticas-equipo-pista.js';
import { esc, fFecha, tabla, calor, vacio } from '../util.js';
import { barraFiltros } from './filtros.js';
import { estado } from '../estado.js';

export function vistaPartidos(cont, ctx) {
  const { eq } = ctx;
  const filtros = barraFiltros(eq);
  const r = analizarEquipo(filtros.partidos, eq.jugadores);
  const resumen = new Map(estado.resumen.partidos.map((p) => [p.uid, p]));
  const filas = [...r.partidos].reverse().map((p) => ({ ...p, torneo: estado.datos.get(p.id)?.torneo || '', acciones: resumen.get(p.id)?.n_acciones ?? 0 }));
  const t = tabla({
    columnas: [
      { k: 'fecha', t: 'Fecha', f: (p) => `<span class="mono">${fFecha(p.fecha)}</span>` },
      { k: 'rival', t: 'Rival', clase: 'txt izq', f: (p) => `<b>${esc(p.rival)}</b>${p.torneo ? `<br><span class="muted" style="font-size:12px">${esc(p.torneo)}</span>` : ''}` },
      { k: 'sets', t: 'Resultado', v: (p) => (p.victoria === true ? 1 : p.victoria === false ? 0 : -1), f: (p) => `<span class="resultado-badge ${p.victoria === true ? 'v' : p.victoria === false ? 'd' : 'n'}">${esc(p.sets)}</span>` },
      { k: 'parciales', t: 'Parciales', clase: 'txt', f: (p) => `<span class="muted mono">${esc(p.parciales)}</span>` },
      { k: 'favor', t: 'Pts +', ayuda: 'Puntos a favor' },
      { k: 'contra', t: 'Pts −', ayuda: 'Puntos en contra' },
      { k: 'so', t: 'Side-out', f: (p) => calor(p.so, 40, 70) },
      { k: 'bp', t: 'Break', f: (p) => calor(p.bp, 25, 55) },
      { k: 'ataquePuntos', t: 'Ataque', ayuda: '% de puntos en ataque', f: (p) => calor(p.ataquePuntos, 30, 55) },
      { k: 'ataqueEf', t: 'Efic. at.', ayuda: '(puntos − errores − bloqueados) / ataques', f: (p) => calor(p.ataqueEf, 5, 35) },
      { k: 'recPos', t: 'Rec +', f: (p) => calor(p.recPos, 35, 70) },
      { k: 'acciones', t: 'Acciones' },
      { k: 'origen', t: 'Origen', clase: 'txt', f: (p) => `<span class="chip">${p.origen === 'tablet' ? 'Tablet' : 'Escritorio'}</span>` }
    ],
    filas,
    clicFila: (p) => { location.hash = `#/partido/${encodeURIComponent(p.id)}`; }
  });
  const v = r.partidos.filter((p) => p.victoria === true).length;
  cont.innerHTML = `<div class="titulo-vista"><div><h1>Partidos</h1><p>${filas.length} partidos · ${v} victorias · ${filas.length - v - r.sinSetsCerrados} derrotas</p></div></div>
    ${filtros.html}
    ${filas.length ? t.html : vacio('No hay partidos', 'Con estos filtros no hay ningún partido.')}`;
  t.montar();
  filtros.montar(() => vistaPartidos(cont, ctx));
}
