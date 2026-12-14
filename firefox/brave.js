// puts the live sakura scene (samurai included) behind Brave Search results, at a light setting
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = (tag, id) => { const e = document.createElement(tag); e.id = id; e.setAttribute('aria-hidden', 'true'); return e; };
  document.body.prepend(el('canvas', 'sakura-bg'), el('div', 'sakura-veil'));
  document.documentElement.dataset.sakura = 'quality=1&fps=30&scale=70&petals=60&calm=0';
  document.documentElement.dataset.clock = '1';
})();
