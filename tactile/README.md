# Tactile Stats

Aplicación para tablets Android que lleva la estadística completa de los dos equipos dibujando la jugada con el dedo. Al terminar, el partido se exporta a un archivo `.dvw` de Data Volley, que también se importa en [VolleyStats PC](../pc/README.md).

Es una aplicación independiente de [VolleyStats Tablet](../tablet/README.md): se instala a su lado y no comparte datos.

## Cómo se anota un punto

Cada trazo es un toque de balón. En **Ajustes → Anotar** se elige cómo se separan: levantando el dedo en cada toque, o sin levantarlo en toda la jugada, donde cuenta como toque cada cambio de dirección o parada. El tercer modo es con clics: el saque son dos toques, de dónde sale y dónde se recibe, y después cada acción es un clic donde va el balón (tras un ataque al bloqueo, uno donde se apoya y otro a donde va ese apoyo), con doble clic para la llamada del central.

1. **Saque**: desde el fondo hasta quien recibe. El receptor es el jugador más cercano al final del trazo.
2. **Recepción**: hasta donde va el balón. El símbolo sale de la zona en la que cae: `#`, `+`, `!`, `-`, o `/` si se pasa de campo. El equipo se coloca solo en posición de ataque.
3. **Central**: un toque sin arrastrar, antes del ataque, dice a qué entra: `K1` corta delante, `K2` corta atrás o `K7` alma. Sin tocar nada queda `KE`, no entra. Se puede cambiar a doble clic o quitar.
4. **Colocación**: hasta quien ataca.
5. **Ataque**: hasta donde cae el balón. Si acaba en la red es un ataque al bloqueo: al finalizar el punto se apunta bloqueo `#` y ataque `/`. Si se sigue jugando es un rejuego y el balón vuelve a donde se atacó, para que defienda el mismo equipo (bloqueo `!` y ataque `!`). El rebote también se puede dibujar empezando el trazo en la red.
6. **Defensa**, y vuelta a empezar.

**Finalizar punto** propone el ganador según dónde cayó el último balón y enseña todas las acciones con sus símbolos para corregirlas. Marcador, saque y rotaciones se calculan solos, y corregir un punto antiguo desde el historial los recoloca. Tocando el marcador de un equipo se le suma el punto sin repasar: con la jugada a medias la cierra a su favor, y sin jugada es un punto suelto.

## Símbolos automáticos

La recepción y la defensa se valoran por la zona y subzona donde cae el balón:

| Símbolo | Zonas |
| :-----: | :---- |
| `#` | 3B |
| `+` | 3C 3D 3A 2D 2C |
| `!` | 4A 4B 2B 2A |
| `-` | 4C 4D y las zonas 7 8 9 5 6 1 |
| `/` | Pasa al otro campo |

| Recepción | Saque |     | Defensa | Ataque |
| :-------: | :---: | :-: | :-----: | :----: |
|  `#` `+`  |  `-`  |     | `#` `+` `!` | `-` |
|    `!`    |  `!`  |     | `-` `/` |  `+`   |
|    `-`    |  `+`  |     |   `=`   |  `#`   |
|    `/`    |  `/`  |     | bloqueo `#` / `=` | `/` / `#` |
|    `=`    |  `#`  |     | cobertura tras bloqueo | `!` |

Tras una recepción o defensa `-` el ataque se apunta como bola alta. El tipo de saque se puede elegir antes de sacar.

Todo se cambia en **Ajustes → Valoraciones**, y vale también para los partidos sin terminar.

Lo que se cambia a mano manda siempre sobre lo automático.

## Rotaciones

`www/js/formaciones.js` tiene las seis recepciones del 5-1 para los dos órdenes habituales (receptor o central al lado del colocador) y los tests comprueban que ninguna comete falta de posición. El líbero entra por el central zaguero, salvo cuando ese central saca. Se pueden poner dos: uno para los puntos que empiezan recibiendo y otro para los que empiezan sacando. Tocando el nombre del equipo en el marcador se intercambian jugadores, se rota o se cambia el puesto de uno (de opuesto a central, por ejemplo) al momento, incluso a mitad de jugada. Ahí mismo se elige en qué posición está el colocador (los demás giran con él), quién coloca y se monta el 5-1 con los puestos de cada uno. En **Cambio** hay un doble cambio que propone colocador y opuesto por los del banquillo. **Mover en la pista** guarda para todo el partido la colocación de cada rotación: al empezar el punto, en ataque y en defensa.

## Equipos

Bastan los dorsales: el nombre del equipo, los nombres y los puestos son opcionales. Sin puestos, en la alineación se elige quién coloca. Se importan de un `.dvw`, de los archivos de VolleyStats (plantilla, partido o copia de la tablet), de una copia de Tactile Stats o de una lista de texto o CSV con un jugador por línea: `dorsal;nombre;apellidos;puesto`.

## Tiempo

El reloj empieza en `00:00:00` con el primer saque. Cada acción guarda el momento en que empieza su flecha (con clics, el del clic anterior) y se le puede restar un segundo desde Ajustes, y en el `.dvw` va como hora (`hh.mm.ss`) y en segundos.

## Temas

En **Ajustes → Temas** hay nueve temas listos y se pueden cambiar los colores de la pista y de la app, la textura del suelo, la forma y el tamaño de los jugadores y el grosor de las flechas. Lo retocado se guarda como «Mi tema». Los temas están en `www/js/tema.js`.

## Desarrollo

```bash
npm run serve:tactile    # http://localhost:5190, en vista de tablet
npm run test:tactile
```

Requisitos para compilar en local: Node.js 22, JDK 21 y Android Studio.

```bash
cd tactile
npm install
npm run android:sync
npm run android:open
```

## APK en GitHub

[`tactile.yml`](../.github/workflows/tactile.yml) compila la APK en cada PR que toca `tactile/`, en `main` y a mano; queda en los artefactos de la ejecución. Una etiqueta `tactile-v*` la publica además en Releases, sin tocar las versiones de VolleyStats.

Las APK van firmadas con `android/app/pruebas.keystore`, una clave pública solo para pruebas que permite instalar una encima de otra sin perder los partidos.
