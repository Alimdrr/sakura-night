"""Turns a still of the wallpaper into real text (SVG) and adds the samurai's little day. usage: build_scene.py still.png out.ts preview.svg"""
import sys, colorsys
from html import escape
from PIL import Image, ImageFilter
src, out, prev = sys.argv[1:4]
W, H, CW, CH = 1600, 1000, 10, 18; FS = round(CW / .5498, 2)
im = Image.open(src).convert("RGB").filter(ImageFilter.MaxFilter(5)).resize((W // CW, H // CH), Image.BOX); cols, rows = im.size
PAL = {"w": "#ffe3f0", "p": "#ff8cc8", "d": "#a8407c", "m": "#74305f", "v": "#33235e", "r": "#8a2f3c"}
RAMP = " .:-=+*%#&@"
import random; random.seed(4)
layers = {k: [[" "] * cols for _ in range(rows)] for k in PAL}
for y in range(rows):
    for x in range(cols):
        r, g, b = im.getpixel((x, y)); l = (.3 * r + .5 * g + .2 * b) / 255; h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        if v < .17: continue
        k = "w" if l > .66 else "p" if v > .72 else "d" if v > .42 else "v" if .6 < h < .78 else "r" if (h < .03 or h > .97) and s > .6 else "m"
        i = min(10, 1 + int(v * 10)); layers[k][y][x] = RAMP[max(1, i - random.randint(0, 1))]
body = []
for k, L in layers.items():
    t = []
    for y, row in enumerate(L):
        s = "".join(row).rstrip(); n = len(s) - len(s.lstrip()); s = s.strip()
        if s: t.append(f'<text x="{n * CW}" y="{(y + 1) * CH}">{escape(s).replace(" ", chr(160))}</text>')
    body.append(f'<g fill="{PAL[k]}">{"".join(t)}</g>')
# ---- the samurai: hand-drawn frames. Colours: h hat, s skin, r robe, b trousers, k blade, c cat, o cat orange, z sleep, l love
C = {"h": "#ffd678", "s": "#ffd2b0", "r": "#ff4a63", "b": "#8c9bff", "k": "#e6f2ff", "c": "#fff0f5", "o": "#ffa04d", "z": "#c9b8ff", "l": "#ff8cc8"}
hat, face = ("h", 3, "_/^\\_"), ("s", 4, "(o_)")
legs = [("b", 4, "/HH\\"), ("b", 3, "_/  \\_")]
def art(*lines):  # each line is a list of (colour, column, text); bottom-aligned on 7 rows
    o = []
    for i, ln in enumerate(lines):
        for c, x, t in ln: o.append(f'<text x="{x * 8}" y="{(7 - len(lines) + i) * 15}" fill="{C[c]}">{escape(t).replace(" ", chr(160))}</text>')
    return "".join(o)
F = {
 "guard": art([hat], [face], [("r", 3, "/##\\__")], [("r", 4, "|##|"), ("h", 4, "=")], [legs[0]], [legs[1]]),
 "raise": art([hat], [face, ("r", 2, "_")], [("r", 2, "\\###\\")], [("r", 4, "|##|"), ("h", 4, "=")], [legs[0]], [legs[1]]),
 "cut": art([hat], [face], [("r", 3, "/##\\__")], [("r", 4, "|##|"), ("h", 4, "=")], [("b", 4, "/HH\\")], [("b", 2, "_/   \\_")]),
 "sit": art([hat], [face], [("r", 3, "/##\\")], [("r", 3, "|##|"), ("b", 2, "("), ("b", 7, "_)")]),
 "eat1": art([hat], [face], [("r", 3, "/##\\_"), ("c", 8, "\\_/")], [("r", 3, "|##|"), ("b", 2, "("), ("b", 7, "_)")]),
 "eat2": art([hat], [face, ("c", 8, "\\_/"), ("h", 9, "/")], [("r", 3, "/##\\/")], [("r", 3, "|##|"), ("b", 2, "("), ("b", 7, "_)")]),
 "pet1": art([("l", 14, "\u2665")], [hat], [face], [("r", 3, "/##\\___"), ("s", 10, "_")], [("r", 3, "|##|"), ("b", 2, "("), ("b", 7, "_)")]),
 "pet2": art([("l", 16, "\u2665")], [hat, ("l", 13, "\u2665")], [face], [("r", 3, "/##\\____"), ("s", 11, "_")], [("r", 3, "|##|"), ("b", 2, "("), ("b", 7, "_)")]),
 "sleep1": art([("z", 4, "z")], [("h", 0, "_/^")], [("s", 0, "(-_)"), ("r", 4, "####"), ("b", 8, "HHH=_")]),
 "sleep2": art([("z", 7, "Z")], [("z", 4, "z"), ("h", 0, "_/^")], [("s", 0, "(-_)"), ("r", 4, "####"), ("b", 8, "HHH=_")]),
}
CAT = {"cat": art([("o", 1, "/\\_/\\")], [("c", 0, "( o.o )"), ("o", 8, "/")], [("c", 1, "> ^ <"), ("o", 6, "__/")]),
       "cat2": art([("o", 1, "/\\_/\\")], [("c", 0, "( ^.^ )"), ("o", 8, "\\")], [("c", 1, "> ^ <"), ("o", 6, "__/")]),
       "nap": art([("o", 1, "/\\_/\\___")], [("c", 0, "( -.- )"), ("o", 7, "__)~")])}
T = 74
day = [("guard", 2.5), ("raise", 1.6), ("cut", 2.4)] * 3 + [("guard", 1.5), ("sit", 2)] + [("eat1", 1.6), ("eat2", 1.6)] * 4 + [("sit", 1.5)] + [("pet1", 1.4), ("pet2", 1.4)] * 6 + [("sit", 1)] + [("sleep1", 2), ("sleep2", 2)] * 4
used = sum(d for _, d in day); day.append(("sit", T - used)); assert T - used > 0, used
catday = [("cat", 3), ("cat2", 3)] * 4 + [("cat", 12.8)]
t = 0; pets = None
for n, d in day:
    if n == "pet1" and pets is None: pets = t
    if n.startswith("sleep"): nap = t; break
    t += d
catday = [("cat", pets), ("cat2", nap - pets), ("nap", T - nap)]
FADE = lambda a, b: .14 if b == "cut" else .9 if b.startswith("sleep") or a.startswith("sleep") or b in ("cat", "nap") else .5
def frames(sched, defs, rest):
    """Frames melt into each other: the new one fades in on top before the old one leaves, so he never blinks."""
    sched = [list(x) for x in sched]; css, g = [], []; n_ = len(sched)
    for n, a in defs.items():
        k, t = [], 0
        for i, (m, d) in enumerate(sched):
            nxt = sched[(i + 1) % n_][0]; prv = sched[i - 1][0]
            if m == n and not (prv == n): f = min(FADE(prv, n), d * .45); k += [(t, 0), (t + f * .7, 1)]
            if m == n and not (nxt == n): f = min(FADE(n, nxt), sched[(i + 1) % n_][1] * .7); k += [(t + d + f * .3, 1), (t + d + f, 0)]
            t += d
        k = sorted((round(a_ % T, 3), v) for a_, v in k); first = k[-1][1] if k else 0
        css.append(f"@keyframes {n}{{0%{{opacity:{first}}}" + "".join(f"{a_ / T * 100:.2f}%{{opacity:{v}}}" for a_, v in k if a_ > 0) + f"100%{{opacity:{first}}}}}.{n}{{animation:{n} {T}s linear infinite}}")
        g.append(f'<g class="{n}" opacity="{int(n == rest)}">{a}</g>')
    return "".join(css), "".join(g)
# the katana is one piece that swings on its own: (x, y, angle, visible), seconds the swing takes
SW = {"guard": (84, 40, -48, 1, .9), "raise": (14, 30, -128, 1, 1.1), "cut": (76, 43, 16, 1, .2)}
kk, t, cur = [], 0, SW["guard"]
fmt = lambda v, o=None: f"transform:translate({v[0]}px,{v[1]}px) rotate({v[2]}deg);opacity:{v[3] if o is None else o}"
for n, d in day:
    nx = SW.get(n, (*cur[:3], 0, .8))
    if nx[:4] != cur[:4]: kk.append(f"{t / T * 100:.2f}%{{{fmt(cur)};animation-timing-function:{'cubic-bezier(.5,0,.9,.6)' if n == 'cut' else 'cubic-bezier(.45,0,.25,1)'}}}{(t + nx[4]) / T * 100:.2f}%{{{fmt(nx)}}}"); cur = nx
    t += d
g0 = SW["guard"]
swcss = (f"@keyframes sw{{0%{{{fmt(g0, 0)}}}1%{{{fmt(g0)}}}{''.join(kk)}99%{{{fmt(g0, 0)}}}100%{{{fmt(g0, 0)}}}}}.sw{{animation:sw {T}s linear infinite}}"
         "@keyframes br{from{transform:translateY(0)}to{transform:translateY(1.6px)}}.br{animation:br 2.1s ease-in-out infinite alternate}.bc{animation:br 1.7s ease-in-out -.6s infinite alternate}")
sword = f'<g class="sw"><text x="0" y="5" fill="{C["k"]}" letter-spacing="-2.2">=-------</text></g>'
c1, g1 = frames(day, F, "guard"); c2, g2 = frames(catday, CAT, "cat")
pet = []; pcss = "@keyframes f1{from{transform:translate(0,0)}to{transform:translate(-520px,1100px)}}@keyframes f2{from{transform:translate(0,0)}to{transform:translate(-260px,1100px)}}"
for i in range(16):
    x, y, d = random.randint(300, 1900), random.randint(60, 900), random.randint(26, 48)
    pet.append(f'<text x="{x}" y="-40" font-size="{random.choice((14, 18, 24))}" opacity=".75" fill="{random.choice(("#ff8cc8", "#ffc2df", "#ffe3f0"))}" style="animation:f{1 + i % 2} {d}s linear -{random.randint(0, d)}s infinite">{random.choice("\u273f\u2740*")}</text>')
svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMaxYMid slice"><style>text{{font-family:Consolas,monospace;white-space:pre}}{c1}{c2}{swcss}{pcss}</style>'
       f'<rect width="{W}" height="{H}" fill="#07030f"/><g font-size="{FS}">{"".join(body)}</g><g transform="translate(1276 566) scale(.95)" font-size="14.55" font-weight="bold"><g class="br">{g1}{sword}</g><g transform="translate(96 14)"><g class="bc">{g2}</g></g></g><g>{"".join(pet)}</g></svg>')
open(prev, "w", encoding="utf-8").write(svg)
open(out, "w", encoding="utf-8").write("// made by SakuraAsciiWallpaper/claude-theme/build_scene.py\nexport const SCENE = " + __import__("json").dumps(svg, ensure_ascii=False) + "\n"); print(len(svg), "chars, spare seconds", round(T - used, 1))
