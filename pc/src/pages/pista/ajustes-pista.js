import { router } from '../../router.js';
import { showToast } from '../../utils/helpers.js';
import { getPrefs, savePrefs as setPrefs, applyPrefs as applyTheme, ACCENT_PRESETS } from '../../utils/theme.js';
import { renderKeybindings, bindKeybindings } from '../../utils/settings-ui.js';
import { SUBTIPOS_PISTA, TIPOS_ACCION_PISTA } from '../../utils/constants-pista.js';
import { LETRA_TIPO, TIPO_LETRA, LETRA_TIPO_DV, TIPO_LETRA_DV, TEMPOS_DV } from '../../utils/codigos-pista.js';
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
                <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:12px;">
                    <h3 class="settings-section-title" style="margin:0;">⌨️ Sistema de códigos</h3>
                    <button type="button" class="btn btn-sm btn-secondary" id="btn-abrir-guia-codigos">📖 Guía completa y cursos DataVolley</button>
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
    container.querySelector('#video-seek-seconds')?.addEventListener('change', e => setPrefs({ videoSeekSeconds: Math.max(1, Math.min(60, Number(e.target.value) || 5)) }));
    container.querySelector('#video-default-speed')?.addEventListener('change', e => setPrefs({ videoDefaultSpeed: Number(e.target.value) }));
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
