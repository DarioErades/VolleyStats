import { router } from '../../router.js';
import { showToast, escapeHtml } from '../../utils/helpers.js';
import { getPrefs, savePrefs as setPrefs, applyPrefs as applyTheme, ACCENT_PRESETS } from '../../utils/theme.js';
import { renderKeybindings, bindKeybindings } from '../../utils/settings-ui.js';
import { SUBTIPOS_PISTA, TIPOS_ACCION_PISTA } from '../../utils/constants-pista.js';
import {
    LETRA_TIPO, TIPO_LETRA, LETRA_TIPO_DV, TIPO_LETRA_DV, TEMPOS_DV,
    obtenerLlamadasDV, obtenerCombinacionesDV
} from '../../utils/codigos-pista.js';
import { abrirGuiaCodigos } from '../../utils/guia-codigos-pista.js';
import { tarjetaNube, montarNube } from './nube-panel.js';

// The requested imports ask for setPrefs, applyTheme, applyDensity, applyAccentColor,
// but the underlying theme.js uses savePrefs and applyPrefs. We map them internally
// or just use what we have to make it functional. We import what exists and wrap it.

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
                <button type="button" class="btn btn-sm btn-secondary btn-del-llamada-dv" data-code="${escapeHtml(code)}" title="Eliminar">✕</button>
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
                <button type="button" class="btn btn-sm btn-secondary btn-del-comb-dv" data-code="${escapeHtml(c.codigo)}" title="Eliminar">✕</button>
            </td>
        </tr>`).join('');

    return `
        <div class="card settings-card" style="margin-bottom:16px; padding:20px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:10px;">
                <div>
                    <h3 class="settings-section-title" style="margin:0;">📋 Llamadas del colocador y Combinaciones de ataque (DataVolley)</h3>
                    <p class="setting-hint" style="margin:4px 0 0; font-size:13px; color:var(--text-secondary);">
                        Define las llamadas al central (<code>K1</code>, <code>K2</code>, <code>KM</code>, <code>K0</code>…) y combinaciones de ataque (<code>X1</code>, <code>XC</code>, <code>V5</code>, <code>XB</code>…) reconocidas al escribir códigos.
                        Admite códigos con o sin colocador (ej. <code>a18eh3bk1f</code> o <code>3BK1F</code>).
                    </p>
                </div>
                <button type="button" class="btn btn-sm btn-secondary" id="btn-reset-llamadas-dv">↺ Restablecer predeterminadas</button>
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

