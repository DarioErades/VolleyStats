const G = 9.81;
const RADIO_BALON = 0.105;
const ROZAMIENTO = 0.019;
const SIGMA_IMG = 0.0022;
const FOCAL_TIPICA = 0.8;
const ASPECTO_TIPICO = 16 / 9;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function resolverLineal(A, b, conInversa = false) {
  const n = b.length;
  const M = A.map((fila, i) => [...fila, b[i], ...(conInversa ? fila.map((_, j) => (i === j ? 1 : 0)) : [])]);
  const cols = M[0].length;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let f = c + 1; f < n; f++) if (Math.abs(M[f][c]) > Math.abs(M[piv][c])) piv = f;
    if (Math.abs(M[piv][c]) < 1e-14) return null;
    if (piv !== c) [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c];
    for (let j = c; j < cols; j++) M[c][j] /= d;
    for (let f = 0; f < n; f++) {
      const k = M[f][c];
      if (f === c || k === 0) continue;
      for (let j = c; j < cols; j++) M[f][j] -= k * M[c][j];
    }
  }
  return { x: M.map((fila) => fila[n]), inversa: conInversa ? M.map((fila) => fila.slice(n + 1)) : null };
}

// Con las 4 esquinas sale la cámara entera (focal, giro y posición), no solo el plano del suelo.
// La homografía trabaja en 9x18; escalaX/escalaY la pasan a metros reales (en playa la pista es 8x16).
export function crearCamara(HPistaAVideo, { relacionAspecto = ASPECTO_TIPICO, ancho = 9, largo = 18 } = {}) {
  if (!Array.isArray(HPistaAVideo) || HPistaAVideo.length !== 9) return null;
  const asp = Number(relacionAspecto) > 0.2 ? Number(relacionAspecto) : ASPECTO_TIPICO;
  const H = HPistaAVideo;
  const escalas = [9 / ancho, 18 / largo, 1];
  const col = [0, 1, 2].map((j) => [
    (H[j] - 0.5 * H[6 + j]) * escalas[j],
    ((H[3 + j] - 0.5 * H[6 + j]) / asp) * escalas[j],
    H[6 + j] * escalas[j]
  ]);
  const [h1, h2] = col;
  const norma = Math.hypot(...h1) * Math.hypot(...h2);
  const ecs = [
    [(h1[0] * h2[0] + h1[1] * h2[1]) / norma, (-h1[2] * h2[2]) / norma],
    [(h1[0] ** 2 + h1[1] ** 2 - h2[0] ** 2 - h2[1] ** 2) / norma, (h2[2] ** 2 - h1[2] ** 2) / norma]
  ];
  const den = ecs.reduce((s, [a]) => s + a * a, 0);
  const inv2 = den > 1e-9 ? ecs.reduce((s, [a, b]) => s + a * b, 0) / den : 0;
  const focalFiable = inv2 > 0 && 1 / Math.sqrt(inv2) > 0.35 && 1 / Math.sqrt(inv2) < 4;
  const f = focalFiable ? 1 / Math.sqrt(inv2) : FOCAL_TIPICA;

  const sinK = (c) => [c[0] / f, c[1] / f, c[2]];
  let k1 = sinK(h1);
  let k2 = sinK(h2);
  let k3 = sinK(col[2]);
  const centroZ = k1[2] * ancho / 2 + k2[2] * largo / 2 + k3[2];
  const lambda = Math.sign(centroZ || 1) * 2 / (Math.hypot(...k1) + Math.hypot(...k2));
  k1 = k1.map((v) => v * lambda);
  k2 = k2.map((v) => v * lambda);
  k3 = k3.map((v) => v * lambda);
  let arriba = cruz(k2, k1);
  const n = Math.hypot(...arriba) || 1;
  arriba = arriba.map((v) => v / n);

  const P = [0, 1, 2].map((i) => {
    const k = i < 2 ? f : 1;
    return [k1[i] * k, k2[i] * k, arriba[i] * k, k3[i] * k];
  });
  return { P, focal: f, focalFiable, aspecto: asp, ancho, largo };
}

export function proyectar3D(camara, X) {
  const { P, aspecto } = camara;
  const h = P.map((f) => f[0] * X[0] + f[1] * X[1] + f[2] * X[2] + f[3]);
  if (h[2] < 0.05) return null;
  return { u: h[0] / h[2] + 0.5, v: (h[1] / h[2]) * aspecto + 0.5, profundidad: h[2] };
}

