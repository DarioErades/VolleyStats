import { BrowserWindow } from 'electron';

export async function renderizarMapaPistaJpeg(frameJpegBuffer, malla, { equipoNombre = 'Tu equipo' } = {}) {
  if (!frameJpegBuffer?.length || !malla) return null;
  const ventana = new BrowserWindow({
    show: false,
    width: 960,
    height: 540,
    webPreferences: { sandbox: true, contextIsolation: true }
  });
  try {
    await ventana.loadURL('data:text/html;charset=utf-8,<!doctype html><title>mapa-pista</title>');
    const imgUrl = `data:image/jpeg;base64,${frameJpegBuffer.toString('base64')}`;
    const codigo = `(async () => {
      const img = new Image();
      img.src = ${JSON.stringify(imgUrl)};
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
      const w = img.naturalWidth || 960;
      const h = img.naturalHeight || 540;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      const m = ${JSON.stringify(malla)};
      const linea = (s, color, lw, dash = []) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(s.x1 * w, s.y1 * h);
        ctx.lineTo(s.x2 * w, s.y2 * h);
        ctx.stroke();
        ctx.restore();
      };

      for (const s of (m.rejilla || [])) linea(s, 'rgba(255,255,255,0.55)', 1.5, [6, 5]);
      for (const s of (m.lineas3m || [])) linea(s, 'rgba(250,204,21,0.85)', 2, [8, 5]);
      for (const s of (m.contorno || [])) linea(s, '#38bdf8', 3);
      if (m.red) linea(m.red, '#ef4444', 4);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const e of (m.etiquetas || [])) {
        const x = e.u * w;
        const y = e.v * h;
        const esRival = e.mitad === 'rival';
        ctx.font = esRival ? 'bold 20px Arial, sans-serif' : 'bold 14px Arial, sans-serif';
        const txt = 'Z' + e.zona;
        const bw = esRival ? 40 : 28;
        const bh = esRival ? 24 : 18;
        ctx.fillStyle = esRival ? 'rgba(16,185,129,0.88)' : 'rgba(59,130,246,0.65)';
        ctx.fillRect(x - bw / 2, y - bh / 2, bw, bh);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(x - bw / 2, y - bh / 2, bw, bh);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(txt, x, y + 1);
      }

      const cartel = (pt, txt, bg) => {
        if (!pt) return;
        ctx.font = 'bold 16px Arial, sans-serif';
        const tw = ctx.measureText(txt).width + 16;
        const x = pt.x * w;
        const y = pt.y * h + 22;
        ctx.fillStyle = bg;
        ctx.fillRect(x - tw / 2, y - 12, tw, 24);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(txt, x, y + 1);
      };
      cartel(m.centroPropia, ${JSON.stringify(`TU EQUIPO (${equipoNombre})`)}, 'rgba(37,99,235,0.88)');
      cartel(m.centroRival, 'CAMPO RIVAL (DESTINO)', 'rgba(5,150,105,0.92)');

      return canvas.toDataURL('image/jpeg', 0.85);
    })()`;
    const url = await ventana.webContents.executeJavaScript(codigo);
    return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  } finally {
    ventana.destroy();
  }
}
