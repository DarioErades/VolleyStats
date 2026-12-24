import {
  ANCHO_PISTA,
  LARGO_PISTA,
  Y_RED,
  proyectarPunto,
  puntoPistaAZona,
  puntoPistaAZona6,
  puntoPistaACono,
  zonaAPuntoPista,
  escalaBalonEnImagen,
  corregirParalajeAltura
} from './ia-pista-geometria.js';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function roiDesdeTransformacion(HPistaAVideo, ancho, alto) {
  let uMin = 1;
  let uMax = 0;
  let vMin = 1;
  let vMax = 0;
  for (const [x, y] of [[0, 0], [ANCHO_PISTA, 0], [ANCHO_PISTA, LARGO_PISTA], [0, LARGO_PISTA]]) {
    const p = proyectarPunto(HPistaAVideo, x, y);
    if (!p) continue;
    uMin = Math.min(uMin, p.x);
    uMax = Math.max(uMax, p.x);
    vMin = Math.min(vMin, p.y);
    vMax = Math.max(vMax, p.y);
  }
  if (uMax <= uMin || vMax <= vMin) {
    return { x0: 0, y0: 0, x1: ancho - 1, y1: alto - 1 };
  }
  const padU = (uMax - uMin) * 0.12;
  const padVArriba = (vMax - vMin) * 0.34;
  const padVAbajo = (vMax - vMin) * 0.08;
  return {
    x0: Math.max(0, Math.floor((uMin - padU) * ancho)),
    y0: Math.max(0, Math.floor((vMin - padVArriba) * alto)),
    x1: Math.min(ancho - 1, Math.ceil((uMax + padU) * ancho)),
    y1: Math.min(alto - 1, Math.ceil((vMax + padVAbajo) * alto))
  };
}

function diffRGB(bufA, idxA, bufB, idxB) {
  const dr = Math.abs(bufA[idxA] - bufB[idxB]);
  const dg = Math.abs(bufA[idxA + 1] - bufB[idxB + 1]);
  const db = Math.abs(bufA[idxA + 2] - bufB[idxB + 2]);
  const dl = Math.abs(
    (bufA[idxA] - bufB[idxB]) * 0.299 +
    (bufA[idxA + 1] - bufB[idxB + 1]) * 0.587 +
    (bufA[idxA + 2] - bufB[idxB + 2]) * 0.114
  );
  const dMax = dr >= dg ? (dr >= db ? dr : db) : (dg >= db ? dg : db);
  return 0.45 * dl + 0.55 * dMax;
}

function bonusColorBalon(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max > 0 ? (max - min) / max : 0;
  const luma = r * 0.299 + g * 0.587 + b * 0.114;
  if (luma > 185 && sat < 0.25) return 0.20;
  if (r > 155 && g > 135 && b < 115) return 0.24;
  if (b > 125 && g > 65 && r < 115) return 0.16;
  return 0;
}

export function calcularFondoMediano(framesRGB, ancho, alto, roi) {
  const nFrames = Array.isArray(framesRGB) ? framesRGB.length : 0;
  if (!nFrames) return null;
  const box = roi || { x0: 0, y0: 0, x1: ancho - 1, y1: alto - 1 };
  const wRoi = box.x1 - box.x0 + 1;
  const hRoi = box.y1 - box.y0 + 1;
  if (wRoi <= 0 || hRoi <= 0) return null;

  const numMuestras = Math.min(13, nFrames);
  const indices = [];
  for (let m = 0; m < numMuestras; m++) {
    indices.push(Math.round((m * (nFrames - 1)) / Math.max(1, numMuestras - 1)));
  }

  const fondo = new Uint8Array(wRoi * hRoi * 3);
  const vals = new Uint8Array(numMuestras);
  const medio = numMuestras >> 1;

  for (let ly = 0; ly < hRoi; ly++) {
    const y = box.y0 + ly;
    const pixRow = y * ancho;
    const outRow = ly * wRoi * 3;
    for (let lx = 0; lx < wRoi; lx++) {
      const pIdx = (pixRow + box.x0 + lx) * 3;
      const oIdx = outRow + lx * 3;
      for (let c = 0; c < 3; c++) {
        for (let m = 0; m < numMuestras; m++) {
          vals[m] = framesRGB[indices[m]][pIdx + c];
        }
        vals.sort();
        fondo[oIdx + c] = vals[medio];
      }
    }
  }
  return fondo;
}

