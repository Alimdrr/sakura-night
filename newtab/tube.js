// Lets the pink player drive YouTube in the pinned tab it opened: it goes to the chosen song there, then passes on play, pause, place and volume.
// In every other YouTube tab it does nothing. YouTube's ads are left alone.
(() => {
  let port, want, cur = '', busy = false, said = '', clock, woke = false, asked = 0, since = Date.now();
  const video = () => document.querySelector('#movie_player video') ?? document.querySelector('video');
  const idOf = u => { try { return new URL(u, location.href).searchParams.get('v') ?? ''; } catch { return ''; } };
  const secs = t => t.split(':').reduce((a, b) => a * 60 + +b, 0);
  const state = () => {
    if (busy) return { status: 'search' };
    if (location.hostname.startsWith('consent.') || document.querySelector('ytd-consent-bump-v2-lightbox')) return { status: 'question' };
    if (location.pathname !== '/watch') return { status: 'search' };
    const v = video(), ad = !!document.querySelector('#movie_player.ad-showing'), playing = !!v && !v.paused && !v.ended, idle = !woke && !!v && (!v.readyState || !playing) && Date.now() - since > 2000; if (v?.currentTime > 0) woke = true;
    // `asleep`: the browser loads nothing in a tab that has not played yet. `press`: it wants a click from you first.
    return { status: ad ? 'ad' : v && !playing && !v.currentTime && Date.now() - since > 8000 ? 'press' : 'ok', id: cur || idOf(location.href), asleep: idle && document.hidden && asked < 2, at: ad ? 0 : v?.currentTime ?? 0, length: ad || !Number.isFinite(v?.duration) ? 0 : v.duration, playing };
  };
  // In a page of search results: the video whose length is the song's, else the first one. Read from the page's own data.
  const pick = html => {
    const from = html.indexOf('var ytInitialData = '), data = from < 0 ? '' : html.slice(from);
    const found = [...data.matchAll(/"videoRenderer":\{"videoId":"([\w-]{11})"/g)].slice(0, 8).map((m, i, all) => ({ id: m[1], time: secs(data.slice(m.index, all[i + 1]?.index ?? m.index + 12000).match(/"lengthText":.{0,200}?"simpleText":"([\d:]+)"/)?.[1] ?? '0') }));
    return ((want?.length && found.find(r => Math.abs(r.time - want.length) <= 8)) || found[0])?.id;
  };
  const tell = () => { const s = state(), text = JSON.stringify(s); if (text === said && !s.playing) return; said = text; if (s.asleep) asked++; try { port.postMessage(s); } catch { /* the add-on was reloaded */ } };
  const run = {
    want(m) { want = m.want; if (location.pathname === '/results') { const id = pick([...document.scripts].find(x => x.textContent.includes('var ytInitialData = '))?.textContent ?? ''); if (id) location.href = '/watch?v=' + id; } },
    async go(m) {
      want = m.want; const mine = want.at, v = video();
      if (location.pathname !== '/watch' || !v) { location.href = m.go; return; }
      // The same page goes on with the next song, so the tab can stay in the background.
      busy = true; v.pause(); const id = idOf(m.go) || pick(await fetch(m.go).then(r => r.text()).catch(() => '')); if (mine !== want.at) return;
      const ok = id && (await chrome.runtime.sendMessage({ do: 'tubeLoad', id }).catch(() => null))?.ok;
      if (ok) { cur = id; since = Date.now(); busy = false; } else location.href = id ? '/watch?v=' + id : m.go;
    },
    play: () => video()?.play().catch(() => {}), pause: () => video()?.pause(),
    seek(m) { const v = video(); if (v && state().status === 'ok') v.currentTime = m.at; }, volume(m) { const v = video(); if (v) v.volume = m.volume; },
  };
  const link = () => {
    port = chrome.runtime.connect({ name: 'tube' }); said = '';
    port.onMessage.addListener(m => { if (Object.hasOwn(run, m.op)) run[m.op](m); tell(); });
    port.onDisconnect.addListener(() => setTimeout(() => { try { link(); } catch { clearInterval(clock); video()?.pause(); } }, 1000));
  };
  const hello = async left => {
    const r = await chrome.runtime.sendMessage({ do: 'tube' }); if (!r?.ours) { if (left) setTimeout(() => hello(left - 1).catch(() => {}), 500); return; }
    cur = location.pathname === '/watch' ? idOf(location.href) : ''; link();
    let page = cur;
    clock = setInterval(() => { const id = idOf(location.href); if (id !== page) { page = id; if (document.hidden && id && id !== cur && !busy) { since = Date.now(); chrome.runtime.sendMessage({ do: 'tubeLoad', id: cur }).catch(() => {}); } } tell(); }, 700);      // YouTube went on to a video of its own choice
    // YouTube goes to its next video without saying "ended", so the song is stopped just before its end.
    let over = '';
    const end = e => { const v = e.target; if (v !== video() || busy || !(v.duration > 20) || v.duration - v.currentTime > 1.5 || state().status !== 'ok' || over === cur + since) return; over = cur + since; v.pause(); try { port.postMessage({ ended: true }); } catch { /* reloaded */ } };
    for (const type of ['timeupdate', 'pause', 'ended']) document.addEventListener(type, end, true);
    for (const type of ['play', 'pause', 'seeked']) document.addEventListener(type, tell, true);
  };
  hello(3).catch(() => {});
})();
