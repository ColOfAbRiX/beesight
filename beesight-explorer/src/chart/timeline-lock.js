/**
 * Keeps the time range shared across the Timeline chart, the Map track highlight, the Wind altitude
 * range and the Aerodynamics altitude range when "Lock timelines" is ticked in Settings.
 *
 * Each surface reports its own changes here; this module fans the range out to the other surfaces and
 * keeps the last touched range for when the lock is ticked again. With the lock off every surface keeps
 * its own range and the Map shows the complete track.
 */
window.timelineLock = (function () {
  var TOLERANCE = 0.05;
  var SYNC_DELAY = 500;
  var state = { range: null, lastRange: null, touched: false };
  var pending = null;
  var syncTimer = null;

  function checkbox() {
    return document.getElementById('lock-timelines');
  }

  function isLocked() {
    var box = checkbox();
    return box ? !!box.checked : true;
  }

  function normalize(from, to) {
    return { from: Math.min(from, to), to: Math.max(from, to) };
  }

  function same(a, b) {
    if (!a || !b) return false;
    return Math.abs(a.from - b.from) <= TOLERANCE && Math.abs(a.to - b.to) <= TOLERANCE;
  }

  function chartDomain() {
    return typeof window.chartDomain === 'function' ? window.chartDomain() : null;
  }

  function fullRange() {
    var domain = chartDomain();
    return domain ? { from: domain[0], to: domain[1] } : null;
  }

  function setTimeline(range) {
    if (typeof window.setChartWindow === 'function') window.setChartWindow(range.from, range.to);
  }

  function setWind(range) {
    if (typeof window.windSetLockedRange === 'function') window.windSetLockedRange(range.from, range.to);
  }

  function setPolar(range) {
    if (typeof window.polarSetLockedRange === 'function') window.polarSetLockedRange(range.from, range.to);
  }

  function paintMap(range) {
    if (typeof window.applyMapWindow !== 'function') return;
    if (!range) {
      window.applyMapWindow(-1, -1);
      return;
    }
    var mapped = typeof window.mapRangeFor === 'function' ? window.mapRangeFor(range.from, range.to) : null;
    if (mapped) window.applyMapWindow(mapped[0], mapped[1]);
    else window.applyMapWindow(-1, -1);
  }

  function applyAll(origin, range) {
    if (origin !== 'timeline') setTimeline(range);
    if (origin !== 'wind') setWind(range);
    if (origin !== 'polar') setPolar(range);
    paintMap(range);
  }

  function cancelPending() {
    if (syncTimer !== null) clearTimeout(syncTimer);
    syncTimer = null;
    pending = null;
  }

  function flushPending() {
    syncTimer = null;
    var job = pending;
    pending = null;
    if (!job || !isLocked()) return;
    applyAll(job.origin, job.range);
  }

  function scheduleSync(origin, range) {
    pending = { origin: origin, range: range };
    if (syncTimer !== null) clearTimeout(syncTimer);
    syncTimer = setTimeout(flushPending, SYNC_DELAY);
  }

  function fromSurface(origin, from, to) {
    var cleared = from === null || from === undefined || to === null || to === undefined || !isFinite(from) || !isFinite(to);
    var range = cleared ? null : normalize(from, to);
    state.touched = true;
    state.lastRange = range;
    if (!isLocked()) return;
    var target = range || fullRange();
    if (!target) return;
    if (same(state.range, target)) return;
    state.range = target;
    scheduleSync(cleared ? null : origin, target);
  }

  function onLockChange() {
    cancelPending();
    if (!isLocked()) {
      if (typeof window.applyMapWindow === 'function') window.applyMapWindow(-1, -1);
      return;
    }
    var target = state.touched
      ? state.lastRange || fullRange()
      : typeof window.chartWindow === 'function'
        ? (function () {
            var span = window.chartWindow();
            return span ? { from: span[0], to: span[1] } : fullRange();
          })()
        : fullRange();
    if (!target) return;
    state.range = target;
    applyAll(null, target);
  }

  return {
    init: function () {
      var box = checkbox();
      if (box) box.addEventListener('change', onLockChange);
    },
    isLocked: isLocked,
    currentRange: function () {
      return state.range;
    },
    fullRange: fullRange,
    timelineChanged: function (from, to) {
      fromSurface('timeline', from, to);
    },
    fromWind: function (from, to) {
      fromSurface('wind', from, to);
    },
    fromPolar: function (from, to) {
      fromSurface('polar', from, to);
    },
    applyToWind: function () {
      if (!isLocked() || !state.range) return;
      setWind(state.range);
    },
  };
})();
