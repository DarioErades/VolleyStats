// Sección «Retransmisión» de los ajustes del partido e indicador de la pantalla de anotar.
// Es el mismo archivo en tablet/www/js y en pc/src/utils: si cambias uno, copia el otro.
import { DIRECCION_POR_DEFECTO, equipoQueCoincide, sustituyeMarcador, textoMarcador } from './retransmision-nucleo.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sinProtocolo = (d) => d.replace(/^https?:\/\//, '');
const TEXTOS = { conectado: 'Conectado', enviando: 'Enviando', 'sin conexión': 'Sin conexión', error: 'Error' };
const EXPLICACION = {
  conectado: 'El marcador está al día.',
  enviando: 'Enviando el marcador…',
  'sin conexión': 'Puedes seguir anotando: se enviará solo en cuanto vuelva la conexión.'
};

// estilo: { icono(nombre), boton, principal, campo } con las clases y los iconos de cada app.
export function htmlIndicador({ vinculo, envio }, { icono }) {
  if (!vinculo) return '';
  const texto = TEXTOS[envio.estado];
  const detalle = `Retransmisión: ${texto}${envio.mensaje ? `. ${envio.mensaje}` : ''}`;
  return `<button type="button" class="retra-indicador" data-retransmision data-envio="${envio.estado}" title="${esc(detalle)}" aria-label="${esc(detalle)}">${icono('retransmision')}<span>${texto}</span></button>`;
}

// Mantiene al día el hueco del indicador; devuelve la función que lo suelta.
export function montarIndicador(hueco, { partidoId, retransmision, estilo, alTocar }) {
  const pintar = () => {
    const nuevo = htmlIndicador(retransmision.estado(partidoId), estilo);
    if (hueco.dataset.pintado !== nuevo) { hueco.innerHTML = nuevo; hueco.dataset.pintado = nuevo; }
  };
  hueco.addEventListener('click', (e) => { if (e.target.closest('[data-retransmision]')) alTocar(); });
  pintar();
  return retransmision.suscribir(pintar);
}

