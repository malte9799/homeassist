"""Erzeugt die App-Icons aus public/icons/plant.png (Fluent Emoji „Potted Plant“, 256 px).

Aufruf: python3 scripts/make-icons.py   (braucht Pillow)
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ICONS = Path(__file__).resolve().parent.parent / "public" / "icons"
BG = (13, 16, 21, 255)
GLOW = (120, 200, 90)
plant = Image.open(ICONS / "plant.png").convert("RGBA")


def render(size, scale, rounded):
    big = size * 4  # überabtasten für glatte Ränder
    canvas = Image.new("RGBA", (big, big), BG)
    # weicher grüner Schein hinter der Pflanze
    glow = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    r = big * 0.36
    ImageDraw.Draw(glow).ellipse((big / 2 - r, big * 0.56 - r, big / 2 + r, big * 0.56 + r), fill=GLOW + (70,))
    canvas.alpha_composite(glow.filter(ImageFilter.GaussianBlur(big * 0.12)))
    side = round(big * scale)
    p = plant.resize((side, side), Image.LANCZOS)
    canvas.alpha_composite(p, ((big - side) // 2, (big - side) // 2))
    if rounded:
        mask = Image.new("L", (big, big), 0)
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), radius=big * 0.22, fill=255)
        canvas.putalpha(mask)
    return canvas.resize((size, size), Image.LANCZOS)


render(192, 0.78, True).save(ICONS / "icon-192.png")
render(512, 0.78, True).save(ICONS / "icon-512.png")
render(512, 0.6, False).save(ICONS / "maskable-512.png")  # Android schneidet bis zu 20 % weg
render(180, 0.74, False).convert("RGB").save(ICONS / "apple-touch-icon.png")  # iOS rundet selbst
# klassisches Favicon für Browser, die /favicon.ico direkt anfragen
plant.save(ICONS.parent / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
print("Icons erzeugt")
