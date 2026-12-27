import { ajustes as leerAjustes, iniciar } from './almacen.js';
import { iniciarDirecto } from './directo.js';
import { aplicarTema } from './tema.js';
import { cerrarHojas, cerrarUltimaHoja } from './ui.js';
import inicio from './vistas/inicio.js';
import equipo from './vistas/equipo.js';
import nuevoPartido from './vistas/nuevo-partido.js';
import alineacion from './vistas/alineacion.js';
import pista from './vistas/pista.js';
import informe from './vistas/informe.js';
import ajustes from './vistas/ajustes.js';

const vistas = { inicio, equipo, 'nuevo-partido': nuevoPartido, alineacion, pista, informe, ajustes };
const app = document.getElementById('app');
let actual = null;

export function ir(nombre, datos = {}) {
  cerrarHojas();
  actual?.salir?.();
  app.className = `vista-${nombre}`;
  app.innerHTML = '';
  app.onclick = null;
  actual = vistas[nombre](app, datos, ir) || {};
}

function volver() {
  if (cerrarUltimaHoja()) return;
  if (actual?.volver) actual.volver();
  else window.Capacitor?.Plugins?.App?.minimizeApp();
}

await iniciar();
iniciarDirecto();
aplicarTema(leerAjustes().tema);
ir('inicio');

const { App, StatusBar, KeepAwake } = window.Capacitor?.Plugins || {};
if (window.Capacitor?.isNativePlatform?.()) {
  App.addListener('backButton', volver);
  StatusBar.hide().catch(() => {});
  KeepAwake.keepAwake().catch(() => {});
}
