/* ASCII Sakura Night — WebGL2 live wallpaper.
 * Every visible shape (tree, blossoms, moon, clouds, hills, shrine, water, petals) is a glyph
 * instance drawn from a character atlas. No images are used.
 */
'use strict';
(function () {
  // ------------------------------------------------------------------ config
  const QUAL = [
    { name: 'Low', rows: 72, petals: 420 },
    { name: 'Medium', rows: 92, petals: 700 },
    { name: 'High', rows: 112, petals: 1000 },
    { name: 'Ultra', rows: 140, petals: 1350 },
    { name: 'Extreme', rows: 180, petals: 1800 },
  ];
  const embed = document.documentElement.dataset.sakura; // settings when the scene sits behind someone else's page
  const params = new URLSearchParams(embed === undefined ? location.search : embed);
  const num = (k, d) => { const v = params.get(k); if (v === null || v === '') return d; const n = parseFloat(v); return isFinite(n) ? n : d; };
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const CFG = {
    quality: clamp(Math.round(num('quality', 2)), 0, 4),
    petals: clamp(num('petals', 100), 0, 300) / 100,
    wind: clamp(num('wind', 100), 0, 300) / 100,
    speed: clamp(num('speed', 100), 5, 300) / 100,
    bloom: num('glow', 1) !== 0,
    fps: clamp(num('fps', 0), 0, 360),
    treeX: clamp(num('treeX', 50), 30, 70) / 100,
    reduced: num('calm', 0) !== 0,
    samurai: num('samurai', 1) !== 0,
    paused: num('paused', 0) !== 0,
    seed: Math.round(num('seed', 1337)),
    debug: num('debug', 0) !== 0,
    scale: clamp(num('scale', 100), 40, 100) / 100,
    cycle: clamp(num('cycle', 360), 20, 7200), // seconds for one full day and night
    tod: clamp(num('tod', 0), 0, 1),           // where in the cycle to start (0 = sunrise, 0.3 = midday, 0.58 = sunset, 0.8 = deep night)
    adv: clamp(Math.round(num('adv', 0)), 0, 5), // 1..5 = always the same adventure, 0 = a new one every day
  };

  const canvas = document.getElementById('sakura-bg') || document.getElementById('c');
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl && embed !== undefined) return;
  if (!gl) { document.body.innerHTML = '<p style="color:#f9a9c9;font:16px monospace;padding:2em">WebGL2 is not available.</p>'; return; }

  // ------------------------------------------------------------------ helpers
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function ih(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  function makeNoise(rng) {
    const perm = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
    const p = []; for (let i = 0; i < 256; i++) p.push(i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    for (let i = 0; i < 256; i++) { const a = rng() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    function n2(x, y) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
      const u = fade(xf), v = fade(yf);
      const aa = perm[perm[X] + Y], ab = perm[perm[X] + Y + 1], ba = perm[perm[X + 1] + Y], bb = perm[perm[X + 1] + Y + 1];
      const x1 = lerp(gx[aa] * xf + gy[aa] * yf, gx[ba] * (xf - 1) + gy[ba] * yf, u);
      const x2 = lerp(gx[ab] * xf + gy[ab] * (yf - 1), gx[bb] * (xf - 1) + gy[bb] * (yf - 1), u);
      return lerp(x1, x2, v) * 1.414;
    }
    function fbm(x, y, o) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < (o || 4); i++) { s += a * n2(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }
    return { n2, fbm };
  }
  function vnoise1(t, salt) { const i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return lerp(ih(i, 7, salt), ih(i + 1, 7, salt), u); }
  function ramp(stops) {
    const S = stops.map(([t, h]) => [t, parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255]);
    return function (t, out) {
      t = clamp(t, 0, 1); let i = 0; while (i < S.length - 2 && t > S[i + 1][0]) i++;
      const a = S[i], b = S[i + 1], k = (t - a[0]) / (b[0] - a[0] || 1);
      out[0] = a[1] + (b[1] - a[1]) * k; out[1] = a[2] + (b[2] - a[2]) * k; out[2] = a[3] + (b[3] - a[3]) * k; return out;
    };
  }
  const blossomRamp = ramp([[0, '#14030f'], [0.15, '#3a0727'], [0.3, '#760f47'], [0.45, '#b81c6c'], [0.58, '#ec3f90'], [0.7, '#ff72b0'], [0.82, '#ffa6cf'], [0.92, '#ffd6ea'], [1, '#fff6fb']]);
  const barkRamp = ramp([[0, '#0b0408'], [0.15, '#1d0812'], [0.3, '#360c1f'], [0.46, '#561431'], [0.6, '#7e1f47'], [0.74, '#b23266'], [0.87, '#e8609a'], [1, '#ffaed0']]);

  // ------------------------------------------------------------------ glyph atlas
  const GLYPHS = Array.from(" .,'`:;-_~^\"=+*!|/\\()<>[]{}ivxocsnuaeO08&%$#@BWMH·•°✿❀❁✾❃✽✦✧❋∙´‘’♥zZ♪♫").concat(['P1', 'P2', 'P3', 'BLK']);
  const GI = {}; GLYPHS.forEach((g, i) => { GI[g] = i; });
  const ATLAS_COLS = 16, CELL = 64, ATLAS_ROWS = Math.ceil(GLYPHS.length / ATLAS_COLS);
  function buildAtlas() {
    const cv = document.createElement('canvas'); cv.width = ATLAS_COLS * CELL; cv.height = ATLAS_ROWS * CELL;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    GLYPHS.forEach((g, i) => {
      const x = (i % ATLAS_COLS) * CELL + CELL / 2, y = Math.floor(i / ATLAS_COLS) * CELL + CELL / 2;
      cx.save(); cx.fillStyle = '#fff';
      if (g === 'P1' || g === 'P2') { // cherry petal: oval with a notch at the tip
        cx.translate(x, y + 2); if (g === 'P2') cx.rotate(0.35);
        cx.beginPath(); cx.ellipse(0, 0, g === 'P1' ? 13 : 9, 22, 0, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = '#000'; cx.beginPath(); cx.moveTo(-5, -24); cx.lineTo(0, -14); cx.lineTo(5, -24); cx.closePath(); cx.fill();
      } else if (g === 'BLK') { // solid cell backing (one character cell)
        cx.fillRect(x - 18, y - 30, 36, 60);
      } else if (g === '♥') { // drawn by hand: fonts may swap in a colour emoji
        cx.beginPath(); cx.moveTo(x, y + 20); cx.bezierCurveTo(x - 34, y - 4, x - 18, y - 28, x, y - 9); cx.bezierCurveTo(x + 18, y - 28, x + 34, y - 4, x, y + 20); cx.fill();
      } else if (g === 'P3') { // soft bokeh disc
        const gr = cx.createRadialGradient(x, y, 0, x, y, 26); gr.addColorStop(0, '#fff'); gr.addColorStop(0.6, '#999'); gr.addColorStop(1, '#000');
        cx.fillStyle = gr; cx.beginPath(); cx.arc(x, y, 26, 0, Math.PI * 2); cx.fill();
      } else {
        const ascii = g.charCodeAt(0) < 128;
        cx.font = ascii ? 'bold 50px Consolas, "Cascadia Mono", "Courier New", monospace' : '46px "Segoe UI Symbol", "Segoe UI", "DejaVu Sans", sans-serif';
        cx.fillText(g, x, y + 2);
      }
      cx.restore();
    });
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, cv);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 5);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }

  // ------------------------------------------------------------------ tree generation (world units, y down)
  const GROUND = 0.86;            // trunk base
  const WATER = GROUND + 0.075;   // water level
  const ENV = { cy: 0.33, rx: 0.8, ry: 0.3 };
  const L3 = (() => { const v = [-0.7, -0.55, 0.45]; const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; })();

  function generateTree(seed) {
    const rng = mulberry32(seed);
    const nz = makeNoise(mulberry32(seed ^ 0x5bd1e995));
    const segs = [], clusters = [], puffs = [];
    let bid = 0;
    const moundW = x => { const k = clamp((Math.abs(x) - 0.1) / 0.42, 0, 1.4), sm = k < 1 ? k * k * (3 - 2 * k) : 1 + (k - 1) * 0.6; return GROUND - 0.014 * Math.exp(-(x / 0.18) * (x / 0.18)) + (WATER - GROUND + 0.006) * sm + 0.014 * nz.n2(x * 7, 2.2) * (0.3 + sm) - 0.012 * Math.max(0, nz.n2(x * 15, 7.7)) + 0.004 * nz.n2(x * 31, 5.1); };
    function seg(ax, ay, bx, by, ra, rb, z, f0, f1, ph, s0, id, kind) {
      segs.push({ ax, ay, bx, by, ra, rb, z, f0, f1, ph, s0, len: Math.hypot(bx - ax, by - ay), id, kind });
    }
    function addCluster(x, y, z, flex, ph, tip) {
      const r = (tip ? 0.022 : 0.015) + rng() * 0.016;
      clusters.push({ x: x + (rng() - 0.5) * r * 0.7, y: y - r * 0.35 + (rng() - 0.5) * r * 0.5, r, z: z + (rng() - 0.5) * 0.07, flex, ph });
    }
    const wrapA = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

    function grow(x, y, ang, len, r, depth, z, flex, ph, maxDepth, s0) {
      const id = bid++;
      const nSteps = Math.max(2, Math.ceil(len / 0.012));
      const stepL = len / nSteps;
      const side = ang >= 0 ? 1 : -1;
      const ang0 = ang;
      const rEnd = Math.max(0.001, r * (depth < 1 ? 0.5 : 0.56));
      const nKids = depth >= maxDepth ? 0 : depth === 0 ? 4 : depth <= 2 ? 3 : 2;
      const kidAt = [];
      for (let k = 0; k < nKids; k++) kidAt.push(Math.max(1, Math.min(nSteps, Math.round(nSteps * (0.25 + 0.7 * (k + 0.25 + 0.5 * rng()) / nKids)))));
      let kidSide = rng() < 0.5 ? -1 : 1;
      let px = x, py = y, pr = r, pf = flex, s = s0;
      const turnSeed = rng() * 1000;
      for (let i = 1; i <= nSteps; i++) {
        const t = i / nSteps;
        let target;
        if (depth === 0) target = clamp(ang0 * 1.2 + side * 0.3, -1.5, 1.5);
        else if (depth === 1) target = clamp(ang0 + side * 0.22, -1.65, 1.65);
        else target = ang * 0.88 + side * 0.1;
        target += side * sstep(0.4, 0.85, Math.abs(px)) * (depth >= 2 ? 0.95 : depth === 1 ? 0.6 : 0.2);
        ang += (target - ang) * (depth <= 1 ? 0.07 : 0.035);
        ang += nz.n2(turnSeed + i * 0.37, depth * 3.1) * (depth === 0 ? 0.1 : 0.19);
        const ryb = py > ENV.cy ? ENV.ry * (1 + 0.75 * sstep(0.35, 0.8, Math.abs(px))) : ENV.ry * (1 - 0.18 * sstep(0.3, 0.85, Math.abs(px)));
        const ex = px / ENV.rx, ey = (py - ENV.cy) / ryb, e = ex * ex + ey * ey;
        if (e > 0.72 && depth >= 1) ang += wrapA(Math.atan2(-px, py - ENV.cy) - ang) * Math.min(0.55, (e - 0.72) * 0.4);
        if (py > 0.56 && depth >= 2 && Math.abs(px) < 0.3) ang += wrapA(-side * 0.2 - ang) * 0.08;
        const nx = px + Math.sin(ang) * stepL, ny = py - Math.cos(ang) * stepL;
        const nr = r + (rEnd - r) * t;
        const nf = pf + stepL / (nr * 14 + 0.003);
        seg(px, py, nx, ny, pr, nr, z, pf, nf, ph, s, id, 0);
        s += stepL;
        if (depth >= 2) {
          const p = depth === 2 ? 0.25 : depth === 3 ? 0.45 : 0.58;
          if (rng() < p) addCluster(nx, ny, z, nf, ph, false);
        }
        for (let k = 0; k < nKids; k++) if (kidAt[k] === i) {
          const ca = ang + kidSide * (0.36 + 0.5 * rng()) * (depth === 0 ? 1.15 : 1);
          kidSide = -kidSide;
          grow(nx, ny, ca, len * (0.5 + 0.24 * rng()), nr * (0.6 + 0.14 * rng()), depth + 1, z + (rng() - 0.5) * 0.055, nf, ph + (rng() - 0.5) * 1.1, maxDepth, s);
        }
        px = nx; py = ny; pr = nr; pf = nf;
      }
      if (depth >= 3 || (depth === 2 && rng() < 0.6)) addCluster(px, py, z, pf, ph, true);
    }

    // trunk: S-curved, several twisting strands plus a thin spiralling cord
    const nS = 4, topY = 0.44, baseR = 0.085, twist = 3.4, steps = 80;
    const axisX = s => 0.05 * Math.sin(s * 3.5 - 0.5) + 0.024 - 0.01 * s;
    const trunkR = s => baseR * (1 - 0.45 * s) * (1 + 0.85 * Math.exp(-s * 9));
    const ends = [], lows = [];
    for (let k = 0; k <= nS; k++) {
      const cord = k === nS;
      const id = bid++; let prev = null, s0 = 0;
      const th0 = k * Math.PI * 2 / nS + 0.35;
      for (let i = 0; i <= steps; i++) {
        const s = i / steps, y = GROUND + 0.012 - s * (GROUND + 0.012 - topY), R = trunkR(s);
        const th = cord ? 1.1 + s * 9.5 : th0 + twist * s + 0.25 * Math.sin(s * 9 + k);
        const off = cord ? R * 0.92 : R * 0.6;
        const cur = { x: axisX(s) + off * Math.sin(th), y, r: cord ? R * 0.16 : R * 0.5, z: off * Math.cos(th) + (cord ? 0.006 : 0), s };
        if (prev && (!cord || s < 0.9)) { seg(prev.x, prev.y, cur.x, cur.y, prev.r, cur.r, (prev.z + cur.z) / 2, prev.s * prev.s * 0.01, s * s * 0.01, 0, s0, id, 1); s0 += Math.hypot(cur.x - prev.x, cur.y - prev.y); }
        prev = cur;
        if (!cord && i === Math.round(steps * 0.62)) lows.push(cur);
      }
      if (!cord) ends.push(prev);
    }
    ends.sort((a, b) => a.x - b.x);
    const limbA = [-1.08, -0.4, 0.34, 1.02], limbL = [0.40, 0.33, 0.35, 0.42];
    ends.forEach((e, j) => grow(e.x, e.y, limbA[j] + (rng() - 0.5) * 0.12, limbL[j] * (0.92 + rng() * 0.16), e.r * 1.02, 0, e.z, 0.01, rng() * 6.28, 7, 0));
    { const e = ends[1], f = ends[2]; grow((e.x + f.x) / 2, Math.min(e.y, f.y), 0.05, 0.3, (e.r + f.r) * 0.45, 0, 0.03, 0.01, rng() * 6.28, 7, 0); }
    lows.sort((a, b) => a.x - b.x);
    grow(lows[0].x, lows[0].y, -1.3, 0.46, 0.019, 0, lows[0].z + 0.02, 0.02, rng() * 6.28, 7, 0);
    grow(lows[3].x, lows[3].y, 1.28, 0.48, 0.019, 0, lows[3].z + 0.02, 0.02, rng() * 6.28, 7, 0);

    // roots following the mound surface down to the water
    for (let k = 0; k < 18; k++) {
      const side = k % 2 ? 1 : -1, id = bid++;
      let x = axisX(0) + side * (0.02 + rng() * 0.1);
      let len = 0.1 + rng() * 0.26, r = 0.008 + rng() * 0.016;
      if (k < 4) { len += 0.14; r += 0.012; }
      const n = Math.ceil(len / 0.008), z = (rng() - 0.35) * 0.12;
      let y = moundW(x) - r * 0.4, s0 = 0;
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const nx = x + side * (len / n) * (0.75 + 0.5 * (nz.n2(id * 3.7 + i * 0.4, 9.1) + 1) * 0.5);
        const ny = Math.min(moundW(nx), WATER + 0.004) - r * (1 - t) * 0.45 + nz.n2(id + i * 0.5, 4.4) * 0.003;
        const r0 = r * (1 - (i - 1) / n * 0.88), r1 = r * (1 - t * 0.88);
        seg(x, y, nx, ny, r0, r1, z, 0, 0, 0, s0, id, 2);
        s0 += len / n; x = nx; y = ny;
        if (y >= WATER) break;
      }
    }

    let maxF = 1e-6; for (const s of segs) maxF = Math.max(maxF, s.f1); for (const c of clusters) maxF = Math.max(maxF, c.flex);
    const nf = f => Math.pow(clamp(f / maxF, 0, 1), 0.75);
    for (const s of segs) { s.f0 = nf(s.f0); s.f1 = nf(s.f1); }

    for (let i = clusters.length - 1; i >= 0; i--) {
      const cl = clusters[i];
      const m = nz.fbm(cl.x * 2.6 + 31, cl.y * 3.4 + 17, 3);
      if (m < -0.3 + (rng() - 0.5) * 0.08 || rng() < 0.08) clusters.splice(i, 1);
    }
    // canopy density field -> volumetric lighting
    const DG = 0.018, gx0 = -1.05, gy0 = -0.15, GW = Math.ceil(2.1 / DG), GH = Math.ceil(0.95 / DG);
    const dens = new Float32Array(GW * GH);
    for (const cl of clusters) {
      const cx = (cl.x - gx0) / DG, cy = (cl.y - gy0) / DG, rr = cl.r / DG * 1.6;
      for (let y = Math.max(0, Math.floor(cy - rr)); y <= Math.min(GH - 1, Math.ceil(cy + rr)); y++)
        for (let x = Math.max(0, Math.floor(cx - rr)); x <= Math.min(GW - 1, Math.ceil(cx + rr)); x++) {
          const d2 = ((x - cx) ** 2 + (y - cy) ** 2) / (rr * rr);
          if (d2 < 1) dens[y * GW + x] += (1 - d2) * (1 - d2);
        }
    }
    let dmax = 0; for (let i = 0; i < dens.length; i++) dmax = Math.max(dmax, dens[i]);
    const D = (x, y) => { const fx = clamp((x - gx0) / DG, 0, GW - 1.001), fy = clamp((y - gy0) / DG, 0, GH - 1.001); const ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy;
      return lerp(lerp(dens[iy * GW + ix], dens[iy * GW + ix + 1], u), lerp(dens[(iy + 1) * GW + ix], dens[(iy + 1) * GW + ix + 1], u), v) / dmax; };
    for (const cl of clusters) {
      cl.flex = nf(cl.flex);
      const e = 0.045;
      const gxd = D(cl.x + e, cl.y) - D(cl.x - e, cl.y), gyd = D(cl.x, cl.y + e) - D(cl.x, cl.y - e);
      let nx = -gxd, ny = -gyd; const nl = Math.hypot(nx, ny) + 0.05; nx /= nl; ny /= nl;
      const lam = clamp(nx * -0.55 + ny * -0.83, -1, 1);
      let above = 0; for (let k = 1; k <= 5; k++) above += D(cl.x - k * 0.012, cl.y - k * 0.03);
      const top = clamp((ENV.cy + 0.08 - cl.y) / ENV.ry, -1, 1);
      const big = nz.fbm(cl.x * 3.2 + 11, cl.y * 3.2 + 4, 3);
      cl.tone = clamp(0.5 + 0.3 * lam + 0.1 * top - 0.11 * above + 0.9 * cl.z + 0.16 * big, 0.04, 0.98);
      const pr = rng();
      cl.pal = pr < 0.14 ? 0.14 : pr < 0.24 ? -0.12 : (rng() - 0.5) * 0.08;
      const n = Math.round(3 + Math.pow(cl.r / 0.0085, 2) * 0.55);
      for (let k = 0; k < n; k++) {
        const a = rng() * Math.PI * 2, rr = cl.r * Math.sqrt(rng()) * 0.95;
        puffs.push({
          x: cl.x + Math.cos(a) * rr * 1.3, y: cl.y + Math.sin(a) * rr * 0.85,
          r: 0.005 + rng() * 0.006, z: cl.z + (1 - rr / cl.r) * cl.r * 0.6 + (rng() - 0.5) * 0.012,
          tone: cl.tone, pal: cl.pal, flex: cl.flex, ph: cl.ph, flower: rng() < 0.62, seed: rng() * 100, h: rng(),
        });
      }
    }
    // extra blossoms where the crown is thin: they borrow the sway of the nearest branch tip, so they move with the tree
    const fr = mulberry32(seed ^ 0x2f6e2b1);
    const thin = new Float32Array(GW * GH); for (let i = 0; i < thin.length; i++) thin[i] = dens[i] / dmax;
    const filled = new Float32Array(GW * GH);
    for (let k = 0, left = 760; k < 16000 && left > 0; k++) {
      const x = (fr() * 2 - 1) * ENV.rx * 0.84, y = ENV.cy + (fr() * 2 - 1) * ENV.ry * 0.86, e = Math.hypot(x / (ENV.rx * 0.84), (y - ENV.cy) / (ENV.ry * 0.86));
      if (e > 1 || y > ENV.cy + ENV.ry * (0.12 + 0.5 * Math.abs(x) / ENV.rx)) continue; // stays above the open space round the trunk
      const gi = clamp(Math.round((y - gy0) / DG), 0, GH - 1) * GW + clamp(Math.round((x - gx0) / DG), 0, GW - 1);
      let near = null, nd = 1e9; for (const cl of clusters) { const d = (cl.x - x) ** 2 + (cl.y - y) ** 2; if (d < nd) { nd = d; near = cl; } }
      if (nd > 0.02) continue;
      let ts = 0, tn = 0; for (const cl of clusters) { const d = (cl.x - x) ** 2 + (cl.y - y) ** 2; if (d < 0.0036) { ts += cl.tone; tn++; } }
      const dark = tn > 0 && ts / tn < 0.5; // dense but in the shade: needs flowers in front
      if (!dark && thin[gi] > 0.2) continue; if (dark && filled[gi] > 0.34) continue;
      left--;
      const R = 0.017 + fr() * 0.016, z = dark ? 0.06 + fr() * 0.06 : -0.03 + fr() * 0.07, big = nz.fbm(x * 5 + 3, y * 6 + 8, 3), tone = clamp(0.56 + 0.34 * big + 0.16 * (ENV.cy - y) / ENV.ry + (fr() - 0.5) * 0.2, 0.3, 0.86);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const q = gi + dy * GW + dx; if (q >= 0 && q < thin.length) { thin[q] += 0.16 / (1 + dx * dx + dy * dy); filled[q] += 0.16 / (1 + dx * dx + dy * dy); } }
      const n = Math.round(3 + Math.pow(R / 0.0085, 2) * 0.5);
      for (let j = 0; j < n; j++) { const a = fr() * Math.PI * 2, rr = R * Math.sqrt(fr()); puffs.push({ x: x + Math.cos(a) * rr * 1.3, y: y + Math.sin(a) * rr * 0.85, r: 0.005 + fr() * 0.006, z: z + (1 - rr / R) * R * 0.6, tone, pal: (fr() - 0.5) * 0.12, flex: near.flex, ph: near.ph, flower: fr() < 0.7, seed: fr() * 100, h: fr() }); }
    }
    // bounding box of everything that must stay on screen
    const bb = { x0: 1e9, x1: -1e9, y0: 1e9 };
    for (const s of segs) { const r = Math.max(s.ra, s.rb); bb.x0 = Math.min(bb.x0, s.ax - r, s.bx - r); bb.x1 = Math.max(bb.x1, s.ax + r, s.bx + r); bb.y0 = Math.min(bb.y0, s.ay - r, s.by - r); }
    for (const p of puffs) { bb.x0 = Math.min(bb.x0, p.x - p.r); bb.x1 = Math.max(bb.x1, p.x + p.r); bb.y0 = Math.min(bb.y0, p.y - p.r); }
    return { segs, clusters, puffs, nz, moundW, bb };
  }

  // ------------------------------------------------------------------ scene
  const STRIDE = 14; // x,y,glyph,scale | r,g,b,a | flex,phase,shim,kind | rot,flipX
  function dirGlyph(gx, gy, h) {
    let a = Math.atan2(-gy, gx) * 57.29578; if (a < 0) a += 180; if (a >= 180) a -= 180;
    if (a < 22 || a >= 158) return h < 0.18 ? '~' : h < 0.55 ? '-' : '_';
    if (a < 68) return '/'; if (a < 112) return h < 0.12 ? '!' : '|'; return '\\';
  }
  const BARK_DARK = ['#', '%', '@', '&', '8', '$', 'B', '#', '%'];
  const BARK_MID = ['%', '&', '#', 'x', '=', '*', '8', 's'];
  const BARK_LIGHT = ['*', '+', 'x', '%', '=', 's', ':', '&'];
  const BL_DARK = ['%', '&', '#', '@', '8', 'o', '*', 'e'];
  const BL_MID = ['o', '*', '@', '%', '&', 'e', 'c', '8', 'O', '*'];
  const BL_LIGHT = ['*', 'o', '+', '°', '•', '*', 'o', 'c'];
  const BL_EDGE = ["'", '`', ',', '.', '"', '^', '~', ':', '*', '´'];
  const FLOWERS = ['✿', '❀', '✿', '❁', '✾', '*', '@', '❀', '✽', '❃'];
  const ROCK = ['%', '#', '&', '@', '8', '$', '(', ')', 'o', 'B', '%', '#'];
  const MOON_RAMP = ['.', ':', '-', '=', '+', '*', '%', '#', '@'];
  const pick = (arr, h) => arr[Math.min(arr.length - 1, Math.floor(h * arr.length))];

  let TREE = null;
  function buildScene(W, H) {
    const t0 = performance.now();
    if (!TREE) TREE = generateTree(CFG.seed);
    const nz = TREE.nz, bb = TREE.bb;
    const rows = QUAL[CFG.quality].rows, ch = H / rows, cw = ch * 0.58, cols = Math.ceil(W / cw);
    // framing: whole tree inside [7%..87.5%] of the height and 78% of the width
    const waterY = H * 0.64, hz = 0.64;
    const U = Math.min((waterY - H * 0.05) / (WATER - bb.y0), (W * 0.78) / (bb.x1 - bb.x0));
    const cxPx = W * CFG.treeX - ((bb.x0 + bb.x1) / 2) * U;
    const wx = x => cxPx + x * U, wy = y => waterY + (y - WATER) * U;
    const baseX = wx(0.02), baseY = wy(GROUND);
    const N = cols * rows;
    const zb = new Float32Array(N).fill(-1e30);
    const data = new Float32Array(N * STRIDE);
    const used = new Uint8Array(N), lay = new Uint8Array(N);
    const back = new Float32Array(N * 4), hasBack = new Uint8Array(N);
    const setBack = (i, r, g, b, a) => { hasBack[i] = 1; back[i * 4] = r; back[i * 4 + 1] = g; back[i * 4 + 2] = b; back[i * 4 + 3] = a; };
    const col = [0, 0, 0];
    function put(i, glyph, sc, r, g, b, a, flex, ph, shim, kind, z, layer) {
      if (z <= zb[i]) return false;
      zb[i] = z; used[i] = 1; lay[i] = layer || 0;
      const c = i % cols, rr = (i / cols) | 0, o = i * STRIDE;
      data[o] = (c + 0.5) * cw; data[o + 1] = (rr + 0.5) * ch; data[o + 2] = GI[glyph] ?? 1; data[o + 3] = sc;
      data[o + 4] = r; data[o + 5] = g; data[o + 6] = b; data[o + 7] = a;
      data[o + 8] = flex; data[o + 9] = ph; data[o + 10] = shim; data[o + 11] = kind;
      data[o + 12] = 0; data[o + 13] = 1;
      return true;
    }

    // ---- environment profiles (screen space)
    const moon = { x: W * 0.14, y: H * 0.115, r: H * 0.075 };
    const tileF = (x, y, f, o) => { const t = x / W; return lerp(nz.fbm(x / W * f + o, y, 4), nz.fbm((x - W) / W * f + o, y, 4), t); };
    const farHill = new Float32Array(cols), nearHill = new Float32Array(cols), cliff = new Float32Array(cols), mound = new Float32Array(cols);
    for (let c = 0; c < cols; c++) {
      const px = (c + 0.5) * cw, xf = px / W;
      farHill[c] = H * (hz - 0.095 - 0.04 * (0.5 + 0.6 * nz.fbm(xf * 3.1 + 2, 0.3, 4)) - 0.03 * Math.exp(-Math.pow((xf - 0.82) / 0.07, 2)));
      nearHill[c] = H * (hz - 0.042 - 0.022 * (0.5 + 0.6 * nz.fbm(xf * 4.3 + 9, 1.7, 4)));
      let cl = Infinity;
      if (xf < 0.3) cl = H * (hz - 0.045 + 0.01 * nz.fbm(xf * 14, 5.5, 3)) + Math.pow(Math.max(0, (xf - 0.19) / 0.11), 1.6) * H * 0.06;
      if (xf > 0.76) cl = H * (hz - 0.075 + 0.012 * nz.fbm(xf * 12, 8.5, 3)) + Math.pow(Math.max(0, (0.87 - xf) / 0.11), 1.6) * H * 0.09;
      cliff[c] = Math.min(cl, waterY + 1);
      const xw = (px - cxPx) / U;
      mound[c] = Math.min(wy(TREE.moundW(xw)), waterY + 1);
    }
    const colOf = px => clamp(Math.floor(px / cw), 0, cols - 1);
    // torii (left) and pagoda (right)
    const tor = { x: W * 0.105, h: H * 0.105 }; tor.y = cliff[colOf(tor.x)];
    const pag = { x: W * 0.905, h: H * 0.15 }; pag.y = cliff[colOf(pag.x)];
    function toriiPart(px, py) {
      const h = tor.h, dx = px - tor.x, dy = tor.y - py, ax = Math.abs(dx);
      if (dy < -ch || dy > h * 1.1) return 0;
      const lift = Math.pow(ax / (h * 0.66), 3) * h * 0.09;
      if (ax < h * 0.66 && dy > h * 0.88 + lift && dy < h * 0.99 + lift) return 2;      // kasagi
      if (ax < h * 0.56 && dy > h * 0.8 && dy <= h * 0.88 + lift * 0.5) return 3;        // shimaki
      if (ax < h * 0.5 && dy > h * 0.6 && dy < h * 0.67) return 3;                       // nuki
      const pw = h * 0.05 * (1.2 - 0.3 * dy / h);
      if (Math.abs(ax - h * 0.33) < Math.max(pw, cw * 0.6) && dy < h * 0.88) return 1;   // pillars
      if (ax < h * 0.035 && dy >= h * 0.67 && dy <= h * 0.8) return 1;
      return 0;
    }
    function pagodaPart(px, py) {
      const h = pag.h, dx = px - pag.x, ax = Math.abs(dx);
      let y0 = pag.y;
      if (py > y0 + ch || py < y0 - h * 1.25) return 0;
      if (py > y0 - h * 0.05) return ax < h * 0.36 ? 4 : 0; // platform
      y0 -= h * 0.05;
      for (let i = 0; i < 3; i++) {
        const w = h * (0.25 - 0.05 * i), bh = h * (0.17 - 0.02 * i), rh = h * 0.1;
        const bodyTop = y0 - bh;
        if (py <= y0 && py > bodyTop) { if (ax < w) return (ax < w * 0.75 && py > bodyTop + bh * 0.3 && py < y0 - bh * 0.2) ? (Math.floor(dx / (cw * 1.5)) % 2 === 0 ? 5 : 1) : 1; return 0; }
        const roofTop = bodyTop - rh;
        if (py <= bodyTop && py > roofTop) {
          const t = (bodyTop - py) / rh, half = lerp(w * 1.75, w * 0.55, t) + (t < 0.35 ? (1 - t / 0.35) * w * 0.15 : 0);
          if (ax < half) return ax > half - cw * 1.2 ? (dx < 0 ? 6 : 7) : (t < 0.25 ? 8 : 9);
          return 0;
        }
        y0 = roofTop;
      }
      if (py <= y0 && py > y0 - h * 0.2 && ax < Math.max(h * 0.012, cw * 0.4)) return 10; // spire
      return 0;
    }

    // ---- environment fill
    const moonList = [];
    const BK = [0.018, 0.006, 0.02]; // silhouette backing colour
    for (let r = 0; r < rows; r++) {
      const py = (r + 0.5) * ch, yN = py / H;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c, px = (c + 0.5) * cw, h = ih(c, r, 1), h2 = ih(c, r, 2);
        const dxb = (px - baseX) / U;
        if (py >= waterY) { // water surface
          const depth = (py - waterY) / (H - waterY);
          const under = Math.exp(-dxb * dxb / 0.12);
          const moonCol = Math.exp(-Math.pow((px - moon.x) / (moon.r * 0.9), 2));
          const pagCol = Math.exp(-Math.pow((px - pag.x) / (pag.h * 0.3), 2)), torCol = Math.exp(-Math.pow((px - tor.x) / (tor.h * 0.35), 2));
          const treeCol = Math.exp(-Math.pow((px - cxPx - (bb.x0 + bb.x1) / 2 * U) / (U * 0.42), 2));
          const fall = 1 - depth * 0.55, h3 = ih(c, r, 7);
          const lc = (moonCol * 1.1 + pagCol * 0.9 + torCol * 0.5 + treeCol * 0.55) * fall;
          if (h3 < 0.012 + 0.2 * lc) { // shimmering light reflections (glints that twinkle)
            const src = moonCol * 1.1 >= Math.max(pagCol * 0.9, treeCol * 0.55, torCol * 0.5) ? 0 : pagCol * 0.9 >= treeCol * 0.55 && pagCol >= torCol ? 1 : torCol * 0.5 > treeCol * 0.55 ? 1 : 2;
            const b = (0.7 + 0.6 * ih(c, r, 8)) * (0.55 + 0.45 * fall);
            const rgb = src === 0 ? [0.95, 0.88, 1.0] : src === 1 ? [1.0, 0.62, 0.55] : [1.0, 0.45, 0.75];
            put(i, pick(['-', '~', '_', '=', '-', '·'], ih(c, r, 9)), 0.9 + 0.3 * h3, rgb[0] * b, rgb[1] * b, rgb[2] * b, 0.95, 1.0, ih(c, r, 12) * 6.28, 0, 1, -0.9e8, 1);
            continue;
          }
          if (h < 0.015 + 0.05 * under * (1 - depth * 0.5)) {
            blossomRamp(0.55 + 0.35 * h2, col); const k = 0.35 + 0.75 * under;
            put(i, pick(['-', '~', '_', '.', '='], h2), 1, col[0] * k, col[1] * k, col[2] * k, 0.85, 0.7, h2 * 6.28, h * 40, 5, -1e8, 1);
          } else if (h < 0.06 + 0.22 * moonCol) {
            const k = moonCol > 0.3 && h > 0.2 ? 3.2 : 1.4;
            put(i, pick(['~', '-', '_', '~', '.', '-', '='], h2), 1, 0.13 * k, 0.08 * k, 0.24 * k, 0.6, 0.4, h2 * 6.28, h * 40, 5, -1e9, 1);
          }
          continue;
        }
        const mt = mound[c];
        if (py >= mt) { // island mound under the tree
          const below = (py - mt) / U, top = below < ch / U * 1.2;
          const glow = Math.exp(-dxb * dxb / 0.04 - Math.pow((py - baseY) / (0.07 * U), 2));
          const carpet = 0.08 + 0.3 * Math.exp(-dxb * dxb / 0.06) * Math.exp(-below / 0.025);
          if (h2 < carpet) {
            blossomRamp(0.5 + 0.4 * ih(c, r, 3) + 0.15 * glow, col); const k = 0.55 + 0.6 * glow;
            put(i, pick(['✿', '*', "'", ',', '.', 'o', '°', '❀', '`', '*'], ih(c, r, 4)), 0.8 + 0.4 * h, col[0] * k, col[1] * k, col[2] * k, 0.95, 0.35, ih(c, r, 5) * 6.28, 0, 1, -1e8, 1);
          } else {
            const n = nz.fbm(px / U * 22, py / U * 22, 3);
            const tone = 0.22 + 0.55 * glow + (top ? 0.2 : 0) + 0.14 * n - 0.12 * Math.min(1, below / 0.06);
            barkRamp(tone, col);
            put(i, top ? pick(['_', '~', '-', '^', '.'], h) : pick(ROCK, h), 1, col[0], col[1], col[2], 0.95, 0, 0, 0, 1, -1e8, 1);
          }
          setBack(i, BK[0], BK[1], BK[2], 0.92);
          continue;
        }
        const cl = cliff[c];
        if (py >= cl) { // foreground cliffs (left/right)
          const top = py - cl < ch * 1.2;
          const n = nz.fbm(px / H * 18, py / H * 18, 3);
          const k = top ? 2.4 : 1.25 + 0.5 * n;
          put(i, top ? pick(['_', '^', '~', '-', '/'], h) : pick(ROCK, h), 1, 0.2 * k, 0.06 * k, 0.17 * k, 0.9, 0.05, h * 6.28, 0, 1, -1e8, 1);
          setBack(i, BK[0], BK[1], BK[2], 0.94);
          continue;
        }
        const tp = toriiPart(px, py);
        if (tp) {
          const rim = clamp((px - tor.x) / (tor.h * 0.7), 0, 1);
          const k = 1 + 2.2 * rim;
          put(i, tp === 1 ? pick(['|', '#', 'H', '|'], h) : tp === 2 ? pick(['=', '#', '='], h) : '=', 1, 0.3 * k, 0.05 * k, 0.12 * k, 1, 0, 0, 0, 1, -5e7, 1);
          setBack(i, BK[0], BK[1], BK[2], 0.96);
          continue;
        }
        const pp = pagodaPart(px, py);
        if (pp) {
          let g = '#', r0 = 0.24, g0 = 0.06, b0 = 0.16, tw = 0;
          if (pp === 4) g = pick(['=', '_', '#'], h);
          else if (pp === 5) { g = pick(['#', 'H', '+'], h); r0 = 1.0; g0 = 0.45; b0 = 0.62; tw = 0.35; }
          else if (pp === 6) { g = '/'; r0 = 0.6; g0 = 0.18; b0 = 0.38; }
          else if (pp === 7) { g = '\\'; r0 = 0.6; g0 = 0.18; b0 = 0.38; }
          else if (pp === 8) { g = pick(['_', '=', '-'], h); r0 = 0.5; g0 = 0.14; b0 = 0.3; }
          else if (pp === 9) g = pick(['^', '#', '=', '%'], h);
          else if (pp === 10) { g = h < 0.3 ? '+' : '|'; r0 = 0.5; g0 = 0.15; b0 = 0.3; }
          else g = pick(['#', 'H', '|', '#'], h);
          put(i, g, 1, r0, g0, b0, 1, tw, h * 6.28, 0, 1, -5e7, 1);
          setBack(i, pp === 5 ? 0.25 : BK[0], pp === 5 ? 0.06 : BK[1], pp === 5 ? 0.12 : BK[2], 0.96);
          continue;
        }
        if (py >= nearHill[c]) {
          const d = (py - nearHill[c]) / H;
          if (d < 0.005) put(i, pick(['_', '^', '-', '~', '.'], h2), 1, 0.42, 0.2, 0.55, 0.8, 0.1, h * 6.28, 0, 1, -1e9, 0);
          else put(i, pick(['%', '#', ':', '&', '.', '8', ';', '^'], h2), 1, 0.26, 0.1, 0.32, 0.65 * Math.exp(-d / 0.08) + 0.15, 0, 0, 0, 1, -1e9, 0);
          if (d < 0.012 && h2 < 0.06) { blossomRamp(0.5, col); put(i, pick(['*', '.', 'o', '✿'], h), 0.8, col[0] * 0.7, col[1] * 0.7, col[2] * 0.7, 0.9, 0.4, h2 * 6.28, 0, 1, -0.9e9, 0); }
          setBack(i, 0.03, 0.01, 0.04, 0.9);
          continue;
        }
        if (py >= farHill[c]) {
          const d = (py - farHill[c]) / H;
          if (d < 0.005) put(i, pick(['_', '^', '-', '.'], h2), 1, 0.36, 0.22, 0.55, 0.65, 0.1, h * 6.28, 0, 1, -1e9, 0);
          else put(i, pick([':', '.', "'", '`', ',', '%', '^'], h2), 1, 0.24, 0.14, 0.42, 0.55 * Math.exp(-d / 0.06) + 0.12, 0, 0, 0, 1, -1e9, 0);
          if (h2 < 0.005) put(i, '.', 0.9, 1.0, 0.55, 0.7, 0.9, 0.9, h * 6.28, 0, 1, -0.9e9, 0);
          setBack(i, 0.06, 0.025, 0.08, 0.85);
          continue;
        }
        // moon
        const mx = (px - moon.x) / moon.r, my = (py - moon.y) / moon.r, md = Math.hypot(mx, my);
        if (md < 1.0) {
          const mz = Math.sqrt(1 - md * md);
          const lam = Math.max(0, mx * -0.62 + my * -0.15 + mz * 0.62);
          const crater = nz.fbm(mx * 3 + 40, my * 3 + 40, 4);
          let b = clamp(Math.pow(lam, 0.8) * (0.8 + 0.5 * crater), 0, 1);
          if (md > 0.88) b = Math.max(b, 0.55);
          const mxp = (c + 0.5) * cw, myp = (r + 0.5) * ch;
          moonList.push([mxp, myp, GI.BLK, 1, (0.07 + 0.05 * b) * 0.92, (0.05 + 0.035 * b) * 0.92, (0.09 + 0.05 * b) * 0.92, 0.92, 0, 0, 0, 7, 0, 1]);
          moonList.push([mxp, myp, GI[pick(MOON_RAMP, clamp(b, 0, 0.999))], 1.05, 1.7 * b + 0.14, 1.45 * b + 0.1, 1.6 * b + 0.16, 1, 0.05, h * 6.28, 0, 7, 0, 1]);
        }
        // sky: stars and faint dust
        const starP = yN < hz - 0.06 ? 0.0045 * (1 - yN / (hz - 0.06)) : 0;
        if (h < starP) {
          const k = 0.55 + 0.45 * h2;
          put(i, pick(['·', '✦', '+', '*', '.', '✧', '·'], h2), 0.8 + 0.5 * ih(c, r, 11), 0.85 * k, 0.8 * k, 1.0 * k, 0.9, 0.85, ih(c, r, 10) * 6.28, -9, 1, -1e9, 0);
        } else if (h < 0.02) {
          put(i, pick(['.', '`', "'", ','], h2), 1, 0.13, 0.1, 0.24, 0.3, 0.35, h2 * 6.28, -9, 1, -1e9, 0);
        }
      }
    }

    // ---- branches, trunk, roots
    for (const s of TREE.segs) {
      const ax = wx(s.ax), ay = wy(s.ay), bx = wx(s.bx), by = wy(s.by);
      const ra = s.ra * U, rb = s.rb * U;
      const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1e-6, len = Math.sqrt(len2);
      const nx = -dy / len, ny = dx / len;
      const thin = 0.5 * (Math.abs(nx) * cw + Math.abs(ny) * ch);
      const rmax = Math.max(ra, rb, thin) + 1;
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - rmax) / cw)), c1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx) + rmax) / cw));
      const r0 = Math.max(0, Math.floor((Math.min(ay, by) - rmax) / ch)), r1 = Math.min(rows - 1, Math.floor((Math.max(ay, by) + rmax) / ch));
      const perp = dirGlyph(nx / cw, ny / ch, 0.4);
      for (let r = r0; r <= r1; r++) {
        const py = (r + 0.5) * ch;
        if (py >= waterY) continue;
        for (let c = c0; c <= c1; c++) {
          const px = (c + 0.5) * cw;
          let t = ((px - ax) * dx + (py - ay) * dy) / len2; t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ox = px - (ax + dx * t), oy = py - (ay + dy * t);
          const d = Math.hypot(ox, oy), rad = ra + (rb - ra) * t;
          const thr = Math.max(rad, thin * 0.98);
          if (d > thr) continue;
          if (s.kind === 1 && py > mound[c] + ch * 0.6) continue;
          const v = clamp((ox * nx + oy * ny) / thr, -1, 1), vv = Math.abs(v);
          const bump = Math.sqrt(Math.max(0, 1 - vv * vv));
          const z = s.z + bump * (rad / U) + (s.kind === 0 ? 0.035 : 0);
          const i = r * cols + c;
          if (z <= zb[i]) continue;
          const along = s.s0 + t * s.len;
          const n3x = nx * v, n3y = ny * v;
          const lam = Math.max(0, n3x * L3[0] + n3y * L3[1] + bump * L3[2]);
          const rim = Math.pow(Math.max(0, n3x * 0.75 + n3y * 0.66), 2) * (1 - bump * 0.4);
          const baseGlow = Math.exp(-Math.pow((py - baseY) / (0.12 * U), 2)) * (s.kind === 0 ? 0.3 : 1);
          const h = ih(c, r, 21);
          const flex = s.f0 + (s.f1 - s.f0) * t;
          let g, tone;
          if (rad < ch * 0.7) {
            const frac = ((oy / ch) + 0.5);
            g = dirGlyph(dx / cw, dy / ch, Math.abs(dy) < Math.abs(dx) * 0.4 ? frac : h);
            tone = 0.36 + 0.2 * lam + 0.1 * (h - 0.5) + (s.kind === 2 ? 0.15 * baseGlow : 0);
          } else {
            const grain = nz.n2(along * 55 + s.id * 7.3, v * 2.2 + s.id);
            const lent = nz.n2(along * 150 + s.id, v * 1.3 + s.id * 3.1);
            tone = 0.12 + 0.95 * Math.pow(lam, 1.3) * (0.8 + 0.2 * grain) + (0.45 + 0.5 * baseGlow) * rim + 0.18 * baseGlow;
            if (vv > 0.8) { g = dirGlyph(dx / cw, dy / ch, h); tone *= 0.45; }
            else if (lent > 0.42) { g = perp === '-' || perp === '_' || perp === '~' ? '=' : perp; tone += 0.08; }
            else {
              const gr = Math.sin(v * 7.5 + grain * 3.2 + along * 1.5);
              if (gr > 0.78) { g = dirGlyph(dx / cw, dy / ch, h); tone *= 0.8; }
              else g = tone < 0.38 ? pick(BARK_DARK, h) : tone < 0.62 ? pick(BARK_MID, h) : pick(BARK_LIGHT, h);
            }
          }
          barkRamp(tone * 1.2 + 0.1, col);
          const sh = 1 - sstep(0.15, 0.5, tone);
          put(i, g, 1, col[0] + 0.03 * sh, col[1] + 0.01 * sh, col[2] + 0.07 * sh, 1, flex, s.ph, 0, 0, z, 1);
        }
      }
    }

    // ---- blossoms
    const decor = [], blossomPts = [];
    for (const p of TREE.puffs) {
      const x0 = wx(p.x), y0 = wy(p.y), R = Math.max(p.r * U, ch * 0.5);
      const c0 = Math.max(0, Math.floor((x0 - R) / cw)), c1 = Math.min(cols - 1, Math.floor((x0 + R) / cw));
      const r0 = Math.max(0, Math.floor((y0 - R) / ch)), r1 = Math.min(rows - 1, Math.floor((y0 + R) / ch));
      let centerWon = -1, best = 1e9;
      for (let r = r0; r <= r1; r++) {
        const py = (r + 0.5) * ch;
        for (let c = c0; c <= c1; c++) {
          const px = (c + 0.5) * cw, ox = px - x0, oy = py - y0, d = Math.hypot(ox, oy);
          const Re = R * (0.8 + 0.2 * Math.sin(Math.atan2(oy, ox) * 5 + p.seed));
          if (d > Math.max(Re, ch * 0.45)) continue;
          const u = Math.min(1, d / Re), bump = Math.sqrt(1 - u * u);
          const z = p.z + bump * p.r * 0.8;
          const i = r * cols + c;
          const h = ih(c, r, 31 + (p.seed | 0));
          const lam = Math.max(0, (ox / Re) * L3[0] + (oy / Re) * L3[1] + bump * L3[2]);
          const tone = p.tone * 0.95 + (lam - 0.55) * 0.36 - (u > 0.78 ? 0.08 : 0) + (h - 0.5) * 0.1 + p.pal;
          let g;
          if (u < 0.34) g = p.flower ? pick(FLOWERS, h) : pick(BL_MID, h);
          else if (u < 0.72) g = tone < 0.42 ? pick(BL_DARK, h) : tone < 0.7 ? pick(BL_MID, h) : pick(BL_LIGHT, h);
          else g = pick(BL_EDGE, h);
          blossomRamp(tone, col);
          const a = 0.5 + 0.5 * sstep(0.18, 0.55, tone);
          if (put(i, g, 0.92 + 0.22 * ih(c, r, 33), col[0], col[1], col[2], a, p.flex, p.ph, 0.05 + 0.95 * ih(c, r, 34), 0, z, 1)) {
            if (d < best) { best = d; centerWon = i; }
          }
        }
      }
      if (centerWon >= 0 && zb[centerWon] > p.z) {
        const o = centerWon * STRIDE;
        if (p.h < 0.12 && p.tone > 0.35) { // a larger glowing flower in front
          blossomRamp(p.tone + 0.3 + p.pal, col);
          decor.push([data[o], data[o + 1], GI[pick(['✿', '❀', '❁', '✾', '❀', '✿'], (p.seed * 0.37) % 1)], 1.4 + 1.1 * ((p.seed * 7.13) % 1), col[0], col[1], col[2], 0.97, p.flex, p.ph, 0.5 + 0.5 * ((p.seed * 3.7) % 1), 0, (p.seed % 6.28), 1]);
        } else if (p.h > 0.972) {
          decor.push([data[o], data[o + 1], GI[p.h > 0.99 ? '✦' : '·'], 0.9, 1.0, 0.86, 0.94, 0.9, p.flex, p.ph, 1.0, 0, 0, 1]);
        }
        if (p.z > -0.02 && blossomPts.length < 8000) blossomPts.push(data[o], data[o + 1], p.flex, p.ph);
      }
    }

    // ---- the mass of the crown: soft pink blocks behind the blossoms, only visible in daylight, so the sky does not show through
    const mass = [];
    { const K = 4, cov = [0, 1, 2, 3].map(() => new Float32Array(N));
      for (let i = 0; i < N; i++) { const o = i * STRIDE; if (used[i] && data[o + 11] === 0 && data[o + 10] > 0) { cov[0][i] = 1; cov[1][i] = Math.max(data[o + 4], data[o + 5]) * data[o + 7]; cov[2][i] = data[o + 8]; cov[3][i] = data[o + 9]; } }
      const tmp = new Float32Array(N), Kx = Math.round(K / 0.58);
      for (const f of cov) for (let pass = 0; pass < 2; pass++) {
        for (let r = 0; r < rows; r++) { let a = 0; for (let c = -Kx; c < cols; c++) { if (c + Kx < cols) a += f[r * cols + c + Kx]; if (c - Kx - 1 >= 0) a -= f[r * cols + c - Kx - 1]; if (c >= 0) tmp[r * cols + c] = a / (2 * Kx + 1); } }
        for (let c = 0; c < cols; c++) { let a = 0; for (let r = -K; r < rows; r++) { if (r + K < rows) a += tmp[(r + K) * cols + c]; if (r - K - 1 >= 0) a -= tmp[(r - K - 1) * cols + c]; if (r >= 0) f[r * cols + c] = a / (2 * K + 1); } }
      }
      for (let i = 0; i < N; i++) { const v = cov[0][i]; if (v < 0.22) continue; const r = (i / cols) | 0, c = i % cols, py = (r + 0.5) * ch; if (py >= waterY || py >= mound[c]) continue;
        const a = sstep(0.22, 0.5, v), k = clamp(cov[1][i] / v * 1.15 + (ih(c, r, 55) - 0.5) * 0.1, 0, 1);
        mass.push([(c + 0.5) * cw, py, GI.BLK, 1.06, lerp(0.60, 1.02, k), lerp(0.26, 0.62, k), lerp(0.44, 0.75, k), a, cov[2][i] / v, cov[3][i] / v, -9, 0, 0, 1]); }
      for (let i = 0; i < N; i++) { const o = i * STRIDE; if (!used[i] || !lay[i] || data[o + 11] !== 0 || data[o + 10] !== 0) continue; // trunk and branches: solid wood
        let w = 0; for (let y = -2; y <= 2; y++) for (let x = -3; x <= 3; x++) { const q = i + y * cols + x; if (q >= 0 && q < N && used[q] && data[q * STRIDE + 11] === 0 && data[q * STRIDE + 10] === 0) w++; }
        const a = 0.94 * Math.max(sstep(22, 31, w), 1 - sstep(0.12, 0.34, cov[0][i])); if (a < 0.05) continue; // thin twigs inside the crown stay plain letters
        const k = clamp(Math.max(data[o + 4], data[o + 5], data[o + 6]), 0, 1); mass.push([data[o], data[o + 1], GI.BLK, 1.04, 0.30 + 0.16 * k, 0.11 + 0.09 * k, 0.21 + 0.12 * k, a, data[o + 8], data[o + 9], -9, 0, 0, 1]); }
    }

    // ---- lanterns on the torii and on the pagoda eaves (warm, flickering)
    const lantern = (x, y, sc) => decor.push([x, y, GI.o, sc, 1.0, 0.58, 0.36, 1, 0.3, 0, ih(x | 0, y | 0, 77) * 6.28, 1, 0, 1]);
    for (const sx of [-1, 1]) lantern(tor.x + sx * tor.h * 0.2, tor.y - tor.h * 0.52, 0.9);
    { let y0 = pag.y - pag.h * 0.05; for (let k = 0; k < 3; k++) { const w = pag.h * (0.25 - 0.05 * k), bh = pag.h * (0.17 - 0.02 * k); const top = y0 - bh; for (const sx of [-1, 1]) lantern(pag.x + sx * w * 1.55, top + ch * 0.9, 0.8); y0 = top - pag.h * 0.1; } }

    // ---- clouds (separate drifting layer, horizontally periodic)
    const clouds = [];
    for (let r = 0; r < rows; r++) {
      const py = (r + 0.5) * ch, yN = py / H;
      if (yN > hz - 0.03) break;
      const band = 0.9 * Math.exp(-Math.pow((yN - 0.2) / 0.09, 2)) + 1.0 * Math.exp(-Math.pow((yN - (hz - 0.13)) / 0.06, 2));
      if (band < 0.05) continue;
      const layer = yN < 0.42 ? 0 : 1;
      for (let c = 0; c < cols; c++) {
        const px = (c + 0.5) * cw;
        const mask = 1 - 0.8 * Math.exp(-Math.pow((px - W * CFG.treeX) / (W * 0.24), 2)) * (yN < hz - 0.08 ? 1 : 0.3);
        const f = tileF(px, yN * 5.5 + layer * 9, 4.5, 3) * band * mask;
        if (f < 0.13) continue;
        const fUp = tileF(px, (yN - ch / H) * 5.5 + layer * 9, 4.5, 3) * band * mask;
        const edge = fUp < 0.13;
        const h = ih(c, r, 61);
        const nearMoon = Math.exp(-Math.pow(Math.hypot(px - moon.x, py - moon.y) / (H * 0.25), 2));
        const k = edge ? 3.2 + 4 * nearMoon : 1.6 + 1.8 * nearMoon + 2 * (f - 0.13);
        const g = edge ? pick(['_', '-', '(', ')', '~', '.'], h) : pick(['~', ':', '.', 'o', 'c', '(', ')', '~', '-', "'"], h);
        clouds.push([px, py, GI[g], 1 + 0.25 * h, 0.1 * k, 0.055 * k, 0.17 * k, edge ? 0.75 : 0.5, layer, 0, h * 6.28, 6, 0, 1]);
      }
    }

    // ---- pack: [clouds][far][reflections][near + decor]
    const far = [], near = [];
    for (let i = 0; i < N; i++) if (used[i]) (lay[i] ? near : far).push(i);
    const refl = [];
    const reflH = H - waterY;
    const pushRefl = (src, o) => {
      const y = src[o + 1]; if (y >= waterY || y < waterY - reflH * 1.4) return;
      const f = 1 - (waterY - y) / (reflH * 1.4);
      refl.push([src[o], 2 * waterY - y, src[o + 2], src[o + 3], src[o + 4] * 0.85, src[o + 5] * 0.68, src[o + 6] * 0.95, src[o + 7] * 0.95 * Math.pow(f, 0.35), 0, 0, (src[o] * 0.013) % 6.28, 5, Math.PI, -1]);
    };
    for (const i of near) pushRefl(data, i * STRIDE);
    for (const i of far) pushRefl(data, i * STRIDE);
    for (const d of decor) pushRefl(d, 0);
    const blk = GI.BLK, mkBack = list => { const out = []; for (const i of list) if (hasBack[i]) { const o = i * STRIDE; out.push([data[o], data[o + 1], blk, 1, back[i * 4] * back[i * 4 + 3], back[i * 4 + 1] * back[i * 4 + 3], back[i * 4 + 2] * back[i * 4 + 3], back[i * 4 + 3], 0, 0, 0, data[o + 11] === 7 ? 7 : 1, 0, 1]); } return out; };
    for (let i = 0; i < N; i++) if (hasBack[i] && !used[i]) { used[i] = 0; }
    const farB = mkBack(far), nearB = mkBack(near);
    const total = clouds.length + farB.length + far.length + moonList.length + refl.length + mass.length + nearB.length + near.length + decor.length;
    const inst = new Float32Array(total * STRIDE);
    let j = 0;
    for (const d of clouds) { inst.set(d, j); j += STRIDE; }
    for (const d of farB) { inst.set(d, j); j += STRIDE; }
    for (const i of far) { inst.set(data.subarray(i * STRIDE, i * STRIDE + STRIDE), j); j += STRIDE; }
    for (const d of moonList) { inst.set(d, j); j += STRIDE; }
    for (const d of refl) { inst.set(d, j); j += STRIDE; }
    for (const d of mass) { inst.set(d, j); j += STRIDE; }
    for (const d of nearB) { inst.set(d, j); j += STRIDE; }
    for (const i of near) { inst.set(data.subarray(i * STRIDE, i * STRIDE + STRIDE), j); j += STRIDE; }
    for (const d of decor) { inst.set(d, j); j += STRIDE; }
    // landing surfaces for petals
    const surf = new Float32Array(cols), isWater = new Uint8Array(cols);
    for (let c = 0; c < cols; c++) { const s = Math.min(mound[c], cliff[c]); surf[c] = Math.min(s, waterY); isWater[c] = s >= waterY ? 1 : 0; }
    const ranges = { clouds: [0, clouds.length], far: [clouds.length, farB.length + far.length + moonList.length], near: [clouds.length + farB.length + far.length + moonList.length, refl.length + mass.length + nearB.length + near.length + decor.length] };
    const stats = { cols, rows, cells: N, glyphs: total, clouds: clouds.length, reflections: refl.length, decor: decor.length, ms: Math.round(performance.now() - t0) };
    return { inst, ranges, cx: cxPx, wy, cw, ch, cols, rows, U, surf, isWater, waterY, blossomPts: new Float32Array(blossomPts), tree: { x: wx(0), y: wy(ENV.cy) }, top: wy(bb.y0), canopy: { l: cxPx + bb.x0 * U, r: cxPx + bb.x1 * U }, base: { x: baseX, y: baseY }, moon, stats };
  }

  // ------------------------------------------------------------------ shaders
  const VS_GLYPH = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 aA; // x,y,glyph,scale
