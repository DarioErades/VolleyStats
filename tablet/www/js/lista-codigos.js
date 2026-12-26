// Historial como la «Lista de códigos» de Data Volley: una fila por código, en orden, con las
// filas automáticas (colocador, rotación y marcador) intercaladas. * = nosotros, a = rival.
// Es el mismo archivo en tablet/www/js y en pc/src/utils: si cambias uno, copia el otro.

const LETRAS = { saque: 'S', recepcion: 'R', colocacion: 'E', ataque: 'A', bloqueo: 'B', defensa: 'D', freeball: 'F' };
const NOMBRES = { saque: 'Saque', recepcion: 'Recepción', colocacion: 'Colocación', ataque: 'Ataque', bloqueo: 'Bloqueo', defensa: 'Defensa', freeball: 'Free ball' };
const TEMPO_SUBTIPO = { 'Flotante pie': 'H', 'Flotante salto': 'M', Potente: 'Q', Topspin: 'T', 'Centro (rápida)': 'Q', Pipe: 'M', 'Segundo toque': 'O' };
const NOTAS = {
  '#': 'punto o perfecta', '+': 'positiva', '!': 'exclamativa', '-': 'negativa', '/': 'barra', '=': 'error'
};
const DESTINOS = { F: 'delante', B: 'detrás', C: 'centro', P: 'pipe', S: 'colocador' };
const SUELTAS = ['tiempo_muerto', 'cambio'];

const dos = (n) => String(Number(n) || 0).padStart(2, '0');
const otro = (equipo) => (equipo === 'rival' ? 'local' : 'rival');
const prefijo = (equipo) => (equipo === 'rival' ? 'a' : '*');
const siguienteZona = (zona) => (zona === 1 ? 6 : zona - 1);

