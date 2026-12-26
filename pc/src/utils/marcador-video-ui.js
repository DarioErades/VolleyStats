import { ESTILOS_MARCADOR, POSICION_MARCADOR, COLORES_POR_DEFECTO, abreviatura, dibujarMarcador } from './marcador-video.js';
import { icono } from './iconos.js';

// Configuración del marcador del vídeo resumen: estilo, y color/abreviatura/logo por equipo.
// Se recuerda por nombre de equipo para no tener que subir el logo en cada partido.
const CLAVE = 'marcadorVideo.v1';
const LADO_LOGO = 256;
const EJEMPLO = { puntos: [18, 15], sets: [1, 0], set: 2, saque: 'local', parciales: [[25, 21]] };

const leerGuardado = () => {
  try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch (e) { return {}; }
};
const guardar = (datos) => {
  try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) { /* sin espacio: se usa sin recordar */ }
};
const claveEquipo = (nombre) => String(nombre || '').trim().toLowerCase();

export function htmlConfigMarcador() {
  const equipo = (lado, titulo) => `
    <div style="flex:1; min-width:0; display:flex; flex-direction:column; gap:6px;">
      <span class="form-label" style="margin:0;">${titulo}</span>
      <input type="text" id="mv-${lado}-nombre" class="form-input" maxlength="40" placeholder="Nombre">
      <div style="display:flex; gap:6px; align-items:center;">
        <input type="text" id="mv-${lado}-abrev" class="form-input" maxlength="4" placeholder="ABR" title="Abreviatura (marcador minimal)" style="width:64px; text-transform:uppercase;">
        <input type="color" id="mv-${lado}-color" title="Color del equipo" style="width:40px; height:34px; padding:0; border:1px solid var(--border); border-radius:6px; background:none; cursor:pointer;">
        <button type="button" id="mv-${lado}-subir" class="btn btn-sm btn-secondary" style="flex:1; white-space:nowrap;">Subir logo</button>
        <button type="button" id="mv-${lado}-quitar" class="btn btn-sm btn-secondary" title="Quitar logo" style="display:none;">${icono('cerrar')}</button>
        <input type="file" id="mv-${lado}-archivo" accept="image/png,image/jpeg,image/webp,image/svg+xml" style="display:none;">
      </div>
    </div>`;
  return `
    <div id="mv-config" style="display:flex; flex-direction:column; gap:10px; padding:10px; border:1px solid var(--border); border-radius:8px; background:var(--bg-input);">
      <div>
        <label for="mv-estilo" class="form-label" style="display:block; margin-bottom:4px;">Estilo del marcador</label>
        <select id="mv-estilo" class="form-input pista-select" style="width:100%;">
          ${ESTILOS_MARCADOR.map(e => `<option value="${e.id}">${e.nombre}</option>`).join('')}
        </select>
      </div>
      <div id="mv-preview" style="position:relative; height:120px; border-radius:6px; overflow:hidden; background:linear-gradient(#3b5f7a 42%, #b8824f 42%);"></div>
      <div id="mv-equipos" style="display:flex; gap:12px;">
        ${equipo('local', 'Equipo local')}
        ${equipo('rival', 'Equipo visitante')}
      </div>
    </div>`;
}

// Reduce el logo para que pese poco al guardarlo y al pasarlo al export.
function prepararLogo(archivo) {
  return new Promise((ok, ko) => {
    const lector = new FileReader();
    lector.onerror = () => ko(new Error('No se pudo leer la imagen'));
    lector.onload = () => {
      const img = new Image();
      img.onerror = () => ko(new Error('La imagen no es válida'));
      img.onload = () => {
        const f = Math.min(1, LADO_LOGO / Math.max(img.width || LADO_LOGO, img.height || LADO_LOGO));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round((img.width || LADO_LOGO) * f));
        canvas.height = Math.max(1, Math.round((img.height || LADO_LOGO) * f));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        ok(canvas.toDataURL('image/png'));
      };
      img.src = lector.result;
    };
    lector.readAsDataURL(archivo);
  });
}