// Desplazamiento que añaden gravedad y rozamiento respecto a ir en línea recta desde p0 con v0.
function desviosPorFuerzas(v0, tiempos, rozamiento) {
  const paso = 1 / 120;
  const v = [...v0];
  const d = [0, 0, 0];
  const salida = [];
  let t = 0;
  const avanzar = (dt) => {
    const r = Math.hypot(...v) * rozamiento;
    const a = [-r * v[0], -r * v[1], -G - r * v[2]];
    for (let j = 0; j < 3; j++) {
      d[j] += (v[j] - v0[j]) * dt + 0.5 * a[j] * dt * dt;
      v[j] += a[j] * dt;
    }
    t += dt;
  };
  for (const obj of tiempos) {
    while (obj - t > paso) avanzar(paso);
    if (obj > t) avanzar(obj - t);
    salida.push([...d]);
  }
  return salida;
}

export function posicionEnVuelo(vuelo, t) {
  const tau = Math.max(0, t - vuelo.t0);
  const [d] = desviosPorFuerzas(vuelo.v0, [tau], vuelo.rozamiento);
  return vuelo.p0.map((p, j) => p + vuelo.v0[j] * tau + d[j]);
}

export function tiempoHastaAltura(vuelo, altura, { desde = vuelo.t0, maximo = 3 } = {}) {
  let previo = null;
  for (let t = desde; t <= desde + maximo; t += 1 / 60) {
    const z = posicionEnVuelo(vuelo, t)[2];
    if (previo && previo.z >= altura && z < altura) {
      return previo.t + ((previo.z - altura) / Math.max(1e-6, previo.z - z)) * (t - previo.t);
    }
    previo = { t, z };
  }
  return null;
}

