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
console.log(`Copiados ${MODULOS.length} módulos a web/lib`);
