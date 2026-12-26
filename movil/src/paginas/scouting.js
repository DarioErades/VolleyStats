// Anotar un partido solo tocando: jugador, acción y opciones con botones grandes.
import { router } from '../../../pc/src/router.js';
import { escapeHtml, formatTimestamp, getYoutubeId, ladoJugador, showToast } from '../../../pc/src/utils/helpers.js';
import { RESULTADOS, SUBTIPOS, TIPOS_ACCION, TIPOS_SAQUE } from '../../../pc/src/utils/constants.js';
import { CALIDADES, DETALLES, MODOS, porcentaje, subtiposEditables } from '../../../pc/src/utils/modos-playa.js';
import { calcularStats } from '../../../pc/src/utils/stats-calculator.js';
import { cambiosDeCampo, esFinSet, setsGanados } from '../../../pc/src/utils/marcador-playa.js';
import { getPrefs, savePrefs } from '../../../pc/src/utils/theme.js';
import { getYoutubeCurrentTime, seekYoutubeBy, seekYoutubeTo, setYoutubeSpeed, setupYoutubeTracking, teardownYoutubeTracking, toggleYoutubePlayPause, ytEmbedUrl } from '../../../pc/src/utils/youtube-player.js';
import { aplicarPosicionEnVideo, guardarPosicionVideo, leerPosicionVideo } from '../../../pc/src/utils/video-posicion.js';
import { agruparPuntos, crearPartida } from '../partida.js';
import { abrirHoja, confirmar, elegir } from '../ui.js';
import { elegirVideoDe, videoElegido } from '../videos.js';
import { icono } from '../../../pc/src/utils/iconos.js';
import { paraPlaya } from '../../../pc/src/utils/partido-marcador.js';
import { retransmision } from '../retransmision.js';

const CLAVE_MARCADOR = 'volleystats_marcador_playa'; // la misma que usa la app del PC
const DE_JUGADOR = ['saque', 'recepcion', 'colocacion', 'ataque', 'bloqueo', 'defensa'];
const VELOCIDADES = [1, 1.5, 2, 0.5];

let partida = null;
let raiz = null;
let abierta = null; // acción que se está eligiendo: { tipo, elegido, detalle }
let velocidad = 1;
let bloqueoPantalla = null;
let ultimoGuardadoVideo = 0;
let soltarIndicador = null;

export function registrarScouting() {
    router.register('scouting', async (contenido, { partidoId }) => {
        const partido = await window.api.getPartido(partidoId);
        if (!partido) return router.navigate('dashboard');
        partida = crearPartida({
            partido, acciones: await window.api.getAcciones(partidoId), api: window.api, prefs: getPrefs, segundo: segundoDelVideo,
            recordado: leerRecordados()[partidoId]
        });
        abierta = null;
        velocidad = 1;
        contenido.innerHTML = `<div class="scout ${partido.video_url ? 'con-video' : ''}">${htmlBase()}</div>`;
        raiz = contenido.firstElementChild;
        raiz.addEventListener('click', alTocar);
        pintarVideo();
        pintar();
        iniciarRetransmision();
        mantenerPantalla();
        document.addEventListener('visibilitychange', mantenerPantalla);
        window.addEventListener('pagehide', guardarPosicionAlSalir);
        window.addEventListener('beforeunload', guardarPosicionAlSalir);
        router.registerDestroy(() => {
            guardarPosicionAlSalir();
            soltarIndicador?.();
            window.removeEventListener('pagehide', guardarPosicionAlSalir);
            window.removeEventListener('beforeunload', guardarPosicionAlSalir);
            document.removeEventListener('visibilitychange', mantenerPantalla);
            bloqueoPantalla?.release().catch(() => {});
            bloqueoPantalla = null;
            teardownYoutubeTracking();
        });
    });
}

// ---- marcador de la retransmisión ----

const claveRetransmision = () => `playa-${partida.partido.id}`;

