// Mapas de direcciones (trayectorias vectoriales) y mapas de calor por zonas (1-9) y subzonas (A-D)
// estilo Data Volley 4 para vóley pista. Renderizado en SVG puro para verse igual en pantalla y PDF.
import { agruparRallies } from './rallies-pista.js';
import { icono } from './iconos.js';

// Disposición oficial de las 9 zonas Data Volley vistas desde la línea de fondo hacia la red:
// Delanteros (0-3 m): 4 - 3 - 2 | Centro (3-6 m): 7 - 8 - 9 | Fondo (6-9 m): 5 - 6 - 1
export const REJILLA_ZONAS_PROPIA = [
  [4, 3, 2],
  [7, 8, 9],
  [5, 6, 1]
];

// Mitad rival (arriba de la red, girada 180°): fondo arriba 1-6-5, centro 9-8-7, red 2-3-4
export const REJILLA_ZONAS_RIVAL = [
  [1, 6, 5],
  [9, 8, 7],
  [2, 3, 4]
];

// En cada zona vista mirando hacia la red: D (del-izq), A (del-der), C (zag-izq), B (zag-der)
export const CUADRANTES_SUBZONA_PROPIA = [
  ['D', 'A'],
  ['C', 'B']
];
export const CUADRANTES_SUBZONA_RIVAL = [
  ['B', 'C'],
  ['A', 'D']
];

const POS_ZONA_LOCAL = {
  4: { col: 0, fila: 0 }, 3: { col: 1, fila: 0 }, 2: { col: 2, fila: 0 },
  7: { col: 0, fila: 1 }, 8: { col: 1, fila: 1 }, 9: { col: 2, fila: 1 },
  5: { col: 0, fila: 2 }, 6: { col: 1, fila: 2 }, 1: { col: 2, fila: 2 }
};

// Posición horizontal (0..3) en la zona de saque detrás de la línea de 9 m
const X_SAQUE_LOCAL = { 5: 0.35, 7: 0.95, 6: 1.5, 9: 2.05, 1: 2.65 };

const OFFSET_SUBZONA = {
  D: { dx: -0.25, dyRed: 0.25 },
  A: { dx: 0.25, dyRed: 0.25 },
  C: { dx: -0.25, dyRed: -0.25 },
  B: { dx: 0.25, dyRed: -0.25 }
};

// Destino aproximado (x en 0..3 de izq a der, y en 0..3 desde fondo rival hasta la red) de los conos 1-8 Data Volley
const DESTINO_CONO_IZQ = {
  1: { x: 0.28, y: 1.65 }, 2: { x: 0.28, y: 0.35 }, 3: { x: 0.95, y: 0.35 }, 4: { x: 1.55, y: 0.4 },
  5: { x: 2.68, y: 0.4 }, 6: { x: 2.65, y: 1.35 }, 7: { x: 2.65, y: 2.35 }, 8: { x: 2.1, y: 2.55 }
};
const DESTINO_CONO_CENTRO = {
  1: { x: 0.3, y: 2.2 }, 2: { x: 0.35, y: 1.3 }, 3: { x: 0.45, y: 0.4 }, 4: { x: 1.15, y: 0.4 },
  5: { x: 1.85, y: 0.4 }, 6: { x: 2.55, y: 0.4 }, 7: { x: 2.65, y: 1.3 }, 8: { x: 2.7, y: 2.2 }
};

function destinoDeCono(zonaOrigen, cono) {
  const c = Number(cono);
  if (!(c >= 1 && c <= 8)) return null;
  if ([4, 7, 5].includes(zonaOrigen)) return DESTINO_CONO_IZQ[c];
  if ([2, 9, 1].includes(zonaOrigen)) {
    const base = DESTINO_CONO_IZQ[c];
    return { x: 3 - base.x, y: base.y };
  }
  return DESTINO_CONO_CENTRO[c];
}

// Convierte una zona (1-9) y subzona opcional (A-D) a coordenadas SVG en pista completa:
// Pista SVG: x en [20..290] (ancho 270 = 9 m -> 30 px/m), red en y = 290.
// Mitad superior (rival): y en [20..290] (fondo rival = 20, red = 290).
// Mitad inferior (propia): y en [290..560] (red = 290, fondo propio = 560).
export function coordenadasPistaCompleta(zona, { mitad = 'propia', subzona = '', esSaque = false } = {}) {
  const z = Number(zona);
  if (!(z >= 1 && z <= 9)) return null;
  const off = OFFSET_SUBZONA[String(subzona || '').toUpperCase()] || { dx: 0, dyRed: 0 };

  if (esSaque) {
    const u = X_SAQUE_LOCAL[z] ?? (POS_ZONA_LOCAL[z].col + 0.5);
    if (mitad === 'propia') return { x: 20 + u * 90, y: 574 };
    return { x: 20 + (3 - u) * 90, y: 6 };
  }

  const base = POS_ZONA_LOCAL[z];
  if (mitad === 'propia') {
    const u = base.col + 0.5 + off.dx;
    const v = base.fila + 0.5 - off.dyRed; // fila 0 está pegada a la red (y = 290)
    return { x: 20 + u * 90, y: 290 + v * 90 };
  }
  // Mitad rival (arriba): espejo 180° respecto al centro de la red
  const u = 2.5 - base.col - off.dx;
  const v = 2.5 - base.fila + off.dyRed;
  return { x: 20 + u * 90, y: 20 + v * 90 };
}

