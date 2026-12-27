import * as almacen from '../almacen.js';
import { compartirDVW, guardarDVW } from '../archivos.js';
import { codigosJugada, sinHuecos } from '../dvw.js';
import { crearCortador } from '../trazo.js';
import { aEquipo, dentro, distancia, ladoDe, RED, rival, subzona, zona } from '../geometria.js';
import {
  CENTRAL, cercano, combinacion, completar, corregirValor, esperaBloqueo, esperaCentral, FUNDAMENTOS, GOLPES, interpretar, llamadaEn, posesion, proponerGanador, quitarUltimo,
  sitiosCentral, situar, TEMPOS, ultimoSaque, valorar
} from '../jugada.js';
import { calcularEstado, inicioPartido, jugadorDe, ladoGirado, nombreCorto, posiblesLiberos, posicionColocador, reloj, rolDe, ROLES_JUGADOR, segundosDe } from '../partido.js';
import { abrirHoja, alTocar, aviso, claseValor, confirmar, esc, icono, tinta } from '../ui.js';
import { aDibujo, deDibujo, fichas, marcasCentral, marcaSaque, rejilla, suelo, trazos, VISTA } from './dibujo.js';
import { alAbrirPartido, alCambiarDirecto, enlace, estadoDirecto } from '../directo.js';
import { hojaDirecto } from './directo.js';
import { botonesValor, editarToque, revisarPunto } from './revision.js';

const SAQUES_CORTOS = { M: 'Flot. salto', Q: 'Potente', H: 'Flot. pie', T: 'Pot. pie' };