// Código original de un .dvw importado: *77EH+KEF~8B
function leerOriginal(codigo) {
  const m = /^[*a]\d{2}[SREABDF]([HMQTUNO~])[#+!\-/=](.*)$/.exec(codigo || '');
  if (!m) return null;
  const extra = m[2];
  const combi = /^[A-Z][0-9A-Z]/.test(extra) ? extra.slice(0, 2) : '';
  // sin combinación solo es de Data Volley si los huecos van con ~
  if (!combi && extra && !extra.startsWith('~')) return null;
  return { tempo: m[1] === '~' ? '' : m[1], combi, objetivo: /[FBCPS]/.test(extra[2] || '') ? extra[2] : '' };
}

function leerDetalle(a, combinaciones) {
  const subtipo = String(a.subtipo || '');
  const original = leerOriginal(a.codigo);
  if (original) return original;
  if (a.tipo_accion === 'colocacion') {
    return {
      combi: /^([A-Z][0-9A-Z])(?: ·|$)/.exec(subtipo)?.[1] || '',
      objetivo: /\(([FBCPS])\)$/.exec(subtipo)?.[1] || '',
      tempo: /\(([HMQTUNO])\)/.exec(subtipo)?.[1] || TEMPO_SUBTIPO[subtipo] || ''
    };
  }
  const combi = a.tipo_accion === 'ataque' ? /\(([A-Z][0-9A-Z])\)/.exec(subtipo)?.[1] || '' : '';
  const base = subtipo.split(' · ')[0];
  return {
    combi, objetivo: '',
    tempo: /\(([HMQTUNO])\)/.exec(subtipo)?.[1] || combinaciones[combi]?.tempo || TEMPO_SUBTIPO[base] || ''
  };
}

function leerZonas(a) {
  let origen = Number(a.zona_origen) || 0;
  let destino = Number(a.zona_destino) || 0;
  let sub = String(a.subzona_destino || '').toUpperCase();
  const cono = Number(a.cono_destino) || 0;
  // en colocación y bloqueo la única zona anotada es donde ocurre: Data Volley la pone a la derecha
  if (['colocacion', 'bloqueo'].includes(a.tipo_accion) && !destino && origen) {
    destino = origen;
    origen = 0;
    sub = /([1-9])([A-D])(?=[A-Z][0-9A-Z])/.exec(a.codigo || '')?.[2] || '';
  }
  return { origen: origen ? String(origen) : '', destino: cono ? `C${cono}` : destino ? `${destino}${sub}` : '' };
}

// Data Volley la enseña cuando la dirección se marcó con detalle (y no solo la zona)
const conTrayectoria = (a, destino) => /^[1-9][A-D]$/.test(destino) || String(a.trayectoria_colocacion || '').length > 2;

function filaAccion(a, previa, combinaciones) {
  const equipo = a.equipo === 'rival' ? 'rival' : 'local';
  const comun = { id: a.id, tiempo: Number(a.video_timestamp) || 0 };
  if (a.tipo_accion === 'rival' || a.tipo_accion === 'error_general') {
    // punto sin detallar: el código verde de Data Volley ($$ = jugador sin identificar)
    const lado = a.tipo_accion === 'rival' ? 'rival' : 'local';
    const signo = a.resultado === '#' ? '#' : '=';
    return { ...comun, clase: 'verde', texto: `${prefijo(lado)}$$&H${signo}`, titulo: a.subtipo || (signo === '#' ? 'Punto sin detallar' : 'Error sin detallar') };
  }
  const letra = LETRAS[a.tipo_accion];
  if (!letra) return { ...comun, clase: 'verde', texto: `${prefijo(equipo)}${a.tipo_accion}`, titulo: a.subtipo || '' };

  const detalle = leerDetalle(a, combinaciones);
  const zonas = leerZonas(a);
  const responde = previa && previa.equipo !== equipo && (
    (a.tipo_accion === 'recepcion' && previa.tipo === 'saque') || (['bloqueo', 'defensa'].includes(a.tipo_accion) && previa.tipo === 'ataque'));
  const tempo = detalle.tempo || (responde ? previa.tempo : '') || 'H';
  if (a.tipo_accion === 'recepcion' && responde && !zonas.origen && !zonas.destino) Object.assign(zonas, { origen: previa.origen, destino: previa.destino });

  const direccion = [zonas.origen && `desde zona ${zonas.origen}`, zonas.destino && (zonas.destino[0] === 'C' ? `a cono ${zonas.destino[1]}` : `a zona ${zonas.destino}`)].filter(Boolean).join(' ');
  return {
    ...comun, clase: 'accion', equipo, tipo: a.tipo_accion, tempo,
    texto: `${prefijo(equipo)}${dos(a.dorsal)}${letra}${tempo}${a.resultado || ''}`,
    combi: detalle.combi + detalle.objetivo, ...zonas, trayectoria: conTrayectoria(a, zonas.destino),
    titulo: [NOMBRES[a.tipo_accion], a.subtipo, detalle.objetivo && DESTINOS[detalle.objetivo] && !a.subtipo?.includes(`(${detalle.objetivo})`) ? DESTINOS[detalle.objetivo] : '', NOTAS[a.resultado], direccion].filter(Boolean).join(' · ')
  };
}

function filaSuelta(a) {
  const comun = { id: a.id, tiempo: Number(a.video_timestamp) || 0, clase: 'suelta' };
  if (a.tipo_accion === 'tiempo_muerto') {
    const equipo = /rival/i.test(a.subtipo || '') ? 'rival' : 'local';
    return { ...comun, texto: `${prefijo(equipo)}T`, titulo: 'Tiempo muerto' };
  }
  const texto = String(a.subtipo || '');
  const flecha = /(\d+)\s*->\s*(\d+)/.exec(texto);
  const sale = flecha?.[1] ?? /sale\D*(\d+)/i.exec(texto)?.[1];
  const entra = flecha?.[2] ?? /entra\D*(\d+)/i.exec(texto)?.[1] ?? a.dorsal;
  return { ...comun, texto: `${prefijo(a.equipo)}c${sale ? dos(sale) : '??'}:${dos(entra)}`, titulo: `Cambio: ${sale ? `sale #${sale}, ` : ''}entra #${entra}` };
}

// puntos: [{ set, acciones, cerrado, ganador, saqueInicio, rotacion, marcador }] en orden (ver resumirRallies).
// colocador(set, equipo) da el dorsal del colocador al empezar el set, si se sabe.
export function filasListaCodigos(puntos, finSets = [], { rotaciones = true, colocador = () => null, combinaciones = {} } = {}) {
  const filas = [];
  const zonaDe = (punto, equipo) => {
    if (equipo === 'local') return Number(punto?.rotacion) || null;
    return Number(punto?.acciones.find((a) => Number(a.rotacion_rival))?.rotacion_rival) || null;
  };
  const sets = [...new Set([...puntos.map((p) => p.set), ...finSets.map((f) => Number(f.set_numero))])].sort((a, b) => a - b);

  sets.forEach((set) => {
    const poner = (fila) => filas.push({ set, ...fila });
    const delSet = puntos.filter((p) => p.set === set);
    if (rotaciones && delSet.length) {
      ['local', 'rival'].forEach((equipo) => {
        const dorsal = colocador(set, equipo);
        const zona = zonaDe(delSet[0], equipo);
        if (dorsal) poner({ clase: 'auto colocador', texto: `${prefijo(equipo)}P${dos(dorsal)}>LUp`, titulo: `Colocador al empezar el set: #${dorsal}` });
        if (zona) poner({ clase: 'auto rotacion', texto: `${prefijo(equipo)}z${zona}>LUp`, titulo: `El colocador empieza en zona ${zona}` });
      });
    }

    delSet.forEach((punto, i) => {
      const ultimaJugada = punto.acciones.reduce((n, a, j) => (SUELTAS.includes(a.tipo_accion) ? n : j), -1);
      let previa = null;
      const cerrar = () => {
        if (!punto.cerrado || !punto.ganador || !punto.marcador) return;
        const { local, rival } = punto.marcador;
        const ids = punto.acciones.map((a) => a.id);
        poner({ clase: 'auto punto', texto: `${prefijo(punto.ganador)}p${dos(local)}:${dos(rival)}`, ids, marcador: `${local}-${rival}`, favorito: punto.acciones.every((a) => a.es_favorito), titulo: `Punto ${punto.ganador === 'local' ? 'nuestro' : 'del rival'}: ${local}-${rival}` });
        if (!rotaciones || punto.ganador !== otro(punto.saqueInicio)) return;
        const siguiente = delSet[i + 1];
        const antes = zonaDe(punto, punto.ganador);
        const zona = zonaDe(siguiente, punto.ganador) || (antes ? siguienteZona(antes) : null);
        const setTerminado = !siguiente && finSets.some((f) => Number(f.set_numero) === set);
        if (zona && !setTerminado) poner({ clase: 'auto rotacion', texto: `${prefijo(punto.ganador)}z${zona}`, titulo: `Recupera el saque y rota: colocador en zona ${zona}` });
      };
      punto.acciones.forEach((a, j) => {
        if (SUELTAS.includes(a.tipo_accion)) poner(filaSuelta(a));
        else {
          const fila = filaAccion(a, previa, combinaciones);
          poner(fila);
          if (fila.clase === 'accion') previa = fila;
        }
        if (j === ultimaJugada) cerrar();
      });
    });

    const fin = finSets.find((f) => Number(f.set_numero) === set);
    if (fin) poner({ clase: 'auto fin', id: fin.id, tiempo: Number(fin.video_timestamp) || 0, texto: `**${set}set`, titulo: `Fin del set ${set}: ${fin.marcador_local}-${fin.marcador_rival}` });
  });
  return filas;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FLECHA = '<svg class="lc-flecha" viewBox="0 0 12 8" aria-hidden="true"><path d="M0 2.6h6V0l6 4-6 4V5.4H0z"/></svg>';
const TRAYECTORIA = '<svg class="lc-trayectoria" viewBox="0 0 14 14" aria-hidden="true"><path d="M13 1 5.5 8.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M1 13 3.6 5.4 8.6 10.4z"/></svg>';

export function htmlFilasCodigos(filas, elegida = -1) {
  return filas.map((f, i) => `<div class="lc-fila ${f.clase}${i === elegida ? ' elegida' : ''}" data-lc="${i}"${f.id != null ? ` data-id="${esc(f.id)}"` : ''} title="${esc(f.titulo)}">
    <span class="lc-codigo"><b>${esc(f.texto)}</b><i>${esc(f.combi || '')}</i><span class="lc-zonas">${f.origen || f.destino ? `<span>${esc(f.origen)}</span>${FLECHA}<span>${esc(f.destino)}</span>` : ''}</span>${f.trayectoria ? TRAYECTORIA : ''}</span><span class="lc-set">${f.set}</span>
  </div>`).join('');
}
