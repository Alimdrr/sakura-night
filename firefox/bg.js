// Ad blocker switch, and what the side bar cannot do from inside a page.
const DEFAULTS = { adblock: true, colors: true, sound: true, rail: true, pinned: false, allow: [], apps: [
  { name: 'WhatsApp', url: 'https://web.whatsapp.com/' }, { name: 'Discord', url: 'https://discord.com/app' },
  { name: 'Spotify', url: 'https://open.spotify.com/' }, { name: 'YouTube', url: 'https://www.youtube.com/' },
  { name: 'Twitch', url: 'https://www.twitch.tv/' }, { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Claude', url: 'https://claude.ai/' }, { name: 'Gmail', url: 'https://mail.google.com/' } ] };
// Firefox never lets an add-on open its own pages, so their address is copied instead.
const PAGES = { history: 'about:firefoxview#history', bookmarks: 'chrome://browser/content/places/places.xhtml', downloads: 'about:downloads', extensions: 'about:addons', settings: 'about:preferences',
  passwords: 'about:logins', clear: 'about:preferences#privacy', look: 'about:preferences#general', privacy: 'about:preferences#privacy' };
const REST = 10 * 60 * 1000;                 // tabs used in the last 10 minutes are never put to sleep
const host = url => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.hostname.replace(/^www\./, '') : ''; } catch { return ''; } };

// One change at a time, so quick clicks cannot leave the blocker half switched.
let queue = Promise.resolve();
const applyAds = () => (queue = queue.catch(() => {}).then(async () => {
  const { adblock, allow } = await chrome.storage.local.get(DEFAULTS);
  // The big list stays loaded (switching it takes seconds). Off = one stronger rule that lets everything through.
  const addRules = [];
  if (!adblock) addRules.push({ id: 1, priority: 100, action: { type: 'allow' }, condition: {} });
  if (allow.length) addRules.push({ id: 2, priority: 100, action: { type: 'allowAllRequests' }, condition: { requestDomains: allow, resourceTypes: ['main_frame'] } });
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: [1, 2], addRules });
  if (!adblock) for (const t of await chrome.tabs.query({})) chrome.action.setBadgeText({ tabId: t.id, text: null }).catch(() => {});
  await chrome.action.setBadgeBackgroundColor({ color: '#b0447a' });
  await chrome.action.setTitle({ title: adblock ? 'Sakura: ad blocker on' : 'Sakura: ad blocker off' });
}));
chrome.runtime.onInstalled.addListener(async () => { await chrome.storage.local.set(await chrome.storage.local.get(DEFAULTS)); await applyAds(); });
chrome.runtime.onStartup.addListener(applyAds);
chrome.storage.onChanged.addListener(c => { if (c.adblock || c.allow) applyAds(); });

const size = n => n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : n < 1e9 ? (n / 1e6).toFixed(1) + ' MB' : (n / 1e9).toFixed(1) + ' GB';
// A small window over the page, right beside the side bar. One per app, so music keeps playing.
async function little(key, url, width, tab) {
  const { small = {} } = await chrome.storage.session.get('small');
  const win = tab ? await chrome.windows.get(tab.windowId) : await chrome.windows.getLastFocused();
  const inW = tab?.width || win.width, inH = tab?.height || win.height, edge = Math.max(0, Math.round((win.width - inW) / 2));
  const place = { left: win.left + edge + 56, top: win.top + win.height - inH - edge + 6, width: Math.min(width, inW - 70), height: Math.min(820, inH - 12) };
  if (small[key] && await chrome.windows.update(small[key], { state: 'normal', focused: true }).catch(() => null)) { await chrome.windows.update(small[key], place); return; }
  const made = await chrome.windows.create({ url, type: 'popup', focused: true, ...place });
  await chrome.windows.update(made.id, place).catch(() => {});   // the browser may open it at the size of the last window
  await chrome.storage.session.set({ small: { ...small, [key]: made.id } });
}

