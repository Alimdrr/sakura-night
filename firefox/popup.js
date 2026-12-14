const KEYS = { adblock: true, rail: true, sound: true, colors: true };
chrome.storage.local.get(KEYS).then(got => {
  document.getElementById('apps').addEventListener('click', () => { chrome.sidebarAction.open(); close(); });
for (const k in KEYS) { const box = document.getElementById(k); box.checked = got[k]; box.addEventListener('change', () => chrome.storage.local.set({ [k]: box.checked })); }
});
