import { router } from '../../router.js';
import { showToast, escapeHtml } from '../../utils/helpers.js';
import { getPrefs, savePrefs as setPrefs } from '../../utils/theme.js';
import { renderKeybindings, bindKeybindings } from '../../utils/settings-ui.js';
import { SUBTIPOS_PISTA, TIPOS_ACCION_PISTA } from '../../utils/constants-pista.js';
import {
    LETRA_TIPO, TIPO_LETRA, LETRA_TIPO_DV, TIPO_LETRA_DV, TEMPOS_DV,
    obtenerLlamadasDV, obtenerCombinacionesDV
} from '../../utils/codigos-pista.js';
import { abrirGuiaCodigos } from '../../utils/guia-codigos-pista.js';
import { tarjetaNube, montarNube } from './nube-panel.js';
import { htmlSelectorTema, enlazarSelectorTema } from '../../utils/selector-tema.js';
import { icono } from '../../utils/iconos.js';
import { filasListaCodigos, htmlFilasCodigos } from '../../utils/lista-codigos.js';
import { fila, tarjeta, opciones, interruptor, numero, velocidad, tarjetaLectura, htmlPaginaAjustes, enlazarPrefs, buscadorAtajos, enlazarBuscadorAtajos } from '../../utils/ajustes-comunes.js';
import { version } from '../../../package.json';

let seccionActual = 'apariencia';

export function registerAjustesPista() {
    router.register('ajustes-pista', async (container) => {
        renderPage(container);
    });
}

