// Copia de seguridad online de SQLite (VACUUM INTO) con rotación de las últimas 10 copias.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rutaDb = process.env.DB_PATH || path.join(process.env.DATOS || path.join(raiz, 'datos'), 'nube.db');
const dirBackups = process.env.BACKUP_DIR || path.join(path.dirname(rutaDb), 'backups');
const maxCopias = Number(process.env.BACKUP_MAX) || 10;

if (!fs.existsSync(rutaDb)) {
  console.log(`No existe ${rutaDb}, se omite copia de seguridad.`);
  process.exit(0);
}

fs.mkdirSync(dirBackups, { recursive: true });
const marca = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const destino = path.join(dirBackups, `nube-${marca}.db`);

const db = new DatabaseSync(rutaDb);
try {
  db.exec(`VACUUM INTO '${destino.replace(/'/g, "''")}'`);
} finally {
  db.close();
}

const copias = fs.readdirSync(dirBackups)
  .filter((n) => /^nube-\d+\.db$/.test(n))
  .sort()
  .reverse();

for (const vieja of copias.slice(maxCopias)) {
  fs.unlinkSync(path.join(dirBackups, vieja));
}

console.log(`Copia creada: ${destino} (${Math.min(copias.length, maxCopias)} conservadas)`);
