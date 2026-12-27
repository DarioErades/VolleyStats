// Comprueba la sintaxis de todo el JS del monorepo (pc, tablet y servidor-nube)
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const carpetas = [
  'pc/src',
  'pc/test',
  'scripts',
  'tablet/www/js',
  'tablet/ota-server/src',
  'tactile/www/js',
  'tactile/test',
  'servidor-nube/src',
  'servidor-nube/web/js',
  'servidor-nube/web/directo',
  'servidor-nube/test',
];

function obtenerFicheros(dir) {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return obtenerFicheros(ruta);
    return /\.(m?js|cjs)$/.test(nombre) ? [ruta] : [];
  });
}

const fallos = carpetas.flatMap(obtenerFicheros).filter((archivo) => {
  const resultado = spawnSync(process.execPath, ['--check', archivo], { encoding: 'utf8' });
  if (resultado.status !== 0) process.stderr.write(resultado.stderr);
  return resultado.status !== 0;
});

if (fallos.length) {
  console.error(`\n${fallos.length} fichero(s) con errores de sintaxis`);
  process.exit(1);
}