function renderSeccionLlamadasDV(prefs) {
    const llamadas = obtenerLlamadasDV(prefs.llamadasColocadorDV);
    const combinaciones = obtenerCombinacionesDV(prefs.combinacionesAtaqueDV);
    const filasLlamadas = Object.entries(llamadas).map(([code, desc]) => `
        <tr style="border-bottom:1px solid var(--border)">
            <td style="padding:6px 8px"><code><strong>${escapeHtml(code)}</strong></code></td>
            <td style="padding:6px 8px;text-align:left">${escapeHtml(desc)}</td>
            <td style="padding:6px 8px;text-align:right">
                <button type="button" class="btn btn-sm btn-secondary btn-del-llamada-dv" data-code="${escapeHtml(code)}" title="Eliminar">${icono('cerrar')}</button>
            </td>
        </tr>`).join('');

    const filasComb = Object.values(combinaciones).map((c) => `
        <tr style="border-bottom:1px solid var(--border)">
            <td style="padding:6px 8px"><code><strong>${escapeHtml(c.codigo)}</strong></code></td>
            <td style="padding:6px 8px;text-align:left">${escapeHtml(c.label)}</td>
            <td style="padding:6px 8px">${escapeHtml(c.grupo || 'Otros')}</td>
            <td style="padding:6px 8px"><code>${escapeHtml(c.tempo || 'H')}</code></td>
            <td style="padding:6px 8px">${escapeHtml(c.destino || '—')}</td>
            <td style="padding:6px 8px"><code>${c.origen ? `${c.origen}${c.subzonaOrigen || ''}` : '—'}</code></td>
            <td style="padding:6px 8px;text-align:right">
                <button type="button" class="btn btn-sm btn-secondary btn-del-comb-dv" data-code="${escapeHtml(c.codigo)}" title="Eliminar">${icono('cerrar')}</button>
            </td>
        </tr>`).join('');

    return `
        <div class="card settings-card" style="margin-bottom:16px; padding:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:10px;">
                <div>
                    <h3 class="settings-section-title" style="margin:0;">${icono('lista', 18)} Llamadas del colocador y Combinaciones de ataque (DataVolley)</h3>
                    <p class="setting-hint" style="margin:4px 0 0; font-size:13px; color:var(--text-secondary);">
                        Define las llamadas al central (<code>K1</code>, <code>K2</code>, <code>KM</code>, <code>K0</code>…) y combinaciones de ataque (<code>X1</code>, <code>XC</code>, <code>V5</code>, <code>XB</code>…) reconocidas al escribir códigos.
                        Admite códigos con o sin colocador (ej. <code>a18eh3bk1f</code> o <code>3BK1F</code>).
                    </p>
                </div>
                <button type="button" class="btn btn-sm btn-secondary" id="btn-reset-llamadas-dv">${icono('restablecer')} Restablecer predeterminadas</button>
            </div>

            <details class="keybinding-group" open style="margin-bottom:12px;">
                <summary>Llamadas del colocador <span>${Object.keys(llamadas).length}</span></summary>
                <div style="padding:10px 0;">
                    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                        <input type="text" id="dv-new-call-code" class="form-input" placeholder="Código (ej. K1)" maxlength="2" style="width:120px; text-transform:uppercase; font-family:monospace;">
                        <input type="text" id="dv-new-call-desc" class="form-input" placeholder="Descripción (ej. Corto delante)" style="flex:1; min-width:180px;">
                        <button type="button" class="btn btn-sm btn-primary" id="btn-add-llamada-dv">+ Añadir / Actualizar</button>
                    </div>
                    <div style="overflow-x:auto; max-height:240px;">
                        <table class="data-table" style="width:100%; font-size:13px; border-collapse:collapse;">
                            <thead><tr style="background:rgba(255,255,255,0.04)"><th style="width:80px">Código</th><th style="text-align:left">Descripción</th><th style="width:60px"></th></tr></thead>
                            <tbody>${filasLlamadas}</tbody>
                        </table>
                    </div>
                </div>
            </details>

            <details class="keybinding-group">
                <summary>Combinaciones de ataque <span>${Object.keys(combinaciones).length}</span></summary>
                <div style="padding:10px 0;">
                    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
                        <input type="text" id="dv-new-comb-code" class="form-input" placeholder="Código (ej. XC)" maxlength="2" style="width:110px; text-transform:uppercase; font-family:monospace;">
                        <input type="text" id="dv-new-comb-label" class="form-input" placeholder="Nombre (ej. Gancho)" style="flex:1; min-width:150px;">
                        <select id="dv-new-comb-grupo" class="form-input" style="width:110px;">
                            <option value="Central">Central</option>
                            <option value="Puntas">Puntas</option>
                            <option value="Pipe">Pipe</option>
                            <option value="Otros">Otros</option>
                        </select>
                        <select id="dv-new-comb-tempo" class="form-input" style="width:110px;">
                            <option value="Q">Q (Quick)</option>
                            <option value="T">T (Fast/Tense)</option>
                            <option value="H">H (High)</option>
                            <option value="M">M (Medium)</option>
                            <option value="N">N (Slide)</option>
                            <option value="O">O (Other)</option>
                        </select>
                        <select id="dv-new-comb-destino" class="form-input" style="width:110px;">
                            <option value="Center">Center</option>
                            <option value="Front">Front</option>
                            <option value="Back">Back</option>
                            <option value="Pipe">Pipe</option>
                            <option value="">Other</option>
                        </select>
                        <input type="text" id="dv-new-comb-zona" class="form-input" placeholder="Zona (ej. 3B)" maxlength="2" style="width:95px; text-transform:uppercase; font-family:monospace;">
                        <button type="button" class="btn btn-sm btn-primary" id="btn-add-comb-dv">+ Añadir / Actualizar</button>
                    </div>
                    <div style="overflow-x:auto; max-height:300px;">
                        <table class="data-table" style="width:100%; font-size:13px; border-collapse:collapse; text-align:center;">
                            <thead><tr style="background:rgba(255,255,255,0.04)"><th>Código</th><th style="text-align:left">Descripción</th><th>Grupo</th><th>Tempo</th><th>Destino</th><th>Zona</th><th></th></tr></thead>
                            <tbody>${filasComb}</tbody>
                        </table>
                    </div>
                </div>
            </details>
        </div>`;
}

