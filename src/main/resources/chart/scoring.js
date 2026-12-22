/**
 * Actual scoring panels for the report page: the competition window and the maximum flare.
 *
 * Both scores are computed on the recorded track only (no simulation, no optimisation), following
 * FlySight Viewer's PPC scoring window and flare scoring, and both are shaded on the Timeline via
 * window.applyScoringOverlay.
 */
(function () {
  var DEFAULT_TOP = 2500;
  var DEFAULT_BOTTOM = 1500;
  var DEFAULT_CUTOFF = 1000;
  var SHIFT_STEP = 10;
  var WGS84_A = 6378137;
  var WGS84_F = 1 / 298.257223563;

  var state = {
    top: DEFAULT_TOP,
    bottom: DEFAULT_BOTTOM,
    cutoff: DEFAULT_CUTOFF,
    showWindow: false,
    showFlare: false,
    positions: null,
  };

  //  Units and page values  //

  function units() {
    if (typeof window.chartValues === 'function') return window.chartValues();
    return { heightUnit: 'm', speedUnit: 'm/s', ground: 0, exit: 0 };
  }

  function heightFactor() {
    return units().heightUnit === 'ft' ? 3.28084 : 1;
  }

  function speedFactor() {
    var unit = units().speedUnit;
    if (unit === 'km/h') return 3.6;
    if (unit === 'mph') return 2.23694;
    return 1;
  }

  function allSeries() {
    if (typeof window.chartSeries !== 'function') return [];
    return window.chartSeries() || [];
  }

  function seriesNamed(name) {
    var found = null;
    allSeries().forEach(function (series) {
      if (!found && series && series.name === name) found = series;
    });
    return found;
  }

  function columns() {
    var series = seriesNamed('Altitude (m)');
    if (!series || !Array.isArray(series.data)) return null;
    var xs = [];
    var alt = [];
    series.data.forEach(function (item) {
      if (Array.isArray(item) && isFinite(item[0]) && isFinite(item[1])) {
        xs.push(item[0]);
        alt.push(item[1]);
      }
    });
    if (xs.length < 2) return null;
    return { xs: xs, alt: alt };
  }

  //  Geometry  //

  function positionAt(x) {
    var positions = state.positions;
    var data = columns();
    if (!positions || !data) return null;
    var xs = data.xs;
    if (positions.lat.length !== xs.length || positions.lon.length !== xs.length) return null;
    if (x <= xs[0]) return { lat: positions.lat[0], lon: positions.lon[0] };
    var last = xs.length - 1;
    if (x >= xs[last]) return { lat: positions.lat[last], lon: positions.lon[last] };
    var lo = 0;
    var hi = last;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (xs[mid] <= x) lo = mid;
      else hi = mid;
    }
    var f = (x - xs[lo]) / (xs[hi] - xs[lo]);
    return {
      lat: positions.lat[lo] + f * (positions.lat[hi] - positions.lat[lo]),
      lon: positions.lon[lo] + f * (positions.lon[hi] - positions.lon[lo]),
    };
  }

  /** WGS84 geodesic distance in metres (Vincenty inverse). */
  function geodesic(lat1, lon1, lat2, lon2) {
    if (!isFinite(lat1) || !isFinite(lon1) || !isFinite(lat2) || !isFinite(lon2)) return NaN;
    var a = WGS84_A;
    var f = WGS84_F;
    var b = (1 - f) * a;
    var rad = Math.PI / 180;
    var phi1 = lat1 * rad;
    var phi2 = lat2 * rad;
    var L = (lon2 - lon1) * rad;
    var tanU1 = (1 - f) * Math.tan(phi1);
    var tanU2 = (1 - f) * Math.tan(phi2);
    var cosU1 = 1 / Math.sqrt(1 + tanU1 * tanU1);
    var sinU1 = tanU1 * cosU1;
    var cosU2 = 1 / Math.sqrt(1 + tanU2 * tanU2);
    var sinU2 = tanU2 * cosU2;
    var lambda = L;
    var lambdaP;
    var iterations = 0;
    var sinSigma;
    var cosSigma;
    var sigma;
    var sinAlpha;
    var cosSqAlpha;
    var cos2SigmaM;
    do {
      var sinLambda = Math.sin(lambda);
      var cosLambda = Math.cos(lambda);
      var t1 = cosU2 * sinLambda;
      var t2 = cosU1 * sinU2 - sinU1 * cosU2 * cosLambda;
      sinSigma = Math.sqrt(t1 * t1 + t2 * t2);
      if (sinSigma === 0) return 0;
      cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLambda;
      sigma = Math.atan2(sinSigma, cosSigma);
      sinAlpha = (cosU1 * cosU2 * sinLambda) / sinSigma;
      cosSqAlpha = 1 - sinAlpha * sinAlpha;
      cos2SigmaM = cosSqAlpha === 0 ? 0 : cosSigma - (2 * sinU1 * sinU2) / cosSqAlpha;
      var C = (f / 16) * cosSqAlpha * (4 + f * (4 - 3 * cosSqAlpha));
      lambdaP = lambda;
      lambda =
        L +
        (1 - C) * f * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM)));
    } while (Math.abs(lambda - lambdaP) > 1e-12 && ++iterations < 100);
    if (iterations >= 100) return NaN;
    var uSq = (cosSqAlpha * (a * a - b * b)) / (b * b);
    var A = 1 + (uSq / 16384) * (4096 + uSq * (-768 + uSq * (320 - 175 * uSq)));
    var B = (uSq / 1024) * (256 + uSq * (-128 + uSq * (74 - 47 * uSq)));
    var deltaSigma =
      B *
      sinSigma *
      (cos2SigmaM +
        (B / 4) *
          (cosSigma * (-1 + 2 * cos2SigmaM * cos2SigmaM) -
            (B / 6) * cos2SigmaM * (-3 + 4 * sinSigma * sinSigma) * (-3 + 4 * cos2SigmaM * cos2SigmaM)));
    return b * A * (sigma - deltaSigma);
  }

  function crossingX(xs, agl, index, level) {
    var z1 = agl[index - 1];
    var z2 = agl[index];
    var x1 = xs[index - 1];
    var x2 = xs[index];
    if (z2 === z1) return x2;
    return x1 + ((level - z1) * (x2 - x1)) / (z2 - z1);
  }

  /** FlySight Viewer's PPC competition window: the first descent through top..bottom after exit. */
  function windowScore(xs, agl, exitX, top, bottom) {
    var bottomIdx = -1;
    var topIdx = -1;
    var foundBottom = false;
    var foundTop = false;
    for (var i = xs.length - 1; i >= 0; i--) {
      var z = agl[i];
      if (z < bottom) {
        bottomIdx = i;
        foundBottom = true;
      }
      if (z < top) {
        topIdx = i;
        foundTop = false;
      }
      if (z > top) foundTop = true;
      if (xs[i] < exitX) break;
    }
    if (!(foundBottom && foundTop) || bottomIdx <= 0 || topIdx <= 0) return null;
    var xBottom = crossingX(xs, agl, bottomIdx, bottom);
    var xTop = crossingX(xs, agl, topIdx, top);
    if (!isFinite(xBottom) || !isFinite(xTop) || !(xBottom > xTop)) return null;
    var time = xBottom - xTop;
    var from = positionAt(xTop);
    var to = positionAt(xBottom);
    var distance = from && to ? geodesic(from.lat, from.lon, to.lat, to.lon) : NaN;
    return { xTop: xTop, xBottom: xBottom, time: time, distance: distance };
  }

  /** FlySight Viewer's Maximum Flare: the highest uninterrupted rise above the cutoff after exit. */
  function flareScore(xs, agl, exitX, cutoff) {
    var n = xs.length;
    if (n === 0) return null;
    var dpTop = 0;
    var dpBottom = 0;
    var dpPrev = 0;
    var bottom = 0;
    var top = 0;
    var hBottom = 0;
    var hTop = 0;
    for (var i = n - 1; i >= 0; i--) {
      if (i === n - 1 || agl[i] < cutoff) {
        dpTop = i;
        dpBottom = i;
        dpPrev = i;
      }
      if (agl[i] < agl[dpPrev]) {
        bottom = i;
        hBottom = agl[i];
      } else {
        bottom = top = i;
        hBottom = hTop = agl[i];
      }
      if (hTop - hBottom > agl[dpTop] - agl[dpBottom]) {
        dpTop = top;
        dpBottom = bottom;
      }
      dpPrev = i;
      if (xs[i] < exitX) break;
    }
    if (!(agl[dpTop] > agl[dpBottom])) return null;
    return {
      gain: agl[dpTop] - agl[dpBottom],
      bottom: agl[dpBottom],
      top: agl[dpTop],
      xBottom: xs[dpBottom],
      xTop: xs[dpTop],
    };
  }

  function compute() {
    var data = columns();
    if (!data) return null;
    var values = units();
    var ground = isFinite(values.ground) ? values.ground : 0;
    var exitX = isFinite(values.exit) ? values.exit : 0;
    var agl = data.alt.map(function (value) { return value - ground; });
    var win = isFinite(state.top) && isFinite(state.bottom) && state.top > state.bottom
      ? windowScore(data.xs, agl, exitX, state.top, state.bottom)
      : null;
    var flare = isFinite(state.cutoff) ? flareScore(data.xs, agl, exitX, state.cutoff) : null;
    return { ground: ground, win: win, flare: flare };
  }

  //  Readouts  //

  function setText(id, text) {
    var node = document.getElementById(id);
    if (node) node.textContent = text;
  }

  function grouped(value) {
    return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatTime(seconds) {
    return Number(seconds.toFixed(1)) + ' s';
  }

  function formatDistance(metres) {
    if (units().heightUnit === 'ft') return (metres * 3.28084 / 5280).toFixed(2) + ' mi';
    return (metres / 1000).toFixed(2) + ' km';
  }

  function formatSpeed(metresPerSecond) {
    return Number((metresPerSecond * speedFactor()).toPrecision(4)) + ' ' + units().speedUnit;
  }

  function formatGain(metres) {
    var value = metres * heightFactor();
    var text = Math.abs(value) >= 100 ? grouped(value) : String(Number(value.toFixed(1)));
    return text + ' ' + units().heightUnit;
  }

  function paint() {
    var result = compute();
    paintInputs();
    var win = result ? result.win : null;
    var flare = result ? result.flare : null;
    setText('scoring-time', win && isFinite(win.time) ? formatTime(win.time) : 'n/a');
    setText('scoring-distance', win && isFinite(win.distance) ? formatDistance(win.distance) : 'n/a');
    setText(
      'scoring-speed',
      win && isFinite(win.distance) && win.time > 0 ? formatSpeed(win.distance / win.time) : 'n/a',
    );
    setText('flare-gain', flare ? formatGain(flare.gain) : 'n/a');
    var overlays = [];
    if (result) {
      if (win && state.showWindow) {
        overlays.push({
          startX: win.xTop,
          endX: win.xBottom,
          lines: [state.bottom + result.ground, state.top + result.ground],
        });
      }
      if (flare && state.showFlare) {
        overlays.push({
          startX: flare.xBottom,
          endX: flare.xTop,
          lines: [flare.bottom + result.ground, flare.top + result.ground],
        });
      }
    }
    if (typeof window.applyScoringOverlay === 'function') window.applyScoringOverlay(overlays);
  }

  function paintInputs() {
    var factor = heightFactor();
    var topInput = document.getElementById('scoring-top');
    var bottomInput = document.getElementById('scoring-bottom');
    var cutoffInput = document.getElementById('flare-cutoff');
    if (topInput) topInput.value = Number((state.top * factor).toFixed(2));
    if (bottomInput) bottomInput.value = Number((state.bottom * factor).toFixed(2));
    if (cutoffInput) cutoffInput.value = Number((state.cutoff * factor).toFixed(2));
    var unit = units().heightUnit;
    ['scoring-top-unit', 'scoring-bottom-unit', 'flare-cutoff-unit'].forEach(function (id) {
      var node = document.getElementById(id);
      if (node) node.textContent = unit;
    });
  }

  //  Controls  //

  function bind(id, type, handler) {
    var node = document.getElementById(id);
    if (node) node.addEventListener(type, handler);
  }

  function readNumber(id) {
    var node = document.getElementById(id);
    if (!node || String(node.value).trim() === '') return NaN;
    var value = Number(node.value);
    return isFinite(value) ? value : NaN;
  }

  function wire() {
    bind('scoring-top', 'change', function () {
      var value = readNumber('scoring-top');
      if (isFinite(value)) state.top = value / heightFactor();
      paint();
    });
    bind('scoring-bottom', 'change', function () {
      var value = readNumber('scoring-bottom');
      if (isFinite(value)) state.bottom = value / heightFactor();
      paint();
    });
    bind('flare-cutoff', 'change', function () {
      var value = readNumber('flare-cutoff');
      if (isFinite(value)) state.cutoff = value / heightFactor();
      paint();
    });
    bind('scoring-preset-fai', 'click', function () {
      state.top = DEFAULT_TOP;
      state.bottom = DEFAULT_BOTTOM;
      paint();
    });
    bind('scoring-shift-down', 'click', function () {
      state.top -= SHIFT_STEP;
      state.bottom -= SHIFT_STEP;
      paint();
    });
    bind('scoring-shift-up', 'click', function () {
      state.top += SHIFT_STEP;
      state.bottom += SHIFT_STEP;
      paint();
    });
    bind('scoring-show-timeline', 'change', function (event) {
      state.showWindow = !!event.target.checked;
      paint();
    });
    bind('flare-show-timeline', 'change', function (event) {
      state.showFlare = !!event.target.checked;
      paint();
    });
  }

  //  Positions payload  //

  function loadPositions() {
    if (typeof positionsGz === 'undefined' || !positionsGz) return Promise.resolve(null);
    try {
      var bytes = Uint8Array.from(atob(positionsGz), function (c) { return c.charCodeAt(0); });
      var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Response(stream)
        .text()
        .then(function (text) {
          var json = JSON.parse(text);
          if (!json || !Array.isArray(json.lat) || !Array.isArray(json.lon) || json.lat.length !== json.lon.length) {
            return null;
          }
          return { lat: json.lat, lon: json.lon };
        })
        .catch(function () {
          return null;
        });
    } catch (error) {
      return Promise.resolve(null);
    }
  }

  window.initScoring = function initScoring() {
    var polarTab = document.getElementById('tabbtn-polar');
    if (!polarTab || polarTab.disabled) return;
    wire();
    window.addEventListener('beesight-refs', paint);
    window.addEventListener('beesight-units', paint);
    paint();
    loadPositions().then(function (positions) {
      state.positions = positions;
      paint();
    });
  };

  /** Test hook: the current window, cutoff and the scores they produce. */
  window.scoringDebug = function () {
    var result = compute();
    return {
      top: state.top,
      bottom: state.bottom,
      cutoff: state.cutoff,
      showWindow: state.showWindow,
      showFlare: state.showFlare,
      positions: !!state.positions,
      window: result && result.win
        ? { time: result.win.time, distance: result.win.distance, xTop: result.win.xTop, xBottom: result.win.xBottom }
        : null,
      flare: result && result.flare ? result.flare : null,
    };
  };
})();
