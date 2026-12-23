import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    guardarPosicionVideo,
    leerPosicionVideo,
    aplicarPosicionEnVideo
} from '../src/utils/video-posicion.js';

function crearStorageMemoria() {
    const datos = new Map();
    return {
        getItem: (k) => (datos.has(k) ? datos.get(k) : null),
        setItem: (k, v) => { datos.set(k, String(v)); }
    };
}

test('guarda y recupera la posición por ámbito, partido y URL', () => {
    const storage = crearStorageMemoria();
    guardarPosicionVideo('pista', 12, { url: 'C:/videos/p1.mp4', tiempo: 325.4, modo: 'local', speed: 1.5 }, storage);
    guardarPosicionVideo('playa', 12, { url: 'https://youtu.be/abc123', tiempo: 88, modo: 'iframe' }, storage);

    const pista = leerPosicionVideo('pista', 12, 'C:/videos/p1.mp4', storage);
    assert.equal(pista.tiempo, 325.4);
    assert.equal(pista.modo, 'local');
    assert.equal(pista.speed, 1.5);

    const playa = leerPosicionVideo('playa', 12, 'https://youtu.be/abc123', storage);
    assert.equal(playa.tiempo, 88);
    assert.equal(playa.modo, 'iframe');
});

test('si cambia la URL del vídeo no devuelve la posición anterior', () => {
    const storage = crearStorageMemoria();
    guardarPosicionVideo('pista', 7, { url: 'C:/videos/viejo.mp4', tiempo: 500, modo: 'local' }, storage);

    assert.equal(leerPosicionVideo('pista', 7, 'C:/videos/nuevo.mp4', storage), null);
});

test('no machaca con 0 una posición previa si se sale antes de cargar el vídeo', () => {
    const storage = crearStorageMemoria();
    guardarPosicionVideo('pista', 3, { url: 'C:/videos/p3.mp4', tiempo: 412, modo: 'local' }, storage);

    const guardado = guardarPosicionVideo('pista', 3, { url: 'C:/videos/p3.mp4', tiempo: 0, modo: 'local' }, storage);
    assert.equal(guardado, false);
    assert.equal(leerPosicionVideo('pista', 3, 'C:/videos/p3.mp4', storage).tiempo, 412);
});

test('aplicarPosicionEnVideo restaura tiempo y velocidad cuando ya hay metadatos o al llegar loadedmetadata', () => {
    const videoListo = { readyState: 1, duration: 600, currentTime: 0, playbackRate: 1 };
    let aplicado = false;
    aplicarPosicionEnVideo(videoListo, 180, { speed: 1.25, onAplicado: () => { aplicado = true; } });
    assert.equal(videoListo.currentTime, 180);
    assert.equal(videoListo.playbackRate, 1.25);
    assert.equal(aplicado, true);

    let listener = null;
    const videoPendiente = {
        readyState: 0,
        duration: 100,
        currentTime: 0,
        playbackRate: 1,
        addEventListener: (ev, fn) => { if (ev === 'loadedmetadata') listener = fn; }
    };
    aplicarPosicionEnVideo(videoPendiente, 250, { speed: 2 });
    assert.equal(videoPendiente.currentTime, 0);
    listener();
    assert.equal(videoPendiente.currentTime, 99.9);
    assert.equal(videoPendiente.playbackRate, 2);
});
