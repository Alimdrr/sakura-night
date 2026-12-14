// This add-on is loaded from a folder on this PC. When that folder holds another version, a new tab switches to it,
// so nobody has to press reload in chrome://extensions. Nothing is downloaded.
(async () => {
  const disk = await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' }).then(r => r.json()).catch(() => null);
  if (disk?.version && disk.version !== chrome.runtime.getManifest().version) chrome.runtime.reload();
})();
