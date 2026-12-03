/* ============================================================
   Cinematic scroll-driven hero (homepage)
   - Canvas frame renderer, locked to scroll position (no autoplay)
   - Progressive frame loading (first frames → coarse pass → fill-in)
   - Text scenes driven by the same smoothed progress value
   - Vanilla JS, no dependencies. Cleans up on pagehide.
   Enabled only when <html> has .hs-scrub (set in <head> unless
   prefers-reduced-motion / data-saver) — otherwise the static poster
   hero in the markup is what the visitor sees.
   ============================================================ */
(function () {
  'use strict';

  var root = document.querySelector('[data-hero-scroll]');
  if (!root || !document.documentElement.classList.contains('hs-scrub')) return;

  var stage = root.querySelector('.hs__stage');
  var canvas = root.querySelector('.hs__canvas');
  var ctx = canvas && canvas.getContext('2d', { alpha: false });
  if (!stage || !canvas || !ctx) {
    document.documentElement.classList.remove('hs-scrub'); // fall back to static hero
    return;
  }

  var scenes = Array.prototype.slice.call(root.querySelectorAll('.hs__scene'));
  var cue = root.querySelector('.hs__cue');
  var bar = root.querySelector('.hs__progress b');

  /* ---------- Frame set selection ---------- */
  var isMobile = window.matchMedia('(max-width: 768px)').matches;
  var set = isMobile ? 'mobile' : 'desktop';
  var base = root.getAttribute('data-' + set + '-path');
  var total = parseInt(root.getAttribute('data-' + set + '-count'), 10);
  var ext = root.getAttribute('data-ext') || 'webp';
  var pad = parseInt(root.getAttribute('data-pad'), 10) || 4;
  if (!base || !total) {
    document.documentElement.classList.remove('hs-scrub');
    return;
  }

  function src(i) {
    var n = String(i + 1);
    while (n.length < pad) n = '0' + n;
    return base + 'frame-' + n + '.' + ext;
  }

  var frames = new Array(total); // Image objects, filled as they load
  var failed = {};
  var loadedCount = 0;

  /* Load order: first 12 frames, then every 6th (coarse journey), then the rest */
  function buildQueue() {
    var q = [];
    var seen = {};
    function add(i) {
      if (i >= 0 && i < total && !seen[i]) {
        seen[i] = 1;
        q.push(i);
      }
    }
    var i;
    for (i = 0; i < Math.min(12, total); i++) add(i);
    for (i = 0; i < total; i += 6) add(i);
    add(total - 1);
    for (i = 0; i < total; i += 2) add(i);
    for (i = 0; i < total; i++) add(i);
    return q;
  }

  var queue = buildQueue();
  var qPos = 0;
  var inflight = 0;
  var MAX_INFLIGHT = isMobile ? 4 : 6;
  var destroyed = false;

  function pump() {
    while (!destroyed && inflight < MAX_INFLIGHT && qPos < queue.length) {
      loadOne(queue[qPos++]);
    }
  }

  function loadOne(i) {
    inflight++;
    var img = new Image();
    img.decoding = 'async';
    img.onload = function () {
      frames[i] = img;
      loadedCount++;
      inflight--;
      // Redraw if this frame is the one on screen (or nearer than what we showed)
      if (i === currentIndex || drawnIndex < 0 || Math.abs(i - currentIndex) < Math.abs(drawnIndex - currentIndex)) {
        needsDraw = true;
        requestTick();
      }
      pump();
    };
    img.onerror = function () {
      failed[i] = true;
      inflight--;
      pump();
    };
    img.src = src(i);
  }

  /* ---------- Canvas sizing & cover drawing ---------- */
  var cw = 0;
  var ch = 0;
  var drawnIndex = -1;
  var needsDraw = true;

  function resize() {
    var rect = stage.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 1.5);
    var w = Math.max(1, Math.round(rect.width * dpr));
    var h = Math.max(1, Math.round(rect.height * dpr));
    // No visual gain beyond the source resolution — cap fill cost
    var maxW = isMobile ? 900 : 1600;
    if (w > maxW) {
      h = Math.round((h * maxW) / w);
      w = maxW;
    }
    if (w !== cw || h !== ch) {
      cw = canvas.width = w;
      ch = canvas.height = h;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      drawnIndex = -1;
      needsDraw = true;
    }
  }

  function nearestLoaded(i) {
    if (frames[i]) return i;
    for (var d = 1; d < total; d++) {
      if (i - d >= 0 && frames[i - d]) return i - d;
      if (i + d < total && frames[i + d]) return i + d;
    }
    return -1;
  }

  function draw(i) {
    var k = nearestLoaded(i);
    if (k < 0) return;
    if (k === drawnIndex && !needsDraw) return;
    var img = frames[k];
    var iw = img.naturalWidth;
    var ih = img.naturalHeight;
    if (!iw || !ih) return;
    // "cover": fill the stage, keep aspect ratio, centre-crop — never stretch
    var s = Math.max(cw / iw, ch / ih);
    var dw = iw * s;
    var dh = ih * s;
    ctx.drawImage(img, (cw - dw) / 2, (ch - dh) / 2, dw, dh);
    drawnIndex = k;
    needsDraw = false;
  }

  /* ---------- Text scenes ---------- */
  // [fadeInStart, fullyIn, fadeOutStart, fullyOut] in scroll progress (0..1)
  var WINDOWS = [
    [-1, 0, 0.15, 0.23],
    [0.27, 0.34, 0.45, 0.52],
    [0.55, 0.62, 0.72, 0.79],
    [0.82, 0.89, 2, 3]
  ];
  var sceneState = scenes.map(function () {
    return { o: -1, y: 0 };
  });

  function ease(t) {
    return t * t * (3 - 2 * t);
  }

  function updateScenes(p) {
    for (var i = 0; i < scenes.length; i++) {
      var w = WINDOWS[i];
      var o;
      var y;
      if (p < w[1]) {
        var t = Math.max(0, Math.min(1, (p - w[0]) / (w[1] - w[0])));
        o = ease(t);
        y = (1 - t) * 30;
      } else if (p <= w[2]) {
        o = 1;
        y = 0;
      } else {
        var u = Math.max(0, Math.min(1, (p - w[2]) / (w[3] - w[2])));
        o = 1 - ease(u);
        y = -u * 22;
      }
      var st = sceneState[i];
      var oo = Math.round(o * 1000) / 1000;
      var yy = Math.round(y * 10) / 10;
      if (oo !== st.o || yy !== st.y) {
        st.o = oo;
        st.y = yy;
        var el = scenes[i];
        el.style.opacity = oo;
        el.style.transform = 'translate3d(0,' + yy + 'px,0)';
        el.classList.toggle('is-on', oo > 0.01);
      }
    }
  }

  /* ---------- Scroll → progress → render loop ---------- */
  var target = 0;
  var current = 0;
  var currentIndex = 0;
  var lastDir = 1;
  var lastDecodeAt = -99;
  var rafId = 0;
  var lastT = 0;

  function readTarget() {
    var rect = root.getBoundingClientRect();
    var range = root.offsetHeight - stage.offsetHeight;
    // Stage pins at `top: var(--hs-nav)`, so progress is measured from that line
    var pinTop = parseFloat(getComputedStyle(stage).top) || 0;
    target = range > 0 ? Math.max(0, Math.min(1, (pinTop - rect.top) / range)) : 0;
  }

  function requestTick() {
    if (!rafId && !destroyed) rafId = requestAnimationFrame(tick);
  }

  function tick(now) {
    rafId = 0;
    if (destroyed) return;
    readTarget();

    // Time-based easing → same feel at 60Hz / 120Hz. Small lag = cinematic glide.
    var dt = lastT ? Math.min(now - lastT, 64) : 16;
    lastT = now;
    var diff = target - current;
    if (Math.abs(diff) < 0.0003) {
      current = target;
    } else {
      current += diff * (1 - Math.exp(-dt / 70));
    }

    var idx = Math.round(current * (total - 1));
    if (idx !== currentIndex) {
      lastDir = idx > currentIndex ? 1 : -1;
      currentIndex = idx;
    }
    draw(currentIndex);
    warmDecode();
    updateScenes(current);
    if (bar) bar.style.transform = 'scaleX(' + current.toFixed(4) + ')';
    if (cue) cue.style.opacity = String(Math.max(0, 1 - current * 14));

    if (current !== target || needsDraw) {
      rafId = requestAnimationFrame(tick);
    } else {
      lastT = 0; // settled — sleep until next scroll/resize
    }
  }

  // Hint the browser to decode the next few frames in scroll direction
  function warmDecode() {
    if (Math.abs(currentIndex - lastDecodeAt) < 4) return;
    lastDecodeAt = currentIndex;
    for (var d = 3; d <= 8; d += 1) {
      var k = currentIndex + d * lastDir;
      var im = frames[k];
      if (im && im.decode) im.decode().catch(function () {});
    }
  }

  function onScroll() {
    requestTick();
  }

  var resizeRaf = 0;
  function onResize() {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(function () {
      resizeRaf = 0;
      resize();
      requestTick();
    });
  }

  /* ---------- Boot ---------- */
  resize();
  readTarget();
  current = target; // restore position correctly after reload / anchor jump
  currentIndex = Math.round(current * (total - 1));
  pump();
  requestTick();

  window.addEventListener('scroll', onScroll, { passive: true });
  var ro = null;
  if (window.ResizeObserver) {
    ro = new ResizeObserver(onResize);
    ro.observe(stage);
  } else {
    window.addEventListener('resize', onResize);
  }

  /* ---------- Cleanup ---------- */
  function destroy() {
    if (destroyed) return;
    destroyed = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pagehide', destroy);
    if (ro) ro.disconnect();
    frames.length = 0;
  }
  window.addEventListener('pagehide', destroy);

  // Small hook for tests / debugging
  root.__hero = {
    get loaded() { return loadedCount; },
    get total() { return total; },
    get failed() { return Object.keys(failed).length; },
    get index() { return currentIndex; },
    get set() { return set; },
    destroy: destroy
  };
})();
