// Un partido mientras se anota: acciones, marcador, saque y sets. Sin DOM, para poder probarlo.
// Las reglas del marcador y las opciones de cada acción son las de la app del PC.
import { TIPOS_SAQUE, SUBTIPOS } from '../../pc/src/utils/constants.js';
import { pasoAsistente } from '../../pc/src/utils/modos-playa.js';
import { applyScoreDelta, scoreDeltaForResult } from '../../pc/src/utils/scoring.js';
import { aplicarCambios, esFinSet, estadoTrasAcciones, resultadoPartido, saqueTrasAcciones, setTerminado } from '../../pc/src/utils/marcador-playa.js';

const PUNTOS_SUELTOS = {
    'acierto-rival': { tipo: 'rival', subtipo: 'Acierto Rival', resultado: 'error' },
    'error-rival': { tipo: 'rival', subtipo: 'Error Rival', resultado: 'punto' },
    'error-propio': { tipo: 'error_general', subtipo: 'Error', resultado: 'error' }
};
const DE_LA_PAREJA = (a) => !['rival', 'error_general', 'fin_set'].includes(a.tipo_accion);
const cierraPunto = (a) => esFinSet(a) || ['punto', 'error', 'bloqueado'].includes(a.resultado);

// api: funciones de la base de datos. prefs: función que da los ajustes. recordado: lo que devolvió
// paraRecordar() la última vez. segundo: función que da el segundo del vídeo.
export function crearPartida({ partido, acciones, api, prefs, recordado, segundo = () => 0 }) {
    const p = { partido, acciones, jugador: partido.jugador1_nombre, set: 1, local: 0, rival: 0, saque: 'local', saques: {} };

    const reglas = () => ({ puntos: prefs().puntosSet, puntosDecisivo: prefs().puntosSetDecisivo });
    const marcador = () => ({ set: p.set, local: p.local, rival: p.rival });
    const ultima = () => p.acciones[p.acciones.length - 1];
    const avanzado = () => prefs().modoEstadisticas === 'avanzado';
    const companero = (nombre) => (nombre === partido.jugador1_nombre ? partido.jugador2_nombre : partido.jugador1_nombre);
    const tipoSaque = () => p.saques[p.jugador] || TIPOS_SAQUE[0].label;

    function restaurar() {
        const estado = estadoTrasAcciones(acciones);
        p.saque = saqueTrasAcciones(acciones) || prefs().saqueInicial;
        if (recordado && recordado.ultima === (ultima()?.id ?? null)) {
            Object.assign(estado, { set: recordado.set, local: recordado.local, rival: recordado.rival });
            p.saque = recordado.saque;
        } else if (!acciones.some(esFinSet)) {
            // con un solo set, el resultado guardado son sus puntos, también los sumados a mano
            const puntos = String(partido.resultado || '').match(/^(\d+)-(\d+)$/);
            if (puntos) Object.assign(estado, { local: Number(puntos[1]), rival: Number(puntos[2]) });
        }
        Object.assign(p, estado);
        acciones.forEach(a => { if (a.tipo_saque) p.saques[a.jugador_nombre] = a.tipo_saque; });
        Object.assign(p.saques, recordado?.saques);
    }

    async function guardar() {
        partido.resultado = resultadoPartido(p.acciones, marcador(), reglas());
        await api.updatePartido(partido.id, { resultado: partido.resultado });
    }

    function sumar(equipo, cuanto) {
        Object.assign(p, applyScoreDelta(marcador(), { local: 0, rival: 0, [equipo]: cuanto }));
        if (cuanto > 0) p.saque = equipo;
    }

    async function anadir(campos) {
        const accion = {
            partido_id: partido.id, jugador_nombre: partido.jugador1_nombre, complejo: p.saque === 'rival' ? 'K1' : 'K2',
            subtipo: '', set_numero: p.set, marcador_local: String(p.local), marcador_rival: String(p.rival),
            video_timestamp: segundo(), zona_campo: '', tipo_saque: '', detalle: '', ...campos
        };
        accion.id = await api.createAccion(accion);
        p.acciones.push(accion);
        const punto = scoreDeltaForResult(accion.resultado);
        if (punto.local) sumar('local', 1);
        if (punto.rival) sumar('rival', 1);
        return accion;
    }

    // El compañero ataca justo después de la recepción o la defensa, sin colocación
    function esSegundoToque() {
        for (let i = p.acciones.length - 1; i >= 0 && !cierraPunto(p.acciones[i]); i--) {
            const a = p.acciones[i];
            if (DE_LA_PAREJA(a)) return ['recepcion', 'defensa'].includes(a.tipo_accion) && a.jugador_nombre !== p.jugador;
        }
        return false;
    }

    restaurar();

    return Object.assign(p, {
        reglas,
        marcador,
        avanzado,
        tipoSaque,
        setGanado: () => setTerminado(marcador(), reglas()),
        paraRecordar: () => ({ ...marcador(), saque: p.saque, saques: p.saques, ultima: ultima()?.id ?? null, cuando: Date.now() }),

        // Con qué debe empezar el punto, o null si ya está en juego
        primerToque: () => (!ultima() || cierraPunto(ultima()) ? (p.saque === 'local' ? 'saque' : 'recepcion') : null),

        // Opciones que hay que enseñar para una acción según lo ya elegido
        paso(tipo, elegido) {
            if (tipo !== 'recepcion') return pasoAsistente(tipo, avanzado() ? 'avanzado' : 'simple', elegido);
            return {
                titulo: 'Cómo queda',
                opciones: SUBTIPOS.recepcion.map(({ label }) => ({ label, subtipo: label, resultado: label === 'Error (0)' ? 'error' : 'continuidad' })),
                sinDetallar: avanzado()
            };
        },

        async registrar(tipo, { subtipo = '', detalle = '', resultado = 'continuidad' }) {
            const accion = await anadir({
                tipo_accion: tipo,
                jugador_nombre: p.jugador,
                subtipo: tipo === 'ataque' && subtipo && esSegundoToque() ? `${subtipo} (2º Toque)` : subtipo,
                detalle,
                resultado,
                tipo_saque: tipo === 'saque' && avanzado() ? tipoSaque() : ''
            });
            if (prefs().pasarAlOtroJugador && ['recepcion', 'colocacion'].includes(tipo) && resultado === 'continuidad') p.jugador = companero(p.jugador);
            await guardar();
            return accion;
        },

        async puntoSuelto(cual) {
            const { tipo, subtipo, resultado } = PUNTOS_SUELTOS[cual];
            const accion = await anadir({ tipo_accion: tipo, subtipo, resultado });
            await guardar();
            return accion;
        },

        async corregirMarcador(equipo, cuanto) {
            sumar(equipo, cuanto);
            await guardar();
        },

        async cerrarSet() {
            const ganador = p.local > p.rival ? 'local' : 'rival';
            await anadir({ tipo_accion: 'fin_set', complejo: 'K1', subtipo: 'Ganador Set', resultado: ganador });
            Object.assign(p, { set: p.set + 1, local: 0, rival: 0, saque: prefs().saqueInicial });
            await guardar();
        },

        // Borra o edita acciones y pone al día el marcador de todas las siguientes
        async modificar({ borrar = [], cambios = {} }) {
            const antes = ultima();
            const { acciones: nuevas, estado, modificadas } = aplicarCambios(p.acciones, marcador(), { borrar, cambios });
            for (const id of borrar) await api.deleteAccion(id);
            for (const { id, datos } of modificadas) await api.updateAccion(id, datos);
            p.acciones = nuevas;
            Object.assign(p, estado);
            const ahora = ultima();
            if (ahora?.id !== antes?.id) {
                // quien sacaba en la última acción borrada; el último punto de un set lo hace quien lo gana
                p.saque = esFinSet(antes) ? antes.resultado : (antes.complejo === 'K1' ? 'rival' : 'local');
            } else if (ahora?.resultado !== antes?.resultado) {
                p.saque = saqueTrasAcciones(nuevas) || prefs().saqueInicial;
            }
            await guardar();
        },

        async deshacer() {
            const accion = ultima();
            if (!accion) return null;
            await this.modificar({ borrar: [accion.id] });
            if (DE_LA_PAREJA(accion)) p.jugador = accion.jugador_nombre;
            return accion;
        },

        async favorito(ids) {
            const elegidas = p.acciones.filter(a => ids.includes(a.id));
            const valor = elegidas.every(a => a.es_favorito) ? 0 : 1;
            for (const accion of elegidas) {
                accion.es_favorito = valor;
                await api.updateAccion(accion.id, { es_favorito: valor });
            }
        }
    });
}

// Acciones agrupadas por puntos, con los fines de set entre medias
export function agruparPuntos(acciones) {
    const grupos = [];
    let abierto = null;
    acciones.forEach((accion, i) => {
        if (esFinSet(accion)) {
            grupos.push({ finSet: accion });
            abierto = null;
            return;
        }
        if (!abierto) grupos.push(abierto = { acciones: [] });
        abierto.acciones.push(accion);
        const siguiente = acciones[i + 1];
        const cambiaMarcador = siguiente && (siguiente.marcador_local !== accion.marcador_local || siguiente.marcador_rival !== accion.marcador_rival);
        if (cierraPunto(accion) || cambiaMarcador || siguiente?.tipo_accion === 'saque') abierto = null;
    });
    return grupos;
}