export default function pista(app, { id }, ir) {
  const partido = almacen.partido(id);
  let estado = calcularEstado(partido);
  if (!estado.set) {
    queueMicrotask(() => ir('alineacion', { id }));
    return {};
  }
  const ajustes = almacen.ajustes();
  let toques = partido.enCurso || [];
  let trazo = null;
  let moviendo = null;
  let ajustando = false;
  let faseAjuste = null;
  let origenSaque = null;

  app.innerHTML = `
    <header class="marcador"></header>
    <div class="zona-pista">
      <svg class="pista" viewBox="${VISTA.x} ${VISTA.y} ${VISTA.ancho} ${VISTA.alto}" preserveAspectRatio="xMidYMid meet" aria-label="Pista">
        ${suelo(ajustes.tema.textura)}<g id="rejilla"></g><g id="trazos"></g><g id="fichas"></g><g id="central"></g></svg>
      <div class="vivo" hidden><i class="asta"></i><i class="punta"></i></div><i class="aro" hidden></i><b class="globo" hidden></b>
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
        <button class="equipo-nombre" data-a="rotacion" data-eq="${eq}" aria-label="Cambiar la rotación de ${esc(nombre)}" ${enJuego ? '' : 'disabled'}><i class="punto-color" style="background:${color}"></i><b>${esc(nombre)}</b>
          <small>${icono('girar', 14)} Colocador en P${posicionColocador(estado.campo[eq])}</small></button>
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
      ${enlace() ? `<button class="boton cuadrado directo" data-a="directo">${icono('directo')}</button>` : ''}
      <button class="boton cuadrado" data-a="opciones" aria-label="Opciones del partido">${icono('opciones')}</button>`;
    pintarDirecto();
  }

  function pintarDirecto() {
    const boton = $('.marcador .directo');
    if (Boolean(boton) !== Boolean(enlace())) return pintarMarcador();
    if (!boton) return;
    const e = estadoDirecto(partido);
    boton.dataset.luz = e.clave;
    boton.setAttribute('aria-label', `Directo: ${e.texto}`);
  }

  const conClics = ajustes.trazo === 'clics';
  const guia = () => (conClics && toques.length && !ajustando ? textoGuia().replace(/arrastra/g, 'toca').replace(/Arrastra/g, 'Toca') : textoGuia());

  function textoGuia() {
    if (ajustando) return 'Arrastra a cada jugador a su sitio. Se queda así en esta rotación durante todo el partido.';
    if (estado.terminado) return 'Partido terminado';
    if (estado.setTerminado) return 'Set terminado';
    if (!toques.length && conClics) return origenSaque ? 'Ahora toca donde recibe' : `Saca ${partido.equipos[estado.saca].nombre}: toca desde dónde saca`;
    if (!toques.length) return `Saca ${partido.equipos[estado.saca].nombre}: arrastra desde el fondo hasta quien recibe`;
    if (esperaBloqueo(toques)) return `Al bloqueo: finaliza si es punto. Si hay rejuego, ${conClics ? 'toca donde deja el balón' : 'arrastra la defensa de'} ${partido.equipos[toques.at(-1).eq].nombre}`;
    const { eq, contactos, ultimo } = posesion(toques);
    const equipo = partido.equipos[eq].nombre;
    if (contactos === 0) return ultimo.f === 'S' ? `Recepción de ${equipo}: arrastra hasta donde va el balón` : `Defensa de ${equipo}: ${conClics ? 'toca donde la deja' : 'arrastra desde quien la toca'}`;
    if (ajustes.central && esperaCentral(toques)) {
      const puesto = ultimo.llamada && ultimo.llamada !== 'KE' ? `Central: ${CENTRAL[ultimo.llamada].toLowerCase()} (${ultimo.llamada})` : `Central: ${ajustes.dobleClic || conClics ? 'doble clic' : 'toca'} ${ajustes.marcasCentral ? 'en K1 delante, K2 atrás o K7 alma' : 'delante, detrás o lejos del colocador'}`;
      return `${puesto}. Arrastra ${contactos === 1 ? 'la colocación' : 'el ataque'}`;
    }
    if (contactos === 1) return `Colocación de ${equipo}: arrastra hasta quien ataca`;
    return `Ataque de ${equipo}: arrastra hasta donde cae el balón`;
  }

  function pintarFichas() {
    const g = $('#fichas');
    const sitio = situar(partido, estado, toques, ajustando && faseAjuste);
    svg.classList.toggle('sin-animar', !ajustes.animar || ajustando);
    for (const f of fichas(partido, sitio, { girado: girado(), saca: estado.saca, conBalon: !toques.length && !(ajustando && faseAjuste), nombres: ajustes.nombres, forma: ajustes.tema.forma, tamano: ajustes.tema.tamano })) {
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

  function pintarRejilla() {
    const p = posesion(toques);
    const toca = p && p.contactos === 0;
    $('#rejilla').innerHTML = rejilla(girado(), ajustes.rejilla, partido.criterio, toca ? { eq: p.eq, f: p.ultimo.f === 'S' ? 'R' : 'D' } : null);
  }

  let saqueElegido = null;
  const sacador = () => situar(partido, estado, [])[estado.saca].find((j) => j.pos === 1).dorsal;

  function ajustesRapidos(v) {
    const i = toques.length - 1;
    const t = toques[i];
    const botones = (accion, opciones, actual) => Object.entries(opciones).map(([k, texto]) => `<button data-a="${accion}" data-v="${k}" class="${k === actual ? 'si' : ''}">${texto}</button>`).join('');
    if (!t) {
      const j = sacador();
      const { color } = partido.equipos[estado.saca];
      return `<b class="dorsal" style="background:${color};color:${tinta(color)}">${j}</b><span>Saque</span><div class="segmentos">${botones('tipoSaque', SAQUES_CORTOS, saqueElegido || ultimoSaque(partido, estado.saca, j))}</div>`;
    }
    const { color } = partido.equipos[t.eq];
    let extra = `<div class="valores">${botonesValor(t, v[i], i)}</div>`;
    if (t.f === 'S') extra = `<div class="segmentos">${botones('tempo', SAQUES_CORTOS, t.tempo)}</div>`;
    if (t.f === 'A') {
      const { Q, T, M, H } = TEMPOS;
      extra = `<div class="segmentos">${botones('tempo', { Q: Q.replace('Primer tiempo', '1er tiempo'), T, M, H }, t.tempo)}</div><div class="segmentos">${botones('golpe', GOLPES, t.golpe)}</div>
        <button class="boton" data-a="free">Free ball</button>`;
    }
    return `<button class="toque-actual" data-a="editar" data-i="${i}"><b class="dorsal" style="background:${color};color:${tinta(color)}">${t.j}</b><span>${FUNDAMENTOS[t.f]}</span><small>${reloj(segundosDe(inicioPartido(partido, toques), t.hora, ajustes.restarSegundo))}</small>${icono('editar', 16)}</button>${extra}`;
  }

  function pintarJugada() {
    const pie = $('.jugada');
    if (ajustando) {
      pie.innerHTML = `<div class="jugada-info"><div class="rapidos"><div class="segmentos">${[['', 'Al empezar el punto'], ['ataque', 'En ataque'], ['defensa', 'En defensa']].map(([f, texto]) => `<button data-a="faseAjuste" data-v="${f}" class="${(faseAjuste || '') === f ? 'si' : ''}">${texto}</button>`).join('')}</div></div></div><button class="boton" data-a="restablecer">Volver a la de serie</button><button class="boton principal grande" data-a="finAjuste">${icono('ok')} Listo</button>`;
      return;
    }
    if (estado.setTerminado) {
      pie.innerHTML = `<div class="jugada-info"><p class="fin-set">${estado.parciales.map((s) => `${s.L}-${s.V}`).join('   ')}</p></div>
        <button class="boton" data-a="deshacer">${icono('deshacer')} Deshacer</button>
        ${estado.terminado ? `<button class="boton" data-a="informe">${icono('informe')} Informe</button><button class="boton principal grande" data-a="exportar">${icono('enviar')} Exportar .dvw</button>`
        : '<button class="boton principal grande" data-a="siguienteSet">Siguiente set</button>'}`;
      return;
    }
    const v = valorar(toques, null, partido.criterio);
    const codigos = codigosJugada(toques, null, partido.criterio).map((c) => (ajustes.ocultarHuecos ? sinHuecos(c) : c));
    pie.innerHTML = `<div class="jugada-info">
        <div class="codigos">${codigos.map((c, i) => `<button class="codigo ${claseValor(v[i])}" data-a="editar" data-i="${i}">${c}</button>`).join('')}</div>
        <div class="rapidos">${ajustesRapidos(v)}</div>
      </div>
      <button class="boton" data-a="deshacer" ${toques.length || origenSaque || partido.eventos.at(-1).t !== 'set' ? '' : 'disabled'}>${icono('deshacer')} Deshacer</button>
      <button class="boton principal grande" data-a="finalizar">Finalizar punto</button>`;
    const tira = pie.querySelector('.codigos');
    tira.scrollLeft = tira.scrollWidth;
  }

  function pintarPista() {
    $('#trazos').innerHTML = trazos(toques, girado(), ajustes.soloUltimos);
    $('.guia').textContent = guia();
    pintarRejilla();
    pintarFichas();
    $('#central').innerHTML = origenSaque ? marcaSaque(origenSaque, girado()) : ajustes.central && ajustes.marcasCentral ? marcasCentral(sitiosCentral(toques), girado()) : '';
  }

  function pintar() {
    pintarMarcador();
    pintarPista();
    pintarJugada();
  }

  // ---------- trazos ----------
  // La flecha son dos capas sueltas que solo se mueven y giran: seguir al dedo no redibuja nada
  const flecha = $('.vivo');
  const asta = $('.asta');
  const punta = $('.punta');
  const globo = $('.globo');
  const aro = $('.aro');
  let medida = null;

  function medir() {
    const caja = $('.zona-pista').getBoundingClientRect();
    const m = svg.getScreenCTM();
    medida = { caja, m, inversa: m.inverse(), girado: girado() };
  }
  const aPantalla = (p) => {
    const q = aDibujo(p, medida.girado);
    return { x: q.x * medida.m.a + medida.m.e - medida.caja.left, y: q.y * medida.m.d + medida.m.f - medida.caja.top };
  };
  const enPunto = (e) => deDibujo({
    x: e.clientX * medida.inversa.a + medida.inversa.e, y: e.clientY * medida.inversa.d + medida.inversa.f
  }, medida.girado);

  const balon = (ini) => {
    const t = toques.at(-1);
    return t && esperaBloqueo(toques) && distancia(ini, t.ini) <= distancia(ini, t.fin) ? t.ini : t?.fin;
  };
  const pegarAlBalon = (ini) => (toques.length && distancia(ini, balon(ini)) < 1.3 ? balon(ini) : ini);
  const leer = (ini, fin, hora) => {
    const r = interpretar(partido, estado, toques, ini, fin, hora);
    // el trazo sale del balón aunque el dedo empiece un poco al lado
    if (r.toque && r.toque.f !== 'B') r.toque.ini = { ...pegarAlBalon(ini) };
    return r;
  };

  function destacado({ toque }) {
    if (!toque || !'SE'.includes(toque.f)) return null;
    const otro = rival(toque.eq);
    const sitio = situar(partido, estado, toques);
    if (toque.f === 'E') return cercano(sitio[toque.eq].filter((j) => j.dorsal !== toque.j), toque.fin);
    return ladoDe(toque.fin) === otro && dentro(toque.fin, 1) ? cercano(sitio[otro], toque.fin) : null;
  }

  function limpiarVivo() {
    flecha.hidden = true;
    globo.hidden = true;
    aro.hidden = true;
  }

  function dibujarFlecha(ini, fin) {
    const a = aPantalla(pegarAlBalon(ini));
    const b = aPantalla(fin);
    const largo = Math.hypot(b.x - a.x, b.y - a.y);
    const giro = Math.atan2(b.y - a.y, b.x - a.x);
    asta.style.transform = `translate3d(${a.x}px, ${a.y}px, 0) rotate(${giro}rad) scaleX(${Math.max(0, largo - 16) / 100})`;
    punta.style.transform = `translate3d(${b.x}px, ${b.y}px, 0) rotate(${giro}rad)`;
    flecha.hidden = false;
    if (!globo.hidden) {
      const x = Math.max(90, Math.min(medida.caja.width - 90, b.x));
      globo.style.transform = `translate3d(${x}px, ${b.y > 110 ? b.y - 84 : b.y + 56}px, 0) translateX(-50%)`;
    }
  }

  function rotular(ini, fin) {
    if (distancia(ini, fin) < 0.6) { globo.hidden = aro.hidden = true; return; }
    const { toque: t, previo } = leer(ini, fin);
    if (!t) { globo.hidden = aro.hidden = true; return; }
    const quien = destacado({ toque: t });
    let texto = `${FUNDAMENTOS[t.f]} ${t.j}`;
    let clase = '';
    if (t.f === 'S') texto = !dentro(t.fin) ? 'Saque fuera' : quien ? `Recibe el ${quien.dorsal}` : texto;
    if (t.f === 'E' && quien) texto = `Para el ${quien.dorsal}`;
    if (t.f === 'A') texto = !dentro(t.fin) ? 'Ataque fuera' : Math.abs(t.fin.x - RED) < 0.8 ? 'Al bloqueo o a la red' : `${texto} a ${zona(t.fin, rival(t.eq))}${subzona(t.fin, rival(t.eq))}`;
    if ('RDF'.includes(t.f)) {
      const v = valorar([...toques, ...(previo ? [previo] : []), t], null, partido.criterio).at(-1);
      texto += v === '/' ? '  se pasa  /' : `  ${zona(t.fin, t.eq)}${subzona(t.fin, t.eq)}  ${v}`;
      clase = claseValor(v);
    }
    if (globo.textContent !== texto) globo.textContent = texto;
    globo.className = `globo ${clase}`;
    globo.hidden = false;
    aro.hidden = !quien;
    if (quien) {
      const c = aPantalla(quien.p);
      const lado = 132 * medida.m.a;
      aro.style.width = aro.style.height = `${lado}px`;
      aro.style.transform = `translate3d(${c.x - lado / 2}px, ${c.y - lado / 2}px, 0)`;
    }
  }

  function anadir(ini, fin, hora, horaFin = fin.t) {
    if (distancia(ini, fin) < 0.6) return false;
    const r = leer(ini, fin, hora);
    if (r.error) {
      aviso(r.error === 'saque' ? `Saca ${partido.equipos[estado.saca].nombre}: empieza el trazo en su campo` : `El balón está en el campo de ${partido.equipos[r.eq].nombre}`, 'mal');
      return false;
    }
    const t = r.toque;
    t.horaFin = horaFin;
    origenSaque = null;
    if (t.f === 'S' && saqueElegido) t.tempo = saqueElegido;
    if (t.f === 'E' && ajustes.central) t.llamada = toques.at(-1).llamada || 'KE';
    toques = [...toques, ...(r.previo ? [r.previo] : []), t];
    if (ajustes.vibrar) navigator.vibrate?.(12);
    guardar();
    pintarPista();
    pintarJugada();
    return true;
  }

  const ahora = (e) => Date.now() - Math.max(0, performance.now() - e.timeStamp);
  const cortador = crearCortador({
    pausa: ajustes.pausa,
    alCortar(ini, fin) {
      if (!trazo) return;
      if (anadir(ini, fin, ini.t)) trazo.cortes++;
      trazo.ini = fin;
      limpiarVivo();
    }
  });

  function soltarTrazo(p) {
    const { ini, cortes, movido } = trazo;
    const continuo = ajustes.trazo === 'arrastrar';
    cortador.parar();
    trazo = null;
    limpiarVivo();
    if (!movido) return ajustes.trazo === 'clics' ? clicar(p) : tocar(p);
    soltarClic();
    const nuevo = anadir(ini, p, ini.t);
    if (nuevo || cortes) cerrarSiToca(continuo);
  }

  function cerrarSiToca(continuo = false) {
    const ultimo = toques.at(-1);
    const fuera = 'SA'.includes(ultimo.f) && !dentro(ultimo.fin, 0.35);
    // arrastrando sin soltar, levantar el dedo acaba el punto salvo que toque apuntar al central
    if (continuo ? !(ajustes.central && esperaCentral(toques)) : ajustes.finAutomatico && fuera) { finalizar(); return true; }
    return false;
  }

  // Con clics cada acción sale de donde está el balón. Si se puede apuntar al central,
  // el clic espera un momento por si es el primero de un doble clic
  const ESPERA_DOBLE = 300;
  let clic = null;
  function clicar(p) {
    if (!toques.length) return clicarSaque(p);
    const anterior = clic;
    if (anterior && distancia(anterior.p, p) < 1.2) {
      quitarClic();
      return apuntarCentral(anterior.p);
    }
    if (soltarClic()) return;
    if (!ajustes.central || !llamadaEn(toques, p)) return anotarClic(p);
    clic = { p, espera: setTimeout(soltarClic, ESPERA_DOBLE) };
    dibujarFlecha(origenClic(), p);
  }
  // El saque son dos toques: de dónde sale y dónde se recibe. Volver a tocar el campo que saca corrige el primero
  function clicarSaque(p) {
    if (ladoDe(p) === estado.saca) {
      origenSaque = p;
      if (ajustes.vibrar) navigator.vibrate?.(12);
      pintarPista();
      return pintarJugada();
    }
    if (!origenSaque) return aviso(`Saca ${partido.equipos[estado.saca].nombre}: toca primero desde dónde saca`, 'mal');
    if (anadir(origenSaque, p, origenSaque.t)) cerrarSiToca();
  }
  const origenClic = () => (esperaBloqueo(toques) ? toques.at(-1).ini : toques.at(-1).fin);
  function quitarClic() {
    clearTimeout(clic?.espera);
    clic = null;
    limpiarVivo();
  }
  function soltarClic() {
    if (!clic) return false;
    const { p } = clic;
    quitarClic();
    return anotarClic(p);
  }
  // La flecha de un clic empieza en el anterior, así que su segundo es el de ese clic
  const anotarClic = (p) => anadir(origenClic(), p, toques.at(-1).horaFin || p.t) && cerrarSiToca();

  let toqueAnterior = 0;
  function tocar(p) {
    if (!ajustes.central || !llamadaEn(toques, p)) return;
    const t = Date.now();
    if (ajustes.dobleClic && t - toqueAnterior > 420) { toqueAnterior = t; return; }
    toqueAnterior = 0;
    apuntarCentral(p);
  }
  function apuntarCentral(p) {
    const llamada = llamadaEn(toques, p);
    const ultimo = toques.at(-1);
    const vacia = ultimo.f === 'E' ? 'KE' : undefined;
    cambiarUltimo({ llamada: ultimo.llamada === llamada ? vacia : llamada });
    if (ajustes.vibrar) navigator.vibrate?.(20);
  }

  const segundos = new Map();
  svg.addEventListener('pointerdown', (e) => {
    if (moviendo || estado.setTerminado || (e.pointerType === 'mouse' && e.button)) return;
    if (!trazo) medir();
    const p = { ...enPunto(e), t: ahora(e) };
    if (trazo) { segundos.set(e.pointerId, p); return; }
    if (ajustando) {
      const sitio = situar(partido, estado, [], faseAjuste);
      const j = cercano([...sitio.L, ...sitio.V].filter((x) => faseAjuste || !(x.eq === estado.saca && x.pos === 1)), p);
      if (distancia(j.p, p) < 1) moviendo = { id: e.pointerId, j };
    } else {
      trazo = { id: e.pointerId, ini: p, cortes: 0, movido: false, rotulo: 0 };
      if (ajustes.trazo === 'arrastrar') cortador.empezar(p);
    }
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (moviendo?.id === e.pointerId) return moverFicha(enPunto(e));
    if (trazo?.id !== e.pointerId) return;
    const p = { ...enPunto(e), t: ahora(e) };
    if (!trazo.movido && distancia(trazo.ini, p) < 0.6) return;
    trazo.movido = true;
    if (ajustes.trazo === 'arrastrar') {
      const pasos = e.getCoalescedEvents?.() || [];
      (pasos.length ? pasos : [e]).forEach((x) => cortador.mover({ ...enPunto(x), t: ahora(x) }));
    }
    const previsto = e.getPredictedEvents?.()[0];
    dibujarFlecha(trazo.ini, previsto ? enPunto(previsto) : p);
    if (e.timeStamp - trazo.rotulo > 45) { trazo.rotulo = e.timeStamp; rotular(trazo.ini, p); }
  });
  svg.addEventListener('pointerup', (e) => {
    if (segundos.has(e.pointerId)) {
      const p = segundos.get(e.pointerId);
      segundos.delete(e.pointerId);
      return tocar(p);
    }
    if (moviendo?.id === e.pointerId) { moviendo = null; guardar(); }
    if (trazo?.id === e.pointerId) soltarTrazo({ ...enPunto(e), t: ahora(e) });
  });
  svg.addEventListener('pointercancel', (e) => {
    segundos.delete(e.pointerId);
    if (moviendo?.id === e.pointerId) moviendo = null;
    if (trazo?.id !== e.pointerId) return;
    cortador.parar();
    trazo = null;
    limpiarVivo();
  });

  // ---------- formación propia ----------
  const claveFormacion = (eq) => `${faseAjuste || (eq === estado.saca ? 'defensa' : 'recepcion')}-${posicionColocador(estado.campo[eq])}`;
  function moverFicha(p) {
    const { eq, pos } = moviendo.j;
    const q = aEquipo(p, eq);
    const limite = (v, max) => Math.max(0.3, Math.min(max, v));
    const propia = (partido.formaciones[eq][claveFormacion(eq)] ||= {});
    propia[pos] = { u: limite(q.u, 8.7), d: limite(q.d, 8.9) };
    pintarFichas();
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
    saqueElegido = origenSaque = null;
    estado = calcularEstado(partido);
    guardar();
    pintar();
    if (estado.setTerminado && ajustes.vibrar) navigator.vibrate?.([40, 60, 40]);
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
    const fuera = partido.equipos[eq].jugadores.filter((j) => !enCampo.includes(j.dorsal) && j.rol !== 'Líbero' && ![estado.campo[eq].libero, estado.campo[eq].liberoSaque].includes(j.dorsal)).map((j) => j.dorsal);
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

  // Corrige la rotación al momento, incluso con la jugada a medias. No cuenta como cambio
  function hojaRotacion(eq) {
    let elegido = null;
    const { color, nombre } = partido.equipos[eq];
    const dorsalHtml = (d) => `<b class="dorsal" style="background:${color};color:${tinta(color)}">${d}</b>`;
    const ordenar = (jugadores, colocador = estado.campo[eq].colocador) => {
      const ultimo = partido.eventos.at(-1);
      const nuevo = { t: 'orden', eq, jugadores, colocador: jugadores.includes(colocador) ? colocador : jugadores[0], hora: Date.now() };
      if (ultimo.t === 'orden' && ultimo.eq === eq) partido.eventos.splice(-1, 1, nuevo);
      else partido.eventos.push(nuevo);
      refrescar();
    };
    const refrescar = () => {
      estado = calcularEstado(partido);
      guardar();
      pintar();
    };
    const puesto = (d) => (d === estado.campo[eq].colocador ? 'Colocador' : rolDe(partido, eq, d, estado.roles[eq]));
    const ponerPuesto = (dorsal, rol) => {
      const { jugadores, colocador } = estado.campo[eq];
      if (dorsal === colocador && !jugadores.some((d) => d !== dorsal && puesto(d) === 'Colocador')) {
        return aviso('Elige primero al nuevo colocador: su puesto pasa a este');
      }
      partido.eventos.push({ t: 'puesto', eq, dorsal, rol, hora: Date.now() });
      refrescar();
    };
    const pintarHoja = (h) => {
      const { jugadores, libero, liberoSaque } = estado.campo[eq];
      const fuera = partido.equipos[eq].jugadores.filter((j) => !jugadores.includes(j.dorsal) && j.rol !== 'Líbero' && ![libero, liberoSaque].includes(j.dorsal));
      h.cuerpo.innerHTML = `<p class="ayuda">${elegido == null ? 'Toca un jugador para cambiar su puesto o para intercambiarlo con otro.' : `Elige el puesto del ${jugadores[elegido]} o toca con quién cambia de sitio.`}</p>
        <div class="rotacion"><div class="rejilla">${[4, 3, 2, 5, 6, 1].map((pos) => {
          const d = jugadores[pos - 1];
          return `<button class="casilla ${elegido === pos - 1 ? 'si' : ''}" data-a="pos" data-v="${pos - 1}"><small>P${pos}${pos === 1 && estado.saca === eq ? ' saca' : ''}</small>${dorsalHtml(d)}<span>${esc(nombreCorto(jugadorDe(partido, eq, d)))}</span><small>${puesto(d) || '&nbsp;'}</small></button>`;
        }).join('')}</div>
        <div class="acciones columna"><button class="boton" data-a="girar" data-v="1">${icono('girar')} Rotar</button><button class="boton" data-a="girar" data-v="-1">${icono('girarIzq')} Rotar atrás</button>
          <button class="boton" data-a="mover" ${toques.length ? 'disabled' : ''}>${icono('mover')} Mover en la pista</button></div></div>
        ${elegido == null ? '' : `<div class="campo"><span>Puesto del ${jugadores[elegido]} desde ahora</span><div class="segmentos">${ROLES_JUGADOR.filter((r) => r !== 'Líbero').map((r) => `<button data-a="puesto" data-v="${r}" class="${puesto(jugadores[elegido]) === r ? 'si' : ''}">${r}</button>`).join('')}</div></div>`}
        ${fuera.length ? `<div class="campo"><span>Banquillo. Corrige la alineación, no cuenta como cambio</span><div class="chips">${fuera.map((j) => chipJugador(eq, j.dorsal, elegido == null ? 'usado' : '')).join('')}</div></div>` : ''}`;
    };
    abrirHoja({
      titulo: `Rotación de ${nombre}`,
      pie: '<button class="boton principal" data-cerrar>Listo</button>',
      alMontar(h) {
        pintarHoja(h);
        alTocar(h.cuerpo, (a, { v }) => {
          const { jugadores } = estado.campo[eq];
          const lista = [...jugadores];
          if (a === 'mover') { h.cerrar(); return acciones.ajustar(); }
          if (a === 'pos' && elegido == null) elegido = Number(v);
          else if (a === 'pos') {
            [lista[elegido], lista[v]] = [lista[v], lista[elegido]];
            if (elegido !== Number(v)) ordenar(lista);
            elegido = null;
          } else if (a === 'girar') {
            ordenar(v > 0 ? [...lista.slice(1), lista[0]] : [lista[5], ...lista.slice(0, 5)]);
            elegido = null;
          } else if (a === 'puesto') {
            if (puesto(lista[elegido]) !== v) ponerPuesto(lista[elegido], v);
          } else if (a === 'elegir') {
            if (elegido == null) return aviso('Toca antes a quién sustituye');
            const sale = lista[elegido];
            lista[elegido] = Number(v);
            ordenar(lista, sale === estado.campo[eq].colocador ? Number(v) : undefined);
            elegido = null;
          }
          pintarHoja(h);
        });
      }
    });
  }

  function hojaOpciones() {
    const fila = (eq) => {
      const liberos = posiblesLiberos(partido, eq, estado.campo[eq].jugadores);
      return `<section><h3><i class="punto-color" style="background:${partido.equipos[eq].color}"></i>${esc(partido.equipos[eq].nombre)}</h3>
        <div class="acciones"><button class="boton" data-a="rotar" data-eq="${eq}" data-s="-1">${icono('girarIzq')} Rotar atrás</button><button class="boton" data-a="rotar" data-eq="${eq}" data-s="1">${icono('girar')} Rotar</button>
        <button class="boton" data-a="saque" data-eq="${eq}" ${estado.saca === eq ? 'disabled' : ''}>${icono('balon')} Darle el saque</button></div>
        ${liberos.length ? [['recepcion', 'Líbero al recibir', 'libero'], ['saque', 'Líbero al sacar', 'liberoSaque']].map(([c, texto, campo]) => `<div class="chips"><small>${texto}</small>${liberos.map((j) => `<button class="chip ${estado.campo[eq][campo] === j.dorsal ? 'si' : ''}" data-a="libero" data-eq="${eq}" data-c="${c}" data-v="${j.dorsal}"><b>${j.dorsal}</b> ${esc(nombreCorto(j))}</button>`).join('')}<button class="chip ${estado.campo[eq][campo] ? '' : 'si'}" data-a="libero" data-eq="${eq}" data-c="${c}" data-v="0">Ninguno</button></div>`).join('') : ''}</section>`;
    };
    abrirHoja({
      titulo: 'Opciones del partido', ancha: true,
      html: `<div class="acciones">
          <button class="boton" data-a="informe">${icono('informe')} Informe e historial</button>
          <button class="boton" data-a="exportar">${icono('enviar')} Exportar .dvw</button>
          <button class="boton" data-a="directo">${icono('directo')} Directo para el entrenador</button>
          <button class="boton" data-a="ajustes">${icono('opciones')} Ajustes de la app</button>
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
    directo: () => hojaDirecto(partido),
    ajustes: () => ir('ajustes', { id }),
    cambio({ eq }) { if (toques.length) aviso('Finaliza antes el punto', 'mal'); else hojaCambio(eq); },
    tiempo: ({ eq }) => evento({ t: 'tiempo', eq }),
    rotar: ({ eq, s }) => evento({ t: 'rotar', eq, sentido: Number(s) }),
    saque: ({ eq }) => evento({ t: 'saque', eq }),
    libero: ({ eq, v, c }) => evento({ t: 'libero', eq, dorsal: Number(v) || null, cuando: c }),
    girarVista() {
      partido.vista = { girada: !partido.vista?.girada };
      guardar();
      pintar();
    },
    ajustar() { ajustando = true; origenSaque = null; faseAjuste = null; pintar(); },
    faseAjuste({ v }) { faseAjuste = v || null; pintar(); },
    rotacion({ eq }) { if (!ajustando) hojaRotacion(eq); },
    finAjuste() { ajustando = false; pintar(); },
    restablecer() {
      ['L', 'V'].forEach((eq) => delete partido.formaciones[eq][claveFormacion(eq)]);
      guardar();
      pintar();
    },
    siguienteSet: () => ir('alineacion', { id }),
    finalizar,
    async deshacer() {
      if (origenSaque) {
        origenSaque = null;
        pintarPista();
        return pintarJugada();
      }
      if (toques.length) {
        toques = quitarUltimo(toques);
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
    valor({ v }) { toques = corregirValor(toques, toques.length - 1, v); cambiarUltimo({}); },
    tipoSaque({ v }) { saqueElegido = v; pintarJugada(); },
    tempo: ({ v }) => cambiarUltimo(recombinar(v)),
    golpe: ({ v }) => cambiarUltimo({ golpe: v }),
    free: () => cambiarUltimo({ f: 'F', comb: undefined, golpe: undefined, tempo: 'H' })
  };

  pintar();
  alAbrirPartido(partido);
  const quitarOyente = alCambiarDirecto(pintarDirecto);
  alTocar(app, (a, d) => { if (!soltarClic()) acciones[a]?.(d); });
  return { volver: () => (ajustando ? acciones.finAjuste() : ir('inicio')), salir() { quitarClic(); quitarOyente(); } };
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