export function extraerCandidatosBalon(framePrev, frameCurr, frameNext, ancho, alto, {
  HVideoAPista,
  HPistaAVideo,
  roi = null,
  fondoMediano = null
} = {}) {
  const box = roi || (HPistaAVideo ? roiDesdeTransformacion(HPistaAVideo, ancho, alto) : { x0: 0, y0: 0, x1: ancho - 1, y1: alto - 1 });
  const wRoi = box.x1 - box.x0 + 1;
  const hRoi = box.y1 - box.y0 + 1;
  if (wRoi <= 4 || hRoi <= 4) return [];

  const total = wRoi * hRoi;
  const diff = new Float32Array(total);
  const diffBg = fondoMediano ? new Float32Array(total) : null;
  let sum = 0;
  let sumSq = 0;

  const bloqTam = 8;
  const bCols = Math.ceil(wRoi / bloqTam);
  const bFilas = Math.ceil(hRoi / bloqTam);
  const bloqAct = fondoMediano ? new Uint16Array(bCols * bFilas) : null;

  for (let ly = 0; ly < hRoi; ly++) {
    const y = box.y0 + ly;
    const filaOff = ly * wRoi;
    const pixOff = y * ancho;
    const bgRowOff = filaOff * 3;
    const bRow = (ly >> 3) * bCols;
    for (let lx = 0; lx < wRoi; lx++) {
      const i = (pixOff + box.x0 + lx) * 3;
      const dp = diffRGB(frameCurr, i, framePrev, i);
      const dn = diffRGB(frameCurr, i, frameNext, i);
      const d = dp < dn ? dp : dn;
      const k = filaOff + lx;
      diff[k] = d;
      sum += d;
      sumSq += d * d;
      if (diffBg) {
        const db = diffRGB(frameCurr, i, fondoMediano, bgRowOff + lx * 3);
        diffBg[k] = db;
        if (db >= 18) bloqAct[bRow + (lx >> 3)]++;
      }
    }
  }

  const media = sum / total;
  const std = Math.sqrt(Math.max(0, sumSq / total - media * media));
  const umbralMot = clamp(media + 3.0 * std, 16, 48);
  const umbralBg = 14;

  const mask = new Uint8Array(total);
  let activos = 0;
  for (let k = 0; k < total; k++) {
    if (diff[k] >= umbralMot && (!diffBg || diffBg[k] >= umbralBg)) {
      mask[k] = 1;
      activos++;
    }
  }
  if (!activos) return [];

  const cola = new Int32Array(Math.min(total, 4096));
  const candidatos = [];

  for (let ly = 0; ly < hRoi; ly++) {
    const filaOff = ly * wRoi;
    for (let lx = 0; lx < wRoi; lx++) {
      const start = filaOff + lx;
      if (mask[start] !== 1) continue;

      let head = 0;
      let tail = 0;
      mask[start] = 2;
      cola[tail++] = start;

      let area = 0;
      let sx = 0;
      let sy = 0;
      let minX = lx;
      let maxX = lx;
      let minY = ly;
      let maxY = ly;
      let sumD = 0;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;

      while (head < tail) {
        const cur = cola[head++];
        const cy = Math.floor(cur / wRoi);
        const cx = cur - cy * wRoi;
        area++;
        sx += cx;
        sy += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        sumD += diff[cur];

        const pIdx = ((box.y0 + cy) * ancho + (box.x0 + cx)) * 3;
        sumR += frameCurr[pIdx];
        sumG += frameCurr[pIdx + 1];
        sumB += frameCurr[pIdx + 2];

        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= hRoi) continue;
          const nRow = ny * wRoi;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= wRoi) continue;
            const nIdx = nRow + nx;
            if (mask[nIdx] === 1) {
              mask[nIdx] = 2;
              if (tail < cola.length) cola[tail++] = nIdx;
            }
          }
        }
      }

      if (area < 3) continue;

      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const cLocalX = sx / area;
      const cLocalY = sy / area;
      const cxImg = box.x0 + cLocalX;
      const cyImg = box.y0 + cLocalY;
      const u = cxImg / ancho;
      const v = cyImg / alto;

      let diamEspPx = Math.max(4, ancho * 0.016);
      if (HVideoAPista && HPistaAVideo) {
        const pPista = proyectarPunto(HVideoAPista, u, v);
        if (pPista) {
          const xC = clamp(pPista.x, -2, ANCHO_PISTA + 2);
          const yC = clamp(pPista.y, -2, LARGO_PISTA + 2);
          diamEspPx = escalaBalonEnImagen(HPistaAVideo, xC, yC) * ancho;
        }
      }
      diamEspPx = clamp(diamEspPx, 3.5, ancho * 0.09);

      const ladoMax = Math.max(bw, bh);
      const ladoMin = Math.min(bw, bh);
      if (ladoMax > diamEspPx * 3.8 || sideRatio(bw, bh) > 3.6) continue;

      const radioEq = Math.sqrt(area / Math.PI);
      const diamEq = radioEq * 2;
      const ratioTam = diamEq / diamEspPx;
      if (ratioTam < 0.32 || ratioTam > 3.2) continue;

      const areaBbox = bw * bh;
      const compacidad = area / areaBbox;
      if (compacidad < 0.25) continue;

      let aislamiento = 1.0;
      if (bloqAct) {
        const bc = Math.floor(cLocalX) >> 3;
        const br = Math.floor(cLocalY) >> 3;
        let vecSum = 0;
        let vecTot = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const nr = br + dy;
          if (nr < 0 || nr >= bFilas) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nc = bc + dx;
            if (nc < 0 || nc >= bCols) continue;
            vecSum += bloqAct[nr * bCols + nc];
            vecTot += 64;
          }
        }
        const ocup = vecTot > 0 ? vecSum / vecTot : 0;
        if (ocup > 0.32) aislamiento = 0.65;
        else if (ocup > 0.2) aislamiento = 0.85;
      }

      const scoreTam = Math.exp(-Math.pow(Math.log(Math.max(0.2, ratioTam)), 2) / 0.9);
      const scoreCirc = clamp(1 - (ladoMax / Math.max(1, ladoMin) - 1) * 0.25, 0.2, 1) * clamp(compacidad * 1.25, 0.3, 1);
      const meanD = sumD / area;
      const scoreMov = clamp((meanD - umbralMot * 0.5) / 75, 0.15, 1);
      const scoreColor = bonusColorBalon(sumR / area, sumG / area, sumB / area);

      const score = (scoreTam * 0.36 + scoreCirc * 0.26 + scoreMov * 0.24 + scoreColor) * (0.7 + 0.3 * aislamiento);
      candidatos.push({
        u,
        v,
        score,
        radioNorm: radioEq / ancho,
        area,
        movimiento: meanD,
        aislamiento
      });
    }
  }

  candidatos.sort((a, b) => b.score - a.score);
  return candidatos.slice(0, 14);
}

function sideRatio(w, h) {
  return Math.max(w, h) / Math.max(1, Math.min(w, h));
}

export function rastrearTrayectorias(candidatosPorFrame, { fps = 30, tInicio = 0 } = {}) {
  const dtFrame = 1 / Math.max(1, fps);
  const gNorm = 0.28;
  const maxGap = 3;
  const pistasActivas = [];
  const terminadas = [];

  for (let i = 0; i < candidatosPorFrame.length; i++) {
    const entry = candidatosPorFrame[i];
    const frameIdx = entry?.frame ?? i;
    const t = entry?.t ?? (tInicio + frameIdx * dtFrame);
    const cands = Array.isArray(entry?.candidatos) ? entry.candidatos : (Array.isArray(entry) ? entry : []);
    const usados = new Set();

    pistasActivas.sort((a, b) => b.scoreTotal - a.scoreTotal);

    for (const pista of pistasActivas) {
      const ult = pista.puntos[pista.puntos.length - 1];
      const gapFrames = frameIdx - ult.frame;
      if (gapFrames <= 0 || gapFrames > maxGap + 1) continue;

      const dt = gapFrames * dtFrame;
      const tieneVel = pista.puntos.length >= 2;
      let predU = ult.u;
      let predV = ult.v;
      let vu = 0;
      let vv = 0;
      if (tieneVel) {
        const pen = pista.puntos[pista.puntos.length - 2];
        const dtp = Math.max(dtFrame, pen.t !== undefined ? ult.t - pen.t : (ult.frame - pen.frame) * dtFrame);
        vu = (ult.u - pen.u) / dtp;
        vv = (ult.v - pen.v) / dtp;
        predU = ult.u + vu * dt;
        predV = ult.v + vv * dt + 0.5 * gNorm * dt * dt;
      }

      const baseRadio = tieneVel ? 0.048 : 0.085;
      const radioBusqueda = baseRadio * (1 + (gapFrames - 1) * 0.65);
      const normVPrev = Math.hypot(vu, vv);
      let mejorIdx = -1;
      let mejorCoste = Infinity;

      for (let c = 0; c < cands.length; c++) {
        if (usados.has(c)) continue;
        const cand = cands[c];
        const d = Math.hypot(cand.u - predU, cand.v - predV);
        if (d > radioBusqueda) continue;
        const du = cand.u - ult.u;
        const dv = cand.v - ult.v;
        const dSalto = Math.hypot(du, dv);
        if (dSalto < 0.002 && tieneVel) continue;
        if (tieneVel && normVPrev > 0.25 && dSalto > 0.012) {
          const cosDir = (vu * du + vv * dv) / (normVPrev * dSalto);
          if (cosDir < -0.55) continue;
        }
        const coste = d - cand.score * 0.014;
        if (coste < mejorCoste) {
          mejorCoste = coste;
          mejorIdx = c;
        }
      }

      if (mejorIdx >= 0) {
        const cand = cands[mejorIdx];
        pista.puntos.push({
          frame: frameIdx,
          t,
          u: cand.u,
          v: cand.v,
          score: cand.score,
          radioNorm: cand.radioNorm,
          aislamiento: cand.aislamiento ?? 1
        });
        pista.scoreTotal += cand.score;
        pista.ultimoFrame = frameIdx;
        usados.add(mejorIdx);
      }
    }

    for (let p = pistasActivas.length - 1; p >= 0; p--) {
      if (frameIdx - pistasActivas[p].ultimoFrame > maxGap) {
        const cerrada = pistasActivas.splice(p, 1)[0];
        if (cerrada.puntos.length >= 4) terminadas.push(cerrada);
      }
    }

    for (let c = 0; c < cands.length; c++) {
      if (usados.has(c)) continue;
      const cand = cands[c];
      pistasActivas.push({
        puntos: [{
          frame: frameIdx,
          t,
          u: cand.u,
          v: cand.v,
          score: cand.score,
          radioNorm: cand.radioNorm,
          aislamiento: cand.aislamiento ?? 1
        }],
        scoreTotal: cand.score,
        ultimoFrame: frameIdx
      });
    }

    if (pistasActivas.length > 50) {
      pistasActivas.sort((a, b) => (b.puntos.length * 0.7 + b.scoreTotal) - (a.puntos.length * 0.7 + a.scoreTotal));
      const sobrantes = pistasActivas.splice(50);
      for (const s of sobrantes) {
        if (s.puntos.length >= 4) terminadas.push(s);
      }
    }
  }

  for (const p of pistasActivas) {
    if (p.puntos.length >= 4) terminadas.push(p);
  }

  return terminadas.sort((a, b) => b.puntos.length - a.puntos.length || b.scoreTotal - a.scoreTotal);
}

