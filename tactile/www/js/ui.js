const TRAZOS = {
  atras: '<path d="m15 18-6-6 6-6"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
  cerrar: '<path d="M6 6l12 12M18 6 6 18"/>',
  ok: '<path d="m5 12 5 5 9-10"/>',
  deshacer: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  cambio: '<path d="M7 4 3 8l4 4"/><path d="M3 8h14"/><path d="m17 20 4-4-4-4"/><path d="M21 16H7"/>',
  tiempo: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2h4"/>',
  girar: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  girarIzq: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  informe: '<path d="M4 20V11M10 20V4M16 20v-7M22 20H2"/>',
  borrar: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  enviar: '<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.3 10.7 7.4-4.3M8.3 13.3l7.4 4.3"/>',
  guardar: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 21h16"/>',
  abrir: '<path d="M12 21V9m0 0-4 4m4-4 4 4M4 3h16"/>',
  equipos: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  opciones: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  campo: '<rect x="2" y="6" width="20" height="12" rx="1"/><path d="M12 4v16M8 6v12M16 6v12"/>',
  mover: '<path d="M12 2v20M2 12h20M12 2 9 5M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/>',
  balon: '<circle cx="12" cy="12" r="9"/><path d="M12 12c0-4 2-7 5-8M12 12c-3.500 2-7 2-9.500.5M12 12c3.500 2 5 5 4.500 8M7 4.500c4 .5 8 3 13.500 5M3.500 15c4 1.500 8 1 11-1"/>',
  lista: '<path d="M8 6h13M8 12h13M8 18h13M3.500 6h.01M3.500 12h.01M3.500 18h.01"/>',
  tema: '<path d="M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.500-2.200-.6-1.500.3-2.800 1.900-2.800H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10z"/><path d="M7.500 11h.01M10 7.500h.01M14.500 7.500h.01M17 11h.01"/>',
  directo: '<circle cx="12" cy="12" r="2.2"/><path d="M8 16a5.7 5.7 0 0 1 0-8M16 8a5.7 5.7 0 0 1 0 8M5 19a9.9 9.9 0 0 1 0-14M19 5a9.9 9.9 0 0 1 0 14"/>',
  editar: '<path d="M4 20h4L19 9l-4-4L4 16z"/>'
};

export const icono = (nombre, lado = 22) =>
  `<svg class="ico" width="${lado}" height="${lado}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRAZOS[nombre] || ''}</svg>`;

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const tinta = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const luz = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return luz > 140 ? '#14211f' : '#ffffff';
};

export const claseValor = (v) => ({ '#': 'v-doble', '+': 'v-mas', '!': 'v-excl', '-': 'v-menos', '/': 'v-barra', '=': 'v-error' }[v] || '');

export const fechaTexto = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' });

export function aviso(texto, tono = '') {
  document.querySelector('.aviso')?.remove();
  const el = document.createElement('div');
  el.className = `aviso ${tono}`;
  el.setAttribute('role', 'status');
  el.textContent = texto;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

const abiertas = [];

export function abrirHoja({ titulo, html = '', pie = '', ancha = false, clase = '', alMontar, alCerrar }) {
  const el = document.createElement('div');
  el.className = `velo ${clase}`;
  el.innerHTML = `<div class="hoja${ancha ? ' ancha' : ''}" role="dialog" aria-label="${esc(titulo)}">
    <header><h2>${esc(titulo)}</h2><button class="boton cuadrado" data-cerrar aria-label="Cerrar">${icono('cerrar')}</button></header>
    <div class="hoja-cuerpo">${html}</div>
    ${pie ? `<footer>${pie}</footer>` : ''}
  </div>`;
  document.body.appendChild(el);
  const hoja = {
    el, cuerpo: el.querySelector('.hoja-cuerpo'),
    cerrar() {
      const i = abiertas.indexOf(hoja);
      if (i < 0) return;
      abiertas.splice(i, 1);
      el.remove();
      alCerrar?.();
    }
  };
  abiertas.push(hoja);
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-cerrar]')) hoja.cerrar();
  });
  alMontar?.(hoja);
  return hoja;
}

export const cerrarUltimaHoja = () => {
  const hoja = abiertas.at(-1);
  hoja?.cerrar();
  return Boolean(hoja);
};
export const cerrarHojas = () => { while (cerrarUltimaHoja()); };

export const confirmar = ({ titulo, texto, si, peligro = false }) => new Promise((resolver) => {
  let respuesta = false;
  abrirHoja({
    titulo, html: `<p class="texto">${esc(texto)}</p>`,
    pie: `<button class="boton" data-cerrar>Cancelar</button><button class="boton ${peligro ? 'peligro' : 'principal'}" data-si>${esc(si)}</button>`,
    alMontar: (h) => { h.el.querySelector('[data-si]').onclick = () => { respuesta = true; h.cerrar(); }; },
    alCerrar: () => resolver(respuesta)
  });
});

export const alTocar = (raiz, accion) => {
  raiz.onclick = (e) => {
    const b = e.target.closest('[data-a]');
    if (b && !b.disabled) accion(b.dataset.a, b.dataset, b);
  };
};
