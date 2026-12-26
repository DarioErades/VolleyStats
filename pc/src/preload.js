import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  // devuelve el foco de teclado a la ventana tras un diálogo nativo (confirm/alert)
  restoreFocus: () => ipcRenderer.invoke('window:restoreFocus'),
  setPantallaCompleta: (activa) => ipcRenderer.invoke('window:setFullScreen', activa),
  // partidos
  getPartidos: () => ipcRenderer.invoke('partidos:getAll'),
  getPartido: (id) => ipcRenderer.invoke('partidos:getById', id),
  createPartido: (data) => ipcRenderer.invoke('partidos:create', data),
  updatePartido: (id, data) => ipcRenderer.invoke('partidos:update', id, data),
  deletePartido: (id) => ipcRenderer.invoke('partidos:delete', id),
  movePartidoToCarpeta: (partidoId, carpetaId) => ipcRenderer.invoke('partidos:moveToCarpeta', partidoId, carpetaId),
  // jugadores
  getJugadores: () => ipcRenderer.invoke('jugadores:getAll'),
  createJugador: (data) => ipcRenderer.invoke('jugadores:create', data),
  updateJugador: (id, data) => ipcRenderer.invoke('jugadores:update', id, data),
  deleteJugador: (id) => ipcRenderer.invoke('jugadores:delete', id),
  // carpetas
  getCarpetas: () => ipcRenderer.invoke('carpetas:getAll'),
  createCarpeta: (nombre) => ipcRenderer.invoke('carpetas:create', nombre),
  deleteCarpeta: (id) => ipcRenderer.invoke('carpetas:delete', id),
  // acciones
  getAcciones: (partidoId) => ipcRenderer.invoke('acciones:getByPartido', partidoId),
  createAccion: (data) => ipcRenderer.invoke('acciones:create', data),
  updateAccion: (id, data) => ipcRenderer.invoke('acciones:update', id, data),
  deleteAccion: (id) => ipcRenderer.invoke('acciones:delete', id),
  undoLastAccion: (partidoId) => ipcRenderer.invoke('acciones:deleteLastByPartido', partidoId),
  // utilidades
  openVideoFile: () => ipcRenderer.invoke('dialog:openFile'),
  getStats: (partidoId) => ipcRenderer.invoke('stats:getByPartido', partidoId),
  generatePDF: (html, height, opciones) => ipcRenderer.invoke('pdf:generate', html, height, opciones),
  generateVideoHighlights: (partidoId, filters) => ipcRenderer.invoke('video:generateHighlights', partidoId, filters),
  cancelVideoHighlights: () => ipcRenderer.invoke('video:cancel'),
  resolveYoutube: (videoUrl) => ipcRenderer.invoke('video:resolveYoutube', videoUrl),
  getYoutubeDescargado: (videoUrl) => ipcRenderer.invoke('video:youtubeDescargado', videoUrl),
  analyzeWhistles: (videoPath) => ipcRenderer.invoke('video:analyzeWhistles', videoPath),
  getWhistles: (videoPath) => ipcRenderer.invoke('video:getWhistles', videoPath),
  onWhistleProgress: (callback) => {
    ipcRenderer.removeAllListeners('whistle:progress');
    ipcRenderer.on('whistle:progress', (_event, progress) => callback(progress));
  },
  onVideoProgress: (callback) => {
    ipcRenderer.removeAllListeners('video:progress');
    ipcRenderer.on('video:progress', (_event, progress) => callback(progress));
  },
  onYtProgress: (callback) => {
    ipcRenderer.removeAllListeners('yt:progress');
    ipcRenderer.on('yt:progress', (_event, progress) => callback(progress));
  },
  onVideoDownloading: (callback) => {
    ipcRenderer.removeAllListeners('video:downloading');
    ipcRenderer.on('video:downloading', (_event, progress) => callback(progress));
  },
  clearYoutubeCache: () => ipcRenderer.invoke('video:clearYoutubeCache'),
  // IA de direcciones y tiempos
  analizarIA: (opciones) => ipcRenderer.invoke('ia:analizar', opciones),
  cancelarIA: () => ipcRenderer.invoke('ia:cancelar'),
  onIaProgreso: (callback) => {
    ipcRenderer.removeAllListeners('ia:progreso');
    ipcRenderer.on('ia:progreso', (_event, progress) => callback(progress));
  },
  // copias de seguridad y exportacion
  backupDatabase: () => ipcRenderer.invoke('db:backup'),
  restoreDatabase: () => ipcRenderer.invoke('db:restore'),
  exportAccionesCSV: (partidoId) => ipcRenderer.invoke('acciones:exportCSV', partidoId),
  exportPartido: (partidoId, estadoScouting) => ipcRenderer.invoke('partidos:exportPartido', partidoId, estadoScouting),
  importPartido: () => ipcRenderer.invoke('partidos:importPartido'),
});

