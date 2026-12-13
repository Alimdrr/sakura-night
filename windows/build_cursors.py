"""Draws the sakura cursor set (.cur at 32/48/64 px, .ani for the busy ones)."""
import io, math, pathlib, struct
from PIL import Image, ImageDraw
OUT = pathlib.Path(__file__).parent / "cursors"; SS = 8
FILL, EDGE, PINK, HOT, GOLD = (22, 9, 34, 255), (255, 214, 234, 255), (255, 140, 200, 255), (255, 179, 218, 255), (255, 214, 120, 255)
def canvas(n): im = Image.new("RGBA", (n * SS, n * SS)); return im, ImageDraw.Draw(im), n * SS / 32
def poly(d, k, pts, fill=FILL, edge=EDGE, w=1.5):
    p = [(x * k, y * k) for x, y in pts]; d.polygon(p, fill=fill)
    for a, b in zip(p, p[1:] + p[:1]): d.line([a, b], fill=edge, width=round(w * k))
    r = w * k / 2
    for x, y in p: d.ellipse([x - r, y - r, x + r, y + r], fill=edge)
def flower(d, k, cx, cy, r, rot=0, col=PINK):
    for dark in (1, 0):
        for i in range(5):
            a = rot + i * math.tau / 5 - math.pi / 2; x, y, q = cx + math.cos(a) * r * .58, cy + math.sin(a) * r * .58, r * .46 + (.9 if dark else 0)
            d.ellipse([(x - q) * k, (y - q) * k, (x + q) * k, (y + q) * k], fill=FILL if dark else (HOT if i % 2 else col))
    q = r * .24; d.ellipse([(cx - q) * k, (cy - q) * k, (cx + q) * k, (cy + q) * k], fill=GOLD)
ARROW = [(2, 2), (2, 21), (7, 16.6), (10.4, 24), (14, 22.4), (10.8, 15.4), (17.4, 15.2)]
def bar(a, b, w=2.2):  # double-headed resize arrow from a to b
    def f(d, k):
        (x0, y0), (x1, y1) = a, b; L = math.hypot(x1 - x0, y1 - y0); ux, uy = (x1 - x0) / L, (y1 - y0) / L; px, py = -uy, ux; h = 6.5
        at = lambda s, t: (x0 + ux * s + px * t, y0 + uy * s + py * t)
        poly(d, k, [at(0, 0), at(h, h * .85), at(h, w / 2 + .4), at(L - h, w / 2 + .4), at(L - h, h * .85), at(L, 0), at(L - h, -h * .85), at(L - h, -w / 2 - .4), at(h, -w / 2 - .4), at(h, -h * .85)], PINK, FILL, 1.3)
    return f
def arrow(extra=None):
    def f(d, k):
        poly(d, k, ARROW)
        if extra: extra(d, k)
    return f
def hand(d, k):
    poly(d, k, [(10, 3), (13, 3), (13.4, 12), (16, 11), (18, 12.4), (20.4, 12), (22, 14), (24.4, 14), (25, 17), (24, 23), (21.6, 28), (12.6, 28), (6, 19.4), (7.6, 17.4), (10, 19)]); flower(d, k, 17.2, 20.6, 4.2)
def ibeam(d, k):
    for c, w in ((FILL, 4.2), (HOT, 1.8)):
        e = (w - 1.8) / 2; [d.rectangle([(x0 - e) * k, (y0 - e) * k, (x1 + e) * k, (y1 + e) * k], fill=c) for x0, y0, x1, y1 in ((15.1, 5, 16.9, 27), (11.5, 4, 20.5, 5.8), (11.5, 26.2, 20.5, 28))]
def cross(d, k):
    for c, e in ((FILL, 1), (PINK, 0)): [d.rectangle([(x0 - e) * k, (y0 - e) * k, (x1 + e) * k, (y1 + e) * k], fill=c) for x0, y0, x1, y1 in ((15.2, 3, 16.8, 12), (15.2, 20, 16.8, 29), (3, 15.2, 12, 16.8), (20, 15.2, 29, 16.8), (15.2, 15.2, 16.8, 16.8))]
def no(d, k):
    for c, w in ((FILL, 5.4), ((255, 92, 130, 255), 3)):
        d.ellipse([(16 - 11 - w / 2) * k, (16 - 11 - w / 2) * k, (16 + 11 + w / 2) * k, (16 + 11 + w / 2) * k], outline=c, width=round(w * k)); d.line([(8.6 * k, 8.6 * k), (23.4 * k, 23.4 * k)], fill=c, width=round(w * k))