function iniciarRetransmision() {
    const esta = partida;
    soltarIndicador = retransmision.indicador(raiz.querySelector('.scout-retransmision'), claveRetransmision(), abrirRetransmision);
    retransmision.abrir(claveRetransmision(), (invertido) => (partida === esta
        ? paraPlaya({ acciones: esta.acciones, setActual: esta.set, marcadorLocal: esta.local, marcadorRival: esta.rival, equipoAlSaque: esta.saque }, invertido, getPrefs())
        : null));
}

async function abrirRetransmision() {
    const { jugador1_nombre: j1, jugador2_nombre: j2 } = partida.partido;
    let soltar = null;
    await abrirHoja({
        titulo: 'Retransmisión',
        html: '',
        preparar: (hoja) => { soltar = retransmision.seccion(hoja.querySelector('.hoja-cuerpo'), claveRetransmision(), `${j1} / ${j2}`); }
    });
    soltar();
}

// Que la pantalla no se apague a mitad del partido. Se pierde al salir de la app y se vuelve a pedir.
async function mantenerPantalla() {
    if (document.visibilityState !== 'visible') return;
    try { bloqueoPantalla = await navigator.wakeLock?.request('screen') ?? null; } catch { /* ahorro de batería */ }
}

// ---- el marcador entre una visita y otra ----

function leerRecordados() {
    try { return JSON.parse(localStorage.getItem(CLAVE_MARCADOR)) || {}; } catch { return {}; }
}

function recordar() {
    const { [partida.partido.id]: _este, ...otros } = leerRecordados();
    const recientes = Object.entries(otros).sort((a, b) => (a[1].cuando || 0) - (b[1].cuando || 0)).slice(-49);
    localStorage.setItem(CLAVE_MARCADOR, JSON.stringify({ ...Object.fromEntries(recientes), [partida.partido.id]: partida.paraRecordar() }));
}

// ---- pantalla ----

const nombreJ = (n) => escapeHtml(partida.partido[`jugador${n}_nombre`]);

function htmlBase() {
    const { partido } = partida;
    return `
        <header class="scout-cabecera">
            <button class="boton-redondo" data-ir="dashboard" aria-label="Volver a los partidos">‹</button>
            <div class="scout-titulo"><strong>${nombreJ(1)} / ${nombreJ(2)}</strong><span>${escapeHtml([partido.torneo, partido.fase].filter(Boolean).join(' · '))}</span></div>
            <div class="scout-retransmision"></div>
            <button class="boton-redondo" data-menu aria-label="Más opciones">⋯</button>
        </header>
        <button class="scout-marcador" data-marcador aria-label="Corregir marcador o saque"></button>
        <section class="scout-video" hidden></section>
        <section class="scout-registro">
            <div class="scout-jugadores"></div>
            <div class="scout-panel"></div>
        </section>
        <aside class="scout-lado">
            <h2>En directo</h2><div class="scout-datos" data-datos></div>
            <h2>Historial</h2><div class="scout-historial" data-historial></div>
        </aside>
        <footer class="scout-pie">
            <button data-deshacer>${icono('deshacer')}<span>Deshacer</span></button>
            <button data-ver="historial" class="solo-estrecho">${icono('menu')}<span>Historial</span></button>
            <button data-ver="datos" class="solo-estrecho">%<span>En directo</span></button>
            <button data-cerrar-set>${icono('bandera')}<span>Cerrar set</span></button>
        </footer>`;
}