const MUESTRA = [
    { equipo: 'rival', dorsal: 7, tipo_accion: 'saque', subtipo: 'Topspin (T)', resultado: '+', zona_origen: 1, zona_destino: 1, subzona_destino: 'C' },
    { dorsal: 5, tipo_accion: 'recepcion', resultado: '-', zona_origen: 1, zona_destino: 1, subzona_destino: 'C' },
    { dorsal: 77, tipo_accion: 'colocacion', subtipo: 'KE · No hay primer tiempo · Delante (F)', resultado: '+', zona_destino: 8, subzona_destino: 'B' },
    { dorsal: 7, tipo_accion: 'ataque', subtipo: 'Alta 4 (V5)', resultado: '#', zona_origen: 4, zona_destino: 2, subzona_destino: 'B' }
];

const muestraLista = () => htmlFilasCodigos(filasListaCodigos([
    { set: 1, acciones: MUESTRA, cerrado: true, ganador: 'local', saqueInicio: 'rival', rotacion: 2, marcador: { local: 1, rival: 0 } }
]).filter(f => !f.texto.includes('LUp')));

const muestraTarjetas = `
    <div class="muestra-tarjetas">
        <p>Set 1 · 1 - 0 <em>punto nuestro</em></p>
        <span><time>01:42</time> <b>*7</b> Saque [+]</span>
        <span><time>01:43</time> <b>#5</b> Recepción [-]</span>
        <span><time>01:46</time> <b>#7</b> Ataque [#]</span>
    </div>`;

const opcionHistorial = (prefs, valor, titulo, ayuda, muestra) => `
    <button type="button" class="historial-opcion" data-pref="historialPista" data-valor="${valor}" aria-pressed="${prefs.historialPista === valor}">
        <span class="historial-muestra" aria-hidden="true">${muestra}</span>
        <span class="historial-pie"><b>${titulo}</b><small>${ayuda}</small></span>
        <span class="tema-marca">${icono('ok', 13)}</span>
    </button>`;

const LEYENDA = [
    ['* / a', 'El equipo: * somos nosotros y a es el rival'],
    ['07', 'El dorsal'],
    ['S R E A B D F', 'Saque, recepción, colocación, ataque, bloqueo, defensa y free ball'],
    ['H M Q T U N O', 'El tipo de golpe o de balón: alta, media, primer tiempo, tensa… Si no se anotó sale H'],
    ['# + ! - / =', 'La valoración, de perfecta o punto (#) a error (=)'],
    ['V5, K1F', 'La combinación de ataque, o la llamada del colocador y a dónde coloca'],
    ['4 → 2B', 'De qué zona sale el balón y a qué zona y subzona va'],
    ['*p01:00', 'Quién gana el punto y cómo queda el marcador'],
    ['*z1', 'Ese equipo recupera el saque y rota: su colocador queda en zona 1'],
    ['*P77>LUp', 'El colocador al empezar el set (y *z2>LUp, su zona)'],
    ['*T · *c22:09', 'Tiempo muerto, y cambio: sale el 22 y entra el 9'],
    ['a$$&H#', 'Punto o error sin decir quién lo hizo'],
    ['S', 'La última columna es el set']
];

const tarjetaHistorial = (prefs) => tarjeta('Historial de puntos', `
    <div class="historial-opciones" role="group" aria-label="Aspecto del historial">
        ${opcionHistorial(prefs, 'tarjetas', 'Por puntos', 'Cada punto con sus acciones escritas, lo último arriba', muestraTarjetas)}
        ${opcionHistorial(prefs, 'datavolley', 'Lista de códigos', 'Como en Data Volley, en orden y con el marcador intercalado', `<span class="lista-codigos"><span class="lc-filas">${muestraLista()}</span></span>`)}
    </div>
    <details class="keybinding-group historial-leyenda">
        <summary>Qué significa cada código</summary>
        <dl>${LEYENDA.map(([codigo, texto]) => `<dt><code>${codigo}</code></dt><dd>${texto}</dd>`).join('')}</dl>
    </details>`);