contextBridge.exposeInMainWorld('apiPista', {
  // equipos
  getEquipos: () => ipcRenderer.invoke('pista:equipos:getAll'),
  createEquipo: (data) => ipcRenderer.invoke('pista:equipos:create', data),
  updateEquipo: (id, data) => ipcRenderer.invoke('pista:equipos:update', id, data),
  deleteEquipo: (id) => ipcRenderer.invoke('pista:equipos:delete', id),
  exportRosterForTablet: (equipoId) => ipcRenderer.invoke('pista:equipos:exportRosterForTablet', equipoId),
  importRosterFromTablet: () => ipcRenderer.invoke('pista:equipos:importRosterFromTablet'),
  getDatosAnalisisEquipo: (equipoId) => ipcRenderer.invoke('pista:equipos:getDatosAnalisis', equipoId),
  // jugadores pista
  getJugadoresByEquipo: (equipoId) => ipcRenderer.invoke('pista:jugadores:getByEquipo', equipoId),
  createJugadorPista: (data) => ipcRenderer.invoke('pista:jugadores:create', data),
  updateJugadorPista: (id, data) => ipcRenderer.invoke('pista:jugadores:update', id, data),
  deleteJugadorPista: (id) => ipcRenderer.invoke('pista:jugadores:delete', id),
  // carpetas pista
  getCarpetasPista: () => ipcRenderer.invoke('pista:carpetas:getAll'),
  createCarpetaPista: (nombre) => ipcRenderer.invoke('pista:carpetas:create', nombre),
  deleteCarpetaPista: (id) => ipcRenderer.invoke('pista:carpetas:delete', id),
  // partidos pista
  getPartidosPista: () => ipcRenderer.invoke('pista:partidos:getAll'),
  getPartidoPista: (id) => ipcRenderer.invoke('pista:partidos:getById', id),
  createPartidoPista: (data) => ipcRenderer.invoke('pista:partidos:create', data),
  updatePartidoPista: (id, data) => ipcRenderer.invoke('pista:partidos:update', id, data),
  deletePartidoPista: (id) => ipcRenderer.invoke('pista:partidos:delete', id),
  movePartidoPistaToCarpeta: (partidoId, carpetaId) => ipcRenderer.invoke('pista:partidos:moveToCarpeta', partidoId, carpetaId),
  importPartidoPistaFromTablet: () => ipcRenderer.invoke('pista:partidos:importFromTablet'),
  importarTodoDeTablet: () => ipcRenderer.invoke('pista:partidos:importBulk'),
  exportPartidoPista: (partidoId, estadoScouting) => ipcRenderer.invoke('pista:partidos:exportPartido', partidoId, estadoScouting),
  importPartidoPista: () => ipcRenderer.invoke('pista:partidos:importPartido'),
  // roster
  getRoster: (partidoId) => ipcRenderer.invoke('pista:roster:getByPartido', partidoId),
  addRosterJugador: (data) => ipcRenderer.invoke('pista:roster:addJugador', data),
  updateRosterJugador: (id, data) => ipcRenderer.invoke('pista:roster:updateJugador', id, data),
  removeRosterJugador: (id) => ipcRenderer.invoke('pista:roster:removeJugador', id),
  // acciones pista
  getAccionesPista: (partidoId) => ipcRenderer.invoke('pista:acciones:getByPartido', partidoId),
  createAccionPista: (data) => ipcRenderer.invoke('pista:acciones:create', data),
  createAccionesBatch: (lista) => ipcRenderer.invoke('pista:acciones:createBatch', lista),
  updateAccionPista: (id, data) => ipcRenderer.invoke('pista:acciones:update', id, data),
  updateAccionesBatch: (lista) => ipcRenderer.invoke('pista:acciones:updateBatch', lista),
  updateFavoritoBatch: (ids, valor) => ipcRenderer.invoke('pista:acciones:updateFavoritoBatch', ids, valor),
  deleteAccionPista: (id) => ipcRenderer.invoke('pista:acciones:delete', id),
  deleteAccionesBatch: (ids) => ipcRenderer.invoke('pista:acciones:deleteBatch', ids),
  undoLastAccionPista: (partidoId) => ipcRenderer.invoke('pista:acciones:deleteLastByPartido', partidoId),
  // stats
  getStatsPista: (partidoId) => ipcRenderer.invoke('pista:stats:getByPartido', partidoId),
  // video
  generateVideoHighlightsPista: (partidoId, filters) => ipcRenderer.invoke('pista:video:generateHighlights', partidoId, filters),
  cancelVideoHighlightsPista: () => ipcRenderer.invoke('pista:video:cancel'),
  onVideoProgressPista: (callback) => {
    ipcRenderer.removeAllListeners('pista:video:progress');
    ipcRenderer.on('pista:video:progress', (_event, progress) => callback(progress));
  },
  onYtProgress: (callback) => {
    ipcRenderer.removeAllListeners('yt:progress');
    ipcRenderer.on('yt:progress', (_event, progress) => callback(progress));
  },
  onVideoDownloadingPista: (callback) => {
    ipcRenderer.removeAllListeners('pista:video:downloading');
    ipcRenderer.on('pista:video:downloading', (_event, progress) => callback(progress));
  },
  // ia ataques
  getGeminiConfigIA: () => ipcRenderer.invoke('pista:ia:getGeminiConfig'),
  setGeminiConfigIA: (datos) => ipcRenderer.invoke('pista:ia:setGeminiConfig', datos),
  probarGeminiIA: (datos) => ipcRenderer.invoke('pista:ia:probarGemini', datos),
  estadoModeloIA: () => ipcRenderer.invoke('pista:ia:estadoModelo'),
  estadoEnsembleIA: () => ipcRenderer.invoke('pista:ia:estadoEnsemble'),
  descargarEnsembleIA: () => ipcRenderer.invoke('pista:ia:descargarEnsemble'),
  descargarModeloIA: () => ipcRenderer.invoke('pista:ia:descargarModelo'),
  elegirModeloLocalIA: () => ipcRenderer.invoke('pista:ia:elegirModeloLocal'),
  analizarFuncionIA: (opciones) => ipcRenderer.invoke('pista:ia:analizarFuncion', opciones),
  analizarAtaquesIA: (opciones) => ipcRenderer.invoke('pista:ia:analizarAtaques', opciones),
  cancelarAnalisisIA: () => ipcRenderer.invoke('pista:ia:cancelar'),
  onIaProgreso: (cb) => {
    ipcRenderer.removeAllListeners('pista:ia:progreso');
    ipcRenderer.on('pista:ia:progreso', (_event, p) => cb(p));
  },
  onIaDescarga: (cb) => {
    ipcRenderer.removeAllListeners('pista:ia:descarga');
    ipcRenderer.on('pista:ia:descarga', (_event, p) => cb(p));
  },
  onIaModeloProgreso: (cb) => {
    ipcRenderer.removeAllListeners('pista:ia:modeloProgreso');
    ipcRenderer.on('pista:ia:modeloProgreso', (_event, p) => cb(p));
  },
  // db
  backupDatabasePista: () => ipcRenderer.invoke('pista:db:backup'),
  restoreDatabasePista: () => ipcRenderer.invoke('pista:db:restore'),
  // csv
  exportAccionesPistaCSV: (partidoId) => ipcRenderer.invoke('pista:acciones:exportCSV', partidoId),
});

