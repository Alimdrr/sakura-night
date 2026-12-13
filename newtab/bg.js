// Ad blocker switch, and what the side bar cannot do from inside a page.
const DEFAULTS = { adblock: true, sound: true, rail: true, pinned: false, allow: [], apps: [
  { name: 'WhatsApp', url: 'https://web.whatsapp.com/' }, { name: 'Discord', url: 'https://discord.com/app' },
  { name: 'Spotify', url: 'https://open.spotify.com/' }, { name: 'YouTube', url: 'https://www.youtube.com/' },
  { name: 'Twitch', url: 'https://www.twitch.tv/' }, { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Claude', url: 'https://claude.ai/' }, { name: 'Gmail', url: 'https://mail.google.com/' } ] };
const PAGES = { history: 'chrome://history/', bookmarks: 'chrome://bookmarks/', downloads: 'chrome://downloads/', extensions: 'chrome://extensions/', settings: 'chrome://settings/' };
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

const doing = {
  state: () => chrome.storage.local.get(DEFAULTS),
  // Chat and music open in a slim window beside this one; a second click brings it back.
  async app({ url, full }, tab) {
    const site = host(url);
    if (!site) return;
    const found = (await chrome.tabs.query({})).find(t => host(t.url) === site && t.id !== tab?.id);
    if (found) { await chrome.tabs.update(found.id, { active: true }); await chrome.windows.update(found.windowId, { focused: true }); return; }
    if (full) { await chrome.tabs.create({ url }); return; }
    const win = await chrome.windows.getLastFocused();
    await chrome.windows.create({ url, type: 'popup', width: 460, height: Math.max(500, win.height ?? 800), left: Math.max(0, (win.left ?? 0) + 60), top: Math.max(0, win.top ?? 0) });
  },
  page: ({ page }) => PAGES[page] && chrome.tabs.create({ url: PAGES[page] }),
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
// Switching versions leaves the browser's plain page in new tabs: bring the sakura one back.
chrome.runtime.onInstalled.addListener(async () => {
  for (const t of await chrome.tabs.query({}))
    if (/^(chrome|edge):\/\/(newtab|new-tab-page)/.test(t.url) || t.url.startsWith('https://ntp.msn.com/edge/ntp')) chrome.tabs.update(t.id, { url: 'chrome://newtab/' }).catch(() => {});
});
