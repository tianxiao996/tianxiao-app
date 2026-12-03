// The homepage banner and voting page use the same sliding track and clock.
window.SiteCarousel = {
  create({section, track, dots, onChange, canNavigate = () => true, nextAutoIndex = index => index + 1}) {
    let currentIndex = 0;
    let timer = null;
    let visible = true;
    let touch = null;

    function show(index, manual) {
      const count = track.children.length;
      currentIndex = count ? ((index % count) + count) % count : 0;
      track.style.transform = `translateX(-${currentIndex * 100}%)`;
      Array.from(track.children).forEach((slide, i) => {
        slide.setAttribute('aria-hidden', String(i !== currentIndex));
      });
      Array.from(dots?.children || []).forEach((dot, i) => {
        const active = i === currentIndex;
        dot.classList.toggle('active', active);
        if (dot.tagName === 'BUTTON') dot.setAttribute('aria-pressed', String(active));
      });
      onChange?.(currentIndex, manual);
    }

    function stop() {
      clearInterval(timer);
      timer = null;
    }

    function start() {
      stop();
      if (track.children.length < 2 || !visible || document.hidden || touch) return;
      timer = setInterval(() => {
        const next = nextAutoIndex(currentIndex);
        if (next != null && next !== currentIndex) show(next, false);
      }, 3500);
    }

    function select(index, manual = true) {
      if (manual && !canNavigate()) return;
      show(index, manual);
      start();
    }

    section.addEventListener('touchstart', event => {
      const control = event.target.closest('button,input,a');
      if (event.touches.length !== 1 || (control && !control.hasAttribute('data-carousel-step'))) return;
      const point = event.touches[0];
      touch = {id: point.identifier, x: point.clientX, y: point.clientY};
      stop();
    }, {passive: true});
    section.addEventListener('touchend', event => {
      if (!touch) return;
      const point = Array.from(event.changedTouches).find(t => t.identifier === touch.id);
      if (!point) return;
      const dx = touch.x - point.clientX, dy = touch.y - point.clientY;
      touch = null;
      if (canNavigate() && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
        // A horizontal swipe on a slide button must not also activate its tap.
        if (event.cancelable && event.target.closest('[data-carousel-step]')) event.preventDefault();
        show(currentIndex + (dx > 0 ? 1 : -1), true);
      }
      start();
    }, {passive: false});
    section.addEventListener('touchcancel', () => { touch = null; start(); }, {passive: true});
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        start();
      }).observe(section);
    }
    document.addEventListener('visibilitychange', start);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', start);
    return {get index() { return currentIndex; }, select, start, stop};
  }
};
