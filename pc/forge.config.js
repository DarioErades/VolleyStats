const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

// copiamos recursivamente un directorio
function copiarDirectorio(src, dest, filtro) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    if (filtro && !filtro(srcPath, entry)) continue;
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copiarDirectorio(srcPath, destPath, filtro);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

module.exports = {
  packagerConfig: {
    asar: false,
    // En Linux maker-deb y maker-rpm buscan el binario en minúsculas (el "name" de package.json).
    ...(process.platform === 'linux' ? { executableName: 'volleystats' } : {}),
    icon: process.platform === 'win32'
      ? path.resolve(__dirname, 'src/assets/icon.ico')
      : path.resolve(__dirname, 'src/assets/icon.png'),
    // icono de la ventana en la app instalada (main.js lo lee de process.resourcesPath)
    extraResource: [path.resolve(__dirname, 'src/assets/icon.png')],
    afterCopy: [
      // copiamos sql.js al node_modules del paquete
      (buildPath, electronVersion, platform, arch, callback) => {
        const modulosACopiar = ['sql.js', 'ffmpeg-static', 'onnxruntime-common'];
        const nodeModulesSrc = path.resolve(__dirname, 'node_modules');
        const nodeModulesDest = path.join(buildPath, 'node_modules');

        for (const mod of modulosACopiar) {
          const src = path.join(nodeModulesSrc, mod);
          const dest = path.join(nodeModulesDest, mod);
          if (fs.existsSync(src)) {
            copiarDirectorio(src, dest);
          }
        }

        const ortSrc = path.join(nodeModulesSrc, 'onnxruntime-node');
        const ortDest = path.join(nodeModulesDest, 'onnxruntime-node');
        if (fs.existsSync(ortSrc)) {
          const binRoot = path.join(ortSrc, 'bin');
          copiarDirectorio(ortSrc, ortDest, (p) => {
            const rel = path.relative(binRoot, p);
            if (!rel || rel.startsWith('..')) return true;
            const partes = rel.split(path.sep);
            if (partes.length >= 2 && partes[1] !== platform) return false;
            if (partes.length >= 3 && partes[2] !== arch) return false;
            return true;
          });
        }
        callback();
      }
    ],
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'volleystats',
        setupExe: 'VolleyStats-Setup.exe',
        setupIcon: path.resolve(__dirname, 'src/assets/icon.ico'),
        iconUrl: pathToFileURL(path.resolve(__dirname, 'src/assets/icon.ico')).href,
      },
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin', 'win32'],
    },
    {
      name: '@electron-forge/maker-deb',
      config: {
        options: {
          maintainer: 'Darío Erades',
          homepage: 'https://github.com/DarioErades/VolleyStats',
          icon: path.resolve(__dirname, 'src/assets/icon.png'),
        },
      },
    },
    {
      name: '@electron-forge/maker-rpm',
      config: {
        options: {
          homepage: 'https://github.com/DarioErades/VolleyStats',
          icon: path.resolve(__dirname, 'src/assets/icon.png'),
        },
      },
    },
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-vite',
      config: {
        build: [
          {
            entry: 'src/main.js',
            config: 'vite.main.config.mjs',
            target: 'main',
          },
          {
            entry: 'src/preload.js',
            config: 'vite.preload.config.mjs',
            target: 'preload',
          },
        ],
        renderer: [
          {
            name: 'main_window',
            config: 'vite.renderer.config.mjs',
          },
        ],
      },
    },
  ],
};