// Reconstruye en 3D uno o varios vuelos seguidos. Cada fotograma da dos ecuaciones lineales y los vuelos
// comparten el punto del toque, así que una colocación o una defensa largas ayudan a situar un remate corto.
// «pistas» añade lo que se sabe de voleibol: { t, eje, valor, sigma } en metros.
export function ajustarVuelos(camara, tramos, { pistas = [], rozamiento = ROZAMIENTO, iteraciones = 6 } = {}) {
  const m = tramos.length;
  const nParams = 3 + 3 * m;
  const { P, aspecto, focal } = camara;
  const obs = [];
  tramos.forEach((tr, k) => {
    const pts = tr.puntos.filter((p) => !p.interpolado);
    const conRadio = pts.filter((p) => p.radioNorm > 0.001).length;
    for (const p of pts) obs.push({ ...p, k, conRadio });
  });
  if (obs.length < 3) return null;
  const tramoDe = (t) => {
    let k = 0;
    while (k < m - 1 && t >= tramos[k].tFin) k++;
    return k;
  };
  const items = [
    ...obs.map((p) => ({ k: p.k, t: p.t })),
    ...pistas.map((p) => ({ k: Number.isInteger(p.tramo) ? p.tramo : tramoDe(p.t), t: p.t })),
    ...tramos.map((tr, k) => ({ k, t: tr.tFin }))
  ].map((x) => ({ k: x.k, tau: Math.max(0, x.t - tramos[x.k].tIni) }));
  const iFin = obs.length + pistas.length;
  const duraciones = tramos.map((tr) => tr.tFin - tr.tIni);

  let vs = tramos.map(() => [0, 0, 0]);
  let prof = null;
  let peso = obs.map(() => 1);
  let sol = null;
  let desvio = null;
  let residuos = null;

  const calcularDesvios = (roz) => {
    const propio = new Array(items.length);
    for (let k = 0; k < m; k++) {
      const idx = items.map((x, i) => i).filter((i) => items[i].k === k).sort((a, b) => items[a].tau - items[b].tau);
      const lista = desviosPorFuerzas(vs[k], idx.map((i) => items[i].tau), roz);
      idx.forEach((i, j) => { propio[i] = lista[j]; });
    }
    const base = [[0, 0, 0]];
    for (let k = 1; k < m; k++) base.push(base[k - 1].map((v, j) => v + propio[iFin + k - 1][j]));
    return items.map((x, i) => propio[i].map((v, j) => v + base[x.k][j]));
  };
  const coefs = (k, tau) => {
    const c = new Array(m + 1).fill(0);
    c[0] = 1;
    for (let j = 0; j < k; j++) c[j + 1] = duraciones[j];
    c[k + 1] = tau;
    return c;
  };

  for (let it = 0; it < iteraciones; it++) {
    desvio = calcularDesvios(it ? rozamiento : 0);
    const A = Array.from({ length: nParams }, () => new Array(nParams).fill(0));
    const b = new Array(nParams).fill(0);
    const anadir = (g, item, d, valor, w) => {
      const c = coefs(item.k, item.tau);
      const fila = [];
      for (const cj of c) fila.push(g[0] * cj, g[1] * cj, g[2] * cj);
      const r = valor - punto(g, d);
      for (let i = 0; i < nParams; i++) {
        if (fila[i] === 0) continue;
        b[i] += w * fila[i] * r;
        for (let j = 0; j < nParams; j++) A[i][j] += w * fila[i] * fila[j];
      }
    };

    obs.forEach((p, i) => {
      const x = p.u - 0.5;
      const y = (p.v - 0.5) / aspecto;
      const z = prof?.[i] || P[2][0] * camara.ancho / 2 + P[2][1] * camara.largo / 2 + P[2][3];
      const w = peso[i] / (SIGMA_IMG * z) ** 2;
      anadir([0, 1, 2].map((j) => P[0][j] - x * P[2][j]), items[i], desvio[i], x * P[2][3] - P[0][3], w);
      anadir([0, 1, 2].map((j) => P[1][j] - y * P[2][j]), items[i], desvio[i], y * P[2][3] - P[1][3], w);
      if (p.radioNorm > 0.001) {
        const zRadio = (RADIO_BALON * focal) / p.radioNorm;
        anadir(P[2], items[i], desvio[i], zRadio - P[2][3], peso[i] / ((0.3 * zRadio) ** 2 * p.conRadio));
      }
    });
    pistas.forEach((q, j) => {
      const e = [0, 0, 0];
      e[q.eje] = 1;
      anadir(e, items[obs.length + j], desvio[obs.length + j], q.valor, 1 / q.sigma ** 2);
    });
    for (let i = 0; i < nParams; i++) A[i][i] += i < 3 ? 1e-6 : 1e-4;

    sol = resolverLineal(A, b, it === iteraciones - 1);
    if (!sol) return null;
    vs = tramos.map((_, k) => sol.x.slice(3 + 3 * k, 6 + 3 * k).map((v) => clamp(v, -45, 45)));
    residuos = obs.map((p, i) => {
      const c = coefs(items[i].k, items[i].tau);
      const X = [0, 1, 2].map((j) => sol.x[j] + desvio[i][j] + vs.reduce((s, v, k) => s + v[j] * c[k + 1], 0));
      const q = proyectar3D(camara, X);
      if (!q) return { r: 1, z: 1 };
      return { r: Math.hypot(q.u - p.u, (q.v - p.v) / aspecto), z: q.profundidad };
    });
    prof = residuos.map((r) => r.z);
    peso = residuos.map(({ r }) => 1 / (1 + (r / (3 * SIGMA_IMG)) ** 2));
  }

  desvio = calcularDesvios(rozamiento);
  let p0 = sol.x.slice(0, 3);
  return tramos.map((tr, k) => {
    const vuelo = { t0: tr.tIni, p0, v0: vs[k], rozamiento };
    p0 = posicionEnVuelo(vuelo, tr.tFin);
    const propios = residuos.filter((_, i) => obs[i].k === k);
    return {
      ...vuelo,
      error: Math.sqrt(propios.reduce((s, x) => s + Math.min(x.r, 0.05) ** 2, 0) / Math.max(1, propios.length)),
      incertidumbre(t) {
        const c = coefs(k, Math.max(0, t - tr.tIni));
        return [0, 1, 2].map((j) => {
          let s = 0;
          for (let a = 0; a <= m; a++) for (let q = 0; q <= m; q++) s += c[a] * c[q] * sol.inversa[3 * a + j][3 * q + j];
          return Math.sqrt(Math.max(0, s));
        });
      }
    };
  });
}

const polinomio = (c, x) => c.reduceRight((s, k) => s * x + k, 0);

