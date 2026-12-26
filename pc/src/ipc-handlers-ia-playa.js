import { ipcMain, app } from 'electron';
import path from 'node:path';
import { getDB } from './database.js';
import { resolverVideoPath } from './ipc-handlers.js';
import { analizarFuncionVideo, cancelarAnalisisIA } from './utils/ia-ataques-video.js';
import { normalizarIaConfig } from './utils/ia-pista-geometria.js';
import { accionesParaIA, adaptarAccionPlaya } from './utils/ia-playa.js';

ipcMain.handle('ia:cancelar', () => cancelarAnalisisIA());

ipcMain.handle('ia:analizar', async (event, opciones = {}) => {
  const db = getDB();
  const partido = db.prepare('SELECT * FROM partidos WHERE id = ?').get(Number(opciones.partidoId));
  if (!partido) throw new Error('Partido no encontrado.');
  const iaConfig = normalizarIaConfig(partido.ia_config);
  if (!iaConfig.calibraciones.length) throw new Error('Marca primero las 4 esquinas de la pista.');

  const modo = opciones.modo === 'direcciones' ? 'direcciones' : 'tiempos';
  const acciones = accionesParaIA(
    db.prepare('SELECT * FROM acciones WHERE partido_id = ? ORDER BY id').all(partido.id),
    { modo, set: Number(opciones.set) || 0, soloPendientes: Boolean(opciones.soloPendientes), avanzado: Boolean(opciones.avanzado) }
  );
  if (!acciones.length) return { resultados: [], cancelado: false };

  const avisar = (progreso) => event.sender.send('ia:progreso', progreso);
  const videoPath = await resolverVideoPath(partido, () => avisar({ fase: 'video' }));
  return analizarFuncionVideo({
    modo: modo === 'direcciones' ? 'ataques_beta' : 'tiempos',
    motor: 'ensemble',
    deporte: 'playa',
    videoPath,
    acciones: acciones.map((a) => adaptarAccionPlaya(a, iaConfig)),
    iaConfig,
    modelosDir: path.join(app.getPath('userData'), 'ia-modelos'),
    onProgreso: (p) => avisar({ fase: 'analisis', ...p }),
    onProgresoModelo: (p) => avisar({ fase: 'modelo', porcentaje: p.porcentaje || 0 })
  });
});
