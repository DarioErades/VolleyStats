// Panel para unir jugadores duplicados (misma persona con dos dorsales o el nombre escrito de varias formas).
import { api } from '../api.js';
import { estado, club, cargarClub } from '../estado.js';
import { esc, toast } from '../util.js';

export const panelDuplicados = () => '<div id="panel-duplicados"></div>';

function resumen(r) {
  const lineas = [`El ${r.de} pasará a ser el ${r.en} (${r.nombre}) en ${r.partidos} partido${r.partidos === 1 ? '' : 's'}.`];
  if (r.plantilla) lineas.push(`El ${r.de} se quitará de la plantilla del equipo.`);
  if (r.sinCambiar.length) lineas.push('', 'No se tocarán estos partidos:', ...r.sinCambiar.map((s) => `• ${s.fecha} vs ${s.rival}: ${s.motivo}`));
  return lineas.join('\n');
}

export async function montarDuplicados(eq, alTerminar) {
  const caja = document.getElementById('panel-duplicados');
  if (!caja || !eq.uid || club()?.rol !== 'admin') return;
  let d;
  try { d = await api('GET', `/api/clubs/${estado.clubId}/equipos/${encodeURIComponent(eq.uid)}/duplicados`); } catch { return; }
  const ruta = `/api/clubs/${estado.clubId}/equipos/${encodeURIComponent(eq.uid)}`;

  caja.innerHTML = `<details class="tarjeta" style="margin-bottom:16px" ${d.grupos.length || d.nombresPorUnificar ? 'open' : ''}>
    <summary style="cursor:pointer;font-weight:600">Jugadores duplicados${d.grupos.length ? ` <span class="chip acc">${d.grupos.length}</span>` : ''}</summary>
    <p class="muted" style="margin:10px 0 14px">Si alguien jugó con dos dorsales, únelos: su número cambia en los partidos donde se pueda (nunca si en ese partido el dorsal es de otra persona) y queda uno solo en la plantilla, también en la tablet y el ordenador.</p>
    ${d.grupos.map((g, i) => `<div class="dispositivo" style="margin-bottom:8px">
      <div><b>${esc(g[0].nombre)}</b><br><span class="muted" style="font-size:12px">${g.map((x) => `#${x.dorsal} en ${x.partidos} partido${x.partidos === 1 ? '' : 's'}`).join(' · ')}</span></div>
      <div style="display:flex;gap:6px;align-items:center">Dejar el
        <select data-grupo="${i}">${g.map((x) => `<option value="${x.dorsal}">#${x.dorsal}</option>`).join('')}</select>
        <button class="btn btn-sm btn-primario" data-unir="${i}">Unir</button></div>
    </div>`).join('') || '<p class="muted" style="margin:0 0 10px">No se ven duplicados con el mismo nombre.</p>'}
    ${d.nombresPorUnificar ? `<div class="dispositivo" style="margin-bottom:8px"><div>Hay <b>${d.nombresPorUnificar}</b> partidos con nombres abreviados ("Saulo" en vez de "Saulo Gasco")</div><button class="btn btn-sm" id="btn-unificar">Poner los nombres completos</button></div>` : ''}
    <form id="f-unir" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px">
      <span class="muted">Unir a mano: el dorsal</span><input type="number" name="de" min="0" max="99" required style="width:70px">
      <span class="muted">pasa a ser el</span><input type="number" name="en" min="0" max="99" required style="width:70px">
      <input type="text" name="nombre" placeholder="Nombre del jugador" style="flex:1;min-width:160px"><button class="btn btn-sm">Unir</button>
    </form>
  </details>`;

  const unir = async (de, en, nombre) => {
    try {
      const previa = await api('POST', `${ruta}/fusionar-jugadores`, { de, en, nombre, simular: true });
      if (!confirm(resumen(previa))) return;
      await api('POST', `${ruta}/fusionar-jugadores`, { de, en, nombre });
      toast(`Unido: ${previa.nombre} es ahora el ${en}`, 'ok');
      await cargarClub(true);
      alTerminar();
    } catch (e) { toast(e.message, 'bad'); }
  };
  caja.querySelectorAll('[data-unir]').forEach((b) => b.addEventListener('click', async () => {
    const g = d.grupos[Number(b.dataset.unir)];
    const en = Number(caja.querySelector(`[data-grupo="${b.dataset.unir}"]`).value);
    for (const x of g.filter((y) => y.dorsal !== en)) await unir(x.dorsal, en, g[0].nombre);
  }));
  caja.querySelector('#btn-unificar')?.addEventListener('click', async () => {
    try { const r = await api('POST', `${ruta}/unificar-nombres`); toast(`Nombres completados en ${r.partidos} partidos`, 'ok'); await cargarClub(true); alTerminar(); } catch (e) { toast(e.message, 'bad'); }
  });
  caja.querySelector('#f-unir').addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target;
    unir(Number(f.de.value), Number(f.en.value), f.nombre.value);
  });
}
