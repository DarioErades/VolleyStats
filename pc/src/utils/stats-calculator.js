// calculador de estadísticas
import { porcentaje, prepararAcciones, resumenCalidad, resumenGolpes } from './modos-playa.js';

// `modo` decide con qué detalle se agrupan los golpes: 'simple' o 'avanzado'
export function calcularStats(accionesOriginales, jugador1Nombre, jugador2Nombre, modo = 'avanzado') {
    // copia de las acciones, para no mutar el estado global
    const acciones = prepararAcciones(accionesOriginales, modo);
    
    const stats = {
        jugador1: calcularStatsJugador(acciones, jugador1Nombre),
        jugador2: calcularStatsJugador(acciones, jugador2Nombre),
        general: calcularStatsGenerales(acciones)
    };
    return stats;
}

function calcularStatsJugador(acciones, jugadorNombre) {
    const accionesJugador = acciones.filter(a => a.jugador_nombre === jugadorNombre);
    // agrupamos TODAS las acciones por punto (marcador en el momento de la acción)
    const todosRallies = {};
    acciones.forEach(a => {
        const key = `${a.set_numero}-${a.marcador_local}-${a.marcador_rival}`;
        if (!todosRallies[key]) todosRallies[key] = [];
        todosRallies[key].push(a);
    });

    let fbsoPuntos = 0;
    let k1Puntos = 0;
    let k1Oportunidades = 0;

    Object.values(todosRallies).forEach(rally => {
        // solo rallies donde el jugador recibió (complejo K1)
        const recibio = rally.some(a =>
            a.tipo_accion === 'recepcion' && a.jugador_nombre === jugadorNombre
        );
        if (!recibio) return;

        k1Oportunidades++;

        // el punto puede venir de cualquier acción del rally (error rival, ataque, etc.)
        const puntoRally = rally.some(a => a.resultado === 'punto');
        if (puntoRally) {
            k1Puntos++;
            // FBSO: exactamente 1 ataque Y ese ataque fue kill directo
            const ataques = rally.filter(a => a.tipo_accion === 'ataque');
            if (ataques.length === 1 && ataques[0].resultado === 'punto') {
                fbsoPuntos++;
            }
        }
    });

    const sideOutFirstPct   = k1Oportunidades > 0 ? Math.round((fbsoPuntos / k1Oportunidades) * 100) : 0;
    const sideOutGeneralPct = k1Oportunidades > 0 ? Math.round((k1Puntos   / k1Oportunidades) * 100) : 0;

    // alias para compatibilidad con el resto del código
    const fbsoOportunidades = k1Oportunidades;
    const transOportunidades = 0;
    const transPuntos = 0;
    const sideOutTransPct = sideOutGeneralPct;
    const totalK1  = k1Oportunidades;
    const puntosK1 = k1Puntos;

    // Marcar ataques con fase (K1 vs K2)
    const ralliesAll = {};
    acciones.forEach(a => {
        const key = `${a.set_numero}-${a.marcador_local}-${a.marcador_rival}`;
        if (!ralliesAll[key]) ralliesAll[key] = [];
        ralliesAll[key].push(a);
    });

    Object.values(ralliesAll).forEach(rally => {
        let firstAttackDone = false;
        rally.forEach(a => {
            if (a.tipo_accion === 'ataque') {
                if (a.complejo === 'K1' && !firstAttackDone) {
                    a._fase = 'K1';
                    firstAttackDone = true;
                } else {
                    a._fase = 'K2';
                }
            }
        });
    });

    // distribucion de ataques
    const ataques = accionesJugador.filter(a => a.tipo_accion === 'ataque');
    const distribucionAtaquesGeneral = {};
    const distribucionAtaquesK1 = {};
    const distribucionAtaquesK2 = {};
    
    ataques.forEach(a => {
        const sub = a.subtipo || 'Sin definir';
        const isK1 = a._fase === 'K1';
        
        // General
        if (!distribucionAtaquesGeneral[sub]) distribucionAtaquesGeneral[sub] = { total: 0, puntos: 0, errores: 0 };
        distribucionAtaquesGeneral[sub].total++;
        if (a.resultado === 'punto') distribucionAtaquesGeneral[sub].puntos++;
        if (a.resultado === 'error') distribucionAtaquesGeneral[sub].errores++;

        // K1
        if (isK1) {
            if (!distribucionAtaquesK1[sub]) distribucionAtaquesK1[sub] = { total: 0, puntos: 0, errores: 0 };
            distribucionAtaquesK1[sub].total++;
            if (a.resultado === 'punto') distribucionAtaquesK1[sub].puntos++;
            if (a.resultado === 'error') distribucionAtaquesK1[sub].errores++;
        } 
        // K2
        else {
            if (!distribucionAtaquesK2[sub]) distribucionAtaquesK2[sub] = { total: 0, puntos: 0, errores: 0 };
            distribucionAtaquesK2[sub].total++;
            if (a.resultado === 'punto') distribucionAtaquesK2[sub].puntos++;
            if (a.resultado === 'error') distribucionAtaquesK2[sub].errores++;
        }
    });

    // distribucion de saques
    const saques = accionesJugador.filter(a => a.tipo_accion === 'saque');
    const distribucionSaques = {};
    saques.forEach(a => {
        const sub = a.subtipo || 'Sin definir';
        if (!distribucionSaques[sub]) {
            distribucionSaques[sub] = { total: 0, puntos: 0, errores: 0 };
        }
        distribucionSaques[sub].total++;
        if (a.resultado === 'punto') distribucionSaques[sub].puntos++;
        if (a.resultado === 'error') distribucionSaques[sub].errores++;
    });

    // rendimiento según el tipo de saque (los partidos antiguos no lo tienen anotado)
    const saquesPorTipo = {};
    saques.forEach(a => {
        const tipo = a.tipo_saque || 'Sin anotar';
        const datos = saquesPorTipo[tipo] ||= { total: 0, puntos: 0, errores: 0, fueraSistema: 0 };
        datos.total++;
        if (a.resultado === 'punto') datos.puntos++;
        if (a.resultado === 'error') datos.errores++;
        if (a.subtipo === 'Fuera de Sistema') datos.fueraSistema++;
    });

    // calidad de recepcion promedio
    const recepciones = accionesJugador.filter(a => a.tipo_accion === 'recepcion');
    let calidadRecepcion = 0;
    let totalRecepciones = recepciones.length;
    const distribucionRecepcion = {};
    recepciones.forEach(a => {
        const sub = a.subtipo || 'Sin definir';
        if (!distribucionRecepcion[sub]) distribucionRecepcion[sub] = 0;
        distribucionRecepcion[sub]++;

        const match = (a.subtipo || '').match(/\((\d+)\)/);
        if (match) calidadRecepcion += parseInt(match[1]);
    });
    // en sistema: perfectas y buenas
    const recepcionesEnSistema = recepciones.filter(a => ['Perfecta (3)', 'Buena (2)'].includes(a.subtipo)).length;
    // Sacamos la media sobre 10 (asumiendo que 3 es la nota máxima por acción)
    const recepcionPromedio = totalRecepciones > 0 ? ((calidadRecepcion / totalRecepciones) * (10 / 3)).toFixed(1) : '0.0';

    // eficacia de ataque
    const killsAtaque = ataques.filter(a => a.resultado === 'punto').length;
    const erroresAtaque = ataques.filter(a => a.resultado === 'error').length;
    const totalAtaques = ataques.length;
    const eficaciaAtaque = totalAtaques > 0 ? Math.round(((killsAtaque - erroresAtaque) / totalAtaques) * 100) : 0;

    // bloqueos
    const bloqueos = accionesJugador.filter(a => a.tipo_accion === 'bloqueo');
    const distribucionBloqueos = {};
    bloqueos.forEach(a => {
        const sub = a.subtipo || 'Sin definir';
        if (!distribucionBloqueos[sub]) distribucionBloqueos[sub] = 0;
        distribucionBloqueos[sub]++;
    });

    // defensas
    const defensas = accionesJugador.filter(a => a.tipo_accion === 'defensa');
    let calidadDefensa = 0;
    let defensasPuntuadas = 0;
    let erroresDefensa = 0;
    defensas.forEach(a => {
        if (a.resultado === 'neutra') return; // las neutras no cuentan para la media
        if (a.resultado === 'error') {
            erroresDefensa++;
        } else {
            const match = (a.subtipo || '').match(/\((\d+)\)/);
            if (match) {
                calidadDefensa += parseInt(match[1]);
                defensasPuntuadas++;
            }
        }
    });
    const defensaPromedio = defensasPuntuadas > 0 ? (calidadDefensa / defensasPuntuadas).toFixed(1) : '0.0';

    // golpes mas repetidos (solo ataques, ignoramos los fallos)
    const golpesRepetidosGeneral = {};
    const golpesRepetidosK1 = {};
    const golpesRepetidosK2 = {};
    
    ataques.forEach(a => {
        if (a.resultado === 'error') return; // si es fallo no cuenta
        const key = a.subtipo || 'Sin definir';
        
        if (!golpesRepetidosGeneral[key]) golpesRepetidosGeneral[key] = 0;
        golpesRepetidosGeneral[key]++;
        
        if (a._fase === 'K1') {
            if (!golpesRepetidosK1[key]) golpesRepetidosK1[key] = 0;
            golpesRepetidosK1[key]++;
        } else {
            if (!golpesRepetidosK2[key]) golpesRepetidosK2[key] = 0;
            golpesRepetidosK2[key]++;
        }
    });

    // ordenamos por frecuencia
    const getTop8 = (dict) => Object.entries(dict).sort((a, b) => b[1] - a[1]).slice(0, 8);
    
    const golpesOrdenadosGeneral = getTop8(golpesRepetidosGeneral);
    const golpesOrdenadosK1 = getTop8(golpesRepetidosK1);
    const golpesOrdenadosK2 = getTop8(golpesRepetidosK2);

    return {
        totalAcciones: accionesJugador.length,
        sideOutFirstPct,
        fbsoPuntos,
        fbsoOportunidades,
        sideOutTransPct,
        transPuntos,
        transOportunidades,
        puntosK1: k1Puntos,
        totalK1: k1Oportunidades,
        distribucionAtaquesGeneral,
        distribucionAtaquesK1,
        distribucionAtaquesK2,
        distribucionSaques,
        saquesPorTipo,
        recepcionPromedio: parseFloat(recepcionPromedio),
        totalRecepciones: recepciones.length,
        distribucionRecepcion,
        recepcionesEnSistema,
        recepcionEnSistemaPct: porcentaje(recepcionesEnSistema, totalRecepciones),
        golpes: resumenGolpes(ataques),
        defensa: resumenCalidad(accionesJugador, 'defensa'),
        colocacion: resumenCalidad(accionesJugador, 'colocacion'),
        defensasPuntuadas,
        eficaciaAtaque,
        totalAtaques: ataques.length,
        killsAtaque,
        erroresAtaque,
        distribucionBloqueos,
        totalBloqueos: bloqueos.length,
        defensaPromedio,
        erroresDefensa,
        golpesMasRepetidosGeneral: golpesOrdenadosGeneral,
        golpesMasRepetidosK1: golpesOrdenadosK1,
        golpesMasRepetidosK2: golpesOrdenadosK2,
        puntosDirectos: accionesJugador.filter(a => a.resultado === 'punto' && ['ataque', 'saque', 'bloqueo'].includes(a.tipo_accion)).length,
        erroresPropios: accionesJugador.filter(a => (a.resultado === 'error' || a.resultado === 'bloqueado') && ['ataque', 'saque', 'recepcion', 'defensa', 'colocacion', 'bloqueo'].includes(a.tipo_accion)).length
    };
}

