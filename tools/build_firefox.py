"""Builds the Firefox add-on from the Chrome one:  python tools/build_firefox.py
Reads newtab/ and theme/, writes firefox/. Every change Firefox needs is listed here, so the shared code lives in one place.
Stops with an error when newtab/ changed so much that one of the replacements no longer fits."""
import json, pathlib, shutil, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC, OUT, THEME = ROOT / 'newtab', ROOT / 'firefox', ROOT / 'theme'
COPY = ['ads.js', 'app.css', 'app.html', 'app.js', 'blocklist.json', 'brave.css', 'brave.js', 'icon128.png', 'newtab.css', 'newtab.html', 'player.js', 'sakura.js', 'select.css', 'tube.js', 'typing.js', 'update.js']


def patch(name, *changes):
    text = (SRC / name).read_text(encoding='utf-8').replace('\r\n', '\n')
    for old, new in changes:
        if text.count(old) != 1:
            sys.exit(f'{name}: found {text.count(old)} times instead of once: {old[:70]!r}')
        text = text.replace(old, new)
    (OUT / name).write_text(text, encoding='utf-8', newline='\n')


def between(name, start, end):
    """The text from start up to (not including) end; end=None: up to the end of the file."""
    text = (SRC / name).read_text(encoding='utf-8').replace('\r\n', '\n')
    i = text.index(start)
    return text[i:] if end is None else text[i:text.index(end, i)]


OUT.mkdir(exist_ok=True)
(OUT / 'images').mkdir(exist_ok=True)
for f in COPY:
    source = SRC / f
    if not source.exists():
        source = ROOT / 'dist' / 'AsciiSakuraNight-NewTab' / f      # big or binary files are kept once on the author's PC
    shutil.copyfile(source, OUT / f)
for f in ('frame.png', 'frame_inactive.png'):
    shutil.copyfile(THEME / 'images' / f, OUT / 'images' / f)

# ---- manifest
m = json.loads((SRC / 'manifest.json').read_text(encoding='utf-8'))
del m['minimum_chrome_version']
m['name'] = 'ASCII Sakura Night'
m['description'] = 'ASCII cherry-blossom new tab, pink Firefox colours, side bar, music player, ad blocker and soft typing clicks with pink letters.'
m['permissions'] = [p for p in m['permissions'] if p not in ('favicon', 'offscreen', 'sidePanel')] + ['theme', 'clipboardWrite', 'webRequest']
m['background'] = {'scripts': ['player.js', 'bg.js']}
m['action']['default_area'] = 'navbar'
del m['side_panel']
m['sidebar_action'] = {'default_title': 'Sakura apps', 'default_panel': 'app.html', 'default_icon': 'icon128.png', 'open_at_install': False}
m['commands'] = {**m.get('commands', {}), '_execute_sidebar_action': {'suggested_key': {'default': 'Alt+Shift+A'}}}
m['chrome_settings_overrides'] = {'homepage': 'newtab.html'}         # Firefox opens its home page, not a new tab, in a new window
m['browser_specific_settings'] = {'gecko': {'id': 'sakura-night@alimdrr.github.io', 'strict_min_version': '140.0', 'data_collection_permissions': {'required': ['none']},
    'update_url': 'https://raw.githubusercontent.com/Alimdrr/sakura-night/main/firefox-updates.json'}}      # where an installed, signed copy looks for new versions
(OUT / 'manifest.json').write_text(json.dumps(m, indent=2) + '\n', encoding='utf-8', newline='\n')

# ---- background: addresses, badge, sleeping tabs, colours, icons
c = json.loads((THEME / 'manifest.json').read_text(encoding='utf-8'))['theme']['colors']
pink, dark = [255, 140, 192], [20, 8, 28]
colors = {
    'frame': c['frame'], 'frame_inactive': c['frame_inactive'], 'toolbar': c['toolbar'], 'bookmark_text': c['bookmark_text'], 'icons': c['toolbar_button_icon'], 'icons_attention': pink,
    'tab_background_text': c['tab_background_text'], 'tab_text': c['tab_text'], 'tab_selected': c['toolbar'], 'tab_line': pink, 'tab_loading': pink,
    'toolbar_field': c['omnibox_background'], 'toolbar_field_text': c['omnibox_text'], 'toolbar_field_border': [90, 40, 74], 'toolbar_field_focus': c['omnibox_background'], 'toolbar_field_text_focus': c['omnibox_text'], 'toolbar_field_border_focus': pink,
    'toolbar_field_highlight': [176, 68, 122], 'toolbar_field_highlight_text': [255, 255, 255], 'toolbar_top_separator': c['frame'], 'toolbar_bottom_separator': [70, 28, 60],
    'popup': dark, 'popup_text': c['tab_text'], 'popup_border': [140, 66, 108], 'popup_highlight': [176, 68, 122], 'popup_highlight_text': [255, 255, 255],
    'sidebar': dark, 'sidebar_text': c['tab_text'], 'sidebar_border': [90, 40, 74], 'sidebar_highlight': [176, 68, 122], 'sidebar_highlight_text': [255, 255, 255],
    'ntp_background': c['ntp_background'], 'ntp_text': c['ntp_text'], 'button_background_hover': [78, 30, 66], 'button_background_active': [104, 42, 86]}
