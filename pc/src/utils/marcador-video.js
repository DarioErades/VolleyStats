// Marcadores gráficos del vídeo resumen. Se dibujan en un canvas transparente y
// ffmpeg los superpone a cada clip; 'clasico' es el texto de siempre (drawtext).

export const ESTILOS_MARCADOR = [
  { id: 'clasico', nombre: 'Actual (solo texto)' },
  { id: 'tv', nombre: 'Retransmisión TV' },
  { id: 'pastilla', nombre: 'Pastilla central' },
  { id: 'minimal', nombre: 'Minimal compacto' },
  { id: 'deportivo', nombre: 'Deportivo con color' },
];

// Dónde va cada estilo en el vídeo (márgenes en píxeles de un vídeo de 1080p).
export const POSICION_MARCADOR = {
  tv: { x: 'izq', y: 'arriba' },
  pastilla: { x: 'centro', y: 'arriba' },
  minimal: { x: 'der', y: 'arriba' },
  deportivo: { x: 'centro', y: 'abajo' },
  acciones: { x: 'izq', y: 'abajo' },
};
export const MARGEN_MARCADOR = 40;

export const COLORES_POR_DEFECTO = { local: '#e4572e', rival: '#1f6feb' };

export function abreviatura(nombre) {
  const limpio = String(nombre || '').replace(/^(c\.?\s?v\.?|c\.?\s?d\.?|c\.?\s?b\.?|club)\s+/i, '').trim();
  return (limpio || String(nombre || '')).replace(/\s+/g, '').slice(0, 3).toUpperCase();
}

