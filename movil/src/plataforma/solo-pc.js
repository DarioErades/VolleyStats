// Vídeos descargados, clips y silbatos necesitan programas que solo tiene la app del PC
const soloEnPc = () => { throw new Error('Esto solo está en la app del PC'); };

export const descargarYtDlp = soloEnPc;
export const getFfmpegPath = soloEnPc;
export const tieneAudio = soloEnPc;
export const detectWhistles = soloEnPc;
export const getCachedWhistles = () => [];