// Devuelve leer(): la configuración para filters.marcador.
export function montarConfigMarcador({ local, rival, onError } = {}) {
  const $ = (id) => document.getElementById(id);
  const guardado = leerGuardado();
  guardado.equipos = guardado.equipos || {};
  const estado = {
    estilo: ESTILOS_MARCADOR.some(e => e.id === guardado.estilo) ? guardado.estilo : 'tv',
    local: { nombre: local || 'Local' },
    rival: { nombre: rival || 'Visitante' },
  };
  ['local', 'rival'].forEach(lado => {
    const previo = guardado.equipos[claveEquipo(estado[lado].nombre)] || {};
    Object.assign(estado[lado], {
      abrev: previo.abrev || abreviatura(estado[lado].nombre),
      color: previo.color || COLORES_POR_DEFECTO[lado],
      logo: previo.logo || null,
    });
  });

  const persistir = () => {
    guardado.estilo = estado.estilo;
    ['local', 'rival'].forEach(lado => {
      const { nombre, abrev, color, logo } = estado[lado];
      guardado.equipos[claveEquipo(nombre)] = { abrev, color, logo };
    });
    guardar(guardado);
  };

  let turno = 0;
  const pintar = async () => {
    const preview = $('mv-preview');
    if (!preview) return;
    $('mv-equipos').style.display = estado.estilo === 'clasico' ? 'none' : 'flex';
    ['local', 'rival'].forEach(lado => { $(`mv-${lado}-quitar`).style.display = estado[lado].logo ? '' : 'none'; });
    const mio = ++turno;
    if (estado.estilo === 'clasico') {
      preview.innerHTML = `<span style="position:absolute; top:8px; right:8px; padding:4px 7px; background:rgba(0,0,0,.6); color:#fff; font:16px Arial, sans-serif;">${EJEMPLO.puntos.join('-')} (${EJEMPLO.sets.join('-')})</span>`;
      return;
    }
    const canvas = document.createElement('canvas');
    // Se dibuja al doble de la escala mostrada para que se vea nítido.
    await dibujarMarcador(canvas, { ...EJEMPLO, estilo: estado.estilo, escala: 0.8, local: estado.local, rival: estado.rival });
    if (mio !== turno) return;
    const p = POSICION_MARCADOR[estado.estilo];
    canvas.style.cssText = `position:absolute; width:${canvas.width / 2}px; ${p.y === 'arriba' ? 'top' : 'bottom'}:8px;`
      + (p.x === 'izq' ? 'left:8px;' : p.x === 'der' ? 'right:8px;' : 'left:50%; transform:translateX(-50%);');
    preview.replaceChildren(canvas);
  };

  const cambiar = () => { persistir(); pintar(); };

  const selEstilo = $('mv-estilo');
  selEstilo.value = estado.estilo;
  selEstilo.addEventListener('change', () => { estado.estilo = selEstilo.value; cambiar(); });

  ['local', 'rival'].forEach(lado => {
    const eq = estado[lado];
    const nombre = $(`mv-${lado}-nombre`), abrev = $(`mv-${lado}-abrev`), color = $(`mv-${lado}-color`);
    nombre.value = eq.nombre;
    abrev.value = eq.abrev;
    color.value = eq.color;
    nombre.addEventListener('input', () => {
      // Al cambiar el nombre se recupera lo guardado de ese equipo, si lo hay.
      eq.nombre = nombre.value.trim() || (lado === 'local' ? 'Local' : 'Visitante');
      const previo = guardado.equipos[claveEquipo(eq.nombre)];
      if (previo) {
        Object.assign(eq, { abrev: previo.abrev || abreviatura(eq.nombre), color: previo.color || eq.color, logo: previo.logo || null });
        color.value = eq.color;
      } else {
        eq.abrev = abreviatura(eq.nombre);
      }
      abrev.value = eq.abrev;
      cambiar();
    });
    abrev.addEventListener('input', () => { eq.abrev = abrev.value.trim().toUpperCase() || abreviatura(eq.nombre); cambiar(); });
    color.addEventListener('input', () => { eq.color = color.value; cambiar(); });
    $(`mv-${lado}-subir`).addEventListener('click', () => $(`mv-${lado}-archivo`).click());
    $(`mv-${lado}-quitar`).addEventListener('click', () => { eq.logo = null; cambiar(); });
    $(`mv-${lado}-archivo`).addEventListener('change', async (e) => {
      const archivo = e.target.files?.[0];
      e.target.value = '';
      if (!archivo) return;
      try {
        eq.logo = await prepararLogo(archivo);
        cambiar();
      } catch (err) {
        onError?.(err.message);
      }
    });
  });

  pintar();

  return {
    leer: () => ({
      estilo: estado.estilo,
      local: { ...estado.local },
      rival: { ...estado.rival },
    }),
    mostrar: (visible) => { const el = $('mv-config'); if (el) el.style.display = visible ? 'flex' : 'none'; },
  };
}
