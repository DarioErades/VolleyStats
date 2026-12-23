import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const ruta = (r) => fileURLToPath(new URL(r, import.meta.url));

// Los estilos del PC piden las fuentes a Google: aquí se usan las del sistema, para que la app
// abra igual de rápido en la playa sin cobertura.
const sinFuentesExternas = {
    name: 'sin-fuentes-externas',
    enforce: 'pre',
    transform: (codigo, id) => (id.split('?')[0].endsWith('.css') ? codigo.replace(/@import url\('https:\/\/fonts\.googleapis\.com[^']*'\);/, '') : null)
};

// Lista de archivos que el service worker guarda para que la app funcione sin conexión
const listaSinConexion = {
    name: 'lista-sin-conexion',
    apply: 'build',
    generateBundle(_opciones, paquete) {
        const archivos = Object.keys(paquete).filter(n => n !== 'index.html').sort();
        const huella = createHash('sha256').update(JSON.stringify(Object.values(paquete).map(p => [p.fileName, p.code || String(p.source)]))).digest('hex').slice(0, 12);
        this.emitFile({
            type: 'asset',
            fileName: 'sw-archivos.js',
            source: `self.VERSION = ${JSON.stringify(huella)};\nself.ARCHIVOS = ${JSON.stringify(['./', 'manifest.webmanifest', 'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png', ...archivos])};\n`
        });
    }
};

export default defineConfig({
    base: './',
    plugins: [sinFuentesExternas, listaSinConexion],
    server: { fs: { allow: ['..'] } },
    build: { target: 'es2022', cssTarget: 'safari16', chunkSizeWarningLimit: 1500 },
    resolve: {
        // El código del PC se usa tal cual; lo que allí da Electron o Node, aquí lo da el navegador.
        alias: [
            { find: 'electron', replacement: ruta('src/plataforma/electron.js') },
            { find: 'node:fs', replacement: ruta('src/plataforma/fs.js') },
            { find: /^node:(path|os|util|child_process)$/, replacement: ruta('src/plataforma/node.js') },
            { find: /^\.\/utils\/(ytdlp-helper|ffmpeg-helper|whistle-detector)\.js$/, replacement: ruta('src/plataforma/solo-pc.js') },
            { find: /^sql\.js$/, replacement: ruta('src/plataforma/sql.js') }
        ]
    }
});
