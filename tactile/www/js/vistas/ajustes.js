import * as almacen from '../almacen.js';
import { compartirCopia } from '../archivos.js';
import { MAPAS, SUBZONAS, ZONAS } from '../criterio.js';
import { alTocar, aviso, claseValor, confirmar, esc, icono } from '../ui.js';
import { aplicarTema, estilo, FORMAS, NOMBRES_APP, PARTES, TEMAS, TEXTURAS } from '../tema.js';
import { dePista } from '../geometria.js';
import { fichas, suelo, trazos, VISTA } from './dibujo.js';
import { enlace } from '../directo.js';
import { hojaDirecto } from './directo.js';
import { importarTodo } from './importar.js';

const SECCIONES = [
  ['anotar', 'Anotar', 'editar'], ['valorar', 'Valoraciones', 'informe'], ['pista', 'Pista y códigos', 'campo'],
  ['temas', 'Temas', 'tema'], ['partidos', 'Partidos nuevos', 'balon'], ['directo', 'Directo', 'directo'], ['datos', 'Datos', 'guardar']
];
const SIMBOLOS = ['#', '+', '!', '-', '/'];
const NOMBRES = { '#': 'perfecta', '+': 'positiva', '!': 'regular', '-': 'negativa', '/': 'se pasa la red' };

// Media jugada inventada para ver cómo queda el tema
const MUESTRA = {
  partido: { equipos: { L: { color: '#f4f1ea', jugadores: [] }, V: { color: '#ffc933', jugadores: [] } } },
  sitio: Object.fromEntries(['L', 'V'].map((eq) => [eq, [[1, 7.4, 6.2], [2, 7.5, 1.4], [3, 4.5, 1.4], [4, 1.5, 1.4], [5, 1.7, 6.2], [6, 4.5, 7.4]].map(([pos, u, d]) => ({
    pos, dorsal: pos * 2 + (eq === 'V' ? 5 : 1), delantero: pos > 1 && pos < 5, colocador: pos === 1, libero: pos === 5, p: dePista({ u, d }, eq)
  }))])),
  toques: [
    { eq: 'V', f: 'D', ini: dePista({ u: 1.7, d: 6.2 }, 'V'), fin: dePista({ u: 1.5, d: 1.4 }, 'V') },
    { eq: 'V', f: 'A', ini: dePista({ u: 1.5, d: 1.4 }, 'V'), fin: dePista({ u: 4.5, d: 7.4 }, 'L') }
  ]
};
const caja = `viewBox="${VISTA.x} ${VISTA.y} ${VISTA.ancho} ${VISTA.alto}"`;

let seccion = 'anotar';
let mapaDe = 'recepcion';
let brocha = '#';

const iguales = (a, b) => Object.keys(a).every((k) => a[k] === b[k]);

