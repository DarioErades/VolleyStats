// QR de tamaño único (versión 4, corrección L): caben hasta 78 letras, de sobra para el enlace del entrenador
const LADO = 33;
const DATOS = 80;
const CORRECCION = 20;
export const MAX_QR = 78;

const EXP = [];
const LOG = [];
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x = x << 1 ^ (x & 128 ? 0x11d : 0);
}
const por = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function correccion(datos) {
  let generador = [1];
  for (let i = 0; i < CORRECCION; i++) {
    const sig = [...generador, 0];
    generador.forEach((c, k) => { sig[k + 1] ^= por(c, EXP[i]); });
    generador = sig;
  }
  const resto = [...datos, ...new Array(CORRECCION).fill(0)];
  for (let i = 0; i < datos.length; i++) {
    const c = resto[i];
    generador.forEach((g, k) => { resto[i + k] ^= por(g, c); });
  }
  return resto.slice(datos.length);
}

function palabras(texto) {
  const bytes = [...new TextEncoder().encode(texto)];
  if (bytes.length > MAX_QR) return null;
  const bits = [bytes.length, ...bytes].reduce((s, b) => s + b.toString(2).padStart(8, '0'), '0100');
  const lleno = bits.padEnd(Math.min(DATOS * 8, Math.ceil((bits.length + 4) / 8) * 8), '0');
  const datos = lleno.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; datos.length < DATOS; i++) datos.push(i % 2 ? 17 : 236);
  return [...datos, ...correccion(datos)];
}

export function matrizQR(texto) {
  const codigo = palabras(texto);
  if (!codigo) return null;
  const m = Array.from({ length: LADO }, () => new Array(LADO).fill(null));
  const poner = (f, c, v) => { if (f >= 0 && c >= 0 && f < LADO && c < LADO) m[f][c] = v; };
  for (const [f, c] of [[3, 3], [3, LADO - 4], [LADO - 4, 3]]) {
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
      const d = Math.max(Math.abs(i), Math.abs(j));
      poner(f + i, c + j, d !== 4 && d !== 2);
    }
  }
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) m[26 + i][26 + j] = Math.max(Math.abs(i), Math.abs(j)) !== 1;
  for (let i = 8; i < LADO - 8; i++) m[6][i] = m[i][6] = i % 2 === 0;

  // máscara 0 con corrección L
  const formato = '111011111000100';
  const bit = (i) => formato[i] === '1';
  for (let i = 0; i < 15; i++) {
    const [f, c] = i < 6 ? [8, i] : i === 6 ? [8, 7] : i === 7 ? [8, 8] : i === 8 ? [7, 8] : [14 - i, 8];
    m[f][c] = bit(i);
    if (i < 7) m[LADO - 1 - i][8] = bit(i); else m[8][LADO - 15 + i] = bit(i);
  }
  m[LADO - 8][8] = true;

  let n = 0;
  let sube = true;
  for (let c = LADO - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    for (let k = 0; k < LADO; k++) {
      const f = sube ? LADO - 1 - k : k;
      for (const col of [c, c - 1]) {
        if (m[f][col] !== null) continue;
        const dato = n < codigo.length * 8 && Boolean(codigo[n >> 3] >> (7 - (n & 7)) & 1);
        n++;
        m[f][col] = dato !== ((f + col) % 2 === 0);
      }
    }
    sube = !sube;
  }
  return m;
}

export function qrSVG(texto, lado = 220) {
  const m = matrizQR(texto);
  if (!m) return '';
  const d = m.flatMap((fila, f) => fila.map((v, c) => (v ? `M${c} ${f}h1v1h-1z` : ''))).join('');
  return `<svg class="qr" width="${lado}" height="${lado}" viewBox="-4 -4 ${LADO + 8} ${LADO + 8}" shape-rendering="crispEdges" role="img" aria-label="Código QR"><path fill="#fff" d="M-4 -4H${LADO + 4}V${LADO + 4}H-4z"/><path fill="#000" d="${d}"/></svg>`;
}