function pintar() {
    recordar();
    retransmision.avisar(claveRetransmision());
    const sets = setsGanados(partida.acciones);
    raiz.querySelector('.scout-marcador').innerHTML = `
        <span class="lado">Nosotros${partida.saque === 'local' ? '<i>Saca</i>' : ''}</span>
        <b>${partida.local}</b>
        <span class="set">Set ${partida.set}<small>${sets.local}-${sets.rival}</small></span>
        <b>${partida.rival}</b>
        <span class="lado">Rival${partida.saque === 'rival' ? '<i>Saca</i>' : ''}</span>`;
    raiz.querySelector('.scout-jugadores').innerHTML = [1, 2].map(n => `
        <button data-jugador="${n}" aria-pressed="${partida.jugador === partida.partido[`jugador${n}_nombre`]}">
            ${nombreJ(n)}<small>${ladoJugador(partida.partido, n)}</small>
        </button>`).join('');
    raiz.querySelector('[data-cerrar-set]').classList.toggle('destacado', partida.setGanado());
    raiz.querySelector('[data-deshacer]').disabled = !partida.acciones.length;
    pintarPanel();
    document.querySelectorAll('[data-historial]').forEach(el => { el.innerHTML = htmlHistorial(); });
    document.querySelectorAll('[data-datos]').forEach(el => { el.innerHTML = htmlDatos(); });
}

function pintarPanel() {
    raiz.querySelector('.scout-panel').innerHTML = abierta ? htmlOpciones() : htmlAcciones();
}

function htmlAcciones() {
    const esperada = partida.primerToque();
    return `
        <div class="rejilla-acciones">
            ${DE_JUGADOR.map(tipo => `<button data-accion="${tipo}" class="${tipo === esperada ? 'toca' : ''}">${TIPOS_ACCION[tipo].label}</button>`).join('')}
        </div>
        <div class="puntos-sueltos">
            <button data-suelto="error-rival" class="a-favor">Error del rival<small>+1 nosotros</small></button>
            <button data-suelto="acierto-rival" class="en-contra">Punto del rival<small>+1 rival</small></button>
            <button data-suelto="error-propio" class="en-contra">Error nuestro<small>+1 rival</small></button>
        </div>`;
}

// en vez de «Bloqueado (Punto Rival)» en una línea, la aclaración va debajo
const etiqueta = (texto) => escapeHtml(texto).replace(/ \((.+)\)$/, '<small>$1</small>');

const claseOpcion = ({ resultado, label }) => {
    if (resultado === 'punto') return 'a-favor';
    if (['error', 'bloqueado'].includes(resultado)) return 'en-contra';
    return /^(Perfecta|Buena)/.test(label) ? 'bien' : '';
};

function htmlOpciones() {
    const { tipo, elegido } = abierta;
    const { titulo, opciones, saltar, sinDetallar } = partida.paso(tipo, elegido);
    const nombre = TIPOS_ACCION[tipo].label;
    const hasta = (elegido.subtipo || elegido.golpe || '').replace(' - ', ' ');
    const camino = hasta.startsWith(nombre) ? hasta : [nombre, hasta].filter(Boolean).join(' · ');
    return `
        <div class="opciones-cabecera">
            <button class="boton-redondo" data-atras aria-label="Atrás">‹</button>
            <div><strong>${escapeHtml(camino)}</strong><span>${titulo}</span></div>
        </div>
        ${tipo === 'saque' && partida.avanzado() ? `<div class="segmentos" role="group" aria-label="Tipo de saque">${TIPOS_SAQUE.map(({ label }) => `<button data-tipo-saque="${label}" aria-pressed="${partida.tipoSaque() === label}">${label}</button>`).join('')}</div>` : ''}
        <div class="rejilla-opciones">
            ${opciones.map((o, i) => `<button data-opcion="${i}" class="${claseOpcion(o)}"><span>${etiqueta(o.label)}</span></button>`).join('')}
        </div>
        ${saltar ? '<button class="opcion-extra" data-saltar>No detallar esto</button>' : ''}
        ${sinDetallar ? '<button class="opcion-extra" data-sin-detallar>Anotar sin detallar</button>' : ''}`;
}

