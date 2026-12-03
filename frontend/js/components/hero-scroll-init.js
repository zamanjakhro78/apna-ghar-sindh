(function () {
  try {
    var c = navigator.connection || {};
    var rm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!rm && !c.saveData) document.documentElement.classList.add('hs-scrub');
  } catch (e) {}
})();