layout(location=2) in vec4 aC; // rgb,a
layout(location=3) in vec4 aN; // flex,phase,shim,kind
layout(location=4) in vec2 aR; // rot, flipX
uniform vec2 uRes; uniform float uCell; uniform float uSway; uniform float uLean; uniform float uGust; uniform vec4 uMouse; uniform vec4 uMouseV;
uniform vec4 uWs; uniform vec4 uWc; uniform vec2 uMs; uniform vec2 uMc; uniform vec2 uCloud;
uniform vec4 uLight; uniform float uGlobal; uniform vec2 uAtlas; uniform vec2 uCam; uniform float uZoom; uniform float uPar; uniform float uBlurAdd; uniform float uRipple; uniform float uBreath; uniform vec2 uBasePt; uniform vec3 uMoonOff; uniform float uDay; uniform float uSun; uniform vec4 uWash;
out vec2 vUV; out vec4 vCol; out float vBias;
void main(){
  vec2 p = aA.xy; float flex = aN.x, ph = aN.y, shim = aN.z, kind = aN.w;
  vec2 off = vec2(0.0); float bright = 1.0; float alpha = aC.a; vBias = -0.45;
  if (kind < 0.5) {
    float p1 = ph + p.x*0.0032 + p.y*0.0011;
    float s1 = uWs.x*cos(p1) + uWc.x*sin(p1);
    float p2 = ph*1.7 + p.x*0.0068 - p.y*0.002;
    float s2 = uWs.y*cos(p2) + uWc.y*sin(p2);
    float p3 = ph*3.1 + p.x*0.013 + p.y*0.011;
    float s3 = uWs.z*cos(p3) + uWc.z*sin(p3);
    float g = 0.3 + uGust;
    off.x = flex*uSway*(uLean + g*(0.55*s1 + 0.3*s2) + 0.16*s3*(0.4+g));
    off.y = flex*uSway*(0.22*g*s2 + 0.1*s3) + flex*flex*uSway*0.12*abs(uLean);
    vec2 dm = p - uMouse.xy; float fm = uMouse.w * exp(-dot(dm, dm) / (uMouse.z * uMouse.z)) * min(1.0, 0.15 + 1.6 * flex); // the mouse brushing through
    if (fm > 0.002) off += fm * (uMouseV.xy + uCell * 2.4 * vec2(sin(uMouseV.z * 29.0 + ph * 6.0 + p.y * 0.05), cos(uMouseV.z * 23.0 + ph * 4.3 + p.x * 0.05)));
    bright *= 1.0 + 0.35 * fm;
    if (shim > 0.0) {
      float pt = shim*43.0;
      float tw = uWs.w*cos(pt) + uWc.w*sin(pt);
      bright = (1.0 + 0.18*tw + 0.06*s3) * (1.0 + 0.5 * fm);
      float wv = max(0.0, sin(uBreath - length(p - uBasePt)/uRes.y*9.0));
      bright *= 1.0 + 0.24*wv*wv;
    }
  } else if (kind > 6.5) {
    off = uMoonOff.xy; alpha *= uMoonOff.z;
  } else if (kind < 1.5) {
    float pt = shim + p.x*0.01;
    float tw = uWs.w*cos(pt*1.3) + uWc.w*sin(pt*1.3);
    float tw2 = uMs.y*cos(pt*5.0) + uMc.y*sin(pt*5.0);
    bright = 1.0 + flex*(0.55*tw + 0.35*tw2);
  } else if (kind < 2.5) {
    float d = uMs.x*cos(shim) + uMc.x*sin(shim);
    float d2 = uMs.y*cos(shim*2.3) + uMc.y*sin(shim*2.3);
    off.x = uCell*(2.2*d + 0.8*d2 + uLean*1.5);
    alpha *= 0.65 + 0.35*d2;
  } else if (kind < 4.5) {
    vBias = flex;
  } else if (kind < 5.5) {
    float pr = p.y*0.11 + shim;
    float r1 = uWs.y*cos(pr) + uWc.y*sin(pr);
    float pr2 = p.y*0.037 + shim*2.0;
    float r2 = uMs.y*cos(pr2) + uMc.y*sin(pr2);
    off.x = uCell*(0.7*r1 + 0.5*r2)*uRipple;
    bright = 1.0 + flex*0.6*r1;
    alpha *= 0.75 + 0.25*r2;
    vBias = 0.3;
  } else {
    float o = flex < 0.5 ? uCloud.x : uCloud.y;
    off.x = mod(p.x + o, uRes.x) - p.x;
    vBias = 0.2;
  }
  vec2 lp = (p + off - uLight.xy) / (uRes.y*uLight.w);
  float boost = (kind < 0.5 || (kind > 0.5 && kind < 1.5)) ? uLight.z*exp(-dot(lp,lp)) : 0.0;
  bright *= uGlobal * (1.0 + boost);
  float sc = aA.w * uCell * 1.12;
  vec2 c = aCorner * sc; c.x *= aR.y;
  float cr = cos(aR.x), sr = sin(aR.x);
  c = vec2(cr*c.x - sr*c.y, sr*c.x + cr*c.y);
  float zEff = 1.0 + (uZoom - 1.0) * uPar;
  vec2 pos = (p + off - uRes*0.5) * zEff + uRes*0.5 + c * zEff + uCam * uPar;
  vBias += uBlurAdd;
  gl_Position = vec4(pos / uRes * 2.0 - 1.0, 0.0, 1.0); gl_Position.y = -gl_Position.y;
  float idx = aA.z;
  vec2 cell = vec2(mod(idx, uAtlas.x), floor(idx / uAtlas.x));
  vUV = (cell + aCorner + 0.5) / uAtlas;
  vec3 rgb = aC.rgb * bright;
  if (kind < 0.5 && shim < -5.0) { alpha *= smoothstep(0.02, 0.5, uDay); rgb = aC.rgb * uGlobal * mix(0.3, 1.06, smoothstep(0.35, 1.0, uDay)); }                  // the mass of the crown
  else if (kind > 6.5) rgb = mix(rgb, vec3(1.55,0.86,0.46) + rgb*vec3(0.4,0.22,0.12), uSun);           // by day the same disc is the sun
  else if (kind > 0.5 && kind < 1.5 && shim < -5.0) alpha *= 1.0 - uDay;                        // stars
  else { float l = max(aC.r, max(aC.g, aC.b)); rgb = mix(rgb * (1.0 + 0.12*uDay), uWash.rgb * (0.72 + 0.95*l), uWash.a * uDay);
    if (kind < 0.5 && shim > 0.0) rgb = mix(rgb, vec3(1.2,0.74,0.88) * (0.34 + 0.8*l), 0.55*uDay);  // the canopy fills out in daylight
    else if (kind < 1.5 && uWash.a < 0.01) rgb = rgb * (1.0 + 0.45*uDay) + vec3(0.11,0.065,0.085) * aC.a * uDay; }
  vCol = vec4(rgb, alpha);
}`;
  const FS_GLYPH = `#version 300 es