function calcularStatsGenerales(acciones) {
    const totalAcciones = acciones.length;
    const puntos = acciones.filter(a => a.resultado === 'punto').length;
    const errores = acciones.filter(a => a.resultado === 'error').length;

    // side-out general del equipo rival
    const accionesK1 = acciones.filter(a => a.complejo === 'K1');
    const puntosK1 = accionesK1.filter(a => a.resultado === 'punto').length;
    const sideOutGeneral = accionesK1.length > 0
        ? Math.round((puntosK1 / accionesK1.length) * 100)
        : 0;

    // Calcular puntos totales y perdidos del equipo sumando marcadores de cada set
    const sets = [...new Set(acciones.map(a => a.set_numero))];
    let puntosTotalesEquipo = 0;
    let puntosPerdidosEquipo = 0;
    sets.forEach(s => {
        const accionesSet = acciones.filter(a => a.set_numero === s);
        if (accionesSet.length === 0) return;
        const lastAction = accionesSet[accionesSet.length - 1];
        
        let maxLocal = parseInt(lastAction.marcador_local) || 0;
        let maxRival = parseInt(lastAction.marcador_rival) || 0;
        
        // Si la última acción no fue fin_set pero dio punto o error, ajustamos el marcador final del set
        if (lastAction.tipo_accion !== 'fin_set') {
            if (lastAction.resultado === 'punto') maxLocal += 1;
            else if (lastAction.resultado === 'error' || lastAction.resultado === 'bloqueado') maxRival += 1;
        }
        puntosTotalesEquipo += maxLocal;
        puntosPerdidosEquipo += maxRival;
    });

    const aciertosRival = acciones.filter(a => a.tipo_accion === 'rival' && a.subtipo === 'Acierto Rival').length;
    const erroresRival = acciones.filter(a => a.tipo_accion === 'rival' && a.subtipo === 'Error Rival').length;
    
    // Errores propios totales del equipo (J1 + J2 + generales)
    // Contamos cualquier acción propia con resultado error/bloqueado
    const erroresPropiosEquipo = acciones.filter(a => 
        (a.resultado === 'error' || a.resultado === 'bloqueado') && 
        ['ataque', 'saque', 'recepcion', 'defensa', 'colocacion', 'bloqueo', 'error_general'].includes(a.tipo_accion)
    ).length;

    return {
        totalAcciones,
        puntos,
        errores,
        sideOutGeneral,
        erroresRival,
        aciertosRival,
        puntosTotalesEquipo,
        puntosPerdidosEquipo,
        erroresPropiosEquipo
    };
}

