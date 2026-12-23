// Unir jugadores duplicados: la misma persona con dos dorsales (cambió de número o se apuntó mal)
// o con el nombre escrito de varias formas. Todo son funciones puras sobre los documentos.

export const normalizarNombre = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const palabras = (s) => new Set(normalizarNombre(s).split(' ').filter((p) => p.length > 1 && !/^\d+$/.test(p) && p !== 'jugador'));
export const nombreCompleto = (j) => [j?.nombre, j?.apellidos].filter(Boolean).join(' ').trim();

// Dos nombres son de la misma persona si uno está vacío o comparten alguna palabra ("Saulo" ~ "Saulo Gasco").
export function nombresCompatibles(a, b) {
  const pa = palabras(a); const pb = palabras(b);
  if (!pa.size || !pb.size) return true;
  return [...pa].some((p) => pb.has(p));
}

const esLocal = (a) => a.equipo !== 'rival';

// Dorsales que usa nuestro equipo en un partido: plantilla, acciones, alineaciones, cambios y tiempo jugado.
export function dorsalesUsados(doc) {
  const usados = new Set();
  (doc.roster || []).forEach((j) => usados.add(Number(j.dorsal)));
  (doc.acciones || []).filter(esLocal).forEach((a) => {
    if (Number(a.dorsal)) usados.add(Number(a.dorsal));
    const m = /Entra #(\d+), Sale #(\d+)/.exec(a.subtipo || '');
    if (m) { usados.add(Number(m[1])); usados.add(Number(m[2])); }
  });
  try { Object.values(JSON.parse(doc.partido?.rotaciones_iniciales || '{}')).forEach((set) => Object.values(set || {}).forEach((d) => usados.add(Number(d)))); } catch { /* sin alineaciones */ }
  try { Object.keys(JSON.parse(doc.partido?.tiempo_jugado || 'null') || {}).forEach((d) => usados.add(Number(d))); } catch { /* sin tiempo */ }
  usados.delete(0);
  return usados;
}

