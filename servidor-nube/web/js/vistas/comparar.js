// Comparar varios jugadores (o un jugador consigo mismo en dos periodos no: entre jugadores).
import { analizarEquipo } from '../../lib/estadisticas-equipo-pista.js';
import { esc, pct, fPct, fNum, vacio } from '../util.js';
import { grafica, lienzo, COLORES } from '../graficas.js';
import { percentil } from '../calculos.js';
import { barraFiltros } from './filtros.js';

const FILAS = [
  { g: 'General', t: 'Partidos', v: (j) => j.partidos },
  { g: 'General', t: 'Sets', v: (j) => j.setsJugados },
  { g: 'General', t: 'Voto', v: (j) => j.voto, f: (v) => fNum(v, 1) },
  { g: 'General', t: 'Puntos anotados', v: (j) => j.anotados },
  { g: 'General', t: 'Anotados por set', v: (j) => (j.setsJugados ? j.anotados / j.setsJugados : null), f: (v) => fNum(v, 2) },
  { g: 'General', t: 'Errores por set', v: (j) => (j.setsJugados ? j.errores / j.setsJugados : null), f: (v) => fNum(v, 2), menor: true },
  { g: 'General', t: 'Saldo', v: (j) => j.saldo },
  { g: 'Saque', t: 'Saques', v: (j) => j.saque.total },
  { g: 'Saque', t: 'Ace %', v: (j) => pct(j.saque.ace, j.saque.total), f: (v) => fPct(v, 1) },
  { g: 'Saque', t: 'Error %', v: (j) => pct(j.saque.err, j.saque.total), f: (v) => fPct(v, 1), menor: true },
  { g: 'Saque', t: 'Ganados con su saque', v: (j) => pct(j.sacando.ganados, j.sacando.total), f: (v) => fPct(v) },
  { g: 'Recepción', t: 'Recepciones', v: (j) => j.recepcion.total },
  { g: 'Recepción', t: 'Positiva %', v: (j) => pct(j.recepcion.positiva, j.recepcion.total), f: (v) => fPct(v) },
  { g: 'Recepción', t: 'Perfecta %', v: (j) => pct(j.recepcion.perfecta, j.recepcion.total), f: (v) => fPct(v) },
  { g: 'Recepción', t: 'Error %', v: (j) => pct(j.recepcion.err, j.recepcion.total), f: (v) => fPct(v, 1), menor: true },
  { g: 'Ataque', t: 'Ataques', v: (j) => j.ataque.total },
  { g: 'Ataque', t: 'Puntos %', v: (j) => pct(j.ataque.puntos, j.ataque.total), f: (v) => fPct(v) },
  { g: 'Ataque', t: 'Eficacia %', v: (j) => j.ataqueEf, f: (v) => fPct(v) },
  { g: 'Ataque', t: 'Error + bloqueado %', v: (j) => pct(j.ataque.err + j.ataque.bloq, j.ataque.total), f: (v) => fPct(v), menor: true },
  { g: 'Bloqueo', t: 'Puntos de bloqueo', v: (j) => j.bloqueo.puntos },
  { g: 'Bloqueo', t: 'Por set', v: (j) => (j.setsJugados ? j.bloqueo.puntos / j.setsJugados : null), f: (v) => fNum(v, 2) },
  { g: 'Defensa', t: 'Defensas', v: (j) => j.defensa.total },
  { g: 'Defensa', t: 'Positiva %', v: (j) => pct(j.defensa.positiva, j.defensa.total), f: (v) => fPct(v) }
];

