/**
 * The flight range picker shared by the Aerodynamics and Wind tabs.
 *
 * The altitude profile on the left and the flight sections beside it are one control: both decide
 * which part of the flight the fit runs on, and picking a section replaces the brushed band. Each
 * tab supplies what its fit does with the range; this module owns the strip and the section buttons
 * so the two tabs behave the same way. The swoop section belongs to the map, where it selects a
 * stretch of track, not to a fit.
 */
window.rangePicker = (function () {
  var SECTIONS = ['all', 'plane', 'jump', 'freefall', 'canopy'];

  function create(config) {
    var strip = null;
    var stripElement = config.stripElement || null;
    var stagesElement = config.stagesElement || null;
    var clearElement = config.clearElement || null;
    var prefix = config.prefix || 'section-';
    var names = config.names || SECTIONS;
    var spans = config.spans || {};
    var active = config.active || null;
    var enabled = config.enabled === undefined ? true : !!config.enabled;
    var onRange = typeof config.onRange === 'function' ? config.onRange : function () {};
    var onStage = typeof config.onStage === 'function' ? config.onStage : function () {};
    var onClear = typeof config.onClear === 'function' ? config.onClear : function () {};
    var canClear =
      typeof config.canClear === 'function'
        ? config.canClear
        : function () {
            return false;
          };

    function ensureStrip() {
      if (strip || !stripElement || typeof window.createAltitudeStrip !== 'function') return strip;
      strip = window.createAltitudeStrip({
        element: stripElement,
        xs: config.xs || [],
        altitude: config.altitude || [],
        ariaLabel: config.stripLabel || 'Altitude over time, used to pick the range a fit runs on',
        onRange: function (from, to) {
          active = null;
          paintStages();
          if (from === null || to === null) {
            onClear();
            return;
          }
          onRange(from, to);
        },
      });
      return strip;
    }

    function paintStages() {
      Object.keys(spans).forEach(function (id) {
        var button = document.getElementById(prefix + id);
        if (!button) return;
        var selected = active === id;
        button.classList.toggle('toggled', selected);
        button.setAttribute('aria-pressed', selected ? 'true' : 'false');
        button.disabled = !enabled || spans[id] === null;
      });
      if (clearElement) clearElement.disabled = !enabled || !canClear();
    }

    function mountStages() {
      if (!stagesElement || !window.sections) return;
      window.sections.mount(stagesElement, {
        prefix: prefix,
        names: names,
        spans: spans,
        onPick: function (name, span) {
          if (!enabled) return;
          active = name;
          paintStages();
          onStage(name, span);
        },
      });
      paintStages();
    }

    if (clearElement) {
      clearElement.addEventListener('click', function () {
        if (clearElement.disabled) return;
        onClear();
      });
    }

    mountStages();

    return {
      strip: function () {
        return ensureStrip();
      },
      setSpans: function (next) {
        spans = next || {};
        mountStages();
      },
      setActive: function (name) {
        active = name || null;
        paintStages();
      },
      setRange: function (range) {
        var module = ensureStrip();
        if (module) module.setRange(range);
      },
      refresh: paintStages,
      setEnabled: function (flag) {
        enabled = !!flag;
        var module = ensureStrip();
        if (module) module.setEnabled(enabled);
        paintStages();
      },
      clear: function () {
        var module = ensureStrip();
        if (module) module.clearRange();
      },
      resize: function () {
        if (strip) strip.resize();
      },
      arm: function () {
        var module = ensureStrip();
        if (module) module.arm();
      },
    };
  }

  return { create: create };
})();