const textoAccion = (a) => [a.tipo_accion === 'rival' || a.tipo_accion === 'error_general' ? '' : TIPOS_ACCION[a.tipo_accion]?.label, a.tipo_saque, a.subtipo, a.detalle].filter(Boolean).join(' · ');
const quien = (a) => ({ rival: 'Rival', error_general: 'Pareja' }[a.tipo_accion] || a.jugador_nombre);

function htmlHistorial() {
    const cambios = new Map(cambiosDeCampo(partida.acciones, partida.reglas()).map(c => [c.tras, c]));
    const conVideo = Boolean(partida.partido.video_url);
    return agruparPuntos(partida.acciones).reverse().map(({ finSet, acciones }) => {
        if (finSet) return `<div class="historial-linea">Fin del set ${finSet.set_numero}: ${finSet.marcador_local}-${finSet.marcador_rival}</div>`;
        const cambio = cambios.get(acciones[acciones.length - 1].id);
        const ids = acciones.map(a => a.id).join(',');
        const favorito = acciones.every(a => a.es_favorito);
        return `
            ${cambio ? `<div class="historial-linea">Cambio de campo · ${cambio.local}-${cambio.rival}</div>` : ''}
            <div class="historial-punto">
                <div class="historial-cabecera">
                    <span>${acciones[0].marcador_local}-${acciones[0].marcador_rival}</span>
                    <button data-favorito="${ids}" aria-pressed="${favorito}" aria-label="Punto favorito">${favorito ? icono('estrellaLlena') : icono('estrella')}</button>
                </div>
                ${acciones.map(a => `
                    <button class="historial-accion ${escapeHtml(a.resultado)}" data-editar="${a.id}">
                        ${conVideo ? `<time>${formatTimestamp(a.video_timestamp)}</time>` : ''}
                        <span><strong>${escapeHtml(quien(a))}</strong> ${escapeHtml(textoAccion(a))}</span>
                    </button>`).join('')}
            </div>`;
    }).join('') || '<p class="vacio">Aquí irán saliendo los puntos. Toca una acción para corregirla.</p>';
}

function htmlDatos() {
    const { partido } = partida;
    const { jugador1, jugador2 } = calcularStats(partida.acciones, partido.jugador1_nombre, partido.jugador2_nombre);
    const filas = [
        ['Eficacia en ataque', j => `${j.eficaciaAtaque}%`],
        ['Ataques', j => j.totalAtaques],
        ['Puntos de ataque', j => j.killsAtaque],
        ['Errores de ataque', j => j.erroresAtaque],
        ['Recepción en sistema', j => `${j.recepcionEnSistemaPct}%`],
        ...(partida.avanzado() ? [
            ['Punto al primer ataque', j => `${j.sideOutFirstPct}%`],
            ['Puntos en K1', j => `${porcentaje(j.puntosK1, j.totalK1)}%`]
        ] : [])
    ];
    return `<table><thead><tr><th></th><th>${nombreJ(1)}</th><th>${nombreJ(2)}</th></tr></thead>
        <tbody>${filas.map(([nombre, valor]) => `<tr><th>${nombre}</th><td>${valor(jugador1)}</td><td>${valor(jugador2)}</td></tr>`).join('')}</tbody></table>`;
}

// ---- toques ----

