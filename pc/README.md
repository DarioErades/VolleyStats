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
- Generador de vídeos y *highlights* con `ffmpeg`: filtrado por jugador, complejo, acción o resultado, portada opcional, tarjeta de jugadas y **marcador gráfico personalizable** superpuesto.

### Estadísticas automáticas desde un vídeo (IA)
- **Vídeo con IA** (pista y playa): a partir de un vídeo local o de YouTube, Gemini apunta los puntos y la app reconstruye sets, marcador y estadísticas de los dos equipos.
- Cruza cada punto con quién saca el siguiente, el marcador en pantalla y las reglas del set, y marca los dudosos para revisarlos a mano.
- El resultado se guarda como un partido más, con su informe y sus clips. Necesita una clave de la API de Gemini y envía a Google los trozos de vídeo que se analizan.

### Informes, estadísticas y sincronización
- Gráficas interactivas con **Chart.js**: rendimiento por rotación, distribución del colocador, side-out / break-point, evolución del marcador y tiempos muertos, voto por jugador y tiempo de juego.
- Exportación a **PDF** con selección de secciones.
- Explorador de partidos con carpetas y arrastrar/soltar.
- Sincronización bidireccional con [**VolleyStats Nube**](../servidor-nube/README.md) e importación/exportación JSON compatible con [**VolleyStats Tablet**](../tablet/README.md).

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
│   ├── ipc-handlers-estadisticas-video.js # Estadísticas automáticas desde un vídeo
│   ├── nube.js                 # Cliente de sincronización con VolleyStats Nube
│   ├── pages/                  # Vistas de playa y subcarpeta pista/
│   ├── styles/                 # Hojas de estilo y temas claro/oscuro
│   ├── utils/                  # Motores de cálculo, códigos, marcador, PDF y vídeo
│   └── assets/                 # Logos, iconos e imágenes
└── test/                       # Tests unitarios (node:test)
```
