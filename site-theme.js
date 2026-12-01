(function () {
  'use strict';
  const listeners = new Set();
  let current;

  function apply(dark) {
    current = dark;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    listeners.forEach(listener => listener(dark));
  }

  function applyOpeningTheme() {
    const beijingHour = (new Date().getUTCHours() + 8) % 24;
    apply(beijingHour < 6 || beijingHour >= 18);
  }

  window.SiteTheme = {
    toggle() { apply(!current); },
    subscribe(listener) { listeners.add(listener); listener(current); }
  };
  applyOpeningTheme();
  window.addEventListener('pageshow', event => {
    if (event.persisted) applyOpeningTheme();
  });
})();
