// Ajustes de móvil y tablet: los de la app del PC que tienen sentido sin teclado ni ratón.
import iniciarSql from '../plataforma/sql.js';
import { getDB } from '../../../pc/src/database.js';
import { router } from '../../../pc/src/router.js';
import { showToast } from '../../../pc/src/utils/helpers.js';
import { ACCENT_PRESETS, getPrefs, savePrefs } from '../../../pc/src/utils/theme.js';
import { MODOS } from '../../../pc/src/utils/modos-playa.js';
import { fusionarCopia } from '../copias.js';
import { elegirArchivo, entregarArchivo } from '../plataforma/archivos.js';

const fila = (titulo, ayuda, control) => `
    <div class="ajuste-fila">
        <div><div class="ajuste-titulo">${titulo}</div>${ayuda ? `<div class="ajuste-ayuda">${ayuda}</div>` : ''}</div>
        ${control}
    </div>`;
const opciones = (pref, lista) => `
    <div class="segmentos" role="group">${lista.map(([valor, texto]) => `
        <button data-pref="${pref}" data-valor="${valor}" aria-pressed="${getPrefs()[pref] === valor}">${texto}</button>`).join('')}
    </div>`;
const interruptor = (pref, nombre) => `
    <label class="toggle-switch"><input type="checkbox" data-pref="${pref}" aria-label="${nombre}" ${getPrefs()[pref] ? 'checked' : ''}><span class="toggle-slider"></span></label>`;
const numero = (pref, nombre) => `
    <input type="number" inputmode="numeric" class="form-input ajuste-puntos" min="1" max="99" data-pref="${pref}" aria-label="${nombre}" value="${getPrefs()[pref]}">`;

export function registrarAjustes() {
    router.register('ajustes', (contenido) => {
        contenido.innerHTML = `
            <div class="ajustes-movil">
                <h1 class="page-title">Ajustes</h1>
                <section class="card">
                    <h2>Al anotar</h2>
                    ${fila('Modo de estadísticas', 'Simple: uno o dos toques por acción. Avanzado: golpe, dirección y cómo queda cada balón.', opciones('modoEstadisticas', Object.entries(MODOS)))}
                    ${fila('Pasar solo al otro jugador', 'Tras una recepción o una colocación que no es error.', interruptor('pasarAlOtroJugador', 'Pasar solo al otro jugador'))}
                    ${fila('Avisar si el punto no empieza bien', 'Pregunta si el primer toque no es el saque o la recepción que toca.', interruptor('avisarPrimerToque', 'Avisar si el punto no empieza bien'))}
                    ${fila('Avisar cuando el set esté ganado', '', interruptor('avisarFinSet', 'Avisar cuando el set esté ganado'))}
                </section>
                <section class="card">
                    <h2>Reglas del partido</h2>
                    ${fila('Saque al empezar cada set', '', opciones('saqueInicial', [['local', 'Nosotros'], ['rival', 'Rival']]))}
                    ${fila('Puntos por set', '', numero('puntosSet', 'Puntos por set'))}
                    ${fila('Puntos del tercer set', '', numero('puntosSetDecisivo', 'Puntos del tercer set'))}
                </section>
                <section class="card">
                    <h2>Aspecto</h2>
                    ${fila('Tema', 'El claro se lee mejor al sol.', opciones('theme', [['dark', 'Oscuro'], ['light', 'Claro'], ['auto', 'Automático']]))}
                    ${fila('Color', '', `<div class="colores">${ACCENT_PRESETS.map(c => `<button data-accent="${c.value}" style="background:${c.value}" aria-label="${c.name}" aria-pressed="${getPrefs().accent === c.value}"></button>`).join('')}</div>`)}
                </section>
                <section class="card">
                    <h2>Pasar partidos entre el PC y este dispositivo</h2>
                    <p class="ajuste-ayuda">Los partidos se guardan solo en este dispositivo. Exporta una copia de vez en cuando para no perderlos.</p>
                    ${fila('Traer partidos', 'Elige una copia (.db) hecha en el PC o en otro dispositivo. Se añaden los que falten y no se borra nada.', '<button class="btn btn-primary" id="traer">Traer</button>')}
                    ${fila('Exportar una copia', 'Guarda todos los partidos de este dispositivo en un archivo .db.', '<button class="btn btn-secondary" id="exportar">Exportar</button>')}
                    <p class="ajuste-ayuda ajuste-aviso">Al restaurar esa copia en el PC se sustituyen los partidos que haya allí. Trae antes aquí los del PC para que la copia los lleve todos.</p>
                </section>
            </div>`;
        conectar(contenido);
    });
}

function conectar(contenido) {
    contenido.querySelectorAll('button[data-pref]').forEach(boton => boton.addEventListener('click', () => {
        savePrefs({ [boton.dataset.pref]: boton.dataset.valor });
        boton.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === boton)));
    }));
    contenido.querySelectorAll('input[type="checkbox"][data-pref]').forEach(input => input.addEventListener('change', () => savePrefs({ [input.dataset.pref]: input.checked })));
    contenido.querySelectorAll('input[type="number"][data-pref]').forEach(input => input.addEventListener('change', () => {
        const valor = Math.min(99, Math.max(1, Math.round(Number(input.value)) || getPrefs()[input.dataset.pref]));
        input.value = valor;
        savePrefs({ [input.dataset.pref]: valor });
    }));
    contenido.querySelectorAll('[data-accent]').forEach(boton => boton.addEventListener('click', () => {
        savePrefs({ accent: boton.dataset.accent });
        boton.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === boton)));
    }));
    contenido.querySelector('#traer').addEventListener('click', traer);
    contenido.querySelector('#exportar').addEventListener('click', () => {
        const fecha = new Date().toISOString().slice(0, 10);
        return entregarArchivo(`volleystats_movil_${fecha}.db`, getDB().rawDb.export());
    });
}

async function traer() {
    const archivo = await elegirArchivo();
    if (!archivo) return;
    let origen;
    try {
        const SQL = await iniciarSql();
        origen = new SQL.Database(new Uint8Array(await archivo.arrayBuffer()));
        const { nuevos, repetidos } = fusionarCopia(getDB().rawDb, origen);
        getDB().save();
        const yaEstaban = repetidos ? ` ${repetidos} ya estaban y se han dejado igual.` : '';
        showToast(`${nuevos === 1 ? '1 partido añadido' : `${nuevos} partidos añadidos`}.${yaEstaban}`, 'success');
        if (nuevos) router.navigate('dashboard');
    } catch (error) {
        const noEsBase = /not a database|malformed/i.test(error.message);
        showToast(noEsBase ? 'Este archivo no es una copia de VolleyStats' : error.message, 'error');
    } finally {
        origen?.close();
    }
}
