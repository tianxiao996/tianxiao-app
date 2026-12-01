(function () {
  'use strict';
  const cdn = 'https://img.tian-xiao.com/site-ui/illustration-20261104/';
  const pictures = {
    desktop: ['assets/wallpaper-desktop-blue.webp', cdn + 'desktop-chocolate.jpg'],
    mobile: ['assets/wallpaper-mobile-blue.webp', cdn + 'mobile-friends.jpg', cdn + 'mobile-night.png']
  };
  const narrow = matchMedia('(max-width: 767px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = navigator.connection;
  let images, active = -1, next = 0, generation = 0, timer = 0, cancel = null;
  let needsImage = true;

  function schedule() {
    clearTimeout(timer);
    if (document.hidden || cancel) return;
    if (needsImage || (!reduced.matches && !connection?.saveData))
      timer = setTimeout(change, needsImage ? 10000 : 28000);
  }

  async function change() {
    if (cancel || document.hidden) return;
    const token = generation;
    const list = narrow.matches ? pictures.mobile : pictures.desktop;
    const slot = active === 0 ? 1 : 0;
    const target = images[slot];
    clearTimeout(timer);
    // Use the actual displayed image's load event; do not wait for unrelated page assets.
    const start = next;
    const candidates = list.slice(start).concat(list.slice(0, start));
    candidates.push(cdn + (narrow.matches ? 'mobile-blue.jpg' : 'desktop-blue.jpg'));
    for (const src of candidates) {
      if (!needsImage && images[active]?.getAttribute('src') === src) continue;
      const loaded = await new Promise(resolve => {
        const finish = ok => {
          clearTimeout(timeout); target.onload = target.onerror = null; cancel = null;
          resolve(ok);
        };
        const timeout = setTimeout(() => finish(false), 10000);
        cancel = () => finish(false);
        target.onload = () => finish(target.naturalWidth > 0);
        target.onerror = () => finish(false);
        target.src = src;
      });
      if (token !== generation) return;
      if (loaded) {
        target.classList.add('is-visible');
        if (active !== -1) images[active].classList.remove('is-visible');
        active = slot; needsImage = false;
        next = (list.indexOf(src) + 1) % list.length;
        break;
      }
    }
    schedule();
  }
  function listen(query, callback) {
    if (query.addEventListener) query.addEventListener('change', callback);
    else if (query.addListener) query.addListener(callback);
  }
  function resume() {
    if (!document.hidden && needsImage && !cancel) change();
    else schedule();
  }
  function init() {
    const main = document.getElementById('mainScroll');
    if (!main || document.getElementById('illustrationBackdrop')) return;
    const backdrop = document.createElement('div');
    backdrop.id = 'illustrationBackdrop'; backdrop.setAttribute('aria-hidden', 'true');
    backdrop.innerHTML = '<img alt="" decoding="async"><img alt="" decoding="async">';
    document.body.prepend(backdrop); images = [...backdrop.children];
    const box = document.getElementById('box');
    if (box?.parentNode === main) {
      const heading = document.createElement('div');
      heading.className = 'illustration-section-label'; heading.textContent = '作品一览';
      main.insertBefore(heading, box);
    }
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('online', resume);
    listen(reduced, resume);
    if (connection?.addEventListener) connection.addEventListener('change', resume);
    listen(narrow, () => {
      generation++; if (cancel) cancel();
      next = 0; needsImage = true; resume();
    });
    resume();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();