export function vistaComparar(cont, ctx) {
  const { eq } = ctx;
  const filtros = barraFiltros(eq);
  const r = analizarEquipo(filtros.partidos, eq.jugadores);
  const todos = r.jugadores.filter((j) => j.partidos > 0);
  let sel = (sessionStorage.getItem(`vs.comp.${eq.clave}`) || '').split(',').map(Number).filter((d) => todos.some((j) => j.dorsal === d));
  if (!sel.length) sel = [...todos].sort((a, b) => b.anotados - a.anotados).slice(0, 2).map((j) => j.dorsal);

  const pintar = () => {
    try { sessionStorage.setItem(`vs.comp.${eq.clave}`, sel.join(',')); } catch { /* nada */ }
    const js = sel.map((d) => todos.find((j) => j.dorsal === d)).filter(Boolean);
    const c = COLORES();
    let grupoPrevio = '';
    cont.innerHTML = `<div class="titulo-vista"><div><h1>Comparar jugadores</h1><p>Elige hasta 4 jugadores</p></div></div>
      ${filtros.html}
      ${todos.length ? `<div class="filtros">${todos.map((j) => `<label class="chip ${sel.includes(j.dorsal) ? 'acc' : ''}" style="cursor:pointer;padding:6px 10px"><input type="checkbox" data-d="${j.dorsal}" ${sel.includes(j.dorsal) ? 'checked' : ''} style="display:none">${j.dorsal} ${esc(j.nombre || '')}</label>`).join('')}</div>` : ''}
      ${js.length ? `<div class="rejilla r2">
        <div class="tarjeta"><div class="tarjeta-cab"><div><h3>Perfil</h3><p>Percentil dentro del equipo en cada aspecto</p></div></div>${lienzo('g-comp', 'alta')}</div>
        <div class="tarjeta"><h3>Cara a cara</h3><div class="tabla-env"><table class="tabla"><thead><tr><th>Indicador</th>${js.map((j, i) => `<th style="color:${c[i]}">${j.dorsal} ${esc(j.nombre || '')}</th>`).join('')}</tr></thead><tbody>
          ${FILAS.map((f) => {
            const vals = js.map((j) => f.v(j));
            const validos = vals.filter((v) => v != null);
            const mejor = validos.length > 1 ? (f.menor ? Math.min(...validos) : Math.max(...validos)) : null;
            const cab = f.g !== grupoPrevio ? `<tr><td colspan="${js.length + 1}" class="txt" style="color:var(--accent);font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:.05em;background:var(--bg-2)">${f.g}</td></tr>` : '';
            grupoPrevio = f.g;
            return `${cab}<tr><td class="txt">${f.t}</td>${vals.map((v) => `<td style="${v === mejor && mejor != null ? 'color:var(--ok);font-weight:700' : ''}">${v == null ? '–' : f.f ? f.f(v) : v}</td>`).join('')}</tr>`;
          }).join('')}
        </tbody></table></div></div>
      </div>` : vacio('Elige jugadores', 'Marca arriba los jugadores que quieres comparar.')}`;
    filtros.montar(() => vistaComparar(cont, ctx));
    cont.querySelectorAll('input[data-d]').forEach((i) => i.addEventListener('change', () => {
      const d = Number(i.dataset.d);
      sel = i.checked ? [...sel, d].slice(-4) : sel.filter((x) => x !== d);
      pintar();
    }));
    if (!js.length) return;
    const ejes = [
      { t: 'Saque', v: (x) => (x.saque.total >= 10 ? pct(x.saque.ace * 2 + x.saque.pos - x.saque.err * 2, x.saque.total) : null) },
      { t: 'Recepción', v: (x) => (x.recepcion.total >= 10 ? pct(x.recepcion.positiva - x.recepcion.err, x.recepcion.total) : null) },
      { t: 'Ataque', v: (x) => (x.ataque.total >= 10 ? x.ataqueEf : null) },
      { t: 'Bloqueo', v: (x) => (x.setsJugados ? x.bloqueo.puntos / x.setsJugados : null) },
      { t: 'Defensa', v: (x) => (x.defensa.total >= 5 ? pct(x.defensa.positiva, x.defensa.total) : null) },
      { t: 'Anotación', v: (x) => (x.setsJugados ? x.anotados / x.setsJugados : null) },
      { t: 'Fiabilidad', v: (x) => (x.votoN ? 100 - pct(x.errores, x.votoN) : null) }
    ];
    grafica('g-comp', { type: 'radar', data: { labels: ejes.map((e) => e.t), datasets: js.map((j, i) => ({
      label: `${j.dorsal} ${j.nombre || ''}`.trim(), data: ejes.map((e) => percentil(e.v(j), r.jugadores.map(e.v))),
      borderColor: c[i], backgroundColor: `${c[i]}22`, pointBackgroundColor: c[i], spanGaps: true
    })) } });
  };
  pintar();
}
