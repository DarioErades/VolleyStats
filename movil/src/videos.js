// Vídeos elegidos en este dispositivo. El navegador no deja reabrir un archivo por su ruta, así que
// duran hasta que se cierra la app: al volver a abrirla hay que elegirlo otra vez.
import { elegirArchivo } from './plataforma/archivos.js';

const elegidos = new Map(); // video_url del partido -> dirección del archivo elegido

export const videoElegido = (url) => elegidos.get(url);

export async function elegirVideo() {
    const archivo = await elegirArchivo('video/*');
    if (!archivo) return null;
    elegidos.set(archivo.name, URL.createObjectURL(archivo));
    return archivo.name;
}

// Para un partido que ya tiene vídeo (quizá con la ruta del PC): no cambia lo guardado
export async function elegirVideoDe(url) {
    const nombre = await elegirVideo();
    if (nombre) elegidos.set(url, elegidos.get(nombre));
    return Boolean(nombre);
}