export function colorResultadoDV(tipo, resultado) {
  if (resultado === '#') return '#10b981';
  if (resultado === '=' || (resultado === '/' && (tipo === 'ataque' || tipo === 'bloqueo'))) return '#ef4444';
  if (resultado === '+') return '#3b82f6';
  if (resultado === '!') return '#06b6d4';
  if (resultado === '/' && tipo === 'saque') return '#22c55e';
  return '#f59e0b';
}

function celdaVacia() {
  return {
    total: 0, puntos: 0, positivas: 0, neutras: 0, negativas: 0, errores: 0,
    pctVolumen: 0, pctEficacia: 0, pctPositiva: 0,
    subzonas: { A: subceldaVacia(), B: subceldaVacia(), C: subceldaVacia(), D: subceldaVacia() }
  };
}

function subceldaVacia() {
  return { total: 0, puntos: 0, positivas: 0, errores: 0, pctVolumen: 0, pctEficacia: 0, pctPositiva: 0 };
}

function acumularEnCelda(celda, tipo, res) {
  celda.total++;
  if (res === '#') celda.puntos++;
  if (res === '#' || res === '+' || (tipo === 'saque' && res === '/')) celda.positivas++;
  else if (res === '!') celda.neutras = (celda.neutras || 0) + 1;
  else if (res === '=' || (res === '/' && (tipo === 'ataque' || tipo === 'bloqueo'))) celda.errores++;
  else celda.negativas = (celda.negativas || 0) + 1;
}

// Etiqueta cada ataque con su situación táctica dentro del rally (k1_pos, k1_neg, k2).
function mapaSituacionAtaques(acciones) {
  const situacionPorId = new Map();
  agruparRallies(acciones).forEach((rally) => {
    const rec = rally.find((a) => a.tipo_accion === 'recepcion');
    let primerAtaqueVisto = false;
    rally.forEach((a) => {
      if (a.tipo_accion !== 'ataque') return;
      let sit = 'k2';
      if (rec && !primerAtaqueVisto) {
        sit = (rec.resultado === '#' || rec.resultado === '+') ? 'k1_pos' : 'k1_neg';
        primerAtaqueVisto = true;
      }
      situacionPorId.set(a, sit);
    });
  });
  return situacionPorId;
}

export function calcularDatosZonas(acciones, filtros = {}) {
  const tipo = filtros.tipo || 'ataque';
  const dorsal = filtros.dorsal ? Number(filtros.dorsal) : null;
  const set = filtros.set ? Number(filtros.set) : null;
  const rotacion = filtros.rotacion ? Number(filtros.rotacion) : null;
  const situacion = filtros.situacion || '';
  const filtroRes = filtros.resultado || '';

  const sitMap = tipo === 'ataque' && situacion ? mapaSituacionAtaques(acciones) : null;

  const filtradas = (acciones || []).filter((a) => {
    if (a.tipo_accion !== tipo) return false;
    if (dorsal !== null && Number(a.dorsal) !== dorsal) return false;
    if (set !== null && Number(a.set_numero) !== set) return false;
    if (rotacion !== null && Number(a.rotacion) !== rotacion) return false;
    if (sitMap && sitMap.get(a) !== situacion) return false;
    if (filtroRes === 'punto' && a.resultado !== '#') return false;
    if (filtroRes === 'positiva' && !['#', '+'].includes(a.resultado)) return false;
    if (filtroRes === 'error' && !(a.resultado === '=' || (a.resultado === '/' && a.tipo_accion === 'ataque'))) return false;
    return true;
  });

  const porZonaDestino = {};
  const porZonaOrigen = {};
  for (let z = 1; z <= 9; z++) {
    porZonaDestino[z] = celdaVacia();
    porZonaOrigen[z] = celdaVacia();
  }

  const trayectorias = [];
  const gruposTrayectoria = new Map();
  let conDestino = 0;
  let conOrigen = 0;
  let conSubzona = 0;
  let conTrayectoria = 0;

  filtradas.forEach((a) => {
    const ori = Number(a.zona_origen) || 0;
    const dst = Number(a.zona_destino) || 0;
    const sub = ['A', 'B', 'C', 'D'].includes(String(a.subzona_destino || '').toUpperCase())
      ? String(a.subzona_destino).toUpperCase()
      : '';
    const cono = Number(a.cono_destino) || 0;
    const res = a.resultado || '+';

    if (ori >= 1 && ori <= 9) {
      conOrigen++;
      acumularEnCelda(porZonaOrigen[ori], tipo, res);
    }
    if (dst >= 1 && dst <= 9) {
      conDestino++;
      acumularEnCelda(porZonaDestino[dst], tipo, res);
      if (sub) {
        conSubzona++;
        acumularEnCelda(porZonaDestino[dst].subzonas[sub], tipo, res);
      }
    }

    if (ori >= 1 && ori <= 9 && ((dst >= 1 && dst <= 9) || (cono >= 1 && cono <= 8))) {
      conTrayectoria++;
      const clave = cono ? `${ori}>C${cono}` : `${ori}>${dst}${sub}`;
      const g = gruposTrayectoria.get(clave) || {
        clave, zonaOrigen: ori, zonaDestino: dst, subzonaDestino: sub, conoDestino: cono,
        total: 0, puntos: 0, positivas: 0, errores: 0
      };
      acumularEnCelda(g, tipo, res);
      gruposTrayectoria.set(clave, g);
      trayectorias.push({
        dorsal: a.dorsal, resultado: res, zonaOrigen: ori, zonaDestino: dst,
        subzonaDestino: sub, conoDestino: cono, clave
      });
    }
  });

  const cerrarPorcentajes = (celda, baseTotal) => {
    if (!celda.total) return;
    celda.pctVolumen = baseTotal > 0 ? Math.round((celda.total / baseTotal) * 100) : 0;
    celda.pctEficacia = Math.round((celda.puntos / celda.total) * 100);
    celda.pctPositiva = Math.round((celda.positivas / celda.total) * 100);
  };

  for (let z = 1; z <= 9; z++) {
    cerrarPorcentajes(porZonaDestino[z], conDestino);
    cerrarPorcentajes(porZonaOrigen[z], conOrigen);
    ['A', 'B', 'C', 'D'].forEach((s) => cerrarPorcentajes(porZonaDestino[z].subzonas[s], conSubzona || conDestino));
  }

  const trayectoriasAgrupadas = [...gruposTrayectoria.values()]
    .map((g) => ({
      ...g,
      pctVolumen: conTrayectoria > 0 ? Math.round((g.total / conTrayectoria) * 100) : 0,
      pctEficacia: g.total > 0 ? Math.round((g.puntos / g.total) * 100) : 0
    }))
    .sort((a, b) => b.total - a.total);

  let zonaMasFrecuente = null;
  let zonaMasEficaz = null;
  for (let z = 1; z <= 9; z++) {
    const c = porZonaDestino[z];
    if (c.total > 0 && (!zonaMasFrecuente || c.total > porZonaDestino[zonaMasFrecuente].total)) zonaMasFrecuente = z;
    if (c.total >= 2 && (!zonaMasEficaz || c.pctEficacia > porZonaDestino[zonaMasEficaz].pctEficacia)) zonaMasEficaz = z;
  }

  return {
    tipo,
    totalAcciones: filtradas.length,
    conOrigen,
    conDestino,
    conSubzona,
    conTrayectoria,
    porZonaDestino,
    porZonaOrigen,
    trayectorias,
    trayectoriasAgrupadas,
    zonaMasFrecuente,
    zonaMasEficaz
  };
}

