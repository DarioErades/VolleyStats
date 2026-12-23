import test from 'node:test';
import assert from 'node:assert/strict';
import { calcularDatosZonas, coordenadasPistaCompleta, renderizarSvgDirecciones, renderizarSvgCalorZonas } from '../src/utils/mapas-zonas-pista.js';

test('calcularDatosZonas agrega orígenes, destinos, subzonas, conos y porcentajes', () => {
  const acciones = [
    { tipo_accion: 'ataque', dorsal: 4, set_numero: 1, rotacion: 1, resultado: '#', zona_origen: 4, zona_destino: 5, subzona_destino: 'A', cono_destino: 0 },
    { tipo_accion: 'ataque', dorsal: 4, set_numero: 1, rotacion: 1, resultado: '+', zona_origen: 4, zona_destino: 5, subzona_destino: 'B', cono_destino: 0 },
    { tipo_accion: 'ataque', dorsal: 9, set_numero: 2, rotacion: 3, resultado: '=', zona_origen: 2, zona_destino: 1, subzona_destino: '', cono_destino: 0 },
    { tipo_accion: 'ataque', dorsal: 10, set_numero: 2, rotacion: 3, resultado: '#', zona_origen: 3, zona_destino: 0, subzona_destino: '', cono_destino: 4 }
  ];

  const datos = calcularDatosZonas(acciones, { tipo: 'ataque' });
  assert.equal(datos.totalAcciones, 4);
  assert.equal(datos.conOrigen, 4);
  assert.equal(datos.conDestino, 3);
  assert.equal(datos.conTrayectoria, 4);
  assert.equal(datos.zonaMasFrecuente, 5);
  assert.equal(datos.porZonaDestino[5].total, 2);
  assert.equal(datos.porZonaDestino[5].pctVolumen, 67);
  assert.equal(datos.porZonaDestino[5].pctEficacia, 50);
  assert.equal(datos.porZonaDestino[5].subzonas.A.total, 1);
  assert.equal(datos.porZonaDestino[5].subzonas.B.total, 1);

  const solo4 = calcularDatosZonas(acciones, { tipo: 'ataque', dorsal: 4 });
  assert.equal(solo4.totalAcciones, 2);

  const svgDir = renderizarSvgDirecciones(datos, { agrupado: true });
  const svgCal = renderizarSvgCalorZonas(datos, { metrica: 'eficacia', detalleSubzonas: true });
  assert.match(svgDir, /<svg/);
  assert.match(svgCal, /5A/);
});

test('coordenadasPistaCompleta refleja 180 grados entre mitad propia y mitad rival', () => {
  const propiaZ4 = coordenadasPistaCompleta(4, { mitad: 'propia' });
  const rivalZ4 = coordenadasPistaCompleta(4, { mitad: 'rival' });
  // Z4 propia está abajo-izquierda (cerca de red); Z4 rival está arriba-derecha (cerca de red)
  assert.ok(propiaZ4.x < 155 && propiaZ4.y > 290);
  assert.ok(rivalZ4.x > 155 && rivalZ4.y < 290);
});
