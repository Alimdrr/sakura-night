// Plays the music, out of sight, so it goes on while you change pages. Chrome: a hidden page (player.html). Firefox: the background page.
(() => {
  const audio = new Audio(), HIDDEN = location.pathname.endsWith('/player.html');
  const tell = op => HIDDEN ? chrome.runtime.sendMessage({ do: 'music', op }).catch(() => {}) : globalThis.sakuraMusic?.({ op });
  let blobUrl = '', was = 0;
  const song = id => new Promise((ok, no) => {
    const o = indexedDB.open('sakura-music', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('songs', { keyPath: 'id' }); o.onerror = () => no(o.error);
    o.onsuccess = () => { const r = o.result.transaction('songs').objectStore('songs').get(id); r.onsuccess = () => { o.result.close(); ok(r.result); }; r.onerror = () => no(r.error); };
  });
  const now = () => ({ at: audio.currentTime, length: Number.isFinite(audio.duration) ? audio.duration : 0, playing: !audio.paused, loaded: !!audio.src });
  const run = {
    now,
    async play({ track, at = 0, volume = 1 }) {
      const mine = ++was; audio.pause();
      const kept = await song(track.id).catch(() => null);      // on this PC if it was downloaded, else from its site
      if (mine !== was) return now();                 // another song was chosen meanwhile
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = kept ? URL.createObjectURL(kept.blob) : '';
      if (!blobUrl && !track.url) return { error: true };
      audio.src = blobUrl || track.url; audio.volume = volume;
      if (at > 1) audio.currentTime = at;
      if (navigator.mediaSession) navigator.mediaSession.metadata = new MediaMetadata({ title: track.name, artist: track.artist || 'Sakura Night' });
      await audio.play(); return now();
    },
    async resume() { await audio.play(); return now(); },
    pause() { audio.pause(); return now(); },
    seek({ at }) { audio.currentTime = at; return now(); },
    volume({ volume }) { audio.volume = volume; return now(); },
  };
  const go = async m => Object.hasOwn(run, m.op) ? run[m.op](m) : {};
  audio.addEventListener('ended', () => tell('ended'));
  for (const [key, op] of [['nexttrack', 'next'], ['previoustrack', 'prev'], ['play', 'toggle'], ['pause', 'toggle']]) try { navigator.mediaSession.setActionHandler(key, () => tell(op)); } catch { /* not in this browser */ }
  setInterval(() => { if (!audio.paused) tell('tick'); }, 10000);      // remembers the place in the song
  if (!HIDDEN) { globalThis.sakuraPlayer = go; return; }
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (m?.to !== 'player' || sender.id !== chrome.runtime.id || sender.tab) return;
    go(m).then(reply, () => reply({ error: true })); return true;
  });
})();