const TECLAS_POSICIONES = 'Con «Posiciones»: 1 colocador u opuesto zaguero, 2 colocador u opuesto delantero, 3 central delantero, 4 receptor delantero, 5 central zaguero, 6 receptor zaguero y 7 líbero. Hace falta un único colocador en pista';

function tarjetaDefectos(prefs) {
    const dv = prefs.sistemaCodigos === 'datavolley';
    const [letras, inversas, lista, guardados, clase] = dv
        ? [LETRA_TIPO_DV, TIPO_LETRA_DV, TEMPOS_DV, prefs.subtiposPorDefectoDV, 'sub-defecto-dv']
        : [LETRA_TIPO, TIPO_LETRA, SUBTIPOS_PISTA, prefs.subtiposPorDefecto, 'sub-defecto'];
    const ayuda = dv
        ? 'Se usa cuando no indicas tempo ni combinación: con saque en M, «12S15» cuenta como «12SM15».'
        : 'Se usa cuando no indicas subtipo: con saque en Flotante salto, «24S» cuenta como «24Sj». Vale para los códigos y para el modo simple.';
    return tarjeta(dv ? 'Tempo por defecto' : 'Subtipo por defecto', `<p class="setting-hint">${ayuda}</p>` + Object.values(letras).filter(tipo => lista[tipo]?.length).map(tipo => {
        const nombre = `${TIPOS_ACCION_PISTA[tipo]?.label || tipo} (${inversas[tipo]})`;
        return fila(nombre, '', `<select class="form-input ajuste-lista ${clase}" data-tipo="${tipo}" aria-label="${nombre}"><option value="">Ninguno</option>${lista[tipo].map(sub => `<option value="${sub.key}" ${guardados?.[tipo] === sub.key ? 'selected' : ''}>${sub.label}${dv ? '' : ` (${sub.key})`}</option>`).join('')}</select>`);
    }).join(''));
}

function tarjetaSistema(prefs) {
    const dv = prefs.sistemaCodigos === 'datavolley';
    return tarjeta('Sistema de códigos', [
        fila('Sintaxis al escribir', dv
            ? '<code>a</code> es el rival y <code>*</code> el local, <code>E</code> la colocación, <code>.</code> une dos códigos (<code>a4SQ1.8#6B</code>)'
            : '<code>*</code> es el rival, <code>C</code> la colocación y cada subtipo es una letra (<code>24Sj1.*21R#5B</code>)', `
            <div class="theme-toggle-group" role="group">
                <button type="button" class="ajuste-opt codigos-opt ${dv ? '' : 'active'}" aria-pressed="${!dv}" data-codigos="volleystats">VolleyStats</button>
                <button type="button" class="ajuste-opt codigos-opt ${dv ? 'active' : ''}" aria-pressed="${dv}" data-codigos="datavolley">Data Volley</button>
            </div>`),
        dv ? fila('Direcciones de ataque', 'Zonas con subzona (<code>4V5#5A</code>) o conos (<code>4V5#5</code>)', opciones(prefs, 'direccionAtaqueDV', [['zonas', 'Zonas'], ['conos', 'Conos']])) : '',
        fila('Guía de códigos', 'Todos los códigos, con ejemplos', `<button type="button" class="btn btn-secondary" id="btn-abrir-guia-codigos">${icono('libro')} Abrir la guía</button>`)
    ].join(''));
}