function ajustarArco(pts, ini, fin, sigma) {
  const n = fin - ini + 1;
  const tm = (pts[ini].t + pts[fin].t) / 2;
  const grado = n >= 12 ? 3 : (n >= 5 ? 2 : 1);
  let activos = null;
  let cu = null;
  let cv = null;
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    const S = new Array(2 * grado + 1).fill(0);
    const bu = new Array(grado + 1).fill(0);
    const bv = new Array(grado + 1).fill(0);
    for (let i = ini; i <= fin; i++) {
      if (activos && !activos[i - ini]) continue;
      const x = pts[i].t - tm;
      let k = 1;
      for (let e = 0; e <= 2 * grado; e++) {
        S[e] += k;
        if (e <= grado) { bu[e] += k * pts[i].u; bv[e] += k * pts[i].v; }
        k *= x;
      }
    }
    const A = Array.from({ length: grado + 1 }, (_, f) => Array.from({ length: grado + 1 }, (_, c) => S[f + c] + (f === c ? 1e-10 : 0)));
    const su = resolverLineal(A, bu);
    const sv = resolverLineal(A, bv);
    if (!su || !sv) return null;
    cu = su.x;
    cv = sv.x;
    activos = [];
    for (let i = ini; i <= fin; i++) {
      const x = pts[i].t - tm;
      const d = Math.hypot(polinomio(cu, x) - pts[i].u, polinomio(cv, x) - pts[i].v);
      activos.push(d < 3.5 * sigma);
    }
    if (activos.filter(Boolean).length < Math.max(3, n * 0.6)) return null;
  }
  let coste = 0;
  for (let i = ini; i <= fin; i++) {
    const x = pts[i].t - tm;
    const d2 = (polinomio(cu, x) - pts[i].u) ** 2 + (polinomio(cv, x) - pts[i].v) ** 2;
    coste += activos[i - ini] ? d2 / sigma ** 2 : 12;
  }
  return { ini, fin, tm, cu, cv, coste, activos };
}

export function puntoEnArco(arco, t) {
  const x = t - arco.tm;
  return { u: polinomio(arco.cu, x), v: polinomio(arco.cv, x) };
}

function instanteDeCruce(a, b, tA, tB) {
  let mejor = { t: (tA + tB) / 2, d: Infinity };
  const margen = 0.05;
  for (let t = tA - margen; t <= tB + margen; t += 0.004) {
    const p = puntoEnArco(a, t);
    const q = puntoEnArco(b, t);
    const d = Math.hypot(p.u - q.u, p.v - q.v);
    if (d < mejor.d) mejor = { t, d };
  }
  return mejor;
}

// Parte el recorrido en arcos de vuelo libre: donde un arco deja de explicar el balón, alguien lo ha tocado.
// El toque se sitúa en el cruce de los dos arcos, así que tiene más precisión que un fotograma.
export function dividirEnArcos(puntos, { sigma = 0.0032, penalizacion = 26, maxPuntos = 75 } = {}) {
  const pts = puntos.filter((p) => !p.interpolado);
  const n = pts.length;
  if (n < 4) return [];
  const mejor = new Array(n + 1).fill(Infinity);
  const previo = new Array(n + 1).fill(null);
  mejor[0] = 0;
  mejor[1] = 14;
  mejor[2] = 28;
  for (let fin = 2; fin < n; fin++) {
    for (let ini = Math.max(0, fin - maxPuntos); ini <= fin - 2; ini++) {
      if (mejor[ini] === Infinity) continue;
      const arco = ajustarArco(pts, ini, fin, sigma);
      if (!arco) continue;
      const total = mejor[ini] + arco.coste + penalizacion;
      if (total < mejor[fin + 1]) {
        mejor[fin + 1] = total;
        previo[fin + 1] = arco;
      }
    }
    // un punto suelto que no encaja en ningún arco se paga y se salta
    if (mejor[fin] + 14 < mejor[fin + 1]) {
      mejor[fin + 1] = mejor[fin] + 14;
      previo[fin + 1] = null;
    }
  }
  const arcos = [];
  for (let k = n; k > 0;) {
    const arco = previo[k];
    if (!arco) { k--; continue; }
    arcos.unshift(arco);
    k = arco.ini;
  }
  arcos.forEach((a) => {
    a.puntos = pts.slice(a.ini, a.fin + 1).filter((_, i) => a.activos[i]);
    a.tIni = a.puntos[0].t;
    a.tFin = a.puntos[a.puntos.length - 1].t;
    a.toqueIni = false;
    a.toqueFin = false;
  });
  for (let i = 0; i < arcos.length - 1; i++) {
    const a = arcos[i];
    const b = arcos[i + 1];
    if (b.tIni - a.tFin > 0.4) continue;
    const c = instanteDeCruce(a, b, a.tFin, b.tIni);
    if (c.d > 0.05) continue;
    a.tFin = c.t;
    b.tIni = c.t;
    a.toqueFin = true;
    b.toqueIni = true;
  }
  return arcos;
}
