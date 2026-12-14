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

const doing = {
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