const SECCIONES = {
    apariencia: {
        grupo: 'General',
        titulo: `${icono('paleta')} Apariencia`,
        html: (prefs) => tarjeta('Tema', htmlSelectorTema('vóley pista')) + tarjetaLectura(prefs)
    },
    atajos: {
        grupo: 'General',
        titulo: `${icono('teclado')} Atajos`,
        html: () => `${buscadorAtajos}${renderKeybindings('pista')}`
    },
    scouting: {
        grupo: 'Partido',
        titulo: `${icono('lista')} Scouting`,
        html: (prefs) => tarjetaHistorial(prefs) + tarjeta('Selección de jugador', fila('Teclas numéricas', TECLAS_POSICIONES, opciones(prefs, 'playerSelectMode', [['dorsales', 'Dorsales'], ['posiciones', 'Posiciones']])))
    },
    codigos: {
        grupo: 'Partido',
        titulo: `${icono('registro')} Códigos`,
        html: (prefs) => tarjetaSistema(prefs) + tarjetaDefectos(prefs) + renderSeccionLlamadasDV(prefs)
    },
    video: {
        grupo: 'Partido',
        titulo: `${icono('video')} Vídeo`,
        html: (prefs) => tarjeta('Reproducción', [
            fila('Salto de vídeo', 'Lo que avanza o retrocede con el teclado', numero(prefs, 'videoSeekSeconds', 1, 60, 'segundos', 'Salto de vídeo')),
            fila('Velocidad inicial', 'Se aplica al abrir un scouting', velocidad(prefs))
        ].join('')) + tarjeta('Ajuste automático de tiempos', [
            fila('Corregir los tiempos al guardar cada punto', 'Compensa lo que se tarda en teclear. En negativo, la acción se adelanta', interruptor(prefs, 'iaTiemposAuto', 'Corregir los tiempos al guardar cada punto')),
            fila('Saques', '', numero(prefs, 'iaOffsetSaque', -15, 15, 'segundos', 'Desfase en saques', 0.5)),
            fila('Ataques', '', numero(prefs, 'iaOffsetAtaque', -15, 15, 'segundos', 'Desfase en ataques', 0.5)),
            fila('Última acción del punto', '', numero(prefs, 'iaOffsetFinalizador', -15, 15, 'segundos', 'Desfase en la última acción', 0.5))
        ].join('')) + tarjeta('Vídeos de YouTube descargados', fila('Vaciar la caché', 'Libera espacio. Se comparte con playa, y se volverán a descargar cuando hagan falta', `<button class="btn btn-secondary" id="btn-clear-yt-cache">${icono('eliminar')} Vaciar</button>`))
    },
    nube: {
        grupo: 'Datos',
        titulo: `${icono('nube')} Nube y tablet`,
        html: () => tarjetaNube() + tarjeta('Tablet', `${fila('Importar todos los partidos', 'Elige uno o varios archivos «Exportar todos los partidos» de la tablet. Cada partido va a su equipo y los repetidos se omiten. El análisis conjunto está en Equipos → «Estadísticas del equipo»', `<button class="btn btn-primary" id="btn-importar-todo-tablet">${icono('importar')} Importar</button>`)}
            <div id="resultado-import-tablet" class="setting-hint"></div>`)
    },
    datos: {
        grupo: 'Datos',
        titulo: `${icono('guardar')} Copias`,
        html: () => tarjeta('Copias de seguridad de pista', [
            fila('Exportar copia de seguridad', 'Guarda todos los equipos, partidos y acciones de pista en un archivo .db', `<button class="btn btn-primary" id="btn-backup-db-pista">${icono('exportar')} Exportar</button>`),
            fila('Restaurar copia de seguridad', 'Sustituye los datos actuales de pista por una copia anterior', `<button class="btn btn-secondary btn-peligro" id="btn-restore-db-pista">${icono('importar')} Restaurar</button>`)
        ].join('')) + tarjeta('Acerca de', fila('VolleyStats', 'Scouting de vóley playa y pista', `<span class="setting-label">v${version}</span>`))
    }
};

function renderPage(container) {
    const partido = router.anterior?.page === 'scouting-pista' ? router.anterior.params : null;
    container.innerHTML = htmlPaginaAjustes({
        secciones: SECCIONES, actual: seccionActual, modalidad: 'Vóley pista',
        volver: partido ? `<button class="btn btn-primary" id="btn-volver-partido">${icono('volver')} Volver al partido</button>` : ''
    });
    container.querySelector('.ajustes-nav').addEventListener('click', (e) => {
        const boton = e.target.closest('[data-seccion]');
        if (!boton) return;
        seccionActual = boton.dataset.seccion;
        renderPage(container);
        container.querySelector(`[data-seccion="${seccionActual}"]`).focus();
    });
    container.querySelector('#btn-volver-partido')?.addEventListener('click', () => router.navigate('scouting-pista', partido));
    bindEvents(container);
}

