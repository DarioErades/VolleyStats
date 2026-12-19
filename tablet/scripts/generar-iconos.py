"""Genera los iconos y la pantalla de arranque de la app de Android a partir del logo de VolleyStats.

Uso (desde la carpeta del repo):  python tablet/scripts/generar-iconos.py
Origen: pc/src/assets/icon.png (el mismo logo que la app de escritorio). Necesita Pillow.
"""
from pathlib import Path
from PIL import Image, ImageDraw

RAIZ = Path(__file__).resolve().parents[2]
LOGO = RAIZ / 'pc' / 'src' / 'assets' / 'icon.png'
RES = RAIZ / 'tablet' / 'android' / 'app' / 'src' / 'main' / 'res'
FONDO = (8, 12, 26, 255)  # #080c1a, el mismo que capacitor.config.json
DENSIDADES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

logo = Image.open(LOGO).convert('RGBA')
logo = logo.crop(logo.getchannel('A').getbbox())  # sin márgenes transparentes


def logo_a(tam):
    return logo.resize((tam, tam), Image.LANCZOS)


def pegar_centrado(lienzo, img):
    x = (lienzo.width - img.width) // 2
    y = (lienzo.height - img.height) // 2
    lienzo.alpha_composite(img, (x, y))


def suavizado(tam, dibujar):
    """Máscara con bordes suaves (se dibuja a 4x y se reduce)."""
    grande = Image.new('L', (tam * 4, tam * 4), 0)
    dibujar(ImageDraw.Draw(grande), tam * 4)
    return grande.resize((tam, tam), Image.LANCZOS)


for nombre, f in DENSIDADES.items():
    carpeta = RES / f'mipmap-{nombre}'
    carpeta.mkdir(parents=True, exist_ok=True)

    # Icono adaptativo (Android 8+): capa de 108dp; el logo cabe en la zona segura de 66dp.
    capa = round(108 * f)
    frente = Image.new('RGBA', (capa, capa), (0, 0, 0, 0))
    pegar_centrado(frente, logo_a(round(64 * f)))
    frente.save(carpeta / 'ic_launcher_foreground.png', optimize=True)

    # Iconos clásicos (Android 7 y anteriores): 48dp, cuadrado redondeado y redondo.
    lado = round(48 * f)
    for archivo, forma in (('ic_launcher.png', 'cuadrado'), ('ic_launcher_round.png', 'circulo')):
        base = Image.new('RGBA', (lado, lado), FONDO)
        if forma == 'cuadrado':
            mascara = suavizado(lado, lambda d, t: d.rounded_rectangle((0, 0, t - 1, t - 1), radius=t * 0.18, fill=255))
        else:
            mascara = suavizado(lado, lambda d, t: d.ellipse((0, 0, t - 1, t - 1), fill=255))
        pegar_centrado(base, logo_a(round(lado * 0.8)))
        icono = Image.new('RGBA', (lado, lado), (0, 0, 0, 0))
        icono.paste(base, (0, 0), mascara)
        icono.save(carpeta / archivo, optimize=True)

# Pantallas de arranque: se respeta el tamaño de cada splash.png existente.
for splash in RES.glob('drawable*/splash.png'):
    ancho, alto = Image.open(splash).size
    lienzo = Image.new('RGBA', (ancho, alto), FONDO)
    pegar_centrado(lienzo, logo_a(round(min(ancho, alto) * 0.32)))
    lienzo.convert('RGB').save(splash, optimize=True)

# Color de fondo del icono adaptativo.
(RES / 'values' / 'ic_launcher_background.xml').write_text(
    '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#080C1A</color>\n</resources>\n',
    encoding='utf-8')
print('Iconos y pantallas de arranque generados en', RES)
