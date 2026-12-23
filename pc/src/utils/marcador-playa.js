// Marcador del scouting de playa calculado a partir de las acciones. Sin DOM, para poder probarlo.
// Cada acción guarda el marcador que había ANTES de ella. Los clics directos sobre el marcador no
// crean acciones: son la diferencia entre el marcador guardado y el que saldría de contar, y se conservan.
import { applyScoreDelta, scoreDeltaForResult } from './scoring.js';

const CERO = { local: 0, rival: 0 };
export const esFinSet = (a) => a?.tipo_accion === 'fin_set';
const daPunto = (a) => !esFinSet(a) && ['punto', 'error', 'bloqueado'].includes(a?.resultado);

const guardado = (a) => ({ local: Number(a.marcador_local) || 0, rival: Number(a.marcador_rival) || 0 });
const resta = (a, b) => ({ local: a.local - b.local, rival: a.rival - b.rival });
const suma = (a, b) => ({ local: a.local + b.local, rival: a.rival + b.rival });
const tras = (a, marcador = guardado(a)) => (esFinSet(a) ? CERO : applyScoreDelta(marcador, scoreDeltaForResult(a.resultado)));
const setDespuesDe = (a) => (a ? Number(a.set_numero) + (esFinSet(a) ? 1 : 0) : 1);

// Set y marcador en los que se queda el partido tras la última acción.
export function estadoTrasAcciones(acciones) {
    const ultima = acciones[acciones.length - 1];
    return { set: setDespuesDe(ultima), ...(ultima ? tras(ultima) : CERO) };
}

// Quién saca tras la última acción; null si no se puede saber (principio de set).
export function saqueTrasAcciones(acciones) {
    const ultima = acciones[acciones.length - 1];
    if (!ultima || esFinSet(ultima)) return null;
    if (daPunto(ultima)) return ultima.resultado === 'punto' ? 'local' : 'rival';
    return ultima.complejo === 'K1' ? 'rival' : 'local';
}

// Si nuestra pareja empieza el punto sacando está en K2; si empieza recibiendo, en K1.
function corregirComplejo(acciones, indices) {
    const inicioDelPunto = (i) => {
        while (i > 0 && !daPunto(acciones[i - 1]) && !esFinSet(acciones[i - 1])) i--;
        return i;
    };
    const corregirDesde = (inicio) => {
        const complejo = { saque: 'K2', recepcion: 'K1' }[acciones[inicio]?.tipo_accion];
        let i = inicio;
        for (; i < acciones.length && !esFinSet(acciones[i]); i++) {
            if (complejo) acciones[i].complejo = complejo;
            if (daPunto(acciones[i])) break;
        }
        return i + 1;
    };
    indices.forEach((i) => {
        if (i < acciones.length) corregirDesde(corregirDesde(inicioDelPunto(i)));
    });
}

// Borra y/o edita acciones y recalcula el marcador de todas las siguientes.
// actual: { set, local, rival } que se ve en pantalla. cambios: { [id]: campos nuevos }.
// Devuelve la lista nueva, el estado del marcador y qué hay que guardar de cada acción modificada.
export function aplicarCambios(acciones, actual, { borrar = [], cambios = {} } = {}) {
    const borradas = new Set(borrar);
    const nuevas = [];
    const tocadas = [];
    let previaVieja = null;
    let previaNueva = null;
    let ajuste = CERO; // clics a mano pendientes de aplicar en este set
    let setAjuste = null;

    const esperado = (previa, set, marcador) => (previa && setDespuesDe(previa) === set ? tras(previa, marcador) : CERO);
    const acumular = (set, extra) => {
        ajuste = suma(set === setAjuste ? ajuste : CERO, extra);
        setAjuste = set;
    };

    acciones.forEach((vieja) => {
        const set = Number(vieja.set_numero);
        acumular(set, resta(guardado(vieja), esperado(previaVieja, set)));
        previaVieja = vieja;
        if (borradas.has(vieja.id)) {
            tocadas.push(nuevas.length);
            return;
        }
        const accion = { ...vieja, ...(cambios[vieja.id] || {}) };
        if (cambios[vieja.id]) tocadas.push(nuevas.length);
        const marcador = applyScoreDelta(esperado(previaNueva, set), ajuste);
        ajuste = CERO;
        accion.marcador_local = String(marcador.local);
        accion.marcador_rival = String(marcador.rival);
        if (esFinSet(accion) && marcador.local !== marcador.rival) accion.resultado = marcador.local > marcador.rival ? 'local' : 'rival';
        nuevas.push(accion);
        previaNueva = accion;
    });

    corregirComplejo(nuevas, tocadas);

    const estado = estadoTrasAcciones(nuevas);
    // al deshacer un fin de set se vuelve al set anterior: lo sumado a mano en el nuevo se descarta
    if (estado.set === actual.set) acumular(actual.set, resta(actual, esperado(previaVieja, actual.set)));
    if (estado.set === setAjuste) Object.assign(estado, applyScoreDelta(estado, ajuste));

    const viejas = new Map(acciones.map((a) => [a.id, a]));
    const modificadas = nuevas.flatMap((a) => {
        const vieja = viejas.get(a.id);
        const datos = Object.fromEntries(Object.keys(a).filter((k) => String(a[k] ?? '') !== String(vieja[k] ?? '')).map((k) => [k, a[k]]));
        return Object.keys(datos).length ? [{ id: a.id, datos }] : [];
    });
    return { acciones: nuevas, estado, modificadas };
}