async function alTocar(e) {
    const boton = e.target.closest('button');
    if (!boton) return;
    const d = boton.dataset;
    if (d.ir) return router.navigate(d.ir);
    if ('menu' in d) return abrirMenu();
    if ('marcador' in d) return corregirMarcador();
    if ('deshacer' in d) return deshacer();
    if ('cerrarSet' in d) return cerrarSet();
    if (d.ver) return verEnHoja(d.ver);
    if (d.video) return controlarVideo(d.video);
    if (d.favorito || d.editar) return tocarHistorial(d);
    if (d.suelto) {
        await partida.puntoSuelto(d.suelto);
        return trasAnotar();
    }

    if (d.jugador) partida.jugador = partida.partido[`jugador${d.jugador}_nombre`];
    if (d.accion) abierta = { tipo: d.accion, elegido: {}, detalle: '' };
    if (d.tipoSaque) partida.saques[partida.jugador] = d.tipoSaque;
    if ('saltar' in d) abierta.elegido.saltado = true;
    if ('atras' in d) atras();
    if ('sinDetallar' in d) return anotar({});
    if (d.opcion) {
        const { golpe, subtipo, detalle, resultado } = partida.paso(abierta.tipo, abierta.elegido).opciones[d.opcion];
        if (golpe) abierta.elegido.golpe = golpe;
        if (subtipo) abierta.elegido.subtipo = subtipo;
        if (resultado) return anotar({ subtipo: abierta.elegido.subtipo, detalle, resultado });
    }
    pintar();
}

function atras() {
    const { elegido } = abierta;
    if (elegido.subtipo) delete elegido.subtipo;
    else if (elegido.golpe) delete elegido.golpe;
    else if (elegido.saltado) delete elegido.saltado;
    else abierta = null;
}

async function anotar(datos) {
    const { tipo } = abierta;
    abierta = null; // un segundo toque muy rápido no debe anotarla dos veces
    const esperada = partida.primerToque();
    pintar();
    if (getPrefs().avisarPrimerToque && esperada && tipo !== esperada) {
        const seguir = await confirmar(
            `El punto debería empezar con ${esperada === 'saque' ? 'nuestro saque' : 'la recepción'}`,
            `Según el marcador, ${esperada === 'saque' ? 'sacamos nosotros' : 'saca el rival'}. Si no es así, toca el marcador para cambiar el saque.`,
            'Anotar igualmente', ''
        );
        if (!seguir) return;
    }
    await partida.registrar(tipo, datos);
    trasAnotar();
}

function trasAnotar() {
    abierta = null;
    pintar();
    navigator.vibrate?.(15);
    const ultima = partida.acciones[partida.acciones.length - 1];
    if (getPrefs().avisarFinSet && partida.setGanado() && ['punto', 'error', 'bloqueado'].includes(ultima.resultado)) {
        showToast(`Set ${partida.set} terminado ${partida.local}-${partida.rival}. Toca «Cerrar set».`, 'warning');
    }
}

async function deshacer() {
    if (abierta) {
        abierta = null;
        return pintar();
    }
    const accion = await partida.deshacer();
    pintar();
    if (accion) showToast(esFinSet(accion) ? `Set ${accion.set_numero} reabierto` : `Deshecho: ${quien(accion)} · ${textoAccion(accion)}`);
}

async function cerrarSet() {
    if (partida.local === partida.rival) return showToast('El set va empatado: no se puede cerrar', 'error');
    const ganamos = partida.local > partida.rival;
    if (!await confirmar(`¿Cerrar el set ${partida.set}?`, `${ganamos ? 'Lo ganamos' : 'Lo gana el rival'} ${partida.local}-${partida.rival}.`, 'Cerrar set', 'principal')) return;
    await partida.cerrarSet();
    abierta = null;
    pintar();
}

function corregirMarcador() {
    const html = () => `
        ${[['local', 'Nosotros'], ['rival', 'Rival']].map(([equipo, nombre]) => `
            <div class="corregir-fila"><span>${nombre}</span>
                <button data-menos="${equipo}" aria-label="Quitar un punto a ${nombre}">−</button><b>${partida[equipo]}</b><button data-mas="${equipo}" aria-label="Sumar un punto a ${nombre}">+</button>
            </div>`).join('')}
        <div class="corregir-fila"><span>Saca</span><div class="segmentos" role="group">
            <button data-saca="local" aria-pressed="${partida.saque === 'local'}">Nosotros</button><button data-saca="rival" aria-pressed="${partida.saque === 'rival'}">Rival</button>
        </div></div>`;
    return abrirHoja({
        titulo: 'Corregir marcador',
        html: html(),
        preparar: (hoja) => hoja.addEventListener('click', async (e) => {
            const d = e.target.closest('button')?.dataset;
            if (!d || !(d.menos || d.mas || d.saca)) return;
            if (d.saca) partida.saque = d.saca;
            else await partida.corregirMarcador(d.mas || d.menos, d.mas ? 1 : -1);
            hoja.querySelector('.hoja-cuerpo').innerHTML = html();
            pintar();
        })
    });
}

