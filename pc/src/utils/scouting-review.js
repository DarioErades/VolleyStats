// Filtros de revisión reutilizables para convertir el scouting en una lista
// accionable de jugadas que revisar con el equipo (compatible con playa y pista).

const esErrorPropio = (a) => {
    if (a.equipo === 'rival') return false;
    if (a.tipo_accion === 'rival') return false;
    if (['error', 'bloqueado'].includes(a.resultado)) return true;
    return a.resultado === '=' || (a.tipo_accion === 'ataque' && a.resultado === '/');
};

const esK1 = (a) => a.complejo === 'K1' || a.saque_inicio === 'rival' || (!a.saque_inicio && a.equipo_al_saque === 'rival');

const esPuntoPropio = (a) => {
    if (a.equipo === 'rival') return false;
    if (a.tipo_accion === 'rival') return false;
    return a.resultado === 'punto' || (a.resultado === '#' && ['ataque', 'saque', 'bloqueo'].includes(a.tipo_accion));
};

export function reviewCategories(acciones) {
    return [
        { id: 'favorites', label: 'Favoritos', count: acciones.filter(a => a.es_favorito).length },
        { id: 'errors', label: 'Errores propios', count: acciones.filter(esErrorPropio).length },
        { id: 'k1-errors', label: 'Errores K1', count: acciones.filter(a => esK1(a) && esErrorPropio(a)).length },
        { id: 'points', label: 'Puntos propios', count: acciones.filter(esPuntoPropio).length }
    ];
}

export function actionsForReview(acciones, category) {
    switch (category) {
        case 'favorites': return acciones.filter(a => a.es_favorito);
        case 'errors': return acciones.filter(esErrorPropio);
        case 'k1-errors': return acciones.filter(a => esK1(a) && esErrorPropio(a));
        case 'points': return acciones.filter(esPuntoPropio);
        default: return [];
    }
}
