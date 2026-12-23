import {
  ANCHO_PISTA,
  LARGO_PISTA,
  Y_RED,
  proyectarPunto,
  puntoPistaAZona,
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
  const padVArriba = (vMax - vMin) * 0.32;
  const padVAbajo = (vMax - vMin) * 0.08;
  return {
    x0: Math.max(0, Math.floor((uMin - padU) * ancho)),
    y0: Math.max(0, Math.floor((vMin - padVArriba) * alto)),
    x1: Math.min(ancho - 1, Math.ceil((uMax + padU) * ancho)),
    y1: Math.min(alto - 1, Math.ceil((vMax + padVAbajo) * alto))
  };
}

function lumaEn(buf, idx) {
  return buf[idx] * 0.299 + buf[idx + 1] * 0.587 + buf[idx + 2] * 0.114;
}

function bonusColorBalon(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max > 0 ? (max - min) / max : 0;
  const luma = r * 0.299 + g * 0.587 + b * 0.114;
  if (luma > 185 && sat < 0.25) return 0.22;
  if (r > 160 && g > 140 && b < 110) return 0.24;
  if (b > 130 && g > 70 && r < 110) return 0.16;
  return 0;
}

export function extraerCandidatosBalon(framePrev, frameCurr, frameNext, ancho, alto, {
  HVideoAPista,
  HPistaAVideo,
  roi = null
} = {}) {
  const box = roi || (HPistaAVideo ? roiDesdeTransformacion(HPistaAVideo, ancho, alto) : { x0: 0, y0: 0, x1: ancho - 1, y1: alto - 1 });
  const wRoi = box.x1 - box.x0 + 1;
  const hRoi = box.y1 - box.y0 + 1;
  if (wRoi <= 4 || hRoi <= 4) return [];

  const diff = new Float32Array(wRoi * hRoi);
  let sum = 0;
  let sumSq = 0;
  const total = wRoi * hRoi;

  for (let ly = 0; ly < hRoi; ly++) {
    const y = box.y0 + ly;
    const filaOff = ly * wRoi;
    const pixOff = y * ancho;
    for (let lx = 0; lx < wRoi; lx++) {
      const i = (pixOff + box.x0 + lx) * 3;
      const lp = lumaEn(framePrev, i);
      const lc = lumaEn(frameCurr, i);
      const ln = lumaEn(frameNext, i);
      const d = Math.min(Math.abs(lc - lp), Math.abs(lc - ln));
      diff[filaOff + lx] = d;
      sum += d;
      sumSq += d * d;
    }
  }

  const media = sum / total;
  const std = Math.sqrt(Math.max(0, sumSq / total - media * media));
  const umbral = clamp(media + 3.2 * std, 18, 55);

  const mask = new Uint8Array(total);
  let activos = 0;
  for (let k = 0; k < total; k++) {
    if (diff[k] >= umbral) {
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
      const cxImg = box.x0 + sx / area;
      const cyImg = box.y0 + sy / area;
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
      if (ladoMax > diamEspPx * 3.8 || sideRatio(bw, bh) > 3.5) continue;

      const radioEq = Math.sqrt(area / Math.PI);
      const diamEq = radioEq * 2;
      const ratioTam = diamEq / diamEspPx;
      if (ratioTam < 0.35 || ratioTam > 3.2) continue;

      const areaBbox = bw * bh;
      const compacidad = area / areaBbox;
      if (compacidad < 0.25) continue;

      const scoreTam = Math.exp(-Math.pow(Math.log(Math.max(0.2, ratioTam)), 2) / 0.9);
      const scoreCirc = clamp(1 - (ladoMax / Math.max(1, ladoMin) - 1) * 0.25, 0.2, 1) * clamp(compacidad * 1.25, 0.3, 1);
      const meanD = sumD / area;
      const scoreMov = clamp((meanD - umbral * 0.5) / 80, 0.15, 1);
      const scoreColor = bonusColorBalon(sumR / area, sumG / area, sumB / area);

      const score = scoreTam * 0.38 + scoreCirc * 0.28 + scoreMov * 0.24 + scoreColor;
      candidatos.push({
        u,
        v,
        score,
        radioNorm: radioEq / ancho,
        area,
        movimiento: meanD
      });
    }
  }

  candidatos.sort((a, b) => b.score - a.score);
  return candidatos.slice(0, 10);
}

function sideRatio(w, h) {
  return Math.max(w, h) / Math.max(1, Math.min(w, h));
}

