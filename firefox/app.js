// The panel on the side of the browser: one frame per app, kept open so chats and music go on when you switch.
(async () => {
  const $ = id => document.getElementById(id), frames = new Map(), host = url => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : ''; } catch { return ''; } };
  let apps = [], now = '';
  // No "allow-top-navigation": an app can never replace this panel with another page.
  const SAFE = 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-storage-access-by-user-activation allow-presentation';
  // These two need a wide page: they are shown smaller until the panel is wide enough.
  const WIDE = { 'web.whatsapp.com': 680, 'discord.com': 560 };
  const fit = () => { for (const [url, f] of frames) { const z = Math.min(1, innerWidth / (WIDE[host(url)] ?? 1)); f.style.cssText = z < 1 ? `width:${100 / z}%;height:${100 / z}%;transform:scale(${z});transform-origin:0 0` : ''; } };
  addEventListener('resize', fit);
  const draw = () => {
    $('apps').replaceChildren(...apps.map(a => { const b = document.createElement('button'); b.type = 'button'; b.textContent = a.name; b.setAttribute('aria-pressed', a.url === now); b.addEventListener('click', () => show(a.url)); return b; }));
    $('apps').querySelector('[aria-pressed=true]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  };
  const show = async (url, go) => {
    if (go && host(go) !== host(url)) go = '';
    if (go && !apps.some(a => a.url === url)) { const same = apps.find(a => host(a.url) === host(url)); if (same) url = same.url; else apps.push({ name: 'YouTube', url }); }
    if (!apps.some(a => a.url === url) || !host(url)) return;
    now = url; draw();
    if (!frames.has(url)) {
      await chrome.runtime.sendMessage({ do: 'frames' });      // the rule for this panel must be in place before the page loads
      const f = document.createElement('iframe'); f.setAttribute('sandbox', SAFE); f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-read; clipboard-write'; f.title = apps.find(a => a.url === url).name; f.src = go || url;
      frames.set(url, f); fit(); $('frames').append(f);
    }
    else if (go) frames.get(url).src = go;
    for (const [u, f] of frames) f.hidden = u !== now;
  };
  const load = async () => { const got = await chrome.runtime.sendMessage({ do: 'state' }); apps = (got.apps ?? []).filter(a => got.panel.includes(host(a.url))); for (const [u, f] of frames) if (!apps.some(a => a.url === u)) { f.remove(); frames.delete(u); } draw(); };
  $('reload').addEventListener('click', () => { const f = frames.get(now); if (f) f.src = now; });
  for (const id of ['tab', 'sign']) $(id).addEventListener('click', () => now && chrome.tabs.create({ url: now }));
  const { hint = true } = await chrome.storage.local.get('hint'); $('help').hidden = !hint;
  $('ok').addEventListener('click', () => { $('help').hidden = true; chrome.storage.local.set({ hint: false }); });
  await load();
  const want = async () => (await chrome.storage.session.get('app')).app;
  const first = await want(); show(first?.url ?? apps[0]?.url, first?.go);
  chrome.storage.onChanged.addListener(async (c, area) => { if (area === 'session' && c.app?.newValue) show(c.app.newValue.url, c.app.newValue.go); if (area === 'local' && c.apps) load(); });
})();
