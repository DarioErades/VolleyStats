import { aplicarCambio } from './datos.js';

const SIN_LATIDO = 50_000;

// Mantiene el partido al día: aplica lo que llega y, si se ha perdido algo, lo pide entero
export function conectar(codigo, avisar) {
  const ruta = `/api/directo/${encodeURIComponent(codigo)}`;
  const e = { partidos: [], doc: null, elegido: null, conectado: false, club: '' };
  let fuente = null;
  let ultimo = Date.now();
  let cargando = false;
  let cerrado = false;
  let reintento = null;

  const enDirecto = () => (e.partidos.find((p) => !p.marcador.terminado) || e.partidos[0])?.uid || null;
  const objetivo = () => (e.partidos.some((p) => p.uid === e.elegido) ? e.elegido : enDirecto());
  const cambia = () => avisar(e);

  async function cargar() {
    if (cargando) return;
    cargando = true;
    try {
      for (;;) {
        const uid = objetivo();
        const ficha = e.partidos.find((p) => p.uid === uid);
        if (!ficha || (e.doc?.uid === uid && e.doc.version >= ficha.version)) break;
        const r = await fetch(`${ruta}/partidos/${encodeURIComponent(uid)}`);
        if (!r.ok) throw new Error(`Error ${r.status}`);
        e.doc = await r.json();
        cambia();
      }
    } catch {
      setTimeout(cargar, 3000);
    } finally { cargando = false; }
    if (!enDirecto()) e.doc = null;
    cambia();
  }

  const recibir = (tipo, fn) => fuente.addEventListener(tipo, (ev) => {
    ultimo = Date.now();
    if (!e.conectado) { e.conectado = true; cambia(); }
    fn(JSON.parse(ev.data));
  });

  function abrir() {
    clearTimeout(reintento);
    fuente?.close();
    if (cerrado) return;
    ultimo = Date.now();
    fuente = new EventSource(`${ruta}/flujo`);
    recibir('latido', () => {});
    recibir('lista', ({ club, partidos }) => { Object.assign(e, { club, partidos }); cargar(); });
    recibir('cambio', (c) => {
      const previa = e.partidos.find((p) => p.uid === c.uid);
      if (!previa && !c.ficha) return abrir();
      const { equipos, fecha, torneo } = c.ficha || previa;
      e.partidos = [{ uid: c.uid, version: c.version, actualizado: c.actualizado, marcador: c.marcador, equipos, fecha, torneo }, ...e.partidos.filter((p) => p.uid !== c.uid)];
      if (objetivo() === c.uid) e.doc = aplicarCambio(e.doc?.uid === c.uid ? e.doc : null, c) || e.doc;
      cargar();
    });
    recibir('borrado', ({ uid }) => { e.partidos = e.partidos.filter((p) => p.uid !== uid); cargar(); });
    fuente.onerror = () => {
      if (e.conectado) { e.conectado = false; cambia(); }
      if (fuente.readyState === EventSource.CLOSED) comprobar();
    };
  }

  async function comprobar() {
    const corte = new AbortController();
    const estado = await fetch(`${ruta}/flujo`, { signal: corte.signal }).then((r) => r.status, () => 0);
    corte.abort();
    if (estado === 404) { cerrar(); avisar({ ...e, error: 'Ese código no existe o se ha cambiado. Pide el nuevo a quien anota.' }); return; }
    reintento = setTimeout(abrir, estado === 429 ? 60_000 : 3000);
  }

  const vigilar = () => { if (Date.now() - ultimo > SIN_LATIDO) { e.conectado = false; cambia(); abrir(); } };
  const alVolver = () => { if (!document.hidden && Date.now() - ultimo > 25_000) abrir(); };
  const reloj = setInterval(vigilar, 10_000);
  document.addEventListener('visibilitychange', alVolver);
  window.addEventListener('online', abrir);

  function cerrar() {
    cerrado = true;
    clearInterval(reloj);
    clearTimeout(reintento);
    document.removeEventListener('visibilitychange', alVolver);
    window.removeEventListener('online', abrir);
    fuente?.close();
  }

  abrir();
  return { elegir(uid) { e.elegido = uid === enDirecto() ? null : uid; cargar(); }, cerrar };
}
