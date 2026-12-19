# Datos de ejemplo — VolleyStats

Esta carpeta contiene datos **100 % ficticios** (equipo *CV Mediterráneo* y tres rivales inventados) para importar y probar todas las funciones de **VolleyStats PC**, **VolleyStats Tablet** y **VolleyStats Nube** sin necesidad de scoutear un partido desde cero.

---

## Archivos incluidos

| Archivo | Formato | Contenido | Dónde se importa |
| :--- | :--- | :--- | :--- |
| [`plantilla-cv-mediterraneo.json`](plantilla-cv-mediterraneo.json) | `volleystats-roster` | Plantilla de 12 jugadores (2 colocadores, 2 opuestos, 3 centrales, 3 receptores y 2 líberos). | **PC** (*Equipos → Importar*) y **Tablet** (*Inicio / Equipos → Importar*). |
| [`partido-cv-mediterraneo-vs-cv-atlantico.json`](partido-cv-mediterraneo-vs-cv-atlantico.json) | `volleystats-tablet` | Partido completo a 4 sets (**3-1**: `25-20, 22-25, 25-18, 25-23`, 391 acciones, cambios y tiempos muertos). | **PC** (*Partidos → Importar de tablet*) y **Tablet** (*Inicio → Importar*). |
| [`temporada-ejemplo-completa.json`](temporada-ejemplo-completa.json) | `volleystats-tablet-bulk` | 3 partidos completos de *CV Mediterráneo* (`3-1` vs *CV Atlántico*, `3-0` vs *CD Sierra* y `2-3` vs *Club Vóley Norte*). | **PC** (*Ajustes → Importar todos los partidos*). |

---

## Cómo probarlo paso a paso

### En VolleyStats PC (escritorio)
1. Abre la app y entra en **Voleibol Pista**.
2. Para probar un partido suelto: en **Partidos**, pulsa **Importar de tablet** y selecciona `partido-cv-mediterraneo-vs-cv-atlantico.json`.
3. Para probar estadísticas conjuntas de temporada (gráficas de equipo, rotaciones, distribución y PDF): ve a **Ajustes → Importar** y selecciona `temporada-ejemplo-completa.json`.
   *(Si importas primero el partido suelto y luego la temporada, el partido repetido se detecta y se omite automáticamente).*

### En VolleyStats Tablet (Android o navegador con `npm run serve:tablet`)
1. En la pantalla de inicio, pulsa **Importar**.
2. Selecciona `plantilla-cv-mediterraneo.json` para cargar el equipo o `partido-cv-mediterraneo-vs-cv-atlantico.json` para abrir el partido completo y explorar su informe en vivo.

### En VolleyStats Nube (web)
1. Arranca el servidor local (`npm run nube:lib && npm run start:nube`) y crea una cuenta y un club en `http://localhost:3000`.
2. Vincula VolleyStats PC o Tablet desde **Ajustes → Nube** apuntando a `http://localhost:3000`.
3. Tras importar los ejemplos en PC o Tablet, pulsa **Sincronizar ahora** para ver todas las estadísticas y comparativas en el portal web.