function colorCalor(intensidad, modoMetrica = 'volumen') {
  if (intensidad <= 0) return 'rgba(30, 41, 59, 0.35)';
  const t = Math.max(0.08, Math.min(1, intensidad));
  if (modoMetrica === 'eficacia') {
    // Escala semáforo Data Volley: rojo (baja) -> ámbar (media) -> esmeralda (alta)
    if (t >= 0.55) return `rgba(16, 185, 129, ${(0.28 + t * 0.55).toFixed(2)})`;
    if (t >= 0.32) return `rgba(245, 158, 11, ${(0.25 + t * 0.5).toFixed(2)})`;
    return `rgba(239, 68, 68, ${(0.25 + (1 - t) * 0.45).toFixed(2)})`;
  }
  // Escala térmica de volumen Data Volley: azul -> ámbar -> rojo intenso
  if (t < 0.35) return `rgba(59, 130, 246, ${(0.2 + t * 1.1).toFixed(2)})`;
  if (t < 0.65) return `rgba(245, 158, 11, ${(0.3 + t * 0.65).toFixed(2)})`;
  return `rgba(239, 68, 68, ${(0.35 + t * 0.55).toFixed(2)})`;
}

// SVG 1: Mapa de Direcciones sobre pista completa (310 x 585) estilo Data Volley 4.
export function renderizarSvgDirecciones(datos, { agrupado = false, idSufijo = 'dv' } = {}) {
  const { tipo, trayectorias, trayectoriasAgrupadas } = datos;
  const esRecepcion = tipo === 'recepcion' || tipo === 'defensa';
  const mitadOrigen = esRecepcion ? 'rival' : 'propia';
  const mitadDestino = esRecepcion ? 'propia' : 'rival';
  const esSaque = tipo === 'saque' || tipo === 'recepcion';

  const rejillaArriba = REJILLA_ZONAS_RIVAL.map((fila, f) => fila.map((z, c) => `
    <rect x="${20 + c * 90}" y="${20 + f * 90}" width="90" height="90" fill="none" stroke="rgba(148,163,184,0.18)" stroke-dasharray="3,3"/>
    <text x="${26 + c * 90}" y="${34 + f * 90}" fill="rgba(148,163,184,0.45)" font-size="10" font-family="monospace">Z${z}</text>
  `).join('')).join('');

  const rejillaAbajo = REJILLA_ZONAS_PROPIA.map((fila, f) => fila.map((z, c) => `
    <rect x="${20 + c * 90}" y="${290 + f * 90}" width="90" height="90" fill="none" stroke="rgba(148,163,184,0.18)" stroke-dasharray="3,3"/>
    <text x="${26 + c * 90}" y="${304 + f * 90}" fill="rgba(148,163,184,0.45)" font-size="10" font-family="monospace">Z${z}</text>
  `).join('')).join('');

  const puntoDestino = (t) => {
    if (t.conoDestino) {
      const d = destinoDeCono(t.zonaOrigen, t.conoDestino);
      if (!d) return null;
      return mitadDestino === 'rival'
        ? { x: 20 + d.x * 90, y: 20 + d.y * 90 }
        : { x: 20 + (3 - d.x) * 90, y: 560 - d.y * 90 };
    }
    return coordenadasPistaCompleta(t.zonaDestino, { mitad: mitadDestino, subzona: t.subzonaDestino });
  };

  let flechasSvg = '';
  if (agrupado) {
    const maxTot = Math.max(1, ...trayectoriasAgrupadas.map((g) => g.total));
    flechasSvg = trayectoriasAgrupadas.map((g) => {
      const ini = coordenadasPistaCompleta(g.zonaOrigen, { mitad: mitadOrigen, esSaque });
      const fin = puntoDestino(g);
      if (!ini || !fin) return '';
      const grosor = (1.6 + (g.total / maxTot) * 5.2).toFixed(1);
      const color = g.pctEficacia >= 50 ? '#10b981' : g.errores > g.puntos ? '#ef4444' : '#3b82f6';
      const mx = ((ini.x + fin.x) / 2).toFixed(1);
      const my = ((ini.y + fin.y) / 2).toFixed(1);
      return `<g>
        <title>Z${g.zonaOrigen} → ${g.conoDestino ? 'Cono ' + g.conoDestino : 'Z' + g.zonaDestino + g.subzonaDestino}: ${g.total} (${g.pctVolumen}%) · ${g.puntos}# · ${g.errores} err</title>
        <line x1="${ini.x.toFixed(1)}" y1="${ini.y.toFixed(1)}" x2="${fin.x.toFixed(1)}" y2="${fin.y.toFixed(1)}" stroke="${color}" stroke-width="${grosor}" stroke-opacity="0.85" marker-end="url(#flecha-${idSufijo}-${color.slice(1)})"/>
        <rect x="${mx - 18}" y="${my - 9}" width="36" height="17" rx="4" fill="#0f172a" stroke="${color}" stroke-width="1"/>
        <text x="${mx}" y="${Number(my) + 3}" text-anchor="middle" fill="#f8fafc" font-size="10" font-weight="700" font-family="monospace">${g.pctVolumen}%</text>
      </g>`;
    }).join('');
  } else {
    const vistosPorClave = {};
    flechasSvg = trayectorias.map((t) => {
      const ini = coordenadasPistaCompleta(t.zonaOrigen, { mitad: mitadOrigen, esSaque });
      const fin = puntoDestino(t);
      if (!ini || !fin) return '';
      const idx = (vistosPorClave[t.clave] = (vistosPorClave[t.clave] || 0) + 1) - 1;
      const despl = ((idx % 5) - 2) * 4.5;
      const color = colorResultadoDV(tipo, t.resultado);
      const x2 = (fin.x + despl).toFixed(1);
      const y2 = (fin.y + (idx % 3 - 1) * 3.5).toFixed(1);
      return `<g>
        <title>#${t.dorsal} · Z${t.zonaOrigen} → ${t.conoDestino ? 'Cono ' + t.conoDestino : 'Z' + t.zonaDestino + t.subzonaDestino} [${t.resultado}]</title>
        <line x1="${(ini.x + despl * 0.5).toFixed(1)}" y1="${ini.y.toFixed(1)}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2.1" stroke-opacity="0.85" marker-end="url(#flecha-${idSufijo}-${color.slice(1)})"/>
        <circle cx="${(ini.x + despl * 0.5).toFixed(1)}" cy="${ini.y.toFixed(1)}" r="2.8" fill="${color}"/>
      </g>`;
    }).join('');
  }

  const coloresFlecha = ['10b981', '3b82f6', '06b6d4', '22c55e', 'f59e0b', 'ef4444'];
  const defs = coloresFlecha.map((hex) => `
    <marker id="flecha-${idSufijo}-${hex}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
      <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#${hex}"/>
    </marker>`).join('');

  return `
    <svg viewBox="0 0 310 585" class="dv-svg-pista" style="width:100%;max-width:295px;height:auto;display:block;margin:0 auto" role="img" aria-label="Mapa de direcciones DataVolley">
      <defs>${defs}</defs>
      <rect x="8" y="2" width="294" height="581" rx="8" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
      <rect x="20" y="20" width="270" height="540" fill="#172554" fill-opacity="0.45" stroke="#e2e8f0" stroke-width="2"/>
      ${rejillaArriba}
      ${rejillaAbajo}
      <!-- Líneas de 3 metros -->
      <line x1="20" y1="200" x2="290" y2="200" stroke="#94a3b8" stroke-width="1.5"/>
      <line x1="20" y1="380" x2="290" y2="380" stroke="#94a3b8" stroke-width="1.5"/>
      <!-- Red central -->
      <line x1="12" y1="290" x2="298" y2="290" stroke="#f8fafc" stroke-width="3.5"/>
      <text x="155" y="15" text-anchor="middle" fill="#94a3b8" font-size="9.5" font-weight="700" font-family="sans-serif">CAMPO RIVAL</text>
      <text x="155" y="576" text-anchor="middle" fill="#60a5fa" font-size="9.5" font-weight="700" font-family="sans-serif">NUESTRO CAMPO</text>
      ${flechasSvg}
    </svg>`;
}