export function setsGanados(acciones) {
    return {
        local: acciones.filter((a) => esFinSet(a) && a.resultado === 'local').length,
        rival: acciones.filter((a) => esFinSet(a) && a.resultado === 'rival').length
    };
}

// ¿Está ganado el set? A `puntos` (o `puntosDecisivo` en el tercero) con dos de ventaja.
export function setTerminado({ set, local, rival }, { puntos = 21, puntosDecisivo = 15 } = {}) {
    const meta = Number(set) >= 3 ? puntosDecisivo : puntos;
    return Math.max(local, rival) >= meta && Math.abs(local - rival) >= 2;
}

// Resultado que se guarda en el partido: los puntos mientras solo hay un set y, desde que se cierra
// el primero, los sets ganados (contando el actual si ya está ganado).
export function resultadoPartido(acciones, estado, reglas) {
    const sets = setsGanados(acciones);
    if (!sets.local && !sets.rival) return `${estado.local}-${estado.rival}`;
    if (setTerminado(estado, reglas)) sets[estado.local > estado.rival ? 'local' : 'rival']++;
    return `${sets.local}-${sets.rival}`;
}

// Cambios de campo: cada 7 puntos (5 en el tercer set), salvo si con ese punto acaba el set.
// Se deducen del marcador, así que siguen bien aunque luego se corrija una acción.
// Cada uno indica tras qué acción fue, para situarlo en el historial y en el vídeo.
export function cambiosDeCampo(acciones, reglas) {
    return acciones.flatMap((a, i) => {
        if (esFinSet(a)) return [];
        const set = Number(a.set_numero);
        const cada = set >= 3 ? 5 : 7;
        const total = (m) => m.local + m.rival;
        const alAcabar = tras(a);
        const siguiente = acciones[i + 1];
        const mismoSet = siguiente && Number(siguiente.set_numero) === set;
        const despues = mismoSet ? guardado(siguiente) : alAcabar;
        const cruza = (m) => Math.floor(total(m) / cada) > Math.floor(total(guardado(a)) / cada);
        const marcador = cruza(alAcabar) && cruza(despues) ? alAcabar : despues; // el segundo caso son puntos sumados a mano
        const acabado = setTerminado({ set, ...marcador }, reglas) || (mismoSet && esFinSet(siguiente));
        return cruza(marcador) && !acabado ? [{ tras: a.id, set, ...marcador, video_timestamp: a.video_timestamp }] : [];
    });
}

// Un resumen por set: marcador final, tramos entre cambios de campo y puntos en cada campo.
export function resumenSets(acciones, reglas) {
    const cambios = cambiosDeCampo(acciones, reglas);
    return [...new Set(acciones.map((a) => Number(a.set_numero)))].sort((a, b) => a - b).map((set) => {
        const delSet = acciones.filter((a) => Number(a.set_numero) === set);
        const ultima = delSet[delSet.length - 1];
        const final = esFinSet(ultima) ? guardado(ultima) : tras(ultima);
        let desde = CERO;
        const tramos = [...cambios.filter((c) => c.set === set), final].map(({ local, rival }) => {
            const hasta = { local, rival };
            const tramo = { hasta, parcial: resta(hasta, desde) };
            desde = hasta;
            return tramo;
        }).filter(({ parcial }) => parcial.local || parcial.rival);
        const enCampo = (resto) => tramos.filter((_, i) => i % 2 === resto).reduce((s, t) => suma(s, t.parcial), CERO);
        return { set, cerrado: esFinSet(ultima), final, tramos, campoInicial: enCampo(0), otroCampo: enCampo(1) };
    });
}
