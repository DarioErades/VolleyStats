# VolleyStats Nube

Servidor de sincronización multi-dispositivo y portal web de estadísticas de **VolleyStats**, construido con Node.js nativo (**sin dependencias externas**) y SQLite integrado (`node:sqlite`).

---

## Qué incluye

- **Cuentas y clubes**: registro e inicio de sesión con tokens hasheados, gestión de clubes con código de invitación y control de roles (`admin` / `miembro`).
- **Sincronización incremental (`seq`)**: recibe y distribuye equipos y partidos desde [**VolleyStats PC**](../pc/README.md) y [**VolleyStats Tablet**](../tablet/README.md) con compresión `gzip`.
- **Normalización de equipos y jugadores**: unifica automáticamente el mismo equipo creado en distintos dispositivos, permite cambiar dorsales en histórico y detecta/fusiona jugadores duplicados.
- **Directo para el entrenador (`/directo`)**: el partido que se anota en [**Tactile Stats**](../tactile/README.md) se ve en otra tablet mientras se juega, con todas las estadísticas y filtros.
- **Portal web de estadísticas (`web/`)**:
  - Resumen de temporada y filtros por equipo, rival o competición.
  - Listado y detalle de partidos con evolución del marcador.
  - Estadísticas agregadas por jugador, comparador cara a cara y gestión de duplicados.
  - Análisis de juego: rotaciones, side-out, break-point y distribución.

---

## Directo para el entrenador

1. En la web, **Club y dispositivos → Generar código**.
2. En Tactile Stats, **Ajustes → Directo → Vincular** y se escribe ese código.
3. La tablet del entrenador escanea el QR que aparece (o entra en `/directo` y escribe el código de 8 caracteres). No necesita cuenta y solo hace falta la primera vez.

La tablet envía solo lo que cambia en cada toque y el servidor lo reparte por SSE. Sin conexión se sigue anotando y al volver se pone al día. Los filtros (set, jugador, fundamento, valoración, rotación, fase, momento, zonas, tipo de ataque...) se combinan entre sí y valen para todas las pestañas.

Quien tenga el código ve los partidos en directo del club; se cambia en **Club y dispositivos** y el anterior deja de valer al momento.

---

## Módulos compartidos con escritorio

Para garantizar que la web muestre exactamente las mismas métricas que la app de escritorio, el script [`scripts/copiar-lib.mjs`](scripts/copiar-lib.mjs) copia los módulos de cálculo desde `../pc/src/utils/` y, para el directo, los de `../tactile/www/js/` hacia `web/lib/` (carpeta generada e ignorada por Git):

```bash
cd servidor-nube
npm run web:lib
```

---

## Ejecución en local y tests

Requiere **Node.js 22.13+**.

```bash
cd servidor-nube

# Copiar módulos de estadísticas desde pc/
npm run web:lib

# Arrancar servidor API + web (http://localhost:3000)
npm start

# Ejecutar tests de integración y lógica de jugadores
npm test
```

### Variables de entorno

| Variable | Por defecto | Descripción |
| :--- | :--- | :--- |
| `PORT` | `3000` | Puerto HTTP del servidor |
| `DATOS` | `./datos` | Carpeta donde se guarda la base de datos SQLite (`nube.db`) |
| `REGISTRO_ABIERTO` | `1` | Ponlo a `0` para deshabilitar nuevos registros públicos |

---

## Despliegue con Docker

El proyecto incluye [`Dockerfile`](Dockerfile), [`docker-compose.yml`](docker-compose.yml), [`.env.example`](.env.example) y un script opcional [`desplegar.sh`](desplegar.sh) para desplegar por SSH conservando intacto el volumen `./datos`:

```bash
# Arranque local o en servidor con Docker Compose
cd servidor-nube
npm run web:lib
cp .env.example .env
docker compose up -d --build

# O despliegue remoto por SSH
VPS=usuario@tu-servidor.com bash servidor-nube/desplegar.sh
```

Si lo colocas detrás de un proxy inverso (Traefik, Caddy o Nginx) para servirlo por HTTPS, apunta el proxy al puerto `3000` del contenedor.

---

## Estructura de `servidor-nube/`

```text
servidor-nube/
├── Dockerfile
├── docker-compose.yml
├── desplegar.sh
├── scripts/
│   └── copiar-lib.mjs       # Copia módulos de cálculo desde pc/ y tactile/
├── src/
│   ├── index.js             # Servidor HTTP, rutas API y estáticos
│   ├── db.js                # Inicialización y transacciones SQLite (node:sqlite)
│   ├── auth.js              # Hashing de contraseñas, tokens y rate limiting
│   ├── directo.js           # Partidos en directo: recepción, reparto por SSE y código de acceso
│   ├── documentos.js        # Normalización de partidos y equipos (PC y Tablet)
│   └── jugadores.js         # Fusión de duplicados y cambios de dorsal
├── web/
│   ├── index.html
│   ├── css/app.css
│   ├── directo/             # Web del entrenador (filtros, vistas y conexión)
│   └── js/                  # Cliente API, gráficas y vistas (resumen, partidos, jugadores, comparar...)
└── test/                    # Tests de API y normalización de jugadores
```
