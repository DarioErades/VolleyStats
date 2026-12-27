import { scryptSync, randomBytes, timingSafeEqual, createHash, randomInt } from 'node:crypto';

export function hashPassword(password) {
  const sal = randomBytes(16);
  const h = scryptSync(password, sal, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${sal.toString('base64')}$${h.toString('base64')}`;
}

export function comprobarPassword(password, guardado) {
  const [tipo, sal, h] = String(guardado).split('$');
  if (tipo !== 'scrypt' || !sal || !h) return false;
  const esperado = Buffer.from(h, 'base64');
  const calculado = scryptSync(password, Buffer.from(sal, 'base64'), esperado.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(esperado, calculado);
}

export const nuevoToken = () => `vs_${randomBytes(32).toString('base64url')}`;
export const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');

// Sin 0/O ni 1/I/L para que se pueda dictar o copiar a mano.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const codigoAleatorio = (n) => Array.from({ length: n }, () => ALFABETO[randomInt(ALFABETO.length)]).join('');

// Límite de intentos por IP (login, registro, códigos) para frenar fuerza bruta.
const intentos = new Map();
export function limitar(clave, max = 20, ventanaMs = 15 * 60 * 1000) {
  const ahora = Date.now();
  const x = intentos.get(clave);
  if (!x || x.reset < ahora) { intentos.set(clave, { n: 1, reset: ahora + ventanaMs }); return true; }
  x.n++;
  return x.n <= max;
}
export function superado(clave, max) {
  const x = intentos.get(clave);
  return Boolean(x && x.reset >= Date.now() && x.n >= max);
}
setInterval(() => { const ahora = Date.now(); for (const [k, v] of intentos) if (v.reset < ahora) intentos.delete(k); }, 60_000).unref();
