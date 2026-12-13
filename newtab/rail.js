// Side bar on the left edge: apps, ad blocker, tab saver, browser pages.
(() => {
  const store = globalThis.chrome?.storage?.local;
  if (!store || window !== top) return;
  const HOME = location.protocol === 'chrome-extension:', NS = 'http://www.w3.org/2000/svg';
  const site = /^https?:$/.test(location.protocol) ? location.hostname.replace(/^www\./, '') : '';
  const send = m => chrome.runtime.sendMessage(m).catch(() => ({}));
  const ICONS = {
    WhatsApp: 'M4 20l1.4-4A8 8 0 1 1 8.500 19zM9 9c0 3 3 6 6 6l1-2-2-1-1 1c-1-.5-1.500-1-2-2l1-1-1-2z',
    Discord: 'M8 6c3-1 5-1 8 0 2 3 3 6 3 10-2 2-4 2-4 2l-1-2h-4l-1 2s-2 0-4-2c0-4 1-7 3-10zM9 12v1M15 12v1',
    Spotify: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM7 9.500c4-1 7-.5 10 1M8 12.500c3-.8 6-.4 8 1M8.500 15.500c2.500-.6 4.500-.3 6 .7',
    YouTube: 'M4 7c5-1 11-1 16 0 1 3 1 7 0 10-5 1-11 1-16 0-1-3-1-7 0-10zM10 9l5 3-5 3z',
    Twitch: 'M5 4h15v10l-4 4h-4l-3 3v-3H5zM11 8v5M15 8v5', ChatGPT: 'M12 3l7.500 4.500v9L12 21l-7.500-4.500v-9zM12 8l3.500 2v4L12 16l-3.500-2v-4z',
    Claude: 'M12 3v18M3 12h18M5.600 5.600l12.800 12.800M18.400 5.600L5.600 18.400', Gmail: 'M3 6h18v12H3zM3 7l9 7 9-7',
    shield: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM9 12l2 2 4-4', off: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM5 5l14 14',
    sound: 'M4 10v4h3l5 4V6l-5 4zM15 9c1.500 2 1.500 4 0 6M18 7c3 3 3 7 0 10', mute: 'M4 10v4h3l5 4V6l-5 4zM16 10l4 4M20 10l-4 4',
    rest: 'M19 14A8 8 0 1 1 10 5a7 7 0 0 0 9 9z', history: 'M12 3a9 9 0 1 1-8 5M3 4l1 4 4-1M12 8v5l3 2', bookmarks: 'M7 4h10v16l-5-4-5 4z',
    downloads: 'M12 4v11M7 11l5 5 5-5M5 20h14', settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', add: 'M12 5v14M5 12h14',
    pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7' };

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const icon = (name, letter) => {
    if (!ICONS[name]) return el('b', '', (letter || '?').slice(0, 1).toUpperCase());
    const svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', ICONS[name]); svg.append(p); return svg;
  };

  const CSS = `:host{all:initial}
  nav{position:fixed;left:0;top:0;bottom:0;width:52px;box-sizing:border-box;z-index:2147483646;display:flex;flex-direction:column;align-items:center;gap:4px;padding:10px 0;
    background:linear-gradient(180deg,rgba(28,10,36,.97),rgba(10,4,18,.97));border-right:1px solid rgba(255,120,185,.45);box-shadow:0 0 18px rgba(255,90,170,.22);
    transform:translateX(-47px);transition:transform .16s ease .12s;font:12px Consolas,'Cascadia Mono',monospace;color:#ffc1dc}
  nav:hover,nav:focus-within,nav.open{transform:none;transition-delay:0s}
  nav::before{content:'\\273F';font-size:17px;color:#ff8cc0;text-shadow:0 0 10px #ff5fa8;margin-bottom:4px}
  .apps{display:flex;flex-direction:column;gap:4px;align-items:center;overflow-y:auto;scrollbar-width:none;min-height:0}
  .low{margin-top:auto;display:flex;flex-direction:column;gap:4px;align-items:center;flex:none;border-top:1px solid rgba(255,150,200,.25);padding-top:8px}
  button{all:unset;box-sizing:border-box;width:38px;height:34px;display:grid;place-items:center;border-radius:6px;cursor:pointer;color:#f3a9cb;border:1px solid transparent;flex:none}
  button:hover,button:focus-visible{background:rgba(255,110,180,.18);border-color:rgba(255,150,205,.6);color:#fff}
  button.on{color:#ff7ab8;text-shadow:0 0 8px #ff5fa8} button.on svg{filter:drop-shadow(0 0 4px #ff5fa8)} button.no{color:#8d6a80}
  svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round} b{font-size:16px}
  .tip{position:fixed;left:58px;padding:5px 9px;background:#1c0a24;border:1px solid rgba(255,140,200,.55);border-radius:5px;color:#ffe1ee;white-space:nowrap;pointer-events:none;opacity:0}
  .tip.show{opacity:1}
  @media (max-height:640px){button{height:28px} nav{gap:1px} .apps,.low{gap:1px}}
  @media (prefers-reduced-motion:reduce){nav{transition:none}} @media print{nav{display:none}}`;

  let box, root, state, live = true;
  const save = v => store.set(v);
  const button = (name, tip, act, cls) => {
    const b = el('button', cls); b.type = 'button'; b.setAttribute('aria-label', tip); b.append(icon(name, name));
    const show = () => { const t = root.querySelector('.tip'), r = b.getBoundingClientRect(); t.textContent = tip; t.style.top = r.top + 4 + 'px'; t.classList.add('show'); };
    const hide = () => root.querySelector('.tip')?.classList.remove('show');
    b.addEventListener('mouseenter', show); b.addEventListener('focus', show); b.addEventListener('mouseleave', hide); b.addEventListener('blur', hide);
    b.addEventListener('click', e => { if (e.isTrusted) act(e); });
    return b;
  };
  const say = text => { const t = root.querySelector('.tip'); if (t) { t.textContent = text; t.classList.add('show'); } };

  const push = () => {                       // pinned: the page moves over instead of being covered
    const wide = !!box && state.pinned && !HOME;
    if (wide) document.documentElement.style.setProperty('margin-left', '52px', 'important');
    else if (push.was) document.documentElement.style.removeProperty('margin-left');
    push.was = wide;
  };
  const draw = () => {
    if (!state.rail || !live) { box?.remove(); box = null; push(); return; }
    if (!box) { box = el('sakura-rail'); root = box.attachShadow({ mode: 'closed' }); }
    const style = el('style'); style.textContent = CSS;
    const nav = el('nav', HOME || state.pinned ? 'open' : ''); nav.setAttribute('aria-label', 'Sakura side bar');
    const apps = el('div', 'apps'), low = el('div', 'low');
    state.apps.forEach((a, i) => {
      const b = button(a.name, a.name + '  (right-click: remove)', e => send({ do: 'app', url: a.url, full: e.ctrlKey }));
      b.addEventListener('contextmenu', e => { e.preventDefault(); if (e.isTrusted) save({ apps: state.apps.filter((_, j) => j !== i) }); });
      apps.append(b);
    });
    if (site && !state.apps.some(a => a.url.includes(site)))
      apps.append(button('add', 'Add this site', () => save({ apps: [...state.apps, { name: site.split('.')[0], url: location.origin + '/' }] })));
    const free = state.allow.includes(site);
    low.append(button(state.adblock ? 'shield' : 'off', state.adblock ? 'Ad blocker: on' : 'Ad blocker: off', () => save({ adblock: !state.adblock }), state.adblock ? 'on' : 'no'));
    if (site && state.adblock) low.append(button(free ? 'off' : 'shield', free ? 'Ads allowed on this site: click to block' : 'Allow ads on this site only',
      () => save({ allow: free ? state.allow.filter(a => a !== site) : [...state.allow, site] }), free ? 'no' : ''));
    low.append(
      button(state.sound ? 'sound' : 'mute', state.sound ? 'Typing sound: on' : 'Typing sound: off', () => save({ sound: !state.sound }), state.sound ? 'on' : 'no'),
      button('rest', 'Free memory: sleep tabs unused for 10 min', async () => { const r = await send({ do: 'rest' }); say((r?.n ?? 0) + ' tabs put to sleep'); }),
      button('history', 'History', () => send({ do: 'page', page: 'history' })), button('bookmarks', 'Bookmarks', () => send({ do: 'page', page: 'bookmarks' })),
      button('downloads', 'Downloads', () => send({ do: 'page', page: 'downloads' })), button('settings', 'Settings', () => send({ do: 'page', page: 'settings' })));
    if (!HOME) low.append(button('pin', state.pinned ? 'Unpin: hide until hover' : 'Pin: always show', () => save({ pinned: !state.pinned }), state.pinned ? 'on' : ''));
    nav.append(apps, low); root.replaceChildren(style, nav, el('div', 'tip'));
    if (!box.isConnected) document.documentElement.append(box);
    push();
  };
  const load = async () => {
    let s = await store.get(null).catch(() => ({}));
    if (!s.apps) s = await send({ do: 'state' });      // first run, before the choices are saved
    if (s?.apps) { state = s; draw(); }
  };
  send({ do: 'where' }).then(w => { if (w?.popup) live = false; else { load(); chrome.storage.onChanged.addListener(c => { if (['adblock', 'allow', 'apps', 'pinned', 'rail', 'sound'].some(k => c[k])) load(); }); } });
})();