function r2Lineal(ts, ys) {
  const n = ts.length;
  if (n < 3) return 1;
  const mt = ts.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denT = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dt = ts[i] - mt;
    const dy = ys[i] - my;
    num += dt * dy;
    denT += dt * dt;
    denY += dy * dy;
  }
  if (denY < 1e-6) return 0.9;
  if (denT < 1e-8) return 0;
  return clamp((num * num) / (denT * denY), 0, 1);
}

function ajusteCuadratico(ts, ys) {
  const n = ts.length;
  if (n < 4) return { r2: r2Lineal(ts, ys), c2: 0 };
  const t0 = ts[0];
  const xs = ts.map((t) => t - t0);
  let s0 = n, s1 = 0, s2 = 0, s3 = 0, s4 = 0;
  let sy = 0, sxy = 0, sx2y = 0;
  for (let i = 0; i < n; i++) {
    const x = xs[i];
    const x2 = x * x;
    const y = ys[i];
    s1 += x;
    s2 += x2;
    s3 += x2 * x;
    s4 += x2 * x2;
    sy += y;
    sxy += x * y;
    sx2y += x2 * y;
  }
  const M = [
    [s0, s1, s2, sy],
    [s1, s2, s3, sxy],
    [s2, s3, s4, sx2y]
  ];
  for (let c = 0; c < 3; c++) {
    let piv = c;
    for (let f = c + 1; f < 3; f++) if (Math.abs(M[f][c]) > Math.abs(M[piv][c])) piv = f;
    if (Math.abs(M[piv][c]) < 1e-12) return { r2: r2Lineal(ts, ys), c2: 0 };
    if (piv !== c) [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c];
    for (let j = c; j <= 3; j++) M[c][j] /= d;
    for (let f = 0; f < 3; f++) {
      if (f === c) continue;
      const fac = M[f][c];
      for (let j = c; j <= 3; j++) M[f][j] -= fac * M[c][j];
    }
  }
  const c0 = M[0][3], c1 = M[1][3], c2 = M[2][3];
  const my = sy / n;
  let ssTot = 0;
  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const pred = c0 + c1 * xs[i] + c2 * xs[i] * xs[i];
    ssRes += Math.pow(ys[i] - pred, 2);
    ssTot += Math.pow(ys[i] - my, 2);
  }
  if (ssTot < 1e-6) return { r2: 0.9, c2 };
  return { r2: clamp(1 - ssRes / ssTot, 0, 1), c2 };
}

function dividirPorQuiebres(puntos) {
  if (puntos.length < 4) return [];
  const cortes = [0];
  for (let i = 1; i < puntos.length - 1; i++) {
    const a = puntos[i - 1];
    const b = puntos[i];
    const c = puntos[i + 1];
    const dt1 = Math.max(1e-3, b.t - a.t);
    const dt2 = Math.max(1e-3, c.t - b.t);
    const v1x = (b.u - a.u) / dt1;
    const v1y = (b.v - a.v) / dt1;
    const v2x = (c.u - b.u) / dt2;
    const v2y = (c.v - b.v) / dt2;
    const n1 = Math.hypot(v1x, v1y);
    const n2 = Math.hypot(v2x, v2y);
    if (n1 < 1e-3 || n2 < 1e-3) continue;
    const cosAng = clamp((v1x * v2x + v1y * v2y) / (n1 * n2), -1, 1);
    const angulo = Math.acos(cosAng);
    const esReboteVertical = (b.v - a.v) > 0.006 && (c.v - b.v) < -0.003;
    const cambioRapidez = n2 / n1 > 2.2 || n1 / n2 > 2.4;
    if (angulo > (45 * Math.PI) / 180 || esReboteVertical || cambioRapidez) {
      cortes.push(i);
    }
  }
  cortes.push(puntos.length - 1);

  const segmentos = [];
  for (let i = 0; i < cortes.length - 1; i++) {
    const ini = cortes[i];
    const fin = cortes[i + 1];
    const seg = puntos.slice(ini, fin + 1);
    if (seg.length >= 4) segmentos.push({ puntos: seg, trasQuiebre: ini > 0 });
  }
  return segmentos.length ? segmentos : [{ puntos, trasQuiebre: false }];
}