// Debe ser autocontenida: el proceso principal la ejecuta en una ventana oculta con
// toString(), así que no puede usar nada de fuera de la función.
// d = { estilo, escala, local/rival: { nombre, abrev, color, logo }, puntos: [l, r],
//       sets: [l, r], set, saque: 'local' | 'rival' | null, parciales: [[l, r], ...] }
export async function dibujarMarcador(canvas, d) {
  const FUENTE = "Bahnschrift, 'Arial Narrow', Arial, sans-serif";
  const ctx = canvas.getContext('2d');
  const k = d.escala || 1;
  const eq = [d.local, d.rival];
  const lados = ['local', 'rival'];

  const cargar = (src) => new Promise((ok) => {
    if (!src) return ok(null);
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });
  const logos = await Promise.all(eq.map(e => cargar(e.logo)));
  try { await document.fonts.load(`700 40px ${FUENTE}`); } catch (e) { /* fuente del sistema */ }

  const fuente = (peso, px, estrecha = false) => {
    ctx.font = `${peso} ${px}px ${FUENTE}`;
    ctx.fontStretch = estrecha ? 'semi-condensed' : 'normal';
  };
  const ancho = (txt, peso, px, estrecha) => { fuente(peso, px, estrecha); return ctx.measureText(txt).width; };
  const texto = (txt, x, y, { peso = 700, px = 30, color = '#fff', alin = 'left', estrecha = false } = {}) => {
    fuente(peso, px, estrecha);
    ctx.fillStyle = color;
    ctx.textAlign = alin;
    ctx.textBaseline = 'middle';
    // Bahnschrift tiene las mayúsculas algo altas: se baja un pelo para centrarlas a ojo.
    ctx.fillText(txt, x, y + px * 0.04);
  };
  const rect = (x, y, w, h, color, r = 0) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };
  const logo = (i, cx, cy, r) => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    const img = logos[i];
    if (!img) return;
    const lado = r * 1.45;
    const f = Math.min(lado / img.width, lado / img.height);
    const w = img.width * f, h = img.height * f;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, cx - w / 2, cy - h / 2, w, h);
    ctx.restore();
  };
  // Balón de vóley: blanco con las costuras curvas de los paneles.
  const balon = (cx, cy, r) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = '#5b6472';
    ctx.lineWidth = Math.max(1.2, r * 0.13);
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(r * 0.55, r * 0.1, r * 0.75, r * 0.95);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(r * 0.38, -r * 0.08);
      ctx.quadraticCurveTo(r * 0.95, r * 0.05, r * 1.15, r * 0.6);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2);
    ctx.stroke();
  };
  const preparar = (w, h) => {
    canvas.width = Math.ceil(w * k);
    canvas.height = Math.ceil(h * k);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, w, h);
  };
  const mayus = (s) => String(s || '').toUpperCase();
  const [pL, pR] = d.puntos || [0, 0];
  const [sL, sR] = d.sets || [0, 0];
  const conLogo = logos.some(Boolean);

  if (d.estilo === 'tv') {
    const FILA = 56, PIE = 36, FRANJA = 10, LOGO = conLogo ? 60 : 18, SAQUE = 34, SETS = 54, PTS = 72;
    const nombres = eq.map(e => mayus(e.nombre));
    const anchoNombre = Math.max(200, ...nombres.map(n => ancho(n, 600, 32, true) + 16));
    const pie = [`SET ${d.set}`, ...d.parciales.map(([a, b]) => `${a}-${b}`)].join('   ');
    const W = Math.max(FRANJA + LOGO + anchoNombre + SAQUE + SETS + PTS, ancho(pie, 600, 22) + 32);
    const H = FILA * 2 + 2 + PIE;
    preparar(W, H);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, W, H, 8);
    ctx.clip();
    rect(0, 0, W, FILA * 2 + 2, '#14161c');
    [0, 1].forEach(i => {
      const y = i * (FILA + 2);
      const cy = y + FILA / 2;
      rect(0, y, FRANJA, FILA, eq[i].color);
      if (logos[i]) logo(i, FRANJA + LOGO / 2, cy, 21);
      let x = FRANJA + LOGO;
      texto(nombres[i], x, cy, { peso: 600, px: 32, estrecha: true });
      x = W - PTS - SETS - SAQUE;
      if (d.saque === lados[i]) balon(x + SAQUE / 2, cy, 11);
      x += SAQUE;
      rect(x, y, SETS, FILA, 'rgba(255,255,255,.08)');
      texto(String(d.sets[i]), x + SETS / 2, cy, { px: 32, color: '#ffd23f', alin: 'center' });
      x += SETS;
      rect(x, y, PTS, FILA, '#fff');
      texto(String(d.puntos[i]), x + PTS / 2, cy, { px: 40, color: '#111', alin: 'center' });
    });
    rect(0, FILA, W - PTS, 2, 'rgba(255,255,255,.12)');
    rect(W - PTS, FILA, PTS, 2, '#d9dce2');
    rect(0, FILA * 2 + 2, W, PIE, '#0b0c10');
    texto(pie, 16, FILA * 2 + 2 + PIE / 2, { peso: 600, px: 22, color: '#a9b1bf' });
    ctx.restore();
    return canvas;
  }

  if (d.estilo === 'pastilla') {
    const H = 76, R = 26, PAD = 26;
    const nombres = eq.map(e => mayus(e.nombre));
    const anchosNombre = nombres.map(n => ancho(n, 700, 34, true));
    const lado = (i) => (logos[i] ? R * 2 + 14 + 8 : PAD) + anchosNombre[i] + PAD;
    const centroTxt = `${sL}   SETS   ${sR}`;
    const anchoCentro = ancho(String(pL), 800, 46) + ancho(String(pR), 800, 46) + ancho(centroTxt, 600, 22) + 100;
    const W = lado(0) + anchoCentro + lado(1);
    const PESTANA = 34;
    preparar(W, H + PESTANA);
    const etiqueta = `SET ${d.set}`;
    const anchoPestana = ancho(etiqueta, 600, 22) + 36;
    // La pestaña va bajo el bloque oscuro, que no está en el centro si los nombres miden distinto.
    const cx = lado(0) + anchoCentro / 2;
    rect(cx - anchoPestana / 2, H - 12, anchoPestana, PESTANA + 12, '#101218', 10);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, W, H, H / 2);
    ctx.clip();
    rect(0, 0, W, H, '#101218');
    rect(0, 0, lado(0), H, eq[0].color);
    rect(W - lado(1), 0, lado(1), H, eq[1].color);
    ctx.restore();
    const cy = H / 2;
    if (logos[0]) logo(0, 7 + R, cy, R);
    texto(nombres[0], logos[0] ? R * 2 + 22 : PAD, cy, { px: 34, estrecha: true });
    if (logos[1]) logo(1, W - 7 - R, cy, R);
    texto(nombres[1], W - (logos[1] ? R * 2 + 22 : PAD), cy, { px: 34, estrecha: true, alin: 'right' });
    texto(String(pL), lado(0) + 28, cy, { peso: 800, px: 46 });
    texto(String(pR), W - lado(1) - 28, cy, { peso: 800, px: 46, alin: 'right' });
    texto(centroTxt, cx, cy, { peso: 600, px: 22, color: '#8b93a3', alin: 'center' });
    texto(etiqueta, cx, H + PESTANA / 2 - 2, { peso: 600, px: 22, color: '#c7ccd6', alin: 'center' });
    return canvas;
  }

  if (d.estilo === 'minimal') {
    const FILA = 50, PAD = 18, MARCA = conLogo ? 48 : 40, ABR = 70, PUNTOS = 3, SAQUE = 30, PTS = 52;
    const abrevs = eq.map(e => mayus(e.abrev || e.nombre).slice(0, 4));
    const anchoAbr = Math.max(ABR, ...abrevs.map(a => ancho(a, 700, 32) + 12));
    const W = PAD * 2 + MARCA + anchoAbr + PUNTOS * 14 + SAQUE + PTS;
    const H = FILA * 2 + 16;
    preparar(W, H);
    rect(0, 0, W, H, 'rgba(10,12,16,.74)', 20);
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(1, 1, W - 2, H - 2, 19);
    ctx.stroke();
    [0, 1].forEach(i => {
      const cy = 8 + FILA * i + FILA / 2;
      let x = PAD;
      if (logos[i]) logo(i, x + 17, cy, 17);
      else rect(x + 8, cy - 15, 8, 30, eq[i].color, 4);
      x += MARCA;
      texto(abrevs[i], x, cy, { px: 32 });
      x += anchoAbr;
      for (let s = 0; s < PUNTOS; s++) {
        ctx.fillStyle = s < d.sets[i] ? '#fff' : 'rgba(255,255,255,.25)';
        ctx.beginPath();
        ctx.arc(x + 5 + s * 14, cy, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      x += PUNTOS * 14;
      if (d.saque === lados[i]) balon(x + SAQUE / 2, cy, 12);
      texto(String(d.puntos[i]), W - PAD, cy, { px: 40, alin: 'right' });
    });
    return canvas;
  }

  if (d.estilo === 'deportivo') {
    const H = 78, INCL = Math.tan((12 * Math.PI) / 180) * H, PAD = 26, PTS = 86;
    const nombres = eq.map(e => mayus(e.nombre));
    const anchoNombre = nombres.map((n, i) => ancho(n, 800, 34, true) + PAD * 2 + (logos[i] ? 62 : 0));
    const marcadorSets = `${sL}-${sR}`;
    const etiqueta = `SET ${d.set}`;
    const anchoCentro = ancho(marcadorSets, 800, 38) + ancho(etiqueta, 600, 20) + 50;
    const W = anchoNombre[0] + PTS + anchoCentro + PTS + anchoNombre[1] + INCL;
    preparar(W, H);
    const bloque = (x, w, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x + INCL, 0);
      ctx.lineTo(x + w + INCL, 0);
      ctx.lineTo(x + w, H);
      ctx.lineTo(x, H);
      ctx.closePath();
      ctx.fill();
    };
    const cy = H / 2;
    const mitad = INCL / 2;
    let x = 0;
    bloque(x, anchoNombre[0] + 1, eq[0].color);
    if (logos[0]) logo(0, x + mitad + PAD + 26, cy, 26);
    texto(nombres[0], x + mitad + PAD + (logos[0] ? 62 : 0), cy, { peso: 800, px: 34, estrecha: true });
    x += anchoNombre[0];
    bloque(x, PTS + 1, '#fff');
    texto(String(pL), x + mitad + PTS / 2, cy, { peso: 800, px: 50, color: '#111', alin: 'center' });
    x += PTS;
    bloque(x, anchoCentro + 1, '#111');
    const anchoSets = ancho(marcadorSets, 800, 38);
    const inicio = x + mitad + (anchoCentro - anchoSets - 12 - ancho(etiqueta, 600, 20)) / 2;
    texto(marcadorSets, inicio, cy, { peso: 800, px: 38 });
    texto(etiqueta, inicio + anchoSets + 12, cy, { peso: 600, px: 20, color: '#9aa3b2' });
    x += anchoCentro;
    bloque(x, PTS + 1, '#fff');
    texto(String(pR), x + mitad + PTS / 2, cy, { peso: 800, px: 50, color: '#111', alin: 'center' });
    x += PTS;
    bloque(x, anchoNombre[1], eq[1].color);
    const finNombre = x + mitad + anchoNombre[1] - PAD;
    texto(nombres[1], finNombre - (logos[1] ? 62 : 0), cy, { peso: 800, px: 34, estrecha: true, alin: 'right' });
    if (logos[1]) logo(1, finNombre - 26, cy, 26);
    return canvas;
  }

  // Tarjeta con las jugadas del punto: d.acciones = [{ dorsal, equipo, accion, detalle, resultado }].
  if (d.estilo === 'acciones' && d.acciones?.length) {
    const RES = {
      '#': ['PUNTO', '#22c55e', '#052e16'], '=': ['ERROR', '#ef4444', '#fff'], '/': ['BARRA /', '#ef4444', '#fff'],
      '+': ['POSITIVA', '#38bdf8', '#082f49'], '!': ['EXCLAMATIVA', '#f59e0b', '#451a03'], '-': ['NEGATIVA', '#64748b', '#fff'],
    };
    const FILA = 46, PAD = 16, DORSAL = 38, CABECERA = 34;
    const anchoChip = (r) => (RES[r] ? ancho(RES[r][0], 700, 18) + 22 : 0);
    const anchoTexto = (a) => ancho(a.accion, 600, 26) + (a.detalle ? 10 + ancho(a.detalle, 500, 22) : 0);
    const anchoFila = Math.max(...d.acciones.map(a => DORSAL + 14 + anchoTexto(a) + 20 + anchoChip(a.resultado)));
    const W = Math.max(300, PAD * 2 + anchoFila);
    const H = PAD + CABECERA + d.acciones.length * FILA + PAD - 6;
    preparar(W, H);
    rect(0, 0, W, H, 'rgba(10,12,16,.8)', 16);
    texto('JUGADAS DEL PUNTO', PAD, PAD + 12, { peso: 600, px: 18, color: '#8b93a3' });
    d.acciones.forEach((a, n) => {
      const cy = PAD + CABECERA + n * FILA + FILA / 2 - 4;
      const color = (a.equipo === 'rival' ? d.rival : d.local).color;
      rect(PAD, cy - DORSAL / 2, DORSAL, DORSAL, color, 8);
      texto(a.dorsal || mayus((a.equipo === 'rival' ? d.rival : d.local).abrev).slice(0, 3), PAD + DORSAL / 2, cy, { px: a.dorsal ? 24 : 15, alin: 'center' });
      let x = PAD + DORSAL + 14;
      texto(a.accion, x, cy, { peso: 600, px: 26 });
      x += ancho(a.accion, 600, 26) + 10;
      if (a.detalle) texto(a.detalle, x, cy, { peso: 500, px: 22, color: '#a9b1bf' });
      const chip = RES[a.resultado];
      if (chip) {
        const w = anchoChip(a.resultado);
        rect(W - PAD - w, cy - 14, w, 28, chip[1], 14);
        texto(chip[0], W - PAD - w / 2, cy, { px: 18, color: chip[2], alin: 'center' });
      }
      if (n < d.acciones.length - 1) rect(PAD + DORSAL + 14, cy + FILA / 2, W - PAD * 2 - DORSAL - 14, 1, 'rgba(255,255,255,.07)');
    });
    return canvas;
  }

  preparar(1, 1);
  return canvas;
}
