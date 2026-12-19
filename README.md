# VolleyStats

Plataforma completa de scouting, vídeo y estadísticas de voleibol (pista y playa) compuesta por una aplicación de escritorio, una aplicación de tablet Android para pista en vivo y un servidor en la nube con portal web de estadísticas.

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

## Estructura del repositorio

```text
VolleyStats/
├── pc/                  # App de escritorio (Electron + Vite)
├── tablet/              # App Android (Capacitor) y servidor OTA
├── servidor-nube/       # Backend de sincronización y web de estadísticas
├── scripts/
│   └── lint.mjs         # Comprobación de sintaxis de todo el monorepo
├── .github/workflows/   # CI (lint, tests) y releases automáticos de Windows
└── package.json         # Scripts globales del monorepo
```

---

## Integración continua y releases

El flujo [`.github/workflows/build.yml`](.github/workflows/build.yml) ejecuta `npm run lint` y `npm test` (escritorio + nube) y, al publicar una etiqueta `v*`, compila los instaladores de Windows (`VolleyStats-Setup.exe` y `.zip` portable) y crea la release en GitHub.

---

## Autor y licencia

Desarrollado por **Darío Erades** · Licencia [MIT](pc/package.json).