// SVG 2: Mapa de Calor de media pista (9 zonas o 36 subzonas A-D) estilo Data Volley 4.
export function renderizarSvgCalorZonas(datos, { metrica = 'volumen', detalleSubzonas = false } = {}) {
  const { tipo, porZonaDestino, conDestino } = datos;
  // Ataque, saque y freeball aterrizan en la mitad rival; recepción y defensa ocurren en nuestra mitad
  const enNuestroCampo = tipo === 'recepcion' || tipo === 'defensa';
  const rejilla = enNuestroCampo ? REJILLA_ZONAS_PROPIA : REJILLA_ZONAS_RIVAL;
  const cuadrantes = enNuestroCampo ? CUADRANTES_SUBZONA_PROPIA : CUADRANTES_SUBZONA_RIVAL;
  const usaPositiva = tipo === 'recepcion' || tipo === 'defensa' || tipo === 'saque';

  const maxVolZona = Math.max(1, ...Object.values(porZonaDestino).map((c) => c.total));
  let maxVolSub = 1;
  Object.values(porZonaDestino).forEach((c) => {
    Object.values(c.subzonas).forEach((s) => { if (s.total > maxVolSub) maxVolSub = s.total; });
  });

  const celdasSvg = rejilla.map((fila, f) => fila.map((z, c) => {
    const x0 = 20 + c * 90;
    const y0 = 24 + f * 90;
    const info = porZonaDestino[z];

    if (detalleSubzonas) {
      const subCeldas = cuadrantes.map((par, sf) => par.map((letraSub, sc) => {
        const sx = x0 + sc * 45;
        const sy = y0 + sf * 45;
        const sInfo = info.subzonas[letraSub];
        const pctEfi = usaPositiva ? sInfo.pctPositiva : sInfo.pctEficacia;
        const intensidad = sInfo.total === 0 ? 0 : (metrica === 'eficacia' ? pctEfi / 100 : sInfo.total / maxVolSub);
        const bg = colorCalor(intensidad, metrica);
        const txtPrincipal = metrica === 'eficacia' ? `${pctEfi}%` : `${sInfo.pctVolumen}%`;
        return `<g>
          <title>Zona ${z}${letraSub}: ${sInfo.total} acciones (${sInfo.pctVolumen}%) · ${sInfo.puntos}# · ${sInfo.positivas}+ · ${sInfo.errores} err</title>
          <rect x="${sx}" y="${sy}" width="45" height="45" fill="${bg}" stroke="rgba(148,163,184,0.3)" stroke-width="0.8"/>
          <text x="${sx + 4}" y="${sy + 11}" fill="rgba(226,232,240,0.6)" font-size="8" font-family="monospace">${z}${letraSub}</text>
          ${sInfo.total ? `
            <text x="${sx + 22.5}" y="${sy + 26}" text-anchor="middle" fill="#ffffff" font-size="11" font-weight="800" font-family="monospace">${txtPrincipal}</text>
            <text x="${sx + 22.5}" y="${sy + 38}" text-anchor="middle" fill="#cbd5e1" font-size="8.5" font-family="sans-serif">(${sInfo.total})</text>
          ` : ''}
        </g>`;
      }).join('')).join('');
      return `${subCeldas}<rect x="${x0}" y="${y0}" width="90" height="90" fill="none" stroke="#94a3b8" stroke-width="1.3"/>`;
    }

    const pctEfi = usaPositiva ? info.pctPositiva : info.pctEficacia;
    const intensidad = info.total === 0 ? 0 : (metrica === 'eficacia' ? pctEfi / 100 : info.total / maxVolZona);
    const bg = colorCalor(intensidad, metrica);
    const valorGrande = metrica === 'eficacia' ? `${pctEfi}%` : `${info.pctVolumen}%`;
    const subLinea = metrica === 'eficacia'
      ? `${info.total} tot (${info.pctVolumen}%)`
      : `${info.total} · ${usaPositiva ? 'Pos ' + info.pctPositiva + '%' : 'Pts ' + info.pctEficacia + '%'}`;

    return `<g>
      <title>Zona ${z}: ${info.total} (${info.pctVolumen}%) · #:${info.puntos} · +:${info.positivas} · Err:${info.errores}</title>
      <rect x="${x0}" y="${y0}" width="90" height="90" fill="${bg}" stroke="#64748b" stroke-width="1.2"/>
      <text x="${x0 + 7}" y="${y0 + 16}" fill="#e2e8f0" font-size="11" font-weight="700" font-family="monospace">Z${z}</text>
      ${info.total ? `
        <text x="${x0 + 45}" y="${y0 + 48}" text-anchor="middle" fill="#ffffff" font-size="20" font-weight="800" font-family="monospace">${valorGrande}</text>
        <text x="${x0 + 45}" y="${y0 + 66}" text-anchor="middle" fill="#e2e8f0" font-size="10" font-family="sans-serif">${subLinea}</text>
        <text x="${x0 + 45}" y="${y0 + 81}" text-anchor="middle" fill="#cbd5e1" font-size="9" font-family="monospace">${info.puntos}# · ${info.errores}=</text>
      ` : `<text x="${x0 + 45}" y="${y0 + 50}" text-anchor="middle" fill="rgba(148,163,184,0.4)" font-size="12" font-family="monospace">–</text>`}
    </g>`;
  }).join('')).join('');

  const yRed = enNuestroCampo ? 24 : 294;
  const yLinea3 = enNuestroCampo ? 114 : 204;
  const etiquetaCampo = enNuestroCampo
    ? 'ZONA DE RECEPCIÓN / DEFENSA (NUESTRO CAMPO — RED ARRIBA)'
    : 'ZONA DE DESTINO (CAMPO RIVAL — RED ABAJO)';

  return `
    <svg viewBox="0 0 310 322" class="dv-svg-calor" style="width:100%;max-width:340px;height:auto;display:block;margin:0 auto" role="img" aria-label="Mapa de calor por zonas DataVolley">
      <rect x="6" y="4" width="298" height="314" rx="8" fill="#0f172a" stroke="#334155" stroke-width="1.5"/>
      <text x="155" y="17" text-anchor="middle" fill="#94a3b8" font-size="8.8" font-weight="700" font-family="sans-serif">${etiquetaCampo}</text>
      <rect x="20" y="24" width="270" height="270" fill="#1e293b" stroke="#e2e8f0" stroke-width="2"/>
      ${celdasSvg}
      <line x1="20" y1="${yLinea3}" x2="290" y2="${yLinea3}" stroke="#f8fafc" stroke-width="1.6" stroke-dasharray="5,3"/>
      <line x1="12" y1="${yRed}" x2="298" y2="${yRed}" stroke="#ef4444" stroke-width="4"/>
      <text x="155" y="311" text-anchor="middle" fill="#94a3b8" font-size="9.5" font-family="sans-serif">${conDestino} acciones con zona registrada</text>
    </svg>`;
}