export function rastrearTrayectorias(candidatosPorFrame, { fps = 25, tInicio = 0 } = {}) {
  const dtFrame = 1 / Math.max(1, fps);
  const gNorm = 0.28;
  const maxGap = 2;
  const distMaxBase = 0.085;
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
      let predU = ult.u;
      let predV = ult.v;
      if (pista.puntos.length >= 2) {
        const pen = pista.puntos[pista.puntos.length - 2];
        const dtp = Math.max(dtFrame, pen.t !== undefined ? ult.t - pen.t : (ult.frame - pen.frame) * dtFrame);
        const vu = (ult.u - pen.u) / dtp;
        const vv = (ult.v - pen.v) / dtp;
        predU = ult.u + vu * dt;
        predV = ult.v + vv * dt + 0.5 * gNorm * dt * dt;
      }

      const radioBusqueda = distMaxBase * (1 + (gapFrames - 1) * 0.65);
      let mejorIdx = -1;
      let mejorCoste = Infinity;

      for (let c = 0; c < cands.length; c++) {
        if (usados.has(c)) continue;
        const cand = cands[c];
        const d = Math.hypot(cand.u - predU, cand.v - predV);
        if (d > radioBusqueda) continue;
        const dSalto = Math.hypot(cand.u - ult.u, cand.v - ult.v);
        if (dSalto < 0.002 && pista.puntos.length >= 2) continue;
        const coste = d - cand.score * 0.015;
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
          radioNorm: cand.radioNorm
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
        puntos: [{ frame: frameIdx, t, u: cand.u, v: cand.v, score: cand.score, radioNorm: cand.radioNorm }],
        scoreTotal: cand.score,
        ultimoFrame: frameIdx
      });
    }

    if (pistasActivas.length > 40) {
      pistasActivas.sort((a, b) => (b.puntos.length * 0.7 + b.scoreTotal) - (a.puntos.length * 0.7 + a.scoreTotal));
      const sobrantes = pistasActivas.splice(40);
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

function r2Cuadratico(ts, ys) {
  const n = ts.length;
  if (n < 4) return r2Lineal(ts, ys);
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
    if (Math.abs(M[piv][c]) < 1e-12) return r2Lineal(ts, ys);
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
  if (ssTot < 1e-6) return 0.9;
  return clamp(1 - ssRes / ssTot, 0, 1);
}

function dividirPorQuiebres(puntos) {
  if (puntos.length < 4) return [];
  const cortes = [0];
  for (let i = 1; i < puntos.length - 1; i++) {
    const a = puntos[i - 1];
    const b = puntos[i];
    const c = puntos[i + 1];
    const v1x = b.u - a.u;
    const v1y = b.v - a.v;
    const v2x = c.u - b.u;
    const v2y = c.v - b.v;
    const n1 = Math.hypot(v1x, v1y);
    const n2 = Math.hypot(v2x, v2y);
    if (n1 < 1e-4 || n2 < 1e-4) continue;
    const cosAng = clamp((v1x * v2x + v1y * v2y) / (n1 * n2), -1, 1);
    const angulo = Math.acos(cosAng);
    const esReboteVertical = v1y > 0.008 && v2y < -0.004;
    if (angulo > (55 * Math.PI) / 180 || esReboteVertical) {
      cortes.push(i);
    }
  }
  cortes.push(puntos.length - 1);

  const segmentos = [];
  for (let i = 0; i < cortes.length - 1; i++) {
    const ini = cortes[i];
    const fin = cortes[i + 1];
    const seg = puntos.slice(ini, fin + 1);
    if (seg.length >= 4) segmentos.push(seg);
  }
  return segmentos.length ? segmentos : [puntos];
}

function evaluarSegmento(seg, {
  HVideoAPista,
  HPistaAVideo,
  ladoEquipo,
  zonaOrigenConocida,
  resultadoAccion,
  direccionModo,
  tReferencia
}) {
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

  if (Math.max(avanzaEnPista, avanzaSinCorr) < 1.2) return null;

  const mitadFin = ladoEquipo === 'cerca' ? finPista.y < Y_RED + 1.5 : finPista.y > Y_RED - 1.5;
  if (!mitadFin) return null;

  const ts = seg.map((p) => p.t);
  const us = seg.map((p) => p.u);
  const vs = seg.map((p) => p.v);
  const suaveU = r2Lineal(ts, us);
  const suaveV = r2Cuadratico(ts, vs);
  const suavidad = 0.45 * suaveU + 0.55 * suaveV;

  const distImg = Math.hypot(pFin.u - pIni.u, pFin.v - pIni.v);
  const velImg = distImg / duracion;
  if (velImg < 0.08) return null;

  const scoreDireccion = clamp((Math.max(avanzaEnPista, avanzaSinCorr) - 1) / 8, 0.25, 1);
  const scoreLongitud = clamp(seg.length / 10, 0.35, 1);
  const scoreMediaDet = clamp(seg.reduce((a, p) => a + p.score, 0) / seg.length, 0.2, 1);
  const scoreVel = clamp((velImg - 0.08) / 0.55, 0.25, 1);

  let scoreOrigen = 0.5;
  if (zonaOrigenConocida >= 1 && zonaOrigenConocida <= 9) {
    const zPos = zonaAPuntoPista(zonaOrigenConocida, { mitad: 'propia', ladoEquipo });
    if (zPos) {
      const distOriX = Math.abs(oriPista.x - zPos.x);
      const distOriY = Math.abs(oriPista.y - zPos.y);
      scoreOrigen = Math.exp(-((distOriX * distOriX) / 9 + (distOriY * distOriY) / 25));
    }
  }

  let scoreTiempo = 0.7;
  if (Number.isFinite(tReferencia) && tReferencia > 0) {
    const tMed = (pIni.t + pFin.t) / 2;
    const diffT = Math.abs(tMed - tReferencia);
    scoreTiempo = Math.exp(-(diffT * diffT) / 14);
  }

  const dest = puntoPistaAZona(finPista.x, finPista.y, ladoEquipo, { mitadForzada: 'rival' });
  const oriRes = puntoPistaAZona(oriPista.x, oriPista.y, ladoEquipo, { mitadForzada: 'propia' });

  let penalFuera = 0;
  if (dest.fueraDePista) {
    penalFuera = resultadoAccion === '='
      ? clamp((dest.margenFuera - 1.5) * 0.08, 0, 0.2)
      : clamp(dest.margenFuera * 0.14, 0, 0.35);
  }

  const bruto = (
    suavidad * 0.30 +
    scoreDireccion * 0.22 +
    scoreLongitud * 0.15 +
    scoreMediaDet * 0.15 +
    scoreOrigen * 0.10 +
    scoreVel * 0.08
  ) * (0.78 + 0.22 * scoreTiempo) - penalFuera;

  const confianza = Math.round(clamp(bruto * 108, 0, 99));
  const zonaOriFinal = (zonaOrigenConocida >= 1 && zonaOrigenConocida <= 9) ? Number(zonaOrigenConocida) : oriRes.zona;
  const conoDestino = direccionModo === 'conos'
    ? puntoPistaACono(zonaOriFinal, finPista.x, finPista.y, ladoEquipo)
    : 0;

  return {
    detectado: true,
    confianza,
    score: bruto,
    zonaOrigen: zonaOriFinal,
    zonaOrigenDetectada: oriRes.zona,
    zonaDestino: direccionModo === 'conos' ? 0 : dest.zona,
    subzonaDestino: direccionModo === 'conos' ? '' : dest.subzona,
    conoDestino,
    tiempoGolpeo: Math.round(pIni.t * 100) / 100,
    tiempoImpacto: Math.round(pFin.t * 100) / 100,
    puntoOrigen: { u: oriImgCorr.u, v: oriImgCorr.v },
    puntoGolpeo: { u: pIni.u, v: pIni.v },
    puntoDestino: { u: pFin.u, v: pFin.v },
    trayectoria: seg.map((p) => ({ t: Math.round(p.t * 100) / 100, u: p.u, v: p.v })),
    fueraDePista: dest.fueraDePista
  };
}

export function detectarAtaqueEnVentana(framesRGB, { ancho, alto, fps = 25, tInicio = 0 }, {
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
  const dt = 1 / Math.max(1, fps);
  const candidatosPorFrame = [];

  for (let i = 1; i < framesRGB.length - 1; i++) {
    const candidatos = extraerCandidatosBalon(framesRGB[i - 1], framesRGB[i], framesRGB[i + 1], ancho, alto, {
      HVideoAPista,
      HPistaAVideo,
      roi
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
    for (const seg of subsegmentos) {
      const ev = evaluarSegmento(seg, {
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
