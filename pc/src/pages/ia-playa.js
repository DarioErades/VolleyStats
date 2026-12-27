import { router } from '../router.js';
import { formatoReloj, minutoPartido, normalizarInicio } from '../utils/minuto-partido.js';
import { showToast, formatTimestamp, escapeHtml } from '../utils/helpers.js';
import { getPrefs } from '../utils/theme.js';
import { TIPOS_ACCION } from '../utils/constants.js';
import {
  crearTransformacionPista,
  esquinasEnTiempo,
  generarLadosAlternos,
  mallaPistaEnVideo,
  normalizarIaConfig,
  upsertCalibracion,
  eliminarCalibracion,
  validarEsquinas
} from '../utils/ia-pista-geometria.js';
import { accionesParaIA, ladoParejaPlaya, subtipoDesdeVuelo, tiempoParaGuardar } from '../utils/ia-playa.js';
import { icono } from '../utils/iconos.js';

const ESQUINAS = ['fondo izquierda (lejos)', 'fondo derecha (lejos)', 'fondo derecha (cerca)', 'fondo izquierda (cerca)'];
const CONFIANZA_ALTA = 75;

const nivel = (c) => (c >= CONFIANZA_ALTA ? 'alta' : c >= 50 ? 'media' : 'baja');
const conDecimas = (t, inicio) => (normalizarInicio(inicio) ? formatoReloj(t - inicio, { decimas: true }) : `${formatTimestamp(t)}${(Math.floor((t % 1) * 100 + 0.001) / 100).toFixed(2).slice(1)}`);
const x1000 = (n) => (n * 1000).toFixed(1);

async function rutaVideo(partido) {
  if (partido.video_tipo === 'youtube') return window.api.getYoutubeDescargado(partido.video_url);
  if (partido.video_tipo !== 'local' || !partido.video_url) return null;
  return `local-video://video?path=${encodeURIComponent(partido.video_url)}`;
}