// detectar patrones automaticamente
export function detectarPatrones(acciones, jugador1Nombre, jugador2Nombre) {
    const patrones = [];

    [jugador1Nombre, jugador2Nombre].forEach((nombre) => {
        const accionesJ = acciones.filter(a => a.jugador_nombre === nombre);
        const ataques = accionesJ.filter(a => a.tipo_accion === 'ataque');

        // patron: tipo de ataque favorito
        if (ataques.length >= 3) {
            const subtipos = {};
            ataques.forEach(a => {
                const sub = a.subtipo || 'desconocido';
                subtipos[sub] = (subtipos[sub] || 0) + 1;
            });
            const favorito = Object.entries(subtipos).sort((a, b) => b[1] - a[1])[0];
            const pct = Math.round((favorito[1] / ataques.length) * 100);
            if (pct >= 40) {
                patrones.push({
                    icon: 'objetivo',
                    text: `${nombre} usa "${favorito[0]}" en el ${pct}% de sus ataques`
                });
            }
        }



        // patron: errores frecuentes
        const errores = accionesJ.filter(a => a.resultado === 'error');
        const totalJ = accionesJ.length || 1;
        const pctErrores = Math.round((errores.length / totalJ) * 100);
        if (pctErrores >= 30 && errores.length >= 3) {
            patrones.push({
                icon: 'aviso',
                text: `${nombre} tiene una tasa de error alta (${pctErrores}%)`
            });
        }

        // patron: side-out
        const k1 = accionesJ.filter(a => a.complejo === 'K1');
        const puntosK1 = k1.filter(a => a.resultado === 'punto').length;
        if (k1.length >= 5) {
            const soRate = Math.round((puntosK1 / k1.length) * 100);
            if (soRate >= 75) {
                patrones.push({
                    icon: 'racha',
                    text: `${nombre} tiene un side-out excelente (${soRate}%)`
                });
            } else if (soRate <= 40) {
                patrones.push({
                    icon: 'bajada',
                    text: `${nombre} tiene un side-out bajo (${soRate}%) - punto débil`
                });
            }
        }
    });

    return patrones;
}