export default function ajustes(app, { id }, ir) {
  const a = () => almacen.ajustes();

  const opcion = (clave, titulo, opciones, ayuda = '') => `<div class="ajuste"><div><b>${titulo}</b>${ayuda ? `<small>${ayuda}</small>` : ''}</div>
    <div class="segmentos">${opciones.map(([v, t]) => `<button data-a="poner" data-clave="${clave}" data-v='${JSON.stringify(v)}' class="${a()[clave] === v ? 'si' : ''}">${t}</button>`).join('')}</div></div>`;
  const interruptor = (clave, titulo, ayuda = '') => `<label class="ajuste"><div><b>${titulo}</b>${ayuda ? `<small>${ayuda}</small>` : ''}</div>
    <input type="checkbox" class="llave" data-clave="${clave}" ${a()[clave] ? 'checked' : ''}></label>`;
  const grupo = (titulo, ...filas) => `<section class="grupo"><h2>${titulo}</h2>${filas.join('')}</section>`;

  const editorMapa = () => {
    const { criterio } = a();
    const comun = mapaDe === 'defensa' && !criterio.defensa;
    const mapa = criterio[mapaDe] || criterio.recepcion;
    const filas = ZONAS.flatMap((zonas) => SUBZONAS.map((par) => zonas.flatMap((z) => par.map((s) => z + s))));
    return `<div class="editor-mapa">
      <div class="mapa-zonas ${comun ? 'apagado' : ''}"><i class="red-mapa">Red</i>${filas.flat().map((k) => `<button data-a="celda" data-k="${k}" class="${claseValor(mapa[k])}" ${comun ? 'disabled' : ''}><small>${k}</small>${mapa[k]}</button>`).join('')}</div>
      <div class="mapa-lado">
        <div class="segmentos"><button data-a="mapaDe" data-v="recepcion" class="${mapaDe === 'recepcion' ? 'si' : ''}">Recepción</button><button data-a="mapaDe" data-v="defensa" class="${mapaDe === 'defensa' ? 'si' : ''}">Defensa</button></div>
        ${mapaDe === 'defensa' ? `<label class="interruptor"><input type="checkbox" data-comun ${comun ? 'checked' : ''}><span>Igual que la recepción</span></label>` : ''}
        ${comun ? '' : `<p class="ayuda">Elige un símbolo y toca las subzonas donde quieres ponerlo.</p>
        <div class="brochas">${SIMBOLOS.slice(0, 4).map((v) => `<button data-a="brocha" data-v="${v}" class="${claseValor(v)} ${v === brocha ? 'si' : ''}"><b>${v}</b> ${NOMBRES[v]}</button>`).join('')}</div>
        <div class="campo"><span>Partir de un nivel</span><div class="segmentos">${Object.keys(MAPAS).map((n) => `<button data-a="nivel" data-v="${n}" class="${iguales(MAPAS[n], mapa) ? 'si' : ''}">${n}</button>`).join('')}</div></div>`}
      </div></div>`;
  };

  const tabla = (clave, titulo, quien) => `<div class="ajuste alto"><div><b>${titulo}</b></div><div class="pares">${SIMBOLOS.map((v) => `<div><span>${quien} <b class="${claseValor(v)}">${v}</b></span>
    <div class="segmentos">${['#', '+', '!', '/', '-'].map((s) => `<button data-a="par" data-clave="${clave}" data-de="${v}" data-v="${s}" class="${a().criterio[clave][v] === s ? 'si' : ''}">${s}</button>`).join('')}</div></div>`).join('')}</div></div>`;

  const CONTENIDO = {
    anotar: () => [
      grupo('Trazos',
        opcion('trazo', 'Cómo se separan los toques', [['soltar', 'Soltando el dedo'], ['arrastrar', 'Solo arrastrando'], ['clics', 'Con clics']],
          a().trazo === 'soltar' ? 'Cada vez que levantas el dedo termina un toque.' : a().trazo === 'clics' ? 'En el saque tocas de dónde sale y dónde se recibe. Después basta un clic donde va el balón en cada acción. También puedes arrastrar cuando quieras.' : 'No levantas el dedo en toda la jugada: hay toque donde cambias de dirección o te paras. Al levantarlo termina el punto.'),
        a().trazo === 'arrastrar' ? opcion('pausa', 'Parada que cuenta como toque', [[150, 'Corta'], [250, 'Media'], [400, 'Larga']], 'Sirve para marcar un toque que sigue recto.') : '',
        a().trazo !== 'arrastrar' ? interruptor('finAutomatico', 'Abrir el fin del punto si un saque o un ataque cae fuera') : '',
        interruptor('vibrar', 'Vibrar al anotar cada toque')),
      grupo('Tiempo', interruptor('restarSegundo', 'Restar 1 segundo a las acciones', 'Todas menos el primer saque del partido, que sigue en 00:00:00. Se nota en pantalla y en el .dvw, también en los partidos ya hechos.')),
      grupo('Primer tiempo del central',
        interruptor('central', 'Apuntar a qué entra el central', `Antes del ataque, ${a().trazo === 'clics' ? 'doble clic' : 'un toque'} en la pista: K1 corta delante, K2 corta atrás o K7 alma, según la zona donde tocas. Si no tocas nada queda como que no ha entrado (KE).${a().trazo === 'arrastrar' ? ' Mientras falte el ataque puedes levantar el dedo sin que acabe el punto.' : ''}`),
        a().central ? interruptor('marcasCentral', 'Enseñar K1, K2 y K7 en la pista', 'Si lo quitas se apunta igual, por la zona donde tocas respecto al colocador.') : '',
        a().central && a().trazo !== 'clics' ? opcion('dobleClic', 'Se apunta con', [[false, 'Un clic'], [true, 'Doble clic']]) : '')
    ],
    valorar: () => [
      grupo('Exigencia por zona', editorMapa()),
      grupo('Lo que vale el otro toque', tabla('saque', 'Saque, según la recepción', 'Recepción'), tabla('ataque', 'Ataque, según la defensa', 'Defensa'),
        '<p class="ayuda">El punto directo es siempre # y el fallo siempre =. Los cambios valen también para los partidos sin terminar.</p>'),
      `<button class="boton" data-a="restablecerValor">${icono('girarIzq')} Volver a las valoraciones de serie</button>`
    ],
    pista: () => [
      grupo('Pista',
        opcion('rejilla', 'Zonas dibujadas', [['letras', 'Zonas y A B C D'], ['numeros', 'Solo zonas'], ['nada', 'Ninguna']], 'En recepción y defensa siempre salen los símbolos.'),
        interruptor('soloUltimos', 'Ver solo las dos últimas líneas', 'La última acción normal y la anterior muy clara. Si lo quitas se ven todas las de la jugada.'),
        interruptor('animar', 'Animar a los jugadores', 'Si lo quitas pasan a su sitio de golpe, sin deslizarse, al recibir y al rotar.'),
        interruptor('nombres', 'Nombre debajo de cada jugador')),
      grupo('Códigos', interruptor('ocultarHuecos', 'Ocultar los ~~ de los códigos', 'Solo en pantalla. El .dvw los lleva siempre porque Data Volley los necesita.'))
    ],
    temas: () => {
      const { tema, temaPropio } = a();
      const lista = [...Object.entries(TEMAS), ...(temaPropio ? [['propio', temaPropio]] : [])];
      const fila = (titulo, html) => `<div class="campo"><span>${titulo}</span>${html}</div>`;
      const elegir = (clave, opciones) => `<div class="segmentos">${opciones.map(([v, t]) => `<button data-a="retocar" data-clave="${clave}" data-v='${JSON.stringify(v)}' class="${tema[clave] === v ? 'si' : ''}">${t}</button>`).join('')}</div>`;
      const colores = (clave, muestras) => `<div class="muestras">${muestras.map((c) => `<button data-a="retocar" data-clave="${clave}" data-v='"${c}"' style="background:${c}" class="${tema[clave] === c ? 'si' : ''}" aria-label="${PARTES[clave][0]} ${c}"></button>`).join('')}
        <label class="otro ${muestras.includes(tema[clave]) ? '' : 'si'}" style="${muestras.includes(tema[clave]) ? '' : `background:${tema[clave]}`}">Otro<input type="color" data-color="${clave}" value="${tema[clave]}"></label></div>`;
      const dibujo = fichas(MUESTRA.partido, MUESTRA.sitio, { girado: false, nombres: false, forma: tema.forma, tamano: tema.tamano })
        .map((f) => `<g class="${f.clases}" transform="translate(${f.x} ${f.y})">${f.html}</g>`).join('');
      return [
        grupo('Elige un tema', `<div class="temas">${lista.map(([k, t]) => `<button data-a="tema" data-v="${k}" class="${tema.id === k ? 'si' : ''}"><svg ${caja} style="${estilo(t)}">${suelo()}<circle cx="450" cy="450" r="95" fill="#f4f1ea"/><circle cx="1350" cy="450" r="95" fill="#ffc933"/><circle cx="900" cy="250" r="60" fill="${t.balon}"/></svg><span>${t.nombre}</span></button>`).join('')}</div>`),
        grupo('A tu gusto', `<div class="taller"><div class="retoques">
            ${Object.entries(PARTES).map(([k, [titulo, muestras]]) => fila(titulo, colores(k, muestras))).join('')}
            ${fila('Fondo de la app', elegir('app', Object.entries(NOMBRES_APP)))}
            ${fila('Textura del suelo', elegir('textura', Object.entries(TEXTURAS)))}
            ${fila('Forma de los jugadores', elegir('forma', Object.entries(FORMAS)))}
            ${fila('Tamaño de los jugadores', elegir('tamano', [[0.85, 'Pequeño'], [1, 'Normal'], [1.2, 'Grande']]))}
            ${fila('Grosor de las flechas', elegir('grosor', [[0.65, 'Fino'], [1, 'Normal'], [1.5, 'Grueso']]))}
          </div><svg class="pista-muestra" ${caja}>${suelo(tema.textura)}${trazos(MUESTRA.toques, false, false)}${dibujo}</svg></div>`)
      ];
    },
    partidos: () => [grupo('Formato de los partidos nuevos',
      opcion('mejorDe', 'Al mejor de', [[3, '3 sets'], [5, '5 sets']]),
      opcion('puntosSet', 'Puntos por set', [[15, '15'], [21, '21'], [25, '25']]),
      opcion('puntosUltimo', 'Puntos del último set', [[15, '15'], [25, '25']]))],
    directo: () => [grupo('Directo para el entrenador',
      `<div class="ajuste"><div><b>${enlace() ? `Vinculada a ${esc(enlace().club)}` : 'Estadísticas en la tablet del entrenador'}</b><small>${enlace() ? 'El entrenador ve el partido mientras lo anotas.' : 'Ve el partido en una web mientras lo anotas, y lo filtra todo.'}</small></div><button class="boton ${enlace() ? '' : 'principal'}" data-a="directo">${icono('directo')} ${enlace() ? 'Código y opciones' : 'Vincular'}</button></div>`)],
    datos: () => [grupo('Copia de seguridad',
      `<div class="ajuste"><div><b>Guardar todo</b><small>Partidos, equipos y formaciones en un archivo.</small></div><button class="boton" data-a="copia">${icono('enviar')} Guardar copia</button></div>`,
      `<div class="ajuste"><div><b>Importar</b><small>Una copia, un .dvw, un archivo de VolleyStats o una lista de dorsales.</small></div><button class="boton" data-a="importar">${icono('abrir')} Elegir archivo</button></div>`),
    grupo('Ajustes', `<div class="ajuste"><div><b>Dejar todos los ajustes de serie</b><small>No borra partidos ni equipos.</small></div><button class="boton" data-a="restablecer">${icono('girarIzq')} Restablecer</button></div>`)]
  };

  const pintar = () => {
    aplicarTema(a().tema);
    const altura = app.querySelector('main')?.scrollTop || 0;
    app.innerHTML = `<header class="barra">
        <button class="boton cuadrado" data-a="volver" aria-label="Volver">${icono('atras')}</button><h1>Ajustes</h1></header>
      <div class="ajustes"><nav>${SECCIONES.map(([k, t, i]) => `<button data-a="seccion" data-v="${k}" class="${k === seccion ? 'si' : ''}">${icono(i)} ${t}</button>`).join('')}</nav>
      <main>${CONTENIDO[seccion]().join('')}</main></div>`;
    app.querySelector('main').scrollTop = altura;
  };

  const mapaCon = (cambios) => almacen.guardarCriterio({ [mapaDe]: { ...(a().criterio[mapaDe] || a().criterio.recepcion), ...cambios } });

  // Al retocar un tema se guarda aparte como «Mi tema», y los de serie no cambian
  const retocar = (clave, valor) => {
    const tema = { ...a().tema, [clave]: valor, id: 'propio', nombre: 'Mi tema' };
    return almacen.guardarAjustes({ tema, temaPropio: { ...tema } });
  };

  app.onchange = ({ target }) => {
    if (target.dataset.color) retocar(target.dataset.color, target.value);
    if (target.dataset.clave) almacen.guardarAjustes({ [target.dataset.clave]: target.checked });
    if ('comun' in target.dataset) almacen.guardarCriterio({ defensa: target.checked ? null : { ...a().criterio.recepcion } });
    pintar();
  };

  const acciones = {
    seccion({ v }) { seccion = v; app.querySelector('main').scrollTop = 0; },
    poner: ({ clave, v }) => almacen.guardarAjustes({ [clave]: JSON.parse(v) }),
    tema: ({ v }) => almacen.guardarAjustes({ tema: v === 'propio' ? { ...a().temaPropio } : { id: v, ...TEMAS[v] } }),
    retocar: ({ clave, v }) => retocar(clave, JSON.parse(v)),
    mapaDe({ v }) { mapaDe = v; },
    brocha({ v }) { brocha = v; },
    celda: ({ k }) => mapaCon({ [k]: brocha }),
    nivel: ({ v }) => mapaCon(MAPAS[v]),
    par: ({ clave, de, v }) => almacen.guardarCriterio({ [clave]: { ...a().criterio[clave], [de]: v } }),
    async restablecerValor() {
      if (await confirmar({ titulo: 'Valoraciones de serie', texto: 'Se pierden los cambios que hayas hecho en las exigencias.', si: 'Restablecer' })) await almacen.restablecerCriterio();
    },
    async restablecer() {
      if (await confirmar({ titulo: 'Ajustes de serie', texto: 'Todos los ajustes vuelven a su valor inicial, también las exigencias.', si: 'Restablecer' })) await almacen.restablecerAjustes();
    },
    copia: () => compartirCopia(almacen.partidos(), almacen.equipos()).catch(() => aviso('No se ha podido guardar la copia', 'mal')),
    importar: importarTodo,
    directo: () => hojaDirecto(id ? almacen.partido(id) : null)
  };
  const volver = () => (id ? ir('pista', { id }) : ir('inicio'));
  pintar();
  alTocar(app, async (accion, d) => {
    if (accion === 'volver') return volver();
    const hecho = acciones[accion]?.(d);
    pintar();
    await hecho;
    if (app.classList.contains('vista-ajustes')) pintar();
  });
  return { volver, salir: () => { app.onchange = null; } };
}