look = {'images': {'theme_frame': 'images/frame.png'}, 'colors': colors, 'properties': {'color_scheme': 'dark', 'content_color_scheme': 'auto'}}

patch('bg.js',
      ('const DEFAULTS = { adblock: true,', 'const DEFAULTS = { adblock: true, colors: true,'),
      (between('bg.js', 'const PAGES = {', 'const REST ='),
       "// Firefox never lets an add-on open its own pages, so their address is copied instead.\n"
       "const PAGES = { history: 'about:firefoxview#history', bookmarks: 'chrome://browser/content/places/places.xhtml', downloads: 'about:downloads', extensions: 'about:addons', settings: 'about:preferences',\n"
       "  passwords: 'about:logins', clear: 'about:preferences#privacy', look: 'about:preferences#general', privacy: 'about:preferences#privacy' };\n"),
      ("  await chrome.declarativeNetRequest.setExtensionActionOptions({ displayActionCountAsBadgeText: adblock });\n", "  if (!adblock) for (const t of await chrome.tabs.query({})) chrome.action.setBadgeText({ tabId: t.id, text: null }).catch(() => {});\n"),
      ("({ page }, tab) => Object.hasOwn(PAGES, page) && little(page, PAGES[page], 760, tab),",
       "async ({ page }) => { if (!Object.hasOwn(PAGES, page)) return; await navigator.clipboard.writeText(PAGES[page]); return { copied: PAGES[page] }; },"),
      ("if (await chrome.tabs.discard(t.id).catch(() => null)) n++;", "n += await chrome.tabs.discard(t.id).then(() => 1, () => 0);"),
      (between('bg.js', '// Chrome gives new add-on styles only', None), '''// How many requests were blocked on each tab, shown on the button. Only the number is looked at.
let adding = Promise.resolve();
chrome.webRequest.onErrorOccurred.addListener(d => {
  if (d.tabId < 0 || d.error !== 'NS_ERROR_ABORT') return;             // what Firefox reports for a blocked request; a page that was left says NS_BINDING_ABORTED
  adding = adding.then(async () => {
    const { adblock } = await chrome.storage.local.get(DEFAULTS), tabId = d.tabId;
    if (adblock) await chrome.action.setBadgeText({ tabId, text: String(+(await chrome.action.getBadgeText({ tabId })) + 1) });   // Firefox empties it when the tab goes to another page
  }).catch(() => {});
}, { urls: ['http://*/*', 'https://*/*'] });

// Pink Firefox: the same colours as the Chrome theme. Switch in the add-on's menu.
const LOOK = ''' + json.dumps(look) + ''';
const applyColors = async () => { const { colors } = await chrome.storage.local.get(DEFAULTS); return colors ? chrome.theme.update(LOOK) : chrome.theme.reset(); };
chrome.runtime.onInstalled.addListener(applyColors);
chrome.runtime.onStartup.addListener(applyColors);
chrome.storage.onChanged.addListener(c => { if (c.colors) applyColors(); });

// Firefox has no icon service for add-ons. The new tab lists the sites it shows (`want`); when one of them is opened, its icon is kept on this PC.
chrome.tabs.onUpdated.addListener(async (id, change, tab) => {
  const icon = change.favIconUrl, site = host(tab.url);
  if (!site || tab.incognito || !/^data:image\\//.test(icon ?? '') || icon.length > 60000) return;
  const { want = [], icons = {} } = await chrome.storage.local.get(['want', 'icons']);
  if (want.includes(site) && icons[site] !== icon) chrome.storage.local.set({ icons: { ...icons, [site]: icon } });
}, { properties: ['favIconUrl'] });
'''))