// Cambia el dorsal `de` por `en` en un partido. Devuelve { cambia, motivo }:
// no se toca si el partido no usa `de` o si `en` ya es de otro jugador en ese partido.
export function cambiarDorsalPartido(doc, tablet, de, en, nombre) {
  const usados = dorsalesUsados(doc);
  if (!usados.has(de)) return { cambia: false, motivo: 'no juega con ese dorsal' };
  const rosterDe = (doc.roster || []).find((j) => Number(j.dorsal) === de);
  if (rosterDe && nombre && !nombresCompatibles(nombreCompleto(rosterDe), nombre)) {
    return { cambia: false, motivo: `en ese partido el ${de} es ${nombreCompleto(rosterDe)}` };
  }
  if (usados.has(en)) return { cambia: false, motivo: `el ${en} lo lleva otro jugador en ese partido` };
  (doc.roster || []).forEach((j) => { if (Number(j.dorsal) === de) j.dorsal = en; });
  (doc.acciones || []).filter(esLocal).forEach((a) => {
    if (Number(a.dorsal) === de) a.dorsal = en;
    if (a.codigo && new RegExp(`^\\*?0?${de}(?=\\D)`).test(a.codigo)) a.codigo = a.codigo.replace(new RegExp(`^(\\*?)0?${de}`), `$1${en}`);
    if (a.subtipo && /Entra #\d+, Sale #\d+/.test(a.subtipo)) a.subtipo = a.subtipo.replace(new RegExp(`#${de}(?!\\d)`, 'g'), `#${en}`);
  });
  const p = doc.partido || {};
  try {
    const rot = JSON.parse(p.rotaciones_iniciales || '{}');
    Object.values(rot).forEach((set) => Object.keys(set || {}).forEach((pos) => { if (Number(set[pos]) === de) set[pos] = en; }));
    p.rotaciones_iniciales = JSON.stringify(rot);
  } catch { /* sin alineaciones */ }
  try {
    const t = JSON.parse(p.tiempo_jugado || 'null');
    if (t && t[de] !== undefined) { t[en] = t[de]; delete t[de]; p.tiempo_jugado = JSON.stringify(t); }
  } catch { /* sin tiempo */ }
  // Partido apuntado en la tablet: su plantilla lleva el dorsal (los eventos van por id de jugador).
  if (tablet?.roster) tablet.roster.forEach((j) => { if (Number(j.dorsal) === de) j.dorsal = typeof j.dorsal === 'string' ? String(en) : en; });
  return { cambia: true };
}

// ¿`nuevo` es un nombre más completo que `actual` de la misma persona? (nunca se acorta un nombre)
export function completaNombre(actual, nuevo) {
  if (!nuevo || normalizarNombre(actual) === normalizarNombre(nuevo) || !nombresCompatibles(actual, nuevo)) return false;
  const pa = palabras(actual).size; const pn = palabras(nuevo).size;
  return pn > pa || (pn === pa && nuevo.trim().length > String(actual || '').trim().length);
}

// Pone en las plantillas del partido el nombre más completo de cada dorsal cuando es la misma persona.
export function unificarNombresPartido(doc, tablet, nombres) {
  let cambia = false;
  (doc.roster || []).forEach((j) => {
    const bueno = nombres.get(Number(j.dorsal));
    if (!bueno || !completaNombre(nombreCompleto(j), bueno.completo)) return;
    j.nombre = bueno.nombre; j.apellidos = bueno.apellidos || '';
    cambia = true;
  });
  (tablet?.roster || []).forEach((j) => {
    const bueno = nombres.get(Number(j.dorsal));
    if (!bueno || !completaNombre(j.name, bueno.completo)) return;
    j.name = bueno.completo;
    cambia = true;
  });
  return cambia;
}

// Quita de una lista de jugadores los que se dieron de baja al unirlos con otro dorsal.
export function sinBajas(jugadores, bajas) {
  if (!bajas?.length) return jugadores;
  return jugadores.filter((j) => !bajas.some((b) => Number(b.dorsal) === Number(j.dorsal) && nombresCompatibles(nombreCompleto(j), b.nombre)));
}

// El nombre más completo de dos (más palabras; a igualdad, más largo).
export function mejorNombre(a, b) {
  const na = nombreCompleto(a); const nb = nombreCompleto(b);
  const pa = palabras(na).size; const pb = palabras(nb).size;
  if (pa !== pb) return pa > pb ? a : b;
  return na.length >= nb.length ? a : b;
}

// Jugadores que parecen la misma persona con distinto dorsal (mismo nombre completo, de 2+ palabras
// o de una sola si no hay otro igual), a partir de la plantilla del equipo y las de sus partidos.
export function sugerirDuplicados(equipoDoc, partidos) {
  // Por dorsal, una entrada por persona: los nombres compatibles ("Saulo" / "Saulo Gasco") son la misma.
  const porDorsal = new Map();
  const anotar = (dorsal, nombre, partido) => {
    const d = Number(dorsal);
    if (!d || !palabras(nombre).size) return;
    const lista = porDorsal.get(d) || [];
    let x = lista.find((e) => nombresCompatibles(e.nombre, nombre));
    if (!x) { x = { dorsal: d, nombre: nombre.trim(), partidos: new Set() }; lista.push(x); }
    if (palabras(nombre).size > palabras(x.nombre).size || (palabras(nombre).size === palabras(x.nombre).size && nombre.length > x.nombre.length)) x.nombre = nombre.trim();
    if (partido) x.partidos.add(partido);
    porDorsal.set(d, lista);
  };
  (equipoDoc.jugadores || []).forEach((j) => anotar(j.dorsal, nombreCompleto(j)));
  partidos.forEach((p) => (p.doc.roster || []).forEach((j) => anotar(j.dorsal, nombreCompleto(j), p.uid)));
  const grupos = new Map();
  porDorsal.forEach((lista) => lista.forEach((x) => {
    if (palabras(x.nombre).size < 2) return; // con un solo nombre ("Hugo") no se puede saber
    const clave = normalizarNombre(x.nombre);
    const g = grupos.get(clave) || [];
    g.push({ dorsal: x.dorsal, nombre: x.nombre, partidos: x.partidos.size });
    grupos.set(clave, g);
  }));
  return [...grupos.values()].filter((g) => g.length > 1).map((g) => g.sort((a, b) => b.partidos - a.partidos));
}
