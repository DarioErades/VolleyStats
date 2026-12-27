// Copia a web/lib los módulos de estadísticas y los iconos de la app de escritorio, para que la web calcule
// exactamente lo mismo que la app.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const origen = path.join(raiz, '..', 'pc', 'src', 'utils');
const destino = path.join(raiz, 'web', 'lib');
const MODULOS = ['rallies-pista.js', 'stats-calculator-pista.js', 'estadisticas-equipo-pista.js', 'constants-pista.js', 'codigos-pista.js', 'scoring-pista.js', 'iconos.js'];
fs.mkdirSync(destino, { recursive: true });
MODULOS.forEach((m) => fs.copyFileSync(path.join(origen, m), path.join(destino, m)));

// El directo calcula con los módulos de Tactile Stats: el entrenador ve los mismos números que la tablet que anota
const origenTactile = path.join(raiz, '..', 'tactile', 'www', 'js');
const TACTILE = ['geometria.js', 'criterio.js', 'formaciones.js', 'partido.js', 'jugada.js', 'dvw.js', 'estadisticas.js', 'qr.js'];
fs.mkdirSync(path.join(destino, 'tactile'), { recursive: true });
TACTILE.forEach((m) => fs.copyFileSync(path.join(origenTactile, m), path.join(destino, 'tactile', m)));
console.log(`Copiados ${MODULOS.length + TACTILE.length} módulos a web/lib`);
