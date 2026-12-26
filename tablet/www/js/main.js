import { go } from './nav.js';
import { iniciarStore } from './store.js';
import { aplicarTema, temaActual } from './tema.js';
import './views/home.js';
import './views/setup.js';
import './views/lineup.js';
import './views/live.js';
import './views/settings.js';
import './views/teams.js';
import { iniciarNube } from './nube.js';
import { iniciarRetransmision } from './retransmision.js';

// Dentro de la app de Android ocultamos la barra de estado para ganar pantalla.
try { window.Capacitor?.Plugins?.StatusBar?.hide?.(); } catch (e) { /* solo en nativo */ }

// La pantalla no debe apagarse durante un partido.
try { window.Capacitor?.Plugins?.KeepAwake?.keepAwake?.(); } catch (e) { /* solo en nativo */ }

// Botón "atrás" de Android: cierra el diálogo abierto o vuelve al inicio en vez de cerrar la app.
try {
  window.Capacitor?.Plugins?.App?.addListener?.('backButton', () => {
    const sheet = document.querySelector('.overlay');
    if (sheet) sheet.remove();
    else go('home');
  });
} catch (e) { /* solo en nativo */ }

aplicarTema(temaActual());
iniciarStore().finally(() => {
  go('home');
  iniciarNube();
  iniciarRetransmision();
});