// Panel interactivo completo reutilizable (Informe de partido, Estadísticas de equipo y Módulo en vivo).
export function montarPanelMapasZonas(contenedor, acciones, jugadores = [], { compacto = false, idSufijo = 'panel' } = {}) {
  if (!contenedor) return;
  const sets = [...new Set((acciones || []).map((a) => Number(a.set_numero)).filter((s) => s > 0))].sort((a, b) => a - b);
  const estado = {
    tipo: 'ataque',
    dorsal: '',
    set: '',
    rotacion: '',
    situacion: '',
    resultado: '',
    agrupado: false,
    metrica: 'volumen',
    detalleSubzonas: false
  };

  const escapar = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const listaJugadores = [...(jugadores || [])].sort((a, b) => Number(a.dorsal) - Number(b.dorsal));

  const pintar = () => {
    const datos = calcularDatosZonas(acciones, estado);
    const hayZonas = datos.conDestino > 0 || datos.conTrayectoria > 0 || datos.conOrigen > 0;
    const usaPos = estado.tipo === 'recepcion' || estado.tipo === 'defensa' || estado.tipo === 'saque';

    const filasTabla = [1, 2, 3, 4, 5, 6, 7, 8, 9]
      .filter((z) => datos.porZonaDestino[z].total > 0 || datos.porZonaOrigen[z].total > 0)
      .map((z) => {
        const d = datos.porZonaDestino[z];
        const o = datos.porZonaOrigen[z];
        return `<tr style="border-bottom:1px solid rgba(148,163,184,0.15)">
          <td style="padding:5px 6px;font-weight:700">Z${z}</td>
          <td style="padding:5px 6px">${o.total || '–'}</td>
          <td style="padding:5px 6px"><strong>${d.total}</strong></td>
          <td style="padding:5px 6px">${d.total ? d.pctVolumen + '%' : '–'}</td>
          <td style="padding:5px 6px;color:#10b981">${d.puntos}</td>
          <td style="padding:5px 6px;color:#3b82f6">${d.positivas}</td>
          <td style="padding:5px 6px;color:#ef4444">${d.errores}</td>
          <td style="padding:5px 6px;font-weight:700">${d.total ? (usaPos ? d.pctPositiva : d.pctEficacia) + '%' : '–'}</td>
        </tr>`;
      }).join('');

    contenedor.innerHTML = `
      <div class="dv-zonas-panel">
        <div class="dv-zonas-controles" data-no-pdf style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:14px">
          <select data-filtro="tipo" class="form-input" style="width:auto;min-width:125px;padding:5px 8px;font-size:12px">
            <option value="ataque" ${estado.tipo === 'ataque' ? 'selected' : ''}>Ataque</option>
            <option value="saque" ${estado.tipo === 'saque' ? 'selected' : ''}>Saque</option>
            <option value="recepcion" ${estado.tipo === 'recepcion' ? 'selected' : ''}>Recepción</option>
            <option value="defensa" ${estado.tipo === 'defensa' ? 'selected' : ''}>Defensa</option>
            <option value="freeball" ${estado.tipo === 'freeball' ? 'selected' : ''}>Free Ball</option>
          </select>
          <select data-filtro="dorsal" class="form-input" style="width:auto;min-width:130px;padding:5px 8px;font-size:12px">
            <option value="">Todos los jugadores</option>
            ${listaJugadores.map((j) => `<option value="${j.dorsal}" ${String(estado.dorsal) === String(j.dorsal) ? 'selected' : ''}>#${j.dorsal} ${escapar(j.nombre || j.apellidos || '')}</option>`).join('')}
          </select>
          ${sets.length > 1 ? `<select data-filtro="set" class="form-input" style="width:auto;padding:5px 8px;font-size:12px">
            <option value="">Todos los sets</option>
            ${sets.map((s) => `<option value="${s}" ${String(estado.set) === String(s) ? 'selected' : ''}>Set ${s}</option>`).join('')}
          </select>` : ''}
          <select data-filtro="rotacion" class="form-input" style="width:auto;padding:5px 8px;font-size:12px">
            <option value="">Todas las rot.</option>
            ${[1, 2, 3, 4, 5, 6].map((r) => `<option value="${r}" ${String(estado.rotacion) === String(r) ? 'selected' : ''}>R${r}</option>`).join('')}
          </select>
          ${estado.tipo === 'ataque' ? `<select data-filtro="situacion" class="form-input" style="width:auto;padding:5px 8px;font-size:12px">
            <option value="">Todas las fases</option>
            <option value="k1_pos" ${estado.situacion === 'k1_pos' ? 'selected' : ''}>K1 · Rec. positiva (#/+)</option>
            <option value="k1_neg" ${estado.situacion === 'k1_neg' ? 'selected' : ''}>K1 · Bola mala (!/-/ /)</option>
            <option value="k2" ${estado.situacion === 'k2' ? 'selected' : ''}>K2 · Contraataque</option>
          </select>` : ''}
          <select data-filtro="resultado" class="form-input" style="width:auto;padding:5px 8px;font-size:12px">
            <option value="">Todos los resultados</option>
            <option value="punto" ${estado.resultado === 'punto' ? 'selected' : ''}>Solo # (Punto/Perf.)</option>
            <option value="positiva" ${estado.resultado === 'positiva' ? 'selected' : ''}>Positivos (# y +)</option>
            <option value="error" ${estado.resultado === 'error' ? 'selected' : ''}>Errores / Bloq. (= y /)</option>
          </select>
          <div style="display:flex;gap:4px;margin-left:auto;flex-wrap:wrap">
            <button type="button" class="btn btn-sm ${estado.agrupado ? 'btn-primary' : 'btn-secondary'}" data-toggle="agrupado" title="Agrupar trayectorias repetidas por porcentaje">${estado.agrupado ? `${icono('grafico')} Líneas %` : `${icono('trayectorias')} Flechas`}</button>
            <button type="button" class="btn btn-sm ${estado.metrica === 'eficacia' ? 'btn-primary' : 'btn-secondary'}" data-toggle="metrica" title="Cambiar color del mapa entre volumen (%) y eficacia (%)">${estado.metrica === 'eficacia' ? `${icono('objetivo')} Eficacia %` : `${icono('racha')} Volumen %`}</button>
            <button type="button" class="btn btn-sm ${estado.detalleSubzonas ? 'btn-primary' : 'btn-secondary'}" data-toggle="subzonas" title="Dividir cada zona en sus 4 subzonas A, B, C y D">${estado.detalleSubzonas ? '⊞ Subzonas A-D' : '田 9 Zonas'}</button>
          </div>
        </div>

        ${!hayZonas ? `
          <div style="padding:18px;text-align:center;color:var(--text-secondary);background:rgba(255,255,255,0.02);border:1px dashed var(--border);border-radius:8px;font-size:13px">
            Sin zonas registradas para este filtro (${datos.totalAcciones} acciones totales de ${estado.tipo}).<br>
            <span style="font-size:12px;color:var(--text-muted)">Añade zonas en los códigos (p. ej. <code>12SM1.8#6B</code>, <code>4V5#5A</code> o <code>24Sj#15</code>) o márcalas en el selector de pista.</span>
          </div>
        ` : `
          <div style="display:grid;grid-template-columns:${compacto ? '1fr' : 'repeat(auto-fit, minmax(270px, 1fr))'};gap:16px;align-items:start">
            <div style="text-align:center">
              <div style="font-size:12px;font-weight:700;color:var(--text-secondary);margin-bottom:6px">Mapa de direcciones (${datos.conTrayectoria} trayectorias)</div>
              ${renderizarSvgDirecciones(datos, { agrupado: estado.agrupado, idSufijo })}
              <div style="display:flex;justify-content:center;gap:10px;flex-wrap:wrap;margin-top:6px;font-size:11px;color:var(--text-secondary)">
                <span><b style="color:#10b981">●</b> # Punto/Perf.</span>
                <span><b style="color:#3b82f6">●</b> + Positivo</span>
                <span><b style="color:#f59e0b">●</b> - Negativo</span>
                <span><b style="color:#ef4444">●</b> = / Error</span>
              </div>
            </div>
            <div style="text-align:center">
              <div style="font-size:12px;font-weight:700;color:var(--text-secondary);margin-bottom:6px">Mapa de calor por ${estado.detalleSubzonas ? 'subzonas (A-D)' : 'zonas (1-9)'}</div>
              ${renderizarSvgCalorZonas(datos, { metrica: estado.metrica, detalleSubzonas: estado.detalleSubzonas })}
              <div style="margin-top:8px;font-size:12px;color:var(--text-secondary)">
                ${datos.zonaMasFrecuente ? `Zona más buscada: <strong>Z${datos.zonaMasFrecuente}</strong> (${datos.porZonaDestino[datos.zonaMasFrecuente].pctVolumen}%)` : ''}
                ${datos.zonaMasEficaz ? ` · Mayor éxito: <strong>Z${datos.zonaMasEficaz}</strong> (${usaPos ? datos.porZonaDestino[datos.zonaMasEficaz].pctPositiva : datos.porZonaDestino[datos.zonaMasEficaz].pctEficacia}%)` : ''}
              </div>
            </div>
          </div>
          ${compacto || !filasTabla ? '' : `
          <div style="overflow-x:auto;margin-top:14px">
            <table class="data-table" style="width:100%;font-size:11.5px;text-align:center;border-collapse:collapse">
              <thead>
                <tr style="background:rgba(255,255,255,0.04);color:var(--text-secondary)">
                  <th style="padding:6px">Zona</th>
                  <th style="padding:6px">Origen</th>
                  <th style="padding:6px">Destino</th>
                  <th style="padding:6px">% Destino</th>
                  <th style="padding:6px">#</th>
                  <th style="padding:6px">Pos (#/+)</th>
                  <th style="padding:6px">Err/Blq</th>
                  <th style="padding:6px">${usaPos ? '% Positiva' : '% Punto'}</th>
                </tr>
              </thead>
              <tbody>${filasTabla}</tbody>
            </table>
          </div>`}
        `}
      </div>`;

    contenedor.querySelectorAll('select[data-filtro]').forEach((sel) => {
      sel.addEventListener('change', () => {
        estado[sel.dataset.filtro] = sel.value;
        if (sel.dataset.filtro === 'tipo' && estado.tipo !== 'ataque') estado.situacion = '';
        pintar();
      });
    });
    contenedor.querySelector('[data-toggle="agrupado"]')?.addEventListener('click', () => { estado.agrupado = !estado.agrupado; pintar(); });
    contenedor.querySelector('[data-toggle="metrica"]')?.addEventListener('click', () => { estado.metrica = estado.metrica === 'volumen' ? 'eficacia' : 'volumen'; pintar(); });
    contenedor.querySelector('[data-toggle="subzonas"]')?.addEventListener('click', () => { estado.detalleSubzonas = !estado.detalleSubzonas; pintar(); });
  };

  pintar();
}

// Selector rápido de zonas (origen 1-9, destino 1-9 y subzona A-D) para scouting por botones.
export function renderizarSelectorZonaRapido({ zonaOrigen = 0, zonaDestino = 0, subzonaDestino = '' } = {}) {
  const miniRejilla = (campo, actual, rejilla) => `
    <div style="display:grid;grid-template-columns:repeat(3, 30px);gap:3px">
      ${rejilla.flat().map((z) => `<button type="button" class="zona-mini-btn ${Number(actual) === z ? 'activa' : ''}" data-campo-zona="${campo}" data-zona="${z}" style="height:26px;font-size:11px;font-weight:700;border-radius:4px;border:1px solid ${Number(actual) === z ? 'var(--accent-primary)' : 'var(--border)'};background:${Number(actual) === z ? 'var(--accent-primary)' : 'var(--bg-secondary)'};color:${Number(actual) === z ? '#000' : 'var(--text-primary)'};cursor:pointer">${z}</button>`).join('')}
    </div>`;

  return `
    <div class="selector-zonas-rapido" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,0.02);border:1px solid var(--border)">
      <div>
        <div style="font-size:11px;color:var(--text-secondary);margin-bottom:4px;font-weight:600">Origen (1-9)</div>
        ${miniRejilla('origen', zonaOrigen, REJILLA_ZONAS_PROPIA)}
      </div>
      <div>
        <div style="font-size:11px;color:var(--text-secondary);margin-bottom:4px;font-weight:600">Destino (1-9)</div>
        ${miniRejilla('destino', zonaDestino, REJILLA_ZONAS_RIVAL)}
      </div>
      <div>
        <div style="font-size:11px;color:var(--text-secondary);margin-bottom:4px;font-weight:600">Subzona</div>
        <div style="display:grid;grid-template-columns:repeat(2, 28px);gap:3px">
          ${['D', 'A', 'C', 'B'].map((s) => `<button type="button" class="subzona-mini-btn ${subzonaDestino === s ? 'activa' : ''}" data-subzona="${s}" style="height:26px;font-size:11px;font-weight:700;border-radius:4px;border:1px solid ${subzonaDestino === s ? 'var(--accent-primary)' : 'var(--border)'};background:${subzonaDestino === s ? 'var(--accent-primary)' : 'var(--bg-secondary)'};color:${subzonaDestino === s ? '#000' : 'var(--text-primary)'};cursor:pointer">${s}</button>`).join('')}
        </div>
        ${(zonaOrigen || zonaDestino || subzonaDestino) ? '<button type="button" class="btn btn-sm btn-secondary" data-limpiar-zonas style="margin-top:4px;padding:2px 6px;font-size:10px;width:100%">Limpiar</button>' : ''}
      </div>
    </div>`;
}