function evaluarSegmento(segObj, {
  HVideoAPista,
  HPistaAVideo,
  ladoEquipo,
  zonaOrigenConocida,
  resultadoAccion,
  direccionModo,
  tReferencia
}) {
  const seg = Array.isArray(segObj) ? segObj : segObj.puntos;
  const trasQuiebre = Array.isArray(segObj) ? false : Boolean(segObj.trasQuiebre);
  if (seg.length < 4) return null;
  const pIni = seg[0];
  const pFin = seg[seg.length - 1];
  const duracion = pFin.t - pIni.t;
  if (duracion < 0.08) return null;

  const oriImgCorr = corregirParalajeAltura(HPistaAVideo, HVideoAPista, pIni.u, pIni.v, 2.7);
  const oriPista = proyectarPunto(HVideoAPista, oriImgCorr.u, oriImgCorr.v);
  const oriRaw = proyectarPunto(HVideoAPista, pIni.u, pIni.v);
  const finPista = proyectarPunto(HVideoAPista, pFin.u, pFin.v);
  if (!oriPista || !finPista) return null;

  const avanzaEnPista = ladoEquipo === 'cerca'
    ? (oriPista.y - finPista.y)
    : (finPista.y - oriPista.y);
  const avanzaSinCorr = oriRaw
    ? (ladoEquipo === 'cerca' ? (oriRaw.y - finPista.y) : (finPista.y - oriRaw.y))
    : avanzaEnPista;

  if (Math.max(avanzaEnPista, avanzaSinCorr) < 2.0) return null;

  const esBloqueado = resultadoAccion === '/';
  if (!esBloqueado) {
    if (ladoEquipo === 'cerca') {
      if (oriPista.y < Y_RED - 2.8 || finPista.y > Y_RED + 0.8) return null;
    } else {
      if (oriPista.y > Y_RED + 2.8 || finPista.y < Y_RED - 0.8) return null;
    }
  }

  const distPista = Math.hypot(finPista.x - oriPista.x, finPista.y - oriPista.y);
  const velPista = distPista / duracion;
  if (velPista < 4.5 || velPista > 48) return null;

  const ts = seg.map((p) => p.t);
  const us = seg.map((p) => p.u);
  const vs = seg.map((p) => p.v);
  const suaveU = r2Lineal(ts, us);
  const { r2: suaveV, c2 } = ajusteCuadratico(ts, vs);
  if (c2 < -0.45) return null;
  const suavidad = 0.45 * suaveU + 0.55 * suaveV;

  const distImg = Math.hypot(pFin.u - pIni.u, pFin.v - pIni.v);
  const velImg = distImg / duracion;
  if (velImg < 0.08) return null;

  const scoreDireccion = clamp((Math.max(avanzaEnPista, avanzaSinCorr) - 1.5) / 8.5, 0.25, 1);
  const scoreLongitud = clamp(seg.length / 10, 0.35, 1);
  const scoreMediaDet = clamp(seg.reduce((a, p) => a + p.score, 0) / seg.length, 0.2, 1);
  const aislamientoMedio = seg.reduce((a, p) => a + (p.aislamiento ?? 1), 0) / seg.length;
  const scoreVel = clamp((velPista - 4.5) / 18, 0.25, 1);

  let scoreOrigen = 0.5;
  if (zonaOrigenConocida >= 1 && zonaOrigenConocida <= 9) {
    const zPos = zonaAPuntoPista(zonaOrigenConocida, { mitad: 'propia', ladoEquipo });
    if (zPos) {
      const distOriX = Math.abs(oriPista.x - zPos.x);
      const distOriY = Math.abs(oriPista.y - zPos.y);
      scoreOrigen = Math.exp(-((distOriX * distOriX) / 9 + (distOriY * distOriY) / 25));
    }
  }

  let factorTiempo = 0.9;
  if (Number.isFinite(tReferencia) && tReferencia > 0) {
    const tEsperado = tReferencia - 1.2;
    const tMed = (pIni.t + pFin.t) / 2;
    if (pIni.t > tReferencia + 0.25) {
      factorTiempo = 0.35;
    } else {
      const diffT = tMed - tEsperado;
      factorTiempo = 0.55 + 0.45 * Math.exp(-(diffT * diffT) / (2 * 2.1 * 2.1));
    }
  }

  const dest = puntoPistaAZona(finPista.x, finPista.y, ladoEquipo, { mitadForzada: 'rival' });
  const oriRes = puntoPistaAZona(oriPista.x, oriPista.y, ladoEquipo, { mitadForzada: 'propia' });

  let penalFuera = 0;
  if (dest.fueraDePista) {
    penalFuera = resultadoAccion === '='
      ? clamp((dest.margenFuera - 1.5) * 0.08, 0, 0.2)
      : clamp(dest.margenFuera * 0.14, 0, 0.35);
  }

  const bonusQuiebre = trasQuiebre ? 0.10 : 0;
  const bruto = (
    suavidad * 0.27 +
    scoreDireccion * 0.20 +
    scoreLongitud * 0.14 +
    scoreMediaDet * 0.12 +
    aislamientoMedio * 0.09 +
    scoreOrigen * 0.10 +
    scoreVel * 0.08 +
    bonusQuiebre
  ) * factorTiempo - penalFuera;

  const confianza = Math.round(clamp(bruto * 105, 0, 99));
  const zonaOriFinal = (zonaOrigenConocida >= 1 && zonaOrigenConocida <= 9) ? Number(zonaOrigenConocida) : oriRes.zona;
  const conoDestino = direccionModo === 'conos'
    ? puntoPistaACono(zonaOriFinal, finPista.x, finPista.y, ladoEquipo)
    : 0;

  let tiempoGolpeo = pIni.t;
  if (seg.length >= 2) {
    const pasoAntes = ladoEquipo === 'cerca' ? oriPista.y < Y_RED : oriPista.y > Y_RED;
    if (pasoAntes) {
      const dt01 = Math.max(1e-3, seg[1].t - seg[0].t);
      const p1Raw = proyectarPunto(HVideoAPista, seg[1].u, seg[1].v);
      if (p1Raw && oriRaw) {
        const vy = (p1Raw.y - oriRaw.y) / dt01;
        if (Math.abs(vy) > 1.5) {
          const dtExtra = clamp((Y_RED - oriPista.y) / vy, -0.15, 0.15);
          if (dtExtra < 0) tiempoGolpeo = Math.max(0, pIni.t + dtExtra);
        }
      }
    }
  }

  return {
    detectado: true,
    confianza,
    score: bruto,
    zonaOrigen: zonaOriFinal,
    zonaOrigenDetectada: oriRes.zona,
    zonaDestino: direccionModo === 'conos' ? 0 : dest.zona,
    subzonaDestino: '',
    conoDestino,
    tiempoGolpeo: Math.round(tiempoGolpeo * 100) / 100,
    tiempoImpacto: Math.round(pFin.t * 100) / 100,
    puntoOrigen: { u: oriImgCorr.u, v: oriImgCorr.v },
    puntoGolpeo: { u: pIni.u, v: pIni.v },
    puntoDestino: { u: pFin.u, v: pFin.v },
    trayectoria: seg.map((p) => ({ t: Math.round(p.t * 100) / 100, u: p.u, v: p.v })),
    fueraDePista: dest.fueraDePista
  };
}

