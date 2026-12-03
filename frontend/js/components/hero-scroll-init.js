/* Runs in <head> (external file so it works under Helmet's default CSP).
   Enables the scroll-scrub hero unless the visitor prefers reduced motion or
   has data-saver on — otherwise the static poster hero stays. */
(function () {
  try {
    var c = navigator.connection || {};
    var rm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!rm && !c.saveData) document.documentElement.classList.add('hs-scrub');
  } catch (e) {}
})();
