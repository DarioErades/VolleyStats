// Temas visuales: cada uno es un conjunto de variables CSS en html[data-tema] (ver css/app.css).
const KEY = 'volleystats-tema';

export const TEMAS = [
  { id: 'grafito', nombre: 'Obsidiana', desc: 'Oscuro deportivo pro', bg: '#0a0e17', surface: '#131a29', accent: '#3b82f6', court: '#174378' },
  { id: 'pizarra', nombre: 'Esmeralda', desc: 'Noche azul y menta', bg: '#091318', surface: '#112029', accent: '#14b8a6', court: '#144d5c' },
  { id: 'claro', nombre: 'Pabellón', desc: 'Claro de alto contraste', bg: '#eef2f7', surface: '#ffffff', accent: '#2563eb', court: '#1d5ba3' },
  { id: 'arena', nombre: 'Parqué', desc: 'Claro cálido y madera', bg: '#f4efe6', surface: '#fffdf8', accent: '#157347', court: '#c26a2e' },
  { id: 'neon', nombre: 'Estadio', desc: 'Neón nocturno', bg: '#070a18', surface: '#121833', accent: '#8b5cf6', court: '#133466' }
];

export function temaActual() {
  let id = null;
  try { id = localStorage.getItem(KEY); } catch (e) { /* sin almacenamiento */ }
  return TEMAS.some((t) => t.id === id) ? id : TEMAS[0].id;
}

export function aplicarTema(id) {
  const t = TEMAS.find((x) => x.id === id) || TEMAS[0];
  document.documentElement.dataset.tema = t.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bg);
  try { localStorage.setItem(KEY, t.id); } catch (e) { /* no pasa nada */ }
}
