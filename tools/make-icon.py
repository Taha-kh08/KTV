# Generates build/icon.ico (shield + power glyph, app palette).
#   python tools/make-icon.py

from PIL import Image, ImageDraw

S = 256
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

ACCENT = (54, 105, 232, 255)
WHITE = (255, 255, 255, 255)
CANVAS = (10, 13, 19, 255)

# dark rounded square with accent hairline
d.rounded_rectangle([8, 8, S - 8, S - 8], radius=56, fill=CANVAS, outline=ACCENT, width=8)

# shield silhouette
cx = S / 2
shield = [
    (cx - 78, 56),
    (cx + 78, 56),
    (cx + 78, 148),
    (cx, 208),
    (cx - 78, 148),
]
d.polygon(shield, fill=ACCENT)

# power glyph: vertical bar + open ring (gap at top)
d.line([cx, 92, cx, 142], fill=WHITE, width=18)
r = 38
bbox = [cx - r, 116, cx + r, 192]
d.arc(bbox, 300, 600, fill=WHITE, width=18)

img.save('build/icon.ico', sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
img.save('build/icon.png')
print('icon written: build/icon.ico + build/icon.png')
