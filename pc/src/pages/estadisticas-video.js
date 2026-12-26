import { router } from '../router.js';
import { coloresTemaGrafico, escapeHtml, formatTimestamp, showToast } from '../utils/helpers.js';
import { icono } from '../utils/iconos.js';
import {
  MOTIVOS, NIVELES, calcularEstadisticas, estimarConsumo, nombreEnPuntos, partidoDeAnalisis, planificarTramos
} from '../utils/estadisticas-video.js';

const api = () => window.apiEstadisticas;
const limpiarError = (err) => String(err?.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
const fallo = (err) => showToast(limpiarError(err), 'error');
const nombreArchivo = (ruta) => String(ruta).split(/[\\/]/).pop();
const duracionTexto = (s) => {
  const min = Math.round(s / 60);
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min` : min ? `${min} min` : `${Math.round(s)} s`;
};
const opciones = (lista, elegido) => lista.map(([v, t]) => `<option value="${escapeHtml(v)}" ${String(v) === String(elegido ?? '') ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('');

export function leerTiempo(texto) {
  const limpio = String(texto || '').trim();
  if (!limpio) return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(limpio)) return NaN;
  const partes = limpio.split(':').map(Number);
  return partes.length === 1 ? partes[0] * 60 : partes.reduce((s, p) => s * 60 + p, 0);
}

export function registerEstadisticasVideo(deporte) {
  router.register('estadisticas-video', async (container, { id } = {}) => {
    if (id) await pantallaAnalisis(container, deporte, id);
    else await pantallaInicio(container, deporte);
  });
}

// ---- lista y análisis nuevo ----

async function pantallaInicio(container, deporte) {
  const playa = deporte === 'playa';
  const [lista, gemini, equipos] = await Promise.all([
    api().listar(deporte), window.apiPista.getGeminiConfigIA(), playa ? [] : window.apiPista.getEquipos()
  ]);
  let estado = gemini;
  let video = null;
  let nivel = 'normal';
  let vivo = true;
  router.registerDestroy(() => { vivo = false; });

  const jugador = (lado, n) => `
    <div class="form-row">
      <div class="form-group"><label class="form-label" for="ev-${lado}-j${n}">Jugador ${n}</label><input class="form-input" id="ev-${lado}-j${n}" placeholder="Nombre"></div>
      <div class="form-group"><label class="form-label" for="ev-${lado}-r${n}">Cómo reconocerlo</label><input class="form-input" id="ev-${lado}-r${n}" placeholder="${n === 1 ? 'Ej: gorra blanca, alto' : 'Ej: sin gorra, gafas de sol'}"></div>
    </div>`;
  const bloqueEquipo = (lado, titulo) => `
    <fieldset class="ev-equipo ${lado}">
      <legend>${titulo}</legend>
      ${lado === 'local' && equipos.length ? `<div class="form-group"><label class="form-label" for="ev-equipo">Equipo guardado</label><select class="form-select" id="ev-equipo">${opciones([['', 'Ninguno'], ...equipos.map((e) => [e.id, e.nombre])])}</select></div>` : ''}
      <div class="form-group"><label class="form-label" for="ev-${lado}-nombre">Nombre *</label><input class="form-input" id="ev-${lado}-nombre" placeholder="${lado === 'local' ? (playa ? 'Ej: Herrera/Gavira' : 'Ej: CV Mediterráneo') : (playa ? 'Ej: Mol/Sorum' : 'Ej: CV Atlántico')}"></div>
      <div class="form-group"><label class="form-label" for="ev-${lado}-color">Color de la ropa *</label><input class="form-input" id="ev-${lado}-color" placeholder="${lado === 'local' ? 'Ej: camiseta azul, pantalón blanco' : 'Ej: camiseta roja'}"></div>
      ${playa ? jugador(lado, 1) + jugador(lado, 2) : ''}
    </fieldset>`;

  container.innerHTML = `
    <div class="ev-page">
      <div class="page-header">
        <h1 class="page-title">Estadísticas desde un vídeo</h1>
        <p class="page-subtitle">Elige un partido grabado y la IA apunta los puntos por ti. Después puedes corregirlos y guardarlo como un partido más.</p>
      </div>
      <div id="ev-lista"></div>
      <div class="card ev-nuevo">
        <h2 class="settings-section-title">${icono('video')} Analizar un vídeo</h2>
        <div class="ev-fila">
          <button type="button" class="btn btn-secondary" id="ev-archivo">${icono('carpeta')} Elegir archivo</button>
          <span class="text-muted">o</span>
          <input class="form-input" id="ev-youtube" placeholder="Pega un enlace de YouTube" aria-label="Enlace de YouTube">
          <button type="button" class="btn btn-secondary" id="ev-youtube-abrir">Usar enlace</button>
        </div>
        <div id="ev-video" class="ev-video-elegido"></div>
        <div class="ev-equipos">${bloqueEquipo('local', playa ? 'Vuestra pareja' : 'Tu equipo')}${bloqueEquipo('rival', playa ? 'Pareja rival' : 'Equipo rival')}</div>
        <p class="setting-hint">La IA distingue a los equipos por la ropa, así que cuanto más clara sea la descripción, mejor.</p>
        <div class="ev-niveles" role="radiogroup" aria-label="Nivel de detalle" id="ev-niveles"></div>
        <div class="ev-fila">
          <label class="ev-tiempo">Desde <input class="form-input" id="ev-desde" placeholder="0:00"></label>
          <label class="ev-tiempo">Hasta <input class="form-input" id="ev-hasta" placeholder="final"></label>
          <span class="setting-hint">En minutos:segundos. Para probar, analiza primero 10 minutos.</span>
        </div>
        <div id="ev-gemini" class="ev-gemini"></div>
        <div class="ev-pie"><div id="ev-coste" class="setting-hint"></div>
          <button type="button" class="btn btn-primary btn-lg" id="ev-empezar">${icono('ia')} Analizar</button></div>
      </div>
    </div>`;
  const $ = (n) => container.querySelector(`#ev-${n}`);
  const valor = (n) => $(n)?.value.trim() || '';

  function pintarLista(analisis) {
    $('lista').innerHTML = analisis.length ? `
      <h2 class="explorador-seccion">Análisis guardados</h2>
      <div class="partidos-lista ev-lista">${analisis.map((a) => `
        <article class="partido-fila">
          <div class="partido-info">
            <div class="partido-titulo">${escapeHtml(a.local)} <span class="text-muted">vs</span> ${escapeHtml(a.rival)}</div>
            <div class="partido-meta"><span class="estado-chip ${a.hechos === a.tramos ? 'finalizado' : 'en-curso'}">${a.enMarcha ? 'Analizando' : a.hechos === a.tramos ? 'Completo' : `${a.hechos} de ${a.tramos} tramos`}</span>
              <span class="partido-meta-texto">${new Date(a.creado).toLocaleDateString('es-ES')} · ${a.puntos} puntos</span></div>
          </div>
          <div class="partido-resultado ${a.parciales.length ? '' : 'vacio'}">${a.parciales.join(' · ') || '–'}</div>
          <div class="partido-acciones">
            <button class="btn btn-sm btn-primary" data-abrir="${a.id}">Abrir</button>
            <button class="boton-icono peligro" data-borrar="${a.id}" title="Eliminar análisis" aria-label="Eliminar análisis">${icono('eliminar')}</button>
          </div>
        </article>`).join('')}</div>` : '';
  }

  function pintarVideo(texto = '') {
    $('video').innerHTML = video ? `${icono('ok')} <strong>${escapeHtml(video.nombre)}</strong> · ${duracionTexto(video.duracion)}` : escapeHtml(texto);
    pintarCoste();
  }

  const tramoElegido = () => ({ desde: leerTiempo(valor('desde')) ?? 0, hasta: Math.min(leerTiempo(valor('hasta')) ?? Infinity, video?.duracion || 0) });

  function pintarCoste() {
    if (!video) { $('coste').textContent = ''; return; }
    const { desde, hasta } = tramoElegido();
    const tramos = planificarTramos({ desde, hasta, nivel });
    if (!tramos.length) { $('coste').textContent = 'Revisa los tiempos «Desde» y «Hasta».'; return; }
    const { peticiones, dolares } = estimarConsumo(tramos, { nivel, modelo: estado.modelo });
    const precio = dolares === null ? '' : ` Con una clave de pago, unos ${dolares.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $.`;
    $('coste').textContent = `${duracionTexto(hasta - desde)} de vídeo en ${peticiones} ${peticiones === 1 ? 'petición' : 'peticiones'} a Gemini.${precio} Las claves gratuitas tienen un tope diario: si se acaba, puedes seguir al día siguiente.`;
  }

  function pintarNiveles() {
    $('niveles').innerHTML = Object.entries(NIVELES).map(([clave, n]) => `
      <button type="button" role="radio" aria-checked="${clave === nivel}" class="ev-nivel ${clave === nivel ? 'activo' : ''}" data-nivel="${clave}"><strong>${n.nombre}</strong><small>${n.ayuda}</small></button>`).join('');
    pintarCoste();
  }

  function pintarGemini() {
    $('gemini').innerHTML = `
      <span class="ia-badge ${estado.tieneApiKey ? 'ok' : 'pendiente'}">${estado.tieneApiKey ? `Clave de Gemini ${escapeHtml(estado.apiKeyMask)}` : 'Falta la clave de Gemini'}</span>
      <input type="password" class="form-input" id="ev-clave" aria-label="Clave de Gemini" placeholder="${estado.tieneApiKey ? 'Cambiar la clave' : 'Pega la clave de Google AI Studio'}">
      <button type="button" class="btn btn-sm btn-secondary" id="ev-clave-guardar">Guardar clave</button>
      <select class="form-select" id="ev-modelo" aria-label="Modelo">${opciones(estado.modelosDisponibles.map((m) => [m.id, m.label]), estado.modelo)}</select>`;
    $('clave-guardar').addEventListener('click', async () => {
      if (!valor('clave')) return;
      try {
        estado = await window.apiPista.setGeminiConfigIA({ apiKey: valor('clave') });
        showToast('Clave guardada', 'success');
        pintarGemini();
      } catch (err) { fallo(err); }
    });
    $('modelo').addEventListener('change', async (e) => {
      estado = await window.apiPista.setGeminiConfigIA({ modelo: e.target.value });
      pintarCoste();
    });
    pintarCoste();
  }

  async function elegirVideo(tipo, url) {
    video = null;
    pintarVideo(tipo === 'youtube' ? 'Descargando el vídeo…' : 'Abriendo el vídeo…');
    api().onDescarga((p) => { if (vivo && !video) $('video').textContent = `Descargando el vídeo… ${Math.round(p?.percent || 0)}%`; });
    try {
      const { duracion } = await api().abrirVideo({ tipo, url });
      if (!vivo) return;
      video = { tipo, url, duracion, nombre: tipo === 'youtube' ? 'Vídeo de YouTube' : nombreArchivo(url) };
      pintarVideo();
    } catch (err) {
      if (vivo) pintarVideo('');
      fallo(err);
    }
  }

  async function datosEquipo(lado) {
    const datos = { nombre: valor(`${lado}-nombre`), color: valor(`${lado}-color`), jugadores: [] };
    if (playa) datos.jugadores = [1, 2].map((n) => ({ nombre: valor(`${lado}-j${n}`), rasgo: valor(`${lado}-r${n}`) }));
    else if (lado === 'local' && valor('equipo')) {
      datos.equipoId = Number(valor('equipo'));
      datos.jugadores = (await window.apiPista.getJugadoresByEquipo(datos.equipoId)).map((j) => ({
        id: j.id, dorsal: j.dorsal, nombre: [j.nombre, j.apellidos].filter(Boolean).join(' '), posicion: j.posicion, libero: Boolean(j.es_libero)
      }));
    }
    return datos;
  }

  async function empezar() {
    const { desde, hasta } = tramoElegido();
    const faltaTexto = ['local-nombre', 'local-color', 'rival-nombre', 'rival-color'].find((n) => !valor(n));
    if (!video) return showToast('Elige primero un vídeo', 'warning');
    if (faltaTexto) { $(faltaTexto).focus(); return showToast('Pon el nombre y el color de los dos equipos', 'warning'); }
    if (!(hasta > desde)) return showToast('Revisa los tiempos «Desde» y «Hasta»', 'warning');
    if (!estado.tieneApiKey) { $('clave').focus(); return showToast('Pega tu clave de Gemini', 'warning'); }
    try {
      const id = await api().crear({
        deporte, nivel, desde, hasta, video: { tipo: video.tipo, url: video.url },
        local: await datosEquipo('local'), rival: await datosEquipo('rival')
      });
      await router.navigate('estadisticas-video', { id });
      lanzar(id);
    } catch (err) { fallo(err); }
  }

  $('archivo').addEventListener('click', async () => {
    const ruta = await window.api.openVideoFile();
    if (ruta) elegirVideo('local', ruta);
  });
  $('youtube-abrir').addEventListener('click', () => { if (valor('youtube')) elegirVideo('youtube', valor('youtube')); });
  $('equipo')?.addEventListener('change', (e) => { if (e.target.value) $('local-nombre').value = e.target.selectedOptions[0].text; });
  $('niveles').addEventListener('click', (e) => {
    const boton = e.target.closest('[data-nivel]');
    if (boton) { nivel = boton.dataset.nivel; pintarNiveles(); }
  });
  for (const n of ['desde', 'hasta']) $(n).addEventListener('input', pintarCoste);
  $('empezar').addEventListener('click', empezar);
  $('lista').addEventListener('click', async (e) => {
    const { abrir, borrar } = e.target.closest('button')?.dataset || {};
    if (abrir) router.navigate('estadisticas-video', { id: abrir });
    if (borrar && confirm('¿Eliminar este análisis? El vídeo y los partidos guardados no se tocan.')) {
      try { await api().eliminar(borrar); pintarLista(await api().listar(deporte)); } catch (err) { fallo(err); }
    }
  });
  pintarLista(lista);
  pintarNiveles();
  pintarGemini();
}

async function lanzar(id) {
  try {
    const { parado } = await api().analizar(id);
    showToast(parado ? 'Análisis parado. Puedes seguir cuando quieras.' : 'Análisis terminado', parado ? 'info' : 'success');
  } catch (err) { fallo(err); }
}

// ---- resultado ----

async function pantallaAnalisis(container, deporte, id) {
  let analisis;
  try { analisis = await api().leer(id); } catch (err) { fallo(err); return pantallaInicio(container, deporte); }
  let partido = partidoDeAnalisis(analisis);
  let set = 0;
  let soloDudas = false;
  let editando = null;
  let grafico = null;
  let vivo = true;

  container.innerHTML = `
    <div class="ev-page ev-resultado">
      <div class="ia-page-header">
        <div><h1 class="page-title">${escapeHtml(analisis.local.nombre)} <span class="text-muted">vs</span> ${escapeHtml(analisis.rival.nombre)}</h1><div id="ev-parciales" class="ev-parciales"></div></div>
        <div class="ev-fila"><button class="btn btn-secondary" id="ev-volver">${icono('volver')} Volver</button><span id="ev-guardar"></span></div>
      </div>
      <div id="ev-progreso"></div>
      <div class="ev-rejilla">
        <div class="ev-columna">
          <div class="ia-video-wrap" id="ev-wrap"></div>
          <div class="card ev-puntos"><div id="ev-puntos-cab" class="ev-puntos-cab"></div><div id="ev-puntos" class="ev-puntos-lista"></div></div>
        </div>
        <div class="ev-columna" id="ev-stats"></div>
      </div>
    </div>`;
  const $ = (n) => container.querySelector(`#ev-${n}`);
  const nombre = (e) => escapeHtml(analisis[e]?.nombre || '?');
  const completo = () => analisis.tramos.every((t) => t.estado === 'listo');

  function pintarProgreso() {
    const hechos = analisis.tramos.filter((t) => t.estado === 'listo').length;
    const fallidos = analisis.tramos.filter((t) => t.estado === 'error');
    const total = analisis.tramos.length;
    $('progreso').innerHTML = completo() ? '' : `
      <div class="card ev-progreso">
        <div class="ia-progreso"><div style="width:${Math.round((hechos / total) * 100)}%"></div></div>
        <div class="ia-progreso-pie"><span id="ev-progreso-texto">${analisis.enMarcha ? 'Analizando' : 'Sin terminar'}: ${hechos} de ${total} tramos${fallidos.length ? `. ${fallidos.length} con error: ${escapeHtml(fallidos[0].error)}` : ''}</span>
        <button class="btn btn-sm ${analisis.enMarcha ? 'btn-secondary' : 'btn-primary'}" id="ev-marcha">${analisis.enMarcha ? 'Parar' : 'Seguir'}</button></div>
      </div>`;
    $('marcha')?.addEventListener('click', (e) => {
      e.target.disabled = true;
      if (analisis.enMarcha) api().parar();
      else lanzar(id);
    });
  }

  function pintarCabecera() {
    const { sets, resultado } = partido;
    $('parciales').innerHTML = sets.length
      ? `${resultado.local + resultado.rival ? `<strong>${resultado.local}-${resultado.rival}</strong>` : ''}${sets.map((s) => `<span>${s.local}-${s.rival}</span>`).join('')}` : '';
    const puede = !analisis.enMarcha && partido.puntos.length;
    $('guardar').innerHTML = `
      ${analisis.partidoId ? `<button class="btn btn-secondary" id="ev-abrir-partido">${icono('abrir')} Abrir el partido</button>` : ''}
      <button class="btn btn-primary" id="ev-guardar-partido" ${puede ? '' : 'disabled'}>${icono('guardar')} ${analisis.partidoId ? 'Guardar otra copia' : 'Guardar como partido'}</button>`;
    $('abrir-partido')?.addEventListener('click', () => router.navigate(deporte === 'playa' ? 'scouting' : 'scouting-pista', { partidoId: analisis.partidoId }));
    $('guardar-partido').addEventListener('click', async () => {
      try {
        analisis.partidoId = await api().guardarPartido(id);
        showToast('Guardado en Partidos, con su informe y sus clips', 'success');
        pintarCabecera();
      } catch (err) { fallo(err); }
    });
  }

  const equipoChip = (e) => (e ? `<span class="ev-equipo-chip ${e}">${nombre(e)}</span>` : '<span class="ev-equipo-chip">?</span>');

  function editor(p) {
    const equiposOpc = [['local', analisis.local.nombre], ['rival', analisis.rival.nombre]];
    return `<div class="ev-editor">
      <label>Saca <select class="form-select" data-campo="saca">${opciones([...(p.saca ? [] : [['', '?']]), ...equiposOpc], p.saca)}</select></label>
      <label>Gana <select class="form-select" data-campo="gana">${opciones([...(p.gana ? [] : [['', '?']]), ...equiposOpc], p.gana)}</select></label>
      <label>Cómo acaba <select class="form-select" data-campo="motivo">${opciones(Object.entries(MOTIVOS), p.motivo)}</select></label>
      <label class="ia-check"><input type="checkbox" data-campo="nuevoSet" ${partido.puntos[partido.puntos.indexOf(p) - 1]?.set !== p.set ? 'checked' : ''}> Empieza un set</label>
      <div class="ev-fila"><button class="btn btn-sm btn-primary" data-guardar="${p.id}">Guardar</button><button class="btn btn-sm btn-secondary" data-cancelar>Cancelar</button>
      <button class="btn btn-sm btn-secondary btn-peligro" data-borrar="${p.id}">${icono('eliminar')} No es un punto</button></div>
    </div>`;
  }

  function pintarPuntos() {
    const delSet = partido.puntos.filter((p) => !set || p.set === set);
    const dudas = delSet.filter((p) => p.avisos.length);
    const visibles = soloDudas ? dudas : delSet;
    $('puntos-cab').innerHTML = `
      <button class="filtro-chip ${soloDudas ? '' : 'activo'}" data-dudas="0">Puntos<span>${delSet.length}</span></button>
      <button class="filtro-chip ${soloDudas ? 'activo' : ''}" data-dudas="1">Por revisar<span>${dudas.length}</span></button>
      <button class="btn btn-sm btn-secondary" data-anadir ${analisis.enMarcha ? 'disabled' : ''} title="Añade un punto en el momento en el que está el vídeo">${icono('mas')} Añadir punto aquí</button>`;
    $('puntos').innerHTML = visibles.map((p) => `
      <div class="ev-punto ${p.avisos.length ? 'duda' : ''}">
        <button class="ev-punto-ir" data-ir="${p.inicio}" title="Ver en el vídeo">
          <span class="ev-punto-t">${formatTimestamp(p.inicio)}</span>
          <span class="ev-punto-m">${p.despues.local}-${p.despues.rival}</span>
          ${equipoChip(p.gana)}<span class="ev-punto-motivo">${MOTIVOS[p.motivo]}</span>
          <span class="ev-punto-saca">${p.saca ? `saca ${nombre(p.saca)}` : ''}</span>
        </button>
        <button class="boton-icono" data-editar="${p.id}" title="Corregir" aria-label="Corregir el punto ${p.despues.local}-${p.despues.rival}" ${analisis.enMarcha ? 'disabled' : ''}>${icono('editar')}</button>
        ${p.avisos.length ? `<div class="ev-punto-aviso">${icono('aviso')} ${p.avisos.map(escapeHtml).join('. ')}</div>` : ''}
        ${editando === p.id ? editor(p) : ''}
      </div>`).join('') || `<div class="estado-vacio"><div>${analisis.enMarcha ? 'Los puntos irán apareciendo aquí.' : soloDudas ? 'No queda nada por revisar.' : 'No se ha encontrado ningún punto.'}</div></div>`;
  }

  async function guardarCambios() {
    try {
      analisis = await api().editar(id, { ediciones: analisis.ediciones, extra: analisis.extra });
      editando = null;
      actualizar();
    } catch (err) { fallo(err); }
  }

  function fila(titulo, a, b, { unidad = '', detalle } = {}) {
    const maximo = unidad === '%' ? 100 : Math.max(a || 0, b || 0, 1);
    const barra = (v, e) => `<div class="ev-barra ${e}"><i style="width:${Math.round((Math.max(0, v || 0) / maximo) * 100)}%"></i></div>`;
    const num = (v, i) => `<b>${v === null ? '–' : `${v}${unidad}`}</b>${detalle ? `<small>${detalle[i]}</small>` : ''}`;
    return `<div class="ev-comp"><div class="ev-comp-num">${num(a, 0)}</div>${barra(a, 'local')}<div class="ev-comp-tit">${titulo}</div>${barra(b, 'rival')}<div class="ev-comp-num der">${num(b, 1)}</div></div>`;
  }

  function tablaJugadores(st) {
    return ['local', 'rival'].filter((e) => st[e].jugadores.some((j) => j.jugador)).map((e) => `
      <div class="card"><h2 class="ev-titulo"><i class="ev-punto-color ${e}"></i>${nombre(e)}, por jugador</h2>
        <div class="ev-tabla-wrap"><table class="ev-tabla"><thead><tr><th>Jugador</th><th>Puntos</th><th>Ataque</th><th>Efic.</th><th title="Directos / errores">Saque</th><th title="Recepciones buenas">Recep.</th><th>Bloq.</th><th>Def.</th></tr></thead><tbody>
        ${st[e].jugadores.map((j) => `<tr><td>${escapeHtml(nombreEnPuntos(analisis, e, j.jugador))}</td><td>${j.puntos}</td><td>${j.ataque.puntos}/${j.ataque.total}</td>
          <td>${j.ataque.eficacia === null ? '–' : `${j.ataque.eficacia}%`}</td><td title="Directos y errores de ${j.saque.total}">${j.saque.total ? `${j.saque.puntos} / ${j.saque.errores}` : '–'}</td>
          <td>${j.recepcion.total ? `${j.recepcion.pct}% de ${j.recepcion.total}` : '–'}</td><td>${j.bloqueo.puntos}</td><td>${j.defensa.total}</td></tr>`).join('')}
        </tbody></table></div></div>`).join('');
  }

  function pintarStats() {
    grafico?.destroy();
    grafico = null;
    if (!partido.puntos.length) { $('stats').innerHTML = ''; return; }
    const st = calcularEstadisticas(partido, { set });
    const { local: a, rival: b, ritmo } = st;
    const de = (x) => `${x.ganados} de ${x.total}`;
    const dato = (v, t) => `<div class="resumen-dato"><div class="resumen-dato-valor">${v}</div><div class="resumen-dato-etiqueta">${t}</div></div>`;
    const maxDuracion = Math.max(1, ...ritmo.porDuracion.flatMap((d) => [d.local, d.rival]));
    $('stats').innerHTML = `
      ${partido.sets.length > 1 ? `<div class="explorador-filtros ev-sets"><button class="filtro-chip ${set ? '' : 'activo'}" data-set="0">Partido</button>${partido.sets.map((s) => `<button class="filtro-chip ${set === s.set ? 'activo' : ''}" data-set="${s.set}">Set ${s.set}</button>`).join('')}</div>` : ''}
      ${partido.perdidos ? `<div class="ia-aviso">El marcador del vídeo indica que faltan ${partido.perdidos} puntos en la lista.</div>` : ''}
      <div class="card">
        <div class="ev-leyenda"><span><i class="ev-punto-color local"></i>${nombre('local')}</span><span>${nombre('rival')}<i class="ev-punto-color rival"></i></span></div>
        ${fila('Puntos ganados', a.ganados, b.ganados)}
        ${fila('Punto recibiendo', a.sideOut.pct, b.sideOut.pct, { unidad: '%', detalle: [de(a.sideOut), de(b.sideOut)] })}
        ${fila('Punto sacando', a.conSaque.pct, b.conSaque.pct, { unidad: '%', detalle: [de(a.conSaque), de(b.conSaque)] })}
        ${fila('Saques directos', a.saque.puntos, b.saque.puntos)}
        ${fila('Errores de saque', a.saque.errores, b.saque.errores)}
        ${fila('Recepción buena', a.recepcion.pct, b.recepcion.pct, { unidad: '%', detalle: [`${a.recepcion.buenas} de ${a.recepcion.total}`, `${b.recepcion.buenas} de ${b.recepcion.total}`] })}
        ${fila('Ataques que son punto', a.ataque.pct, b.ataque.pct, { unidad: '%', detalle: [`${a.ataque.puntos} de ${a.ataque.total}`, `${b.ataque.puntos} de ${b.ataque.total}`] })}
        ${fila('Errores de ataque', a.ataque.errores, b.ataque.errores)}
        ${fila('Bloqueos punto', a.bloqueo.puntos, b.bloqueo.puntos)}
        ${fila('Defensas', a.defensa.total, b.defensa.total)}
        ${fila('Puntos por error del otro', a.vias.erroresRival, b.vias.erroresRival)}
        ${fila('Al primer ataque tras recibir', a.alPrimerAtaque, b.alPrimerAtaque)}
        ${fila('Mejor racha', a.mejorRacha, b.mejorRacha)}
      </div>
      <div class="card"><h2 class="ev-titulo">Ventaja punto a punto</h2><div class="ev-grafico"><canvas id="ev-ventaja" role="img" aria-label="Ventaja en el marcador punto a punto"></canvas></div></div>
      <div class="ev-datos">${dato(`${ritmo.media.toLocaleString('es-ES')} s`, 'Punto medio')}${dato(`${Math.round(ritmo.largo.fin - ritmo.largo.inicio)} s`, 'Punto más largo')}${dato(`${ritmo.pct ?? '–'}%`, 'Tiempo jugado')}</div>
      <div class="card"><h2 class="ev-titulo">Quién gana según lo que dura el punto</h2>
        ${ritmo.porDuracion.map((d) => `<div class="ev-dur"><span>${d.nombre}</span>${['local', 'rival'].map((e) => `<div class="ev-dur-fila"><div class="ev-barra ${e}"><i style="width:${(d[e] / maxDuracion) * 100}%"></i></div><b>${d[e]}</b></div>`).join('')}</div>`).join('')}
      </div>
      ${tablaJugadores(st)}`;
    pintarVentaja(st.evolucion);
  }

  function pintarVentaja(evolucion) {
    const { ejes, rejilla } = coloresTemaGrafico();
    const estilos = getComputedStyle($('stats'));
    const color = (e) => estilos.getPropertyValue(`--ev-${e}`).trim();
    const serie = evolucion.flatMap((p, i) => (i && evolucion[i - 1].set !== p.set ? [null, p] : [p]));
    const limite = 2 * Math.ceil(Math.max(3, ...evolucion.map((p) => Math.abs(p.local - p.rival))) / 2);
    grafico = new window.Chart($('ventaja'), {
      type: 'line',
      data: {
        labels: serie.map((_, i) => i),
        datasets: [{
          data: serie.map((p) => (p ? p.local - p.rival : null)), borderColor: ejes, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, stepped: 'middle',
          fill: { target: 'origin', above: `${color('local')}66`, below: `${color('rival')}66` }
        }]
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, interaction: { mode: 'index', intersect: false },
        onClick: (_e, [punto]) => {
          const p = partido.puntos.find((x) => x.id === serie[punto?.index]?.id);
          if (p) irA(p.inicio);
        },
        scales: {
          x: { display: false },
          y: { min: -limite, max: limite, ticks: { color: ejes, precision: 0, callback: (v) => (Number.isInteger(v) ? Math.abs(v) : '') }, grid: { color: rejilla }, border: { display: false } }
        },
        plugins: {
          legend: { display: false },
          tooltip: { displayColors: false, callbacks: { title: ([t]) => `Set ${serie[t.dataIndex].set}`, label: (t) => `${serie[t.dataIndex].local}-${serie[t.dataIndex].rival}` } }
        }
      }
    });
  }

  function irA(segundo) {
    const v = $('reproductor');
    if (!v) return showToast('El vídeo todavía no está abierto', 'info');
    v.currentTime = Math.max(0, segundo - 1);
    v.play().catch(() => {});
  }

  function actualizar() {
    partido = partidoDeAnalisis(analisis);
    if (set > partido.sets.length) set = 0;
    pintarProgreso();
    pintarCabecera();
    pintarPuntos();
    pintarStats();
  }

  async function abrirVideo() {
    $('wrap').innerHTML = '<div class="video-placeholder"><p>Abriendo el vídeo…</p></div>';
    try {
      const { src } = await api().abrirVideo({ tipo: analisis.video.tipo, url: analisis.video.url });
      if (vivo) $('wrap').innerHTML = `<video id="ev-reproductor" src="${escapeHtml(src)}" controls preload="metadata"></video>`;
    } catch (err) {
      if (vivo) $('wrap').innerHTML = `<div class="video-placeholder"><p>${escapeHtml(limpiarError(err))}</p></div>`;
    }
  }

  $('volver').addEventListener('click', () => router.navigate('estadisticas-video'));
  $('stats').addEventListener('click', (e) => {
    const boton = e.target.closest('[data-set]');
    if (boton) { set = Number(boton.dataset.set); pintarPuntos(); pintarStats(); }
  });
  $('puntos-cab').addEventListener('click', (e) => {
    const boton = e.target.closest('button');
    if (boton?.dataset.dudas) { soloDudas = boton.dataset.dudas === '1'; pintarPuntos(); }
    if (boton && 'anadir' in boton.dataset) {
      const v = $('reproductor');
      if (!v) return showToast('El vídeo todavía no está abierto', 'info');
      const inicio = Math.round(v.currentTime * 10) / 10;
      const nuevo = { id: `m-${Date.now()}`, manual: true, inicio, fin: inicio + 6, saca: null, gana: null, motivo: 'desconocido', visto: null, completo: true, confianza: 100, acciones: [] };
      analisis.extra.push(nuevo);
      soloDudas = false;
      guardarCambios().then(() => { editando = nuevo.id; pintarPuntos(); container.querySelector('.ev-editor')?.scrollIntoView({ block: 'nearest' }); });
    }
  });
  $('puntos').addEventListener('click', (e) => {
    const boton = e.target.closest('button');
    if (!boton) return;
    const { ir, editar, guardar, borrar } = boton.dataset;
    if (ir) irA(Number(ir));
    if (editar) { editando = editando === editar ? null : editar; pintarPuntos(); }
    if ('cancelar' in boton.dataset) { editando = null; pintarPuntos(); }
    if (borrar) { analisis.ediciones[borrar] = { ...analisis.ediciones[borrar], borrado: true }; guardarCambios(); }
    if (guardar) {
      const campo = (n) => container.querySelector(`.ev-editor [data-campo="${n}"]`);
      const cambios = { saca: campo('saca').value || null, gana: campo('gana').value || null, motivo: campo('motivo').value };
      const contradice = (cambios.motivo === 'ace' && cambios.gana !== cambios.saca) || (cambios.motivo === 'error_saque' && cambios.gana === cambios.saca);
      if (contradice) return showToast('Con ese final, el punto lo gana el otro equipo', 'warning');
      if (campo('nuevoSet').checked !== campo('nuevoSet').defaultChecked) cambios.nuevoSet = campo('nuevoSet').checked;
      analisis.ediciones[guardar] = { ...analisis.ediciones[guardar], ...cambios };
      guardarCambios();
    }
  });

  api().onProgreso((nuevo) => {
    if (!vivo || nuevo.id !== id) return;
    analisis = nuevo;
    actualizar();
  });
  api().onDescarga((p) => { const t = $('progreso-texto'); if (vivo && t) t.textContent = `Descargando el vídeo… ${Math.round(p?.percent || 0)}%`; });
  router.registerDestroy(() => { vivo = false; grafico?.destroy(); });
  actualizar();
  abrirVideo();
}