contextBridge.exposeInMainWorld('apiEstadisticas', {
  abrirVideo: (video) => ipcRenderer.invoke('estadisticas:video', video),
  listar: (deporte) => ipcRenderer.invoke('estadisticas:listar', deporte),
  crear: (datos) => ipcRenderer.invoke('estadisticas:crear', datos),
  leer: (id) => ipcRenderer.invoke('estadisticas:leer', id),
  analizar: (id) => ipcRenderer.invoke('estadisticas:analizar', id),
  parar: () => ipcRenderer.invoke('estadisticas:parar'),
  editar: (id, cambios) => ipcRenderer.invoke('estadisticas:editar', id, cambios),
  eliminar: (id) => ipcRenderer.invoke('estadisticas:eliminar', id),
  guardarPartido: (id) => ipcRenderer.invoke('estadisticas:guardarPartido', id),
  onProgreso: (cb) => { ipcRenderer.removeAllListeners('estadisticas:progreso'); ipcRenderer.on('estadisticas:progreso', (_e, a) => cb(a)); },
  onDescarga: (cb) => { ipcRenderer.removeAllListeners('estadisticas:descarga'); ipcRenderer.on('estadisticas:descarga', (_e, p) => cb(p)); }
});

contextBridge.exposeInMainWorld('apiNube', {
  estado: () => ipcRenderer.invoke('nube:estado'),
  login: (datos) => ipcRenderer.invoke('nube:login', datos),
  vincular: (datos) => ipcRenderer.invoke('nube:vincular', datos),
  elegirClub: (clubId) => ipcRenderer.invoke('nube:elegirClub', clubId),
  sincronizar: () => ipcRenderer.invoke('nube:sincronizar'),
  setAuto: (auto) => ipcRenderer.invoke('nube:auto', auto),
  desvincular: () => ipcRenderer.invoke('nube:desvincular'),
  onEstado: (cb) => { ipcRenderer.removeAllListeners('nube:estado'); ipcRenderer.on('nube:estado', (_e, s) => cb(s)); },
  onCambios: (cb) => { ipcRenderer.removeAllListeners('nube:cambios'); ipcRenderer.on('nube:cambios', (_e, r) => cb(r)); }
});
