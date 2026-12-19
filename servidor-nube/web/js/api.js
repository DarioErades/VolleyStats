// Llamadas a la API y sesión guardada en el navegador.
const CLAVE = 'vs.sesion';

export const sesion = {
  get() { try { return JSON.parse(localStorage.getItem(CLAVE)) || null; } catch { return null; } },
  set(s) { try { localStorage.setItem(CLAVE, JSON.stringify(s)); } catch { /* sin almacenamiento */ } },
  borrar() { try { localStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } }
};

export async function api(metodo, ruta, cuerpo) {
  const token = sesion.get()?.token;
  const r = await fetch(ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined
  });
  let datos = null;
  try { datos = await r.json(); } catch { /* respuesta vacía */ }
  if (r.status === 401 && token) {
    sesion.borrar();
    location.hash = '#/acceso';
  }
  if (!r.ok) throw new Error(datos?.error || `Error ${r.status}`);
  return datos;
}
