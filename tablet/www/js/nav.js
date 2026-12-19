// Router mínimo: cada vista se registra con su nombre y `mount(root, params)` (puede devolver unmount).
const views = {};
export const nav = { view: 'home', id: null };
let desmontarActual = null;

export const register = (name, mount) => { views[name] = mount; };

export function go(view, id = null) {
  if (typeof desmontarActual === 'function') {
    try { desmontarActual(); } catch { /* noop */ }
  }
  desmontarActual = null;
  nav.view = view;
  nav.id = id;
  const app = document.getElementById('app');
  app.innerHTML = '';
  const res = views[view](app, nav);
  if (typeof res === 'function') desmontarActual = res;
}