function renderPage(container) {
    const prefs = getPrefs();

    container.innerHTML = `
        <div class="ajustes-page page-enter">
            <div class="page-header" style="margin-bottom: 24px;">
                <div style="display: flex; align-items: center; gap: 16px;">
                    <button class="btn btn-secondary btn-icon" id="btn-back" title="Volver">←</button>
                    <div>
                        <h1 class="page-title">Ajustes</h1>
                        <p class="page-subtitle">Personaliza el aspecto de la aplicación y gestiona datos</p>
                    </div>
                </div>
            </div>

            <div class="card settings-card" style="margin-bottom: 16px; padding: 20px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid var(--border);">
                <h3 class="settings-section-title" style="margin-bottom: 16px; color: var(--text-primary);">🎨 Apariencia</h3>

                <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                    <div>
                        <div class="setting-label" style="font-weight: 500; margin-bottom: 4px;">Estilo de interfaz</div>
                        <div class="setting-hint" style="font-size: 13px; color: var(--text-secondary);">Tema nuevo (estilo profesional de análisis) o el tema viejo de la app</div>
                    </div>
                    <div class="theme-toggle-group" style="display: flex; gap: 8px;">
                        <button class="btn ui-opt ${prefs.uiStyle !== 'clasico' ? 'btn-primary' : 'btn-secondary'}" data-ui="nuevo" style="white-space: nowrap;">✨ Tema nuevo</button>
                        <button class="btn ui-opt ${prefs.uiStyle === 'clasico' ? 'btn-primary' : 'btn-secondary'}" data-ui="clasico" style="white-space: nowrap;">🕹️ Tema viejo</button>
                    </div>
                </div>

                <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                    <div>
                        <div class="setting-label" style="font-weight: 500; margin-bottom: 4px;">Tema</div>
                        <div class="setting-hint" style="font-size: 13px; color: var(--text-secondary);">Elige entre modo claro u oscuro</div>
                    </div>
                    <div class="theme-toggle-group" style="display: flex; gap: 8px;">
                        <button class="btn theme-opt ${prefs.theme === 'dark' ? 'btn-primary' : 'btn-secondary'}" data-theme="dark">🌙 Oscuro</button>
                        <button class="btn theme-opt ${prefs.theme === 'light' ? 'btn-primary' : 'btn-secondary'}" data-theme="light">☀️ Claro</button>
                    </div>
                </div>

                <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                    <div>
                        <div class="setting-label" style="font-weight: 500; margin-bottom: 4px;">Color de acento</div>
                        <div class="setting-hint" style="font-size: 13px; color: var(--text-secondary);">El color principal de botones y resaltados</div>
                    </div>
                    <div class="accent-picker" style="display: flex; gap: 8px;">
                        ${ACCENT_PRESETS.map(c => `
                            <button class="accent-swatch ${prefs.accent.toLowerCase() === c.value.toLowerCase() ? 'active' : ''}"
                                data-accent="${c.value}" title="${c.name}" aria-label="Color ${c.name}" style="background:${c.value};"></button>
                        `).join('')}
                        <label class="accent-swatch accent-custom" title="Color personalizado">
                            <input type="color" id="accent-custom-input" value="${prefs.accent}" style="opacity: 0; position: absolute; width: 0; height: 0;">
                            <span style="font-size: 12px;">🎨</span>
                        </label>
                    </div>
                </div>

                <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <div class="setting-label" style="font-weight: 500; margin-bottom: 4px;">Densidad</div>
                        <div class="setting-hint" style="font-size: 13px; color: var(--text-secondary);">Espaciado de la interfaz</div>
                    </div>
                    <div class="theme-toggle-group" style="display: flex; gap: 8px;">
                        <button class="btn density-opt ${prefs.density === 'normal' ? 'btn-primary' : 'btn-secondary'}" data-density="normal">Normal</button>
                        <button class="btn density-opt ${prefs.density === 'compact' ? 'btn-primary' : 'btn-secondary'}" data-density="compact">Compacta</button>
                    </div>
                </div>
                <div class="setting-row" style="display:flex; justify-content:space-between; align-items:center; margin-top:16px;">
                    <div><div class="setting-label" style="font-weight:500; margin-bottom:4px;">Tamaño de texto</div><div class="setting-hint">Compacto, normal o grande</div></div>
                    <div class="theme-toggle-group"><button class="font-opt ${prefs.fontScale === 'compact' ? 'active' : ''}" data-font="compact">Pequeño</button><button class="font-opt ${(prefs.fontScale || 'normal') === 'normal' ? 'active' : ''}" data-font="normal">Normal</button><button class="font-opt ${prefs.fontScale === 'large' ? 'active' : ''}" data-font="large">Grande</button></div>
                </div>
                <div class="setting-row" style="display:flex; justify-content:space-between; align-items:center; margin-top:16px;">
                    <div><div class="setting-label" style="font-weight:500; margin-bottom:4px;">Reducir animaciones</div><div class="setting-hint">Para una experiencia más estable durante el scouting</div></div>
                    <label><input type="checkbox" id="reduce-motion" ${prefs.reduceMotion ? 'checked' : ''}> Activado</label>
                </div>
            </div>

            <div class="card settings-card" style="margin-bottom:16px; padding:20px;">
                <h3 class="settings-section-title">🎬 Reproducción</h3>
                <div class="setting-row"><div><div class="setting-label">Salto de vídeo</div><div class="setting-hint">Segundos al avanzar o retroceder</div></div><input type="number" id="video-seek-seconds" class="form-input" min="1" max="60" value="${prefs.videoSeekSeconds || 5}" style="width:90px"></div>
                <div class="setting-row"><div><div class="setting-label">Velocidad inicial</div><div class="setting-hint">Se aplica a los nuevos scoutings</div></div><select id="video-default-speed" class="form-input" style="width:90px">${[0.5,0.75,1,1.25,1.5,2].map(speed => `<option value="${speed}" ${Number(prefs.videoDefaultSpeed || 1) === speed ? 'selected' : ''}>${speed}×</option>`).join('')}</select></div>
            </div>

            <div class="card settings-card" style="margin-bottom:16px; padding:20px;">
                <h3 class="settings-section-title">⏱️ Desfases automáticos al guardar</h3>
                <div class="setting-row">
                    <div>
                        <div class="setting-label">Aplicar desfases al guardar cada punto</div>
                        <div class="setting-hint">Compensa el retraso al teclear el tiempo de vídeo en saques, ataques y acciones finalizadoras</div>
                    </div>
                    <label><input type="checkbox" id="ia-t-auto" ${prefs.iaTiemposAuto ? 'checked' : ''}> Activado</label>
                </div>
                <div class="setting-row"><div><div class="setting-label">Desfase en saques (s)</div><div class="setting-hint">Valor negativo adelanta el tiempo</div></div><input type="number" id="ia-t-off-saque" class="form-input" step="0.5" min="-15" max="15" value="${prefs.iaOffsetSaque ?? -1.5}" style="width:90px"></div>
                <div class="setting-row"><div><div class="setting-label">Desfase en ataques (s)</div><div class="setting-hint">Valor negativo adelanta el tiempo</div></div><input type="number" id="ia-t-off-ataque" class="form-input" step="0.5" min="-15" max="15" value="${prefs.iaOffsetAtaque ?? -1.0}" style="width:90px"></div>
                <div class="setting-row"><div><div class="setting-label">Desfase en acciones finalizadoras (s)</div><div class="setting-hint">Última acción de cada punto</div></div><input type="number" id="ia-t-off-fin" class="form-input" step="0.5" min="-15" max="15" value="${prefs.iaOffsetFinalizador ?? -1.5}" style="width:90px"></div>
            </div>

            <div class="card settings-card" style="margin-bottom:16px; padding:20px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:12px;">
                    <h3 class="settings-section-title" style="margin:0;">⌨️ Sistema de códigos</h3>
                    <button type="button" class="btn btn-sm btn-secondary" id="btn-abrir-guia-codigos">📖 Guía completa de códigos</button>
                </div>
                <div class="setting-row" style="display:flex; justify-content:space-between; align-items:center; gap:16px; margin-bottom:${prefs.sistemaCodigos === 'datavolley' ? '14px' : '0'};">
                    <div>
                        <div class="setting-label" style="font-weight:500; margin-bottom:4px;">Sintaxis de análisis por códigos</div>
                        <div class="setting-hint" style="font-size:13px; color:var(--text-secondary);">
                            ${prefs.sistemaCodigos === 'datavolley'
                                ? 'DataVolley 4 activo: <code>a</code> equipo rival, <code>*</code> local, <code>E</code> colocación, compound codes con <code>.</code> (ej. <code>a4SQ1.8#6B</code>), combinaciones <code>V5/X1/CF…</code>, llamadas <code>K1/K2/K7</code>, zonas <code>1-9</code> y subzonas <code>A-D</code>.'
                                : 'VolleyStats activo: <code>*</code> equipo rival, <code>C</code> colocación y subtipos propios de 1 letra (ej. <code>24Sj1.*21R#5B</code>), compatible también con zonas <code>1-9</code> y subzonas <code>A-D</code>.'}
                        </div>
                    </div>
                    <div class="theme-toggle-group" style="display:flex; gap:8px; flex-shrink:0;">
                        <button type="button" class="btn codigos-opt ${prefs.sistemaCodigos !== 'datavolley' ? 'btn-primary' : 'btn-secondary'}" data-codigos="volleystats">🏐 VolleyStats</button>
                        <button type="button" class="btn codigos-opt ${prefs.sistemaCodigos === 'datavolley' ? 'btn-primary' : 'btn-secondary'}" data-codigos="datavolley">📊 DataVolley</button>
                    </div>
                </div>
                ${prefs.sistemaCodigos === 'datavolley' ? `
                <div class="setting-row" style="display:flex; justify-content:space-between; align-items:center; gap:16px; padding-top:12px; border-top:1px solid var(--border);">
                    <div>
                        <div class="setting-label" style="font-weight:500; margin-bottom:4px;">Direcciones de ataque en DataVolley</div>
                        <div class="setting-hint" style="font-size:13px; color:var(--text-secondary);">Zonas (1-9 y subzonas A-D, ej. <code>4V5#5A</code>) o Conos direccionales DataVolley (1-8, ej. <code>4V5#5</code>).</div>
                    </div>
                    <select id="dv-direccion-ataque" class="form-input" style="width:210px">
                        <option value="zonas" ${prefs.direccionAtaqueDV !== 'conos' ? 'selected' : ''}>Zonas y subzonas (1-9 / A-D)</option>
                        <option value="conos" ${prefs.direccionAtaqueDV === 'conos' ? 'selected' : ''}>Conos DataVolley (1-8)</option>
                    </select>
                </div>` : ''}
            </div>

            ${renderSeccionLlamadasDV(prefs)}

            <div class="card settings-card" style="margin-bottom:16px; padding:20px;">
                <h3 class="settings-section-title">🏐 Selección de jugador</h3>
                <div class="setting-row"><div><div class="setting-label">Teclas numéricas</div><div class="setting-hint">Dorsales: escribes el dorsal. Posiciones (según el colocador, que debe ser único en pista; tras él van receptor, central, opuesto, receptor y central en orden de posición): 1 colocador/opuesto zaguero, 2 colocador/opuesto delantero, 3 central delantero, 4 receptor delantero, 5 central zaguero, 6 receptor zaguero, 7 líbero</div></div>
                    <select id="player-select-mode" class="form-input" style="width:140px"><option value="dorsales" ${prefs.playerSelectMode !== 'posiciones' ? 'selected' : ''}>Dorsales</option><option value="posiciones" ${prefs.playerSelectMode === 'posiciones' ? 'selected' : ''}>Posiciones</option></select></div>
            </div>

            <div class="card settings-card" style="margin-bottom:16px; padding:20px;">
                <h3 class="settings-section-title">🎯 ${prefs.sistemaCodigos === 'datavolley' ? 'Tempo por defecto (DataVolley)' : 'Subtipo por defecto'}</h3>
                <p class="setting-hint" style="margin-bottom:12px;">${prefs.sistemaCodigos === 'datavolley'
                    ? 'Se usa en DataVolley cuando no indicas tempo ni combinación (p. ej. con Saque en M, «12S15» cuenta como «12SM15»).'
                    : 'Se usa cuando no indicas subtipo: con saque en Flotante salto, «24S» cuenta como «24Sj». Vale para los códigos y para el modo simple.'}</p>
                ${prefs.sistemaCodigos === 'datavolley'
                    ? Object.values(LETRA_TIPO_DV).filter(tipo => TEMPOS_DV[tipo]?.length).map(tipo => `<div class="setting-row"><div><div class="setting-label">${TIPOS_ACCION_PISTA[tipo]?.label || tipo} (${TIPO_LETRA_DV[tipo]})</div></div><select class="form-input sub-defecto-dv" data-tipo="${tipo}" style="width:210px"><option value="">Ninguno</option>${TEMPOS_DV[tipo].map(sub => `<option value="${sub.key}" ${prefs.subtiposPorDefectoDV?.[tipo] === sub.key ? 'selected' : ''}>${sub.label}</option>`).join('')}</select></div>`).join('')
                    : Object.values(LETRA_TIPO).filter(tipo => SUBTIPOS_PISTA[tipo]?.length).map(tipo => `<div class="setting-row"><div><div class="setting-label">${TIPOS_ACCION_PISTA[tipo]?.label || tipo} (${TIPO_LETRA[tipo]})</div></div><select class="form-input sub-defecto" data-tipo="${tipo}" style="width:180px"><option value="">Ninguno</option>${SUBTIPOS_PISTA[tipo].map(sub => `<option value="${sub.key}" ${prefs.subtiposPorDefecto?.[tipo] === sub.key ? 'selected' : ''}>${sub.label} (${sub.key})</option>`).join('')}</select></div>`).join('')}
            </div>

            ${renderKeybindings('pista')}

            ${tarjetaNube()}

            <div class="card settings-card" style="margin-bottom: 16px; padding: 20px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid var(--border);">
                <h3 class="settings-section-title" style="margin-bottom: 16px; color: var(--text-primary);">📲 Tablet</h3>
                <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; gap: 16px;">
                    <div>
                        <div class="setting-label" style="font-weight: 500; margin-bottom: 4px;">Importar todos los partidos</div>
                        <div class="setting-hint" style="font-size: 13px; color: var(--text-secondary);">Elige el archivo «Exportar todos los partidos» de la tablet (puedes seleccionar varios, de distintas tablets). Los partidos se asignan solos al equipo correcto —por su id, nombre o plantilla— y los ya importados se omiten. Luego, en Equipos → «Estadísticas del equipo», verás el análisis conjunto.</div>
                    </div>
                    <button class="btn btn-primary" id="btn-importar-todo-tablet">📥 Importar</button>
                </div>
                <div id="resultado-import-tablet" style="margin-top:12px; font-size:13px; color: var(--text-secondary);"></div>
            </div>

            <div class="card settings-card" style="margin-bottom: 16px; padding: 20px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid var(--border);">
                <h3 class="settings-section-title" style="margin-bottom: 16px; color: var(--text-primary);">💾 Base de Datos (Pista)</h3>
                <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px;">
                    <div>
                        <div class="setting-label" style="font-weight: 500; margin-bottom: 4px;">Exportar copia de seguridad</div>
                        <div class="setting-hint" style="font-size: 13px; color: var(--text-secondary);">Guarda todos los datos de voleibol pista en un archivo .db</div>
                    </div>
                    <button class="btn btn-primary" id="btn-backup-db-pista">📤 Exportar</button>
                </div>
                <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <div class="setting-label" style="font-weight: 500; margin-bottom: 4px;">Restaurar copia de seguridad</div>
                        <div class="setting-hint" style="font-size: 13px; color: var(--text-secondary);">Sustituye los datos actuales de pista por una copia anterior</div>
                    </div>
                    <button class="btn btn-secondary" id="btn-restore-db-pista" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.3);">📥 Restaurar</button>
                </div>
                <div class="setting-row" style="display: flex; justify-content: space-between; align-items: center; margin-top: 16px;">
                    <div>
                        <div class="setting-label" style="font-weight: 500; margin-bottom: 4px;">Vaciar caché de vídeos de YouTube</div>
                        <div class="setting-hint" style="font-size: 13px; color: var(--text-secondary);">Borra los vídeos ya descargados (se comparte con voley playa). La próxima vez que hagan falta se volverán a descargar.</div>
                    </div>
                    <button class="btn btn-secondary" id="btn-clear-yt-cache">🗑️ Vaciar</button>
                </div>
            </div>

            <div class="card settings-card" style="padding: 20px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid var(--border);">
                <h3 class="settings-section-title" style="margin-bottom: 16px; color: var(--text-primary);">ℹ️ Acerca de VolleyStats Pista</h3>
                <div class="setting-row">
                    <p style="font-size: 14px; color: var(--text-secondary); line-height: 1.5;">
                        Módulo de scouting para voleibol indoor. <br>
                        Utiliza el sistema de evaluación DataVolley 4 para análisis estadístico avanzado.
                    </p>
                </div>
            </div>
        </div>
    `;

    bindEvents(container);
}

function bindEvents(container) {
    container.querySelector('#btn-back')?.addEventListener('click', () => {
        router.navigate('dashboard-pista');
    });

    container.querySelectorAll('.ui-opt').forEach(btn => {
        btn.addEventListener('click', () => {
            setPrefs({ uiStyle: btn.dataset.ui });
            container.querySelectorAll('.ui-opt').forEach(b => {
                b.classList.toggle('btn-primary', b === btn);
                b.classList.toggle('btn-secondary', b !== btn);
            });
            showToast('Estilo de interfaz actualizado', 'success');
        });
    });

    container.querySelectorAll('.theme-opt').forEach(btn => {
        btn.addEventListener('click', () => {
            setPrefs({ theme: btn.dataset.theme });
            
            // update UI buttons
            container.querySelectorAll('.theme-opt').forEach(b => {
                b.classList.remove('btn-primary');
                b.classList.add('btn-secondary');
            });
            btn.classList.add('btn-primary');
            btn.classList.remove('btn-secondary');
            
            showToast('Tema actualizado', 'success');
        });
    });

    container.querySelectorAll('.density-opt').forEach(btn => {
        btn.addEventListener('click', () => {
            setPrefs({ density: btn.dataset.density });
            
            container.querySelectorAll('.density-opt').forEach(b => {
                b.classList.remove('btn-primary');
                b.classList.add('btn-secondary');
            });
            btn.classList.add('btn-primary');
            btn.classList.remove('btn-secondary');
        });
    });
    container.querySelectorAll('.font-opt').forEach(btn => btn.addEventListener('click', () => {
        setPrefs({ fontScale: btn.dataset.font });
        container.querySelectorAll('.font-opt').forEach(b => b.classList.toggle('active', b === btn));
    }));
    container.querySelector('#reduce-motion')?.addEventListener('change', e => setPrefs({ reduceMotion: e.target.checked }));

    container.querySelectorAll('.accent-swatch[data-accent]').forEach(btn => {
        btn.addEventListener('click', () => {
            setPrefs({ accent: btn.dataset.accent });
            container.querySelectorAll('.accent-swatch').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
        });
    });

    const customInput = container.querySelector('#accent-custom-input');
    customInput?.addEventListener('input', (e) => {
        setPrefs({ accent: e.target.value });
        container.querySelectorAll('.accent-swatch').forEach(b => b.classList.remove('active'));
    });

    container.querySelectorAll('.codigos-opt').forEach(btn => {
        btn.addEventListener('click', () => {
            setPrefs({ sistemaCodigos: btn.dataset.codigos });
            renderPage(container);
            showToast(`Sistema de códigos cambiado a ${btn.dataset.codigos === 'datavolley' ? 'DataVolley 4' : 'VolleyStats'}`, 'success');
        });
    });
    container.querySelector('#dv-direccion-ataque')?.addEventListener('change', e => {
        setPrefs({ direccionAtaqueDV: e.target.value === 'conos' ? 'conos' : 'zonas' });
        showToast('Modo de dirección de ataque actualizado', 'success');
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
    container.querySelector('#video-seek-seconds')?.addEventListener('change', e => setPrefs({ videoSeekSeconds: Math.max(1, Math.min(60, Number(e.target.value) || 5)) }));
    container.querySelector('#video-default-speed')?.addEventListener('change', e => setPrefs({ videoDefaultSpeed: Number(e.target.value) }));
    const clampOff = (v) => Math.max(-15, Math.min(15, Math.round((Number(v) || 0) * 100) / 100));
    container.querySelector('#ia-t-auto')?.addEventListener('change', e => setPrefs({ iaTiemposAuto: e.target.checked }));
    container.querySelector('#ia-t-off-saque')?.addEventListener('change', e => setPrefs({ iaOffsetSaque: clampOff(e.target.value) }));
    container.querySelector('#ia-t-off-ataque')?.addEventListener('change', e => setPrefs({ iaOffsetAtaque: clampOff(e.target.value) }));
    container.querySelector('#ia-t-off-fin')?.addEventListener('change', e => setPrefs({ iaOffsetFinalizador: clampOff(e.target.value) }));
    container.querySelector('#player-select-mode')?.addEventListener('change', e => { setPrefs({ playerSelectMode: e.target.value }); showToast('Modo de selección actualizado', 'success'); });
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
        if (confirm('⚠️ ADVERTENCIA: Esta acción sobrescribirá todos los datos actuales de pista. ¿Deseas continuar?')) {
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