# ---- new tab: icons, bookmarks bar, most visited sites
patch('newtab.js',
      ("  const favicon = url => chrome.runtime.getURL('/_favicon/?pageUrl=' + encodeURIComponent(url) + '&size=32');\n",
       """  // Icons kept by the add-on; a pink letter until a site has been opened once.
  let icons = {};
  const siteOf = url => { try { return new URL(url).hostname.replace(/^www\\./, ''); } catch { return ''; } };
  const favicon = url => icons[siteOf(url)] || 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#3a1638"/><text x="16" y="22.500" font-family="Consolas,monospace" font-size="19" font-weight="bold" text-anchor="middle" fill="#ff9fd2">' + (siteOf(url)[0] || '?').toUpperCase().replace(/[^A-Z0-9]/, '?') + '</text></svg>');
  let favs = [];
  const wanted = async () => {
    const all = []; (function walk(nodes) { for (const n of nodes) n.children ? walk(n.children) : all.push(siteOf(n.url)); })(favs);
    const want = [...new Set([...list.map(s => siteOf(s.url)), ...all])].filter(Boolean).slice(0, 200);
    const found = {};
    for (const t of await chrome.tabs.query({})) { const s = siteOf(t.url); if (!t.incognito && want.includes(s) && /^data:image\\//.test(t.favIconUrl ?? '') && t.favIconUrl.length < 60000) found[s] = t.favIconUrl; }
    for (const t of await chrome.topSites.get({ includeFavicon: true })) { const s = siteOf(t.url); if (want.includes(s) && t.favicon) found[s] ??= t.favicon; }
    const next = Object.fromEntries(Object.entries({ ...icons, ...found }).filter(([s]) => want.includes(s)));
    const fresh = Object.keys(next).some(s => next[s] !== icons[s]);
    icons = next; chrome.storage.local.set({ want, icons }); if (fresh) { render(); renderFavs(favs); }
  };
"""),
      ("const save = () => chrome.storage.local.set({ shortcuts: list });", "const save = () => { chrome.storage.local.set({ shortcuts: list }); wanted(); };"),
      ("      add.innerHTML = '<span class=\"plus\">+</span><span class=\"lbl\">add</span>';\n",
       "      for (const [cls, text] of [['plus', '+'], ['lbl', 'add']]) { const s = document.createElement('span'); s.className = cls; s.textContent = text; add.append(s); }\n"),
      ("chrome.bookmarks.getChildren('1', renderFavs);", "chrome.bookmarks.getSubTree('toolbar_____').then(([bar]) => { const real = n => n.type !== 'separator' && !/^(place|javascript|data):/.test(n.url ?? ''), clean = ns => ns.filter(real).map(n => n.children ? { ...n, children: clean(n.children) } : n); favs = clean(bar.children ?? []); renderFavs(favs); });"),
      ("  loadFavs(); addEventListener('resize', loadFavs);\n  chrome.storage.local.get('shortcuts', got => {\n    if (Array.isArray(got.shortcuts)) { list = got.shortcuts; render(); return; }\n    chrome.topSites.get(sites => {",
       "  const favsIn = loadFavs(); addEventListener('resize', () => renderFavs(favs));\n  chrome.storage.local.get(['shortcuts', 'icons'], got => {\n    icons = got.icons ?? {}; favsIn.then(() => { renderFavs(favs); wanted(); });\n    if (Array.isArray(got.shortcuts)) { list = got.shortcuts; render(); return; }\n    render();      // the first answer about most visited sites can take a few seconds\n    chrome.topSites.get(sites => {\n      if (list.length) return;"),
      ("url: s.url }));\n      render();", "url: s.url }));\n      render(); wanted();"))

# ---- side bar
patch('rail.js',
      ("location.protocol === 'chrome-extension:'", "location.protocol === 'moz-extension:'"),
      ("const go = (name, text, page) => line(name, text, '', () => { shut(); send({ do: 'page', page }); });", "const go = (name, text, page) => line(name, text, '', () => visit(page));"),
      ("el('h4', '', 'Chrome'), go(", "el('h4', '', 'Firefox'), flip('look', 'Pink colours', 'colors'), go("),
      ("go('look', 'Appearance', 'look'),", "go('settings', 'Appearance', 'look'),"),
      ("'All Chrome settings'", "'All Firefox settings'"),
      ("if (e.isTrusted) { shut(); send({ do: 'page', page: what }); } });", "if (e.isTrusted) visit(what); });"),
      ("  const save = v => store.set(v);\n", """  // Firefox keeps its own pages closed to add-ons: the address is copied, the rest is two keys.
  const visit = async page => {
    const r = await send({ do: 'page', page }), pane = panel?.box; if (!pane) return;
    pane.querySelector('.how')?.remove();
    const how = el('p', 'how', r?.copied ? 'Address copied. Now press Ctrl+L, Ctrl+V, then Enter. (Firefox does not let add-ons open its own pages.)' : 'Refresh this page, then try again.');
    how.setAttribute('role', 'status'); pane.lastElementChild.before(how);
  };
  const save = v => store.set(v);
"""),
      ("  .all{border-top", "  .how{margin:0;padding:10px 14px;background:rgba(255,110,180,.16);color:#ffe1ee;flex:none}\n  .all{border-top"),
      ("'pinned', 'rail', 'sound']", "'pinned', 'rail', 'sound', 'colors']"))

# ---- menu of the add-on
patch('popup.js', ('for (const', "document.getElementById('apps').addEventListener('click', () => { chrome.sidebarAction.open(); close(); });\nfor (const"), ("const KEYS = { adblock: true, rail: true, sound: true };", "const KEYS = { adblock: true, rail: true, sound: true, colors: true };"))
patch('popup.html', ('<input type="checkbox" id="sound"></label>', '<input type="checkbox" id="sound"></label><label>Pink Firefox <input type="checkbox" id="colors"></label><button id="apps" style="width:100%;margin-top:8px;padding:8px;border:0;border-radius:8px;background:#b0447a;color:#fff;font:inherit;cursor:pointer">Open the app panel</button>'))
print('firefox/', m['version'], 'built')
