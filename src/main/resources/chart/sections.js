/*
 * The six flight sections every tab offers, computed once from the markers already carried by the
 * page: All flight (takeoff to landing, else the data edges), Plane, Jump (exit to landing),
 * Freefall, Canopy and Swoop (turn initiation to stop). A section whose boundary is missing is
 * disabled instead of guessed.
 */
window.sections = (function () {
  var NAMES = [
    ['all', 'All flight', 'The flight from takeoff to landing, or the whole recording when either is missing.'],
    ['plane', 'Plane', 'The ride in the aircraft, from takeoff to exit.'],
    ['jump', 'Jump', 'The jump itself, from exit to landing.'],
    ['freefall', 'Freefall', 'From exit to canopy opening.'],
    ['canopy', 'Canopy', 'From canopy opening to landing.'],
    ['swoop', 'Swoop', 'From turn initiation to landing; the recording usually stops after touchdown.'],
  ];

  function markerTimes(option) {
    var marks = {};
    var series = (option && option.series) || [];
    for (var s = 0; s < series.length; s++) {
      var data = series[s].data || [];
      for (var i = 0; i < data.length; i++) {
        var item = data[i];
        if (Array.isArray(item) || !item || !item.name) continue;
        marks[item.name] = item.value ? item.value[0] : null;
      }
      if (Object.keys(marks).length > 0) break;
    }
    return marks;
  }

  function pair(from, to) {
    if (from === null || from === undefined || to === null || to === undefined) return null;
    return [Math.min(from, to), Math.max(from, to)];
  }

  /** Sections of a chart surface, in the same seconds the chart plots. */
  function spansFromChart(option, xs) {
    var marks = markerTimes(option);
    var start = xs[0];
    var end = xs[xs.length - 1];
    var takeoff = marks.Takeoff;
    var exit = marks.Exit;
    var canopy = marks.Canopy;
    var landing = marks.Landing;
    var turn = marks['Turn initiation'];
    var stop = marks.Stop === undefined ? landing : marks.Stop;
    return {
      all: pair(takeoff === undefined ? start : takeoff, landing === undefined ? end : landing) || [start, end],
      plane: pair(takeoff, exit),
      jump: pair(exit, landing),
      freefall: pair(exit, canopy),
      canopy: pair(canopy, landing),
      swoop: pair(turn, stop),
    };
  }

  /** Sections of the map payload, in track indices. */
  function spansFromMap(payload) {
    var marks = {};
    (payload.events || []).forEach(function (event) {
      marks[event.n] = event.i;
    });
    var start = 0;
    var end = (payload.track || []).length - 1;
    var takeoff = marks.Takeoff;
    var exit = marks.Exit;
    var canopy = marks.Canopy;
    var landing = marks.Landing;
    var turn = marks['Turn initiation'];
    var stop = marks.Stop === undefined ? landing : marks.Stop;
    return {
      all: pair(takeoff === undefined ? start : takeoff, landing === undefined ? end : landing) || [start, end],
      plane: pair(takeoff, exit),
      jump: pair(exit, landing),
      freefall: pair(exit, canopy),
      canopy: pair(canopy, landing),
      swoop: pair(turn, stop),
    };
  }

  /** Index of the sample nearest to an x value, for surfaces that work in samples. */
  function nearestIndex(xs, x) {
    if (x <= xs[0]) return 0;
    if (x >= xs[xs.length - 1]) return xs.length - 1;
    var lo = 0;
    var hi = xs.length - 1;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    return Math.abs(xs[hi] - x) < Math.abs(xs[lo] - x) ? hi : lo;
  }

  /** Renders the six buttons into a host and calls back with the chosen section. */
  function mount(host, config) {
    if (!host) return;
    var spans = config.spans || {};
    var names = Array.isArray(config.names) ? config.names : null;
    host.innerHTML = '';
    host.className = host.className.indexOf('sections') >= 0 ? host.className : host.className + ' sections';
    NAMES.forEach(function (entry) {
      var name = entry[0];
      if (names && names.indexOf(name) < 0) return;
      var span = spans[name] || null;
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'pill set section-button';
      button.id = (config.prefix || 'section-') + name;
      button.textContent = entry[1];
      button.title = span === null ? entry[1] + ' is not available in this flight.' : entry[2];
      button.setAttribute('aria-pressed', 'false');
      button.disabled = span === null;
      if (config.active === name) button.classList.add('active');
      if (span !== null) {
        button.addEventListener('click', function () {
          if (typeof config.onPick === 'function') config.onPick(name, span);
        });
      }
      host.appendChild(button);
    });
    if (window.__applyTooltips) window.__applyTooltips(host);
  }

  return { NAMES: NAMES, spansFromChart: spansFromChart, spansFromMap: spansFromMap, nearestIndex: nearestIndex, mount: mount };
})();
