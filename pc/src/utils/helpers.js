import { icono } from './iconos.js';
// funciones de utilidad general

export function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    const icons = { success: icono('ok'), error: icono('cerrar'), info: icono('info'), warning: '!' };
    const icon = document.createElement('span');
    icon.innerHTML = icons[type] || icono('info');
    toast.append(icon, document.createTextNode(` ${message}`));

    container.appendChild(toast);

    const cerrar = () => {
        toast.style.animation = 'toastOut 0.3s ease forwards';
        setTimeout(() => toast.remove(), 300);
    };
    toast.addEventListener('click', cerrar);
    // los errores y avisos hay que poder leerlos con calma
    setTimeout(cerrar, { error: 7000, warning: 5000 }[type] || 3000);
}

// Para cualquier dato que vaya a interpolarse en una plantilla HTML. Los textos
// introducidos por usuarios nunca deben convertirse en marcado ejecutable.
export function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// "por 4" / "por 2" para el jugador 1 o 2 de la pareja; '' si no se indicó
export function ladoJugador(partido, numero) {
    const lado = String(partido.jugador1_lado || '');
    if (!['2', '4'].includes(lado)) return '';
    return `por ${numero === 1 ? lado : (lado === '4' ? '2' : '4')}`;
}

export function formatTimestamp(seconds) {
    if (!seconds && seconds !== 0) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function formatDate(dateStr) {
    if (!dateStr) return '-';
    const date = new Date(dateStr);
    return date.toLocaleDateString('es-ES', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
}

export function formatDateInput(dateStr) {
    if (!dateStr) {
        const hoy = new Date();
        return hoy.toISOString().split('T')[0];
    }
    return dateStr.split('T')[0];
}

// sacamos el id de youtube de una url
export function getYoutubeId(url) {
    if (!url) return null;
    const patterns = [
        /(?:youtube\.com\/watch\?v=)([^&\s]+)/,
        /(?:youtu\.be\/)([^?\s]+)/,
        /(?:youtube\.com\/embed\/)([^?\s]+)/,
        /(?:youtube\.com\/(?:live|shorts)\/)([^?&\s/]+)/
    ];
    for (const pattern of patterns) {
        const match = url.match(pattern);
        if (match) return match[1];
    }
    return null;
}

// colores de ejes y leyendas de Chart.js según el tema activo
export function coloresTemaGrafico() {
    const estilos = getComputedStyle(document.documentElement);
    return {
        texto: estilos.getPropertyValue('--text-primary').trim(),
        ejes: estilos.getPropertyValue('--text-secondary').trim(),
        rejilla: estilos.getPropertyValue('--border').trim()
    };
}

// generar colores para graficos
export function getChartColors(count) {
    const baseColors = [
        '#f59e0b', '#3b82f6', '#10b981', '#ef4444',
        '#8b5cf6', '#f97316', '#06b6d4', '#ec4899',
        '#84cc16', '#6366f1'
    ];
    const colors = [];
    for (let i = 0; i < count; i++) {
        colors.push(baseColors[i % baseColors.length]);
    }
    return colors;
}

// genera colores con transparencia
export function getChartColorsAlpha(count, alpha = 0.7) {
    const colors = getChartColors(count);
    return colors.map(hex => {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    });
}
