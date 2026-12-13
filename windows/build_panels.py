"""Sakura pictures behind the Windows panels, darkened so text stays readable.  python build_panels.py SCENE.png"""
import pathlib, sys
import numpy as np
from PIL import Image
OUT = pathlib.Path(__file__).parent / "panels"; OUT.mkdir(exist_ok=True)
src = np.asarray(Image.open(sys.argv[1]).convert("RGB")).astype(float) / 255
BASE = np.array([0x0E, 0x06, 0x18]) / 255
def ramp(n, a, b): return np.clip((np.linspace(0, 1, n) - a) / (b - a), 0, 1)
def smooth(x): return x * x * (3 - 2 * x)
def panel(name, box, size, gain, cap=.42):
    """gain: how much of the scene shows (array over the crop); cap: brightest allowed value, for contrast with the text."""
    x0, y0, x1, y1 = box; im = np.asarray(Image.fromarray((src[y0:y1, x0:x1] * 255).astype("uint8")).resize(size, Image.LANCZOS)).astype(float) / 255
    g = gain(size[1], size[0])[..., None]; lum = im.max(-1, keepdims=True); im = im * np.minimum(1, cap / np.maximum(lum, 1e-3)) ** .75
    out = BASE * (1 - g) + im * g + BASE * .35 * g
    Image.fromarray((np.clip(out, 0, 1) * 255).astype("uint8")).save(OUT / name, quality=92, subsampling=0); print(name, size)
vert = lambda a, b, lo, hi: (lambda h, w: np.repeat((lo + (hi - lo) * smooth(ramp(h, a, b)))[:, None], w, 1))
horiz = lambda a, b, lo, hi: (lambda h, w: np.repeat((lo + (hi - lo) * smooth(ramp(w, a, b)))[None], h, 0))
panel("start.jpg", (620, 60, 1900, 1180), (1280, 1120), vert(0, 1, .62, .9))
panel("quick.jpg", (1080, 120, 1860, 1080), (780, 960), vert(0, 1, .6, .95))
panel("settings.jpg", (0, 0, 1920, 1200), (1920, 1200), horiz(.1, 1, .5, .85), .36)
panel("explorer-home.jpg", (0, 0, 1920, 1200), (1920, 1200), horiz(.1, 1, .45, .85), .36)
# Explorer's two bars: one strip of blossoms cut in half, fading out to the left
y, hh, w = 250, 144, 1500; band = src[y:y + hh, 1920 - w:]; lum = band.max(-1, keepdims=True); band = band * np.minimum(1, .5 / np.maximum(lum, 1e-3)) ** .7
a = smooth(ramp(w, 0, .75))[None].repeat(hh, 0) * .85; rgba = np.dstack([band, a]); wide = np.zeros((hh, 3200, 4)); wide[:, -w:] = rgba
for n, part in (("explorer-nav.png", wide[:72]), ("explorer-cmd.png", wide[72:])): Image.fromarray((part * 255).astype("uint8"), "RGBA").save(OUT / n, optimize=True); print(n)
panel("widgets.jpg", (100, 0, 1811, 1200), (1626, 1140), vert(0, 1, .7, .9), .42)