export function montarRetransmision(caja, { partidoId, nuestro, retransmision, conexion, estilo }) {
  const { icono, boton, principal, campo } = estilo;
  let viva = true;
  let con = { direccion: DIRECCION_POR_DEFECTO, hayCodigo: false };
  let vista = 'cargando';
  let marcadores = [];
  let elegido = null;
  let equipo = null;
  let error = '';

  const pie = () => `<div class="retra-pie"><span>${esc(sinProtocolo(con.direccion))}</span><button type="button" class="${boton}" data-r="cambiar">Cambiar dirección o código</button></div>`;
  const aviso = (texto, clase = '') => (texto ? `<p class="retra-aviso ${clase}" role="status">${icono('aviso')}<span>${esc(texto)}</span></p>` : '');

  const VISTAS = {
    cargando: () => '<p class="retra-nota">Cargando…</p>',

    conexion: () => `<form class="retra-form" novalidate>
      <p class="retra-nota">Vincula el partido con el marcador de la emisión y se irá actualizando solo mientras anotas.</p>
      <label>Dirección del marcador<input class="${campo}" name="direccion" type="url" inputmode="url" autocomplete="off" value="${esc(con.direccion)}"></label>
      <label>Código<input class="${campo}" name="codigo" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${con.hayCodigo ? 'Guardado. Escribe otro para cambiarlo' : 'ABCDE-FGH23'}"></label>
      <p class="retra-nota">El código está en el panel del marcador, en «App de estadísticas».</p>
      ${aviso(error, 'mal')}
      <div class="retra-botones"><button class="${principal}">Conectar</button>${con.hayCodigo ? `<button type="button" class="${boton}" data-r="volver">Cancelar</button>` : ''}</div>
    </form>`,

    lista: () => `${retransmision.estado(partidoId).caducado ? aviso('El vínculo de este partido caducó a las 12 horas. Si vas a retransmitirlo, vuelve a vincularlo.') : ''}
      ${error ? aviso(error, 'mal') : `<p class="retra-nota">${marcadores.length ? '¿Qué marcador lleva este partido?' : 'No hay ningún marcador. Créalo en el panel y pulsa «Actualizar lista».'}</p>`}
      <div class="retra-lista">${marcadores.map((m, i) => `<button type="button" class="retra-opcion" data-r="marcador" data-i="${i}">
        <span><b>${esc(m.nombre)}</b><small>${esc(m.equipos.map((e) => e.nombre || 'Sin nombre').join(' – '))}</small></span>
        ${m.activo ? `<em class="retra-emision">${icono('retransmision')} En emisión</em>` : ''}
      </button>`).join('')}</div>
      <div class="retra-botones"><button type="button" class="${boton}" data-r="actualizar">Actualizar lista</button></div>${pie()}`,

    equipo: () => {
      const previsto = equipo == null ? null : retransmision.previsualizar(partidoId, equipo === 1);
      const pisa = previsto && sustituyeMarcador(elegido.estado, previsto);
      return `<p class="retra-nota"><b>${esc(elegido.nombre)}</b>. ¿Cuál de los dos es nuestro equipo${nuestro ? ` (${esc(nuestro)})` : ''}?</p>
      <div class="retra-lista" role="radiogroup" aria-label="Nuestro equipo">${elegido.equipos.map((e, i) => `<button type="button" class="retra-opcion" role="radio" aria-checked="${equipo === i}" data-r="equipo" data-i="${i}">
        <span><b>${esc(e.nombre || `Equipo ${i + 1}`)}</b></span>${equipo === i ? icono('ok') : ''}
      </button>`).join('')}</div>
      ${pisa ? aviso(`El marcador va ahora ${textoMarcador(elegido.estado)}. Al vincular se sustituirá por ${textoMarcador(previsto)}, lo que lleva este partido.`) : ''}
      <div class="retra-botones"><button type="button" class="${principal}" data-r="vincular" ${equipo == null ? 'disabled' : ''}>Vincular</button><button type="button" class="${boton}" data-r="volver">Atrás</button></div>`;
    },

    vinculado: () => {
      const { vinculo } = retransmision.estado(partidoId);
      const nombre = vinculo.equipos?.[Number(vinculo.invertido)] || `Equipo ${Number(vinculo.invertido) + 1}`;
      return `<dl class="retra-datos"><div><dt>Marcador</dt><dd>${esc(vinculo.nombre)}</dd></div><div><dt>Nuestro equipo</dt><dd>${esc(nombre)}</dd></div></dl>
      <div class="retra-envio" role="status"></div>
      <div class="retra-botones">
        <button type="button" class="${boton}" data-r="intercambiar">Intercambiar equipos</button>
        <button type="button" class="${boton}" data-r="enviar">Enviar ahora</button>
        <button type="button" class="${boton}" data-r="desvincular">Desvincular</button>
      </div>${pie()}`;
    }
  };

  function pintarEnvio() {
    const hueco = caja.querySelector('.retra-envio');
    const { envio } = retransmision.estado(partidoId);
    if (!hueco || !envio) return;
    hueco.dataset.envio = envio.estado;
    hueco.innerHTML = `${icono('retransmision')}<span><b>${TEXTOS[envio.estado]}</b><small>${esc([envio.mensaje, EXPLICACION[envio.estado]].filter(Boolean).join('. '))}</small></span>`;
  }

  function ver(nueva) {
    if (!viva) return;
    vista = nueva;
    caja.innerHTML = `<div class="retra">${VISTAS[vista]()}</div>`;
    pintarEnvio();
  }

  async function verLista() {
    error = '';
    marcadores = [];
    ver('cargando');
    try { marcadores = await conexion.listar(); } catch (e) { error = e.message; }
    if (vista === 'cargando') ver('lista');
  }

  const inicio = () => {
    error = '';
    if (retransmision.estado(partidoId).vinculo) return ver('vinculado');
    return con.hayCodigo ? verLista() : ver('conexion');
  };

  async function conectar(form) {
    const datos = { direccion: form.direccion.value, codigo: form.codigo.value };
    const b = form.querySelector('.retra-botones button');
    b.disabled = true;
    b.textContent = 'Conectando…';
    try {
      const r = await conexion.conectar(datos);
      if (r.cambiaDireccion) retransmision.desvincularTodo();
      con = await conexion.estado();
      if (retransmision.estado(partidoId).vinculo) { retransmision.enviarAhora(partidoId); return ver('vinculado'); }
      marcadores = r.marcadores;
      error = '';
      ver('lista');
    } catch (e) {
      error = e.message;
      if (!viva || vista !== 'conexion') return;
      ver('conexion');
      const otro = caja.querySelector('form');
      otro.direccion.value = datos.direccion;
      otro.codigo.value = datos.codigo;
    }
  }

  function alTocar(e) {
    const b = e.target.closest('[data-r]');
    if (!b) return;
    const i = Number(b.dataset.i);
    switch (b.dataset.r) {
      case 'cambiar': error = ''; return ver('conexion');
      case 'volver': return inicio();
      case 'actualizar': return verLista();
      case 'marcador':
        elegido = marcadores[i];
        equipo = equipoQueCoincide(nuestro, elegido.equipos);
        return ver('equipo');
      case 'equipo': equipo = i; return ver('equipo');
      case 'vincular':
        retransmision.vincular(partidoId, { marcadorId: elegido.id, nombre: elegido.nombre, equipos: elegido.equipos.map((q) => q.nombre), invertido: equipo === 1 });
        return ver('vinculado');
      case 'intercambiar': retransmision.intercambiar(partidoId); return ver('vinculado');
      case 'enviar': return retransmision.enviarAhora(partidoId);
      case 'desvincular': retransmision.desvincular(partidoId); return inicio();
    }
  }

  const alEnviar = (e) => { e.preventDefault(); conectar(e.target); };
  caja.addEventListener('click', alTocar);
  caja.addEventListener('submit', alEnviar);
  const soltar = retransmision.suscribir(() => {
    if (vista === 'vinculado' && !retransmision.estado(partidoId).vinculo) return inicio();
    pintarEnvio();
  });
  ver('cargando');
  Promise.resolve(conexion.estado()).then((c) => { con = c; if (viva) inicio(); });

  return () => {
    viva = false;
    soltar();
    caja.removeEventListener('click', alTocar);
    caja.removeEventListener('submit', alEnviar);
  };
}