export function detectarAtaqueEnVentana(framesRGB, { ancho, alto, fps = 30, tInicio = 0 }, {
  HVideoAPista,
  HPistaAVideo,
  ladoEquipo = 'cerca',
  zonaOrigenConocida = 0,
  resultadoAccion = '+',
  direccionModo = 'zonas',
  tReferencia = 0
} = {}) {
  if (!Array.isArray(framesRGB) || framesRGB.length < 6) {
    return { detectado: false, confianza: 0, motivo: 'Ventana de vídeo demasiado corta' };
  }
  if (!HVideoAPista || !HPistaAVideo) {
    return { detectado: false, confianza: 0, motivo: 'Pista sin calibrar' };
  }

  const roi = roiDesdeTransformacion(HPistaAVideo, ancho, alto);
  const fondoMediano = calcularFondoMediano(framesRGB, ancho, alto, roi);
  const dt = 1 / Math.max(1, fps);
  const candidatosPorFrame = [];

  for (let i = 1; i < framesRGB.length - 1; i++) {
    const candidatos = extraerCandidatosBalon(framesRGB[i - 1], framesRGB[i], framesRGB[i + 1], ancho, alto, {
      HVideoAPista,
      HPistaAVideo,
      roi,
      fondoMediano
    });
    candidatosPorFrame.push({ frame: i, t: tInicio + i * dt, candidatos });
  }

  const trayectorias = rastrearTrayectorias(candidatosPorFrame, { fps, tInicio });
  if (!trayectorias.length) {
    return { detectado: false, confianza: 0, motivo: 'No se detectó movimiento claro del balón en este tramo' };
  }

  let mejor = null;
  for (const tr of trayectorias) {
    const subsegmentos = dividirPorQuiebres(tr.puntos);
    for (const segObj of subsegmentos) {
      const ev = evaluarSegmento(segObj, {
        HVideoAPista,
        HPistaAVideo,
        ladoEquipo,
        zonaOrigenConocida: Number(zonaOrigenConocida) || 0,
        resultadoAccion,
        direccionModo,
        tReferencia
      });
      if (ev && (!mejor || ev.score > mejor.score)) mejor = ev;
    }
  }

  if (!mejor || mejor.confianza < 25) {
    return { detectado: false, confianza: mejor?.confianza || 0, motivo: 'No se encontró una trayectoria compatible hacia campo rival' };
  }

  const { score: _s, ...salida } = mejor;
  return { ...salida, motivo: '' };
}

export function filtrarOutliersBalon(detecciones) {
  const validas = (Array.isArray(detecciones) ? detecciones : [])
    .filter((d) => d && d.visible && Number.isFinite(d.u) && Number.isFinite(d.v) && (Number(d.score) || 0) >= 0.35)
    .sort((a, b) => (a.frame ?? 0) - (b.frame ?? 0));
  if (validas.length < 2) return [];

  return validas.filter((a, idx) => {
    const fA = a.frame ?? idx;
    const maxGap = (Number(a.score) || 0) >= 0.85 ? 5 : 3;
    for (let j = 0; j < validas.length; j++) {
      if (j === idx) continue;
      const b = validas[j];
      const df = Math.abs((b.frame ?? j) - fA);
      if (df === 0 || df > maxGap) continue;
      const dist = Math.hypot(b.u - a.u, b.v - a.v);
      if (dist <= 0.14 * df) return true;
    }
    return false;
  });
}

export function construirTrayectoriasBalon(deteccionesFiltradas, { fps = 30, maxGap = 4 } = {}) {
  const lista = (Array.isArray(deteccionesFiltradas) ? deteccionesFiltradas : [])
    .slice()
    .sort((a, b) => (a.frame ?? 0) - (b.frame ?? 0));
  if (!lista.length) return [];

  const dtFrame = 1 / Math.max(1, fps);
  const trazas = [];

  for (const det of lista) {
    const frame = det.frame ?? 0;
    const t = Number.isFinite(det.t) ? det.t : frame * dtFrame;
    const punto = {
      frame,
      t,
      u: det.u,
      v: det.v,
      score: Number(det.score) || 0,
      radioNorm: Number(det.radioNorm) || 0,
      interpolado: false
    };

    let mejorTraza = null;
    let mejorCoste = Infinity;

    for (const traza of trazas) {
      const ult = traza[traza.length - 1];
      const gap = frame - ult.frame;
      if (gap <= 0 || gap > maxGap) continue;

      const distUlt = Math.hypot(punto.u - ult.u, punto.v - ult.v);
      const limUlt = Math.max(0.06, 0.13 * gap);
      let coste = distUlt;
      let ok = distUlt <= limUlt;

      if (traza.length >= 2) {
        const pen = traza[traza.length - 2];
        const dtPrev = Math.max(dtFrame, ult.t - pen.t);
        const dt = Math.max(dtFrame, t - ult.t);
        const predU = ult.u + ((ult.u - pen.u) / dtPrev) * dt;
        const predV = ult.v + ((ult.v - pen.v) / dtPrev) * dt;
        const distPred = Math.hypot(punto.u - predU, punto.v - predV);
        if (distPred <= Math.max(0.055, 0.08 * gap)) {
          ok = true;
          coste = Math.min(coste, distPred * 0.85);
        }
      }

      if (ok && coste < mejorCoste) {
        mejorCoste = coste;
        mejorTraza = traza;
      }
    }

    if (mejorTraza) {
      const ult = mejorTraza[mejorTraza.length - 1];
      const gap = frame - ult.frame;
      if (gap > 1 && gap <= maxGap) {
        for (let k = 1; k < gap; k++) {
          const alpha = k / gap;
          mejorTraza.push({
            frame: ult.frame + k,
            t: ult.t + (t - ult.t) * alpha,
            u: ult.u + (punto.u - ult.u) * alpha,
            v: ult.v + (punto.v - ult.v) * alpha,
            score: (ult.score + punto.score) * 0.45,
            radioNorm: ult.radioNorm + (punto.radioNorm - ult.radioNorm) * alpha,
            interpolado: true
          });
        }
      }
      mejorTraza.push(punto);
    } else {
      trazas.push([punto]);
    }
  }

  return trazas.filter((tr) => tr.filter((p) => !p.interpolado).length >= 3);
}

export function detectarContactosBalon(puntos) {
  const n = Array.isArray(puntos) ? puntos.length : 0;
  if (n < 5) return [];

  const candidatos = [];
  for (let i = 1; i < n - 1; i++) {
    const i0 = Math.max(0, i - 3);
    const i1 = Math.min(n - 1, i + 3);
    const a = puntos[i0];
    const b = puntos[i];
    const c = puntos[i1];
    const dt1 = Math.max(1e-3, b.t - a.t);
    const dt2 = Math.max(1e-3, c.t - b.t);
    const v1x = (b.u - a.u) / dt1;
    const v1y = (b.v - a.v) / dt1;
    const v2x = (c.u - b.u) / dt2;
    const v2y = (c.v - b.v) / dt2;
    const n1 = Math.hypot(v1x, v1y);
    const n2 = Math.hypot(v2x, v2y);

    const cosAng = (n1 > 1e-3 && n2 > 1e-3) ? clamp((v1x * v2x + v1y * v2y) / (n1 * n2), -1, 1) : 1;
    const ang = Math.acos(cosAng);
    const esAngulo = n1 > 0.05 && n2 > 0.05 && ang > (32 * Math.PI) / 180;
    const esAcel = (n1 > 0.03 && n2 / n1 > 1.75) || (n2 > 0.03 && n1 / n2 > 2.0);
    const esRebote = v1y > 0.12 && v2y < -0.05;

    if (esAngulo || esAcel || esRebote) {
      const fuerza = (ang / Math.PI)
        + Math.min(2, Math.abs(Math.log(Math.max(0.05, n2) / Math.max(0.05, n1)))) * 0.6
        + (esRebote ? 1.2 : 0);
      candidatos.push({ indice: i, fuerza });
    }
  }

  candidatos.sort((a, b) => b.fuerza - a.fuerza);
  const elegidos = [];
  for (const cand of candidatos) {
    if (elegidos.some((e) => Math.abs(e - cand.indice) <= 2)) continue;
    elegidos.push(cand.indice);
  }
  return elegidos.sort((a, b) => a - b);
}

