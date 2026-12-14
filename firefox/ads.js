// Hides the empty boxes blocked ads leave behind, while the ad blocker is on for this site.
(() => {
  const CSS = `ins.adsbygoogle, [id^="google_ads_iframe"], [id^="div-gpt-ad"], iframe[src*="doubleclick.net"], iframe[src*="googlesyndication.com"],
    .taboola, [id^="taboola-"], .OUTBRAIN, .ob-widget, [data-ad-client], amp-ad { display: none !important; }`;
  const site = location.hostname.replace(/^www\./, '');
  let style;
  const draw = ({ adblock = true, allow = [] }) => {
    const want = adblock && !allow.some(a => site === a || site.endsWith('.' + a));
    if (want && !style) { style = document.createElement('style'); style.textContent = CSS; (document.head || document.documentElement).append(style); }
    if (!want && style) { style.remove(); style = null; }
  };
  const load = () => chrome.storage.local.get(['adblock', 'allow']).then(draw).catch(() => {});
  load();
  chrome.storage.onChanged.addListener(c => { if (c.adblock || c.allow) load(); });
})();
