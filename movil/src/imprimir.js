// El informe en PDF: se enseña en pantalla y el propio dispositivo lo imprime o lo guarda como PDF.
export function imprimirInforme(html) {
    const visor = document.createElement('dialog');
    visor.className = 'visor-pdf';
    visor.innerHTML = `
        <div class="visor-pdf-barra">
            <button class="btn btn-secondary" data-cerrar>Cerrar</button>
            <button class="btn btn-primary" data-imprimir>Imprimir o guardar PDF</button>
        </div>
        <iframe title="Informe"></iframe>`;
    const marco = visor.querySelector('iframe');
    marco.srcdoc = html.replace('<head>', '<head><meta name="viewport" content="width=794"><style>@media screen { body { padding: 24px !important; } }</style>');
    visor.querySelector('[data-cerrar]').addEventListener('click', () => visor.close());
    visor.querySelector('[data-imprimir]').addEventListener('click', () => marco.contentWindow.print());
    visor.addEventListener('close', () => visor.remove());
    document.body.append(visor);
    visor.showModal();
    return null; // el PDF lo guarda el sistema: aquí no se sabe si se ha hecho
}
