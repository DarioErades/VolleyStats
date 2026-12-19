import { BrowserWindow } from 'electron';
import { dibujarMarcador, ESTILOS_MARCADOR, POSICION_MARCADOR, MARGEN_MARCADOR, COLORES_POR_DEFECTO, abreviatura } from './marcador-video.js';

const ESTILOS_GRAFICOS = new Set(ESTILOS_MARCADOR.map(e => e.id).filter(id => id !== 'clasico'));
const LOGO_VALIDO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_LOGO = 2 * 1024 * 1024;

export const esMarcadorGrafico = (estilo) => ESTILOS_GRAFICOS.has(estilo);

// Lo que llega del renderer se limpia antes de meterlo en el código de la ventana oculta.
export function limpiarEquipoMarcador(equipo, nombrePorDefecto, lado) {
  const nombre = String(equipo?.nombre || nombrePorDefecto || (lado === 'local' ? 'Local' : 'Visitante')).slice(0, 40);
  const color = /^#[0-9a-f]{6}$/i.test(equipo?.color || '') ? equipo.color : COLORES_POR_DEFECTO[lado];
  const logo = typeof equipo?.logo === 'string' && equipo.logo.length < MAX_LOGO && LOGO_VALIDO.test(equipo.logo) ? equipo.logo : null;
  const abrev = String(equipo?.abrev || abreviatura(nombre)).slice(0, 4);
  return { nombre, abrev, color, logo };
}

// El proceso principal no tiene canvas: se dibuja en una ventana oculta y vuelve como PNG.
export async function renderizarMarcadores(base, estados) {
  const ventana = new BrowserWindow({ show: false, width: 200, height: 200, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    await ventana.loadURL('data:text/html;charset=utf-8,<!doctype html><title>marcador</title>');
    const codigo = `(async () => {
      const dibujar = ${dibujarMarcador.toString()};
      const base = ${JSON.stringify(base)};
      const salida = [];
      for (const estado of ${JSON.stringify(estados)}) {
        const canvas = document.createElement('canvas');
        await dibujar(canvas, { ...base, ...estado });
        salida.push(canvas.toDataURL('image/png'));
      }
      return salida;
    })()`;
    const urls = await ventana.webContents.executeJavaScript(codigo);
    return urls.map(u => Buffer.from(u.slice(u.indexOf(',') + 1), 'base64'));
  } finally {
    ventana.destroy();
  }
}

// Expresiones x:y del filtro overlay de ffmpeg (W/H = vídeo, w/h = marcador).
export function posicionOverlay(estilo, escala) {
  const p = POSICION_MARCADOR[estilo];
  const m = Math.round(MARGEN_MARCADOR * escala);
  const x = p.x === 'izq' ? `${m}` : p.x === 'der' ? `W-w-${m}` : '(W-w)/2';
  const y = p.y === 'arriba' ? `${m}` : `H-h-${m}`;
  return `${x}:${y}`;
}
