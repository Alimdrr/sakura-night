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
    cycle: clamp(num('cycle', 300), 20, 7200), // seconds for one night-dawn-night cycle
    tod: clamp(num('tod', 0), 0, 1),           // where in the cycle to start (0..1)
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
  const GLYPHS = Array.from(" .,'`:;-_~^\"=+*!|/\\()<>[]{}ivxocsnuaeO08&%$#@BWMH·•°✿❀❁✾❃✽✦✧❋∙´‘’♥zZ").concat(['P1', 'P2', 'P3', 'BLK']);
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
          put(i, pick(['·', '✦', '+', '*', '.', '✧', '·'], h2), 0.8 + 0.5 * ih(c, r, 11), 0.85 * k, 0.8 * k, 1.0 * k, 0.9, 0.85, ih(c, r, 10) * 6.28, 0, 1, -1e9, 0);
        } else if (h < 0.02) {
          put(i, pick(['.', '`', "'", ','], h2), 1, 0.13, 0.1, 0.24, 0.3, 0.35, h2 * 6.28, 0, 1, -1e9, 0);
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
    const total = clouds.length + farB.length + far.length + moonList.length + refl.length + nearB.length + near.length + decor.length;
    const inst = new Float32Array(total * STRIDE);
    let j = 0;
    for (const d of clouds) { inst.set(d, j); j += STRIDE; }
    for (const d of farB) { inst.set(d, j); j += STRIDE; }
    for (const i of far) { inst.set(data.subarray(i * STRIDE, i * STRIDE + STRIDE), j); j += STRIDE; }
    for (const d of moonList) { inst.set(d, j); j += STRIDE; }
    for (const d of refl) { inst.set(d, j); j += STRIDE; }
    for (const d of nearB) { inst.set(d, j); j += STRIDE; }
    for (const i of near) { inst.set(data.subarray(i * STRIDE, i * STRIDE + STRIDE), j); j += STRIDE; }
    for (const d of decor) { inst.set(d, j); j += STRIDE; }
    // landing surfaces for petals
    const surf = new Float32Array(cols), isWater = new Uint8Array(cols);
    for (let c = 0; c < cols; c++) { const s = Math.min(mound[c], cliff[c]); surf[c] = Math.min(s, waterY); isWater[c] = s >= waterY ? 1 : 0; }
    const ranges = { clouds: [0, clouds.length], far: [clouds.length, farB.length + far.length + moonList.length], near: [clouds.length + farB.length + far.length + moonList.length, refl.length + nearB.length + near.length + decor.length] };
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
uniform vec2 uRes; uniform float uCell; uniform float uSway; uniform float uLean; uniform float uGust;
uniform vec4 uWs; uniform vec4 uWc; uniform vec2 uMs; uniform vec2 uMc; uniform vec2 uCloud;
uniform vec4 uLight; uniform float uGlobal; uniform vec2 uAtlas; uniform vec2 uCam; uniform float uZoom; uniform float uPar; uniform float uBlurAdd; uniform float uRipple; uniform float uBreath; uniform vec2 uBasePt; uniform vec3 uMoonOff;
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
    if (shim > 0.0) {
      float pt = shim*43.0;
      float tw = uWs.w*cos(pt) + uWc.w*sin(pt);
      bright = 1.0 + 0.18*tw + 0.06*s3;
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
  vCol = vec4(aC.rgb * bright, alpha);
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
uniform vec2 uRes; uniform float uU; uniform vec2 uTree; uniform vec2 uBase; uniform float uWater; uniform vec3 uMoon; uniform vec2 uFog; uniform float uPulse; uniform float uRay; uniform float uDawn; uniform float uMoonI;
${NOISE_GLSL}
vec3 sky(vec2 p){
  float t = p.y / uRes.y;
  vec3 col = mix(vec3(0.004,0.003,0.012), vec3(0.014,0.008,0.03), smoothstep(0.0, 0.6, t));
  col = mix(col, vec3(0.06,0.018,0.07), smoothstep(0.5, 0.88, t));
  vec2 dm = (p - uMoon.xy) / uRes.y; float rm = length(dm);
  col += vec3(0.55,0.45,0.7) * (0.09*exp(-rm*rm*45.0) + 0.025*exp(-rm*5.0)) * uMoonI * (1.0 - 0.5*uDawn);
  float hzn = smoothstep(0.2, 0.64, t) * (1.0 - smoothstep(0.64, 0.66, t));
  col += uDawn * (vec3(0.03,0.02,0.07) * (1.0 - t) + vec3(0.06,0.03,0.1) * t + vec3(0.55,0.16,0.22) * hzn * hzn * hzn + vec3(0.25,0.12,0.05) * pow(hzn, 8.0));
  vec2 dir = normalize(p - uMoon.xy + 1e-3);
  float rays = smoothstep(0.5, 1.0, vnoise(dir*7.0 + vec2(uFog.x*0.15, 3.0)));
  col += vec3(0.35,0.22,0.5) * 0.03 * rays * exp(-rm*2.5) * uRay;
  vec2 d = (p - uTree) / (uU*vec2(0.9, 0.45));
  col += vec3(0.4,0.04,0.2) * 0.12 * exp(-dot(d,d)*1.3) * uPulse;
  vec2 db = (p - uBase) / (uU*vec2(0.45, 0.16));
  col += vec3(0.75,0.08,0.38) * 0.2 * exp(-dot(db,db)) * uPulse;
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
    col = sky(m) * 0.55;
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
uniform vec2 uRes; uniform float uU; uniform vec2 uBase; uniform float uWater; uniform vec2 uFog; uniform float uPulse; uniform float uGustF;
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
  a = clamp(a * (1.0 + 0.7*uGustF), 0.0, 0.7);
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
      if (k === 2) { a *= 0.55 + 0.45 * Math.sin(PS.flut[i] * 2.3); }
      else { const c = Math.cos(PS.spin[i]); flip = (c < 0 ? -1 : 1) * Math.max(0.14, Math.abs(c)); shade = 0.7 + 0.3 * Math.abs(c); }
      o[j] = PS.x[i]; o[j + 1] = PS.y[i]; o[j + 2] = PS.glyph[i]; o[j + 3] = PS.size[i];
      o[j + 4] = PS.cr[i] * shade; o[j + 5] = PS.cg[i] * shade; o[j + 6] = PS.cb[i] * shade; o[j + 7] = a;
      o[j + 8] = PS.blur[i]; o[j + 9] = 0; o[j + 10] = 0; o[j + 11] = k === 3 ? 4 : 3;
      o[j + 12] = PS.rot[i]; o[j + 13] = flip;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, petalBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, o);
  }

  // ------------------------------------------------------------------ wind, light, time
  let moonX = 0, moonA = 1, moonY = 0, todNow = 0, evT = -1e9, nextEv = 45, evEnv = 0, burst = false, breath = 0, dawn = 0, moonI = 1, camX = 0, camY = 0, camZ = 1, simT = 0, windX = 0.5, gust = 0, lean = 0.2, light = 1, pulse = 0, cloudA = 0, cloudB = 0;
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
    const tod = (t % CFG.cycle) / CFG.cycle;
    todNow = tod;
    dawn = sstep(0.68, 0.84, tod) * (1 - sstep(0.9, 1.0, tod));
    moonI = 0.72 + 0.28 * vnoise1(t * 0.04 + 9, 8);
    // the moon crosses the sky on an arc: rises low on the left, peaks, sets low on the right at dawn, hidden while it wraps
    const mp = clamp(tod / 0.92, 0, 1);
    if (scene) {
      moonX = W * lerp(0.06, 0.92, mp) - scene.moon.x;
      moonY = H * (0.115 + 0.3 * (2 * mp - 1) * (2 * mp - 1)) - scene.moon.y;
    }
    moonA = sstep(0, 0.07, mp) * (1 - sstep(0.9, 1, mp));
    if (scene) { // slips behind the blossoms: only a soft glow filters through the canopy
      const mxNow = scene.moon.x + moonX, pad = scene.moon.r * 1.2, c = scene.canopy;
      const inside = Math.min(mxNow - c.l, c.r - mxNow);
      moonA *= 1 - 0.82 * sstep(-pad, pad * 1.5, inside);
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

  // ------------------------------------------------------------------ the samurai and his cat
  // A small skeleton is posed every frame, then filled with characters on a fine grid. Units: 1 = his height, feet at 0, y up, facing right.
  const SAM_LOOP = 120, SAM_MAX = 9000;
  const samBuf = gl.createBuffer(), samOut = new Float32Array(SAM_MAX * STRIDE);
  let samVAO = null, samN = 0, samCells = new Map();
  // hip, neck, head, back foot, front foot, left hand, right hand, sword angle (deg), hat tilt, knee spread (1 = cross-legged)
  const POSE = {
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
    sleep: { hip: [.02, .08], neck: [-.28, .12], head: [-.39, .13], fb: [.4, .02], ff: [.24, .02], hl: [-.08, .19], hr: [-.13, .2], sw: 200, hat: 62, sit: 0 },
  };
  // [second, pose, seconds the move into it takes]
  const SAM_KEYS = [[0, 'guard', .8]];
  for (let k = 0; k < 4; k++) { const b = 2 + k * 6.4; SAM_KEYS.push([b, 'raise', 1.3], [b + 1.5, 'slash', .26], [b + 2.3, 'guard', 1.1], [b + 3.4, 'low', 1.2], [b + 4.7, 'rise', .28], [b + 5.4, 'guard', 1]); }
  SAM_KEYS.push([29.2, 'stand', 1.8], [31.6, 'sit', 2.4]);
  for (let k = 0; k < 7; k++) SAM_KEYS.push([35 + k * 3, 'eat', 1.4], [36.5 + k * 3, 'bite', 1.3]);
  SAM_KEYS.push([56, 'sit', 1.6], [60.4, 'pet', 1.6], [81.8, 'sit', 1.6], [84.2, 'sleep', 2.8], [111.4, 'sit', 2.2], [113.8, 'stand', 1.8], [115.8, 'stretch', 1.3], [117.8, 'guard', 2]);
  const J = ['hip', 'neck', 'head', 'fb', 'ff', 'hl', 'hr'];
  const ARMED = ['guard', 'raise', 'slash', 'low', 'rise'], isArmed = n => ARMED.includes(n) ? 1 : 0;
  function samRaw(t) {
    t = ((t % SAM_LOOP) + SAM_LOOP) % SAM_LOOP;
    let k = SAM_KEYS.length - 1; while (k > 0 && SAM_KEYS[k][0] > t) k--;
    const cur = SAM_KEYS[k], prev = SAM_KEYS[(k + SAM_KEYS.length - 1) % SAM_KEYS.length], u = clamp((t - cur[0]) / cur[2], 0, 1);
    return { cur, prev, a: POSE[prev[1]], b: POSE[cur[1]], u, e: u * u * u * (u * (u * 6 - 15) + 10), since: t - cur[0] };
  }
  // The pose is averaged over a short moment, so every move eases into the next one; the body leads, head and hat follow. Cuts stay crisp.
  const LAG = { hip: -.04, neck: 0, head: .07, fb: 0, ff: 0, hl: .03, hr: .03 }, SMN = 4;
  function samPose(t) {
    const n = samRaw(t), p = { name: n.cur[1], from: n.prev[1], u: n.u, since: n.since, len: n.cur[2], a: n.a, b: n.b, sw: 0, hat: 0, sit: 0, armed: 0, bite: 0 };
    let dist = 9; for (const k of SAM_KEYS) if (k[2] < .3) dist = Math.min(dist, Math.max(0, k[0] - t, t - k[0] - k[2]));
    const w = lerp(.05, .34, sstep(0, .55, dist)); let sum = 0;
    for (const j of J) p[j] = [0, 0];
    for (let i = -SMN; i <= SMN; i++) {
      const c = Math.cos(i / (SMN + 1) * Math.PI / 2), g = c * c, at = t + i / SMN * w, q = samRaw(at), o = samRaw(at - .1 * w / .34); sum += g;
      for (const j of J) { const r = LAG[j] ? samRaw(at - LAG[j] * w / .34) : q; p[j][0] += g * lerp(r.a[j][0], r.b[j][0], r.e); p[j][1] += g * lerp(r.a[j][1], r.b[j][1], r.e); }
      p.sw += g * lerp(q.a.sw, q.b.sw, q.e); p.sit += g * lerp(q.a.sit, q.b.sit, q.e); p.hat += g * lerp(o.a.hat, o.b.hat, o.e);
      p.armed += g * lerp(isArmed(q.prev[1]), isArmed(q.cur[1]), q.e); p.bite += g * lerp(q.prev[1] === 'bite' ? 1 : 0, q.cur[1] === 'bite' ? 1 : 0, q.e);
    }
    for (const j of J) { p[j][0] /= sum; p[j][1] /= sum; }
    for (const k of ['sw', 'hat', 'sit', 'armed', 'bite']) p[k] /= sum;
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
    const s = scene, U = s.U, h = U * .145, t = simT % SAM_LOOP, xw0 = .25, X0 = s.cx + xw0 * U, gy = xw => s.wy(TREE.moundW(xw)), Y0 = gy(xw0) + h * .015;
    const cell0 = clamp(h / 24, 4, 14), blkI = GI.BLK, ground = x => (Y0 - gy(xw0 + x * h / U) - h * .015) / h;
    const p = samPose(t), breath2 = Math.sin(simT * 1.6);
    const env = (a, b, c, d) => sstep(a, b, t) - sstep(c, d, t), asleep = env(86, 88.5, 111, 112.6), awake = 1 - asleep;
    // small living motions: he never freezes completely
    p.hip[0] += .004 * awake * Math.sin(simT * .9); p.neck[0] += .007 * awake * Math.sin(simT * .9 - .5); p.head[0] += .009 * awake * Math.sin(simT * .9 - .9);
    p.hl[1] += .006 * awake * Math.sin(simT * 1.6 - .6); p.hr[1] += .006 * awake * Math.sin(simT * 1.6 - .8); p.sw += 1.6 * Math.sin(simT * 1.3);
    p.neck[1] += .006 * breath2; p.head[1] += .008 * breath2;
    p.hl[1] += .014 * asleep * breath2; p.hr[1] += .014 * asleep * breath2;
    for (const j of J) p[j][1] += ground(p[j][0]) * (1 - sstep(.22, .5, p[j][1])); // follow the slope of the island
    const petting = env(60.8, 62.4, 81.2, 82.6);
    if (petting > 0) { const w = Math.sin(simT * 3.2), hx = .345 + .035 * w, hy = ground(.44) + .32 + .008 * w; p.hr[0] = lerp(p.hr[0], hx, petting); p.hr[1] = lerp(p.hr[1], hy, petting); }

    const emit = (x, y, g, sc, c, k, a, rot) => { // screen px
      if (a < .01 || samN >= SAM_MAX - 2) return;
      let o = samN++ * STRIDE; const O = samOut;
      O[o] = x; O[o + 1] = y; O[o + 2] = g; O[o + 3] = sc / s.ch; O[o + 4] = c[0] * k; O[o + 5] = c[1] * k; O[o + 6] = c[2] * k; O[o + 7] = a; O[o + 8] = 0; O[o + 9] = 0; O[o + 10] = 0; O[o + 11] = 1; O[o + 12] = rot || 0; O[o + 13] = 1;
      const ry = 2 * s.waterY - y, f = 1 - (s.waterY - y) / ((H - s.waterY) * 1.4);
      if (g !== blkI && ry > s.waterY && f > 0) { o = samN++ * STRIDE; O[o] = x; O[o + 1] = ry; O[o + 2] = g; O[o + 3] = sc / s.ch; O[o + 4] = c[0] * k * .55; O[o + 5] = c[1] * k * .42; O[o + 6] = c[2] * k * .6; O[o + 7] = a * .5 * f; O[o + 8] = 0; O[o + 9] = 0; O[o + 10] = (x * .013) % 6.28; O[o + 11] = 5; O[o + 12] = Math.PI - (rot || 0); O[o + 13] = -1; }
    };
    // paint capsules on the character grid; every cell fades in and out by how much of it a shape covers, so nothing pops while he moves
    let cell = cell0, cw2 = cell * .58, cells = samCells; const tint = [0, 0, 0];
    const begin = c => { cell = c; cw2 = c * .58; cells.clear(); };
    const cap = (a, ra, b, rb, color, tex, gain) => {
      const ax = X0 + a[0] * h, ay = Y0 - a[1] * h, bx = X0 + b[0] * h, by = Y0 - b[1] * h; ra *= h; rb *= h;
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
    const line = (x0, y0, x1, y1, g, sc, c, k, al) => { const px0 = X0 + x0 * h, py0 = Y0 - y0 * h, px1 = X0 + x1 * h, py1 = Y0 - y1 * h, d = Math.hypot(px1 - px0, py1 - py0), n = Math.max(1, Math.round(d / (sc * .5))), an = Math.atan2(py1 - py0, px1 - px0); for (let i = 0; i <= n; i++) emit(lerp(px0, px1, i / n), lerp(py0, py1, i / n), GI[g], sc, c, k, al === undefined ? 1 : al, an); };

    // ---- cat: naps, trots over to be petted, then curls up beside him. Three shapes (sitting, walking, curled) are blended into each other.
    {
      const home = .72, near = .44, cx = home + (near - home) * (sstep(56.5, 60.5, t) - sstep(82.8, 86, t)), curl = env(86, 89, 109.5, 112.5);
      const ww = (env(56.4, 57.1, 59.9, 60.7) + env(82.7, 83.4, 85.2, 86)) * (1 - curl), ws = Math.max(0, 1 - ww - curl), D = -1 + 2 * env(82.4, 83.3, 86.3, 88); // D -1 = looking at him
      const CS = 1.2, g0 = ground(cx), tail = Math.sin(simT * 1.5), gait = Math.sin(simT * 11), b = .004 * Math.sin(simT * 1.5), purr = Math.sin(simT * 3.2) * petting, up = .1 + .05 * tail;
      const q = v => [cx + v[0] * D * CS, g0 + v[1] * CS], mix = (S, K, C) => S.map((v, i) => v * ws + K[i] * ww + C[i] * curl);
      const part = (S, K, C, col, gain) => { const v = mix(S, K, C); cap(q(v), v[2], q([v[3], v[4]]), v[5], col, T_CAT, gain); };
      begin(cell0 * .85);
      part([-.035, .05, .052, .04, .13, .036], [-.08, .09, .042, .07, .09, .04], [-.05, .045, .045, .06, .045, .05 + b], C_CAT, .95);                             // body
      part([-.06, .07, .03, -.03, .11, .024], [-.03, .115, .022, .02, .115, .02], [.05, .065, .03, .01, .085, .025], C_CAT2);                                    // patch
      part([-.09, .04, .014, -.15, up * .6, .014], [-.09, .09, .014, -.14, .13, .013], [-.1, .02, .014, -.01, .012, .014], C_CAT2);                              // tail
      part([-.15, up * .6, .014, -.15 - .03 * tail, up + .05, .011], [-.14, .13, .013, -.15 - .02 * tail, .2, .011], [-.01, .012, .014, .09, .014, .012], C_CAT2);
      for (const [x, sg] of [[-.07, 1], [-.04, -1], [.04, 1], [.07, -1]]) { const f = x > 0 ? .06 + (x - .055) * .4 : -.03; part([f, x > 0 ? .1 : .03, .013, f + .004, .01, .013], [x, .07, .012, x + .025 * gait * sg, .006, .012], [x * .6, .035, .012, x * .6, .025, .012], C_CAT, .93); }
      const hd = mix([.085 + .006 * purr, .2 - .012 * (petting + purr), .046], [.085, .135 + .004 * Math.abs(gait), .046], [.087, .038 + b, .036]), hq = q(hd);
      cap(hq, hd[2], [hq[0] + D * .006, hq[1] - .004], hd[2], C_CAT, T_CAT, 1.05); flush();
      const ex = X0 + hq[0] * h, ey = Y0 - hq[1] * h, w = h * CS, er = lerp(.03, .021, curl), bt = simT % 5.3, shut = clamp(petting * 1.4 + (bt < .24 ? Math.sin(bt / .24 * Math.PI) : 0), 0, 1), open = 1 - curl;
      for (const sx of [-1, 1]) emit(ex + sx * er * w, ey - (hd[2] + .007) * w, GI['^'], cell0 * 1.15, C_CAT2, 1.1, 1);
      for (const sx of [-.45, 1]) { const x = ex + D * .004 * w + sx * D * .02 * w, y = ey - .002 * w; emit(x, y, GI['·'], cell0 * 1.3, [.05, .25, .12], 1, (1 - shut) * open); emit(x, y, GI['-'], cell0 * .8, [.05, .25, .12], 1, shut * open); }
      if (petting > 0) for (let i = 0; i < 3; i++) { const f = ((simT * .28 + i / 3) % 1); emit(X0 + (cx + .05 + .03 * Math.sin(f * 7 + i * 2)) * h, Y0 - (g0 + .36 + f * .3) * h, GI['♥'], cell0 * (1.5 + .5 * f), C_PINK, 1.1, Math.sin(f * Math.PI) * .9 * petting); }
    }

    // ---- samurai
    const blade = sstep(.3, .95, p.armed);
    const lying = clamp(1 - Math.abs(p.neck[1] - p.hip[1]) / .2, 0, 1);
    begin(cell0);
    { // sheath at the hip
      const a = [p.hip[0] + .05, p.hip[1] + .05], low = Math.max(p.sit, lying), b = [p.hip[0] - lerp(.33, .3, low), p.hip[1] - lerp(.1, .03, low)];
      cap(a, .013, b, .011, C_SAYA, ['=', '='], 1.5);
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
    const sw = (hx, hy, ang, len) => { // len 0 = in the sheath, 1 = fully drawn
      const a = ang * Math.PI / 180, c = Math.cos(a), q = Math.sin(a), al = sstep(0, .25, len); line(hx - c * .07, hy - q * .07, hx + c * .035, hy + q * .035, '=', cell0, C_SAYA, 2.4, al);
      const n = 20; for (let i = 0; i <= n; i++) { const r = .06 + .5 * i / n; emit(X0 + (hx + c * r) * h, Y0 - (hy + q * r) * h, GI['-'], cell0 * 1.5, C_STEEL, 1.25, clamp(len * (n + 1) - i, 0, 1), -a); }
      emit(X0 + (hx + c * .045) * h, Y0 - (hy + q * .045) * h, GI['0'], cell0, C_GOLD, 1.2, al);
    };
    if (blade > 0) {
      const fast = p.len < .3, after = fast ? p.since / .55 : 9;
      if (after < 1) for (let i = 0; i < 46; i++) { // the cut leaves an arc of light
        const u = i / 45, e = fast ? clamp(p.since / p.len, 0, 1) ** 2 : 1; if (u > e) break;
        const hx = lerp(p.a.hr[0], p.b.hr[0], u), hy = lerp(p.a.hr[1], p.b.hr[1], u), a = lerp(p.a.sw, p.b.sw, u) * Math.PI / 180, al = (1 - after) * (.25 + .75 * u);
        for (const [rr, sc, g] of [[.56, 1.2, '*'], [.5, 1, '+'], [.42, .9, '·']]) emit(X0 + (hx + Math.cos(a) * rr) * h, Y0 - (hy + Math.sin(a) * rr) * h, GI[g], cell0 * sc, u > .6 ? C_STEEL : C_PINK, 1.2, al * (rr > .5 ? 1 : .55));
      }
      sw(p.hr[0], p.hr[1], p.sw, blade);
    }
    if (blade < 1) { const a = [p.hip[0] + .05, p.hip[1] + .05]; line(a[0] + .03, a[1] + .012, a[0] + .1, a[1] + .03, '=', cell0, C_GOLD, .9, 1 - blade); }
    const meal = env(34.9, 36, 55.6, 56.6);
    if (meal > 0) { // rice bowl, chopsticks, steam
      const bx = p.hl[0] + .035, by = p.hl[1] + .045; begin(cell0 * .85); cap([bx - .035, by], .022, [bx + .035, by], .022, C_RED, ['(', ')', 'u'], 1.1); cap([bx - .025, by + .026], .014, [bx + .025, by + .026], .014, [1.2, 1.15, 1.1], ['8', 'o', '%'], 1.1); flush(meal);
      const m = [lerp(bx, p.hr[0] - .07, p.bite), lerp(by + .04, p.hr[1], p.bite)]; line(p.hr[0] + .03, p.hr[1] + .05, m[0], m[1], '-', cell0 * .8, C_STRAW, 1, meal); line(p.hr[0] + .045, p.hr[1] + .04, m[0] + .012, m[1] - .004, '-', cell0 * .8, C_STRAW, .8, meal);
      for (let i = 0; i < 3; i++) { const f = (simT * .4 + i / 3) % 1; emit(X0 + (bx - .02 + .02 * i + .012 * Math.sin(simT * 2 + i * 2)) * h, Y0 - (by + .06 + f * .12) * h, GI['~'], cell0 * .8, [.9, .8, .95], .7, Math.sin(f * Math.PI) * .5 * meal, 1.4); }
    }
    if (asleep > 0) for (let i = 0; i < 3; i++) { const f = (simT * .22 + i / 3) % 1; emit(X0 + (p.head[0] + .06 + f * .16 + .02 * Math.sin(f * 9)) * h, Y0 - (p.head[1] + .12 + f * .42) * h, GI['z'], cell0 * (1 + 1.2 * f), [.95, .82, 1.15], 1, Math.sin(f * Math.PI) * .95 * asleep); }
    gl.bindBuffer(gl.ARRAY_BUFFER, samBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, samOut.subarray(0, samN * STRIDE));
  }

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
    gl.uniform1f(g.u.uGlobal, light * (1 + 0.08 * dawn) * (0.9 + 0.1 * moonI)); gl.uniform3f(g.u.uMoonOff, moonX, moonY, moonA);
    gl.uniform1f(g.u.uRipple, 1 + 2.2 * evEnv + 0.5 * gust); gl.uniform1f(g.u.uBreath, breath); gl.uniform2f(g.u.uBasePt, scene.base.x, scene.base.y);
    gl.uniform2f(g.u.uAtlas, ATLAS_COLS, ATLAS_ROWS);
  }
  function layer(par, blur) { const u = P.glyph.u; gl.uniform2f(u.uCam, camX, camY); gl.uniform1f(u.uZoom, camZ); gl.uniform1f(u.uPar, par); gl.uniform1f(u.uBlurAdd, blur); }
  function drawRange(vao, count) { if (count > 0) { gl.bindVertexArray(vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count); } }
  function render() {
    frameNo++;
    const U = scene.U, seed = (frameNo % 64) * 1.37, R = scene.ranges;
    gl.disable(gl.BLEND);
    fsPass(P.bg, RT.bg, u => {
      gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uU, U); gl.uniform2f(u.uTree, scene.tree.x + camX, scene.tree.y + camY);
      gl.uniform2f(u.uBase, scene.base.x + camX, scene.base.y + camY); gl.uniform1f(u.uWater, scene.waterY + camY);
      gl.uniform3f(u.uMoon, scene.moon.x + moonX + camX * 0.3, scene.moon.y + moonY + camY * 0.3, scene.moon.r);
      gl.uniform2f(u.uFog, simT * 0.012, simT * 0.004); gl.uniform1f(u.uPulse, 0.85 + 0.3 * pulse); gl.uniform1f(u.uRay, (0.6 + 0.8 * pulse) * moonI * moonA); gl.uniform1f(u.uDawn, dawn); gl.uniform1f(u.uMoonI, moonI * moonA);
    });
    fsPass(P.bgup, RT.scene, u => { bindTex(0, RT.bg.tex); gl.uniform1i(u.uTex, 0); gl.uniform1f(u.uSeed, seed); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    setGlyphUniforms();
    layer(0.3, 0.75); drawRange(VAOs.far, R.far[1]);
    layer(0.18, 0.5); drawRange(VAOs.clouds, R.clouds[1]);
    gl.disable(gl.BLEND);
    fsPass(P.fog, RT.fog, u => {
      gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uU, U); gl.uniform2f(u.uBase, scene.base.x, scene.base.y); gl.uniform1f(u.uWater, scene.waterY);
      gl.uniform2f(u.uFog, simT * 0.02, 0); gl.uniform1f(u.uPulse, pulse); gl.uniform1f(u.uGustF, Math.min(1.5, gust));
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
      fsPass(P.bright, RT.q1, u => { bindTex(0, RT.scene.tex); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uTexel, 1 / W, 1 / H); gl.uniform1f(u.uThr, 0.3); });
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
    writePetals(); updateSamurai(); render();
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
  function step(dt) { simT += dt; updateWind(dt); updatePetals(dt); writePetals(); updateSamurai(); render(); } // used by the video recorder
  function setQuality(q) { CFG.quality = q; rebuild(); return scene.stats; }
  window.__sakura = { CFG, bench, step, stop, seek(t) { simT = t; nextEv = Math.max(nextEv, t + 20); }, setQuality, get stats() { return Object.assign({ fps: fpsShown, particles: PS.n, W, H }, scene && scene.stats); } };

  simT = (document.documentElement.dataset.clock ? (Date.now() / 1000) % CFG.cycle / CFG.cycle : CFG.tod) * CFG.cycle; // new-tab page follows the wall clock
  nextEv = simT + 45;
  resize();
  syncRun();
})();