def move(d, k): bar((16, 2), (16, 30))(d, k); bar((2, 16), (30, 16))(d, k); flower(d, k, 16, 16, 4.4)
def helpc(d, k):
    poly(d, k, ARROW)
    for c, w in ((FILL, 4.6), (PINK, 2.2)):
        d.arc([18.5 * k, 3 * k, 27.5 * k, 12 * k], 170, 80, fill=c, width=round(w * k)); d.line([(23 * k, 11.4 * k), (23 * k, 14.5 * k)], fill=c, width=round(w * k)); q = w / 2 + .2; d.ellipse([(23 - q) * k, (18.4 - q) * k, (23 + q) * k, (18.4 + q) * k], fill=c)
def pen(d, k): poly(d, k, [(2, 2), (9, 4.6), (27, 22.6), (22.6, 27), (4.6, 9)]); flower(d, k, 23, 23, 5)
def up(d, k): poly(d, k, [(16, 2), (24, 11), (18.4, 11), (18.4, 28), (13.6, 28), (13.6, 11), (8, 11)])
def render(f, n): im, d, k = canvas(n); f(d, k); return im.resize((n, n), Image.LANCZOS)
def cur(f, hot):
    ims = []
    for n in (32, 48, 64, 96):
        b = io.BytesIO(); render(f, n).save(b, "PNG"); im = render(f, n)
        xor = b"".join(bytes((p[2], p[1], p[0], p[3])) for y in range(n - 1, -1, -1) for p in (im.getpixel((x, y)) for x in range(n)))
        stride = ((n + 31) // 32) * 4; mask = b"".join(bytes(sum((im.getpixel((x * 8 + i, y))[3] < 8) << (7 - i) for i in range(8) if x * 8 + i < n) for x in range(n // 8)).ljust(stride, b"\0") for y in range(n - 1, -1, -1))
        ims.append((n, struct.pack("<IiiHHIIiiII", 40, n, n * 2, 1, 32, 0, len(xor) + len(mask), 0, 0, 0, 0) + xor + mask))
    off, head, body = 6 + 16 * len(ims), struct.pack("<HHH", 0, 2, len(ims)), b""
    for n, b in ims: head += struct.pack("<BBBBHHII", n, n, 0, 0, round(hot[0] * n / 32), round(hot[1] * n / 32), len(b), off + len(body)); body += b
    return head + body
def ani(frames, hot, rate=4):
    chunk = lambda t, b: t + struct.pack("<I", len(b)) + b + (b"\0" if len(b) % 2 else b"")
    body = b"ACON" + chunk(b"anih", struct.pack("<9I", 36, len(frames), len(frames), 0, 0, 0, 0, rate, 1)) + chunk(b"LIST", b"fram" + b"".join(chunk(b"icon", cur(f, hot)) for f in frames))
    return b"RIFF" + struct.pack("<I", len(body)) + body
spin = [i * math.tau / 5 / 10 for i in range(10)]
S = {"arrow": (arrow(), (2, 2)), "hand": (hand, (11, 3)), "ibeam": (ibeam, (16, 16)), "cross": (cross, (16, 16)), "no": (no, (16, 16)), "move": (move, (16, 16)), "help": (helpc, (2, 2)), "pen": (pen, (2, 2)), "up": (up, (16, 2)),
     "ns": (bar((16, 3), (16, 29)), (16, 16)), "ew": (bar((3, 16), (29, 16)), (16, 16)), "nwse": (bar((6, 6), (26, 26)), (16, 16)), "nesw": (bar((26, 6), (6, 26)), (16, 16))}
for n, (f, h) in S.items(): (OUT / f"{n}.cur").write_bytes(cur(f, h))
(OUT / "busy.ani").write_bytes(ani([lambda d, k, a=a: flower(d, k, 16, 16, 12, a) for a in spin], (16, 16)))
(OUT / "working.ani").write_bytes(ani([arrow(lambda d, k, a=a: flower(d, k, 22.5, 8.5, 6.6, a)) for a in spin], (2, 2)))
sheet = Image.new("RGBA", (8 * 100, 200), (60, 40, 70, 255))
for i, f in enumerate([v[0] for v in S.values()] + [lambda d, k: flower(d, k, 16, 16, 12), arrow(lambda d, k: flower(d, k, 22.5, 8.5, 6.6))]): t = render(f, 96); sheet.alpha_composite(t, (i % 8 * 100, i // 8 * 100))
import sys; sheet.save(sys.argv[1]) if len(sys.argv) > 1 else None
print("ok", len(list(OUT.iterdir())))