precision mediump float;
in vec2 vUV; in vec4 vCol; in float vBias; uniform sampler2D uTex; out vec4 o;
void main(){ float a = texture(uTex, vUV, vBias).r; a = pow(a, 0.85) * vCol.a; o = vec4(vCol.rgb * a, a); }`;
  const VS_FS = `#version 300 es
out vec2 vUV; void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); vUV = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;
  const NOISE_GLSL = `
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+vec2(17.1,9.2); a*=0.5; } return s; }`;
  const FS_BG = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform vec2 uRes; uniform float uU; uniform vec2 uTree; uniform vec2 uBase; uniform float uWater; uniform vec3 uMoon; uniform vec2 uFog; uniform float uPulse; uniform float uRay; uniform float uDawn; uniform float uMoonI; uniform float uDay;
${NOISE_GLSL}
vec3 sky(vec2 p){
  float t = p.y / uRes.y;
  vec3 col = mix(vec3(0.004,0.003,0.012), vec3(0.014,0.008,0.03), smoothstep(0.0, 0.6, t));
  col = mix(col, vec3(0.06,0.018,0.07), smoothstep(0.5, 0.88, t));
  vec3 dayc = mix(vec3(0.60,0.44,0.80), vec3(1.0,0.60,0.72), smoothstep(0.0, 0.36, t));
  dayc = mix(dayc, vec3(1.18,0.85,0.70), smoothstep(0.24, 0.60, t));
  col = mix(col, dayc, uDay);
  vec2 dm = (p - uMoon.xy) / uRes.y; float rm = length(dm);
  col += mix(vec3(0.55,0.45,0.7), vec3(2.2,1.35,0.6), uDay) * (0.09*exp(-rm*rm*45.0) + 0.025*exp(-rm*5.0)) * uMoonI * (1.0 - 0.5*uDawn*(1.0-uDay));
  float hzn = smoothstep(0.2, 0.64, t) * (1.0 - smoothstep(0.64, 0.66, t));
  col += uDawn * (1.0 - 0.9*uDay) * (vec3(0.03,0.02,0.07) * (1.0 - t) + vec3(0.06,0.03,0.1) * t + vec3(0.55,0.16,0.22) * hzn * hzn * hzn + vec3(0.25,0.12,0.05) * pow(hzn, 8.0));
  vec2 dir = normalize(p - uMoon.xy + 1e-3);
  float rays = smoothstep(0.5, 1.0, vnoise(dir*7.0 + vec2(uFog.x*0.15, 3.0)));
  col += vec3(0.35,0.22,0.5) * 0.03 * rays * exp(-rm*2.5) * uRay;
  vec2 d = (p - uTree) / (uU*vec2(0.9, 0.45));
  col += vec3(0.4,0.04,0.2) * 0.12 * exp(-dot(d,d)*1.3) * uPulse * (1.0 - 0.6*uDay);
  vec2 db = (p - uBase) / (uU*vec2(0.45, 0.16));
  col += vec3(0.75,0.08,0.38) * 0.2 * exp(-dot(db,db)) * uPulse * (1.0 - 0.7*uDay);
  return col;
}
void main(){
  vec2 p = vec2(vUV.x, 1.0 - vUV.y) * uRes;
  vec3 col;
  if (p.y < uWater) {
    col = sky(p);
    vec2 q = p / uU;
    float f2 = fbm(q*vec2(0.9, 2.2) - uFog*0.6 + 7.0);
    col += vec3(0.07,0.02,0.1) * 0.5 * f2 * smoothstep(0.35, 0.85, p.y/uRes.y);
  } else {
    float dy = p.y - uWater;
    vec2 m = vec2(p.x + (vnoise(vec2(p.y*0.08, uFog.x*3.0))-0.5)*uU*0.02, uWater - dy*1.1);
    col = sky(m) * mix(vec3(0.55), vec3(0.74,0.60,0.80), uDay);
    float streak = exp(-pow((p.x - uBase.x)/(uU*0.22), 2.0));
    col += vec3(0.7,0.08,0.35) * 0.16 * streak * exp(-dy/(uU*0.12)) * (0.7 + 0.6*vnoise(vec2(p.x*0.05, p.y*0.4 - uFog.x*8.0)));
    float ms = exp(-pow((p.x - uMoon.x)/(uMoon.z*0.9), 2.0));
    col += vec3(0.5,0.42,0.62) * 0.09 * uMoonI * ms * smoothstep(0.35, 0.8, vnoise(vec2(p.x*0.06, p.y*0.5 - uFog.x*6.0)));
    col *= 1.0 - 0.5*smoothstep(0.0, uRes.y - uWater, dy);
  }
  o = vec4(col, 1.0);
}`;
  const FS_FOG = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform vec2 uRes; uniform float uU; uniform vec2 uBase; uniform float uWater; uniform vec2 uFog; uniform float uPulse; uniform float uGustF; uniform float uDay;
${NOISE_GLSL}
void main(){
  vec2 p = vec2(vUV.x, 1.0 - vUV.y) * uRes;
  float t = p.y / uRes.y;
  vec2 q = p / uU;
  float f1 = fbm(q*vec2(1.4, 5.5) + vec2(uFog.x, 0.0));
  float f2 = fbm(q*vec2(2.1, 7.0) + vec2(-uFog.x*1.4, 3.0));
  float tw = uWater / uRes.y;
  float b1 = exp(-pow((t - tw + 0.1)/0.03, 2.0));
  float b2 = exp(-pow((t - tw + 0.045)/0.025, 2.0));
  float b3 = exp(-pow((p.y - uWater + uU*0.01)/(uU*0.022), 2.0));
  float b4 = exp(-pow((t - tw + 0.2)/0.07, 2.0)) * 0.35;
  float a = b1*0.5*smoothstep(0.25,0.75,f1) + b2*0.42*smoothstep(0.3,0.8,f2) + b3*0.45*smoothstep(0.25,0.7,f1*0.5+f2*0.5) + b4*smoothstep(0.4,0.8,f2);
  vec2 db = (p - uBase) / (uU*vec2(0.55, 0.2));
  float pink = exp(-dot(db,db));
  vec3 c = mix(vec3(0.16,0.08,0.24), vec3(0.6,0.12,0.38), pink*0.8) * (0.8 + 0.4*uPulse);
  c = mix(c, vec3(1.0,0.74,0.66), 0.8*uDay);
  a = clamp(a * (1.0 + 0.7*uGustF), 0.0, 0.7) * (1.0 - 0.45*uDay);
  o = vec4(c*a, a*0.55);
}`;
  const FS_BGUP = `#version 300 es
precision highp float; in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform float uSeed;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
void main(){ o = vec4(texture(uTex, vUV).rgb + (hash(gl_FragCoord.xy + uSeed) - 0.5) / 255.0, 1.0); }`;
  const FS_BRIGHT = `#version 300 es
precision mediump float;
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThr;
void main(){
  vec3 c = texture(uTex, vUV + uTexel*vec2(-1,-1)).rgb + texture(uTex, vUV + uTexel*vec2(1,-1)).rgb
         + texture(uTex, vUV + uTexel*vec2(-1,1)).rgb + texture(uTex, vUV + uTexel*vec2(1,1)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(uThr, uThr + 0.4, l), 1.0);
}`;
  const FS_BLUR = `#version 300 es
precision mediump float;
in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform vec2 uDir;
void main(){
  vec3 c = texture(uTex, vUV).rgb * 0.227027;
  c += (texture(uTex, vUV + uDir*1.3846154).rgb + texture(uTex, vUV - uDir*1.3846154).rgb) * 0.3162162;
  c += (texture(uTex, vUV + uDir*3.2307692).rgb + texture(uTex, vUV - uDir*3.2307692).rgb) * 0.0702703;
  o = vec4(c, 1.0);
}`;
  const FS_RAYS = `#version 300 es
precision mediump float; in vec2 vUV; out vec4 o; uniform sampler2D uTex; uniform vec2 uLight; uniform float uDensity;
void main(){
  vec2 uv = vUV; vec2 d = (uv - uLight) * uDensity / 28.0; float ill = 1.0; vec3 acc = vec3(0.0);
  for (int i = 0; i < 28; i++) { uv -= d; acc += texture(uTex, uv).rgb * ill; ill *= 0.95; }
  float below = smoothstep(0.75, 0.25, vUV.y) * 0.6 + 0.4;
  o = vec4(acc / 28.0 * below, 1.0);
}`;
  const FS_TEX = `#version 300 es
precision mediump float; in vec2 vUV; out vec4 o; uniform sampler2D uTex; void main(){ o = texture(uTex, vUV); }`;
  const FS_COPY = `#version 300 es
precision mediump float; in vec2 vUV; out vec4 o; uniform sampler2D uTex; void main(){ o = vec4(texture(uTex, vUV).rgb, 1.0); }`;
  const FS_COMP = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform sampler2D uScene; uniform sampler2D uB1; uniform sampler2D uB2; uniform sampler2D uB3; uniform float uK1; uniform float uK2; uniform float uK3; uniform float uSeed; uniform vec2 uRes;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