// ---- music: songs are kept on this PC (IndexedDB); the player itself is player.js
const songs = (mode, fn) => new Promise((ok, no) => {
  const o = indexedDB.open('sakura-music', 1);
  o.onupgradeneeded = () => o.result.createObjectStore('songs', { keyPath: 'id' }); o.onerror = () => no(o.error);
  o.onsuccess = () => { const t = o.result.transaction('songs', mode), r = fn(t.objectStore('songs')); t.oncomplete = () => { o.result.close(); ok(r.result); }; t.onerror = t.onabort = () => { o.result.close(); no(t.error); }; };
});
let opening;
const player = async m => {
  if (globalThis.sakuraPlayer) return globalThis.sakuraPlayer(m);
  if (!(await chrome.offscreen.hasDocument())) {
    if (m.op !== 'play') return { loaded: false, playing: false };      // Chrome closes the hidden page when nothing plays for a while
    await (opening ??= chrome.offscreen.createDocument({ url: 'player.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Plays your music while you browse' }).finally(() => { opening = null; }));
  }
  return chrome.runtime.sendMessage({ to: 'player', ...m });
};
const NOW = { track: null, queue: [], playing: false, at: 0, volume: .8, loop: 'all' };
const getNow = async () => ({ ...NOW, ...(await chrome.storage.local.get('now')).now });
const setNow = async more => { const now = { ...await getNow(), ...more }; await chrome.storage.local.set({ now }); return now; };
const light = ({ id, name, artist, url, page, licence, length, saved }) => ({ id: String(id), name: String(name).slice(0, 160), artist: String(artist ?? '').slice(0, 100), url, page, licence, length, saved: !!saved });
const start = async (track, queue, at = 0) => {
  const n = await setNow({ track, at, playing: true, ...(queue && { queue }) }), r = await player({ op: 'play', track, at, volume: n.volume });
  if (r?.error || !r?.playing) { await setNow({ playing: false }); return { no: 'This one could not be played.' }; }
  return {};
};
const step = async (by, ended) => {
  const n = await getNow(); if (!n.track) return {};
  if (ended && n.loop === 'one') return start(n.track);
  const i = n.queue.findIndex(t => t.id === n.track.id) + by, last = n.queue.length;
  if (!last || (ended && n.loop === 'off' && i >= last)) { await setNow({ playing: false, at: 0 }); return {}; }
  return start(n.queue[(i + last) % last]);
};
const keep = async (track, blob) => { await songs('readwrite', s => s.put({ ...track, saved: true, size: blob.size, added: Date.now(), blob })); return { ok: true }; };
const MAX = 80e6, safe = t => t.replace(/[\\/:*?"<>|~\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 90) || 'song';
const fetchSong = async url => {
  const r = await fetch(url, { credentials: 'omit' }), type = r.headers.get('content-type') ?? '';
  if (!r.ok) return { no: 'The site did not give the file.' };
  if (!/^audio\/|^video\/ogg|^application\/(ogg|octet-stream)/.test(type) || (/octet/.test(type) && !/\.(mp3|m4a|ogg|opus|wav|flac|aac)($|\?)/i.test(url))) return { no: 'This link is not a sound file (mp3, m4a, ogg, wav, flac).' };
  if (+r.headers.get('content-length') > MAX) return { no: 'This file is too big (80 MB at most).' };
  const blob = await r.blob(); return blob.size > MAX ? { no: 'This file is too big (80 MB at most).' } : { blob: /^audio/.test(blob.type) ? blob : new Blob([blob], { type: 'audio/mpeg' }) };
};
const music = {
  async now() { const n = await getNow(), p = await player({ op: 'now' }); return { ...n, queue: undefined, ...(p?.loaded ? { at: p.at, length: p.length || n.track?.length, playing: p.playing } : { playing: false, length: n.track?.length }) }; },
  async list() { return { rows: (await songs('readonly', s => s.getAll())).sort((a, b) => b.added - a.added).map(s => ({ ...light(s), size: s.size })) }; },
  // Free-to-use music and sounds from Openverse. Only the words typed here are sent.
  async find({ text, kind }) {
    const r = await fetch('https://api.openverse.org/v1/audio/?' + new URLSearchParams({ q: String(text).slice(0, 100), page_size: 20, ...(kind === 'sound' ? { source: 'freesound' } : { category: 'music' }) }), { credentials: 'omit' });
    if (!r.ok) return { no: r.status === 429 ? 'Too many searches. Wait a minute, then try again.' : 'The music search is not answering.' };
    const have = new Set((await songs('readonly', s => s.getAllKeys())));
    return { rows: (await r.json()).results.filter(a => /^https:/.test(a.url)).map(a => light({ id: a.id, name: a.title || 'Untitled', artist: a.creator, url: a.url, page: a.foreign_landing_url, licence: /^(cc0|pdm)$/.test(a.license) ? 'free' : 'CC ' + a.license.toUpperCase(), length: a.duration / 1000, saved: have.has(a.id) })) };
  },
  play: ({ track, queue }) => start(light(track), queue.slice(0, 300).map(light)),
  async toggle() {
    const n = await getNow(), p = await player({ op: 'now' }); if (!n.track) return {};
    if (p?.loaded && p.playing) { const r = await player({ op: 'pause' }); await setNow({ playing: false, at: r.at }); return {}; }
    if (p?.loaded) { await player({ op: 'resume' }); await setNow({ playing: true }); return {}; }
    return start(n.track, null, n.at);
  },
  next: () => step(1), prev: () => step(-1), ended: () => step(1, true),
  async tick() { const p = await player({ op: 'now' }); if (p?.playing) await setNow({ at: p.at }); return {}; },
  async seek({ at }) { if (!Number.isFinite(at)) return {}; await player({ op: 'seek', at }); await setNow({ at }); return {}; },
  async volume({ volume }) { if (!(volume >= 0 && volume <= 1)) return {}; await player({ op: 'volume', volume }); await setNow({ volume }); return {}; },
  loop: async () => ({ loop: (await setNow({ loop: { all: 'one', one: 'off', off: 'all' }[(await getNow()).loop] })).loop }),
  // Download: kept in the player and as a file in Downloads/Sakura Music.
  async save({ track }) {
    const t = light(track), got = await fetchSong(t.url); if (got.no) return got;
    await keep(t, got.blob);
    const end = { 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a' }[got.blob.type.split(';')[0]] ?? 'mp3';
    await chrome.downloads.download({ url: t.url, filename: `Sakura Music/${safe(t.name + (t.artist ? ' - ' + t.artist : ''))}.${end}` }).catch(() => {});
    return { ok: true };
  },
  async link({ url }) {
    const site = host(url); if (!site) return { no: 'This is not a web link.' };
    if (/(^|\.)(youtube\.com|youtu\.be|spotify\.com|soundcloud\.com|deezer\.com|tiktok\.com)$/.test(site)) return { no: 'This site does not allow downloads. Open the song there, or search for a free one here.' };
    return music.save({ track: { id: url, url, name: safe(decodeURIComponent(new URL(url).pathname.split('/').pop()).replace(/\.\w+$/, '')), artist: site, page: url, licence: '' } });
  },
  async add({ name, data }) {
    const blob = await fetch(data).then(r => r.blob());
    return /^data:(audio|video)\//.test(data) ? keep({ id: crypto.randomUUID(), name: safe(String(name).replace(/\.\w+$/, '')), artist: '', licence: '' }, blob) : { no: 'This is not a sound file.' };
  },
  async remove({ id }) {
    const n = await getNow(); await songs('readwrite', s => s.delete(id));
    const queue = n.queue.filter(t => t.id !== id); if (n.track?.id === id) { await player({ op: 'pause' }); await setNow({ track: null, playing: false, queue }); } else await setNow({ queue });
    return {};
  },
};
globalThis.sakuraMusic = async m => {
  if (!Object.hasOwn(music, m?.op)) return {};
  const beat = setInterval(() => chrome.storage.local.set({ beat: Date.now() }), 10000);      // a long download: the browser stops a quiet background page after 30 s
  try { return await music[m.op](m); } finally { clearInterval(beat); }
};
chrome.runtime.onStartup.addListener(() => setNow({ playing: false }));

const doing = {
  music: m => globalThis.sakuraMusic(m),
  state: () => chrome.storage.local.get(DEFAULTS),
  // Chat and music open in a small window next to the side bar; a second click brings it back. Ctrl+click: normal tab.
  app: ({ url, full }, tab) => host(url) && (full ? chrome.tabs.create({ url }) : little(host(url), url, 460, tab)),
  page: async ({ page }) => { if (!Object.hasOwn(PAGES, page)) return; await navigator.clipboard.writeText(PAGES[page]); return { copied: PAGES[page] }; },
  open: ({ url }) => host(url) && chrome.tabs.create({ url }),
  // Short lists for the panel beside the bar. They are read when the panel is opened and kept nowhere.
  async list({ what, text }) {
    const find = String(text ?? '').slice(0, 100).toLowerCase();
    if (what === 'history') {
      const rows = await chrome.history.search({ text: find, maxResults: 80, startTime: find ? 0 : Date.now() - 7 * 864e5 });
      return { rows: rows.filter(r => host(r.url)).map(r => ({ name: r.title || r.url, url: r.url, note: host(r.url), at: r.lastVisitTime })) };
    }
    if (what === 'bookmarks') {
      const rows = [];
      (function walk(list, folder) {
        for (const b of list) {
          if (b.children) walk(b.children, b.title || folder);
          else if (host(b.url) && (b.title + ' ' + b.url).toLowerCase().includes(find)) rows.push({ name: b.title || b.url, url: b.url, note: host(b.url), group: folder });
        }
      })(await chrome.bookmarks.getTree(), '');
      return { rows: rows.slice(0, 300) };
    }
    if (what === 'downloads') {
      const rows = await chrome.downloads.search({ orderBy: ['-startTime'], limit: 60, ...(find && { query: [find] }) });
      return { rows: rows.filter(d => d.filename).map(d => ({ id: d.id, name: d.filename.split(/[\\/]/).pop(), at: Date.parse(d.startTime), gone: !d.exists || d.state === 'interrupted',
        note: d.state === 'in_progress' ? 'downloading' : d.state === 'interrupted' ? 'stopped' : !d.exists ? 'deleted' : size(d.fileSize) })) };
    }
    return { rows: [] };
  },
  show: ({ id }) => Number.isInteger(id) && chrome.downloads.show(id),
  async rest() {
    const tabs = await chrome.tabs.query({ active: false, pinned: false, discarded: false, audible: false });
    const idle = tabs.filter(t => host(t.url) && Date.now() - (t.lastAccessed ?? Date.now()) > REST);
    let n = 0;
    for (const t of idle) n += await chrome.tabs.discard(t.id).then(() => 1, () => 0);
    return { n };
  },
  async where(_, tab) { return { popup: tab ? (await chrome.windows.get(tab.windowId)).type === 'popup' : false }; },
};
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const run = Object.hasOwn(doing, m?.do) && doing[m.do];
  if (!run) return;
  Promise.resolve(run(m, sender.tab)).then(r => reply(r ?? {}), () => reply({ error: true }));
  return true;
});

// How many requests were blocked on each tab, shown on the button. Only the number is looked at.
let adding = Promise.resolve();
chrome.webRequest.onErrorOccurred.addListener(d => {
  if (d.tabId < 0 || d.error !== 'NS_ERROR_ABORT') return;             // what Firefox reports for a blocked request; a page that was left says NS_BINDING_ABORTED
  adding = adding.then(async () => {
    const { adblock } = await chrome.storage.local.get(DEFAULTS), tabId = d.tabId;
    if (adblock) await chrome.action.setBadgeText({ tabId, text: String(+(await chrome.action.getBadgeText({ tabId })) + 1) });   // Firefox empties it when the tab goes to another page
  }).catch(() => {});
}, { urls: ['http://*/*', 'https://*/*'] });

// Pink Firefox: the same colours as the Chrome theme. Switch in the add-on's menu.
const LOOK = {"images": {"theme_frame": "images/frame.png"}, "colors": {"frame": [18, 7, 26], "frame_inactive": [12, 5, 18], "toolbar": [28, 10, 36], "bookmark_text": [255, 206, 228], "icons": [255, 170, 212], "icons_attention": [255, 140, 192], "tab_background_text": [214, 160, 190], "tab_text": [255, 224, 238], "tab_selected": [28, 10, 36], "tab_line": [255, 140, 192], "tab_loading": [255, 140, 192], "toolbar_field": [14, 5, 20], "toolbar_field_text": [255, 226, 240], "toolbar_field_border": [90, 40, 74], "toolbar_field_focus": [14, 5, 20], "toolbar_field_text_focus": [255, 226, 240], "toolbar_field_border_focus": [255, 140, 192], "toolbar_field_highlight": [176, 68, 122], "toolbar_field_highlight_text": [255, 255, 255], "toolbar_top_separator": [18, 7, 26], "toolbar_bottom_separator": [70, 28, 60], "popup": [20, 8, 28], "popup_text": [255, 224, 238], "popup_border": [140, 66, 108], "popup_highlight": [176, 68, 122], "popup_highlight_text": [255, 255, 255], "sidebar": [20, 8, 28], "sidebar_text": [255, 224, 238], "sidebar_border": [90, 40, 74], "sidebar_highlight": [176, 68, 122], "sidebar_highlight_text": [255, 255, 255], "ntp_background": [3, 4, 11], "ntp_text": [255, 214, 234], "button_background_hover": [78, 30, 66], "button_background_active": [104, 42, 86]}, "properties": {"color_scheme": "dark", "content_color_scheme": "auto"}};
const applyColors = async () => { const { colors } = await chrome.storage.local.get(DEFAULTS); return colors ? chrome.theme.update(LOOK) : chrome.theme.reset(); };
chrome.runtime.onInstalled.addListener(applyColors);
chrome.runtime.onStartup.addListener(applyColors);
chrome.storage.onChanged.addListener(c => { if (c.colors) applyColors(); });

// Firefox has no icon service for add-ons. The new tab lists the sites it shows (`want`); when one of them is opened, its icon is kept on this PC.
chrome.tabs.onUpdated.addListener(async (id, change, tab) => {
  const icon = change.favIconUrl, site = host(tab.url);
  if (!site || tab.incognito || !/^data:image\//.test(icon ?? '') || icon.length > 60000) return;
  const { want = [], icons = {} } = await chrome.storage.local.get(['want', 'icons']);
  if (want.includes(site) && icons[site] !== icon) chrome.storage.local.set({ icons: { ...icons, [site]: icon } });
}, { properties: ['favIconUrl'] });
