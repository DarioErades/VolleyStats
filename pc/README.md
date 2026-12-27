# VolleyStats PC

Aplicación de escritorio multiplataforma para scouting, análisis táctico, vídeo e informes de voleibol (**pista** y **playa**), construida con **Electron**, **Vite** y **SQLite (`sql.js`)**.

---

## Funcionalidades principales

### Dos modalidades en una misma app
- **Voleibol pista (6v6)**: gestión de equipos y plantillas, rotaciones y líberos (activo / defensa / recepción), scouting en modo simple, modo completo o entrada rápida por códigos estilo DataVolley para ambos equipos, y panel configurable por módulos arrastrables.
- **Vóley playa (2v2)**: registro rápido de acciones con teclado, complejos K1/K2, FBSO, modo simple o avanzado e historial por jugador.

### Vídeo y generador de clips
- Reproducción de vídeo **local** (streaming por protocolo `local-video://`) y **YouTube** (reproductor embebido o descarga local cacheada con `yt-dlp`).
- Atajos de teclado configurables, avance/retroceso rápido, cámara lenta, aceleración momentánea y detección de silbatos.
- **Inicio del partido**: eliges qué minuto del vídeo es el `00:00:00` y las acciones se muestran en minuto de partido (Vídeo > Inicio del partido). Si cambias de vídeo, las acciones se pueden mover con el nuevo inicio.
- Generador de vídeos y *highlights* con `ffmpeg`: filtrado por jugador, complejo, acción o resultado, portada opcional, tarjeta de jugadas y **marcador gráfico personalizable** superpuesto.

### Informes, estadísticas y sincronización
- Gráficas interactivas con **Chart.js**: rendimiento por rotación, distribución del colocador, side-out / break-point, evolución del marcador y tiempos muertos, voto por jugador y tiempo de juego.
- Exportación a **PDF** con selección de secciones.
- Explorador de partidos con carpetas y arrastrar/soltar.
- Sincronización bidireccional con [**VolleyStats Nube**](../servidor-nube/README.md) e importación/exportación JSON compatible con [**VolleyStats Tablet**](../tablet/README.md).

### Retransmisión
- En **Ajustes** del partido, en pista y en playa, se vincula con un marcador de [MarcadorVoley](https://github.com/DarioErades/MarcadorVoley) y la emisión sigue sola el resultado. En playa los tiempos muertos se siguen poniendo a mano en el marcador.
- **Historial como lista de códigos**: en **Ajustes → Scouting** se elige si el historial de pista sale por puntos o como la lista de códigos de Data Volley (`*` nosotros, `a` rival, `*p01:00` punto y marcador, set a la derecha).
- El vínculo dura 12 horas y es solo de este ordenador. El código se guarda cifrado y las peticiones salen del proceso principal.

---

## Stack técnico

- **Shell**: Electron 43 (`contextIsolation: true`, comunicación IPC vía `preload.js`)
- **Build y empaquetado**: Vite 5 + Electron Forge (Squirrel, ZIP, DEB, RPM)
- **Persistencia local**: SQLite mediante `sql.js` (WASM sin dependencias nativas) en `%APPDATA%/volleystats`
- **Visualización y vídeo**: Chart.js 4, `ffmpeg-static` y `yt-dlp`

---

## Desarrollo y compilación

```bash
cd pc
npm install

# Arrancar en modo desarrollo
npm start

# Ejecutar tests unitarios
npm test

# Comprobar sintaxis de todo el monorepo
npm run lint

# Empaquetar y generar instaladores (carpeta pc/out/make/)
npm run make
```

---

## Estructura de `pc/`

```text
pc/
├── index.html                  # Punto de entrada del renderer
├── forge.config.js             # Configuración de Electron Forge y makers
├── vite.*.config.mjs           # Configuraciones Vite (main, preload, renderer)
├── src/
│   ├── main.js                 # Proceso principal, protocolo local-video y ventana
│   ├── preload.js              # API segura expuesta al renderer
│   ├── database.js             # Esquemas y migraciones SQLite (playa y pista)
│   ├── ipc-handlers.js         # Manejadores IPC de vóley playa y vídeo
│   ├── ipc-handlers-pista.js   # Manejadores IPC de voleibol pista y vídeo
│   ├── nube.js                 # Cliente de sincronización con VolleyStats Nube
│   ├── retransmision.js        # Peticiones al marcador de la emisión y código cifrado
│   ├── pages/                  # Vistas de playa y subcarpeta pista/
│   ├── styles/                 # Hojas de estilo y temas claro/oscuro
│   ├── utils/                  # Motores de cálculo, códigos, marcador, PDF y vídeo
│   └── assets/                 # Logos, iconos e imágenes
└── test/                       # Tests unitarios (node:test)
```