function escalaVerticalEnPunto(HPistaAVideo, x, y) {
  const xC = clamp(x, 0, ANCHO_PISTA);
  const yC = clamp(y, 0, LARGO_PISTA);
  const pBase = proyectarPunto(HPistaAVideo, xC, yC);
  const pPaso = proyectarPunto(HPistaAVideo, xC, clamp(yC + 1, 0, LARGO_PISTA));
  const pAtras = proyectarPunto(HPistaAVideo, xC, clamp(yC - 1, 0, LARGO_PISTA));
  if (pBase && pPaso && Math.abs(pPaso.y - pBase.y) > 1e-5) return Math.abs(pPaso.y - pBase.y);
  if (pBase && pAtras && Math.abs(pBase.y - pAtras.y) > 1e-5) return Math.abs(pBase.y - pAtras.y);
  return 0;
}

function proyectarOrigenAlto(HPistaAVideo, HVideoAPista, u, v, alturaMetros = 2.8) {
  const pRaw = proyectarPunto(HVideoAPista, u, v);
  const fuera = !pRaw || pRaw.y < 0 || pRaw.y > LARGO_PISTA;
  const xRef = pRaw && Number.isFinite(pRaw.x) ? clamp(pRaw.x, 0, ANCHO_PISTA) : 4.5;
  const escalaY = fuera
    ? escalaVerticalEnPunto(HPistaAVideo, xRef, Y_RED)
    : escalaVerticalEnPunto(HPistaAVideo, xRef, pRaw.y);
  const deltaV = clamp(alturaMetros * (escalaY > 0 ? escalaY * 0.72 : 0.048), 0, 0.28);
  const vCorr = clamp(v + deltaV, 0, 0.999);
  const pCorr = proyectarPunto(HVideoAPista, u, vCorr);
  return { uCorr: u, vCorr, pista: pCorr || pRaw };
}

export function evaluarSegmentoBalon(seg, {
  HVideoAPista,
  HPistaAVideo,
  ladoEquipo = 'cerca',
  zonaOrigenConocida = 0,
  resultadoAccion = '+',
  direccionModo = 'zonas',
  tReferencia = 0,
  tieneQuiebreInicio = false,
  tieneQuiebreFin = false
} = {}) {
  if (!Array.isArray(seg) || seg.length < 3) return null;
  const reales = seg.filter((p) => !p.interpolado);
  if (reales.length < 3) return null;

  const pIni = seg[0];
  const pFin = seg[seg.length - 1];
  const duracion = pFin.t - pIni.t;
  if (duracion < 0.09 || duracion > 2.2) return null;

  const esBloqueado = resultadoAccion === '/';
  const hFin = (resultadoAccion === '#' || resultadoAccion === '=') ? 0.15 : (esBloqueado ? 2.1 : 0.70);
  const finCorrImg = corregirParalajeAltura(HPistaAVideo, HVideoAPista, pFin.u, pFin.v, hFin);
  const finCorrPista = proyectarPunto(HVideoAPista, finCorrImg.u, finCorrImg.v);
  const finRawPista = proyectarPunto(HVideoAPista, pFin.u, pFin.v);
  const enRango = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= -4 && p.x <= ANCHO_PISTA + 4 && p.y >= -4 && p.y <= LARGO_PISTA + 4;
  const finPista = enRango(finCorrPista) ? finCorrPista : finRawPista;
  if (!finPista || !Number.isFinite(finPista.x) || !Number.isFinite(finPista.y)) return null;

  if (!esBloqueado) {
    if (finPista.x < -3.5 || finPista.x > ANCHO_PISTA + 3.5) return null;
    if (ladoEquipo === 'cerca') {
      if (finPista.y > Y_RED + 1.2 || finPista.y < -3.5) return null;
    } else {
      if (finPista.y < Y_RED - 1.2 || finPista.y > LARGO_PISTA + 3.5) return null;
    }
  }

  const oriObj = proyectarOrigenAlto(HPistaAVideo, HVideoAPista, pIni.u, pIni.v, 2.8);
  const oriPista = oriObj.pista;
  if (!oriPista || !Number.isFinite(oriPista.x) || !Number.isFinite(oriPista.y)) return null;

  const avanzaEnPista = ladoEquipo === 'cerca'
    ? (oriPista.y - finPista.y)
    : (finPista.y - oriPista.y);
  const radioIni = Number(pIni.radioNorm) || 0;
  const radioFin = Number(pFin.radioNorm) || 0;
  const creceRadio = radioIni > 0.002 && radioFin > radioIni * 1.10;
  const decreceRadio = radioIni > 0.002 && radioFin > 0 && radioFin < radioIni * 0.90;

  if (!esBloqueado) {
    const avanzaOk = avanzaEnPista >= 1.5
      || (ladoEquipo === 'lejos' && (pFin.v - pIni.v) >= 0.05)
      || (ladoEquipo === 'cerca' && decreceRadio);
    if (!avanzaOk) return null;
  }

  const distPista = Math.hypot(finPista.x - oriPista.x, finPista.y - oriPista.y);
  const velPista = distPista / duracion;
  if (velPista < 3.5 || velPista > 50) return null;

  const distImg = Math.hypot(pFin.u - pIni.u, pFin.v - pIni.v);
  const velImg = distImg / duracion;
  if (velImg < 0.07) return null;

  const ts = seg.map((p) => p.t);
  const us = seg.map((p) => p.u);
  const vs = seg.map((p) => p.v);
  const suaveU = r2Lineal(ts, us);
  const { r2: suaveV, c2 } = ajusteCuadratico(ts, vs);
  if (c2 < -0.45) return null;
  const suavidad = 0.45 * suaveU + 0.55 * suaveV;
  if (suavidad < 0.55) return null;

  const scoreDireccion = clamp((Math.max(avanzaEnPista, 2.0) - 1.0) / 8.5, 0.25, 1);
  const scoreDet = clamp(reales.reduce((a, p) => a + (Number(p.score) || 0), 0) / reales.length, 0.3, 1);
  const scoreLong = clamp(reales.length / 9, 0.35, 1);
  const scoreVel = clamp((velPista - 3.5) / 18, 0.25, 1);

  let scoreOrigen = 0.5;
  if (zonaOrigenConocida >= 1 && zonaOrigenConocida <= 9) {
    const zPos = zonaAPuntoPista(zonaOrigenConocida, { mitad: 'propia', ladoEquipo });
    if (zPos) {
      const distX = Math.abs(oriPista.x - zPos.x);
      const distY = Math.abs(oriPista.y - zPos.y);
      scoreOrigen = Math.exp(-((distX * distX) / 9 + (distY * distY) / 49));
    }
  }

  let factorTiempo = 0.9;
  if (Number.isFinite(tReferencia) && tReferencia > 0) {
    const tEsperado = tReferencia - 1.3;
    const tMed = (pIni.t + pFin.t) / 2;
    if (pIni.t > tReferencia + 0.35) {
      factorTiempo = 0.25;
    } else {
      const diffT = tMed - tEsperado;
      factorTiempo = 0.5 + 0.5 * Math.exp(-(diffT * diffT) / (2 * 2.2 * 2.2));
    }
  }

  const dest = puntoPistaAZona(finPista.x, finPista.y, ladoEquipo, { mitadForzada: 'rival' });
  const oriRes = puntoPistaAZona(oriPista.x, oriPista.y, ladoEquipo, { mitadForzada: 'propia' });

  let penalFuera = 0;
  if (dest.fueraDePista) {
    penalFuera = resultadoAccion === '='
      ? clamp((dest.margenFuera - 1.5) * 0.08, 0, 0.18)
      : clamp(dest.margenFuera * 0.14, 0, 0.32);
  }

  const bonusQuiebreIni = tieneQuiebreInicio ? 0.10 : 0;
  const bonusQuiebreFin = tieneQuiebreFin ? 0.06 : 0;
  const bonusRadio = (ladoEquipo === 'lejos' && creceRadio) || (ladoEquipo === 'cerca' && decreceRadio) ? 0.05 : 0;

  const bruto = (
    suavidad * 0.26 +
    scoreDireccion * 0.16 +
    scoreDet * 0.14 +
    scoreLong * 0.10 +
    scoreVel * 0.08 +
    scoreOrigen * 0.16 +
    bonusQuiebreIni +
    bonusQuiebreFin +
    bonusRadio
  ) * factorTiempo - penalFuera;

  const confianza = Math.round(clamp(bruto * 102, 0, 99));
  const zonaOriFinal = (zonaOrigenConocida >= 1 && zonaOrigenConocida <= 9) ? Number(zonaOrigenConocida) : oriRes.zona;
  const conoDestino = direccionModo === 'conos'
    ? puntoPistaACono(zonaOriFinal, finPista.x, finPista.y, ladoEquipo)
    : 0;

  const pDestinoImg = enRango(finCorrPista) ? finCorrImg : { u: pFin.u, v: pFin.v };
  return {
    detectado: true,
    motor: 'vballnet-onnx',
    confianza,
    score: bruto,
    zonaOrigen: zonaOriFinal,
    zonaOrigenDetectada: oriRes.zona,
    zonaDestino: direccionModo === 'conos' ? 0 : dest.zona,
    subzonaDestino: '',
    conoDestino,
    tiempoGolpeo: Math.round(pIni.t * 100) / 100,
    tiempoImpacto: Math.round(pFin.t * 100) / 100,
    puntoOrigen: { u: oriObj.uCorr, v: oriObj.vCorr },
    puntoGolpeo: { u: pIni.u, v: pIni.v },
    puntoDestino: { u: pDestinoImg.u, v: pDestinoImg.v },
    trayectoria: seg.map((p) => ({ t: Math.round(p.t * 100) / 100, u: p.u, v: p.v })),
    fueraDePista: dest.fueraDePista
  };
}