void main(){
  vec2 cv = vUV - 0.5; float cl = dot(cv, cv);
  vec2 uv = 0.5 + cv * (1.0 - 0.04 * cl);
  vec2 ca = cv * cl * 0.012;
  vec3 c = vec3(texture(uScene, uv + ca).r, texture(uScene, uv).g, texture(uScene, uv - ca).b);
  c += texture(uB1, vUV).rgb * uK1 + texture(uB2, vUV).rgb * uK2;
  vec3 an = texture(uB2, vUV + vec2(0.018, 0.0)).rgb + texture(uB2, vUV - vec2(0.018, 0.0)).rgb + texture(uB2, vUV + vec2(0.04, 0.0)).rgb + texture(uB2, vUV - vec2(0.04, 0.0)).rgb;
  vec2 vy = vec2(0.0, 0.018 * uRes.x / uRes.y);
  vec3 st = texture(uB2, vUV + vy).rgb + texture(uB2, vUV - vy).rgb;
  c += an * 0.1 * uK2 * vec3(1.0, 0.8, 1.05) + st * 0.08 * uK2;
  c += texture(uB3, vUV).rgb * vec3(1.0, 0.78, 0.92) * uK3;
  vec2 v = (vUV - 0.5) * vec2(uRes.x/uRes.y, 1.0);
  c *= 1.0 - 0.38 * pow(clamp(length(v)*0.95, 0.0, 1.0), 2.2);
  float lum = dot(c, vec3(0.3, 0.5, 0.2));
  c *= mix(vec3(0.86, 0.93, 1.14), vec3(1.0), smoothstep(0.04, 0.35, lum));
  c += vec3(0.0, 0.004, 0.012) * (1.0 - smoothstep(0.0, 0.2, lum));
  c = c / (1.0 + 0.15*max(c.r, max(c.g, c.b)));
  c += (hash(gl_FragCoord.xy + uSeed) - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;

  function compile(vs, fs) {
    const mk = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  }
  const P = {
    glyph: compile(VS_GLYPH, FS_GLYPH), bg: compile(VS_FS, FS_BG), fog: compile(VS_FS, FS_FOG), bright: compile(VS_FS, FS_BRIGHT),
    blur: compile(VS_FS, FS_BLUR), bgup: compile(VS_FS, FS_BGUP), copy: compile(VS_FS, FS_COPY), tex: compile(VS_FS, FS_TEX), rays: compile(VS_FS, FS_RAYS), comp: compile(VS_FS, FS_COMP),
  };
  const atlas = buildAtlas();
  const emptyVAO = gl.createVertexArray();
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);

  function makeVAO(buf, first) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const S = STRIDE * 4, o = first * S;
    [[1, 4, 0], [2, 4, 16], [3, 4, 32], [4, 2, 48]].forEach(([loc, n, off]) => {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, S, o + off); gl.vertexAttribDivisor(loc, 1);
    });
    gl.bindVertexArray(null); return vao;
  }

  const halfFloat = num('hdr', 0) !== 0 && !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  function makeTarget(w, h) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    const fmt = (ifmt, f, type) => gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, f, type, null);
    if (halfFloat) fmt(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT); else fmt(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (halfFloat && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.bindTexture(gl.TEXTURE_2D, tex); fmt(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fb, tex, w, h };
  }
  function freeTarget(t) { if (t) { gl.deleteFramebuffer(t.fb); gl.deleteTexture(t.tex); } }

  // ------------------------------------------------------------------ state
  let W = 0, H = 0, scene = null, staticBuf = null, VAOs = null;
  let RT = {};
  const petalBuf = gl.createBuffer();
  let petalVAOs = null;
  const PS = {};

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3) * CFG.scale;
    let w = Math.round(window.innerWidth * dpr), h = Math.round(window.innerHeight * dpr);
    const maxPix = 3840 * 2160 * 1.05;
    if (w * h > maxPix) { const k = Math.sqrt(maxPix / (w * h)); w = Math.round(w * k); h = Math.round(h * k); }
    if (w === W && h === H && scene) return;
    W = w; H = h; canvas.width = W; canvas.height = H;
    rebuild();
  }
  function rebuild() {
    scene = buildScene(W, H);
    if (staticBuf) gl.deleteBuffer(staticBuf);
    staticBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, staticBuf); gl.bufferData(gl.ARRAY_BUFFER, scene.inst, gl.STATIC_DRAW);
    if (VAOs) Object.values(VAOs).forEach(v => gl.deleteVertexArray(v));
    VAOs = { clouds: makeVAO(staticBuf, scene.ranges.clouds[0]), far: makeVAO(staticBuf, scene.ranges.far[0]), near: makeVAO(staticBuf, scene.ranges.near[0]) };
    for (const k in RT) freeTarget(RT[k]);
    RT = { bg: makeTarget(W / 2, H / 2), fog: makeTarget(W / 2, H / 2), scene: makeTarget(W, H), q1: makeTarget(W / 4, H / 4), q2: makeTarget(W / 4, H / 4), rays: makeTarget(W / 4, H / 4), e1: makeTarget(W / 8, H / 8), e2: makeTarget(W / 8, H / 8) };
    initPetals();
    gl.bindBuffer(gl.ARRAY_BUFFER, samBuf); gl.bufferData(gl.ARRAY_BUFFER, samOut.byteLength, gl.DYNAMIC_DRAW); if (samVAO) gl.deleteVertexArray(samVAO); samVAO = makeVAO(samBuf, 0);
  }

  // ------------------------------------------------------------------ petals & dust (3 depth layers)
  const G_BACK = ["'", ',', '`', '´', '.', '‘', '’'].map(g => GI[g]);
  const G_MID = ["'", '`', ',', '´', '✿', '❀', '*', '‘', '’', '✿', '❁', "'"].map(g => GI[g]);
  const G_FRONT = ['✿', '❀', '❁', '✿', '*'].map(g => GI[g]);
  const G_DUST = ['·', '.', '∙', '°'].map(g => GI[g]);
  const prng = mulberry32(987654);
  function initPetals() {
    const base = Math.round(QUAL[CFG.quality].petals * CFG.petals * (CFG.reduced ? 0.45 : 1));
    const nBack = Math.round(base * 0.38), nFront = base > 0 ? Math.max(4, Math.round(base * 0.035)) : 0, nMid = Math.max(0, base - nBack - nFront);
    const nDust = Math.round(60 + 80 * Math.min(1.5, CFG.petals));
    const n = nBack + nMid + nDust + nFront;
    PS.n = n; PS.nBack = nBack; PS.nMidEnd = nBack + nMid + nDust;
    const F = () => new Float32Array(n);
    Object.assign(PS, { x: F(), y: F(), vx: F(), vy: F(), z: F(), rot: F(), rotS: F(), spin: F(), spinS: F(), flut: F(), flutS: F(), swing: F(), fall: F(), size: F(), glyph: F(), cr: F(), cg: F(), cb: F(), alpha: F(), life: F(), state: F(), fade: F(), kind: F(), land: F(), sail: F(), blur: F() });
    PS.out = new Float32Array(Math.max(1, n) * STRIDE);
    for (let i = 0; i < n; i++) {
      PS.kind[i] = i < nBack ? 0 : i < nBack + nMid ? 1 : i < nBack + nMid + nDust ? 2 : 3;
      spawn(i, true);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, petalBuf); gl.bufferData(gl.ARRAY_BUFFER, PS.out.byteLength, gl.DYNAMIC_DRAW);
    if (petalVAOs) petalVAOs.forEach(v => gl.deleteVertexArray(v));
    petalVAOs = [makeVAO(petalBuf, 0), makeVAO(petalBuf, PS.nBack), makeVAO(petalBuf, PS.nMidEnd)];
  }
  const tmpC = [0, 0, 0];
  function spawn(i, initial, fromTree) {
    const k = PS.kind[i], r = prng;
    PS.state[i] = 0; PS.fade[i] = initial ? 1 : 0;
    PS.rot[i] = r() * 6.28; PS.rotS[i] = (r() - 0.5) * 3.2; PS.spin[i] = r() * 6.28; PS.spinS[i] = 1 + r() * 4.5;
    PS.flut[i] = r() * 6.28; PS.flutS[i] = 0.8 + r() * 2.2; PS.sail[i] = r();
    if (k === 2 && PS.sail[i] >= 0.72) { // firefly near the shore and over the lake
      PS.z[i] = 1; PS.x[i] = W * (0.08 + r() * 0.84); PS.y[i] = scene.waterY - H * (0.015 + r() * 0.2);
      PS.swing[i] = H * (0.006 + r() * 0.01); PS.size[i] = 0.32 + r() * 0.22; PS.flutS[i] = 1.5 + r() * 2.5;
      PS.glyph[i] = prng() < 0.5 ? GI['*'] : GI['·']; PS.size[i] *= 2.2; PS.blur[i] = 0.1; PS.cr[i] = 1.0; PS.cg[i] = 0.78 + r() * 0.12; PS.cb[i] = 0.42; PS.alpha[i] = 0.95;
      return;
    }
    if (k === 2) {
      PS.z[i] = 0.6 + r() * 0.6; PS.x[i] = r() * W; PS.y[i] = initial ? r() * H * 0.85 : (r() < 0.5 ? r() * H * 0.85 : H * 0.85);
      if (!initial) PS.x[i] = windX >= 0 ? -10 : W + 10;
      PS.swing[i] = H * (0.004 + r() * 0.01); PS.size[i] = 0.5 + r() * 0.6;
      PS.glyph[i] = G_DUST[Math.floor(r() * G_DUST.length)]; PS.blur[i] = 0.5;
      const w = r(); PS.cr[i] = 1.0; PS.cg[i] = lerp(0.55, 0.85, w); PS.cb[i] = lerp(0.8, 1.0, w); PS.alpha[i] = 0.25 + r() * 0.45;
      return;
    }
    const z = k === 0 ? 0.35 + r() * 0.3 : k === 1 ? 0.8 + r() * 0.45 : 2.2 + r() * 2.0;
    PS.z[i] = z;
    PS.fall[i] = H * (0.028 + r() * 0.035);
    PS.swing[i] = H * (0.008 + r() * 0.02);
    const set = k === 0 ? G_BACK : k === 1 ? G_MID : G_FRONT;
    PS.glyph[i] = set[Math.floor(r() * set.length)];
    const shape = PS.glyph[i] >= GI['✿'] && PS.glyph[i] <= GI['❃'];
    PS.size[i] = k === 3 ? (3 + r() * 4.5) : z * (shape ? 1.1 : 0.85) * (0.8 + r() * 0.5);
    PS.blur[i] = k === 0 ? 0.6 + r() * 0.8 : k === 1 ? r() * 0.4 : 1.6 + r() * 1.4;
    blossomRamp(k === 3 ? 0.55 + r() * 0.25 : 0.58 + r() * 0.38, tmpC);
    const dim = k === 0 ? 0.5 : 1;
    PS.cr[i] = tmpC[0] * dim; PS.cg[i] = tmpC[1] * dim; PS.cb[i] = tmpC[2] * (k === 0 ? 0.7 : 1);
    PS.alpha[i] = k === 0 ? 0.6 : k === 3 ? 0.75 : 0.95;
    PS.vx[i] = windX * H * 0.1 * z; PS.vy[i] = PS.fall[i] * z;
    PS.land[i] = r() * scene.ch * 2.5;
    if (initial) { PS.x[i] = r() * W; PS.y[i] = r() * H * (k === 3 ? 1 : 0.85); return; }
    const pts = scene.blossomPts;
    if (k === 1 && pts.length && (fromTree || r() < 0.42)) {
      const j = Math.floor(r() * (pts.length / 4)) * 4;
      PS.x[i] = pts[j]; PS.y[i] = pts[j + 1]; PS.vx[i] *= 0.2; PS.vy[i] = 0; return;
    }
    if (r() < 0.62 || Math.abs(windX) < 0.15) { PS.x[i] = r() * W * 1.4 - W * 0.2 - windX * W * 0.15; PS.y[i] = -scene.ch * (2 + r() * 10) * (k === 3 ? 4 : 1); }
    else { PS.x[i] = windX >= 0 ? -scene.ch * 4 * PS.size[i] : W + scene.ch * 4 * PS.size[i]; PS.y[i] = r() * H * 0.7; }
  }
  function updatePetals(dt) {
    if (burst) { burst = false; for (let i = PS.nBack; i < PS.nMidEnd; i++) if (PS.kind[i] === 1 && prng() < 0.28) spawn(i, false, true); }
    const n = PS.n, ch = scene.ch, surf = scene.surf, isW = scene.isWater, cw = scene.cw, cols = scene.cols;
    const windPx = windX * H * 0.1;
    for (let i = 0; i < n; i++) {
      const k = PS.kind[i];
      if (k === 2 && PS.sail[i] >= 0.72) {
        PS.flut[i] += PS.flutS[i] * dt * 0.5;
        PS.x[i] += (Math.sin(PS.flut[i] * 0.6 + i) * PS.swing[i] * 1.6 + windPx * 0.03) * dt;
        PS.y[i] += Math.cos(PS.flut[i] * 0.45 + i * 0.7) * PS.swing[i] * dt;
        PS.fade[i] = Math.min(1, PS.fade[i] + dt * 0.3);
        if (PS.x[i] < -20 || PS.x[i] > W + 20 || PS.y[i] < H * 0.3 || PS.y[i] > H) spawn(i, false);
        continue;
      }
      if (k === 2) {
        PS.flut[i] += PS.flutS[i] * dt * 0.3;
        PS.x[i] += (windPx * 0.12 * PS.z[i] + Math.sin(PS.flut[i]) * PS.swing[i]) * dt;
        PS.y[i] += (Math.cos(PS.flut[i] * 0.7) * PS.swing[i] * 0.6 - H * 0.002) * dt;
        PS.fade[i] = Math.min(1, PS.fade[i] + dt * 0.3);
        if (PS.x[i] < -20 || PS.x[i] > W + 20 || PS.y[i] < -20 || PS.y[i] > H + 20) spawn(i, false);
        continue;
      }
      if (PS.state[i] >= 1) {
        PS.life[i] -= dt; PS.fade[i] = Math.min(1, PS.life[i] / 3);
        if (PS.state[i] === 2) { // floating on the water
          PS.x[i] += windPx * 0.08 * dt; PS.flut[i] += dt; PS.rot[i] += PS.rotS[i] * 0.22 * dt;
          PS.y[i] += Math.sin(PS.flut[i] * 1.3) * ch * 0.05 * dt;
        }
        if (PS.life[i] <= 0 || PS.x[i] > W + 40 || PS.x[i] < -40) spawn(i, false);
        continue;
      }
      const z = PS.z[i];
      const turb = Math.sin(PS.y[i] * 0.005 / z + PS.flut[i] * 0.3 + i) * H * 0.02 * (0.5 + gust);
      const tvx = windPx * z * (0.7 + 0.6 * PS.sail[i]) + turb;
      PS.vx[i] += (tvx - PS.vx[i]) * Math.min(1, dt * (0.8 + PS.sail[i]));
      const flat = Math.abs(Math.cos(PS.spin[i]));
      const tvy = PS.fall[i] * z * (0.65 + 0.55 * (1 - flat)) - gust * H * 0.012 * z;
      PS.vy[i] += (tvy - PS.vy[i]) * Math.min(1, dt * 1.6);
      PS.flut[i] += PS.flutS[i] * dt * (1 + gust * 0.8);
      PS.x[i] += (PS.vx[i] + Math.sin(PS.flut[i]) * PS.swing[i] * z) * dt;
      PS.y[i] += (PS.vy[i] + Math.cos(PS.flut[i] * 1.3) * PS.swing[i] * 0.35 * z) * dt;
      PS.rot[i] += PS.rotS[i] * dt * (1 + gust);
      PS.spin[i] += PS.spinS[i] * dt * (1 + gust * 0.6);
      PS.fade[i] = Math.min(1, PS.fade[i] + dt * 1.2);
      if (k === 1) {
        const c = clamp(Math.floor(PS.x[i] / cw), 0, cols - 1);
        if (PS.y[i] >= surf[c] + (isW[c] ? PS.land[i] / (ch * 2.5) * (H - scene.waterY) * 0.95 : PS.land[i])) {
          PS.state[i] = isW[c] ? 2 : 1; PS.life[i] = 5 + prng() * 10; PS.spin[i] = 1.25; continue;
        }
      } else if (k === 0 && PS.y[i] >= scene.waterY - ch) { spawn(i, false); continue; }
      const m = ch * 6 * PS.size[i];
      if (PS.y[i] > H + m || PS.x[i] < -W * 0.3 || PS.x[i] > W * 1.3) spawn(i, false);
    }
  }
  function writePetals() {
    const o = PS.out, n = PS.n;
    for (let i = 0; i < n; i++) {
      const j = i * STRIDE, k = PS.kind[i];
      let flip = 1, shade = 1, a = PS.alpha[i] * PS.fade[i];
      if (k === 2) { a *= 0.55 + 0.45 * Math.sin(PS.flut[i] * 2.3); if (PS.sail[i] >= 0.72) a *= 1 - day; } // fireflies are out at night only
      else { const c = Math.cos(PS.spin[i]); flip = (c < 0 ? -1 : 1) * Math.max(0.14, Math.abs(c)); shade = 0.7 + 0.3 * Math.abs(c); }
      o[j] = PS.x[i]; o[j + 1] = PS.y[i]; o[j + 2] = PS.glyph[i]; o[j + 3] = PS.size[i];
      o[j + 4] = PS.cr[i] * shade; o[j + 5] = PS.cg[i] * shade; o[j + 6] = PS.cb[i] * shade; o[j + 7] = a;
      o[j + 8] = PS.blur[i]; o[j + 9] = 0; o[j + 10] = 0; o[j + 11] = k === 3 ? 4 : 3;
      o[j + 12] = PS.rot[i]; o[j + 13] = flip;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, petalBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, o);
  }

  // ------------------------------------------------------------------ wind, light, time
  const DAY = 360;
  let day = 0, sunHid = 0, sunUp = 0, moonX = 0, moonA = 1, moonY = 0, todNow = 0, evT = -1e9, nextEv = 45, evEnv = 0, burst = false, breath = 0, dawn = 0, moonI = 1, camX = 0, camY = 0, camZ = 1, simT = 0, windX = 0.5, gust = 0, lean = 0.2, light = 1, pulse = 0, cloudA = 0, cloudB = 0;
  const FREQ = [0.82, 1.43, 2.55, 1.3, 0.21, 0.53];
  const ph = [0, 0, 0, 0, 0, 0];
  function updateWind(dt) {
    const t = simT;
    const base = 0.5 + 0.32 * Math.sin(t * 0.019 + 1.3) + 0.24 * Math.sin(t * 0.0071 + 4.0);
    let g = vnoise1(t * 0.085 + 13.7, 3) * 0.7 + vnoise1(t * 0.31, 4) * 0.3;
    g = sstep(0.5, 0.95, g);
    if (t >= nextEv) { evT = t; nextEv = t + 60 + 60 * prng(); burst = !CFG.reduced; }
    const et = t - evT;
    evEnv = CFG.reduced ? 0 : sstep(0, 1.5, et) * Math.exp(-Math.max(0, et - 1.5) / 4);
    g = Math.min(1.6, g + 1.3 * evEnv);
    gust = g * CFG.wind;
    windX = (base + g * 1.2 * (base >= 0 ? 1 : -1)) * CFG.wind;
    breath += dt * 0.9;
    const tod = (t % CFG.cycle) / CFG.cycle, T = tod * DAY; // T = second of the 360 s day: 0 sunrise, 209 sunset, 222..350 night
    todNow = tod;
    day = T > 300 ? sstep(-10, 16, T - DAY) : T < 180 ? sstep(-10, 16, T) : 1 - sstep(194, 222, T);
    const rise = (T > 300 ? T - DAY : T) - 2;
    dawn = Math.exp(-(rise / 9) * (rise / 9)) + Math.exp(-Math.pow((T - 208) / 10, 2));
    moonI = 0.72 + 0.28 * vnoise1(t * 0.04 + 9, 8);
    // sun and moon share one arc: up on the left, highest in the middle, down on the right; the swap happens while neither is visible
    const sunT = T > 354 ? T - DAY : T; sunUp = sunT < 218 ? 1 : 0;
    const mp = clamp(sunUp ? (sunT + 6) / 222 : (T - 219) / 134, 0, 1);
    if (scene) {
      moonX = W * lerp(0.06, 0.92, mp) - scene.moon.x;
      moonY = H * (sunUp ? 0.27 + 0.145 * (2 * mp - 1) * (2 * mp - 1) : 0.115 + 0.3 * (2 * mp - 1) * (2 * mp - 1)) - scene.moon.y;
    }
    moonA = sstep(0, 0.07, mp) * (1 - sstep(0.92, 1, mp));
    if (scene) { // slips behind the blossoms: only a soft glow filters through the canopy
      const mxNow = scene.moon.x + moonX, pad = scene.moon.r * 1.2, c = scene.canopy;
      const inside = Math.min(mxNow - c.l, c.r - mxNow);
      sunHid = sunUp * sstep(pad * 0.9, pad * 2.2, inside); // behind the crown only its light is seen
      moonA *= 1 - (sunUp ? 0.12 : 0.82) * sstep(-pad, pad * 1.5, inside);
    }
    lean += (clamp(windX * 0.45, -0.8, 0.8) - lean) * Math.min(1, dt * 0.7);
    for (let k = 0; k < 6; k++) ph[k] += FREQ[k] * dt * (k < 3 ? 1 + 0.7 * gust : 1);
    light = 0.95 + 0.07 * vnoise1(t * 0.13, 5);
    pulse = 0.15 + 0.1 * Math.sin(t * 0.05) + 0.9 * sstep(0.62, 0.95, vnoise1(t * 0.025 + 3, 6));
    const cm = CFG.reduced ? 0.5 : 1;
    camX = W * cm * (0.007 * Math.sin(t * 0.043) + 0.003 * Math.sin(t * 0.11 + 1));
    camY = H * cm * 0.004 * Math.sin(t * 0.031 + 2);
    camZ = 1 + cm * (0.018 + 0.016 * Math.sin(t * 0.019));
    if (W) { cloudA = (cloudA + dt * H * 0.0035 * (0.6 + 0.4 * Math.abs(windX))) % W; cloudB = (cloudB + dt * H * 0.006 * (0.6 + 0.4 * Math.abs(windX))) % W; }
  }

  // ------------------------------------------------------------------ the mouse
  // Brushing through the crown shakes it and knocks petals loose. Swung at the samurai while he holds his sword, he blocks it.
  const MS = { x: 0, y: 0, lx: 0, ly: 0, vx: 0, vy: 0, on: 0, sx: 0, sy: 0, svx: 0, svy: 0, cx: -1e5, cy: -1e5, shake: 0, pvx: 0, pvy: 0, acc: 0, clock: 0, grid: null, gScene: null, block: { t: -99, hx: 0, hy: 0, a: 0, power: 0 }, sparks: [], lastT: 0 };
  const mouseAt = (x, y) => { const k = W / Math.max(1, window.innerWidth); MS.x = x * k; MS.y = y * k; if (!MS.on) { MS.lx = MS.x; MS.ly = MS.y; MS.vx = MS.vy = 0; } MS.on = 1; };
  window.addEventListener('pointermove', e => mouseAt(e.clientX, e.clientY), { passive: true });
  window.addEventListener('pointerdown', e => mouseAt(e.clientX, e.clientY), { passive: true });
  document.addEventListener('pointerleave', () => { MS.on = 0; });
  function inCrown(x, y) { // share of blossoms around a point, from a coarse map made once per scene
    if (MS.gScene !== scene) {
      const g = scene.ch * 2.5, gw = Math.ceil(W / g) + 1, gh = Math.ceil(H / g) + 1, a = new Uint8Array(gw * gh), pts = scene.blossomPts;
      for (let i = 0; i < pts.length; i += 4) { const c = (pts[i] / g) | 0, r = (pts[i + 1] / g) | 0; if (c >= 0 && r >= 0 && c < gw && r < gh) a[r * gw + c] = 1; }
      Object.assign(MS, { grid: a, gs: g, gw, gh, gScene: scene });
    }
    const c = (x / MS.gs) | 0, r = (y / MS.gs) | 0; let n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const cc = c + i, rr = r + j; if (cc >= 0 && rr >= 0 && cc < MS.gw && rr < MS.gh) n += MS.grid[rr * MS.gw + cc]; }
    return n / 9;
  }
  function mouseTick(dt) {
    if (!scene || dt <= 0) return;
    MS.clock += dt;
    const k = 1 - Math.exp(-dt * 22);
    MS.vx += ((MS.x - MS.lx) / dt - MS.vx) * k; MS.vy += ((MS.y - MS.ly) / dt - MS.vy) * k; MS.lx = MS.x; MS.ly = MS.y;
    MS.sx = (MS.x - camX - W / 2) / camZ + W / 2; MS.sy = (MS.y - camY - H / 2) / camZ + H / 2; MS.svx = MS.vx / camZ; MS.svy = MS.vy / camZ; // where it is in the scene
    const sp = Math.hypot(MS.vx, MS.vy) / H, drive = MS.on ? inCrown(MS.sx, MS.sy) * clamp(sp * 1.6 - .06, 0, 1.6) : 0;
    MS.shake = Math.max(MS.shake * Math.exp(-dt * 1.7), Math.min(1, drive));
    if (drive > 0) { const f = 1 - Math.exp(-dt * 12); MS.cx = MS.shake > .05 && MS.cx > -1e4 ? lerp(MS.cx, MS.sx, f) : MS.sx; MS.cy = MS.shake > .05 && MS.cy > -1e4 ? lerp(MS.cy, MS.sy, f) : MS.sy; }
    const cap3 = scene.ch * 4.5, f2 = 1 - Math.exp(-dt * 6);
    MS.pvx = lerp(MS.pvx, drive > 0 ? clamp(MS.svx * .08, -cap3, cap3) : 0, f2); MS.pvy = lerp(MS.pvy, drive > 0 ? clamp(MS.svy * .08, -cap3, cap3) : 0, f2);
    MS.acc += drive * dt * 50 * Math.min(1.5, CFG.petals);
    for (let tries = 0; MS.acc >= 1 && tries < 40; tries++) { // petals shaken loose where it passes
      const i = PS.nBack + Math.floor(prng() * Math.max(1, PS.nMidEnd - PS.nBack)); if (PS.kind[i] !== 1) continue;
      MS.acc -= 1; spawn(i, false, true);
      PS.x[i] = MS.sx + (prng() - .5) * scene.ch * 5; PS.y[i] = MS.sy + (prng() - .5) * scene.ch * 3.5; PS.vx[i] += MS.svx * (.1 + .15 * prng()); PS.vy[i] = MS.svy * .08 + scene.ch * (prng() - .7) * 3; PS.fade[i] = .7;
    }
    MS.acc = Math.min(MS.acc, 3);
  }

  // ------------------------------------------------------------------ the samurai and his cat
  // A small skeleton is posed every frame, then filled with characters on a fine grid. Units: 1 = his height, feet at 0, y up, facing right.
  // One day = 360 s: wakes at sunrise, trains, eats, has the adventure of the day, trains, pets the cat at sunset, sleeps all night.
  const SAM_LOOP = DAY, SAM_MAX = 20000, ADV = 76, ADV_LEN = 70; // the adventure takes seconds 76..146
  const samBuf = gl.createBuffer(), samOut = new Float32Array(SAM_MAX * STRIDE);
  let samVAO = null, samN = 0, samCells = new Map();
  // hip, neck, head, back foot, front foot, left hand, right hand, sword angle (deg), hat tilt, knee spread (1 = cross-legged)
  const POSE = {
    kamae: { hip: [0, .41], neck: [.05, .7], head: [.07, .8], fb: [-.21, 0], ff: [.19, 0], hl: [.17, .47], hr: [.23, .51], sw: 32, hat: 3, sit: 0 },      // low stance, knees bent, point at the eyes
    jodan: { hip: [-.03, .43], neck: [-.02, .73], head: [0, .83], fb: [-.22, 0], ff: [.16, 0], hl: [-.01, .99], hr: [.04, 1.02], sw: 122, hat: -6, sit: 0 }, // sword raised over the head, weight back
    kiri: { hip: [.08, .36], neck: [.18, .63], head: [.22, .72], fb: [-.24, 0], ff: [.33, 0], hl: [.37, .45], hr: [.43, .48], sw: -6, hat: 9, sit: 0 },       // the straight cut, stepping in
    hasso: { hip: [-.01, .42], neck: [.01, .72], head: [.04, .82], fb: [-.21, 0], ff: [.17, 0], hl: [.07, .73], hr: [.11, .79], sw: 98, hat: -2, sit: 0 },  // sword upright by the shoulder
    kesa: { hip: [.07, .36], neck: [.16, .63], head: [.2, .72], fb: [-.24, 0], ff: [.31, 0], hl: [.27, .37], hr: [.32, .39], sw: -42, hat: 10, sit: 0 },     // the diagonal cut, finishing low
    gyaku: { hip: [.06, .42], neck: [.11, .72], head: [.14, .82], fb: [-.2, 0], ff: [.25, 0], hl: [.33, .84], hr: [.38, .88], sw: 62, hat: -4, sit: 0 },     // the rising cut
    guard: { hip: [0, .45], neck: [.03, .74], head: [.05, .84], fb: [-.16, 0], ff: [.15, 0], hl: [.2, .5], hr: [.25, .54], sw: 38, hat: 0, sit: 0 },
    raise: { hip: [-.02, .47], neck: [0, .77], head: [.02, .87], fb: [-.14, 0], ff: [.1, 0], hl: [.06, 1.0], hr: [.1, 1.03], sw: 138, hat: -6, sit: 0 },
    slash: { hip: [.08, .38], neck: [.17, .66], head: [.21, .75], fb: [-.22, 0], ff: [.28, 0], hl: [.38, .42], hr: [.43, .45], sw: -14, hat: 8, sit: 0 },
    low: { hip: [-.03, .41], neck: [-.02, .7], head: [.01, .8], fb: [-.2, 0], ff: [.16, 0], hl: [-.08, .4], hr: [-.05, .36], sw: -140, hat: 2, sit: 0 },
    rise: { hip: [.06, .45], neck: [.1, .74], head: [.13, .84], fb: [-.18, 0], ff: [.24, 0], hl: [.34, .82], hr: [.38, .86], sw: 58, hat: -4, sit: 0 },
    stand: { hip: [0, .47], neck: [.01, .77], head: [.03, .87], fb: [-.08, 0], ff: [.09, 0], hl: [-.02, .46], hr: [.13, .46], sw: 200, hat: 0, sit: 0 },
    stretch: { hip: [0, .47], neck: [-.02, .78], head: [-.02, .88], fb: [-.1, 0], ff: [.1, 0], hl: [-.2, 1.02], hr: [.18, 1.06], sw: 200, hat: -12, sit: 0 },
    sit: { hip: [0, .12], neck: [.02, .42], head: [.05, .52], fb: [.02, .03], ff: [.1, .03], hl: [.1, .18], hr: [.2, .16], sw: 200, hat: 2, sit: 1 },
    eat: { hip: [0, .12], neck: [.03, .42], head: [.07, .51], fb: [.02, .03], ff: [.1, .03], hl: [.2, .31], hr: [.26, .37], sw: 200, hat: 4, sit: 1 },
    bite: { hip: [0, .12], neck: [.04, .41], head: [.09, .5], fb: [.02, .03], ff: [.1, .03], hl: [.19, .36], hr: [.2, .47], sw: 200, hat: 7, sit: 1 },
    pet: { hip: [0, .12], neck: [.07, .41], head: [.12, .5], fb: [.02, .03], ff: [.1, .03], hl: [.08, .18], hr: [.36, .27], sw: 200, hat: 12, sit: 1 },
    look: { hip: [0, .47], neck: [.03, .77], head: [.06, .87], fb: [-.08, 0], ff: [.1, 0], hl: [-.03, .46], hr: [.15, .9], sw: 200, hat: -6, sit: 0 },
    reach: { hip: [.02, .48], neck: [.06, .79], head: [.08, .89], fb: [-.1, 0], ff: [.13, 0], hl: [-.06, .5], hr: [.29, 1.04], sw: 200, hat: -14, sit: 0 },
    wave: { hip: [0, .47], neck: [-.01, .77], head: [.02, .87], fb: [-.08, 0], ff: [.09, 0], hl: [-.04, .46], hr: [.22, 1.0], sw: 200, hat: -8, sit: 0 },
    carry: { hip: [0, .47], neck: [.01, .77], head: [.04, .87], fb: [-.08, 0], ff: [.09, 0], hl: [-.02, .46], hr: [.26, .6], sw: 200, hat: 0, sit: 0 },
    bow: { hip: [-.05, .45], neck: [.12, .69], head: [.19, .75], fb: [-.09, 0], ff: [.09, 0], hl: [.2, .36], hr: [.29, .33], sw: 200, hat: 14, sit: 0 },
    fish: { hip: [0, .12], neck: [.01, .42], head: [.05, .52], fb: [.02, .03], ff: [.1, .03], hl: [.14, .23], hr: [.24, .26], sw: 200, hat: 3, sit: 1 },
    pull: { hip: [-.02, .13], neck: [-.07, .42], head: [-.06, .52], fb: [.02, .03], ff: [.1, .03], hl: [.06, .34], hr: [.15, .42], sw: 200, hat: -10, sit: 1 },
    kite: { hip: [-.02, .46], neck: [-.04, .76], head: [-.03, .86], fb: [-.1, 0], ff: [.11, 0], hl: [.14, .6], hr: [.2, .72], sw: 200, hat: -16, sit: 0 },
    flute: { hip: [0, .12], neck: [.03, .42], head: [.07, .51], fb: [.02, .03], ff: [.1, .03], hl: [.17, .36], hr: [.22, .29], sw: 200, hat: 7, sit: 1 },
    sweep: { hip: [0, .45], neck: [.08, .73], head: [.13, .81], fb: [-.11, 0], ff: [.11, 0], hl: [.13, .62], hr: [.2, .46], sw: 200, hat: 10, sit: 0 },
    proud: { hip: [0, .47], neck: [-.02, .78], head: [-.01, .88], fb: [-.1, 0], ff: [.1, 0], hl: [-.12, .5], hr: [.14, .5], sw: 200, hat: -6, sit: 0 },
    slump: { hip: [0, .44], neck: [.08, .68], head: [.15, .73], fb: [-.08, 0], ff: [.08, 0], hl: [.1, .38], hr: [.15, .37], sw: 200, hat: 18, sit: 0 },
    iai: { hip: [-.03, .36], neck: [.1, .62], head: [.16, .7], fb: [-.22, 0], ff: [.2, 0], hl: [.03, .4], hr: [.13, .43], sw: 200, hat: 12, sit: 0 },
    cut: { hip: [.05, .31], neck: [.17, .57], head: [.22, .66], fb: [-.32, 0], ff: [.27, 0], hl: [-.14, .43], hr: [.45, .6], sw: 24, hat: 8, sit: 0 },
    noto: { hip: [0, .43], neck: [.03, .73], head: [.06, .82], fb: [-.14, 0], ff: [.13, 0], hl: [.04, .46], hr: [.14, .5], sw: 200, hat: 10, sit: 0 },
    sleep: { hip: [.02, .08], neck: [-.28, .12], head: [-.39, .13], fb: [.4, .02], ff: [.24, .02], hl: [-.08, .19], hr: [-.13, .2], sw: 200, hat: 62, sit: 0 },
  };
  // [second, pose, seconds the move into it takes]
  // One set every 6.4 s, from the stance: raise, a breath, the cut (stepping in), hold it, rise again... then back to the stance.
  const drill = (K, from, n) => { for (let k = 0; k < n; k++) { const b = from + k * 6.4;
    if (k % 2 === 0) K.push([b, 'jodan', .9], [b + 1.2, 'kiri', .32], [b + 1.85, 'jodan', .7], [b + 2.85, 'kiri', .32], [b + 3.5, 'jodan', .7], [b + 4.5, 'kiri', .32], [b + 5.15, 'kamae', 1]);
    else K.push([b, 'hasso', .9], [b + 1.2, 'kesa', .34], [b + 1.9, 'hasso', .75], [b + 2.95, 'kesa', .34], [b + 3.65, 'gyaku', .34], [b + 4.3, 'jodan', .55], [b + 4.95, 'kiri', .32], [b + 5.5, 'kamae', .85]); } };
  // A cut (u 0..1 over the key): a small pull back, the whip through and 10% past the target, then it settles back. Smooth all the way.
  const SWING = { slash: 1, rise: 1, kiri: 1, kesa: 1, gyaku: 1 }, q5 = u => u * u * u * (u * (u * 6 - 15) + 10);
  const whip = u => -.08 * Math.sin(Math.PI * clamp(u / .24, 0, 1)) ** 2 + 1.1 * q5(clamp((u - .14) / .36, 0, 1)) - .1 * q5(clamp((u - .5) / .5, 0, 1));
  // The five adventures. keys: poses; walk: [from, to, place]; face: [second, +1 right / -1 left]. Seconds count from the start of the adventure, places are in heights from his spot.
  const SHORE = 9; // "walk to the water": the real place is measured on the island
  const ADVENTURES = [
    { name: 'butterfly', keys: [[3, 'look', 1], [5.4, 'stand', 1], [13.4, 'reach', .9], [16, 'stand', 1], [23, 'reach', .9], [26.5, 'stand', 1.1], [41.6, 'reach', .9], [44.4, 'stand', 1], [57.4, 'wave', 1], [61.4, 'stand', 1]],
      walk: [[6, 13, -1.7], [17, 22.5, -2.9], [29.5, 41, .9], [62.6, 66.6, 0]], face: [[4.8, -1], [28.6, 1], [61.8, -1], [67, 1]] },
    { name: 'fishing', keys: [[1, 'look', 1], [2.6, 'stand', .9], [8, 'fish', 2], [38.6, 'pull', .45], [42, 'fish', 1.2], [44, 'stand', 1.6], [45.8, 'carry', .9], [51.4, 'bow', 1.1], [56, 'stand', 1.3]],
      walk: [[3.4, 7.6, SHORE], [46.6, 50.4, 1.2], [61, 66, 0]], face: [[45.8, -1], [67, 1]] },
    { name: 'kite', keys: [[2, 'kite', 1.2], [58, 'stand', 1.6]], walk: [[4, 10.5, -1.9], [17, 24, .5], [33, 38, -.9], [47, 52, 0]], face: [] },
    { name: 'flute', keys: [[1, 'sit', 2.2], [4.4, 'flute', 1.4], [60, 'sit', 1.5], [63.4, 'stand', 2]], walk: [], face: [] },
    { name: 'sweeping', keys: [[1.4, 'sweep', 1.2], [25, 'proud', 1], [32.6, 'slump', 1.3], [38, 'look', 1.2], [41, 'sweep', 1.2], [61, 'proud', 1], [65, 'stand', 1.2]],
      walk: [[4, 23, -2.3], [42.5, 60, 0]], face: [[2.8, -1], [40, 1]] },
  ];
  // Every night something climbs out of the lake. He wakes, waits, is suddenly behind it; it stands still for a breath, the cuts light up, it falls apart into petals.
  // walk entries with a 4th value are the leap: he is simply there.
  // It wades out, walks up the island, stops to roar (he drops into his stance), comes on faster, and time stops mid-stride.
  const ARMED0 = n => ['guard', 'raise', 'slash', 'low', 'rise', 'cut', 'kamae', 'jodan', 'kiri', 'hasso', 'kesa', 'gyaku'].includes(n);
  const NIGHT = 258, ROAR = 16.2, LEAP = 25.6, SPLIT = LEAP + 1.7, NIGHT_LEN = LEAP + 26.6, MON0 = -7.3;
  const monSpeed = n => .14 * (sstep(1.6, 2.6, n) - sstep(5.4, 6.4, n)) + .2751 * (sstep(6, 7.6, n) - sstep(ROAR - 2.2, ROAR - .4, n)) + .3521 * sstep(ROAR + 2, ROAR + 3.4, n); // slow, like the dead
  const MON_D = new Float32Array(Math.ceil(LEAP / .02) + 2); for (let i = 1; i < MON_D.length; i++) MON_D[i] = MON_D[i - 1] + .02 * monSpeed((i - .5) * .02);
  const monDist = n => { const f = clamp(n, 0, LEAP) / .02, i = Math.min(MON_D.length - 2, f | 0); return lerp(MON_D[i], MON_D[i + 1], f - i); };
  const monX = n => MON0 + monDist(n), BEHIND = monX(LEAP) - 1.25;
  const MON_STRIDE = monDist(ROAR) / Math.max(1, Math.round(monDist(ROAR) / .34)) * 2; // fitted so it stops to roar with both feet down
  const VISITOR = { name: 'visitor', keys: [[4.2, 'sit', .9], [9.5, 'stand', .9], [ROAR + .5, 'iai', .9], [LEAP, 'cut', .1], [LEAP + 2.8, 'noto', 1], [LEAP + 4.8, 'stand', 1.2], [LEAP + 20.6, 'sit', 1.9], [LEAP + 23, 'sleep', 2.6]],
    walk: [[LEAP, LEAP, BEHIND, 1], [LEAP + 6.8, LEAP + 19.8, 0]], face: [[5.5, -1], [LEAP + 5.4, 1]] };
  const DAYS = ADVENTURES.map(v => {
    const K = [[8, 'sit', 2.2], [10.6, 'stand', 1.8], [12.6, 'stretch', 1.3], [14.6, 'kamae', 1.8]]; drill(K, 16.6, 4);
    K.push([42.8, 'stand', 1.8], [45.2, 'sit', 2.4]);
    for (let k = 0; k < 7; k++) K.push([48.6 + k * 3, 'eat', 1.4], [50.1 + k * 3, 'bite', 1.3]);
    K.push([69.6, 'sit', 1.6], [72.4, 'stand', 1.8]);
    for (const [t, pose, len] of v.keys) K.push([ADV + t, pose, len]);
    K.push([147, 'kamae', 1.8]); drill(K, 149.2, 3);
    K.push([170.4, 'stand', 1.8], [172.8, 'sit', 2.4], [181, 'pet', 1.6], [202.4, 'sit', 1.6], [204.8, 'sleep', 2.8]);
    for (const [t, pose, len] of VISITOR.keys) K.push([NIGHT + t, pose, len]);
    return K;
  });
  let SAM_KEYS = DAYS[0];
  // the moments he draws (+1) or sheathes (-1) the sword; the night's draw is too fast to see and is left out
  const SW_EV = DAYS.map(K => { const E = []; for (let i = 1; i < K.length; i++) { const a = ARMED0(K[i - 1][1]), b = ARMED0(K[i][1]); if (b && !a && K[i][0] < NIGHT) E.push([K[i][0], 1, K[i - 1][1]]); if (a && !b) E.push([K[i][0], -1, K[i - 1][1]]); } return E; });
  const DRAW_LEN = 1.75, SHEATH_LEN = 2.5;
  const lerpA = (a, b, k) => { const d = ((b - a) % 360 + 540) % 360 - 180; return a + d * k; };
  const dayBase = Math.floor(Date.now() / 1000 / CFG.cycle); // so a fresh start does not always begin with the same adventure
  const J = ['hip', 'neck', 'head', 'fb', 'ff', 'hl', 'hr'];
  const ARMED = ['guard', 'raise', 'slash', 'low', 'rise', 'cut', 'kamae', 'jodan', 'kiri', 'hasso', 'kesa', 'gyaku'], isArmed = n => ARMED.includes(n) ? 1 : 0;
  function samRaw(t) {
    t = ((t % SAM_LOOP) + SAM_LOOP) % SAM_LOOP;
    let k = SAM_KEYS.length - 1; while (k > 0 && SAM_KEYS[k][0] > t) k--;
    const cur = SAM_KEYS[k], prev = SAM_KEYS[(k + SAM_KEYS.length - 1) % SAM_KEYS.length], u = clamp((t - cur[0]) / cur[2], 0, 1);
    const e = q5(u), sw = SWING[cur[1]] ? 1 : 0;
    return { cur, prev, a: POSE[prev[1]], b: POSE[cur[1]], u, e, swing: sw, ew: sw ? whip(u) : e, eb: sw ? q5(Math.min(1, u / .6)) : e, since: t - cur[0] };
  }
  // during a cut the hands swing round the shoulder (not straight through the body) and reach out at the middle of it
  function arcHand(r, j, e, eb) {
    const A = r.a, B = r.b, ax = A.neck[0], ay = A.neck[1] - .035, bx = B.neck[0], by = B.neck[1] - .035;
    const ta = Math.atan2(A[j][1] - ay, A[j][0] - ax); let tb = Math.atan2(B[j][1] - by, B[j][0] - bx);
    if (tb - ta > Math.PI) tb -= 2 * Math.PI; else if (ta - tb > Math.PI) tb += 2 * Math.PI;
    const th = lerp(ta, tb, e), rr = lerp(Math.hypot(A[j][0] - ax, A[j][1] - ay), Math.hypot(B[j][0] - bx, B[j][1] - by), eb) + .045 * Math.sin(Math.PI * clamp(e, 0, 1));
    return [lerp(ax, bx, eb) + Math.cos(th) * rr, lerp(ay, by, eb) + Math.sin(th) * rr];
  }
  // The pose is averaged over a short moment, so every move eases into the next one; the body leads, head and hat follow. Cuts stay crisp.
  const LAG = { hip: -.04, neck: 0, head: .07, fb: 0, ff: 0, hl: .03, hr: .03 }, SMN = 4;
  function samPose(t) {
    const n = samRaw(t), p = { name: n.cur[1], from: n.prev[1], u: n.u, since: n.since, len: n.cur[2], a: n.a, b: n.b, sw: 0, hat: 0, sit: 0, armed: 0, bite: 0, free: 0 };
    let dist = 9; for (const k of SAM_KEYS) if (k[2] < .3 || SWING[k[1]]) dist = Math.min(dist, Math.max(0, k[0] - t, t - k[0] - k[2]));
    const w = lerp(.05, .34, sstep(0, .55, dist)); let sum = 0;
    for (const j of J) p[j] = [0, 0];
    for (let i = -SMN; i <= SMN; i++) {
      const c = Math.cos(i / (SMN + 1) * Math.PI / 2), g = c * c, at = t + i / SMN * w, q = samRaw(at), o = samRaw(at - .1 * w / .34); sum += g;
      for (const j of J) {
        const r = LAG[j] ? samRaw(at - LAG[j] * w / .34) : q;
        if (r.swing && (j === 'hl' || j === 'hr')) { const v = arcHand(r, j, r.ew, r.eb); p[j][0] += g * v[0]; p[j][1] += g * v[1]; continue; }
        const e = r.eb; let y = lerp(r.a[j][1], r.b[j][1], e);
        if ((j === 'ff' || j === 'fb') && !r.a.sit && !r.b.sit) y += Math.min(.05, Math.abs(r.b[j][0] - r.a[j][0]) * .45) * Math.sin(Math.PI * e); // a foot that moves is lifted, never slid
        p[j][0] += g * lerp(r.a[j][0], r.b[j][0], e); p[j][1] += g * y;
      }
      p.sw += g * lerp(q.a.sw, q.b.sw, q.ew); p.sit += g * lerp(q.a.sit, q.b.sit, q.e); p.hat += g * lerp(o.a.hat, o.b.hat, o.e);
      p.armed += g * lerp(isArmed(q.prev[1]), isArmed(q.cur[1]), q.e); p.bite += g * lerp(q.prev[1] === 'bite' ? 1 : 0, q.cur[1] === 'bite' ? 1 : 0, q.e); p.free += g * lerp(q.prev[1] === 'stand' ? 1 : 0, q.cur[1] === 'stand' ? 1 : 0, q.e);
    }
    for (const j of J) { p[j][0] /= sum; p[j][1] /= sum; }
    for (const k of ['sw', 'hat', 'sit', 'armed', 'bite', 'free']) p[k] /= sum;
    return p;
  }
  // middle joint of a two-bone limb, bending toward side (+1 / -1)
  function bend(a, b, l, side) {
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.max(1e-4, Math.hypot(dx, dy)), h = Math.sqrt(Math.max(0, l * l - d * d / 4));
    return [(a[0] + b[0]) / 2 - dy / d * h * side, (a[1] + b[1]) / 2 + dx / d * h * side];
  }
  const C_RED = [.95, .2, .3], C_RED2 = [.62, .1, .22], C_IND = [.34, .4, .98], C_IND2 = [.22, .24, .66], C_SKIN = [1.1, .78, .62], C_STRAW = [1.15, .86, .5], C_STEEL = [.95, 1.05, 1.3], C_CAT = [1.05, .97, .98], C_CAT2 = [1.1, .56, .24], C_SAYA = [.3, .1, .16], C_GOLD = [1.2, .85, .35], C_PINK = [1.3, .5, .82];
  const T_ROBE = ['%', '#', '8', '&', '$'], T_PANT = ['H', '|', 'H', '|', 'W'], T_STRAW = ['=', '~', '^', '='], T_SKIN = ['o', 'e', 'o'], T_CAT = ['o', 'c', 'a', 'o', 'e'];
  function updateSamurai() {
    samN = 0;
    if (!scene || !CFG.samurai) return;
    const s = scene, U = s.U, h = U * .145, t = (simT % CFG.cycle) / CFG.cycle * DAY, xw0 = .25, X0 = s.cx + xw0 * U, gy = xw => s.wy(TREE.moundW(xw)), Y0 = gy(xw0) + h * .015;
    const cell0 = clamp(h / 24, 4, 14), blkI = GI.BLK, ground = x => (Y0 - gy(xw0 + x * h / U) - h * .015) / h;
    const dayNo = dayBase + Math.floor(simT / CFG.cycle), advNo = CFG.adv ? CFG.adv - 1 : ((dayNo % 5) + 5) % 5, adv = ADVENTURES[advNo], av = t - ADV, out = av > 0 && av < ADV_LEN;
    SAM_KEYS = DAYS[advNo];
    const p = samPose(t), breath2 = Math.sin(simT * 1.6);
    const t2 = t < 30 ? t + DAY : t, env = (a, b, c, d) => sstep(a, b, t2) - sstep(c, d, t2), nv = t - NIGHT, night = nv > 0 && nv < NIGHT_LEN, asleep = env(206.6, 209.1, 367.6, 369.2) * (1 - (sstep(3.4, 4.6, nv) - sstep(LEAP + 23.2, LEAP + 25.6, nv))), awake = 1 - asleep;
    // small living motions: he never freezes completely
    p.hip[0] += .004 * awake * Math.sin(simT * .9); p.neck[0] += .007 * awake * Math.sin(simT * .9 - .5); p.head[0] += .009 * awake * Math.sin(simT * .9 - .9);
    p.hl[1] += .006 * awake * Math.sin(simT * 1.6 - .6); p.hr[1] += .006 * awake * Math.sin(simT * 1.6 - .8); p.sw += 1.6 * Math.sin(simT * 1.3);
    p.neck[1] += .006 * breath2; p.head[1] += .008 * breath2;
    p.hl[1] += .014 * asleep * breath2; p.hr[1] += .014 * asleep * breath2;
    // where he is on the island (rx), which way he looks (F), how fast he walks (wk)
    if (s.shore === undefined) { s.shore = .8; while (s.shore < 2.6 && gy(xw0 + (s.shore + .42) * h / U) < s.waterY - h * .02) s.shore += .02; }
    let rx = 0, F = 1, wk = 0, gait2 = 0;
    if (out || night) {
      const plan = out ? adv : VISITOR, av = out ? t - ADV : nv;
      for (const [a, b, to, leap] of plan.walk) {
        if (leap) { if (av >= a) rx = to; continue; }
        const end = to === SHORE ? s.shore : to, u = clamp((av - a) / (b - a), 0, 1), e = u * u * (3 - 2 * u);
        if (u > 0) { gait2 += Math.abs(end - rx) * e; wk = Math.max(wk, sstep(0, .22, Math.abs(end - rx) * 6 * u * (1 - u) / (b - a))); rx = lerp(rx, end, e); }
      }
      let dir = 1; for (const [at, d] of plan.face) { F = lerp(F, d, sstep(0, .5, av - at)); dir = d; }
      if (Math.abs(F) < .25) F = .25 * (F < 0 ? -1 : 1);
      const back = plan.name === 'kite' && ((av > 4 && av < 10.5) || (av > 33 && av < 38)) ? -1 : 1; // backwards, eyes on the kite
      const st = .56, foot = o => { const q = (((gait2 / st * back + o) % 1) + 1) % 1; return q < .5 ? [.14 - .56 * q, 0] : [-.14 + .28 * sstep(.5, 1, q), .065 * Math.sin((q - .5) * 2 * Math.PI)]; };
      if (wk > 0) {
        const A = foot(0), Bf = foot(.5), sw = Math.cos(gait2 / st * 2 * Math.PI) * .13;
        p.ff[0] = lerp(p.ff[0], A[0], wk); p.ff[1] += A[1] * wk; p.fb[0] = lerp(p.fb[0], Bf[0], wk); p.fb[1] += Bf[1] * wk;
        const bob = .012 * Math.cos(gait2 / st * 4 * Math.PI) * wk; for (const j of ['hip', 'neck', 'head', 'hl', 'hr']) p[j][1] -= bob;
        p.neck[0] += .02 * wk; p.head[0] += .03 * wk;
        p.hr[0] = lerp(p.hr[0], .07 - sw, wk * p.free); p.hl[0] = lerp(p.hl[0], .04 + sw, wk * p.free);
      }
    }
    { const B = MS.block, s0 = simT - B.t; if (B.push && s0 >= 0 && s0 < 1.6) rx += F * B.push * sstep(0, .1, s0) * (1 - sstep(.55, 1.45, s0)); } // a heavy blow pushes him back; he steps back in
    const gr = ground(rx), PX = x => X0 + (rx + F * x) * h, PY = y => Y0 - (gr + y) * h; // his own frame -> screen
    for (const j of J) p[j][1] += (ground(rx + F * p[j][0]) - gr) * (1 - sstep(.22, .5, p[j][1])); // follow the slope of the island
    // ---- the sword. Drawn for real: the hand takes the hilt, the left hand pulls the sheath back, the blade slides out until the tip leaves the mouth,
    // then turns forward. Put away for real: a flick, the blade turned around to the mouth, slid in slowly, the last bit with a click.
    const lowS = Math.max(p.sit, clamp(1 - Math.abs(p.neck[1] - p.hip[1]) / .2, 0, 1)), sdx = lerp(-.38, -.35, lowS), sdy = lerp(-.15, -.08, lowS), sdl = Math.hypot(sdx, sdy), sd = [sdx / sdl, sdy / sdl], sdA = Math.atan2(sd[1], sd[0]) * 180 / Math.PI;
    const mouth0 = [p.hip[0] + .05, p.hip[1] + .05], along = k => [mouth0[0] + sd[0] * k, mouth0[1] + sd[1] * k], grip = along(-.045);
    const sws = { drawn: p.armed > .5, hx: p.hr[0], hy: p.hr[1], ang: p.sw, clip: .56, fs: 1, off: 0, glint: 0, gx: 0, gy: 0 };
    if (!sws.drawn) { sws.hx = grip[0]; sws.hy = grip[1]; sws.ang = sdA; sws.clip = 0; }
    {
      let ev = null; for (const e of SW_EV[advNo]) { const s0 = t - e[0]; if (s0 >= 0 && s0 < (e[1] > 0 ? DRAW_LEN : SHEATH_LEN)) ev = [e[1], s0, e[2]]; }
      const turn = tr => { const c = Math.cos(Math.PI * tr); return [Math.abs(c), c >= 0 ? sdA : sdA + 180]; }; // the blade turning in front of him, seen from the side: it shortens, then grows the other way
      if (ev && ev[0] > 0) {
        const s0 = ev[1], g = q5(clamp(s0 / .42, 0, 1)), kp = q5(clamp((s0 - .55) / .4, 0, 1)), tr = q5(clamp((s0 - .93) / .4, 0, 1)), W = g * (1 - q5(clamp((s0 - 1.25) / .5, 0, 1)));
        const off = .21 * kp * (1 - tr), hp = along(-.045 - .31 * kp), hand = [lerp(hp[0], p.hr[0], tr * .7), lerp(hp[1], p.hr[1], tr * .7)];
        const gL = g * (1 - q5(clamp((s0 - .95) / .45, 0, 1))), mouth = along(off);
        p.hl[0] = lerp(p.hl[0], mouth[0] + sd[0] * .03, gL); p.hl[1] = lerp(p.hl[1], mouth[1] + sd[1] * .03, gL);
        sws.off = off;
        if (s0 < .55) { p.hr[0] = lerp(p.hr[0], grip[0], g); p.hr[1] = lerp(p.hr[1], grip[1], g); Object.assign(sws, { drawn: false, hx: grip[0], hy: grip[1], ang: sdA, clip: 0 }); }
        else {
          const [fs, ang] = turn(tr);
          p.hr[0] = lerp(p.hr[0], hand[0], W); p.hr[1] = lerp(p.hr[1], hand[1], W);
          Object.assign(sws, { drawn: true, hx: p.hr[0], hy: p.hr[1], ang: lerpA(p.sw, ang, W), fs: lerp(1, fs, W), clip: kp < 1 ? .045 + .52 * kp : .56 });
        }
        sws.glint = sstep(.86, .94, s0) - sstep(.98, 1.25, s0); [sws.gx, sws.gy] = mouth;
      } else if (ev) {
        const s0 = ev[1], P0 = POSE[ev[2]] || POSE.kamae, fl = q5(clamp(s0 / .2, 0, 1)), bk = q5(clamp((s0 - .22) / .3, 0, 1)), tr = q5(clamp((s0 - .55) / .5, 0, 1));
        const ki = clamp((s0 - 1.1) / .85, 0, 1) ** 1.8, kp = 1 - ki, W = 1 - q5(clamp((s0 - 2.0) / .45, 0, 1));
        const off = .21 * (s0 < 1.1 ? q5(clamp((s0 - .55) / .5, 0, 1)) : kp), mouth = along(off), C = [P0.hr[0] + .1, P0.hr[1] - .08], ready = along(-.045 - .31);
        let hand = [lerp(P0.hr[0], C[0], fl), lerp(P0.hr[1], C[1], fl)]; const mv = q5(clamp((s0 - .4) / .65, 0, 1));
        hand = [lerp(hand[0], ready[0], mv), lerp(hand[1], ready[1], mv)];
        if (s0 >= 1.1) hand = along(-.045 - .31 * kp);
        const gL = q5(clamp((s0 - .25) / .35, 0, 1)) * W; p.hl[0] = lerp(p.hl[0], mouth[0] + sd[0] * .03, gL); p.hl[1] = lerp(p.hl[1], mouth[1] + sd[1] * .03, gL);
        sws.off = off;
        if (s0 < 1.95) {
          let ang = lerpA(lerpA(P0.sw, -28, fl), sdA + 180, bk), fs = 1; if (s0 >= .55) [fs, ang] = turn(1 - tr);
          p.hr[0] = hand[0]; p.hr[1] = hand[1]; Object.assign(sws, { drawn: true, hx: hand[0], hy: hand[1], ang, fs, clip: s0 >= 1.1 ? .045 + .52 * kp : .56 });
        } else { p.hr[0] = lerp(p.hr[0], grip[0], W); p.hr[1] = lerp(p.hr[1], grip[1], W); Object.assign(sws, { drawn: false, hx: grip[0], hy: grip[1], ang: sdA, clip: 0 }); }
        sws.glint = .7 * (sstep(1.9, 1.95, s0) - sstep(2, 2.3, s0)); [sws.gx, sws.gy] = mouth;
      }
    }
    { // the mouse swung at him while he holds the sword: he turns the blade across its path and blocks it
      const B = MS.block, sdt = clamp(simT - MS.lastT, 0, .05); MS.lastT = simT;
      if (MS.on && p.armed > .7 && awake > .9 && !night) {
        const sh = [p.neck[0], p.neck[1] - .035], mx = ((MS.sx - X0) / h - rx) / F - sh[0], my = (Y0 - MS.sy) / h - gr - sh[1], vx = MS.svx / h / F, vy = -MS.svy / h, sp = Math.hypot(vx, vy), d = Math.hypot(mx, my);
        if (d < .62 && d > .05 && sp > 1.1 && -(mx * vx + my * vy) > .2 * d * sp && simT - B.t > .14) {
          const ux = vx / sp, uy = vy / sp, ir = clamp(d, .24, .5), ix = mx / d * ir, iy = my / d * ir;
          let best = null;
          for (const sg of [1, -1]) { const nx = -uy * sg, ny = ux * sg, hx = ix - nx * .27, hy = iy - ny * .27, l = Math.hypot(hx, hy), sc = l + (ny < 0 ? .14 : 0); if (!best || sc < best[5]) best = [hx, hy, l, nx, ny, sc]; }
          let [hx, hy, l, nx, ny] = best; if (l > .34) { hx *= .34 / l; hy *= .34 / l; }
          Object.assign(B, { t: simT, hx: sh[0] + hx, hy: sh[1] + hy, a: Math.atan2(ny, nx) * 180 / Math.PI, power: clamp(sp / 4, .3, 1), ux, uy });
          B.push = Math.sign(ux || 1) * .17 * B.power;
          for (const fx of [p.fb[0], p.ff[0]]) for (let i = 0; i < 5; i++) MS.sparks.push([PX(fx + (prng() - .5) * .08), PY(.01), -F * Math.sign(ux || 1) * h * (.3 + .6 * prng()), -h * (.2 + .5 * prng()), .35 + .3 * prng(), i % 2 ? ',' : '·', [.9, .62, .85]]); // dust kicked up as he is pushed
          const px = PX(sh[0] + ix), py = PY(sh[1] + iy);
          for (let i = 0; i < 16; i++) { const an = Math.atan2(-uy, -ux * F) + (prng() - .5) * 2.6, v = h * (1.2 + 2.6 * prng()) * B.power; MS.sparks.push([px, py, Math.cos(an) * v, -Math.sin(an) * v, .25 + .35 * prng(), i % 3 ? '*' : i % 2 ? '✦' : '·']); }
          MS.sparks.push([px, py, 0, 0, .22, 'FLASH']);
          if (!CFG.reduced) { camX += h * .02 * B.power * (prng() - .5); camY += h * .02 * B.power * (prng() - .5); }
        }
      }
      const dt0 = simT - B.t, arm = sstep(.6, .85, p.armed), kb = sstep(0, .06, dt0) * (1 - sstep(.32, .8, dt0)) * arm;
      if (kb > 0) {
        const a = B.a * Math.PI / 180, ring = 7 * Math.sin(dt0 * 70) * Math.exp(-dt0 * 9);
        p.hr[0] = lerp(p.hr[0], B.hx, kb); p.hr[1] = lerp(p.hr[1], B.hy, kb); p.hl[0] = lerp(p.hl[0], B.hx - Math.cos(a) * .065, kb); p.hl[1] = lerp(p.hl[1], B.hy - Math.sin(a) * .065, kb);
        p.sw = lerpA(p.sw, B.a + ring, kb); sws.hx = p.hr[0]; sws.hy = p.hr[1]; sws.ang = p.sw; sws.fs = 1; sws.clip = .56;
      }
      if (dt0 >= 0 && dt0 < 1.6 && B.power) { // the weight of it: knees give, the body sinks and leans away, the blade is pressed back toward him, then he steps back in
        const w = B.power * sstep(0, .07, dt0) * (1 - sstep(.25, 1, dt0)) * arm, back = .055 * w;
        p.hip[1] -= .085 * w; p.neck[1] -= .08 * w; p.head[1] -= .08 * w; p.hip[0] -= back * .5; p.neck[0] -= back; p.head[0] -= back * 1.3; p.hat -= 8 * w;
        p.fb[0] -= .05 * w; p.ff[0] += .025 * w;
        const press = .04 * w; for (const j of ['hl', 'hr']) { p[j][0] += (B.ux || 0) * press; p[j][1] += (B.uy || 0) * press - .035 * w; }
        sws.hx = p.hr[0]; sws.hy = p.hr[1];
        const st = dt0 - .62; if (st > 0 && Math.abs(B.push) > .04) { p.ff[1] += .04 * Math.sin(Math.PI * clamp(st / .38, 0, 1)); p.fb[1] += .035 * Math.sin(Math.PI * clamp((st - .38) / .38, 0, 1)); }
      }
      MS.blocking = kb;
      for (const sp of MS.sparks) { sp[0] += sp[2] * sdt; sp[1] += sp[3] * sdt; sp[3] += h * 6 * sdt; sp[2] *= Math.exp(-sdt * 3); sp[4] -= sdt; }
      MS.sparks = MS.sparks.filter(sp => sp[4] > 0);
    }
    const petting = env(181.4, 183, 201.8, 203.2);
    if (petting > 0) { const w = Math.sin(simT * 3.2), hx = .345 + .035 * w, hy = ground(.44) + .32 + .008 * w; p.hr[0] = lerp(p.hr[0], hx, petting); p.hr[1] = lerp(p.hr[1], hy, petting); }

    const emit = (x, y, g, sc, c, k, a, rot, sx = 1) => { // screen px
      if (a < .01 || samN >= SAM_MAX - 2) return;
      let o = samN++ * STRIDE; const O = samOut;
      O[o] = x; O[o + 1] = y; O[o + 2] = g; O[o + 3] = sc / s.ch; O[o + 4] = c[0] * k; O[o + 5] = c[1] * k; O[o + 6] = c[2] * k; O[o + 7] = a; O[o + 8] = 0; O[o + 9] = 0; O[o + 10] = 0; O[o + 11] = 1; O[o + 12] = rot || 0; O[o + 13] = sx;
      const ry = 2 * s.waterY - y, f = 1 - (s.waterY - y) / ((H - s.waterY) * 1.4);
      if (g !== blkI && ry > s.waterY && f > 0) { o = samN++ * STRIDE; O[o] = x; O[o + 1] = ry; O[o + 2] = g; O[o + 3] = sc / s.ch; O[o + 4] = c[0] * k * .55; O[o + 5] = c[1] * k * .42; O[o + 6] = c[2] * k * .6; O[o + 7] = a * .5 * f; O[o + 8] = 0; O[o + 9] = 0; O[o + 10] = (x * .013) % 6.28; O[o + 11] = 5; O[o + 12] = Math.PI - (rot || 0); O[o + 13] = -sx; }
    };
    let LX = x => X0 + x * h, LY = y => Y0 - y * h; // frame the shapes below are drawn in: first the island, later him
    // paint capsules on the character grid; every cell fades in and out by how much of it a shape covers, so nothing pops while he moves
    let cell = cell0, cw2 = cell * .58, cells = samCells; const tint = [0, 0, 0];
    const begin = c => { cell = c; cw2 = c * .58; cells.clear(); };
    const cap = (a, ra, b, rb, color, tex, gain) => {
      const ax = LX(a[0]), ay = LY(a[1]), bx = LX(b[0]), by = LY(b[1]); ra *= h; rb *= h;
      const R = Math.max(ra, rb) + cw2, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-6;
      const c0 = Math.floor((Math.min(ax, bx) - R) / cw2), c1 = Math.ceil((Math.max(ax, bx) + R) / cw2), r0 = Math.floor((Math.min(ay, by) - R) / cell), r1 = Math.ceil((Math.max(ay, by) + R) / cell);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const x = (c + .5) * cw2, y = (r + .5) * cell, u = clamp(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1), rr = ra + (rb - ra) * u;
        const nx = x - ax - dx * u, ny = y - ay - dy * u, d = Math.hypot(nx, ny), cov = sstep(0, 1, (rr + cw2 * .85 - d) / (cw2 * 1.2));
        if (cov < .03) continue;
        const e = d / Math.max(rr, cw2 * .5), lit = (.62 + .38 * clamp((-nx * .55 - ny * .8) / (rr + 1e-3), -1, 1) + .12 * (1 - Math.min(e, 1.2))) * (gain || 1) * (1 + .12 * sstep(.6, .85, e));
        let g;
        if (e > .72 && rr > cw2 * 1.1) { const an = Math.atan2(ny, nx) + Math.PI / 2, q = ((Math.round(an / (Math.PI / 4)) % 4) + 4) % 4; g = GI[['-', '\\', '|', '/'][q]]; if (q === 0) g = GI[ny < 0 ? '~' : '_']; }
        else g = GI[tex[(ih(c, r, 5) * tex.length) | 0]];
        const key = r * 4096 + c, o = cells.get(key);
        if (!o) cells.set(key, [x, y, g, color[0] * lit, color[1] * lit, color[2] * lit, cov]);
        else { for (let i = 0; i < 3; i++) o[3 + i] = lerp(o[3 + i], color[i] * lit, cov); o[6] += (1 - o[6]) * cov; if (cov > .5) o[2] = g; }
      }
    };
    const flush = (al = 1) => {
      for (const v of cells.values()) emit(v[0], v[1], blkI, cell * 1.02, [.075, .02, .07], 1, .94 * al * v[6]);
      for (const v of cells.values()) { tint[0] = v[3]; tint[1] = v[4]; tint[2] = v[5]; emit(v[0], v[1], v[2], cell * (.72 + .28 * v[6]), tint, 1.75, al * v[6]); }
    };
    const line = (x0, y0, x1, y1, g, sc, c, k, al) => { const px0 = LX(x0), py0 = LY(y0), px1 = LX(x1), py1 = LY(y1), d = Math.hypot(px1 - px0, py1 - py0), n = Math.max(1, Math.round(d / (sc * .5))), an = Math.atan2(py1 - py0, px1 - px0); for (let i = 0; i <= n; i++) emit(lerp(px0, px1, i / n), lerp(py0, py1, i / n), GI[g], sc, c, k, al === undefined ? 1 : al, an); };

    if (night) visitor(nv);
    LX = x => X0 + x * h; LY = y => Y0 - y * h;
    // ---- cat: naps, trots over to be petted, then curls up beside him. Three shapes (sitting, walking, curled) are blended into each other.
    {
      const home = .72, near = .44, cx = home + (near - home) * (sstep(177.1, 181.1, t) - sstep(203.4, 206.6, t)), curl = env(206.6, 209.6, 366.5, 369.5);
      const fed = adv.name === 'fishing' && out ? sstep(50, 51, av) - sstep(60, 61, av) : 0, tune = adv.name === 'flute' && out ? sstep(7, 10, av) - sstep(57, 60, av) : 0;
      const ww = (env(177, 177.7, 180.5, 181.3) + env(203.3, 204, 205.8, 206.6)) * (1 - curl), ws = Math.max(0, 1 - ww - curl), D = -1 + 2 * Math.max(env(203, 203.9, 206.9, 208.6), fed); // D -1 = looking at him
      const CS = 1.2, g0 = ground(cx), tail = Math.sin(simT * 1.5), gait = Math.sin(simT * 11), b = .004 * Math.sin(simT * 1.5), purr = Math.sin(simT * 3.2) * petting, up = .1 + .05 * tail;
      const q = v => [cx + v[0] * D * CS, g0 + v[1] * CS], mix = (S, K, C) => S.map((v, i) => v * ws + K[i] * ww + C[i] * curl);
      const part = (S, K, C, col, gain) => { const v = mix(S, K, C); cap(q(v), v[2], q([v[3], v[4]]), v[5], col, T_CAT, gain); };
      begin(cell0 * .85);
      part([-.035, .05, .052, .04, .13, .036], [-.08, .09, .042, .07, .09, .04], [-.05, .045, .045, .06, .045, .05 + b], C_CAT, .95);                             // body
      part([-.06, .07, .03, -.03, .11, .024], [-.03, .115, .022, .02, .115, .02], [.05, .065, .03, .01, .085, .025], C_CAT2);                                    // patch
      part([-.09, .04, .014, -.15, up * .6, .014], [-.09, .09, .014, -.14, .13, .013], [-.1, .02, .014, -.01, .012, .014], C_CAT2);                              // tail
      part([-.15, up * .6, .014, -.15 - .03 * tail, up + .05, .011], [-.14, .13, .013, -.15 - .02 * tail, .2, .011], [-.01, .012, .014, .09, .014, .012], C_CAT2);
      for (const [x, sg] of [[-.07, 1], [-.04, -1], [.04, 1], [.07, -1]]) { const f = x > 0 ? .06 + (x - .055) * .4 : -.03; part([f, x > 0 ? .1 : .03, .013, f + .004, .01, .013], [x, .07, .012, x + .025 * gait * sg, .006, .012], [x * .6, .035, .012, x * .6, .025, .012], C_CAT, .93); }
      const hd = mix([.085 + .006 * purr + .014 * tune * Math.sin(simT * 2.1), .2 - .012 * (petting + purr) - .05 * fed * (av > 53 && av < 59 ? .6 + .4 * Math.sin(simT * 7) : 0), .046], [.085, .135 + .004 * Math.abs(gait), .046], [.087, .038 + b, .036]), hq = q(hd);
      cap(hq, hd[2], [hq[0] + D * .006, hq[1] - .004], hd[2], C_CAT, T_CAT, 1.05); flush();
      const ex = X0 + hq[0] * h, ey = Y0 - hq[1] * h, w = h * CS, er = lerp(.03, .021, curl), bt = simT % 5.3, shut = clamp(petting * 1.4 + (bt < .24 ? Math.sin(bt / .24 * Math.PI) : 0), 0, 1), open = 1 - curl;
      for (const sx of [-1, 1]) emit(ex + sx * er * w, ey - (hd[2] + .007) * w, GI['^'], cell0 * 1.15, C_CAT2, 1.1, 1);
      for (const sx of [-.45, 1]) { const x = ex + D * .004 * w + sx * D * .02 * w, y = ey - .002 * w; emit(x, y, GI['·'], cell0 * 1.3, [.05, .25, .12], 1, (1 - shut) * open); emit(x, y, GI['-'], cell0 * .8, [.05, .25, .12], 1, shut * open); }
      const love = Math.max(petting, fed * sstep(55.5, 57, av)); if (love > 0) for (let i = 0; i < 3; i++) { const f = ((simT * .28 + i / 3) % 1); emit(X0 + (cx + .05 + .03 * Math.sin(f * 7 + i * 2)) * h, Y0 - (g0 + .36 + f * .3) * h, GI['♥'], cell0 * (1.5 + .5 * f), C_PINK, 1.1, Math.sin(f * Math.PI) * .9 * love); }
    }

    // ---- samurai
    LX = PX; LY = PY;
    const blade = sstep(.3, .95, p.armed);
    const lying = clamp(1 - Math.abs(p.neck[1] - p.hip[1]) / .2, 0, 1);
    begin(cell0);
    { // sheath at the hip
      const a = along(sws.off), b = [a[0] + sd[0] * .48, a[1] + sd[1] * .48];
      cap(a, .013, b, .011, C_SAYA, ['=', '='], 1.5); cap(a, .016, [a[0] + sd[0] * .025, a[1] + sd[1] * .025], .016, C_GOLD, ['=', 'o'], 1.1);
      const kb = bend(p.hip, p.fb, lerp(.25, .21, p.sit), 1 - 2 * sstep(.2, .8, p.sit)), kf = bend(p.hip, p.ff, lerp(.25, .21, p.sit), 1);
      const ua = .185, sh = [p.neck[0], p.neck[1] - .035], el = bend(sh, p.hl, ua, -1), er = bend(sh, p.hr, ua, -1);
      cap(sh, .034, el, .036, C_RED2, T_ROBE, .95); cap(el, .04, p.hl, .03, C_RED2, T_ROBE, .95); cap(p.hl, .02, p.hl, .02, C_SKIN, T_SKIN);      // far arm
      const w = lerp(.062, .05, p.sit);
      cap(p.hip, .07, kb, w, C_IND2, T_PANT); cap(kb, w, [p.fb[0], p.fb[1] + .035], w * 1.05, C_IND2, T_PANT);                                  // hakama
      cap([p.fb[0] - .01, p.fb[1] + .014], .016, [p.fb[0] + .035, p.fb[1] + .012], .014, C_SKIN, T_SKIN, .9);
      cap(p.hip, .075, kf, w * 1.05, C_IND, T_PANT); cap(kf, w * 1.05, [p.ff[0], p.ff[1] + .035], w * 1.15, C_IND, T_PANT);
      cap([p.ff[0] - .01, p.ff[1] + .014], .017, [p.ff[0] + .045, p.ff[1] + .012], .015, C_SKIN, T_SKIN);
      cap(p.hip, .078, [p.neck[0], p.neck[1] - .03], .088, C_RED, T_ROBE);                                                                                              // robe
      const dx = p.neck[0] - p.hip[0], dy = p.neck[1] - p.hip[1], dl = Math.hypot(dx, dy) || 1, ox = -dy / dl, oy = dx / dl, ob = [p.hip[0] + dx * .18, p.hip[1] + dy * .18];
      cap([ob[0] - ox * .06, ob[1] - oy * .06], .017, [ob[0] + ox * .06, ob[1] + oy * .06], .017, C_GOLD, ['=', '=', 'x'], .9);                  // sash
      cap([p.neck[0] - ox * .02, p.neck[1] - oy * .02], .012, [p.hip[0] + dx * .5 - ox * .035, p.hip[1] + dy * .5 - oy * .035], .01, C_CAT, ['/', '/'], .9); // collar
      cap(p.head, .05, [p.head[0] + .012, p.head[1] - .012], .048, C_SKIN, T_SKIN);                                                              // head
      cap([p.head[0] - .035, p.head[1] + .01], .03, [p.head[0] - .05, p.head[1] - .015], .02, [.16, .1, .2], ['#', '%'], 1.6);                   // hair
      const ha = p.hat * Math.PI / 180, hx = Math.cos(ha), hy = -Math.sin(ha), hc = [p.head[0] + .008 - hy * .03, p.head[1] + hx * .03];
      for (let k = 0; k < 4; k++) { const w = [.15, .108, .066, .02][k], o = k * .034; cap([hc[0] - hx * w - hy * o, hc[1] - hy * w + hx * o], .017, [hc[0] + hx * w - hy * o, hc[1] + hy * w + hx * o], .017, C_STRAW, T_STRAW, .82 + .1 * k); } // straw hat
      cap(sh, .04, er, .042, C_RED, T_ROBE, 1.08); cap(er, .046, p.hr, .034, C_RED, T_ROBE, 1.08); cap(p.hr, .021, p.hr, .021, C_SKIN, T_SKIN, 1.1); // near arm
    }
    flush();
    const sw = (hx, hy, ang, clip, fs = 1) => { // clip: how much of the blade is out of the sheath; fs < 1 while the blade turns toward us
      const a = ang * Math.PI / 180, c = Math.cos(a) * fs, q = Math.sin(a) * fs; line(hx - c * .07, hy - q * .07, hx + c * .035, hy + q * .035, '=', cell0, C_SAYA, 2.4, 1);
      const n = 20; for (let i = 0; i <= n; i++) { const r = .06 + .5 * i / n; if (r > clip) break; emit(LX(hx + c * r), LY(hy + q * r), GI['-'], cell0 * 1.5, C_STEEL, 1.25, 1, -a); }
      emit(LX(hx + c * .045), LY(hy + q * .045), GI['0'], cell0, C_GOLD, 1.2, 1);
    };
    const crescent = () => { // the slash: a pixel crescent that grows with the blade, white on its edge, ice blue, deep blue inside, a green ribbon through it; its tail then chases its head and it thins away
      const s0 = p.since, head = clamp(whip(clamp(s0 / p.len, 0, 1)), 0, 1.04), tail = head * q5(clamp((s0 - p.len * .5) / .42, 0, 1)), fade = 1 - sstep(p.len * .55, p.len * .55 + .45, s0);
      if (head - tail < .015 || fade <= 0) return;
      const gs = Math.max(2, cell0 * .78), G = new Map(), RO = .61, TM = .17 * (.3 + .7 * fade), WH = [1.2, 1.2, 1.32], ICE = [.42, .66, 1.25], DEEP = [.16, .22, .72], RIB = [.12, 1, .55];
      const at = u => { const hp = arcHand(p, 'hr', u, Math.min(1, u)), a = lerp(p.a.sw, p.b.sw, u) * Math.PI / 180; return [hp[0], hp[1], Math.cos(a), Math.sin(a)]; };
      const N = clamp(Math.ceil(Math.abs(p.b.sw - p.a.sw) * Math.PI / 180 * RO * (head - tail) * h / (gs * .45)), 8, 160), put = (x, y, rf, w) => { const X = Math.round(LX(x) / gs), Y = Math.round(LY(y) / gs), k = X * 65536 + Y, o = G.get(k); if (!o || (rf < 0 ? o[2] >= 0 && o[2] < .8 : o[2] >= 0 && o[2] < rf)) G.set(k, [X * gs, Y * gs, rf, w]); };
      for (let i = 0; i <= N; i++) {
        const w = i / N, [hx, hy, c, q] = at(lerp(tail, head, w)), th = Math.sin(Math.PI * Math.pow(w, .62)) ** .8 * TM, M = Math.max(1, Math.ceil(th * h / (gs * .45)));
        for (let j = 0; j <= M; j++) { const rf = j / M, r = RO - th * (1 - rf); put(hx + c * r, hy + q * r, rf, w); }
        if (w > .3) for (const o of [0, .1]) { const r = RO - th * (.45 + o + .3 * Math.sin(w * 6.5 + 1)); put(hx + c * r, hy + q * r, -1, w); }
      }
      for (const v of G.values()) { const rf = v[2]; emit(v[0], v[1], blkI, gs * 1.06, rf < 0 ? RIB : rf > .84 ? WH : rf > .3 ? ICE : DEEP, 1, fade * (.6 + .4 * v[3])); }
    };
    if (sws.drawn) {
      const sv = SWING[p.name], fast = !sv && p.len < .3, after = fast ? p.since / .55 : 9;
      const reach = clamp(p.since / p.len, 0, 1) ** 2;
      if (sv && !(MS.blocking > .05)) crescent();
      if (fast && after < 1) for (let i = 0; i < 46; i++) { // the night's cut leaves an arc of light
        const u = i / 45 * reach; if (reach <= .02) break;
        const hp = [lerp(p.a.hr[0], p.b.hr[0], u), lerp(p.a.hr[1], p.b.hr[1], u)], hx = hp[0], hy = hp[1], a = lerp(p.a.sw, p.b.sw, u) * Math.PI / 180, al = (1 - clamp(after, 0, 1)) * (.25 + .75 * i / 45);
        for (const [rr, sc, g] of [[.56, 1.2, '*'], [.5, 1, '+'], [.42, .9, '·']]) emit(LX(hx + Math.cos(a) * rr), LY(hy + Math.sin(a) * rr), GI[g], cell0 * sc, u > .6 ? C_STEEL : C_PINK, 1.2, al * (rr > .5 ? 1 : .55));
      }
      if (SWING[p.name] && p.since > 0 && p.since < p.len * .75 && !(MS.blocking > .05)) { // motion blur: the blade where it was a few milliseconds ago, fainter and fainter
        const r0 = samRaw(t), h0 = arcHand(r0, 'hr', r0.ew, r0.eb), dx = p.hr[0] - h0[0], dy = p.hr[1] - h0[1];
        for (let k = 1; k <= 9; k++) {
          const r = samRaw(t - k / 300); if (!r.swing || r.cur !== r0.cur) break;
          const hq = arcHand(r, 'hr', r.ew, r.eb), a = lerp(r.a.sw, r.b.sw, r.ew) * Math.PI / 180, c = Math.cos(a), q = Math.sin(a), al = .3 * (1 - k / 10) * blade;
          for (let i = 3; i <= 12; i++) { const rr = .06 + .5 * i / 12; emit(LX(hq[0] + dx + c * rr), LY(hq[1] + dy + q * rr), GI['-'], cell0 * 1.4, i > 8 ? C_STEEL : [.95, .75, 1.2], 1.1, al * (.4 + .6 * i / 12), -a); }
        }
      }
      sw(sws.hx, sws.hy, sws.ang, sws.clip, sws.fs);
    } else sw(sws.hx, sws.hy, sws.ang, 0);
    if (sws.glint > 0) { emit(LX(sws.gx), LY(sws.gy), GI['✦'], cell0 * (1 + 2.2 * sws.glint), [1.6, 1.5, 1.3], 1.3, sws.glint, simT * 2); emit(LX(sws.gx), LY(sws.gy), GI['-'], cell0 * 4 * sws.glint, [1.5, 1.45, 1.6], 1.2, sws.glint * .8, 0); }
    const meal = env(48.5, 49.6, 69.2, 70.2);
    if (meal > 0) { // rice bowl, chopsticks, steam
      const bx = p.hl[0] + .035, by = p.hl[1] + .045; begin(cell0 * .85); cap([bx - .035, by], .022, [bx + .035, by], .022, C_RED, ['(', ')', 'u'], 1.1); cap([bx - .025, by + .026], .014, [bx + .025, by + .026], .014, [1.2, 1.15, 1.1], ['8', 'o', '%'], 1.1); flush(meal);
      const m = [lerp(bx, p.hr[0] - .07, p.bite), lerp(by + .04, p.hr[1], p.bite)]; line(p.hr[0] + .03, p.hr[1] + .05, m[0], m[1], '-', cell0 * .8, C_STRAW, 1, meal); line(p.hr[0] + .045, p.hr[1] + .04, m[0] + .012, m[1] - .004, '-', cell0 * .8, C_STRAW, .8, meal);
      for (let i = 0; i < 3; i++) { const f = (simT * .4 + i / 3) % 1; emit(X0 + (bx - .02 + .02 * i + .012 * Math.sin(simT * 2 + i * 2)) * h, Y0 - (by + .06 + f * .12) * h, GI['~'], cell0 * .8, [.9, .8, .95], .7, Math.sin(f * Math.PI) * .5 * meal, 1.4); }
    }
    for (const sp of MS.sparks) { // sparks of the blocked blow
      if (sp[5] === 'FLASH') { const f = sp[4] / .22; emit(sp[0], sp[1], GI['✦'], cell0 * (2 + 5 * (1 - f)), [1.6, 1.4, 1.1], 1.4, f, simT * 3); emit(sp[0], sp[1], GI.O, cell0 * (1 + 6 * (1 - f)), C_PINK, 1.1, f * .5); continue; }
      emit(sp[0], sp[1], GI[sp[5]], cell0 * (.7 + .6 * Math.min(1, sp[4] * 3)), sp[6] || (sp[4] > .2 ? [1.6, 1.35, .7] : [1.4, .6, .9]), sp[6] ? 1 : 1.3, Math.min(1, sp[4] * 4), Math.atan2(sp[3], sp[2]));
    }
    if (night) cuts(nv);
    if (out) adventure(adv.name, av);
    if (asleep > 0) for (let i = 0; i < 3; i++) { const f = (simT * .22 + i / 3) % 1; emit(X0 + (p.head[0] + .06 + f * .16 + .02 * Math.sin(f * 9)) * h, Y0 - (p.head[1] + .12 + f * .42) * h, GI['z'], cell0 * (1 + 1.2 * f), [.95, .82, 1.15], 1, Math.sin(f * Math.PI) * .95 * asleep); }
    gl.bindBuffer(gl.ARRAY_BUFFER, samBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, samOut.subarray(0, samN * STRIDE));

    // ---- the night visitor: a drowned lake demon. Hunched back with a ridge of spines, horns, four eyes, a jaw full of teeth,
    // long clawed arms, legs bent like a beast's, a tail that drags. Its walk is driven by the distance it has covered, so the feet stay planted.
    function visitor(n) {
      const S = 1.5, nn = Math.min(n, LEAP), mx = monX(n), yw = (Y0 - s.waterY) / h, up = sstep(1.8, 6, n), alive = n < SPLIT, held = n >= LEAP;
      const gy0 = Math.max(ground(mx), yw - .22), base = lerp(yw - 1.75, gy0, up);
      // rings, bubbles and drips where it comes out
      const stir = sstep(0, 1.2, n) - sstep(6, 8, n), mx0 = monX(1.5);
      for (let i = 0; i < 7; i++) { const f = (simT * .45 + i / 7) % 1; for (const sx of [-1, 1]) emit(X0 + (mx0 + sx * (.12 + .75 * f)) * h, s.waterY + h * (.02 + .035 * (i % 3)), GI['~'], cell0 * 1.3, [.5, 1.1, 1.05], 1.1, (1 - f) * .8 * stir); }
      for (let i = 0; i < 12; i++) { const f = (simT * .9 + ih(i, 1, 61)) % 1, x = mx0 + (ih(i, 2, 62) - .5) * .9; emit(X0 + x * h, s.waterY - f * h * (.1 + .35 * ih(i, 3, 63) * up), GI[i % 2 ? 'o' : '°'], cell0 * (.8 + .6 * ih(i, 4, 64)), [.55, 1.1, 1.1], 1, Math.sin(f * Math.PI) * .9 * (sstep(.2, 1.4, n) - sstep(4.6, 6.2, n))); }
      if (up <= 0 || n > SPLIT + 4.6) return;
      const T = nn, wI = clamp(monSpeed(nn) / .27, 0, 1), q = .05 + monDist(nn) / MON_STRIDE, ph = 2 * Math.PI * q; // its own clock stops when time does
      const rear = sstep(ROAR - .7, ROAR + .1, nn) - sstep(ROAR + 1.4, ROAR + 2.2, nn), roar = sstep(ROAR, ROAR + .25, nn) - sstep(ROAR + 1.3, ROAR + 1.8, nn), stalk = sstep(ROAR + 2.1, ROAR + 3.4, nn), climb = 1 - sstep(4.2, 6.6, n);
      const hitOn = held && alive ? sstep(LEAP + .7, LEAP + .75, n) : 0, jolt = .012 * Math.sin(n * 90) * hitOn, hit = 1 + .9 * Math.max(0, Math.sin(n * 57)) * hitOn;
      const QX = x => X0 + (mx + (x + jolt) * S) * h, QY = y => Y0 - (base + y * S) * h; LX = QX; LY = QY;
      const M1 = [.17, .66, .6], M2 = [.08, .34, .4], BELLY = [.48, .88, .7], BONE = [1.15, 1.04, .82], BONE2 = [.7, .62, .52], SPINE = [.55, .36, .95], GLOW = [.35, 1.25, 1.15], MOUTH = [.8, .06, .16];
      const T_M = ['%', '&', '8', '#', '@', '$'], T_M2 = ['x', '%', 's', '&'], T_B = ['=', '-', '=', '~'], T_BONE = ['|', '/', '\\'];
      const gnd = x => (Math.max(ground(mx + x * S), yw - .22) - gy0) / S; // the ground under a point of it, in its own units
      // the stride: each foot is planted for 62% of it and swings forward for the rest
      const R = .62 * MON_STRIDE / S / 2, foot = o => { const f = (((q + o) % 1) + 1) % 1; if (f < .62) return [R - 2 * R * f / .62, 0, f]; const u = (f - .62) / .38; return [-R + R * (1 - Math.cos(Math.PI * u)), (o ? .022 : .07) * Math.sin(Math.PI * u), f]; }; // the far leg barely lifts: it drags
      // hips drop as each foot lands; the upper body leans over them and breathes
      // each step lands heavily (the dragging leg harder), the whole body lurches forward and sways
      const breath = Math.sin(T * 1.4), thud = Math.max(0, Math.cos(2 * ph - .63)) ** 3, lame = Math.max(0, Math.cos(ph - .3)) ** 4, bob = -wI * (.03 * Math.cos(2 * ph - .63) + .025 * lame);
      const hip = [.03 * Math.sin(ph) * wI, .44 + bob - .05 * stalk + .04 * rear - .1 * climb + .005 * breath];
      const L = .2 + .08 * wI + .1 * stalk - .5 * rear + .25 * climb + .03 * Math.sin(T * .6) + (.07 * thud + .05 * lame) * wI, cL = Math.cos(L), sL = Math.sin(L);
      const U2 = (x, y) => [hip[0] + x * cL + y * sL, hip[1] - x * sL + y * cL];
      const N = U2(.2, .31), hA = .3 * L - .08 - .65 * roar + .12 * stalk - .12 * climb + .09 * Math.sin(T * .7) + (.08 * Math.cos(2 * ph - 2.2) + .1 * lame) * wI * (1 - roar), cH = Math.cos(hA), sH = Math.sin(hA);
      const HP = (x, y) => [N[0] + x * cH + y * sH, N[1] - x * sH + y * cH];
      const jaw = .1 + .04 * breath + .85 * roar + .16 * stalk * (.5 + .5 * Math.sin(T * 2.3)), JP = HP(.09, -.045), cJ = Math.cos(hA + jaw), sJ = Math.sin(hA + jaw), JW = (x, y) => [JP[0] + x * cJ + y * sJ, JP[1] - x * sJ + y * cJ];
      const arm = sx => { // sx 1 near, -1 far: hangs and swings against its leg, reaches up when it roars, forward when it stalks
        const sh = U2(sx > 0 ? .15 : .1, sx > 0 ? .3 : .32), swing = -Math.cos(ph - .7) * sx * wI; // loose arms, swinging late
        let x = sh[0] + .12 + .16 * swing + .2 * stalk, y = .22 + .03 * Math.sin(T * 1.3 + sx) + .12 * stalk + .04 * Math.max(0, swing) - .03 * thud * wI;
        x = lerp(x, sh[0] - (sx > 0 ? .44 : .36), rear); y = lerp(y, sh[1] + (sx > 0 ? .04 : .14), rear); // it throws its arms back to roar
        x = lerp(x, sh[0] + .38, climb); y = lerp(y, sh[1] - .02, climb);
        const dx = x - sh[0], dy = y - sh[1], d = Math.hypot(dx, dy), m = .49; if (d > m) { x = sh[0] + dx / d * m; y = sh[1] + dy / d * m; }
        return [sh, bend(sh, [x, y], .25, -1), [x, y]];
      };
      const drawArm = (A, col, gain, sx) => {
        const [sh, el, hd] = A; cap(sh, .07, el, .052, col, T_M, gain); cap(el, .054, hd, .042, col, T_M2, gain); cap(hd, .045, hd, .045, col, T_M2, gain * 1.04);
        const a0 = Math.atan2(hd[1] - el[1], hd[0] - el[0]), spread = 1 + .8 * rear;
        for (let c = -1; c <= 1; c++) { const a = a0 + c * .34 * spread, b = a + .7, m = [hd[0] + Math.cos(a) * .055, hd[1] + Math.sin(a) * .055]; cap(hd, .015, m, .01, sx > 0 ? BONE : BONE2, T_BONE, gain); cap(m, .01, [m[0] + Math.cos(b) * .05, m[1] + Math.sin(b) * .05], .003, sx > 0 ? BONE : BONE2, T_BONE, gain); }
      };
      const legAt = (sx, o, col, gain) => {
        const f = foot(o), hj = [hip[0] + .03 * sx, hip[1] - .03], cx = hip[0] + f[0], cy = gnd(cx) + f[1];
        const hock = [cx - .075, cy + .12 + .3 * f[1]], kn = bend(hj, hock, .23, 1), toe = [cx + .03, cy + .03];
        cap(hj, .1, kn, .066, col, T_M, gain); cap(kn, .058, hock, .04, col, T_M, gain); cap(hock, .04, toe, .033, col, T_M2, gain);
        for (let c = -1; c <= 1; c++) cap([toe[0] + .01, toe[1] - .005 + c * .008], .012, [toe[0] + .085 + .012 * c, cy + .01 + .2 * f[1]], .003, sx > 0 ? BONE : BONE2, T_BONE, gain);
        return [cx, cy, f[2]];
      };
      begin(cell0);
      const farArm = arm(-1), nearArm = arm(1);
      legAt(-1, .5, M2, .9); drawArm(farArm, M2, .92, -1);
      { // tail: thick at the root, drags its tip, swings with the walk and lifts when it roars
        const root = U2(-.14, .02); let pv = root, pr = .08;
        for (let i = 1; i <= 8; i++) { const u = i / 8, sway = (.025 + .05 * rear) * u * Math.sin(T * 1.7 - u * 3.2 + ph * .5), y = Math.max(.02 + .012 * u, lerp(root[1], .03, Math.pow(u, .7)) + sway + .14 * rear * u * u), nx = [root[0] - .64 * u, y], r = lerp(.075, .012, u);
          cap(pv, pr, nx, r, M1, T_M, .9 - .1 * u); if (i < 7) cap([nx[0], nx[1] + r * .8], r * .35, [nx[0] - .03, nx[1] + r + .035 * (1 - u)], .003, SPINE, ['^', '/'], 1); pv = nx; pr = r; }
      }
      cap(hip, .11, U2(-.04, .12), .13, M1, T_M); cap(U2(-.04, .2), .15 + .004 * breath, U2(.04, .33), .15, M1, T_M, 1.02);       // haunches and hump
      cap(U2(.06, .16), .14 + .006 * breath, U2(.15, .29), .12, M1, T_M, 1.04); cap(U2(.15, .29), .1, N, .072, M1, T_M, 1.04);   // chest and neck
      cap(U2(.09, .02), .075, U2(.17, .2), .08, BELLY, T_B, .9);                                                                // pale belly
      for (let k = 0; k < 6; k++) { const g = .7 + .6 * (.5 + .5 * Math.sin(T * 2.2 - k * .9)); cap(U2(lerp(.07, -.13, k / 5), lerp(.1, .33, k / 5)), .015, U2(lerp(.07, -.13, k / 5) + .01, lerp(.1, .33, k / 5)), .012, GLOW, ['o', '·', '°'], g); } // glowing spots
      const BACK = [[.25, .39], [.17, .45], [.08, .48], [-.01, .48], [-.09, .44], [-.15, .36], [-.19, .25], [-.2, .13]];
      for (let k = 0; k < BACK.length; k++) { // a ridge of spines, tallest on the hump, swept back
        const a = U2(...BACK[Math.max(0, k - 1)]), b = U2(...BACK[Math.min(BACK.length - 1, k + 1)]), p0 = U2(...BACK[k]), tx = b[0] - a[0], ty = b[1] - a[1], tl = Math.hypot(tx, ty) || 1, len = .045 + .075 * Math.sin(Math.PI * (k + .5) / BACK.length) + .004 * Math.sin(T * 3 + k);
        cap(p0, .03, [p0[0] + ty / tl * len + tx / tl * len * .55, p0[1] - tx / tl * len + ty / tl * len * .55], .004, SPINE, ['^', '/', '<'], 1.05);
      }
      const horn = (dx, dy, col, gain) => { const P = [[.05, .08], [.01, .16], [-.07, .215], [-.13, .2]].map(v => HP(v[0] + dx, v[1] + dy)); cap(P[0], .032, P[1], .022, col, T_BONE, gain); cap(P[1], .022, P[2], .013, col, T_BONE, gain); cap(P[2], .013, P[3], .003, col, T_BONE, gain); };
      horn(.03, .012, BONE2, .85);
      for (let k = -1; k <= 1; k++) cap(HP(.0, .015 + k * .03), .02, HP(-.1, .03 + k * .07 + .006 * Math.sin(T * 4 + k)), .004, SPINE, ['/', '-', '\\'], 1.15); // gill frill
      if (jaw > .22) cap(HP(.11, -.035), .035, [(HP(.22, -.05)[0] + JW(.13, 0)[0]) / 2, (HP(.22, -.05)[1] + JW(.13, 0)[1]) / 2], .025, MOUTH, ['#', '%', '&'], .8 + .6 * roar); // inside of the mouth
      cap(JW(0, 0), .036, JW(.15, .0), .022, M2, T_M2, 1.02); cap(JW(.04, .024), .011, JW(.14, .02), .009, BONE, ['M'], 1.15); cap(JW(.13, .02), .012, JW(.135, .07), .003, BONE, T_BONE, 1.2); // jaw, teeth, tusk
      cap(HP(.06, .035), .08, HP(.14, .015), .066, M1, T_M, 1.08); cap(HP(.13, -.005), .05, HP(.26, -.03), .03, M1, T_M, 1.12);   // skull and snout
      cap(HP(.09, .07), .03, HP(.2, .04), .018, M2, T_M2, 1.25);                                                                  // heavy brow over the eyes
      cap(HP(.14, -.046), .011, HP(.245, -.052), .009, BONE, ['W'], 1.15); cap(HP(.235, -.045), .013, HP(.24, -.105), .003, BONE, T_BONE, 1.2); // teeth and fang
      horn(0, 0, BONE, 1);
      const nearFoot = legAt(1, 0, M1, 1.02), farFoot = foot(.5);
      drawArm(nearArm, M1, 1.07, 1);
      for (const [x, y, l] of [[.1, .55, .2], [.0, .4, .14], [-.12, .62, .16]]) { const b = U2(x, y - .44); cap(b, .012, [b[0] + .015 * Math.sin(T * 2 + x * 9), b[1] - l], .006, [.3, .62, .22], ['|', 's', ')', '('], 1); } // weed
      // whole, or in two halves that slide apart, fall and turn into petals
      const d = n - SPLIT, px = QX(.08), py = QY(.6), slide = sstep(0, .75, d), f1 = clamp((d - .45) / .75, 0, 1) ** 2, f2 = clamp((d - .8) / .95, 0, 1) ** 2, Hm = h * S;
      for (const v of cells.values()) {
        let x = v[0], y = v[1], a = v[6]; if (d < 0 && y > s.waterY) continue;
        let g = v[2], r0 = v[3] * hit, r1 = v[4] * hit, r2 = v[5] * hit, blk = .94;
        if (d >= 0) {
          const top = (y - py) < (x - px) * .55, th = top ? f1 * 1.45 : -f2 * 1.4, ox = top ? px + Hm * .1 : px - Hm * .05, oy = top ? py + Hm * .02 : QY(.03);
          const gx0 = x - ox, gy1 = y - oy; x = ox + gx0 * Math.cos(th) - gy1 * Math.sin(th); y = oy + gx0 * Math.sin(th) + gy1 * Math.cos(th);
          if (top) { x += Hm * (.16 * slide + .12 * f1); y += Hm * (.088 * slide + .33 * f1); }
          const floor = Math.min(s.waterY, Y0 - ground((x - X0) / h) * h); if (y > floor - cell * .4) y = floor - cell * .4;
          const q1 = ih(Math.round(v[0] / cw2), Math.round(v[1] / cell), 71), q2 = ih(Math.round(v[0] / cw2), Math.round(v[1] / cell), 72), k = clamp((d - 1.5 - 1.5 * q1) / 1.5, 0, 1);
          if (k > 0) { x += Hm * k * k * (.9 + q2 * 1.1); y -= Hm * k * (.25 + .7 * q1) + Hm * .05 * Math.sin(k * 7 + q2 * 6); g = GI[['✿', '❀', '*', '✾'][(q2 * 4) | 0]]; r0 = lerp(r0, C_PINK[0], k * 3 > 1 ? 1 : k * 3); r1 = lerp(r1, C_PINK[1], Math.min(1, k * 3)); r2 = lerp(r2, C_PINK[2], Math.min(1, k * 3)); a *= (1 - k) * (q2 > .45 ? 1 : 1 - Math.min(1, k * 3)); blk = Math.max(0, .94 - k * 6); }
        }
        v[7] = x; v[8] = y; v[9] = a; v[10] = r0; v[11] = r1; v[12] = r2; v[13] = g; v[14] = blk;
      }
      for (const v of cells.values()) if (v[7] !== undefined) emit(v[7], v[8], blkI, cell * (1.02 + .3 * Math.max(f1, f2)), [.01, .04, .06], 1, v[14] * v[9]);
      for (const v of cells.values()) if (v[7] !== undefined) { tint[0] = v[10]; tint[1] = v[11]; tint[2] = v[12]; emit(v[7], v[8], v[13], cell * (.72 + .28 * v[6]), tint, 1.6, v[9]); }
      if (!alive) return;
      // four eyes, two big and two small; its breath smokes in the cold, the roar shakes the air
      const gl = .8 + .2 * Math.sin(simT * 7), eo = sstep(2.4, 3.4, n);
      for (const [ex, ey, sz] of [[.165, .042, 1.6], [.148, .05, 1.35], [.118, .07, 1], [.103, .075, .85]]) { const e = HP(ex, ey); if (QY(e[1]) < s.waterY) { emit(QX(e[0]), QY(e[1]), GI.O, cell0 * 1.7 * sz, [1.6, .2, .1], 1.2 * gl, .7 * eo); emit(QX(e[0]), QY(e[1]), GI.BLK, cell0 * .55 * sz, [2, 1.15, .4], 1.5 * gl, eo); } }
      const mo = HP(.27, -.04);
      if (QY(mo[1]) < s.waterY) {
        for (let i = 0; i < 4; i++) { const f = (T * (.42 + .5 * roar) + i / 4) % 1; emit(QX(mo[0] + .05 + f * (.22 + .3 * roar)), QY(mo[1] + f * (.1 - .05 * roar)) + Math.sin(f * 6 + i) * cell0 * .6, GI[i % 2 ? '~' : '°'], cell0 * (1 + 1.6 * f), [.75, .88, 1], .9, (1 - f) * f * 1.6 * (.25 + .75 * roar) * up); }
        if (roar > 0) for (let i = 0; i < 6; i++) { const f = (simT * 1.4 + i / 6) % 1; emit(QX(mo[0] + .08 + f * .45), QY(mo[1] + (i - 2.5) * .045 * (1 + 2 * f)), GI[')'], cell0 * (1.2 + 1.6 * f), [.7, 1.2, 1.05], 1.1, (1 - f) * roar); }
      }
      for (const [fx, fy, f] of [nearFoot, [hip[0] + farFoot[0], gnd(hip[0] + farFoot[0]), farFoot[2]]]) { // dust (or splash) where a foot comes down, and the ground feels it
        if (f > .16 || wI < .05) continue; const k = 1 - f / .16, wet = ground(mx + fx * S) < yw - .2;
        for (let i = 0; i < 5; i++) { const sx = (i - 2) / 2; emit(QX(fx + .04 + sx * (.03 + .12 * (1 - k))), QY(fy + .015 + .03 * (1 - k) * (1 - Math.abs(sx))), GI[wet ? '~' : i % 2 ? '·' : ',' ], cell0 * (.9 + .4 * (1 - k)), wet ? [.55, 1.1, 1.1] : [.9, .62, .85], 1, .6 * k * wI * up); }
        if (!CFG.reduced && !held) camY += h * .004 * k * k * wI * (.5 + .5 * stalk);
      }
      if (!CFG.reduced && !held && roar > 0) { camX += h * .006 * roar * Math.sin(n * 61); camY += h * .005 * roar * Math.sin(n * 73); }
      for (let i = 0; i < 9; i++) { const f = (simT * 1.1 + ih(i, 7, 65)) % 1, x = (ih(i, 8, 66) - .4) * .5; emit(QX(x), QY(.5) + f * Hm * .45, GI[i % 2 ? "'" : '·'], cell0, [.5, 1.05, 1.1], 1, (QY(.5) + f * Hm * .45 < s.waterY ? 1 : 0) * (1 - f) * .9 * sstep(2.6, 3.4, n) * (1 - .7 * sstep(12, 16, n))); } // it is still dripping
    }
    // ---- the leap and the cuts, drawn over everything
    function cuts(n) {
      const IX = x => X0 + x * h, IY = y => Y0 - y * h;
      const streak = (x0, y0, x1, y1, al, th, c) => { const L = Math.hypot(x1 - x0, y1 - y0), m = Math.ceil(L / (cell0 * .42)), an = Math.atan2(y1 - y0, x1 - x0); for (let i = 0; i <= m; i++) { const u = i / m, ta = Math.sin(u * Math.PI) ** .6; emit(lerp(x0, x1, u), lerp(y0, y1, u), GI['-'], cell0 * th * (.25 + .75 * ta), c, 1.35, al * ta, an); } };
      const WHITE = [1.5, 1.45, 1.6];
      if (n > 4 && n < 5.4) emit(PX(p.head[0] + .04), PY(p.head[1] + .34), GI['!'], cell0 * 3, C_GOLD, 1.4, sstep(4, 4.15, n) - sstep(5, 5.4, n));
      const glint = sstep(LEAP - .9, LEAP - .65, n) - sstep(LEAP - .5, LEAP - .05, n); if (glint > 0) { const x = PX(p.hip[0] + .13), y = PY(p.hip[1] + .08); emit(x, y, GI['✦'], cell0 * (1 + 2.6 * glint), WHITE, 1.4, glint, n * 2); streak(x - h * .3 * glint, y, x + h * .3 * glint, y, glint * .9, .9, WHITE); }
      const l = n - LEAP;
      if (l >= 0 && l < .7) { // one line of light from where he stood to where he is
        const e = sstep(0, .09, l), f = 1 - sstep(.12, .7, l), xa = .35, xb = BEHIND - .55, y0 = ground(0) + .46, y1 = ground(BEHIND) + .52, x1 = lerp(xa, xb, e);
        streak(IX(xa), IY(y0), IX(x1), IY(lerp(y0, y1, e)), f * .7, 5 * (.3 + .7 * f), C_PINK); streak(IX(xa), IY(y0), IX(x1), IY(lerp(y0, y1, e)), f, 3 * (.3 + .7 * f), WHITE);
        for (let i = 0; i < 9; i++) { const o = (ih(i, 1, 81) - .5) * .8, a0 = ih(i, 2, 82) * .5, a1 = a0 + .25 + .3 * ih(i, 3, 83); if (e > a0) streak(IX(lerp(xa, xb, a0)), IY(lerp(y0, y1, a0) + o), IX(lerp(xa, xb, Math.min(e, a1))), IY(lerp(y0, y1, Math.min(e, a1)) + o), f * .7, 1.5, i % 2 ? C_PINK : [.8, 1.05, 1.4]); }
      }
      if (l >= 0 && l < 1.5) for (let i = 0; i < 46; i++) { // petals left hanging where he was, and thrown up where he lands
        const here = i < 26, a = ih(i, 4, 84) * 6.28, v = .25 + .75 * ih(i, 5, 85), u = 1 - Math.exp(-l * 3.2), x = (here ? -.02 : BEHIND) + Math.cos(a) * v * u * .75 - (here ? u * .5 : 0), y = ground(here ? 0 : BEHIND) + (here ? .45 : .15) + Math.abs(Math.sin(a)) * v * u * .55 - l * l * .1;
        emit(IX(x), IY(y), GI[['✿', '❀', '*', '·'][i % 4]], cell0 * (1 + .8 * ih(i, 6, 86)), i % 3 ? C_PINK : WHITE, 1.1, (1 - sstep(.5, 1.5, l)) * .95, a + l * 3); }
      const cx = IX(monX(LEAP) + .2), cy = IY(Math.max(ground(monX(LEAP)), (Y0 - s.waterY) / h - .22) + .88), A = [-.5, .62, -1.05, .18, 1.15, -.2, .85, -.78];
      for (let i = 0; i < 9; i++) { // eight quick cuts, then the one that parts it
        const big = i === 8, at = big ? SPLIT - .06 : LEAP + .7 + i * .095, k = n - at, life = big ? .75 : .42; if (k < 0 || k > life) continue;
        const an = big ? Math.atan(.55) : A[i], L = h * (big ? 1.75 : .8 + .3 * ih(i, 1, 87)), g = sstep(0, .07, k), f = 1 - sstep(.1, life, k), dir = i % 2 ? 1 : -1, ox = big ? 0 : (ih(i, 2, 88) - .5) * h * .3, oy = big ? 0 : (ih(i, 3, 89) - .5) * h * .55;
        const x0 = cx + ox - dir * Math.cos(an) * L, y0 = cy + oy - dir * Math.sin(an) * L, x1 = x0 + 2 * dir * Math.cos(an) * L * g, y1 = y0 + 2 * dir * Math.sin(an) * L * g;
        streak(x0, y0, x1, y1, f * .75, (big ? 7 : 4.4) * (.3 + .7 * f), i % 2 ? C_PINK : [.55, .9, 1.5]); streak(x0, y0, x1, y1, f, (big ? 3.8 : 2.4) * (.4 + .6 * f), WHITE);
        for (let j = 0; j < (big ? 34 : 7); j++) { const q = ih(i * 40 + j, 1, 90) * 6.28, v = (.25 + ih(i * 40 + j, 2, 91)) * h * (big ? 1.25 : .7), u = 1 - Math.exp(-k * 5); emit(cx + ox * .5 + Math.cos(q) * v * u, cy + oy * .5 + Math.sin(q) * v * u + k * k * h * .5, GI[['*', '+', '✦', '·'][j % 4]], cell0 * (.9 + .8 * ih(j, i, 92)), j % 3 ? WHITE : C_PINK, 1.2, 1 - sstep(.15, life, k)); }
      }
      if (!CFG.reduced) { const q = Math.max(0, 1 - Math.abs(n - SPLIT) / .35) + .6 * Math.max(0, 1 - Math.abs(n - LEAP - .05) / .2); if (q > 0) { camX += h * .025 * q * Math.sin(n * 71); camY += h * .02 * q * Math.sin(n * 83); } }
      if (n > SPLIT && n < SPLIT + .5 && nightDay !== dayNo) { nightDay = dayNo; nextEv = simT; } // and the wind rises
    }
    // ---- what each adventure adds around him. Island frame: x in heights from his usual spot, y up.
    function adventure(name, a) {
      const IX = x => X0 + x * h, IY = y => Y0 - y * h, me = () => { LX = PX; LY = PY; }, isle = () => { LX = IX; LY = IY; };
      const on = (x0, x1, x2, x3) => sstep(x0, x1, a) - sstep(x2, x3, a), track = K => { let k = 0; while (k < K.length - 2 && K[k + 1][0] <= a) k++; const A = K[k], B = K[k + 1], u = sstep(A[0], B[0], a); return [lerp(A[1], B[1], u), lerp(A[2], B[2], u)]; };
      if (name === 'butterfly') {
        const hatX = rx + F * (p.head[0] + .01), hatY = gr + p.head[1] + .175, sit = on(47.4, 48.6, 56.6, 57.4);
        const q = track([[0, 4.6, 2.5], [4.5, .6, 1.12], [6.5, -.2, 1.3], [13, -2.3, 1.25], [16, -2.2, 1.45], [22.5, -3.5, 1.3], [25.5, -3.3, 1.6], [30, -2.1, 1.45], [41, 1.5, 1.3], [44.5, 1.35, 1.5], [48.4, .95, 1.2], [56.6, .95, 1.2], [61, 2.2, 1.9], [67, 5.2, 3.1], [70, 5.4, 3.2]]);
        const x = lerp(q[0] + .13 * Math.sin(simT * 2.3) + .05 * Math.sin(simT * 5.1), hatX, sit), y = lerp(q[1] + .1 * Math.sin(simT * 3.1 + 1) + .05 * Math.sin(simT * 6.7), hatY, sit);
        const flap = .22 + .78 * Math.abs(Math.sin(simT * lerp(9, 1.7, sit))), al = on(0, .8, 66.5, 69), z = h * .085, px = IX(x), py = IY(y), tilt = .22 * Math.sin(simT * 2.3 + 1.2);
        for (const sx of [-1, 1]) { // two wings a side, squeezed sideways while they beat
          emit(px + sx * z * .62 * flap, py - z * .3, GI.P1, z * 2.2, [.02, .03, .12], 1, al * .9, tilt + sx * .75, flap); emit(px + sx * z * .58 * flap, py - z * .3, GI.P1, z * 1.8, [.16, .5, 1.35], 1.3, al, tilt + sx * .75, flap);
          emit(px + sx * z * .46 * flap, py + z * .42, GI.P1, z * 1.6, [1.3, .6, .2], 1.25, al, tilt + sx * 2.3, flap);
        }
        emit(px, py, GI['|'], z * 1.5, [.12, .06, .12], 1, al, tilt);
      }
      if (name === 'fishing') {
        const rod = on(8.6, 10, 43.4, 44.6), yw = (Y0 - s.waterY) / h, cast = sstep(10, 11.6, a), bite = on(34.5, 35, 38.4, 38.8), up = sstep(38.6, 39.8, a), inLine = on(9.6, 10.4, 42.6, 43.6);
        const hx0 = rx + p.hr[0], hy0 = gr + p.hr[1], ang = lerp(.62, 1.02, sstep(38.6, 39.1, a) - sstep(41.6, 43, a)) - .12 * Math.sin(Math.PI * sstep(10, 11, a)) + .02 * Math.sin(simT * 1.1) - .05 * bite * Math.abs(Math.sin(simT * 9));
        const tx = hx0 + Math.cos(ang) * .95, ty = hy0 + Math.sin(ang) * .95; isle();
        if (rod > 0) line(hx0 - Math.cos(ang) * .12, hy0 - Math.sin(ang) * .12, tx, ty, '-', cell0 * .95, [.95, .68, .34], 1.15, rod);
        const bob = .012 * Math.sin(simT * 2) - .05 * bite * (.5 + .5 * Math.sin(simT * 11)), fx = lerp(lerp(hx0 + .3, tx + .2, cast), tx, up) + .05 * up * Math.sin(simT * 4), fy = lerp(lerp(hy0 + .2, yw - .05, cast), ty - .42, up) + bob * (1 - up);
        if (inLine > 0) {
          for (let i = 0; i <= 26; i++) { const u = i / 26, sag = .07 * Math.sin(u * Math.PI) * (1 - up) * (1 - .9 * bite); emit(IX(lerp(tx, fx, u) + sag * .5), IY(lerp(ty, fy, u) - sag), GI['|'], cell0 * .75, [1.1, 1.05, 1.15], 1, .7 * inLine); }
          if (up < .5) { emit(IX(fx), IY(fy + .02), GI.o, cell0 * 1.35, [1.4, .3, .3], 1.2, inLine); for (let i = 0; i < 2; i++) { const f = (simT * (.5 + bite) + i / 2) % 1; for (const sx of [-1, 1]) emit(IX(fx + sx * (.04 + .14 * f)), IY(yw - .06), GI['~'], cell0 * 1.1, [1, .9, 1.1], 1, (1 - f) * .7 * cast); } }
        }
        if (bite > 0) emit(PX(p.head[0] + .05), PY(p.head[1] + .3 + .02 * Math.sin(simT * 12)), GI['!'], cell0 * 3, C_GOLD, 1.4, bite);
        // the catch: hangs on the line, is carried to the cat, then eaten
        const carry = sstep(42.4, 43.8, a), give = sstep(51.6, 52.6, a), left = 1 - sstep(54, 59, a), fa = sstep(38.7, 39.2, a) * Math.min(1, left * 4);
        if (fa > 0) {
          const X = lerp(lerp(fx, rx + F * (p.hr[0] + .03), carry), .93, give), Y = lerp(lerp(fy - .06, gr + p.hr[1] - .07, carry), ground(.93) + .035, give), L = .085 * (.35 + .65 * left), wag = .015 * Math.sin(simT * 14) * (1 - give), vert = 1 - give;
          begin(cell0 * .8); const ux = vert ? .25 : 1, uy = vert ? 1 : .05, C_FISH = [1.4, .62, .22];
          cap([X - ux * L * .6 + wag, Y - uy * L * .6], .022, [X + ux * L * .5, Y + uy * L * .5], .034 * (.5 + .5 * left), C_FISH, ['o', 'c', '%'], 1.15); cap([X - ux * L - .025 + wag * 2, Y - uy * L - .01], .018, [X - ux * L + .025 + wag * 2, Y - uy * L - .01], .018, [1.3, 1.15, 1.1], ['<', 'v'], 1.1); flush(fa);
        }
        me();
      }
      if (name === 'kite') {
        const al = on(2.4, 3.6, 57, 58.6), fly = sstep(4, 12, a) * (1 - sstep(49, 57, a)), hx0 = rx + F * p.hr[0], hy0 = gr + p.hr[1], g = .5 + .5 * gust;
        const X = hx0 + lerp(.2, 3.1, fly) + fly * (.28 * Math.sin(simT * .55) + .1 * g * Math.sin(simT * 1.7)), Y = hy0 + lerp(.12, 1.0, fly) + fly * (.16 * Math.sin(simT * .8 + 1) + .07 * g * Math.sin(simT * 2.3)), rot = .38 + fly * .22 * Math.sin(simT * 1.3), c = Math.cos(rot), q = Math.sin(rot), P = (u, v) => [X + c * u + q * v, Y - q * u + c * v];
        isle(); if (al > 0) {
          for (let i = 0; i <= 90; i++) { const u = i / 90, sag = Math.sin(u * Math.PI) * .16 * fly; emit(IX(lerp(hx0, X, u)), IY(lerp(hy0, Y, u) - sag), GI['-'], cell0 * .7, [1.1, 1.05, 1.1], 1.1, .85 * al, Math.atan2(hy0 - Y, X - hx0)); }
          for (let i = 1; i <= 9; i++) { const b = P(-.03 * i * (1 + fly), -.2 - .07 * i), w = .035 * i / 4 * Math.sin(simT * 4 - i * .8); emit(IX(b[0] + w), IY(b[1]), GI[i % 3 ? '~' : '✿'], cell0 * (i % 3 ? 1.1 : 1.3), i % 3 ? [1.3, .9, .5] : C_PINK, 1.15, al, w * 6 + 1.2); }
          begin(cell0); // paper diamond: red over white with a blue spot
          for (let k = -4; k <= 4; k++) { const v = k / 4 * .2, w = .15 * (1 - Math.abs(k) / 4.4); cap(P(-w, v), .022, P(w, v), .022, k > 0 ? [1.25, .28, .34] : [1.2, 1.1, 1.12], k > 0 ? ['#', '%', '8'] : ['=', '+', '='], 1); }
          cap(P(0, .02), .045, P(0, .02), .045, [.35, .5, 1.3], ['@', '0'], 1.1); flush(al);
        } me();
      }
      if (name === 'flute') {
        const al = on(4.6, 6, 60, 61.4), play = on(6.4, 8, 57, 59.6), tip = [p.hr[0] + .07, p.hr[1] - .09], mouth = [p.head[0] + .05, p.head[1] - .025];
        if (al > 0) { begin(cell0 * .85); cap(mouth, .011, tip, .015, [1.0, .72, .36], ['=', 'o', '='], 1.25); cap(p.hr, .02, p.hr, .02, C_SKIN, T_SKIN, 1.1); cap(p.hl, .019, p.hl, .019, C_SKIN, T_SKIN, 1.05); flush(al); }
        for (let i = 0; i < 6; i++) { const f = (simT * .13 + i / 6) % 1, w = Math.sin(f * 8 + i * 1.7); emit(PX(tip[0] + .05 + f * 1.15 + .05 * w), PY(tip[1] + .04 + f * .95 + .07 * Math.sin(f * 11 + i)), GI[i % 2 ? '♪' : '♫'], cell0 * (2.9 + 1.2 * f), [C_PINK, C_GOLD, [.6, .9, 1.4]][i % 3], 1.35, Math.sin(f * Math.PI) * play, .15 * w); }
        // a small bird comes to listen
        const bx = track([[0, -3.4, 2.5], [16, -3.4, 2.5], [20.5, -.62, .0], [30, -.62, .0], [31, -.5, .0], [43, -.5, .0], [44, -.58, 0], [56, -.58, 0], [61, -3.6, 2.8], [70, -3.6, 2.8]]), air = clamp(Math.abs(bx[1]) * 3, 0, 1), vis = on(16, 17, 60, 61), dirB = a > 56 ? -1 : 1;
        if (vis > 0) { isle(); const hop = .05 * (Math.sin(Math.PI * on(30, 31, 31, 31.1)) + Math.sin(Math.PI * sstep(43, 44, a))) + .006 * Math.abs(Math.sin(simT * 2.1)), x = bx[0], y = ground(bx[0]) + bx[1] + .075 + hop, nod = .012 * Math.sin(simT * 4.2) * (1 - air), BL = [.6, 1.0, 1.5], Z = 1.45;
          begin(cell0 * .75); cap([x - dirB * Z * .05, y - .006], .029, [x + dirB * Z * .02, y + .009], .05, BL, ['o', '8', 'c'], 1.05); cap([x - dirB * Z * .07, y - .002], .012, [x - dirB * Z * .13, y + .015], .01, [.35, .55, 1], ['=', '-'], 1); cap([x + dirB * Z * .045, y + .072 + nod], .037, [x + dirB * Z * .047, y + .072 + nod], .037, BL, ['o', 'e'], 1.15);
          if (air > .05) { const b = Math.sin(simT * 17); cap([x - .01, y + .02], .02, [x - dirB * Z * .04, y + .03 + .12 * b * air], .012, [.4, .65, 1.15], ['/', '\\'], 1.1); } flush(vis);
          emit(IX(x + dirB * Z * .083), IY(y + .07 + nod), GI[dirB > 0 ? '>' : '<'], cell0 * 1.3, C_GOLD, 1.3, vis); emit(IX(x + dirB * Z * .052), IY(y + .084 + nod), GI['·'], cell0 * 1.5, [.02, .03, .08], 1, vis); me(); }
      }
      if (name === 'sweeping') {
        const al = on(1.6, 2.6, 65, 66.2), work = on(2.6, 3.6, 24.4, 25.2) + on(41.4, 42.4, 60.2, 61), w = Math.sin(simT * 3.4), rest = 1 - work;
        const top = [p.hl[0] - .03, p.hl[1] + .13], foot = [lerp(p.hr[0] + .09, .3 + .13 * w, work), lerp(.03, .03 + .03 * Math.max(0, w), work)];
        if (a < 25 || a > 41 ? false : true) { top[0] = lerp(top[0], .2, rest); top[1] = lerp(top[1], .78, rest); foot[0] = lerp(foot[0], .24, rest); }
        foot[1] += ground(rx + F * foot[0]) - gr;
        if (al > 0) { line(top[0], top[1], foot[0], foot[1] + .1, '=', cell0 * .85, [.95, .7, .4], 1.1, al); begin(cell0 * .85); cap([foot[0] - .01, foot[1] + .12], .018, [foot[0] + .02, foot[1] + .01], .055, C_STRAW, ['/', '|', '\\', '"'], 1); cap(p.hr, .021, p.hr, .021, C_SKIN, T_SKIN, 1.1); flush(al); }
        // the pile of petals grows in front of the broom; a gust carries the first one away
        const blown = sstep(29.6, 34, a), second = a > 41, size = second ? sstep(43, 60, a) : sstep(5, 23, a), cx2 = second ? Math.min(rx, 0) + .52 : (a < 23.5 ? rx - .52 : -2.82), fade = second ? 1 - sstep(66.5, 69.5, a) : 1 - sstep(31.5, 35.5, a), G2 = ['✿', '❀', '*', 'o', '❁', "'"];
        for (let i = 0; i < 64; i++) { if (i / 64 > size) break; const r1 = ih(i, 3, 91), r2 = ih(i, 5, 92), r3 = ih(i, 8, 93), sp = (r1 + r2 - 1) * .3, ht = r3 * .17 * size * Math.max(0, 1 - Math.abs(sp) / .3), go = second ? 0 : clamp(blown * (1.4 + r1) - r2 * .6, 0, 2);
          const x = cx2 + sp + go * (1.6 + 1.8 * r3) , y = ground(cx2 + sp) + .02 + ht + go * (.5 + .9 * r1) + .12 * go * Math.sin(simT * 5 + i); emit(IX(x), IY(y), GI[G2[i % 6]], cell0 * (1 + .5 * r2), i % 5 ? C_PINK : [1.35, .95, 1.1], .85 + .35 * r3, fade * .95, r1 * 6 + go * 4 * (r2 - .5)); }
        if (a > 29 && a < 30 && gustDay !== dayNo) { gustDay = dayNo; nextEv = simT; } // the real wind joins in
      }
    }
  }
  let gustDay = -1, nightDay = -1;

  // ------------------------------------------------------------------ render
  function fsPass(prog, target, setup) {
    if (target) { gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb); gl.viewport(0, 0, target.w, target.h); }
    else { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); }
    gl.useProgram(prog.p); setup(prog.u);
    gl.bindVertexArray(emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function bindTex(unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }
  let frameNo = 0;
  function setGlyphUniforms() {
    const g = P.glyph, U = scene.U; gl.useProgram(g.p);
    bindTex(0, atlas); gl.uniform1i(g.u.uTex, 0);
    gl.uniform2f(g.u.uRes, W, H); gl.uniform1f(g.u.uCell, scene.ch);
    gl.uniform1f(g.u.uSway, scene.ch * 1.7 * (CFG.reduced ? 0.5 : 1) * Math.min(2, 0.45 + 0.55 * CFG.wind));
    gl.uniform1f(g.u.uLean, lean); gl.uniform1f(g.u.uGust, gust);
    gl.uniform4f(g.u.uWs, Math.sin(ph[0]), Math.sin(ph[1]), Math.sin(ph[2]), Math.sin(ph[3]));
    gl.uniform4f(g.u.uWc, Math.cos(ph[0]), Math.cos(ph[1]), Math.cos(ph[2]), Math.cos(ph[3]));
    gl.uniform2f(g.u.uMs, Math.sin(ph[4]), Math.sin(ph[5])); gl.uniform2f(g.u.uMc, Math.cos(ph[4]), Math.cos(ph[5]));
    gl.uniform2f(g.u.uCloud, cloudA, cloudB);
    const lx = scene.tree.x + Math.sin(simT * 0.011) * U * 0.55, ly = scene.tree.y + Math.cos(simT * 0.017) * U * 0.12 - U * 0.05;
    gl.uniform4f(g.u.uLight, lx, ly, 0.1 + 0.35 * pulse, 0.3);
    gl.uniform1f(g.u.uGlobal, light * (1 + 0.08 * dawn) * (0.9 + 0.1 * moonI)); gl.uniform3f(g.u.uMoonOff, moonX, moonY, moonA * (1 - sunHid)); gl.uniform1f(g.u.uDay, day); gl.uniform1f(g.u.uSun, sunUp);
    gl.uniform1f(g.u.uRipple, 1 + 2.2 * evEnv + 0.5 * gust); gl.uniform1f(g.u.uBreath, breath); gl.uniform2f(g.u.uBasePt, scene.base.x, scene.base.y);
    gl.uniform2f(g.u.uAtlas, ATLAS_COLS, ATLAS_ROWS);
    gl.uniform4f(g.u.uMouse, MS.cx, MS.cy, scene.ch * 13, CFG.reduced ? MS.shake * .5 : MS.shake); gl.uniform4f(g.u.uMouseV, MS.pvx, MS.pvy, MS.clock, 0);
  }
  function layer(par, blur, wr = 0, wg = 0, wb = 0, wa = 0) { const u = P.glyph.u; gl.uniform4f(u.uWash, wr, wg, wb, wa); gl.uniform2f(u.uCam, camX, camY); gl.uniform1f(u.uZoom, camZ); gl.uniform1f(u.uPar, par); gl.uniform1f(u.uBlurAdd, blur); }
  function drawRange(vao, count) { if (count > 0) { gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); } }
  function render() {
    frameNo++;
    const U = scene.U, seed = (frameNo % 64) * 1.37, R = scene.ranges;
    gl.disable(gl.BLEND);
    fsPass(P.bg, RT.bg, u => {
      gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uU, U); gl.uniform2f(u.uTree, scene.tree.x + camX, scene.tree.y + camY);
      gl.uniform2f(u.uBase, scene.base.x + camX, scene.base.y + camY); gl.uniform1f(u.uWater, scene.waterY + camY);
      gl.uniform3f(u.uMoon, scene.moon.x + moonX + camX * 0.3, scene.moon.y + moonY + camY * 0.3, scene.moon.r);
      gl.uniform2f(u.uFog, simT * 0.012, simT * 0.004); gl.uniform1f(u.uPulse, 0.85 + 0.3 * pulse); gl.uniform1f(u.uRay, (0.6 + 0.8 * pulse) * moonI * moonA); gl.uniform1f(u.uDawn, dawn); gl.uniform1f(u.uMoonI, moonI * moonA); gl.uniform1f(u.uDay, day);
    });
    fsPass(P.bgup, RT.scene, u => { bindTex(0, RT.bg.tex); gl.uniform1i(u.uTex, 0); gl.uniform1f(u.uSeed, seed); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    setGlyphUniforms();
    layer(0.3, 0.75, .70, .42, .58, .86); drawRange(VAOs.far, R.far[1]);
    layer(0.18, 0.5, 1.0, .84, .80, .95); drawRange(VAOs.clouds, R.clouds[1]);
    gl.disable(gl.BLEND);
    fsPass(P.fog, RT.fog, u => {
      gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uU, U); gl.uniform2f(u.uBase, scene.base.x, scene.base.y); gl.uniform1f(u.uWater, scene.waterY);
      gl.uniform2f(u.uFog, simT * 0.02, 0); gl.uniform1f(u.uPulse, pulse); gl.uniform1f(u.uGustF, Math.min(1.5, gust)); gl.uniform1f(u.uDay, day);
    });
    gl.enable(gl.BLEND);
    fsPass(P.tex, RT.scene, u => { bindTex(0, RT.fog.tex); gl.uniform1i(u.uTex, 0); });
    setGlyphUniforms();
    layer(0.75, 0.35); drawRange(petalVAOs[0], PS.nBack);
    layer(1, 0); drawRange(VAOs.near, R.near[1]); drawRange(samVAO, samN);
    layer(1.1, 0); drawRange(petalVAOs[1], PS.nMidEnd - PS.nBack);
    layer(1.7, 0.3); drawRange(petalVAOs[2], PS.n - PS.nMidEnd);
    gl.disable(gl.BLEND);
    if (CFG.bloom) {
      fsPass(P.bright, RT.q1, u => { bindTex(0, RT.scene.tex); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uTexel, 1 / W, 1 / H); gl.uniform1f(u.uThr, 0.3 + 0.58 * Math.max(Math.min(1, day * 1.5), 0.3 * dawn)); });
      const blur = (src, dst, dx, dy) => fsPass(P.blur, dst, u => { bindTex(0, src.tex); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uDir, dx / src.w, dy / src.h); });
      const lx = (scene.tree.x + camX) / W, ly = 1 - Math.max(0, scene.top - H * 0.06) / H;
      fsPass(P.rays, RT.rays, u => { bindTex(0, RT.q1.tex); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uLight, lx + 0.04 * Math.sin(simT * 0.013), ly); gl.uniform1f(u.uDensity, 0.42); });
      blur(RT.q1, RT.q2, 1, 0); blur(RT.q2, RT.q1, 0, 1);
      fsPass(P.copy, RT.e1, u => { bindTex(0, RT.q1.tex); gl.uniform1i(u.uTex, 0); });
      blur(RT.e1, RT.e2, 1, 0); blur(RT.e2, RT.e1, 0, 1);
      blur(RT.e1, RT.e2, 2, 0); blur(RT.e2, RT.e1, 0, 2);
    }
    fsPass(P.comp, null, u => {
      bindTex(0, RT.scene.tex); bindTex(1, RT.q1.tex); bindTex(2, RT.e1.tex); bindTex(3, RT.rays.tex);
      gl.uniform1i(u.uScene, 0); gl.uniform1i(u.uB1, 1); gl.uniform1i(u.uB2, 2); gl.uniform1i(u.uB3, 3);
      gl.uniform1f(u.uK3, CFG.bloom ? 1.5 * (0.8 + 0.4 * pulse) : 0);
      gl.uniform1f(u.uK1, CFG.bloom ? 0.8 : 0); gl.uniform1f(u.uK2, CFG.bloom ? 1.1 : 0);
      gl.uniform1f(u.uSeed, seed + 0.5); gl.uniform2f(u.uRes, W, H);
    });
  }

  // ------------------------------------------------------------------ loop
  const dbg = document.getElementById('dbg') || document.createElement('div');
  let last = 0, raf = 0, running = false, hostPaused = false, acc = 0, fpsT = 0, fpsN = 0, fpsShown = 0;
  const frameMs = [];
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!last) last = now;
    let dtMs = now - last;
    if (CFG.fps > 0) { acc += dtMs; last = now; const step = 1000 / CFG.fps; if (acc < step - 1.5) return; dtMs = acc; acc = acc % step; if (acc > step) acc = 0; }
    else last = now;
    const dt = Math.min(dtMs / 1000, 0.05);
    if (!CFG.paused) {
      const sdt = dt * CFG.speed * (CFG.reduced ? 0.55 : 1);
      simT += sdt; updateWind(sdt); updatePetals(sdt);
    }
    mouseTick(dt); writePetals(); updateSamurai(); render();
    fpsN++; frameMs.push(dtMs); if (frameMs.length > 240) frameMs.shift();
    if (now - fpsT > 500) { fpsShown = fpsN * 1000 / (now - fpsT); fpsT = now; fpsN = 0; if (CFG.debug) showDebug(); }
  }
  function showDebug() {
    dbg.style.display = 'block';
    const s = scene.stats;
    const sorted = frameMs.slice().sort((a, b) => a - b), p99 = sorted[Math.floor(sorted.length * 0.99)] || 0;
    dbg.textContent = `${fpsShown.toFixed(0)} fps · p99 ${p99.toFixed(1)} ms · ${W}x${H} · ${QUAL[CFG.quality].name} ${s.cols}x${s.rows} · ${s.glyphs} scene glyphs · ${PS.n} particles · build ${s.ms} ms · cycle ${(todNow * 100).toFixed(0)}% dawn ${dawn.toFixed(2)}`;
  }
  function start() { if (running) return; running = true; last = 0; acc = 0; raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  function syncRun() { if (document.hidden || hostPaused) stop(); else start(); }
  document.addEventListener('visibilitychange', syncRun);

  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 250); });
  if (embed === undefined) window.addEventListener('keydown', e => {
    if (e.target && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (e.code === 'Space') CFG.paused = !CFG.paused;
    else if (e.key === 'd') { CFG.debug = !CFG.debug; dbg.style.display = CFG.debug ? 'block' : 'none'; }
    else if (e.key === 'g') CFG.bloom = !CFG.bloom;
    else if (e.key === 'q') { CFG.quality = (CFG.quality + 1) % QUAL.length; rebuild(); }
  });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stop(); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  // ------------------------------------------------------------------ host integration (Lively / Wallpaper Engine)
  function setProp(name, val) {
    switch (name) {
      case 'quality': { const q = clamp(parseInt(val, 10) || 0, 0, 4); if (q !== CFG.quality) { CFG.quality = q; rebuild(); } break; }
      case 'petals': CFG.petals = clamp(+val, 0, 300) / 100; initPetals(); break;
      case 'wind': CFG.wind = clamp(+val, 0, 300) / 100; break;
      case 'speed': CFG.speed = clamp(+val, 5, 300) / 100; break;
      case 'glow': CFG.bloom = val === true || val === 'true' || val === 1; break;
      case 'fps': { const m = [0, 30, 60, 120]; CFG.fps = m[clamp(parseInt(val, 10) || 0, 0, 3)]; break; }
      case 'treeX': CFG.treeX = clamp(+val, 30, 70) / 100; rebuild(); break;
      case 'calm': CFG.reduced = val === true || val === 'true'; initPetals(); break;
      case 'samurai': CFG.samurai = val === true || val === 'true'; break;
      case 'paused': CFG.paused = val === true || val === 'true'; break;
      case 'scale': { const m = [1, 0.85, 0.7, 0.5]; CFG.scale = m[clamp(parseInt(val, 10) || 0, 0, 3)]; W = 0; resize(); break; }
    }
  }
  window.livelyPropertyListener = setProp;
  window.livelyWallpaperPlaybackChanged = function (data) {
    try { const o = typeof data === 'string' ? JSON.parse(data) : data; hostPaused = !!(o && o.IsPaused); } catch (e) { hostPaused = false; }
    syncRun();
  };
  window.wallpaperPropertyListener = {
    applyUserProperties(p) { for (const k in p) if (p[k] && 'value' in p[k]) setProp(k, p[k].value); },
    setPaused(v) { hostPaused = !!v; syncRun(); },
  };
  function bench(n) {
    n = n || 60; gl.finish(); const t0 = performance.now();
    for (let i = 0; i < n; i++) { simT += 1 / 60; updateWind(1 / 60); updatePetals(1 / 60); writePetals(); updateSamurai(); render(); }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return +((performance.now() - t0) / n).toFixed(2);
  }
  function step(dt) { simT += dt; updateWind(dt); updatePetals(dt); mouseTick(dt); writePetals(); updateSamurai(); render(); } // used by the video recorder
  function setQuality(q) { CFG.quality = q; rebuild(); return scene.stats; }
  window.__sakura = { CFG, bench, step, stop, mouse: mouseAt, get light() { return { day, dawn, sunUp, moonA }; }, seek(t) { simT = t; nextEv = Math.max(nextEv, t + 20); }, setQuality, get stats() { return Object.assign({ fps: fpsShown, particles: PS.n, W, H }, scene && scene.stats); } };

  simT = (document.documentElement.dataset.clock && !params.get('tod') ? (Date.now() / 1000) % CFG.cycle / CFG.cycle : CFG.tod) * CFG.cycle; // new-tab page follows the wall clock
  nextEv = simT + 45;
  resize();
  syncRun();
})();