const verEnHoja = (que) => abrirHoja({
    titulo: que === 'historial' ? 'Historial' : 'En directo',
    html: que === 'historial' ? `<div class="scout-historial" data-historial>${htmlHistorial()}</div>` : `<div class="scout-datos" data-datos>${htmlDatos()}</div>`,
    preparar: (hoja, cerrar) => hoja.addEventListener('click', async (e) => {
        const d = e.target.closest('button')?.dataset;
        if (d?.favorito || d?.editar) await tocarHistorial(d, cerrar);
    })
});

async function abrirMenu() {
    const { partido } = partida;
    const otro = partida.avanzado() ? 'simple' : 'avanzado';
    const que = await elegir('Partido', [
        { grupo: 'Consultar' },
        { valor: 'informe', texto: 'Ver informe' },
        { valor: 'notas', texto: 'Notas del partido' },
        { grupo: 'Al anotar' },
        { valor: 'modo', texto: `Cambiar al modo ${MODOS[otro].toLowerCase()}` },
        ...(partido.video_tipo === 'local' && partido.video_url ? [{ valor: 'video', texto: 'Elegir otro archivo de vídeo' }] : []),
        { grupo: 'Partido' },
        { valor: 'retransmision', texto: 'Retransmisión' },
        { valor: 'finalizar', texto: 'Finalizar partido' }
    ]);
    if (que === 'informe') return router.navigate('informe', { partidoId: partido.id });
    if (que === 'notas') return editarNotas();
    if (que === 'retransmision') return abrirRetransmision();
    if (que === 'video') return elegirVideoLocal();
    if (que === 'modo') {
        savePrefs({ modoEstadisticas: otro });
        abierta = null;
        pintar();
    }
    if (que === 'finalizar') {
        await window.api.updatePartido(partido.id, { finalizado: 1 });
        router.navigate('informe', { partidoId: partido.id });
    }
}

async function editarNotas() {
    const { partido } = partida;
    const notas = await abrirHoja({
        titulo: 'Notas del partido',
        html: '<form class="hoja-formulario"><textarea class="form-input" name="notas" rows="8" maxlength="10000" aria-label="Notas"></textarea><button class="btn btn-primary">Guardar</button></form>',
        preparar: (hoja, cerrar) => {
            const form = hoja.querySelector('form');
            form.notas.value = partido.notas || '';
            form.addEventListener('submit', (e) => { e.preventDefault(); cerrar(form.notas.value); });
        }
    });
    if (notas === undefined) return;
    partido.notas = notas;
    await window.api.updatePartido(partido.id, { notas });
    showToast('Notas guardadas', 'success');
}

// ---- corregir acciones ya anotadas ----

async function tocarHistorial({ favorito, editar }, cerrar) {
    if (favorito) {
        await partida.favorito(favorito.split(',').map(Number));
        return pintar();
    }
    const accion = partida.acciones.find(a => a.id === Number(editar));
    const hecho = await editarAccion(accion);
    if (!hecho) return;
    if (hecho === 'video') {
        cerrar?.();
        return irAlSegundo(accion.video_timestamp);
    }
    await partida.modificar(hecho === 'eliminar' ? { borrar: [accion.id] } : { cambios: { [accion.id]: hecho } });
    pintar();
}

