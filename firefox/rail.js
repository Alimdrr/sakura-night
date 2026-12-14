// Side bar on the left edge: apps, ad blocker, tab saver, browser pages.
(() => {
  const store = globalThis.chrome?.storage?.local;
  if (!store || window !== top || globalThis.sakuraRail) return;
  globalThis.sakuraRail = true;
  document.querySelectorAll('sakura-rail').forEach(n => n.remove());   // left by an older version
  const HOME = location.protocol === 'moz-extension:', NS = 'http://www.w3.org/2000/svg';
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
    key: 'M8 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 12h9v3M17 12v3', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', look: 'M12 3a9 9 0 1 0 0 18c2 0 2-2 1-3s0-3 2-3h3c2 0 3-1 3-3 0-5-4-9-9-9zM8 10v.1M12 7v.1M16 10v.1',
    music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z', play: 'M7 4l13 8-13 8z', pause: 'M8 5v14M16 5v14', next: 'M5 5l10 7-10 7zM19 5v14', prev: 'M19 5L9 12l10 7zM5 5v14',
    loop: 'M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3', wait: 'M12 4v3M12 17v3M4 12h3M17 12h3M6.500 6.500l2 2M15.500 15.500l2 2M6.500 17.500l2-2M15.500 8.500l2-2', done: 'M5 13l4 4L19 7', tube: 'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zM10 9.500l5 2.500-5 2.500z', list: 'M4 7h11M4 12h11M4 17h7M19 8v9M19 8l-2 1.500M19 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z', back: 'M14 5l-7 7 7 7', up: 'M12 19V6M6 12l6-6 6 6', shuffle: 'M3 7h4l9 10h5M3 17h4l3-3.500M13 10l3-3h5M18 4l3 3-3 3M18 14l3 3-3 3', less: 'M6 12h12',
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
  section{position:fixed;left:60px;top:8px;width:340px;max-width:calc(100vw - 76px);max-height:calc(100vh - 16px);box-sizing:border-box;z-index:2147483646;display:flex;flex-direction:column;
    background:rgba(20,8,28,.985);border:1px solid rgba(255,130,190,.55);border-radius:12px;box-shadow:0 10px 40px rgba(0,0,0,.6),0 0 22px rgba(255,90,170,.2);
    font:13px/1.35 'Segoe UI',system-ui,sans-serif;color:#ffe1ee;overflow:hidden}
  section header{display:flex;align-items:center;gap:8px;padding:10px 10px 8px 14px;font-weight:600;font-size:14px;color:#ffb3da} section header span{flex:1}
  section header button{width:28px;height:28px;font-size:17px}
  input{all:unset;box-sizing:border-box;margin:0 12px 8px;padding:7px 10px;border-radius:8px;background:rgba(255,130,190,.1);border:1px solid rgba(255,130,190,.3);color:#fff;cursor:text;user-select:text}
  input:focus{border-color:#ff8cc8} input::placeholder{color:#b98aa4}
  .rows{overflow-y:auto;padding:0 8px 8px;min-height:40px;scrollbar-width:thin;scrollbar-color:rgba(255,130,190,.45) transparent}
  .rows h4{margin:10px 6px 4px;font-size:11px;font-weight:600;color:#c58fac}
  .rows p{margin:14px 6px;color:#c9a0b6}
  .rows button,.all{width:100%;height:auto;min-height:36px;display:flex;align-items:center;gap:10px;padding:6px 8px;color:#ffe1ee;border-radius:8px}
  .rows button svg{flex:none;width:18px;height:18px;color:#f3a9cb} .rows .name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .rows small,.rows em{font:11px Consolas,monospace;color:#c08fa8;flex:none;max-width:120px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .rows em{color:#ff9fd2}
  .rows button.gone{opacity:.55}
  .now{margin:0 12px 10px;padding:10px 12px;border-radius:10px;background:linear-gradient(135deg,rgba(255,110,180,.22),rgba(120,60,160,.18));border:1px solid rgba(255,130,190,.35);flex:none}
  .now b,.now i{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap} .now b{font-size:14px;color:#fff} .now i{font-style:normal;font-size:12px;color:#d9a8c2;min-height:16px}
  .now div{display:flex;align-items:center;gap:6px} .now small{font:11px Consolas,monospace;color:#d9a8c2;min-width:34px}
  .now .keys{justify-content:center;margin-top:2px} .now .keys button{border-radius:50%;width:36px;height:36px} .now .keys .big{background:#d0568f;color:#fff;width:42px;height:42px} .now .keys .big:hover{background:#e66ba5}
  .now .keys .loop{position:relative} .now .loop.one::after{content:'1';position:absolute;right:3px;bottom:1px;font:bold 10px Consolas,monospace}
  input[type=range]{all:revert;flex:1;min-width:0;margin:6px 0;height:16px;accent-color:#ff7ab8;cursor:pointer} .now .vol{max-width:64px;flex:none}
  .tabs{display:flex;gap:6px;margin:0 12px 8px;flex:none} .tabs button{width:auto;flex:1;height:30px;background:rgba(255,130,190,.1);color:#e9b8d0} .tabs button[aria-pressed=true]{background:#b0447a;color:#fff}
  .song{display:flex;align-items:center;gap:2px} .song>button:first-child{flex:1;min-width:0} .song>button+button{width:34px;min-height:34px;justify-content:center;padding:0;flex:none} .song.on .name{color:#ff9fd2;font-weight:600}
  .song .name span{display:block;font-size:11px;color:#c08fa8;font-weight:400;overflow:hidden;text-overflow:ellipsis} .wait svg{animation:turn 1s linear infinite} @keyframes turn{to{transform:rotate(1turn)}}
  .menu{margin:2px 4px 8px 30px;padding:4px;border-radius:10px;background:#2a1136;border:1px solid rgba(255,130,190,.4)} .menu button{min-height:30px;padding:4px 8px} .menu form,.head{display:flex;gap:6px;align-items:center}
  .menu input{margin:2px 0;flex:1;min-width:0} .menu form button{width:auto;background:#b0447a;color:#fff;justify-content:center;padding:4px 12px}
  .head{margin:0 12px 8px;flex:none} .head input{margin:0;flex:1;min-width:0;font-weight:600} .head button{width:34px;height:34px}
  .head .go{width:auto;padding:0 12px;display:flex;gap:6px;background:#b0447a;color:#fff} .head .go svg{width:16px;height:16px} .head .go.soft{background:rgba(255,122,184,.16)}
  .song .sure{width:auto;padding:0 8px;background:#b0447a;color:#fff}
  .art{width:38px;height:38px;border-radius:6px;object-fit:cover;flex:none;background:rgba(255,130,190,.15)} .now .top{gap:10px} .now .top .art{width:46px;height:46px} .now .top>span{min-width:0;flex:1} .now .top .art[hidden]{display:none}
  .note{margin:0;padding:8px 14px;background:rgba(255,110,180,.16);color:#ffe1ee;flex:none}
  .how{margin:0;padding:10px 14px;background:rgba(255,110,180,.16);color:#ffe1ee;flex:none}
  .all{border-top:1px solid rgba(255,130,190,.25);border-radius:0;justify-content:center;color:#ff9fd2;flex:none}
  @media (max-height:640px){button{height:28px} nav{gap:1px} .apps,.low{gap:1px}}
  @media (prefers-reduced-motion:reduce){nav{transition:none}} @media print{nav{display:none}}`;

  let box, root, state, live = true, panel = null;
  const day = at => { const d = new Date(at), n = new Date(), gap = Math.round((n.setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 864e5);
    return gap < 1 ? 'Today' : gap < 2 ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); };
  const line = (name, text, note, act, cls) => {
    const b = el('button', cls); b.type = 'button'; b.title = text; b.append(icon(name), el('span', 'name', text)); if (note) b.append(el('small', '', note));
    b.addEventListener('click', e => { if (e.isTrusted) act(e); }); return b;
  };
  const shut = () => { if (!panel) return; clearInterval(panel.clock); panel.box.remove(); panel = null; root?.querySelector('nav')?.classList.toggle('open', HOME || state.pinned); };
  // The small panel beside the bar. A second click on the same icon, Esc or a click on the page closes it.
  const toggle = (what, title) => {
    if (panel?.what === what) return shut();
    shut();
    const pane = el('section'), head = el('header'), rows = el('div', 'rows'), x = el('button', '', '\u00d7');
    pane.setAttribute('role', 'dialog'); pane.setAttribute('aria-label', title);
    x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', shut); head.append(el('span', '', title), x); pane.append(head);
    panel = { what, box: pane, fill: () => {} };
    if (what === 'music') {
      const mmss = t => Number.isFinite(t) && t > 0 ? Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0') : '0:00';
      const ask = (op, more) => send({ do: 'music', op, ...more });
      const key = (name, tip, act, cls) => { const b = el('button', cls); b.type = 'button'; b.title = tip; b.setAttribute('aria-label', tip); b.append(icon(name)); b.addEventListener('click', e => { if (e.isTrusted) act(b); }); return b; };
      const bar = (tip, max, step, cls) => { const r = el('input', cls); r.type = 'range'; r.min = 0; r.max = max; r.step = step; r.value = 0; r.title = tip; r.setAttribute('aria-label', tip); return r; };
      const note = text => { pane.querySelector('.note')?.remove(); if (!text) return; const n = el('p', 'note', text); n.setAttribute('role', 'status'); rows.after(n); };
      const title = el('b', '', 'Nothing playing'), artist = el('i'), t0 = el('small', '', '0:00'), t1 = el('small', '', '0:00'), place = bar('Place in the song', 1, .1), loud = bar('Volume', 1, .02, 'vol');
      let track = null; const big = key('play', 'Play or pause', async () => { const r = await ask('toggle'); note(r?.no); look(); }, 'big'), loop = key('loop', 'Repeat', async () => { await ask('loop'); look(); }, 'loop'), mix = key('shuffle', 'Shuffle', async () => { await ask('shuffle'); look(); }, 'mix');
      const card = el('div', 'now'), line1 = el('div'), keys = el('div', 'keys'); line1.append(t0, place, t1);
      keys.append(mix, loop, key('prev', 'Previous', async () => { await ask('prev'); look(); }), big, key('next', 'Next', async () => { await ask('next'); look(); }), loud); const face = el('img', 'art'), top = el('div', 'top'), words = el('span'); face.alt = ''; face.hidden = true; let store = ''; artist.addEventListener('click', e => { if (!e.isTrusted) return; if (track?.preview && store) send({ do: 'watch' }); else if (store) send({ do: 'app', url: store, full: true }); }); words.append(title, artist); top.append(face, words); card.append(top, line1, keys);
      let drag = false, tab = 'mine', kind = 'song', inside = null, list = [], on = '', turn = 0, timer, shown = '';
      const look = async () => {
        const n = await ask('now'); if (panel?.box !== pane || !n || n.error || !('loop' in n)) return;
        track = n.track; title.textContent = n.track?.name ?? 'Nothing playing'; const pic = n.track?.art ?? ''; if ((face.getAttribute('src') ?? '') !== pic) { if (pic) face.src = pic; else face.removeAttribute('src'); face.hidden = !pic; } store = n.track?.preview ? n.track.page ?? '' : ''; artist.style.cursor = store ? 'pointer' : ''; artist.title = store ? 'Show the YouTube tab' : ''; artist.textContent = n.track ? [n.track.artist, n.track.preview ? { closed: 'YouTube', search: 'finding it on YouTube\u2026', question: 'YouTube has a question: click here', press: 'click here, then play once in the YouTube tab', ad: 'ad on YouTube (click to see it)' }[n.tube] ?? 'YouTube' : n.track.licence].filter(Boolean).join(' \u00b7 ') : 'Choose a song below';
        if (!drag) { place.max = n.length || 1; place.value = n.at || 0; t0.textContent = mmss(n.at); } t1.textContent = mmss(n.length); if (root.activeElement !== loud) loud.value = n.volume;
        if (shown !== String(n.playing)) { shown = String(n.playing); big.replaceChildren(icon(n.playing ? 'pause' : 'play')); }
        loop.className = 'loop ' + (n.loop === 'off' ? 'no' : 'on') + (n.loop === 'one' ? ' one' : ''); loop.title = { all: 'Repeat: everything', one: 'Repeat: this song', off: 'Repeat: off' }[n.loop]; loop.setAttribute('aria-label', loop.title);
        mix.className = 'mix ' + (n.mix ? 'on' : 'no'); mix.title = 'Shuffle: ' + (n.mix ? 'on' : 'off'); mix.setAttribute('aria-label', mix.title); mix.setAttribute('aria-pressed', !!n.mix);
        if (on !== (n.track?.id ?? '')) { on = n.track?.id ?? ''; for (const r of rows.querySelectorAll('.song')) r.classList.toggle('on', r.song === on); }
      };
      place.addEventListener('input', () => { drag = true; t0.textContent = mmss(+place.value); });
      place.addEventListener('change', async () => { await ask('seek', { at: +place.value }); drag = false; look(); });
      loud.addEventListener('input', () => ask('volume', { volume: +loud.value })); loud.addEventListener('change', () => loud.blur());
      const spotify = words => { ask('hush'); openApp('https://open.spotify.com/', false, 'https://open.spotify.com/search/' + encodeURIComponent(words)); };
      const youtube = words => { ask('hush'); openApp('https://www.youtube.com/', false, 'https://www.youtube.com/results?search_query=' + encodeURIComponent(words)); };
      const row = t => {
        const r = el('div', 'song' + (t.id === on ? ' on' : '')), b = el('button'), name = el('span', 'name', t.name); r.song = t.id; b.type = 'button'; b.title = 'Play ' + t.name;
        const under = [t.artist, t.licence].filter(Boolean).join(' \u00b7 '); if (under) name.append(el('span', '', under));
        if (t.art) { const pic = el('img', 'art'); pic.alt = ''; pic.src = t.art; b.append(pic, name); } else b.append(icon('play'), name); if (t.length) b.append(el('small', '', mmss(t.length)));
        b.addEventListener('click', async e => { if (!e.isTrusted) return; note(); const a = await ask('play', { track: t, queue: list }); note(a?.no ?? (a?.error ? 'This one could not be played.' : '')); look(); });
        const whole = t.preview ? [key('tube', 'Other versions on YouTube', () => youtube(t.name + ' ' + t.artist))] : [];
        if (inside) {
          r.append(b, ...whole, key('up', 'Move up', async () => { const i = list.indexOf(t); if (i > 0) { await ask('listMove', { id: inside, song: t.id, to: i - 1 }); fill(true); } }), key('less', 'Take out of this playlist', async () => { await ask('listFlip', { id: inside, track: t }); fill(true); }));
          return r;
        }
        const plus = key('list', 'Add to a playlist', async () => {
          const was = r.nextElementSibling?.className === 'menu'; rows.querySelector('.menu')?.remove(); if (was) return;
          const menu = el('div', 'menu'), { lists = [] } = await ask('lists'); rows.querySelector('.menu')?.remove();
          for (const l of lists) { const c = line(l.songs.some(s => s.id === t.id) ? 'done' : 'add', l.name, String(l.songs.length), async () => { const a = await ask('listFlip', { id: l.id, track: t }); menu.remove(); note(a?.ok ? (a.added ? 'Added to ' : 'Taken out of ') + l.name + '.' : 'That did not work.'); }); menu.append(c); }
          const form = el('form'), name = el('input'), make = el('button', '', 'Create'); name.placeholder = 'New playlist'; name.setAttribute('aria-label', 'Name of the new playlist'); name.maxLength = 60; make.type = 'submit'; form.append(name, make);
          form.addEventListener('submit', async e => { e.preventDefault(); if (!e.isTrusted) return; const n = name.value.trim() || 'My playlist'; await ask('listNew', { name: n, track: t }); menu.remove(); note('Added to ' + n + '.'); });
          menu.append(form); r.after(menu); menu.scrollIntoView({ block: 'nearest' }); if (!lists.length) name.focus();
        });
        const get = tab === 'mine' ? key('trash', 'Remove from the player', async () => { await ask('remove', { id: t.id }); fill(); look(); }) : key(t.saved ? 'done' : 'downloads', t.saved ? 'Already in My music' : 'Download', async k => {
          if (t.saved || k.className) return; k.className = 'wait'; k.replaceChildren(icon('wait')); const a = await ask('save', { track: t }); k.className = ''; t.saved = !!a?.ok; k.replaceChildren(icon(t.saved ? 'done' : 'downloads')); note(a?.ok ? 'Downloaded: in My music and in Downloads/Sakura Music.' : a?.no ?? 'The download did not work.'); });
        r.append(b, ...(t.preview ? whole : []), plus, ...(t.preview && tab !== 'mine' ? [] : [get])); return r;
      };
      const listRow = l => {
        const r = el('div', 'song'), b = line('list', l.name, l.songs.length + (l.songs.length === 1 ? ' song' : ' songs'), () => { inside = l.id; fill(); });
        const del = key('trash', 'Delete this playlist', async k => { if (!k.classList.contains('sure')) { k.className = 'sure'; k.textContent = 'Delete?'; return; } await ask('listDelete', { id: l.id }); fill(); });
        r.append(b, key('shuffle', 'Shuffle ' + l.name, () => playAll(l.songs, true)), key('play', 'Play ' + l.name, () => playAll(l.songs)), del); return r;
      };
      const playAll = async (songs, mix) => {
        if (!songs.length) return note('This playlist is empty. Add songs with the playlist button next to them.');
        const a = await ask('play', { queue: songs, mix }); note(a?.no ?? (a?.error ? 'This one could not be played.' : '')); look();
      };
      const head = el('div', 'head');
      // Playlists tab: all of them, or the songs of one.
      const fillLists = async stay => {
        const mine = ++turn, { lists } = await ask('lists'); if (mine !== turn) return;
        const l = lists?.find(l => l.id === inside), top = rows.scrollTop; if (!l) inside = null;
        const name = el('input'); name.maxLength = 60; list = l ? l.songs : []; input.style.display = l ? '' : 'none';
        if (l) {
          name.value = l.name; name.setAttribute('aria-label', 'Name of the playlist'); name.addEventListener('change', () => ask('listName', { id: l.id, name: name.value }));
          const any = el('button', 'go soft', 'Shuffle'); any.type = 'button'; any.title = 'Play in a random order'; any.prepend(icon('shuffle')); any.addEventListener('click', e => { if (e.isTrusted) playAll(list, true); });
          const all = el('button', 'go', 'Play'); all.type = 'button'; all.prepend(icon('play')); all.addEventListener('click', e => { if (e.isTrusted) playAll(list); });
          head.replaceChildren(key('back', 'All playlists', () => { inside = null; note(); fill(); }), name, any, all);
          rows.replaceChildren(...(list.length ? list.map(row) : [el('p', '', 'This playlist is empty. Paste links above, or use the playlist button next to a song in My music or Find.')]));
        } else {
          const make = el('button', 'go', 'Create'), add = async () => { const n = name.value.trim(); if (!n) return name.focus(); const a = await ask('listNew', { name: n }); inside = a?.id ?? null; fill(); };
          make.type = 'button'; name.placeholder = 'New playlist'; name.setAttribute('aria-label', 'Name of the new playlist'); name.addEventListener('keydown', e => { if (e.key === 'Enter' && e.isTrusted) add(); }); make.addEventListener('click', e => { if (e.isTrusted) add(); });
          head.replaceChildren(name, make); rows.replaceChildren(...(lists?.length ? lists.map(listRow) : [el('p', '', lists ? 'No playlists yet. Type a name above.' : 'Refresh this page, then try again.')]));
          if (!lists?.length && !stay) name.focus();
        }
        rows.scrollTop = stay ? top : 0;
      };
      const hint = { lists: 'Paste links to add songs here', mine: 'Search, or paste links to download', find: 'Title, artist, lyrics, or links' }, input = el('input'); input.spellcheck = false;
      const fill = async stay => {
        const text = input.value.trim(), links = [...new Set(text.match(/https?:\/\/\S+/gi) ?? [])].slice(0, 20);
        if (links.length) {
          list = []; rows.replaceChildren(line('downloads', links.length === 1 ? 'Download this link' : 'Download these ' + links.length + ' links', '', async () => {
            const into = tab === 'lists' ? inside : null; let n = 0, bad = '', watch = 0;
            for (const [i, url] of links.entries()) { rows.replaceChildren(el('p', '', 'Downloading\u2026' + (links.length > 1 ? ' ' + (i + 1) + ' of ' + links.length : ''))); const a = await ask('link', { url, list: into }); if (a?.track) { await ask('play', { track: a.track, queue: [a.track] }); watch++; } a?.ok ? n += a.n : bad = a?.no ?? 'The download did not work.'; }
            if (panel?.box !== pane) return;
            if (into && tab === 'lists') { input.value = ''; fill(); } else if (n) pick('mine'); else rows.replaceChildren();
            n -= watch; note((watch ? 'Playing on YouTube. To keep a YouTube link, paste it inside a playlist. ' : '') + (n > 0 ? n + (n === 1 ? ' song' : ' songs') + (into ? ' added to this playlist. ' : ' downloaded: in My music and in Downloads/Sakura Music. ') : '') + bad);
          })); return;
        }
        if (tab === 'lists') return fillLists(stay);
        const mine = ++turn; let r;
        if (tab === 'mine') { r = await ask('list'); if (text && r?.rows) r.rows = r.rows.filter(t => (t.name + ' ' + t.artist).toLowerCase().includes(text.toLowerCase())); }
        else if (text) { rows.replaceChildren(el('p', '', 'Searching\u2026')); r = await ask('find', { text, kind }); }
        else r = { rows: [] };
        if (mine !== turn) return; list = r?.rows ?? [];
        const empty = r?.no ?? (!r?.rows ? 'Refresh this page, then try again.' : text ? 'Nothing found.' : tab === 'mine' ? 'No music yet. Download some in Find, or add files from your PC.' : kind === 'song' ? 'Type a title, an artist, or a few words of the lyrics.' : 'Type a style: lofi, piano, rain\u2026 Everything here is free to download.');
        rows.replaceChildren(...(list.length ? list.map(row) : [el('p', '', empty)]));
        if (tab === 'find' && kind === 'song' && text) {
          const ends = [line('tube', 'Search it on YouTube', '', () => youtube(text)), line('music', 'Search it on Spotify', '', () => spotify(text))]; rows.append(...ends);
          let page = 0; const next = line('add', 'More songs', '', async () => {
            if (next.disabled) return; next.disabled = true; next.style.opacity = .5; const m = await ask('find', { text, kind, page: ++page }); if (mine !== turn) return; next.disabled = false; next.style.opacity = '';
            const have = new Set(list.map(t => t.id)), fresh = (m?.rows ?? []).filter(t => !have.has(t.id)); list.push(...fresh); next.before(...fresh.map(row)); if (m?.no) page--, note(m.no); else if (!m?.more) next.remove();
          });
          if (r?.more) ends[0].before(next);
        } rows.scrollTop = 0;
      };
      const tabs = el('div', 'tabs'), kinds = el('div', 'tabs'), toggles = (box, names, get, set) => { box.replaceChildren(...names.map(([id, text]) => { const b = el('button', '', text); b.type = 'button'; b.setAttribute('aria-pressed', get() === id); b.addEventListener('click', e => { if (e.isTrusted) set(id); }); return b; })); };
      const pick = id => { tab = id; note(); input.value = ''; input.placeholder = hint[tab]; input.setAttribute('aria-label', input.placeholder); inside = null; kinds.style.display = tab === 'find' ? '' : 'none'; head.style.display = tab === 'lists' ? '' : 'none'; input.style.display = tab === 'lists' ? 'none' : ''; toggles(tabs, [['mine', 'My music'], ['lists', 'Playlists'], ['find', 'Find']], () => tab, pick); fill(); if (tab !== 'lists') input.focus(); };
      const KINDS = [['song', 'All songs'], ['music', 'Free to keep'], ['sound', 'Sounds']];
      const pickKind = id => { kind = id; toggles(kinds, KINDS, () => kind, pickKind); fill(); }; kind = 'song'; toggles(kinds, KINDS, () => kind, pickKind);
      input.addEventListener('paste', e => { const t = e.clipboardData?.getData('text') ?? ''; if (!/\n/.test(t.trim())) return; e.preventDefault(); input.value = t.trim().split(/\s+/).join(' '); fill(); });      // several links, one per line
      input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(fill, tab === 'find' ? 700 : 120); });
      for (const k of ['keydown', 'keypress', 'keyup']) pane.addEventListener(k, e => { if (e.key !== 'Escape') e.stopPropagation(); });
      const files = el('input'); files.type = 'file'; files.accept = 'audio/*'; files.multiple = true; files.style.display = 'none';
      files.addEventListener('change', async () => {
        let n = 0, bad = '';
        for (const f of files.files) {
          if (f.size > 40e6) { bad = f.name + ' is too big (40 MB at most).'; continue; }
          note('Adding ' + f.name + '\u2026'); const data = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => ok(''); r.readAsDataURL(f); });
          const a = await ask('add', { name: f.name, data }); a?.ok ? n++ : bad = a?.no ?? f.name + ' could not be added.';
        }
        files.value = ''; pick('mine'); note(bad || n + (n === 1 ? ' song added.' : ' songs added.'));
      });
      pane.append(card, tabs, kinds, head, input, files); panel.find = input; panel.files = files; pick('mine'); look(); panel.clock = setInterval(look, 1000);
    } else if (what === 'settings') {
      panel.fill = () => {
        const flip = (name, text, key) => { const b = line(name, text, '', () => save({ [key]: !state[key] })); b.setAttribute('aria-pressed', state[key]); b.append(el('em', '', state[key] ? 'on' : 'off')); return b; };
        const go = (name, text, page) => line(name, text, '', () => visit(page));
        rows.replaceChildren(el('h4', '', 'Side bar'), flip('shield', 'Ad blocker', 'adblock'), flip('sound', 'Typing sound', 'sound'), ...(HOME ? [] : [flip('pin', 'Always show the bar', 'pinned')]),
          el('h4', '', 'Firefox'), flip('look', 'Pink colours', 'colors'), go('key', 'Passwords', 'passwords'), go('add', 'Extensions', 'extensions'), go('settings', 'Appearance', 'look'), go('shield', 'Privacy and security', 'privacy'), go('trash', 'Clear browsing data', 'clear'));
      };
    } else {
      const find = el('input'); find.placeholder = 'Search ' + title.toLowerCase(); find.setAttribute('aria-label', find.placeholder); find.spellcheck = false;
      let turn = 0, timer;
      const fill = async () => {
        const mine = ++turn, r = await send({ do: 'list', what, text: find.value.trim() });
        if (mine !== turn) return;
        const out = []; let last;
        for (const it of r?.rows ?? []) {
          const group = it.group ?? (it.at ? day(it.at) : '');
          if (group && group !== last) out.push(el('h4', '', last = group));
          out.push(line(what, it.name, it.note, () => { if (it.id === undefined) { shut(); send({ do: 'open', url: it.url }); } else if (!it.gone) send({ do: 'show', id: it.id }); }, it.gone ? 'gone' : ''));
        }
        rows.replaceChildren(...(out.length ? out : [el('p', '', !r?.rows ? 'Refresh this page, then try again.' : find.value ? 'Nothing found.' : 'Nothing here yet.')])); rows.scrollTop = 0;
      };
      find.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(fill, 150); });
      for (const k of ['keydown', 'keypress', 'keyup']) find.addEventListener(k, e => { if (e.key !== 'Escape') e.stopPropagation(); });   // page shortcuts stay quiet
      pane.append(find); panel.find = find; fill();
    }
    const all = el('button', 'all', what === 'music' ? '+ Add music from my PC' : what === 'settings' ? 'All Firefox settings' : 'Open full ' + title.toLowerCase()); all.type = 'button';
    if (what === 'music') all.addEventListener('click', e => { if (e.isTrusted) panel?.files.click(); });
    else all.addEventListener('click', e => { if (e.isTrusted) visit(what); });
    pane.append(rows, all); panel.fill();
    root.append(pane); root.querySelector('nav').classList.add('open'); root.querySelector('.tip')?.classList.remove('show'); panel.find?.focus();
  };
  addEventListener('pointerdown', e => { if (panel && e.isTrusted && !e.composedPath().includes(box)) shut(); }, true);
  addEventListener('keydown', e => { if (panel && e.key === 'Escape') { e.stopPropagation(); shut(); } }, true);
  // Firefox keeps its own pages closed to add-ons: the address is copied, the rest is two keys.
  const visit = async page => {
    const r = await send({ do: 'page', page }), pane = panel?.box; if (!pane) return;
    pane.querySelector('.how')?.remove();
    const how = el('p', 'how', r?.copied ? 'Address copied. Now press Ctrl+L, Ctrl+V, then Enter. (Firefox does not let add-ons open its own pages.)' : 'Refresh this page, then try again.');
    how.setAttribute('role', 'status'); pane.lastElementChild.before(how);
  };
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
  const openApp = (url, full, go) => {
    // Firefox opens its side bar only from a click on one of the add-on's own pages.
    const opening = !full && !!chrome.sidebarAction && !!state.panel?.some(h => new URL(url).hostname.replace(/^www\./, '') === h); if (opening) chrome.sidebarAction.open().catch(() => {});
    send({ do: 'app', url, full, opening, go });
  };
  const draw = () => {
    if (!state.rail || !live) { shut(); box?.remove(); box = null; push(); return; }
    if (!box) { box = el('sakura-rail'); root = box.attachShadow({ mode: 'closed' }); }
    const style = el('style'); style.textContent = CSS;
    const nav = el('nav', HOME || state.pinned || panel ? 'open' : ''); nav.setAttribute('aria-label', 'Sakura side bar');
    const apps = el('div', 'apps'), low = el('div', 'low');
    state.apps.forEach((a, i) => {
      const b = button(a.name, a.name + '  (right-click: remove)', e => {
        openApp(a.url, e.ctrlKey);
      });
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
      button('music', 'Music', () => toggle('music', 'Music'), 'music' + (state.now?.playing ? ' on' : '')),
      button('rest', 'Free memory: sleep tabs unused for 10 min', async () => { const r = await send({ do: 'rest' }); say((r?.n ?? 0) + ' tabs put to sleep'); }),
      button('history', 'History', () => toggle('history', 'History')), button('bookmarks', 'Bookmarks', () => toggle('bookmarks', 'Bookmarks')),
      button('downloads', 'Downloads', () => toggle('downloads', 'Downloads')), button('settings', 'Settings', () => toggle('settings', 'Settings')));
    if (!HOME) low.append(button('pin', state.pinned ? 'Unpin: hide until hover' : 'Pin: always show', () => save({ pinned: !state.pinned }), state.pinned ? 'on' : ''));
    nav.append(apps, low); root.replaceChildren(style, nav, el('div', 'tip')); if (panel) { if (panel.what === 'settings') panel.fill(); root.append(panel.box); }
    if (!box.isConnected) document.documentElement.append(box);
    push();
  };
  const load = async () => {
    let s = await store.get(null).catch(() => ({}));
    if (!s.apps) s = await send({ do: 'state' });      // first run, before the choices are saved
    if (s?.apps) { if (chrome.sidebarAction) s.panel = (await send({ do: 'state' }))?.panel; state = s; draw(); }
  };
  send({ do: 'where' }).then(w => { if (w?.popup) live = false; else { load(); chrome.storage.onChanged.addListener(c => { if (['adblock', 'allow', 'apps', 'pinned', 'rail', 'sound', 'colors'].some(k => c[k])) load();
    if (c.now && state) { state.now = c.now.newValue; root?.querySelector('button.music')?.classList.toggle('on', !!state.now?.playing); } }); } });
})();
