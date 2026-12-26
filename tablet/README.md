# VolleyStats Tablet

Aplicación para tablets Android pensada para usarla **en directo a pie de pista**: alineación y rotaciones, una fila por jugador con sus acciones (Ataque, Recepción, Defensa, Saque y Bloqueo), marcador automático, errores generales, informe en tiempo real y sincronización con la nube.

Desarrollada en HTML/CSS/JS puro sin paso de compilación (`www/`), empaquetada como APK con [Capacitor](https://capacitorjs.com).

---

## Probar en el navegador (sin Android)

```bash
cd tablet
npm run serve        # http://localhost:5180
```

Ábrela con el navegador en vista tablet (`1280×800`). Los datos se guardan en `localStorage`.

---

## Compilar para Android

Requisitos: Node.js 20+ y [Android Studio](https://developer.android.com/studio) (SDK + JDK).

```bash
cd tablet
npm install
npm run android:sync   # sincroniza www/ con el proyecto Android
npm run android:open   # abre android/ en Android Studio
```

Si regeneras la carpeta `android/` desde cero:

```bash
npm run android:add    # crea android/, fija orientación horizontal y sincroniza
```

Para regenerar los iconos y pantallas de arranque desde el logo principal (`pc/src/assets/icon.png`, requiere Python + Pillow):

```bash
python tablet/scripts/generar-iconos.py
```

---

## Flujo de uso

1. **Nuevo partido**: equipo, rival, formato (mejor de 3 o 5 sets) y plantilla (se recuerda entre partidos).
2. **Alineación**: selecciona cada posición (`P1` es el saque) e indica quién saca primero.
3. **En vivo**:
   - Una fila por cada jugador en pista y por líbero; toca fundamento y resultado.
   - El marcador, el saque y la rotación se actualizan solos al recuperar saque.
   - **Marcador**: toque corto suma un punto; pulsación larga resta uno.
   - Panel derecho para **Punto rival**, **Error rival** y **Error general del equipo**.
   - **Cambios**, rotación manual y **deshacer** ilimitado.
   - Propuesta automática de cierre de set al llegar a 25 (15 en el decisivo) con diferencia de 2.
4. **Vista de campo**: jugadores distribuidos en pista con sus acciones y columna aparte para líberos.
5. **Informe en vivo**: resumen, tabla ordenable por jugador, tiempo de juego, side-out / break-point por rotación, historial filtrable por set (con nombres o como lista de códigos de Data Volley, en `Ajustes → Historial de puntos`) y exportación a **PDF** mediante el diálogo nativo de impresión de Android (`ImprimirPlugin.java`).

---

## Sincronización y exportación

- **VolleyStats Nube** (`Ajustes → Nube`): vincula la tablet con tu cuenta y club para subir partidos y sincronizar equipos automáticamente con el escritorio y el portal web.
- **Exportar / Importar JSON**:
  - Exportación individual en el mismo formato que [**VolleyStats PC**](../pc/README.md) para importar el partido y vincularle vídeo.
  - Exportación masiva (`volleystats-tablet-bulk`) con todos los equipos y partidos.

---

## Retransmisión

En la alineación o en el menú del partido, **Retransmisión** vincula el partido con un marcador de [MarcadorVoley](https://github.com/DarioErades/MarcadorVoley). Desde ahí el marcador de la emisión sigue solo los puntos, los sets, el saque y los tiempos muertos, también al deshacer o corregir.

- La dirección y el código (panel del marcador, «App de estadísticas») se escriben una vez por tablet.
- Sin conexión se anota igual: al volver se envía el marcador del momento.
- El vínculo dura 12 horas y es solo de esta tablet: no va en el partido, en las exportaciones ni en la nube.

---

## Actualizaciones OTA (sin Google Play)

La app comprueba e instala actualizaciones contra su propio servidor (`ota-server/`). Desde **Ajustes → Actualizaciones**, el botón «Buscar actualización» descarga e instala el APK nuevo mediante `Actualizador.java` y `ActualizadorPlugin.java`.

### Firma del APK de producción

`android/app/build.gradle` firma automáticamente el `release` si encuentra `RELEASE_STORE_FILE`, `RELEASE_STORE_PASSWORD`, `RELEASE_KEY_ALIAS` y `RELEASE_KEY_PASSWORD` en `~/.gradle/gradle.properties` (fuera de Git).

### Publicar una nueva versión OTA

1. Incrementa `versionCode` y `versionName` en [`android/app/build.gradle`](android/app/build.gradle).
2. Compila el APK release:
   ```bash
   cd tablet/android
   ./gradlew assembleRelease
   ```
   El APK se genera en `android/app/build/outputs/apk/release/app-release.apk`.
3. Sube el APK y la ficha de versión al servidor OTA:
   ```bash
   curl -X PUT https://tu-servidor.com/volleystats-tablet/api/app/apk \
     -H "Authorization: Bearer $OTA_TOKEN" \
     -H "Content-Type: application/vnd.android.package-archive" \
     --data-binary @android/app/build/outputs/apk/release/app-release.apk

   curl -X PUT https://tu-servidor.com/volleystats-tablet/api/app/version \
     -H "Authorization: Bearer $OTA_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"versionCode": 4, "versionName": "1.3.1", "notas": "Novedades de la versión"}'
   ```

### Desplegar el servidor OTA

```bash
cd tablet/ota-server
cp .env.example .env   # configura OTA_TOKEN
docker compose up -d --build
```

---

## Estructura de `tablet/`

```text
tablet/
├── capacitor.config.json
├── www/
│   ├── index.html
│   ├── css/app.css
│   └── js/
│       ├── main.js          # Arranque y enrutado
│       ├── engine.js        # Alineación, rotaciones, marcador, sets y deshacer
│       ├── stats.js         # Cálculo de estadísticas y exportación JSON
│       ├── store.js         # Persistencia local
│       ├── nube.js          # Sincronización con VolleyStats Nube
│       ├── retransmision*.js    # Vínculo con el marcador de la emisión (núcleo y ui, iguales que en pc/src/utils)
│       ├── partido-marcador.js  # Convierte el partido al formato del marcador
│       ├── actualizador.js  # Puente con el plugin nativo OTA
│       ├── ui.js            # Iconos, modales y toasts
│       └── views/           # home · setup · lineup · live · report · settings
├── android/                 # Proyecto nativo Android (Capacitor + plugins Java)
├── scripts/                 # Parcheo Android y generador de iconos
└── ota-server/              # Servidor Express + Docker para actualizaciones OTA
```
