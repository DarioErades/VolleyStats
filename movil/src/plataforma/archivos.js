// Elegir archivos del dispositivo y entregar los que genera la app.

export function elegirArchivo(tipos) {
    return new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        if (tipos) input.accept = tipos;
        input.hidden = true;
        const terminar = (archivo) => { input.remove(); resolve(archivo); };
        input.addEventListener('change', () => terminar(input.files[0] || null));
        input.addEventListener('cancel', () => terminar(null));
        document.body.append(input); // Safari no avisa del cambio si no está en la página
        input.click();
    });
}

const TIPOS = { csv: 'text/csv', db: 'application/octet-stream' };

function descargar(archivo) {
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(archivo);
    enlace.download = archivo.name;
    document.body.append(enlace);
    enlace.click();
    enlace.remove();
    setTimeout(() => URL.revokeObjectURL(enlace.href), 60000);
}

// En móvil y tablet abre el menú de compartir (Guardar en Archivos, AirDrop, correo…); donde no lo
// hay, descarga el archivo. Devuelve false si se cancela.
export async function entregarArchivo(nombre, datos) {
    const archivo = new File([datos], nombre, { type: TIPOS[nombre.split('.').pop()] || 'application/octet-stream' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [archivo] })) {
        try {
            await navigator.share({ files: [archivo] });
            return true;
        } catch (error) {
            if (error.name === 'AbortError') return false;
        }
    }
    descargar(archivo);
    return true;
}