function editarAccion(accion) {
    const { partido } = partida;
    const datos = { ...accion };
    const campo = (nombre, texto, valores, vacio) => {
        const actual = datos[nombre] || '';
        // un valor de partidos antiguos que ya no se ofrece se conserva
        const lista = actual && !valores.some(([v]) => v === actual) ? [...valores, [actual, actual]] : valores;
        return `<label>${texto}<select class="form-input" name="${nombre}">${vacio ? `<option value="">${vacio}</option>` : ''}
            ${lista.map(([v, t]) => `<option value="${escapeHtml(v)}" ${v === actual ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('')}</select></label>`;
    };
    const iguales = (lista) => lista.map(v => [v, v]);
    const html = () => {
        const tipo = datos.tipo_accion;
        const deJugador = DE_JUGADOR.includes(tipo);
        const subtipos = subtiposEditables(tipo) || (SUBTIPOS[tipo] || []).map(s => s.label);
        return `
            <form class="hoja-formulario editar-accion">
                ${deJugador ? campo('jugador_nombre', 'Jugador', iguales([partido.jugador1_nombre, partido.jugador2_nombre])) : ''}
                ${campo('tipo_accion', 'Acción', Object.entries(TIPOS_ACCION).map(([id, { label }]) => [id, label]))}
                ${tipo === 'saque' ? campo('tipo_saque', 'Tipo de saque', iguales(TIPOS_SAQUE.map(t => t.label)), 'Sin anotar') : ''}
                ${subtipos.length ? campo('subtipo', 'Qué se hizo', iguales(subtipos), 'Sin detallar') : ''}
                ${DETALLES[tipo] ? campo('detalle', 'Cómo queda', iguales(DETALLES[tipo]), 'Sin detallar') : ''}
                ${campo('resultado', 'Resultado', ['punto', 'error', 'continuidad', 'bloqueado'].map(r => [r, r === 'continuidad' ? 'Sigue en juego' : RESULTADOS[r].label]))}
                <button class="btn btn-primary">Guardar</button>
                ${partido.video_url ? '<button type="button" class="btn btn-secondary" data-hacer="video">Ver en el vídeo</button>' : ''}
                <button type="button" class="btn btn-secondary texto-peligro" data-hacer="eliminar">Eliminar acción</button>
            </form>`;
    };
    return abrirHoja({
        titulo: 'Corregir acción',
        html: html(),
        preparar: (hoja, cerrar) => {
            const cuerpo = hoja.querySelector('.hoja-cuerpo');
            hoja.addEventListener('change', ({ target }) => {
                datos[target.name] = target.value;
                if (target.name === 'tipo_accion') Object.assign(datos, { subtipo: '', detalle: '', tipo_saque: '' });
                const calidad = target.name === 'detalle' && CALIDADES[datos.tipo_accion]?.find(c => c.detalle === target.value);
                if (calidad) datos.resultado = calidad.resultado;
                cuerpo.innerHTML = html();
            });
            hoja.addEventListener('click', (e) => { if (e.target.dataset.hacer) cerrar(e.target.dataset.hacer); });
            hoja.addEventListener('submit', (e) => {
                e.preventDefault();
                const { jugador_nombre, tipo_accion, subtipo, detalle, resultado, tipo_saque } = datos;
                cerrar({ jugador_nombre, tipo_accion, subtipo, detalle, resultado, tipo_saque });
            });
        }
    });
}

// ---- vídeo ----

const videoLocal = () => raiz?.querySelector('video');
const segundoDelVideo = () => videoLocal()?.currentTime || (raiz?.querySelector('iframe') ? getYoutubeCurrentTime() : 0);

function guardarPosicionActual(forzar = false) {
    if (!partida?.partido?.video_url) return;
    const ahora = Date.now();
    if (!forzar && ahora - ultimoGuardadoVideo < 2000) return;

    const video = videoLocal();
    const tieneIframe = Boolean(raiz?.querySelector('iframe'));
    if (!video && !tieneIframe) return;

    const guardado = guardarPosicionVideo('playa', partida.partido.id, {
        url: partida.partido.video_url,
        modo: tieneIframe ? 'iframe' : 'local',
        tiempo: segundoDelVideo(),
        speed: velocidad
    });
    if (guardado) ultimoGuardadoVideo = ahora;
}

function guardarPosicionAlSalir() {
    guardarPosicionActual(true);
}

function pintarVideo() {
    const { video_tipo: tipo, video_url: url } = partida.partido;
    if (!url) return;
    const zona = raiz.querySelector('.scout-video');
    zona.hidden = false;
    const youtube = tipo === 'youtube' && getYoutubeId(url);
    if (tipo === 'youtube' && !youtube) {
        zona.innerHTML = '<p class="video-aviso">El enlace de YouTube de este partido no es válido.</p>';
        return;
    }
    if (tipo !== 'youtube' && !videoElegido(url)) {
        zona.innerHTML = `
            <div class="video-aviso">
                <button class="btn btn-primary" data-video="elegir">Elegir el vídeo</button>
                <span>${escapeHtml(url.split(/[\\/]/).pop())}</span>
            </div>`;
        return;
    }
    const previo = leerPosicionVideo('playa', partida.partido.id, url);
    const inicio = previo?.tiempo || 0;
    if (previo?.speed && VELOCIDADES.includes(previo.speed)) velocidad = previo.speed;

    zona.innerHTML = `
        <div class="video-marco">${youtube
            ? `<iframe id="yt-iframe-player" title="Vídeo del partido" src="${escapeHtml(ytEmbedUrl(youtube, inicio))}" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`
            : `<video src="${videoElegido(url)}" playsinline controls preload="metadata"></video>`}</div>
        <div class="video-controles">
            <button data-video="-5" aria-label="Retroceder 5 segundos">−5 s</button>
            <button data-video="pausa">Play / Pausa</button>
            <button data-video="5" aria-label="Avanzar 5 segundos">+5 s</button>
            <button data-video="velocidad" aria-label="Velocidad">${String(velocidad).replace('.', ',')}×</button>
        </div>`;
    if (youtube) {
        setupYoutubeTracking({
            initialTime: inicio,
            onReady: () => { if (velocidad !== 1) setYoutubeSpeed(velocidad); },
            onTimeUpdate: () => guardarPosicionActual(false)
        });
    } else {
        const video = videoLocal();
        aplicarPosicionEnVideo(video, inicio, { speed: velocidad });
        video.addEventListener('timeupdate', () => guardarPosicionActual(false));
        video.addEventListener('pause', () => guardarPosicionActual(true));
        video.addEventListener('seeked', () => guardarPosicionActual(true));
    }
}

async function elegirVideoLocal() {
    if (await elegirVideoDe(partida.partido.video_url)) pintarVideo();
}

function controlarVideo(que) {
    const video = videoLocal();
    if (que === 'elegir') return elegirVideoLocal();
    if (que === 'pausa') {
        if (!video) toggleYoutubePlayPause();
        else if (video.paused) video.play();
        else video.pause();
    } else if (que === 'velocidad') {
        velocidad = VELOCIDADES[(VELOCIDADES.indexOf(velocidad) + 1) % VELOCIDADES.length];
        raiz.querySelector('[data-video="velocidad"]').textContent = `${String(velocidad).replace('.', ',')}×`;
        if (video) video.playbackRate = velocidad;
        else setYoutubeSpeed(velocidad);
    } else if (video) {
        video.currentTime += Number(que);
    } else {
        seekYoutubeBy(Number(que));
    }
}

function irAlSegundo(segundo) {
    const video = videoLocal();
    if (video) {
        video.currentTime = segundo;
        video.play();
    } else if (raiz.querySelector('iframe')) {
        seekYoutubeTo(segundo);
    } else {
        showToast('Elige antes el vídeo del partido');
    }
}