export function registerIaPlaya() {
  router.register('ia-playa', async (container, { partidoId }) => {
    const partido = await window.api.getPartido(partidoId);
    if (!partido) {
      showToast('Partido no encontrado', 'error');
      router.navigate('dashboard');
      return;
    }
    let acciones = await window.api.getAcciones(partidoId);
    let config = normalizarIaConfig(partido.ia_config);
    let src = await rutaVideo(partido);
    let modo = 'direcciones';
    let set = 0;
    let soloPendientes = true;
    let esquinas = null;
    let arrastrando = -1;
    let elegido = null;
    let progreso = null;
    let vivo = true;
    const resultados = { direcciones: new Map(), tiempos: new Map() };

    const $ = (id) => container.querySelector(`#${id}`);
    const avanzado = () => getPrefs().modoEstadisticas === 'avanzado';
    const accionDe = (id) => acciones.find((a) => a.id === id);
    const pendientes = () => accionesParaIA(acciones, { modo, set, soloPendientes, avanzado: avanzado() });

    container.innerHTML = `
      <div class="ia-page">
        <div class="ia-page-header">
          <div>
            <h2 style="margin:0;">${icono('ia', 18)} IA de direcciones y tiempos</h2>
            <small style="color:var(--text-muted);">${escapeHtml(partido.jugador1_nombre)} / ${escapeHtml(partido.jugador2_nombre)}</small>
          </div>
          <button class="btn btn-sm btn-secondary" id="ia-volver">${icono('volver')} Volver al scouting</button>
        </div>
        <div class="ia-page-grid">
          <div style="display:flex;flex-direction:column;gap:10px;">
            <div class="ia-video-wrap" id="ia-wrap"></div>
            <div class="ia-seccion" id="ia-pista"></div>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px;">
            <div class="ia-seccion" id="ia-analisis"></div>
            <div class="ia-cola" id="ia-cola" style="max-height:none;"></div>
          </div>
        </div>
      </div>`;

    const video = () => $('ia-video');

    function pintarVideo() {
      $('ia-wrap').innerHTML = src
        ? `<video id="ia-video" src="${src}" controls preload="metadata"></video>
           <svg class="ia-overlay-svg" id="ia-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none"></svg>`
        : `<div class="video-placeholder"><p>${partido.video_tipo === 'youtube'
          ? 'Para analizarlo hay que descargar el vídeo de YouTube'
          : 'Este partido no tiene un vídeo local'}</p>
          ${partido.video_tipo === 'youtube' ? `<button class="btn btn-sm btn-primary" id="ia-descargar">${icono('importar')} Descargar</button>` : ''}</div>`;
      $('ia-descargar')?.addEventListener('click', descargar);
      if (!src) return;
      for (const evento of ['loadedmetadata', 'timeupdate', 'seeked']) video().addEventListener(evento, pintarOverlay);
      const svg = $('ia-svg');
      svg.addEventListener('pointerdown', alPulsar);
      svg.addEventListener('pointermove', alMover);
      svg.addEventListener('pointerup', () => { arrastrando = -1; });
    }

    async function descargar() {
      const boton = $('ia-descargar');
      boton.disabled = true;
      window.api.onYtProgress((p) => { boton.textContent = `Descargando… ${Math.round(Number(p?.percent ?? p) || 0)}%`; });
      try {
        src = await window.api.resolveYoutube(partido.video_url);
        if (vivo) { pintarVideo(); pintarAnalisis(); }
      } catch (err) {
        boton.disabled = false;
        boton.innerHTML = `${icono('importar')} Descargar`;
        showToast(`No se pudo descargar: ${err.message}`, 'error');
      }
    }

    function encajarOverlay() {
      const wrap = $('ia-wrap');
      const vid = video();
      const { clientWidth: w, clientHeight: h } = wrap;
      const escala = Math.min(w / (vid.videoWidth || 16), h / (vid.videoHeight || 9));
      const ancho = (vid.videoWidth || 16) * escala;
      const alto = (vid.videoHeight || 9) * escala;
      Object.assign($('ia-svg').style, {
        width: `${ancho}px`, height: `${alto}px`, left: `${(w - ancho) / 2}px`, top: `${(h - alto) / 2}px`
      });
    }

    const linea = (s, clase) => `<line x1="${x1000(s.x1)}" y1="${x1000(s.y1)}" x2="${x1000(s.x2)}" y2="${x1000(s.y2)}" class="${clase}"/>`;
    const punto = (p, clase, r) => (p ? `<circle cx="${x1000(p.u)}" cy="${x1000(p.v)}" r="${r}" class="${clase}"/>` : '');

    function svgPista(puntos) {
      const tf = crearTransformacionPista(puntos);
      if (!tf) return '';
      const malla = mallaPistaEnVideo(tf.HPistaAVideo, 'cerca');
      return malla.contorno.map((s) => linea(s, 'ia-linea-contorno')).join('') + (malla.red ? linea(malla.red, 'ia-linea-red') : '');
    }

    function pintarOverlay() {
      if (!src || !vivo) return;
      encajarOverlay();
      const svg = $('ia-svg');
      svg.classList.toggle('interactivo', Boolean(esquinas));
      video().controls = !esquinas;
      if (esquinas) {
        svg.innerHTML = (esquinas.length === 4 ? svgPista(esquinas) : '') + esquinas.map((p, i) => `
          <g class="ia-handle-grupo" data-i="${i}">
            <circle cx="${x1000(p.u)}" cy="${x1000(p.v)}" r="16" class="ia-handle"/>
            <text x="${x1000(p.u)}" y="${p.v * 1000 + 6}" class="ia-handle-num">${i + 1}</text>
          </g>`).join('');
        return;
      }
      const activa = esquinasEnTiempo(config, video().currentTime);
      const det = elegido === null ? null : resultados[modo].get(elegido);
      const trazo = det?.trayectoria?.length > 1
        ? `<polyline points="${det.trayectoria.map((p) => `${x1000(p.u)},${x1000(p.v)}`).join(' ')}" class="ia-trayectoria-linea"/>`
        : '';
      svg.innerHTML = (activa ? svgPista(activa.esquinas) : '') + trazo
        + (det?.detectado ? punto(det.puntoGolpeo, 'ia-pt-golpeo', 9) + punto(det.puntoDestino, 'ia-pt-destino', 14) : '');
    }

    function posicion(e) {
      const r = $('ia-svg').getBoundingClientRect();
      const dentro = (n) => Math.max(0, Math.min(1, n));
      return { u: dentro((e.clientX - r.left) / r.width), v: dentro((e.clientY - r.top) / r.height) };
    }

    function alPulsar(e) {
      if (!esquinas) return;
      const mango = e.target.closest('[data-i]');
      if (mango) {
        arrastrando = Number(mango.dataset.i);
        $('ia-svg').setPointerCapture(e.pointerId);
      } else if (esquinas.length < 4) {
        esquinas.push(posicion(e));
        pintarOverlay();
        pintarPista();
      }
    }

    function alMover(e) {
      if (arrastrando < 0) return;
      esquinas[arrastrando] = posicion(e);
      pintarOverlay();
    }

    async function guardarConfig(nueva) {
      config = normalizarIaConfig(nueva);
      partido.ia_config = JSON.stringify(config);
      await window.api.updatePartido(partidoId, { ia_config: partido.ia_config });
      pintarPista();
      pintarAnalisis();
      pintarOverlay();
    }

    function pintarPista() {
      const cals = config.calibraciones;
      $('ia-pista').innerHTML = esquinas
        ? `<div class="ia-subtitulo">Esquinas de la pista</div>
           <div>${esquinas.length < 4
          ? `Pulsa en la esquina ${esquinas.length + 1}: <strong>${ESQUINAS[esquinas.length]}</strong>`
          : 'Arrastra los puntos hasta que las líneas coincidan y guarda.'}</div>
           <div class="ia-calib-acciones">
             <button class="btn btn-sm btn-primary" id="ia-cal-guardar" ${esquinas.length < 4 ? 'disabled' : ''}>Guardar</button>
             <button class="btn btn-sm btn-secondary" id="ia-cal-repetir">Empezar de nuevo</button>
             <button class="btn btn-sm btn-secondary" id="ia-cal-cancelar">Cancelar</button>
           </div>`
        : `<div class="ia-subtitulo">Pista
             <span class="ia-badge ${cals.length ? 'ok' : 'pendiente'}">${cals.length ? 'Marcada' : 'Sin marcar'}</span></div>
           <div class="ia-calib-acciones">
             <button class="btn btn-sm ${cals.length ? 'btn-secondary' : 'btn-primary'}" id="ia-cal-nueva" ${src ? '' : 'disabled'}>${icono('regla')} ${cals.length ? 'Volver a marcar' : 'Marcar las 4 esquinas'}</button>
             ${cals.length ? '<button class="btn btn-sm btn-secondary" id="ia-cal-cambio" title="Si la cámara se mueve, marca la pista otra vez desde este momento">+ La cámara cambia aquí</button>' : ''}
           </div>
           ${cals.length > 1 ? cals.map((c, i) => `
             <div class="ia-calib-item"><button class="ia-tiempo-ir" data-ir="${c.desde}">Desde <span>${minutoPartido(c.desde, partido.video_inicio)}</span></button>
             ${i ? `<button class="btn btn-sm btn-secondary" data-quitar="${i}">Quitar</button>` : ''}</div>`).join('') : ''}
           <div class="ia-subtitulo">Lado en el que empieza vuestra pareja cada set</div>
           <div class="ia-campo-sets" style="grid-template-columns:repeat(3,1fr);">
             ${[1, 2, 3].map((s) => `<button class="ia-set-pill ${config.ladoSet[s]}" data-lado="${s}"><span>Set ${s}</span><strong>${config.ladoSet[s] === 'cerca' ? '↓ Cerca' : '↑ Lejos'}</strong></button>`).join('')}
           </div>
           <small class="ia-nota">Los cambios de campo cada 7 puntos (5 en el tercer set) ya se tienen en cuenta.</small>`;

      const empezar = (t) => { video().pause(); esquinas = Object.assign([], { desde: t }); pintarPista(); pintarOverlay(); };
      const primera = cals[0]?.desde ?? 0;
      $('ia-cal-nueva')?.addEventListener('click', () => empezar(esquinasEnTiempo(config, video().currentTime)?.desde ?? primera));
      $('ia-cal-cambio')?.addEventListener('click', () => empezar(video().currentTime));
      $('ia-cal-repetir')?.addEventListener('click', () => empezar(esquinas.desde));
      $('ia-cal-cancelar')?.addEventListener('click', () => { esquinas = null; pintarPista(); pintarOverlay(); });
      $('ia-cal-guardar')?.addEventListener('click', async () => {
        const val = validarEsquinas(esquinas);
        if (!val.valido) return showToast(val.error, 'warning');
        const nueva = upsertCalibracion(config, { desde: esquinas.desde, esquinas });
        esquinas = null;
        await guardarConfig(nueva);
        showToast('Pista guardada', 'success');
      });
      container.querySelectorAll('[data-ir]').forEach((b) => b.addEventListener('click', () => { video().currentTime = Number(b.dataset.ir); }));
      container.querySelectorAll('[data-quitar]').forEach((b) => b.addEventListener('click', () => guardarConfig(eliminarCalibracion(config, Number(b.dataset.quitar)))));
      container.querySelectorAll('[data-lado]').forEach((b) => b.addEventListener('click', () => {
        const s = Number(b.dataset.lado);
        const otro = config.ladoSet[s] === 'cerca' ? 'lejos' : 'cerca';
        guardarConfig({ ...config, ladoSet: s === 1 ? generarLadosAlternos(otro) : { ...config.ladoSet, [s]: otro } });
      }));
    }

    function pintarAnalisis() {
      const sets = [...new Set(acciones.map((a) => Number(a.set_numero)).filter(Boolean))].sort();
      const n = pendientes().length;
      const falta = !src ? 'Hace falta el vídeo en el ordenador.' : !config.calibraciones.length ? 'Marca primero las esquinas de la pista.' : '';
      $('ia-analisis').innerHTML = `
        <div class="ia-tabs" style="grid-template-columns:1fr 1fr;">
          <button class="ia-tab ${modo === 'direcciones' ? 'active' : ''}" data-modo="direcciones">Direcciones</button>
          <button class="ia-tab ${modo === 'tiempos' ? 'active' : ''}" data-modo="tiempos">Tiempos</button>
        </div>
        <small class="ia-nota">${modo === 'direcciones'
          ? 'Busca hacia dónde va cada ataque y ajusta su tiempo al golpeo.'
          : 'Lleva saques y ataques al golpeo, y recepciones y defensas al contacto.'}</small>
        <div class="ia-fila-aplicar">
          <select id="ia-set" class="form-input" style="width:auto;"><option value="0">Todo el partido</option>
            ${sets.map((s) => `<option value="${s}" ${s === set ? 'selected' : ''}>Set ${s}</option>`).join('')}</select>
          ${modo === 'direcciones' ? `<label class="ia-check"><input type="checkbox" id="ia-pend" ${soloPendientes ? 'checked' : ''}> Solo sin dirección</label>` : ''}
        </div>
        ${falta ? `<div class="ia-aviso">${falta}</div>` : ''}
        ${progreso
          ? `<div class="ia-progreso-wrap"><div class="ia-progreso"><div id="ia-barra" style="width:${progreso.porcentaje}%"></div></div>
             <div class="ia-progreso-pie"><span id="ia-texto">${progreso.texto}</span><button class="btn btn-sm btn-secondary" id="ia-parar">Parar</button></div></div>`
          : `<button class="btn btn-primary" id="ia-analizar" ${falta || !n ? 'disabled' : ''}>Analizar ${n} ${n === 1 ? 'acción' : 'acciones'}</button>`}`;

      container.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => {
        if (progreso) return;
        modo = b.dataset.modo;
        elegido = null;
        pintarAnalisis();
        pintarCola();
        pintarOverlay();
      }));
      $('ia-set').addEventListener('change', (e) => { set = Number(e.target.value); pintarAnalisis(); });
      $('ia-pend')?.addEventListener('change', (e) => { soloPendientes = e.target.checked; pintarAnalisis(); });
      $('ia-analizar')?.addEventListener('click', analizar);
      $('ia-parar')?.addEventListener('click', () => window.api.cancelarIA());
    }

    function avanzar(p) {
      if (!vivo || !progreso) return;
      const textos = {
        video: 'Preparando el vídeo…',
        modelo: 'Descargando el modelo (solo la primera vez)…',
        analisis: `${p.actual} de ${p.total}`
      };
      progreso = { porcentaje: p.porcentaje || 0, texto: textos[p.fase] };
      $('ia-barra').style.width = `${progreso.porcentaje}%`;
      $('ia-texto').textContent = progreso.texto;
      if (p.resultado) {
        resultados[modo].set(p.resultado.accionId, p.resultado);
        pintarCola();
      }
    }

    async function analizar() {
      progreso = { porcentaje: 0, texto: 'Empezando…' };
      resultados[modo].clear();
      elegido = null;
      pintarAnalisis();
      pintarCola();
      window.api.onIaProgreso(avanzar);
      try {
        const r = await window.api.analizarIA({ partidoId, modo, set, soloPendientes, avanzado: avanzado() });
        const vistos = r.resultados.filter((x) => x.detectado).length;
        showToast(`${r.cancelado ? 'Parado. ' : ''}Encontradas ${vistos} de ${r.resultados.length}`, r.cancelado ? 'info' : 'success');
      } catch (err) {
        showToast(`No se pudo analizar: ${err.message}`, 'error');
      } finally {
        progreso = null;
        if (vivo) { pintarAnalisis(); pintarCola(); }
      }
    }

    function cambiosDe(det) {
      const accion = accionDe(det.accionId);
      const cambios = {};
      const t = tiempoParaGuardar(accion.tipo_accion, det);
      if (t) cambios.video_timestamp = t;
      if (modo === 'direcciones') {
        const subtipo = subtipoDesdeVuelo(accion, det, {
          modo: avanzado() ? 'avanzado' : 'simple', ladoPareja: ladoParejaPlaya(config, accion)
        });
        if (subtipo) cambios.subtipo = subtipo;
      }
      return cambios;
    }

    async function aplicar(lista) {
      for (const det of lista) {
        const cambios = cambiosDe(det);
        await window.api.updateAccion(det.accionId, cambios);
        Object.assign(accionDe(det.accionId), cambios);
        det.aplicado = true;
      }
      showToast(lista.length === 1 ? 'Aplicado' : `${lista.length} aplicadas`, 'success');
      pintarCola();
      pintarAnalisis();
    }

    function ver(det) {
      elegido = det.accionId;
      const accion = accionDe(det.accionId);
      const t = tiempoParaGuardar(accion.tipo_accion, det) || Number(accion.video_timestamp);
      video().pause();
      video().currentTime = t;
      pintarCola();
      pintarOverlay();
    }

    function tarjeta(det) {
      const accion = accionDe(det.accionId);
      const cab = `S${accion.set_numero} · ${escapeHtml(accion.marcador_local)}-${escapeHtml(accion.marcador_rival)} · ${escapeHtml(accion.jugador_nombre)} · ${TIPOS_ACCION[accion.tipo_accion]?.label || accion.tipo_accion}`;
      const clases = `ia-card-ataque ${det.accionId === elegido ? 'seleccionada' : ''} ${det.aplicado ? 'aplicada' : ''}`;
      if (!det.detectado) {
        return `<div class="${clases}"><div class="ia-card-cab"><span>${cab}</span></div>
          <small class="ia-nota">${escapeHtml(det.motivo || 'No se ha encontrado')}</small>
          <div class="ia-card-btns"><button class="btn btn-sm btn-secondary" data-ver="${det.accionId}">${icono('reproducir')} Ver</button></div></div>`;
      }
      const { subtipo, video_timestamp: t } = det.aplicado ? accion : cambiosDe(det);
      return `<div class="${clases}">
        <div class="ia-card-cab"><span>${cab}</span><span class="ia-confianza ${nivel(det.confianza)}" title="Seguridad del resultado">${det.confianza}%</span></div>
        <div class="ia-card-dir">${modo === 'direcciones' ? `${escapeHtml(subtipo || '')} · ` : ''}${conDecimas(t, partido.video_inicio)}${det.velocidadKmh ? ` · ${det.velocidadKmh} km/h` : ''}</div>
        <div class="ia-card-btns"><button class="btn btn-sm btn-secondary" data-ver="${det.accionId}">${icono('reproducir')} Ver</button>
          <button class="btn btn-sm btn-primary" data-aplicar="${det.accionId}" ${det.aplicado ? 'disabled' : ''}>${det.aplicado ? `${icono('ok')} Aplicado` : 'Aplicar'}</button></div></div>`;
    }

    function pintarCola() {
      const lista = [...resultados[modo].values()].filter((d) => accionDe(d.accionId));
      const seguras = lista.filter((d) => d.detectado && !d.aplicado && d.confianza >= CONFIANZA_ALTA);
      $('ia-cola').innerHTML = (seguras.length > 1
        ? `<button class="btn btn-sm btn-secondary" id="ia-seguras">Aplicar las ${seguras.length} con ${CONFIANZA_ALTA}% o más</button>` : '')
        + lista.map(tarjeta).join('');
      $('ia-seguras')?.addEventListener('click', () => aplicar(seguras));
      container.querySelectorAll('[data-ver]').forEach((b) => b.addEventListener('click', () => ver(resultados[modo].get(Number(b.dataset.ver)))));
      container.querySelectorAll('[data-aplicar]').forEach((b) => b.addEventListener('click', () => aplicar([resultados[modo].get(Number(b.dataset.aplicar))])));
    }

    $('ia-volver').addEventListener('click', () => router.navigate('scouting', { partidoId }));
    window.addEventListener('resize', pintarOverlay);
    router.registerDestroy(() => {
      vivo = false;
      window.removeEventListener('resize', pintarOverlay);
      if (progreso) window.api.cancelarIA();
    });

    pintarVideo();
    pintarPista();
    pintarAnalisis();
  });
}
