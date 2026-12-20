# Builds TahaVPN icon assets from the user-provided logo.
#   python tools/make-icon.py
# Source: D:\code app taha\logo\taskbar-black.png (256x256 RGBA)
# Outputs:
#   renderer/assets/logo.png      original logo (brand + window + tray)
#   renderer/assets/logo-on.png   tray icon with a green "connected" dot
#   build/icon.ico                multi-size app/installer icon
#   build/icon.png                256px png

from PIL import Image, ImageDraw

SRC = r"D:\code app taha\logo\taskbar-black.png"
ASSETS = r"D:\code app taha\vpn\renderer\assets"
BUILD = r"D:\code app taha\vpn\build"

img = Image.open(SRC).convert("RGBA")
if img.size != (256, 256):
    img = img.resize((256, 256), Image.LANCZOS)

# 1) plain logo asset (window icon, brand mark)
img.save(f"{ASSETS}\\logo.png")

# 2) connected tray variant: green status dot in the bottom-right corner
on = img.copy()
dot = Image.new("RGBA", on.size, (0, 0, 0, 0))
d = ImageDraw.Draw(dot)
cx, cy, r = 204, 204, 40
d.ellipse([cx - r - 6, cy - r - 6, cx + r + 6, cy + r + 6], fill=(10, 13, 19, 255))  # dark ring
d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(62, 207, 142, 255))
on = Image.alpha_composite(on, dot)
on.save(f"{ASSETS}\\logo-on.png")

# 3) installer / exe icon: multi-size ico straight from the logo
img.save(f"{BUILD}\\icon.ico", sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)])
img.save(f"{BUILD}\\icon.png")

print("icon assets written from user logo")
