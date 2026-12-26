<p align="center">
  <img src="pc/src/assets/logo.png" alt="VolleyStats" width="96" height="96" />
</p>

<h1 align="center">VolleyStats</h1>

<p align="center">
  Plataforma completa de scouting, vídeo y estadísticas de voleibol (pista y playa):<br/>
  aplicación de escritorio, tablet Android en vivo y servidor en la nube con portal web.
</p>

<p align="center">
  <a href="https://github.com/DarioErades/VolleyStats/actions/workflows/ci.yml">
    <img src="https://github.com/DarioErades/VolleyStats/actions/workflows/ci.yml/badge.svg" alt="CI" />
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/licencia-MIT-blue.svg" alt="Licencia MIT" />
  </a>
  <img src="https://img.shields.io/badge/Node.js-22.13%2B-339933?logo=node.js&logoColor=white" alt="Node 22.13+" />
  <img src="https://img.shields.io/badge/Electron-43-47848F?logo=electron&logoColor=white" alt="Electron 43" />
  <img src="https://img.shields.io/badge/Capacitor-7-119EFF?logo=capacitor&logoColor=white" alt="Capacitor 7" />
</p>

---

## Arquitectura del monorepo

```mermaid
flowchart LR
    PC["VolleyStats PC<br/>(Electron + Vite + SQLite)"]
    TAB["VolleyStats Tablet<br/>(Android / Capacitor)"]
    NUBE["VolleyStats Nube<br/>(API Node + SQLite)"]
    WEB["Portal Web<br/>(Estadísticas de club)"]

    PC <-->|"Sincronización / Exportación JSON"| NUBE
    TAB <-->|"Sincronización / Exportación JSON"| NUBE
    NUBE --> WEB
    PC -.->|"Módulos de cálculo compartidos"| WEB
```

| Módulo | Carpeta | Stack principal | Descripción |
| :--- | :--- | :--- | :--- |
| **Escritorio (PC)** | [`pc/`](pc/README.md) | Electron 43, Vite, sql.js, Chart.js, ffmpeg | Scouting completo de voleibol pista y playa sobre vídeo local o YouTube, generación de clips con marcador, informes PDF y sincronización nube. |
| **Tablet (Android)** | [`tablet/`](tablet/README.md) | Capacitor 7, HTML/CSS/JS, Android | Scouting en vivo a pie de pista con alineaciones, rotaciones, marcador automático, informe instantáneo, sincronización nube y actualizaciones OTA. |
| **Tactile Stats (Android)** | [`tactile/`](tactile/README.md) | Capacitor 7, HTML/CSS/JS, Android | Estadística completa de los dos equipos dibujando la jugada con el dedo, con rotaciones 5-1 y exportación a `.dvw` de Data Volley. |
| **Nube y Web** | [`servidor-nube/`](servidor-nube/README.md) | Node 22+ (`node:sqlite`), Docker, Chart.js | API de cuentas, clubes y sincronización multi-dispositivo más portal web para consultar estadísticas de temporada, jugadores y partidos. |

---

## Inicio rápido

### Requisitos

- **Node.js 22.13+** (requerido por `node:sqlite` en `servidor-nube` y compatible con `pc` y `tablet`).
- **Android Studio** (opcional, solo para compilar el APK de `tablet/`).
- **Docker** (opcional, para desplegar `servidor-nube/` o el servidor OTA de `tablet/`).

### Comandos desde la raíz

```bash
# Clonar el repositorio
git clone https://github.com/DarioErades/VolleyStats.git
cd VolleyStats

# Comprobar sintaxis JS en todo el monorepo
npm run lint

# Ejecutar los tests de escritorio y servidor nube
npm test

# Arrancar la app de escritorio (requiere `npm --prefix pc install`)
npm run start:pc

# Servir la app de tablet en el navegador (http://localhost:5180)
npm run serve:tablet

# Arrancar el servidor nube + web en local (http://localhost:3000)
npm run nube:lib
npm run start:nube
```

---

## Datos de ejemplo

La carpeta [`ejemplos/`](ejemplos/README.md) incluye archivos JSON listos para importar en **VolleyStats PC** y **VolleyStats Tablet** con datos 100 % ficticios (plantilla de 12 jugadores, un partido completo 3-1 y una temporada de 3 partidos) para probar gráficas, rotaciones, informes PDF y sincronización nube al instante.

---

## Estructura del repositorio

```text
VolleyStats/
├── pc/                  # App de escritorio (Electron + Vite)
├── tablet/              # App Android (Capacitor) y servidor OTA
├── tactile/             # Tactile Stats: estadística táctil estilo Data Volley (Capacitor)
├── servidor-nube/       # Backend de sincronización y web de estadísticas
├── ejemplos/            # Plantilla, partido y temporada ficticios para importar
├── scripts/
│   └── lint.mjs         # Comprobación de sintaxis de todo el monorepo
├── .github/
│   ├── workflows/       # CI en push/PR (ci.yml) y releases multiplataforma (build.yml)
│   └── ISSUE_TEMPLATE/  # Plantillas de issues y pull requests
├── .editorconfig        # Formato consistente en todo el monorepo
├── LICENSE              # Licencia MIT
└── package.json         # Scripts globales del monorepo
```

---

## Integración continua y releases

- [`.github/workflows/ci.yml`](.github/workflows/ci.yml): ejecuta `npm run lint`, `npm run nube:lib` y `npm test` en cada `push` a `main` y en cada Pull Request.
- [`.github/workflows/build.yml`](.github/workflows/build.yml): al publicar una etiqueta `v*`, compila y adjunta en GitHub Releases todos los instaladores: **Windows** (`.exe` y `.zip`), **Linux** (`.deb` y `.rpm`), **macOS** (`.zip`) y **Android Tablet** (`.apk`).
- [`.github/workflows/tactile.yml`](.github/workflows/tactile.yml): compila la APK de Tactile Stats; las etiquetas `tactile-v*` la publican en Releases.

---

## Autor y licencia

Desarrollado por **Darío Erades** · Distribuido bajo licencia [MIT](LICENSE).