function bindEvents(container) {
    enlazarPrefs(container);
    enlazarSelectorTema(container);
    enlazarBuscadorAtajos(container);

    container.querySelectorAll('.codigos-opt').forEach(btn => {
        btn.addEventListener('click', () => {
            setPrefs({ sistemaCodigos: btn.dataset.codigos });
            renderPage(container);
            showToast(`Sistema de códigos cambiado a ${btn.dataset.codigos === 'datavolley' ? 'DataVolley 4' : 'VolleyStats'}`, 'success');
        });
    });
    container.querySelector('#btn-abrir-guia-codigos')?.addEventListener('click', () => {
        abrirGuiaCodigos(getPrefs().sistemaCodigos);
    });
    container.querySelector('#btn-add-llamada-dv')?.addEventListener('click', () => {
        const code = String(container.querySelector('#dv-new-call-code')?.value || '').trim().toUpperCase();
        const desc = String(container.querySelector('#dv-new-call-desc')?.value || '').trim();
        if (!/^[A-Z][0-9A-Z]$/.test(code)) return showToast('El código de llamada debe tener 2 caracteres (ej. K1, KM, K0)', 'warning');
        if (!desc) return showToast('Escribe una descripción para la llamada', 'warning');
        const actuales = { ...obtenerLlamadasDV(getPrefs().llamadasColocadorDV), [code]: desc };
        setPrefs({ llamadasColocadorDV: actuales });
        renderPage(container);
        showToast(`Llamada ${code} guardada`, 'success');
    });
    container.querySelectorAll('.btn-del-llamada-dv').forEach(btn => {
        btn.addEventListener('click', () => {
            const actuales = { ...obtenerLlamadasDV(getPrefs().llamadasColocadorDV) };
            delete actuales[btn.dataset.code];
            setPrefs({ llamadasColocadorDV: Object.keys(actuales).length ? actuales : null });
            renderPage(container);
            showToast(`Llamada ${btn.dataset.code} eliminada`, 'info');
        });
    });
    container.querySelector('#btn-add-comb-dv')?.addEventListener('click', () => {
        const code = String(container.querySelector('#dv-new-comb-code')?.value || '').trim().toUpperCase();
        const label = String(container.querySelector('#dv-new-comb-label')?.value || '').trim();
        const grupo = container.querySelector('#dv-new-comb-grupo')?.value || 'Otros';
        const tempo = container.querySelector('#dv-new-comb-tempo')?.value || 'H';
        const destino = container.querySelector('#dv-new-comb-destino')?.value || '';
        const zonaRaw = String(container.querySelector('#dv-new-comb-zona')?.value || '').trim().toUpperCase();
        if (!/^[A-Z][0-9A-Z]$/.test(code)) return showToast('El código de combinación debe tener 2 caracteres (ej. V5, XC, P2)', 'warning');
        if (!label) return showToast('Escribe un nombre para la combinación', 'warning');
        const mZ = /^([1-9])([A-D])?$/.exec(zonaRaw);
        const actuales = {
            ...obtenerCombinacionesDV(getPrefs().combinacionesAtaqueDV),
            [code]: {
                codigo: code,
                grupo,
                tempo,
                destino,
                origen: mZ ? Number(mZ[1]) : 0,
                subzonaOrigen: mZ?.[2] || '',
                zaguero: grupo === 'Pipe' || (mZ && [1, 5, 6, 7, 8, 9].includes(Number(mZ[1]))),
                label: label.includes(`(${code})`) ? label : `${label} (${code})`
            }
        };
        setPrefs({ combinacionesAtaqueDV: actuales });
        renderPage(container);
        showToast(`Combinación ${code} guardada`, 'success');
    });
    container.querySelectorAll('.btn-del-comb-dv').forEach(btn => {
        btn.addEventListener('click', () => {
            const actuales = { ...obtenerCombinacionesDV(getPrefs().combinacionesAtaqueDV) };
            delete actuales[btn.dataset.code];
            setPrefs({ combinacionesAtaqueDV: Object.keys(actuales).length ? actuales : null });
            renderPage(container);
            showToast(`Combinación ${btn.dataset.code} eliminada`, 'info');
        });
    });
    container.querySelector('#btn-reset-llamadas-dv')?.addEventListener('click', () => {
        if (!confirm('¿Restablecer las llamadas del colocador y combinaciones de ataque predeterminadas?')) return;
        setPrefs({ llamadasColocadorDV: null, combinacionesAtaqueDV: null });
        renderPage(container);
        showToast('Llamadas y combinaciones restablecidas', 'info');
    });
    container.querySelectorAll('.sub-defecto').forEach(sel => sel.addEventListener('change', () => {
        setPrefs({ subtiposPorDefecto: { ...(getPrefs().subtiposPorDefecto || {}), [sel.dataset.tipo]: sel.value } });
        showToast('Subtipo por defecto actualizado', 'success');
    }));
    container.querySelectorAll('.sub-defecto-dv').forEach(sel => sel.addEventListener('change', () => {
        setPrefs({ subtiposPorDefectoDV: { ...(getPrefs().subtiposPorDefectoDV || {}), [sel.dataset.tipo]: sel.value } });
        showToast('Tempo por defecto actualizado', 'success');
    }));
    bindKeybindings(container, 'pista', () => renderPage(container));
    montarNube(container);

    container.querySelector('#btn-importar-todo-tablet')?.addEventListener('click', async () => {
        const salida = container.querySelector('#resultado-import-tablet');
        try {
            const r = await window.apiPista.importarTodoDeTablet();
            if (!r) return;
            const metodo = { id: 'por id', nombre: 'por nombre', plantilla: 'por plantilla', nuevo: 'equipo nuevo' };
            salida.innerHTML = `<b>${r.importados}</b> partido(s) importado(s), ${r.duplicados} ya existían${r.invalidos ? `, ${r.invalidos} archivo(s) no válidos` : ''}.` +
                r.equipos.map(e => `<div>• ${e.nombre}: ${e.partidos} partido(s) (${e.metodos.map(m => metodo[m] || m).join(', ')})</div>`).join('');
            showToast(`${r.importados} partidos importados`, 'success');
        } catch (error) {
            showToast(error.message || 'Error al importar', 'error');
        }
    });

    container.querySelector('#btn-backup-db-pista')?.addEventListener('click', async () => {
        try {
            const success = await window.apiPista.backupDatabasePista();
            if (success) {
                showToast('Copia de seguridad guardada con éxito', 'success');
            }
        } catch (error) {
            showToast('Error al guardar copia: ' + error.message, 'error');
        }
    });

    container.querySelector('#btn-clear-yt-cache')?.addEventListener('click', async () => {
        if (!confirm('¿Borrar los vídeos de YouTube ya descargados? La próxima vez que se necesiten se descargarán de nuevo.')) return;
        try {
            const { archivos, mb } = await window.api.clearYoutubeCache();
            showToast(archivos ? `Caché vaciada: ${archivos} vídeo(s), ${mb} MB liberados` : 'La caché ya estaba vacía', 'success');
        } catch (error) {
            showToast('Error al vaciar la caché: ' + error.message, 'error');
        }
    });

    container.querySelector('#btn-restore-db-pista')?.addEventListener('click', async () => {
        if (confirm('ADVERTENCIA: Esta acción sobrescribirá todos los datos actuales de pista. ¿Deseas continuar?')) {
            try {
                const success = await window.apiPista.restoreDatabasePista();
                if (success) {
                    showToast('Base de datos restaurada. Reinicia la aplicación.', 'success');
                }
            } catch (error) {
                showToast('Error al restaurar: ' + error.message, 'error');
            }
        }
    });
}
