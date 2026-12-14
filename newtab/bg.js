// Ad blocker switch, and what the side bar cannot do from inside a page.
const DEFAULTS = { adblock: true, sound: true, rail: true, pinned: false, allow: [], apps: [
  { name: 'WhatsApp', url: 'https://web.whatsapp.com/' }, { name: 'Discord', url: 'https://discord.com/app' },
  { name: 'Spotify', url: 'https://open.spotify.com/' }, { name: 'YouTube', url: 'https://www.youtube.com/' },
  { name: 'Twitch', url: 'https://www.twitch.tv/' }, { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Claude', url: 'https://claude.ai/' }, { name: 'Gmail', url: 'https://mail.google.com/' } ] };
const PAGES = { history: 'chrome://history/', bookmarks: 'chrome://bookmarks/', downloads: 'chrome://downloads/', extensions: 'chrome://extensions/', settings: 'chrome://settings/',
  passwords: 'chrome://password-manager/passwords', clear: 'chrome://settings/clearBrowserData', look: 'chrome://settings/appearance', privacy: 'chrome://settings/privacy' };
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
  await chrome.declarativeNetRequest.setExtensionActionOptions({ displayActionCountAsBadgeText: adblock });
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

const doing = {
  state: () => chrome.storage.local.get(DEFAULTS),
  // Chat and music open in a small window next to the side bar; a second click brings it back. Ctrl+click: normal tab.
  app: ({ url, full }, tab) => host(url) && (full ? chrome.tabs.create({ url }) : little(host(url), url, 460, tab)),
  page: ({ page }, tab) => Object.hasOwn(PAGES, page) && little(page, PAGES[page], 760, tab),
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
    for (const t of idle) if (await chrome.tabs.discard(t.id).catch(() => null)) n++;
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

// Chrome gives new add-on styles only to pages opened afterwards, so tabs that are already open get the pink highlight here.
async function pinkOpenTabs() {
  for (const t of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'], discarded: false }))
    chrome.scripting.insertCSS({ target: { tabId: t.id, allFrames: true }, files: ['select.css'], origin: 'USER' }).catch(() => {});   // pages Chrome protects refuse it
}
chrome.runtime.onInstalled.addListener(pinkOpenTabs);
// The side bar in tabs that are already open stops answering when the add-on changes: put a fresh one there.
chrome.runtime.onInstalled.addListener(async () => {
  for (const t of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'], discarded: false }))
    chrome.scripting.executeScript({ target: { tabId: t.id }, files: ['rail.js'] }).catch(() => {});
});
// Switching versions leaves the browser's plain page in new tabs: bring the sakura one back.
chrome.runtime.onInstalled.addListener(async () => {
  for (const t of await chrome.tabs.query({}))
    if (/^(chrome|edge):\/\/(newtab|new-tab-page)/.test(t.url) || t.url.startsWith('https://ntp.msn.com/edge/ntp')) chrome.tabs.update(t.id, { url: 'chrome://newtab/' }).catch(() => {});
});
