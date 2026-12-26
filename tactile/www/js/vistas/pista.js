import * as almacen from '../almacen.js';
import { compartirDVW, guardarDVW } from '../archivos.js';
import { codigosJugada } from '../dvw.js';
import { aEquipo, dentro, distancia, ladoDe, RED, rival } from '../geometria.js';
import {
  cercano, combinacion, completar, esperaBloqueo, FUNDAMENTOS, GOLPES, interpretar, posesion, proponerGanador, situar, TEMPOS, valorar
} from '../jugada.js';
import { calcularEstado, jugadorDe, ladoGirado, nombreCorto, posicionColocador } from '../partido.js';
import { abrirHoja, alTocar, aviso, claseValor, confirmar, esc, icono, tinta } from '../ui.js';
import { aDibujo, anillos, deDibujo, fichas, suelo, trazos, VISTA } from './dibujo.js';
import { botonesValor, editarToque, revisarPunto } from './revision.js';

const SAQUES_CORTOS = { M: 'Flot. salto', Q: 'Potente', H: 'Flot. pie', T: 'Pot. pie' };

export default function pista(app, { id }, ir) {
  const partido = almacen.partido(id);
  let estado = calcularEstado(partido);
  if (!estado.set) {
    queueMicrotask(() => ir('alineacion', { id }));
    return {};
  }
  let toques = partido.enCurso || [];
  let trazo = null;
  let moviendo = null;
  let ajustando = false;

  app.innerHTML = `
    <header class="marcador"></header>
    <div class="zona-pista">
      <svg class="pista" viewBox="${VISTA.x} ${VISTA.y} ${VISTA.ancho} ${VISTA.alto}" preserveAspectRatio="xMidYMid meet" aria-label="Pista">
        ${suelo}<g id="anillos"></g><g id="trazos"></g><g id="fichas"></g><g id="vivo"></g></svg>
      <p class="guia" role="status"></p>
    </div>
    <footer class="jugada"></footer>`;
  const $ = (s) => app.querySelector(s);
  const svg = $('.pista');

  const girado = () => ladoGirado(estado, partido) !== Boolean(partido.vista?.girada);
  const guardar = () => {
    partido.enCurso = toques;
    almacen.guardarPartido(partido).catch(() => aviso('No se ha podido guardar en la tablet', 'mal'));
  };

  // ---------- pintado ----------
  function pintarMarcador() {
    const orden = girado() ? ['V', 'L'] : ['L', 'V'];
    const lado = (eq, i) => {
      const { nombre, color } = partido.equipos[eq];
      const enJuego = !estado.setTerminado;
      return `<div class="equipo-marcador ${i ? 'derecha' : ''}">
        <div class="equipo-nombre"><i class="punto-color" style="background:${color}"></i><b>${esc(nombre)}</b>
          <small>Colocador en P${posicionColocador(estado.campo[eq])}</small></div>
        <button class="boton" data-a="cambio" data-eq="${eq}" ${enJuego ? '' : 'disabled'}>${icono('cambio')}<span>${estado.cambios[eq]}</span></button>
        <button class="boton" data-a="tiempo" data-eq="${eq}" aria-label="Tiempo muerto" ${enJuego ? '' : 'disabled'}>${icono('tiempo')}<span>${estado.tiempos[eq]}</span></button>
      </div>`;
    };
    const tanteo = (eq) => `<span class="tanteo" style="--c:${partido.equipos[eq].color};--t:${tinta(partido.equipos[eq].color)}">${estado.saca === eq ? icono('balon', 18) : ''}<b>${estado.puntos[eq]}</b></span>`;
    $('.marcador').innerHTML = `
      <button class="boton cuadrado" data-a="salir" aria-label="Salir al inicio">${icono('atras')}</button>
      ${lado(orden[0], 0)}
      <div class="tanteos">${tanteo(orden[0])}<span class="sets"><small>Set ${estado.set}</small><b>${estado.sets[orden[0]]}-${estado.sets[orden[1]]}</b></span>${tanteo(orden[1])}</div>
      ${lado(orden[1], 1)}
      <button class="boton cuadrado" data-a="opciones" aria-label="Opciones del partido">${icono('opciones')}</button>`;
  }

  function guia() {
    if (ajustando) return 'Arrastra a cada jugador a su sitio. Se guarda para esta rotación.';
    if (estado.terminado) return 'Partido terminado';
    if (estado.setTerminado) return 'Set terminado';
    if (!toques.length) return `Saca ${partido.equipos[estado.saca].nombre}: arrastra desde el fondo hasta quien recibe`;
    if (esperaBloqueo(toques)) return 'Balón en la red: arrastra el rebote del bloqueo o finaliza el punto';
    const { eq, contactos, ultimo } = posesion(toques);
    const equipo = partido.equipos[eq].nombre;
    if (contactos === 0) return ultimo.f === 'S' ? `Recepción de ${equipo}: arrastra hasta donde va el balón` : `Defensa de ${equipo}: arrastra desde quien la toca`;
    if (contactos === 1) return `Colocación de ${equipo}: arrastra hasta quien ataca`;
    return `Ataque de ${equipo}: arrastra hasta donde cae el balón`;
  }

  function pintarFichas(resaltado = null) {
    const g = $('#fichas');
    const sitio = situar(partido, estado, toques);
    for (const f of fichas(partido, sitio, { girado: girado(), saca: estado.saca, conBalon: !toques.length, resaltado })) {
      let el = g.querySelector(`[data-clave="${f.clave}"]`);
      if (!el) {
        el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        el.dataset.clave = f.clave;
        g.appendChild(el);
      }
      el.setAttribute('class', f.clases);
      el.style.transform = `translate(${f.x}px, ${f.y}px)`;
      if (el.dataset.html !== f.html) { el.innerHTML = f.html; el.dataset.html = f.html; }
    }
  }

  function pintarAnillos() {
    const p = posesion(toques);
    const toca = p && p.contactos === 0 && !esperaBloqueo(toques);
    $('#anillos').innerHTML = toca ? anillos(p.eq, girado(), partido.tolerancia) : '';
  }

  function ajustesRapidos(v) {
    const i = toques.length - 1;
    const t = toques[i];
    if (!t) return '';
    const botones = (accion, opciones, actual) => Object.entries(opciones).map(([k, texto]) => `<button data-a="${accion}" data-v="${k}" class="${k === actual ? 'si' : ''}">${texto}</button>`).join('');
    const { color } = partido.equipos[t.eq];
    let extra = `<div class="valores">${botonesValor(t, v[i], i)}</div>`;
    if (t.f === 'S') extra = `<div class="segmentos">${botones('tempo', SAQUES_CORTOS, t.tempo)}</div>`;
    if (t.f === 'A') {
      const { Q, T, M, H } = TEMPOS;
      extra = `<div class="segmentos">${botones('tempo', { Q: Q.replace('Primer tiempo', '1er tiempo'), T, M, H }, t.tempo)}</div><div class="segmentos">${botones('golpe', GOLPES, t.golpe)}</div>
        <button class="boton" data-a="free">Free ball</button>`;
    }
    return `<button class="toque-actual" data-a="editar" data-i="${i}"><b class="dorsal" style="background:${color};color:${tinta(color)}">${t.j}</b><span>${FUNDAMENTOS[t.f]}</span>${icono('editar', 16)}</button>${extra}`;
  }

  function pintarJugada() {
    const pie = $('.jugada');
    if (ajustando) {
      pie.innerHTML = `<div class="jugada-info"></div><button class="boton" data-a="restablecer">Volver a la de serie</button><button class="boton principal grande" data-a="finAjuste">${icono('ok')} Listo</button>`;
      return;
    }
    if (estado.setTerminado) {
      pie.innerHTML = `<div class="jugada-info"><p class="fin-set">${estado.parciales.map((s) => `${s.L}-${s.V}`).join('   ')}</p></div>
        <button class="boton" data-a="deshacer">${icono('deshacer')} Deshacer</button>
        ${estado.terminado ? `<button class="boton" data-a="informe">${icono('informe')} Informe</button><button class="boton principal grande" data-a="exportar">${icono('enviar')} Exportar .dvw</button>`
        : '<button class="boton principal grande" data-a="siguienteSet">Siguiente set</button>'}`;
      return;
    }
    const v = valorar(toques, null, partido.tolerancia);
    const codigos = codigosJugada(toques, null, partido.tolerancia);
    pie.innerHTML = `<div class="jugada-info">
        <div class="codigos">${codigos.map((c, i) => `<button class="codigo ${claseValor(v[i])}" data-a="editar" data-i="${i}">${c}</button>`).join('')}</div>
        <div class="rapidos">${ajustesRapidos(v)}</div>
      </div>
      <button class="boton" data-a="deshacer" ${toques.length || partido.eventos.at(-1).t !== 'set' ? '' : 'disabled'}>${icono('deshacer')} Deshacer</button>
      <button class="boton principal grande" data-a="finalizar">Finalizar punto</button>`;
    const tira = pie.querySelector('.codigos');
    tira.scrollLeft = tira.scrollWidth;
  }

  function pintarPista(resaltado) {
    $('#trazos').innerHTML = trazos(toques, girado());
    $('.guia').textContent = guia();
    pintarAnillos();
    pintarFichas(resaltado);
  }

  function pintar() {
    pintarMarcador();
    pintarPista();
    pintarJugada();
  }

  // ---------- trazos ----------
  const enPunto = (e) => {
    const m = svg.getScreenCTM().inverse();
    return deDibujo(new DOMPoint(e.clientX, e.clientY).matrixTransform(m), girado());
  };

  const balon = () => toques.at(-1)?.fin;
  const leer = () => {
    const r = interpretar(partido, estado, toques, trazo.ini, trazo.fin);
    // el trazo sale del balón aunque el dedo empiece un poco al lado
    if (r.toque && balon() && r.toque.f !== 'B' && distancia(trazo.ini, balon()) < 1.3) r.toque.ini = { ...balon() };
    return r;
  };

  function destacado({ toque }) {
    if (!toque || toque.f === 'A') return null;
    const otro = rival(toque.eq);
    if (toque.f === 'S' && ladoDe(toque.fin) === otro && dentro(toque.fin, 1)) return `${otro}${cercano(situar(partido, estado, toques)[otro], toque.fin).dorsal}`;
    if (toque.f === 'E') return `${toque.eq}${cercano(situar(partido, estado, toques)[toque.eq].filter((j) => j.dorsal !== toque.j), toque.fin).dorsal}`;
    return null;
  }

  function pintarVivo() {
    if (!trazo) { $('#vivo').innerHTML = ''; return; }
    const r = leer();
    const g = girado();
    const a = aDibujo(r.toque?.ini || trazo.ini, g);
    const b = aDibujo(trazo.fin, g);
    let texto = '';
    let clase = '';
    if (r.toque && distancia(trazo.ini, trazo.fin) > 0.6) {
      const t = r.toque;
      const v = valorar([...toques, t], null, partido.tolerancia).at(-1);
      const conValor = 'RDF'.includes(t.f);
      const quien = destacado(r);
      texto = t.f === 'S' && quien ? `Recibe el ${quien.slice(1)}` : t.f === 'E' ? `Para el ${quien.slice(1)}` : `${FUNDAMENTOS[t.f]} ${t.j}`;
      if (t.f === 'S' && !dentro(t.fin)) texto = 'Saque fuera';
      if (t.f === 'A') texto = !dentro(t.fin) ? 'Ataque fuera' : Math.abs(t.fin.x - RED) < 0.8 ? 'Al bloqueo o a la red' : `Ataque ${t.j}`;
      if (conValor) { texto += `  ${v}`; clase = claseValor(v); }
      pintarFichas(quien);
    }
    const ancho = texto.length * 21 + 48;
    const x = Math.max(VISTA.x + ancho / 2, Math.min(VISTA.x + VISTA.ancho - ancho / 2, b.x));
    const y = b.y - 150 < VISTA.y ? b.y + 130 : b.y - 120;
    $('#vivo').innerHTML = `<path d="M${a.x} ${a.y}L${b.x} ${b.y}"/><circle cx="${b.x}" cy="${b.y}" r="24"/>
      ${texto ? `<g class="globo ${clase}" transform="translate(${x} ${y})"><rect x="${-ancho / 2}" y="-34" width="${ancho}" height="66" rx="12"/><text y="12">${esc(texto)}</text></g>` : ''}`;
  }

  function soltarTrazo() {
    const { ini, fin } = trazo;
    const r = leer();
    trazo = null;
    pintarVivo();
    if (distancia(ini, fin) < 0.6) return pintarFichas();
    if (r.error) {
      pintarFichas();
      return aviso(r.error === 'saque' ? `Saca ${partido.equipos[estado.saca].nombre}: empieza el trazo en su campo` : `El balón está en el campo de ${partido.equipos[r.eq].nombre}`, 'mal');
    }
    toques = [...toques, r.toque];
    navigator.vibrate?.(12);
    guardar();
    pintarPista();
    pintarJugada();
    if (almacen.ajustes().finAutomatico && 'SA'.includes(r.toque.f) && !dentro(r.toque.fin, 0.35)) finalizar();
  }

  svg.addEventListener('pointerdown', (e) => {
    if (trazo || moviendo || estado.setTerminado || (e.pointerType === 'mouse' && e.button)) return;
    const p = enPunto(e);
    if (ajustando) {
      const sitio = situar(partido, estado, []);
      const j = cercano([...sitio.L, ...sitio.V].filter((x) => !(x.eq === estado.saca && x.pos === 1)), p);
      if (distancia(j.p, p) < 1) moviendo = { id: e.pointerId, j };
    } else {
      trazo = { id: e.pointerId, ini: p, fin: p };
      pintarVivo();
    }
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (moviendo?.id === e.pointerId) moverFicha(enPunto(e));
    if (trazo?.id !== e.pointerId) return;
    trazo.fin = enPunto(e);
    trazo.pendiente ||= requestAnimationFrame(() => { if (trazo) { trazo.pendiente = 0; pintarVivo(); } });
  });
  svg.addEventListener('pointerup', (e) => {
    if (moviendo?.id === e.pointerId) { moviendo = null; guardar(); }
    if (trazo?.id !== e.pointerId) return;
    trazo.fin = enPunto(e);
    soltarTrazo();
  });
  svg.addEventListener('pointercancel', () => {
    trazo = null;
    moviendo = null;
    pintarVivo();
    pintarFichas();
  });

  // ---------- formación propia ----------
  const claveFormacion = (eq) => `${eq === estado.saca ? 'defensa' : 'recepcion'}-${posicionColocador(estado.campo[eq])}`;
  function moverFicha(p) {
    const { eq, pos } = moviendo.j;
    const q = aEquipo(p, eq);
    const limite = (v, max) => Math.max(0.3, Math.min(max, v));
    const propia = (partido.formaciones[eq][claveFormacion(eq)] ||= {});
    propia[pos] = { u: limite(q.u, 8.7), d: limite(q.d, 8.9) };
    pintarFichas(`${eq}${moviendo.j.dorsal}`);
  }

  // ---------- fin de punto ----------
  function finalizar() {
    const gana = proponerGanador(toques);
    const enJuego = toques;
    revisarPunto({
      partido, estado, gana, toques: gana ? completar(partido, estado, toques, gana) : [],
      alGuardar(lista, ganador) {
        partido.eventos.push({ t: 'punto', gana: ganador, toques: lista, hora: Date.now() });
        toques = [];
        actualizar();
      },
      alSeguir(lista) {
        toques = lista.length ? lista : enJuego;
        guardar();
        pintar();
      }
    });
  }

  function actualizar() {
    estado = calcularEstado(partido);
    guardar();
    pintar();
    if (estado.setTerminado) navigator.vibrate?.([40, 60, 40]);
  }

  const cambiarUltimo = (cambios) => {
    toques = toques.map((t, i) => (i === toques.length - 1 ? { ...t, ...cambios } : t));
    guardar();
    pintarPista();
    pintarJugada();
  };

  function recombinar(tempo) {
    const t = toques.at(-1);
    if (t.f !== 'A' || ['PP', 'P2', 'PR'].includes(t.comb)) return { tempo };
    const pase = toques.at(-2);
    const zaguero = !situar(partido, estado, [])[t.eq].find((j) => j.dorsal === t.j)?.delantero;
    return { tempo, comb: combinacion({ ini: t.ini, eq: t.eq, tempo, zaguero, desdeColocador: pase?.f === 'E' ? aEquipo(pase.ini, t.eq).u : null }) };
  }

  // ---------- hojas ----------
  const chipJugador = (eq, d, clase = '') => `<button class="chip ${clase}" data-a="elegir" data-v="${d}"><b>${d}</b> ${esc(nombreCorto(jugadorDe(partido, eq, d)))}</button>`;

  function hojaCambio(eq) {
    let sale = null;
    const enCampo = estado.campo[eq].jugadores;
    const fuera = partido.equipos[eq].jugadores.filter((j) => !enCampo.includes(j.dorsal) && j.rol !== 'Líbero').map((j) => j.dorsal);
    const pintarHoja = (h) => {
      h.cuerpo.innerHTML = `<div class="campo"><span>Sale</span><div class="chips">${enCampo.map((d) => `<button class="chip ${d === sale ? 'si' : ''}" data-a="sale" data-v="${d}"><b>${d}</b> ${esc(nombreCorto(jugadorDe(partido, eq, d)))}</button>`).join('')}</div></div>
        <div class="campo"><span>Entra</span>${fuera.length ? `<div class="chips">${fuera.map((d) => chipJugador(eq, d, sale ? '' : 'usado')).join('')}</div>` : '<p class="vacio">No queda nadie en el banquillo.</p>'}</div>`;
    };
    abrirHoja({
      titulo: `Cambio de ${partido.equipos[eq].nombre}`,
      alMontar(h) {
        pintarHoja(h);
        alTocar(h.cuerpo, (a, { v }) => {
          if (a === 'sale') { sale = Number(v); return pintarHoja(h); }
          if (!sale) return aviso('Elige antes quién sale');
          partido.eventos.push({ t: 'cambio', eq, sale, entra: Number(v), hora: Date.now() });
          h.cerrar();
          actualizar();
        });
      }
    });
  }

  function hojaOpciones() {
    const fila = (eq) => {
      const liberos = partido.equipos[eq].jugadores.filter((j) => j.rol === 'Líbero');
      return `<section><h3><i class="punto-color" style="background:${partido.equipos[eq].color}"></i>${esc(partido.equipos[eq].nombre)}</h3>
        <div class="acciones"><button class="boton" data-a="rotar" data-eq="${eq}" data-s="-1">${icono('girarIzq')} Rotar atrás</button><button class="boton" data-a="rotar" data-eq="${eq}" data-s="1">${icono('girar')} Rotar</button>
        <button class="boton" data-a="saque" data-eq="${eq}" ${estado.saca === eq ? 'disabled' : ''}>${icono('balon')} Darle el saque</button></div>
        ${liberos.length ? `<div class="chips"><small>Líbero</small>${liberos.map((j) => `<button class="chip ${estado.campo[eq].libero === j.dorsal ? 'si' : ''}" data-a="libero" data-eq="${eq}" data-v="${j.dorsal}"><b>${j.dorsal}</b> ${esc(nombreCorto(j))}</button>`).join('')}<button class="chip ${estado.campo[eq].libero ? '' : 'si'}" data-a="libero" data-eq="${eq}" data-v="0">Sin líbero</button></div>` : ''}</section>`;
    };
    abrirHoja({
      titulo: 'Opciones del partido', ancha: true,
      html: `<div class="acciones">
          <button class="boton" data-a="informe">${icono('informe')} Informe e historial</button>
          <button class="boton" data-a="exportar">${icono('enviar')} Exportar .dvw</button>
          <button class="boton" data-a="girarVista">${icono('cambio')} Cambiar los equipos de lado</button>
          <button class="boton" data-a="ajustar" ${toques.length || estado.setTerminado ? 'disabled' : ''}>${icono('mover')} Colocar jugadores a mano</button>
        </div>${estado.setTerminado ? '' : `<div class="columnas">${fila('L')}${fila('V')}</div>`}`,
      alMontar(h) {
        alTocar(h.cuerpo, (a, d) => { h.cerrar(); acciones[a]({ ...d }); });
      }
    });
  }

  const evento = (ev) => {
    if (toques.length) return aviso('Finaliza antes el punto', 'mal');
    partido.eventos.push({ ...ev, hora: Date.now() });
    actualizar();
  };

  const acciones = {
    salir: () => ir('inicio'),
    informe: () => ir('informe', { id, desdePista: true }),
    exportar: () => hojaExportar(partido),
    opciones: hojaOpciones,
    cambio({ eq }) { if (toques.length) aviso('Finaliza antes el punto', 'mal'); else hojaCambio(eq); },
    tiempo: ({ eq }) => evento({ t: 'tiempo', eq }),
    rotar: ({ eq, s }) => evento({ t: 'rotar', eq, sentido: Number(s) }),
    saque: ({ eq }) => evento({ t: 'saque', eq }),
    libero: ({ eq, v }) => evento({ t: 'libero', eq, dorsal: Number(v) || null }),
    girarVista() {
      partido.vista = { girada: !partido.vista?.girada };
      guardar();
      pintar();
    },
    ajustar() { ajustando = true; pintar(); },
    finAjuste() { ajustando = false; pintar(); },
    restablecer() {
      ['L', 'V'].forEach((eq) => delete partido.formaciones[eq][claveFormacion(eq)]);
      guardar();
      pintar();
    },
    siguienteSet: () => ir('alineacion', { id }),
    finalizar,
    async deshacer() {
      if (toques.length) {
        toques = toques.slice(0, -1);
        guardar();
        pintarPista();
        return pintarJugada();
      }
      const ultimo = partido.eventos.at(-1);
      if (ultimo.t === 'set') return;
      if (ultimo.t === 'punto') {
        const si = await confirmar({ titulo: 'Deshacer el último punto', texto: `Era para ${partido.equipos[ultimo.gana].nombre}. La jugada vuelve a quedar abierta con sus acciones.`, si: 'Deshacer' });
        if (!si) return;
        toques = ultimo.toques.filter((t) => !t.auto);
      }
      partido.eventos.pop();
      actualizar();
    },
    editar({ i }) {
      editarToque({
        partido, estado, toques, i: Number(i),
        alCambiar(lista) { toques = lista; guardar(); pintarPista(); pintarJugada(); }
      });
    },
    valor: ({ v }) => cambiarUltimo({ evm: v }),
    tempo: ({ v }) => cambiarUltimo(recombinar(v)),
    golpe: ({ v }) => cambiarUltimo({ golpe: v }),
    free: () => cambiarUltimo({ f: 'F', comb: undefined, golpe: undefined, tempo: 'H' })
  };

  pintar();
  alTocar(app, (a, d) => acciones[a]?.(d));
  return { volver: () => (ajustando ? acciones.finAjuste() : ir('inicio')) };
}

export function hojaExportar(partido) {
  const intentar = (accion, h) => async () => {
    try {
      const donde = await accion(partido);
      h.cerrar();
      if (donde) aviso(`Guardado en ${donde}`);
    } catch {
      aviso('No se ha podido guardar el archivo', 'mal');
    }
  };
  abrirHoja({
    titulo: 'Exportar a Data Volley',
    html: `<p class="texto">El archivo .dvw se abre en Data Volley y en VolleyStats PC (Importar partido).</p>
      <div class="acciones"><button class="boton" data-doc>${icono('guardar')} Guardar en Documentos</button><button class="boton principal" data-enviar>${icono('enviar')} Enviar al ordenador</button></div>`,
    alMontar(h) {
      h.el.querySelector('[data-doc]').onclick = intentar(guardarDVW, h);
      h.el.querySelector('[data-enviar]').onclick = intentar(compartirDVW, h);
    }
  });
}
