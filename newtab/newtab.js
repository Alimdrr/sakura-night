// Clock, search and shortcut dock for the new-tab page.
(function () {
  const $ = id => document.getElementById(id);
  const pad = n => String(n).padStart(2, '0');
  const tick = () => { const d = new Date(); $('clock').textContent = pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  tick(); setInterval(tick, 1000);

  // search with the browser's own default engine
  $('f').addEventListener('submit', e => {
    e.preventDefault();
    const text = $('q').value.trim();
    if (text) chrome.search.query({ text, disposition: 'CURRENT_TAB' });
  });

  // ---- shortcuts: start from the most-visited sites, then keep the user's own edits
  const MAX = 10;
  const ext = typeof chrome !== 'undefined' && chrome.storage;
  let list = [];
  const favicon = url => chrome.runtime.getURL('/_favicon/?pageUrl=' + encodeURIComponent(url) + '&size=32');
  const save = () => chrome.storage.local.set({ shortcuts: list });
  const shortName = t => (t || '').split(/[|\-–—:]/)[0].trim() || t;

  function render() {
    const box = $('tiles'); box.textContent = '';
    list.forEach((s, i) => {
      const a = document.createElement('a'); a.className = 'tile'; a.href = s.url; a.title = s.title + '\n' + s.url;
      const ico = document.createElement('span'); ico.className = 'ico';
      const img = document.createElement('img'); img.alt = ''; img.src = favicon(s.url); ico.appendChild(img);
      const lbl = document.createElement('span'); lbl.className = 'lbl'; lbl.textContent = s.title;
      const x = document.createElement('button'); x.className = 'x'; x.type = 'button'; x.textContent = '×'; x.title = 'Remove';
      x.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); list.splice(i, 1); save(); render(); });
      a.addEventListener('contextmenu', e => { e.preventDefault(); openEdit(i); });
      a.append(ico, lbl, x); box.appendChild(a);
    });
    if (list.length < MAX) {
      const add = document.createElement('button'); add.className = 'tile add'; add.type = 'button'; add.title = 'Add shortcut';
      add.innerHTML = '<span class="plus">+</span><span class="lbl">add</span>';
      add.addEventListener('click', () => openEdit(-1));
      box.appendChild(add);
    }
  }

  let editing = -1;
  function openEdit(i) {
    editing = i;
    $('etitle').textContent = i < 0 ? 'add shortcut' : 'edit shortcut';
    $('en').value = i < 0 ? '' : list[i].title; $('eu').value = i < 0 ? '' : list[i].url;
    $('edit').hidden = false; $('en').focus();
  }
  $('ecancel').addEventListener('click', () => { $('edit').hidden = true; });
  $('edit').addEventListener('click', e => { if (e.target === $('edit')) $('edit').hidden = true; });
  $('ef').addEventListener('submit', e => {
    e.preventDefault();
    let url = $('eu').value.trim(); if (!url) return;
    if (!/^[a-z]+:\/\//i.test(url)) url = 'https://' + url;
    let title = $('en').value.trim();
    if (!title) { try { title = new URL(url).hostname.replace(/^www\./, ''); } catch (_) { title = url; } }
    if (editing < 0) list.push({ title, url }); else list[editing] = { title, url };
    save(); render(); $('edit').hidden = true;
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') $('edit').hidden = true; });

  // ---- favourites (bookmarks bar) along the top
  function favItem(node) {
    const isFolder = !node.url;
    const el = document.createElement(isFolder ? 'button' : 'a'); el.className = 'fav';
    if (isFolder) el.type = 'button'; else el.href = node.url;
    el.title = node.title + (node.url ? '\n' + node.url : '');
    const img = document.createElement('img'); img.alt = '';
    if (isFolder) { img.remove(); } else img.src = favicon(node.url);
    const t = document.createElement('span'); t.textContent = (isFolder ? '▸ ' : '') + (shortName(node.title) || node.url);
    if (!isFolder) el.appendChild(img); el.appendChild(t);
    if (isFolder) {
      const menu = document.createElement('div'); menu.className = 'menu';
      (node.children || []).forEach(ch => menu.appendChild(favItem(ch)));
      el.appendChild(menu);
      el.addEventListener('click', e => { if (e.target.closest('.menu')) return; e.stopPropagation();
        const was = el.classList.contains('open'); document.querySelectorAll('.fav.open').forEach(o => o.classList.remove('open')); if (!was) el.classList.add('open'); });
    }
    return el;
  }
  function renderFavs(nodes) {
    const bar = $('favs'); bar.textContent = '';
    if (!nodes.length) return;
    const head = document.createElement('span'); head.className = 'fhead'; head.textContent = '✿ favoris'; bar.appendChild(head);
    const room = Math.max(3, Math.floor((innerWidth - 260) / 150));
    nodes.slice(0, room).forEach((n, i) => { if (i) { const s = document.createElement('span'); s.className = 'sep'; s.textContent = '·'; bar.appendChild(s); } bar.appendChild(favItem(n)); });
    if (nodes.length > room) bar.appendChild(Object.assign(favItem({ title: 'plus (' + (nodes.length - room) + ')', children: nodes.slice(room) }), {}));
    const last = bar.lastElementChild; if (nodes.length > room) last.classList.add('more');
  }
  document.addEventListener('click', () => document.querySelectorAll('.fav.open').forEach(o => o.classList.remove('open')));

  if (!ext) return; // opened outside the extension (preview)
  const loadFavs = () => chrome.bookmarks.getChildren('1', renderFavs);
  loadFavs(); addEventListener('resize', loadFavs);
  chrome.storage.local.get('shortcuts', got => {
    if (Array.isArray(got.shortcuts)) { list = got.shortcuts; render(); return; }
    chrome.topSites.get(sites => {
      list = sites.slice(0, 8).map(s => ({ title: shortName(s.title) || new URL(s.url).hostname, url: s.url }));
      render();
    });
  });
})();
