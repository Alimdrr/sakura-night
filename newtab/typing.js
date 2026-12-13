// Soft key click + pink letters while typing in any text field.
// Nothing is stored or sent: only the kind of key (letter, space, enter, erase) is looked at, to pick the sound.
(() => {
  const VOLUME = 0.12;                       // 0 = silent, 1 = loud
  const PINK_ON_DARK = '#ffb0d2', PINK_ON_LIGHT = '#a81e62';
  const TEXT_INPUTS = /^(text|search|url|email|tel|password|number|)$/;

  const field = e => {
    const el = e.composedPath()[0];          // looks inside shadow DOM too
    if (!(el instanceof Element)) return null;
    if (el.matches('textarea')) return el.readOnly || el.disabled ? null : el;
    if (el.matches('input')) return TEXT_INPUTS.test(el.type) && !el.readOnly && !el.disabled ? el : null;
    if (!el.isContentEditable) return null;
    let root = el;
    while (root.parentElement && root.parentElement.isContentEditable) root = root.parentElement;
    return root;
  };

  // ---- sound
  // The audio line is closed after a pause and reopened on the next key: a line left open can go silent
  // when Chrome puts it to sleep or the speakers or headphones change.
  const REST_MS = 20000;
  let ctx, noise, rest, last = null, on = true;
  const hangUp = () => { clearTimeout(rest); if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {}); ctx = last = null; };
  const click = kind => {
    if (!on) return;
    const now = performance.now();
    // A line whose clock stands still makes no sound.
    if (ctx && (ctx.state === 'closed' || (last && now - last.at > 400 && ctx.currentTime <= last.time))) hangUp();
    clearTimeout(rest); rest = setTimeout(hangUp, REST_MS);
    if (!ctx) {
      ctx = new AudioContext({ latencyHint: 'interactive' });
      noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.03), ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    last = { at: now, time: ctx.currentTime };
    const t = ctx.currentTime + 0.003, vary = 0.92 + Math.random() * 0.16;
    const [tone, gain] = { space: [150, 1.1], enter: [130, 1.25], erase: [250, 0.8], letter: [210, 1] }[kind];
    const out = ctx.createGain();
    out.gain.value = VOLUME * gain * (0.85 + Math.random() * 0.3);
    out.connect(ctx.destination);

    const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), tick = ctx.createGain();
    src.buffer = noise;
    band.type = 'bandpass'; band.frequency.value = 2200 * vary; band.Q.value = 0.7;
    tick.gain.setValueAtTime(0.0001, t); tick.gain.linearRampToValueAtTime(0.7, t + 0.002); tick.gain.exponentialRampToValueAtTime(0.001, t + 0.022);
    src.connect(band).connect(tick).connect(out); src.start(t);

    const body = ctx.createOscillator(), thock = ctx.createGain();
    body.frequency.setValueAtTime(tone * 1.6 * vary, t); body.frequency.exponentialRampToValueAtTime(tone * vary, t + 0.03);
    thock.gain.setValueAtTime(0.0001, t); thock.gain.linearRampToValueAtTime(0.7, t + 0.003); thock.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    body.connect(thock).connect(out); body.start(t); body.stop(t + 0.06);
    body.onended = () => out.disconnect();
  };

  // Switch on the side bar and in the add-on's menu.
  const store = globalThis.chrome?.storage?.local;
  if (store) {
    store.get({ sound: true }).then(got => { on = got.sound; }).catch(() => {});
    chrome.storage.onChanged.addListener(c => { if (c.sound) { on = c.sound.newValue !== false; if (!on) hangUp(); } });
  }

  const KINDS = { ' ': 'space', Enter: 'enter', Backspace: 'erase', Delete: 'erase' };
  addEventListener('keydown', e => {
    if (!e.isTrusted) return;
    // AltGr (@ # { on a French keyboard) reports Ctrl+Alt, so it is let through.
    if ((e.ctrlKey || e.metaKey || e.altKey) && !e.getModifierState('AltGraph')) return;
    if (e.key.length !== 1 && !KINDS[e.key] && e.key !== 'Dead' && e.key !== 'Process') return;
    const el = field(e);
    if (el) click(el.type === 'password' ? 'letter' : KINDS[e.key] || 'letter');
  }, true);

  // ---- colour: pale pink where the text is light, deep pink where it is dark, so it stays readable
  const before = new WeakMap();
  let pix;
  const restore = el => {
    const old = before.get(el);
    if (!old) return;
    el.style.setProperty('color', old[0], old[1]);
    before.delete(el);
  };
  const tint = el => {
    restore(el);
    pix ||= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    pix.clearRect(0, 0, 1, 1); pix.fillStyle = getComputedStyle(el).color; pix.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pix.getImageData(0, 0, 1, 1).data;
    if (a < 80) return;                      // editors that hide their real text field
    before.set(el, [el.style.getPropertyValue('color'), el.style.getPropertyPriority('color')]);
    el.style.setProperty('color', r * 0.299 + g * 0.587 + b * 0.114 > 128 ? PINK_ON_DARK : PINK_ON_LIGHT, 'important');
  };
  addEventListener('focusin', e => { const el = field(e); if (el) tint(el); }, true);
  // Rich editors may save their own markup, so they get their colour back.
  addEventListener('focusout', e => { const el = field(e); if (el && el.isContentEditable) restore(el); }, true);
  if (document.activeElement && document.activeElement !== document.body) {
    const el = field({ composedPath: () => [document.activeElement] });
    if (el) tint(el);
  }
})();