export function detectarAtaqueDesdeBalon(deteccionesBalon, { fps = 30, tInicio = 0 } = {}, {
  HVideoAPista,
  HPistaAVideo,
  ladoEquipo = 'cerca',
  zonaOrigenConocida = 0,
  resultadoAccion = '+',
  direccionModo = 'zonas',
  tReferencia = 0
} = {}) {
  if (!HVideoAPista || !HPistaAVideo) {
    return { detectado: false, motor: 'vballnet-onnx', confianza: 0, motivo: 'Pista sin calibrar' };
  }

  const normalizadas = (Array.isArray(deteccionesBalon) ? deteccionesBalon : []).map((d, i) => ({
    ...d,
    frame: d.frame ?? i,
    t: Number.isFinite(d.t) ? d.t : (tInicio + (d.frame ?? i) / Math.max(1, fps))
  }));

  const filtradas = filtrarOutliersBalon(normalizadas);
  if (filtradas.length < 3) {
    return { detectado: false, motor: 'vballnet-onnx', confianza: 0, motivo: 'VballNet no detectó el balón con claridad en este tramo' };
  }

  const trazas = construirTrayectoriasBalon(filtradas, { fps, maxGap: 10 });
  if (!trazas.length) {
    return { detectado: false, motor: 'vballnet-onnx', confianza: 0, motivo: 'No se encontró una trayectoria continua del balón' };
  }

  let mejor = null;
  for (const puntos of trazas) {
    const contactos = detectarContactosBalon(puntos);
    const cortes = [0, ...contactos, puntos.length - 1];
    const candidatosSeg = [];

    for (let k = 0; k < cortes.length - 1; k++) {
      const ini = cortes[k];
      const fin = cortes[k + 1];
      const segPrev = k > 0 ? puntos.slice(cortes[k - 1], ini + 1) : [];
      candidatosSeg.push({
        seg: puntos.slice(ini, fin + 1),
        segColocacion: segPrev,
        tieneQuiebreInicio: ini > 0,
        tieneQuiebreFin: fin < puntos.length - 1
      });
      if (k + 2 < cortes.length) {
        const fin2 = cortes[k + 2];
        candidatosSeg.push({
          seg: puntos.slice(ini, fin2 + 1),
          segColocacion: segPrev,
          tieneQuiebreInicio: ini > 0,
          tieneQuiebreFin: fin2 < puntos.length - 1
        });
      }
    }

    for (const c of candidatosSeg) {
      const ev = evaluarSegmentoBalon(c.seg, {
        HVideoAPista,
        HPistaAVideo,
        ladoEquipo,
        zonaOrigenConocida: Number(zonaOrigenConocida) || 0,
        resultadoAccion,
        direccionModo,
        tReferencia,
        tieneQuiebreInicio: c.tieneQuiebreInicio,
        tieneQuiebreFin: c.tieneQuiebreFin
      });
      if (ev && (!mejor || ev.score > mejor.score)) {
        const col = Array.isArray(c.segColocacion) && c.segColocacion.length >= 2
          ? c.segColocacion.map((p) => ({ t: Math.round(p.t * 100) / 100, u: p.u, v: p.v }))
          : [];
        mejor = {
          ...ev,
          trayectoriaColocacion: col,
          tiempoColocacion: col.length >= 2 ? col[0].t : 0,
          puntoColocador: col.length >= 2 ? { u: col[0].u, v: col[0].v } : null
        };
      }
    }
  }

  if (!mejor || mejor.confianza < 25) {
    return {
      detectado: false,
      motor: 'vballnet-onnx',
      confianza: mejor?.confianza || 0,
      motivo: 'Ningún vuelo del balón coincide con un ataque hacia campo rival'
    };
  }

  const { score: _s, ...salida } = mejor;
  return { ...salida, motivo: '' };
}

