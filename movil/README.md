# VolleyStats playa para móvil y tablet

Web instalable, solo táctil, para anotar y consultar partidos de vóley playa. Funciona sin conexión una vez instalada.

Usa el código de `../pc/src` sin modificarlo: base de datos, estadísticas, informe, jugadores y nuevo partido. Los alias de `vite.config.mjs` cambian Electron y Node por los sustitutos de `src/plataforma/`. Un cambio en esas partes del PC llega aquí al volver a construir.

```
npm ci
npm run dev        # desarrollo
npm test           # lógica del partido y copias
npm run build      # genera dist/, lo que se publica
npm run red-local  # construye y sirve en la red de casa, puerto 5190
```

`dist/` se publica tal cual en cualquier web con HTTPS. Por `http` en la red local se puede probar, pero sin instalación ni uso sin conexión.

## Retransmisión

En el menú del partido, «Retransmisión» lo vincula con un marcador de [MarcadorVoley](https://github.com/DarioErades/MarcadorVoley), que sigue solo los puntos, los sets y el saque. La dirección, el código y el vínculo (12 horas) se quedan en el dispositivo.

## Datos

- Los partidos se guardan en el propio dispositivo (IndexedDB). Al borrar los datos del navegador se pierden: conviene guardar una copia desde Ajustes.
- «Traer» (en Ajustes) lee el `.db` del PC y añade los que faltan, sin tocar los que ya están.
- En el PC, restaurar una copia **sustituye** sus partidos.
- Un vídeo del dispositivo hay que elegirlo otra vez al reabrir la app.

Solo en el PC: clips, descarga de YouTube y detección de silbatos. No incluye pista.
