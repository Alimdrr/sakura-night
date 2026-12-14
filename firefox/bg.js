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

// ---- apps in the side panel. These sites refuse to be shown inside another page; that is lifted for this panel and these sites only:
// tab -1 = not in any tab, so normal tabs keep the sites' full protection. Every other site you add, and Gmail (Google blocks its sign-in in a panel), opens in a small window.
const PANEL = ['web.whatsapp.com', 'discord.com', 'open.spotify.com', 'youtube.com', 'twitch.tv', 'chatgpt.com', 'claude.ai'];
const FRAMES = 11;
const openFrames = async () => {
  const sites = PANEL;
  const off = ['x-frame-options', 'content-security-policy'].map(header => ({ header, operation: 'remove' }));
  const here = { initiatorDomains: [location.hostname, ...sites], resourceTypes: ['sub_frame'], tabIds: [-1] };
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [FRAMES, FRAMES + 1], addRules: sites.length ? [
    { id: FRAMES, priority: 1, action: { type: 'modifyHeaders', responseHeaders: off }, condition: { requestDomains: sites, ...here } },
    // WhatsApp's server looks at this header instead and answers "something went wrong" to a frame.
    { id: FRAMES + 1, priority: 1, action: { type: 'modifyHeaders', requestHeaders: [{ header: 'sec-fetch-dest', operation: 'set', value: 'document' }], responseHeaders: off }, condition: { requestDomains: ['web.whatsapp.com'], ...here } },
  ] : [] });
};
// Must start at once: the browser only opens the panel right after a click.
const beside = async (url, tab, opening, go) => {
  // Firefox: only our own pages may open the side bar (they say so with `opening`); elsewhere it must be open already.
  if (!chrome.sidePanel && !opening && !(await chrome.sidebarAction.isOpen({ windowId: tab.windowId }))) throw new Error('closed');
  const opened = chrome.sidePanel?.open({ windowId: tab.windowId });
  await chrome.storage.session.set({ app: { url, go, at: Date.now() } });
  await opened;
};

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
const NOW = { track: null, queue: [], playing: false, at: 0, volume: .8, loop: 'all', mix: false, plain: [] };      // mix: shuffled; plain: the songs in their own order
const shuffled = list => { const q = [...list]; for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; } return q; };
const mixed = (track, list) => [...list.filter(t => t.id === track.id).slice(0, 1), ...shuffled(list.filter(t => t.id !== track.id))];
const getNow = async () => ({ ...NOW, ...(await chrome.storage.local.get('now')).now });
const setNow = async more => { const now = { ...await getNow(), ...more }; await chrome.storage.local.set({ now }); return now; };
const light = ({ id, name, artist, url, page, licence, length, saved, art, preview, video }) => ({ ...(/^[\w-]{11}$/.test(video) && { video }), ...(/^data:image\//.test(art) && art.length < 16000 && { art }), ...(preview && { preview: true }), id: String(id), name: String(name).slice(0, 160), artist: String(artist ?? '').slice(0, 100), url, page, licence, length, saved: !!saved });
// Songs from "All songs" are played in full by YouTube itself, in a pinned tab that stays in the background; tube.js there passes on the buttons of the pink player.
let tube = null;      // { port, status, at, length, playing, title, id, want, chosen }
const YT = 'https://www.youtube.com/';
const goOf = t => t.video ? YT + 'watch?v=' + t.video : YT + 'results?search_query=' + encodeURIComponent((t.name + ' ' + t.artist).trim());
// The browser loads no video in a tab that has not played yet: show it until it starts (about a second, first song only), then your page comes back.
// Three tries a song, and only while you are in the browser: in a window behind another one nothing loads, so that waits until you are back.
let waking = false, tries = {};
const wake = async ({ id, windowId }, song) => {
  if (waking) return; waking = true;
  try {
    if (tries.song !== song) tries = { song, n: 0 };
    if (tries.n > 2 || !(await chrome.windows.get(windowId)).focused) return;
    tries.n++;
    const [here] = await chrome.tabs.query({ active: true, windowId }); if (!here || here.id === id) return;
    await chrome.tabs.update(id, { active: true });
    for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 150)); const [a] = await chrome.scripting.executeScript({ target: { tabId: id }, func: () => { const v = document.querySelector('#movie_player video'); return v?.readyState > 1 ? v.paused ? 1 : 2 : 0; } }).catch(() => []); if (a?.result === 2 || (a?.result === 1 && i > 12)) break; }
    if ((await chrome.tabs.query({ active: true, windowId }))[0]?.id === id) await chrome.tabs.update(here.id, { active: true });      // unless you went elsewhere meanwhile
  } finally { setTimeout(() => { waking = false; }, 3000); }
};
const push = m => { try { tube?.port?.postMessage(m); return !!tube?.port; } catch { return false; } };
chrome.runtime.onConnect.addListener(async port => {
  if (port.name !== 'tube' || port.sender.id !== chrome.runtime.id) return;
  tube = { ...tube, port, status: 'search' };
  port.onDisconnect.addListener(() => { if (tube?.port === port) tube = { ...tube, port: null, status: 'closed', playing: false }; });
  port.onMessage.addListener(async m => {
    if (tube?.port !== port) return; tube.heard = Date.now();
    const n = await getNow(); if (!n.track?.preview) { if (m.playing && n.playing) push({ op: 'pause' }); return; }
    if (m.ended) { await step(1, true); return; }
    if (m.asleep) wake(port.sender.tab, n.since);
    const fresh = m.id && m.id !== tube.id; Object.assign(tube, m);
    if (fresh) push({ op: 'volume', volume: n.volume });
    if (tube.resume && m.status === 'ok' && m.playing && m.length) { push({ op: 'seek', at: tube.resume }); tube.resume = 0; }
    if (m.status === 'ok' && n.playing !== m.playing) await setNow({ playing: m.playing, at: m.at });
  });
  const n = await getNow(); if (n.track?.preview) port.postMessage({ op: 'want', want: { at: n.since, length: n.track.length } });
});
const tubeTab = async () => { const { tubeTab: id } = await chrome.storage.session.get('tubeTab'); return id && await chrome.tabs.get(id).then(() => id, () => 0); };
// The browser may freeze a quiet tab: when no answer comes, the page is loaded again, and after that a new tab is opened.
const guard = (since, go, left, after) => setTimeout(async () => {
  const n = await getNow(); if (n.since !== since || !n.track?.preview || (tube?.port && tube.status !== 'search')) return;
  const id = await tubeTab(); if (!id) return;      // you closed it
  if (left) await chrome.tabs.update(id, { url: go }).catch(() => {});
  else { await chrome.tabs.remove(id).catch(() => {}); await chrome.storage.session.set({ tubeTab: (await chrome.tabs.create({ url: go, pinned: true, active: false })).id }); return; }
  guard(since, go, left - 1, 20000);
}, after);
const startTube = async (track, queue, resume = 0) => {
  await player({ op: 'pause' }); const since = Date.now(), go = goOf(track); await setNow({ track, at: 0, playing: true, since, ...(queue && { queue }) });
  if (tube) Object.assign(tube, { status: tube.port ? 'search' : 'closed', at: 0, length: 0, playing: false, id: '' }); else tube = { port: null, status: 'closed' };
  tube.resume = resume;
  if (push({ op: 'go', go, want: { at: since, length: track.length } })) { guard(since, go, 1, 7000); return {}; }
  guard(since, go, 1, 20000);
  const id = await tubeTab();
  if (id) { await chrome.tabs.update(id, { url: go }); return {}; }
  await chrome.storage.session.set({ tubeTab: (await chrome.tabs.create({ url: go, pinned: true, active: false })).id });
  return {};
};
const start = async (track, queue, at = 0) => {
  if (track.preview) return startTube(track, queue);
  push({ op: 'pause' });
  const n = await setNow({ track, at, playing: true, ...(queue && { queue }) }), r = await player({ op: 'play', track, at, volume: n.volume });
  if (r?.error || !r?.playing) { await setNow({ playing: false }); return { no: 'This one could not be played.' }; }
  return {};
};
const step = async (by, ended) => {
  const n = await getNow(); if (!n.track) return {};
  if (ended && n.loop === 'one') return start(n.track);
  const i = n.queue.findIndex(t => t.id === n.track.id) + by, last = n.queue.length;
  if (!last || (ended && n.loop === 'off' && i >= last)) { await setNow({ playing: false, at: 0 }); return {}; }
  if (n.mix && i >= last && last > 1) {      // all played: a new order, not starting with the song that just ended
    const q = shuffled(n.plain.length ? n.plain : n.queue); if (q[0].id === n.track.id) q.push(q.shift());
    return start(q[0], q);
  }
  return start(n.queue[(i + last) % last]);
};
const keep = async (track, blob) => { await songs('readwrite', s => s.put({ ...track, saved: true, size: blob.size, added: Date.now(), blob })); return { ok: true }; };
// Playlists: [{ id, name, songs: [track] }]. One change at a time.
let editing = Promise.resolve();
const editLists = fn => (editing = editing.catch(() => {}).then(async () => { const { lists = [] } = await chrome.storage.local.get('lists'); const r = fn(lists); await chrome.storage.local.set({ lists }); return r ?? { ok: true }; }));
const MAX = 80e6, safe = t => t.replace(/[\\/:*?"<>|~\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 90) || 'song';
const fetchSong = async url => {
  const r = await fetch(url, { credentials: 'omit' }), type = r.headers.get('content-type') ?? '';
  if (!r.ok) return { no: 'The site did not give the file.' };
  if (!/^audio\/|^video\/ogg|^application\/(ogg|octet-stream)/.test(type) || (/octet/.test(type) && !/\.(mp3|m4a|ogg|opus|wav|flac|aac)($|\?)/i.test(url))) return { no: 'This link is not a sound file (mp3, m4a, ogg, wav, flac).' };
  if (+r.headers.get('content-length') > MAX) return { no: 'This file is too big (80 MB at most).' };
  const blob = await r.blob(); return blob.size > MAX ? { no: 'This file is too big (80 MB at most).' } : { blob: /^audio/.test(blob.type) ? blob : new Blob([blob], { type: 'audio/mpeg' }) };
};
// The songs behind a link: the file itself, or the sound files a page offers openly (20 at most).
const SOUND = /\.(mp3|m4a|ogg|oga|opus|wav|flac|aac)($|[?#])/i;
const nameOf = url => { try { return safe(decodeURIComponent(new URL(url).pathname.split('/').pop()).replace(/\.\w+$/, '').replace(/_/g, ' ')); } catch { return 'song'; } };
const inLink = async (url, site) => {
  const song = (file, name) => ({ id: file, url: file, name: name || nameOf(file), artist: site, page: url, licence: '' }), path = new URL(url).pathname;
  if (SOUND.test(path)) return [song(url)];
  const jam = site.endsWith('jamendo.com') && path.match(/\/track\/(\d+)(?:\/([\w-]+))?/);
  if (jam) return [song(`https://prod-1.storage.jamendo.com/?trackid=${jam[1]}&format=mp32`, jam[2]?.replace(/-/g, ' '))];
  const item = site === 'archive.org' && path.match(/^\/details\/([^/]+)/);
  if (item) {
    const { files = [] } = await (await fetch('https://archive.org/metadata/' + item[1], { credentials: 'omit' })).json(), mp3 = files.filter(f => /\.mp3$/i.test(f.name)), best = mp3.filter(f => f.source === 'original');
    return (best.length ? best : mp3).slice(0, 20).map(f => song(`https://archive.org/download/${item[1]}/${f.name.split('/').map(encodeURIComponent).join('/')}`, f.title));
  }
  const r = await fetch(url, { credentials: 'omit' }), type = r.headers.get('content-type') ?? '';
  if (!/html/.test(type)) { r.body?.cancel(); return r.ok ? [song(url)] : []; }
  const html = (await r.text()).slice(0, 3e6), title = html.match(/<title[^>]*>([^<]{1,160})/i)?.[1].replace(/&#?\w+;/g, ' ').trim(), got = new Set();
  const take = re => { for (const m of html.matchAll(re)) try { const u = new URL(m[1].replace(/&amp;/g, '&'), url); if (/^https?:$/.test(u.protocol) && SOUND.test(u.pathname)) got.add(u.href); } catch { /* not a link */ } };
  take(/<meta[^>]+og:audio[^>]+content=["']([^"']+)/gi); take(/<(?:audio|source)[^>]+src=["']([^"']+)/gi); if (!got.size) take(/href=["']([^"']+)/gi);
  return [...got].slice(0, 20).map(u => song(u, got.size === 1 ? title : ''));
};
// Every song, by title, artist or words of the lyrics: Deezer's and Apple's public music searches together. They give the cover and a 30-second preview; the full song is opened on YouTube or Spotify.
const cover = async url => {
  try {
    const b = await (await fetch(url, { credentials: 'omit' })).blob(); if (b.size > 11000 || !/^image\/(jpeg|png|webp)$/.test(b.type)) return '';
    return `data:${b.type};base64,` + btoa(String.fromCharCode(...new Uint8Array(await b.arrayBuffer())));      // as text: some sites block pictures from elsewhere
  } catch { return ''; }
};
const PAGE = 40;
const fromApple = async text => {
  const land = new Intl.Locale(chrome.i18n.getUILanguage()).maximize().region ?? 'US';      // 'fr' -> FR: each country has its own songs
  const r = await fetch('https://itunes.apple.com/search?' + new URLSearchParams({ term: text, media: 'music', entity: 'song', limit: 25, country: land }), { credentials: 'omit' });
  if (!r.ok) throw new Error('apple ' + r.status);
  return (await r.json()).results.map(a => ({ id: 'apple-' + a.trackId, name: a.trackName, artist: a.artistName, url: a.previewUrl, page: a.trackViewUrl, length: a.trackTimeMillis / 1000, pic: a.artworkUrl60, rank: 0 }));
};
const fromDeezer = async (text, page) => {
  const r = await (await fetch('https://api.deezer.com/search?' + new URLSearchParams({ q: text, limit: PAGE, index: page * PAGE }), { credentials: 'omit' })).json();
  if (!r.data) throw new Error('deezer');
  return Object.assign(r.data.map(a => ({ id: 'deezer-' + a.id, name: a.title, artist: a.artist.name, url: a.preview, page: a.link, length: a.duration, pic: a.album.cover_small, rank: a.rank })), { more: !!r.next });
};
const findSong = async (text, page = 0) => {
  const [d, a] = await Promise.allSettled([fromDeezer(text, page), page ? [] : fromApple(text)]), deezer = d.value ?? [], apple = a.value ?? [];
  if (!d.value && !a.value) return { no: 'The music search is not answering. Wait a minute, then try again.' };
  const plain = t => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), ask = plain(text), words = ask.split(' ');
  const all = new Map();
  for (let i = 0; i < Math.max(apple.length, deezer.length); i++) for (const t of [apple[i], deezer[i]]) if (t?.name) { const k = plain(t.name) + '|' + plain(t.artist), was = all.get(k); if (was) { was.rank = Math.max(was.rank, t.rank); was.url ||= t.url; } else all.set(k, t); }
  // First the songs whose title and artist hold every word typed (the exact title, then the best known), then the rest: that is where words of the lyrics lead.
  const rows = [...all.values()], score = t => { const name = plain(t.name), full = ' ' + name + ' ' + plain(t.artist) + ' '; return name === ask ? 2 : words.every(w => full.includes(' ' + w + ' ')) || full.replace(/ /g, '').includes(ask.replace(/ /g, '')) ? 1 : 0; };
  if (!page) {
    const top = rows.find(t => t === apple[0]), hit = rows.filter(score).sort((x, y) => score(y) - score(x) || y.rank - x.rank);
    const sorted = [...new Set([...hit.slice(0, 1), ...(top && words.length > 3 ? [top] : []), ...hit, ...rows])]; rows.splice(0, rows.length, ...sorted);
  }
  return { more: !!deezer.more, rows: await Promise.all(rows.map(async t => light({ ...t, licence: '', preview: true, art: await cover(t.pic ?? '') }))) };
};
const music = {
  async now() { const n = { ...await getNow(), plain: undefined }; if (n.track?.preview) return { ...n, queue: undefined, tube: tube?.port ? tube.status : await tubeTab() ? 'search' : 'closed', at: tube?.at ?? 0, length: tube?.length || n.track.length, playing: !!tube?.playing }; const p = await player({ op: 'now' }); return { ...n, queue: undefined, ...(p?.loaded ? { at: p.at, length: p.length || n.track?.length, playing: p.playing } : { playing: false, length: n.track?.length }) }; },
  async list() { return { rows: (await songs('readonly', s => s.getAll())).sort((a, b) => b.added - a.added).map(s => ({ ...light(s), size: s.size })) }; },
  // Free-to-use music and sounds from Openverse. Only the words typed here are sent.
  async find({ text, kind, page }) {
    if (kind === 'song') return findSong(String(text).slice(0, 150), Number.isInteger(page) && page > 0 && page < 25 ? page : 0);
    const r = await fetch('https://api.openverse.org/v1/audio/?' + new URLSearchParams({ q: String(text).slice(0, 100), page_size: 20, ...(kind === 'sound' ? { source: 'freesound' } : { category: 'music' }) }), { credentials: 'omit' });
    if (!r.ok) return { no: r.status === 429 ? 'Too many searches. Wait a minute, then try again.' : 'The music search is not answering.' };
    const have = new Set((await songs('readonly', s => s.getAllKeys())));
    return { rows: (await r.json()).results.filter(a => /^https:/.test(a.url)).map(a => light({ id: a.id, name: a.title || 'Untitled', artist: a.creator, url: a.url, page: a.foreign_landing_url, licence: /^(cc0|pdm)$/.test(a.license) ? 'free' : 'CC ' + a.license.toUpperCase(), length: a.duration / 1000, saved: have.has(a.id) })) };
  },
  // Without a track: the first song, or any one when shuffled. `mix` turns shuffle on.
  async play({ track, queue, mix }) {
    const plain = queue.slice(0, 300).map(light), on = mix === true || (await getNow()).mix; if (!track && !plain.length) return {};
    const first = track ? light(track) : plain[on ? Math.floor(Math.random() * plain.length) : 0];
    await setNow({ mix: on, plain }); return start(first, on ? mixed(first, plain) : plain);
  },
  async shuffle() {
    const n = await getNow(), mix = !n.mix, plain = n.plain.length ? n.plain : n.queue;
    await setNow({ mix, plain, queue: mix && n.track ? mixed(n.track, plain) : plain }); return { mix };
  },
  async toggle() {
    const n = await getNow(); if (!n.track) return {};
    if (n.track.preview) { if (!tube?.port || tube.status === 'search') return startTube(n.track);
      const { playing, at } = tube, asked = Date.now(); push({ op: playing ? 'pause' : 'play' });
      if (!playing) setTimeout(async () => { if (tube?.heard < asked && (await getNow()).track?.id === n.track.id) startTube(n.track, null, at); }, 4000);
      return {};
    }
    const p = await player({ op: 'now' });
    if (p?.loaded && p.playing) { const r = await player({ op: 'pause' }); await setNow({ playing: false, at: r.at }); return {}; }
    if (p?.loaded) { await player({ op: 'resume' }); await setNow({ playing: true }); return {}; }
    return start(n.track, null, n.at);
  },
  async hush() { push({ op: 'pause' }); const p = await player({ op: 'now' }); if (p?.playing) { const r = await player({ op: 'pause' }); await setNow({ playing: false, at: r.at }); } return {}; },
  next: () => step(1), prev: () => step(-1), ended: () => step(1, true),
  async tick() { const p = await player({ op: 'now' }); if (p?.playing) await setNow({ at: p.at }); return {}; },
  async seek({ at }) { if (!Number.isFinite(at)) return {}; if ((await getNow()).track?.preview) { push({ op: 'seek', at }); return {}; } await player({ op: 'seek', at }); await setNow({ at }); return {}; },
  async volume({ volume }) { if (!(volume >= 0 && volume <= 1)) return {}; push({ op: 'volume', volume }); await player({ op: 'volume', volume }); await setNow({ volume }); return {}; },
  loop: async () => ({ loop: (await setNow({ loop: { all: 'one', one: 'off', off: 'all' }[(await getNow()).loop] })).loop }),
  // Download: kept in the player and as a file in Downloads/Sakura Music.
  async save({ track }) {
    if (track.preview) return { no: 'This song can be played, not downloaded.' };
    const t = light(track), got = await fetchSong(t.url); if (got.no) return got;
    await keep(t, got.blob);
    const end = { 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a' }[got.blob.type.split(';')[0]] ?? 'mp3';
    await chrome.downloads.download({ url: t.url, filename: `Sakura Music/${safe(t.name + (t.artist ? ' - ' + t.artist : ''))}.${end}` }).catch(() => {});
    return { ok: true };
  },
  // With a playlist id, the songs also go into that playlist.
  async link({ url, list }) {
    const site = host(url); if (!site) return { no: 'This is not a web link.' };
    // YouTube links are played by YouTube, never downloaded.
    const video = /(^|\.)youtube\.com$/.test(site) ? url.match(/[?&]v=([\w-]{11})/)?.[1] ?? url.match(/\/(?:shorts|live|embed)\/([\w-]{11})/)?.[1] : site === 'youtu.be' && url.match(/youtu\.be\/([\w-]{11})/)?.[1];
    if (video) {
      const info = await fetch(YT + 'oembed?format=json&url=' + encodeURIComponent(YT + 'watch?v=' + video), { credentials: 'omit' }).then(r => r.ok ? r.json() : null, () => null);
      if (!info) return { no: 'YouTube does not have this video.' };
      const track = light({ id: 'tube-' + video, name: info.title, artist: info.author_name, page: YT + 'watch?v=' + video, licence: '', preview: true, video, art: await cover(`https://i.ytimg.com/vi/${video}/default.jpg`) });
      if (!list) return { ok: true, n: 1, track };
      await editLists(ls => { const l = ls.find(l => l.id === list); if (l && !l.songs.some(x => x.id === track.id)) l.songs.push(track); });
      return { ok: true, n: 1 };
    }
    if (/(^|\.)(youtube\.com|youtu\.be|spotify\.com|soundcloud\.com|deezer\.com|tiktok\.com)$/.test(site)) return { no: 'This site does not allow downloads. Open the song there, or search for a free one here.' };
    const found = await inLink(url, site).catch(() => []);
    if (!found.length) return { no: 'No sound file found at this link.' };
    let n = 0, no;
    for (const t of found) {
      const r = await music.save({ track: t }).catch(() => ({ no: 'The download did not work.' })); if (!r.ok) { no = r.no; continue; }
      n++; if (list) await editLists(ls => { const l = ls.find(l => l.id === list); if (l && !l.songs.some(x => x.id === t.id)) l.songs.push(light(t)); });
    }
    return n ? { ok: true, n } : { no };
  },
  async add({ name, data }) {
    const blob = await fetch(data).then(r => r.blob());
    return /^data:(audio|video)\//.test(data) ? keep({ id: crypto.randomUUID(), name: safe(String(name).replace(/\.\w+$/, '')), artist: '', licence: '' }, blob) : { no: 'This is not a sound file.' };
  },
  async lists() {
    const { lists = [] } = await chrome.storage.local.get('lists'), have = new Set(await songs('readonly', s => s.getAllKeys()));
    return { lists: lists.map(l => ({ ...l, songs: l.songs.map(t => ({ ...t, saved: have.has(t.id) })) })) };
  },
  listNew: ({ name, track }) => editLists(ls => { const id = crypto.randomUUID(); ls.push({ id, name: String(name).trim().slice(0, 60) || 'My playlist', songs: track ? [light(track)] : [] }); return { ok: true, id }; }),
  listName: ({ id, name }) => editLists(ls => { const l = ls.find(l => l.id === id), text = String(name).trim().slice(0, 60); if (l && text) l.name = text; }),
  listDelete: ({ id }) => editLists(ls => { const i = ls.findIndex(l => l.id === id); if (i >= 0) ls.splice(i, 1); }),
  // In the playlist: taken out. Not in it: added at the end.
  listFlip: ({ id, track }) => editLists(ls => { const l = ls.find(l => l.id === id); if (!l) return; const i = l.songs.findIndex(t => t.id === track.id); i < 0 ? l.songs.push(light(track)) : l.songs.splice(i, 1); return { ok: true, added: i < 0 }; }),
  listMove: ({ id, song, to }) => editLists(ls => { const l = ls.find(l => l.id === id), i = l?.songs.findIndex(t => t.id === song) ?? -1; if (i >= 0 && Number.isInteger(to) && to >= 0 && to < l.songs.length) l.songs.splice(to, 0, l.songs.splice(i, 1)[0]); }),
  async remove({ id }) {
    const n = await getNow(); await songs('readwrite', s => s.delete(id));
    await editLists(ls => { for (const l of ls) l.songs = l.songs.filter(t => t.id !== id || t.url); });      // songs from the web can still be played from there
    const queue = n.queue.filter(t => t.id !== id); await setNow({ plain: n.plain.filter(t => t.id !== id) }); if (n.track?.id === id) { push({ op: 'pause' }); await player({ op: 'pause' }); await setNow({ track: null, playing: false, queue }); } else await setNow({ queue });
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
  // Asked by tube.js: is this the YouTube tab of the pink player?
  tube: async (m, tab) => ({ ours: !!tab && tab.id === await tubeTab() }),
  // The next song in the same page, through YouTube's own player.
  tubeLoad: async ({ id }, tab) => {
    if (!tab || tab.id !== await tubeTab() || !/^[\w-]{11}$/.test(id)) return {};
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', args: [id], func: id => { const p = document.getElementById('movie_player'); if (!p?.loadVideoById) return false; p.loadVideoById(id); return true; } });
    return { ok: !!r?.result };
  },
  // Shows that tab, for YouTube's own questions or to watch the video.
  watch: async () => { const id = await tubeTab(); if (id) { const t = await chrome.tabs.update(id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); } },
  state: async () => ({ ...await chrome.storage.local.get(DEFAULTS), panel: PANEL }),
  // Apps open in the panel on the side of the browser; without one, in a small window. Ctrl+click: normal tab.
  // `go`: a page of that app, such as a YouTube search.
  app: ({ url, full, opening, go }, tab) => host(url) && (full ? chrome.tabs.create({ url }) : tab && PANEL.includes(host(url)) ? beside(url, tab, opening, host(go) === host(url) ? go : undefined).catch(() => little(host(go) === host(url) ? go : host(url), host(go) === host(url) ? go : url, 460, tab)) : little(host(url), url, 460, tab)),
  frames: () => openFrames(),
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