export function detectarSaqueDesdeBalon(deteccionesBalon, { fps = 30, tInicio = 0 } = {}, {
  HVideoAPista,
  HPistaAVideo,
  ladoSacador = 'cerca',
  esRecepcion = false,
  tReferencia = 0
} = {}) {
  if (!HVideoAPista || !HPistaAVideo) {
    return { detectado: false, motor: 'vballnet-onnx', tipoResultado: 'saque', confianza: 0, motivo: 'Pista sin calibrar' };
  }
  const normalizadas = (Array.isArray(deteccionesBalon) ? deteccionesBalon : []).map((d, i) => ({
    ...d,
    frame: d.frame ?? i,
    t: Number.isFinite(d.t) ? d.t : (tInicio + (d.frame ?? i) / Math.max(1, fps))
  }));
  const filtradas = filtrarOutliersBalon(normalizadas);
  if (filtradas.length < 4) {
    return {
      detectado: false,
      motor: 'vballnet-onnx',
      tipoResultado: 'saque',
      confianza: 0,
      motivo: 'VballNet no detectó el balón con claridad en este saque'
    };
  }
  const trazas = construirTrayectoriasBalon(filtradas, { fps, maxGap: 10 });
  let mejor = null;

  for (const puntos of trazas) {
    const contactos = detectarContactosBalon(puntos);
    const cortes = [0, ...contactos, puntos.length - 1];
    const cands = [];
    for (let k = 0; k < cortes.length - 1; k++) {
      for (let m = k + 1; m < cortes.length && m <= k + 4; m++) {
        cands.push(puntos.slice(cortes[k], cortes[m] + 1));
      }
    }
    if (cortes.length > 2) cands.push(puntos);

    for (const seg of cands) {
      const reales = seg.filter((p) => !p.interpolado);
      if (reales.length < 4) continue;
      const pIni = seg[0];
      const pFin = seg[seg.length - 1];
      const dur = pFin.t - pIni.t;
      if (dur < 0.20 || dur > 3.6) continue;

      const oriObj = proyectarOrigenAlto(HPistaAVideo, HVideoAPista, pIni.u, pIni.v, 2.2);
      const finCorr = corregirParalajeAltura(HPistaAVideo, HVideoAPista, pFin.u, pFin.v, 0.9);
      const finPista = proyectarPunto(HVideoAPista, finCorr.u, finCorr.v) || proyectarPunto(HVideoAPista, pFin.u, pFin.v);
      const oriPista = oriObj.pista;
      if (!oriPista || !finPista) continue;
      if (finPista.x < -4.0 || finPista.x > ANCHO_PISTA + 4.0) continue;

      if (ladoSacador === 'cerca') {
        if (finPista.y > Y_RED + 1.8 || finPista.y < -4.0) continue;
      } else {
        if (finPista.y < Y_RED - 1.8 || finPista.y > LARGO_PISTA + 4.0) continue;
      }

      const avanza = ladoSacador === 'cerca' ? (oriPista.y - finPista.y) : (finPista.y - oriPista.y);
      const avanzaImg = ladoSacador === 'lejos' ? (pFin.v - pIni.v) : (pIni.v - pFin.v);
      if (avanza < 2.0 && avanzaImg < 0.06) continue;

      const ts = seg.map((p) => p.t);
      const suaveU = r2Lineal(ts, seg.map((p) => p.u));
      const { r2: suaveV, c2 } = ajusteCuadratico(ts, seg.map((p) => p.v));
      if (c2 < -0.5) continue;
      const suavidad = 0.45 * suaveU + 0.55 * suaveV;
      if (suavidad < 0.45) continue;

      let factorT = 0.9;
      if (Number.isFinite(tReferencia) && tReferencia > 0) {
        const tEsp = esRecepcion ? (tReferencia - 1.5) : (tReferencia - 1.6);
        const tComp = esRecepcion ? pFin.t : pIni.t;
        const dt = tComp - tEsp;
        factorT = 0.5 + 0.5 * Math.exp(-(dt * dt) / (2 * 3.0 * 3.0));
      }

      const scoreLong = clamp(reales.length / 16, 0.35, 1);
      const scoreAv = clamp(Math.max(avanza, 3) / 14, 0.3, 1);
      const scoreDet = clamp(reales.reduce((a, p) => a + (Number(p.score) || 0), 0) / reales.length, 0.3, 1);
      const bruto = (suavidad * 0.34 + scoreAv * 0.26 + scoreLong * 0.24 + scoreDet * 0.16) * factorT;

      if (!mejor || bruto > mejor.score) {
        const zO = puntoPistaAZona6(oriPista.x, oriPista.y, ladoSacador, { mitadForzada: 'propia' });
        const zD = puntoPistaAZona6(finPista.x, finPista.y, ladoSacador, { mitadForzada: 'rival' });
        mejor = {
          detectado: true,
          motor: 'vballnet-onnx',
          tipoResultado: 'saque',
          score: bruto,
          confianza: Math.round(clamp(bruto * 102, 0, 99)),
          zonaOrigen: zO.zona,
          zonaDestino: zD.zona,
          subzonaDestino: '',
          conoDestino: 0,
          tiempoGolpeo: Math.round(pIni.t * 100) / 100,
          tiempoImpacto: Math.round(pFin.t * 100) / 100,
          puntoOrigen: { u: oriObj.uCorr, v: oriObj.vCorr },
          puntoGolpeo: { u: pIni.u, v: pIni.v },
          puntoDestino: { u: finCorr.u, v: finCorr.v },
          trayectoria: seg.map((p) => ({ t: Math.round(p.t * 100) / 100, u: p.u, v: p.v })),
          motivo: esRecepcion ? `Saque rival Z${zO.zona} → Z${zD.zona}` : `Saque Z${zO.zona} → Z${zD.zona}`
        };
      }
    }
  }

  if (!mejor || mejor.confianza < 25) {
    return {
      detectado: false,
      motor: 'vballnet-onnx',
      tipoResultado: 'saque',
      confianza: mejor?.confianza || 0,
      motivo: esRecepcion
        ? 'No se detectó el vuelo del saque rival hacia nuestro campo'
        : 'No se detectó el vuelo del saque hacia campo rival'
    };
  }
  const { score: _s, ...salida } = mejor;
  return salida;
}
