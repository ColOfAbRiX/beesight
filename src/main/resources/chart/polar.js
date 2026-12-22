/**
 * Drag polar for the report page.
 *
 * The page already carries every sample's speeds; this tab fits the classic glide polar
 * V_s = A*V^3 + B/V on the steady ones and draws it twice: as the aerodynamic drag polar (lift coefficient
 * against drag coefficient)
 * and as the speed polar (sink rate against horizontal speed).
 */
(function () {
  var GRAVITY = 9.80665;
  var SEA_LEVEL_PRESSURE = 101325;
  var LAPSE_RATE = 0.0065;
  var SEA_LEVEL_TEMPERATURE = 288.15;
  var MOLAR_MASS_DRY_AIR = 0.0289644;
  var GAS_CONSTANT = 8.31447;

  var ALTITUDE_SERIES = 'Altitude (m)';
  var HORIZONTAL_SERIES = 'Horizontal speed (m/s)';
  var VERTICAL_SERIES = 'Vertical speed (m/s)';
  var TOTAL_SERIES = 'Total speed (m/s)';
  var COURSE_SERIES = 'Course (deg)';
  var COURSE_RATE_SERIES = 'Course rate (deg/s)';
  var TURN_SERIES = 'Turn rate (deg/s)';
  var ACC_H_SERIES = 'Acceleration H (m/s²)';
  var LIFT_SERIES = 'Lift coefficient';
  var DRAG_SERIES = 'Drag coefficient';

  var CD0_BOUNDS = { min: 0.001, max: 2 };
  var MAXLD_BOUNDS = { min: 0.05, max: 40 };
  var CLMAX_BOUNDS = { min: 0.01, max: 20 };

  var state = {
    view: 'drag',
    stage: null,
    steady: true,
    range: null,
    source: 'auto',
    calibration: null,
    manual: null,
    timelineX: null,
    samplePoints: [],
  };

  var chart = null;
  var picker = null;
  var ring = null;

  //  Units and air  //

  function units() {
    if (typeof window.chartValues === 'function') return window.chartValues();
    return { heightUnit: 'm', speedUnit: 'm/s' };
  }

  function speedFactor() {
    var unit = units().speedUnit;
    if (unit === 'km/h') return 3.6;
    if (unit === 'mph') return 2.2369363;
    return 1;
  }

  function heightFactor() {
    return units().heightUnit === 'ft' ? 3.28084 : 1;
  }

  function airDensity(altitude) {
    var exponent = (GRAVITY * MOLAR_MASS_DRY_AIR) / GAS_CONSTANT / LAPSE_RATE;
    var base = 1 - (LAPSE_RATE * altitude) / SEA_LEVEL_TEMPERATURE;
    var pressure = SEA_LEVEL_PRESSURE * Math.pow(Math.max(base, 0.01), exponent);
    var temperature = SEA_LEVEL_TEMPERATURE - LAPSE_RATE * altitude;
    return pressure / (GAS_CONSTANT / MOLAR_MASS_DRY_AIR) / temperature;
  }

  //  Reading the page series  //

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

  function pairsOf(series) {
    if (!series || !Array.isArray(series.data)) return [];
    return series.data.filter(Array.isArray);
  }

  function valuesByRow(name, xs) {
    var pairs = pairsOf(seriesNamed(name));
    if (pairs.length === 0 || xs.length === 0) return null;
    if (pairs.length === xs.length) {
      return pairs.map(function (pair) { return pair[1]; });
    }
    var byX = {};
    pairs.forEach(function (pair) { byX[String(pair[0])] = pair[1]; });
    return xs.map(function (x) {
      var key = String(x);
      return Object.prototype.hasOwnProperty.call(byX, key) ? byX[key] : NaN;
    });
  }

  function markersOf(series) {
    var found = {};
    var items = series && Array.isArray(series.data) ? series.data : [];
    items.forEach(function (item) {
      if (Array.isArray(item) || !item || !item.name) return;
      if (!Array.isArray(item.value) || item.value.length === 0) return;
      if (!Object.prototype.hasOwnProperty.call(found, item.name)) found[item.name] = item.value[0];
    });
    return found;
  }

  function readColumns() {
    var altitudePairs = pairsOf(seriesNamed(ALTITUDE_SERIES));
    var xs = altitudePairs.map(function (pair) { return pair[0]; });
    return {
      xs: xs,
      altitude: altitudePairs.map(function (pair) { return pair[1]; }),
      horizontal: valuesByRow(HORIZONTAL_SERIES, xs),
      vertical: valuesByRow(VERTICAL_SERIES, xs),
      total: valuesByRow(TOTAL_SERIES, xs),
      course: valuesByRow(COURSE_SERIES, xs),
      courseRate: valuesByRow(COURSE_RATE_SERIES, xs),
      turn: valuesByRow(TURN_SERIES, xs),
      accH: valuesByRow(ACC_H_SERIES, xs),
      lift: valuesByRow(LIFT_SERIES, xs),
      drag: valuesByRow(DRAG_SERIES, xs),
      markers: markersOf(seriesNamed(ALTITUDE_SERIES)),
    };
  }

  //  Stage and sample selection  //

  function stageRanges(xs, markers) {
    var first = xs.length > 0 ? xs[0] : NaN;
    var last = xs.length > 0 ? xs[xs.length - 1] : NaN;
    var takeoff = markers['Takeoff'];
    var exit = markers['Exit'];
    var canopy = markers['Canopy'];
    var landing = isFinite(markers['Landing']) ? markers['Landing'] : last;
    var turn = markers['Turn initiation'];
    var start = isFinite(takeoff) ? takeoff : first;
    var end = isFinite(markers['Landing']) ? landing : last;
    function span(id, from, to) {
      return { id: id, from: from, to: to, enabled: isFinite(from) && isFinite(to) && from <= to };
    }
    return [
      span('all', start, end),
      span('plane', takeoff, exit),
      span('jump', exit, landing),
      span('freefall', exit, canopy),
      span('canopy', canopy, landing),
      span('swoop', turn, landing),
    ];
  }

  function sampleAt(data, index) {
    var vh = data.horizontal ? data.horizontal[index] : NaN;
    var vs = data.vertical ? data.vertical[index] : NaN;
    if (!isFinite(vh) || !isFinite(vs)) return null;
    return {
      x: data.xs[index],
      altitude: isFinite(data.altitude[index]) ? data.altitude[index] : 0,
      vh: vh,
      vs: vs,
      v: Math.sqrt(vh * vh + vs * vs),
      course: data.course ? data.course[index] : NaN,
      cl: data.lift ? data.lift[index] : NaN,
      cd: data.drag ? data.drag[index] : NaN,
    };
  }

  function steadyAt(data, index) {
    var sample = sampleAt(data, index);
    if (!sample) return null;
    if (!(sample.vs > 0.5) || !(sample.vh > 0.5)) return null;
    if (!state.steady) return sample;
    if (data.turn && isFinite(data.turn[index]) && Math.abs(data.turn[index]) > 8) return null;
    if (data.courseRate && isFinite(data.courseRate[index]) && Math.abs(data.courseRate[index]) > 8) return null;
    if (data.accH && isFinite(data.accH[index]) && Math.abs(data.accH[index]) > 3) return null;
    if (data.total && isFinite(data.total[index]) && data.total[index] < 3) return null;
    return sample;
  }

  function meanOf(samples, field) {
    var sum = 0;
    var count = 0;
    samples.forEach(function (sample) {
      var value = sample[field];
      if (!isFinite(value)) return;
      sum += value;
      count += 1;
    });
    return count === 0 ? NaN : sum / count;
  }

  function circularMean(samples) {
    var north = 0;
    var east = 0;
    var count = 0;
    samples.forEach(function (sample) {
      if (!isFinite(sample.course)) return;
      var radians = (sample.course * Math.PI) / 180;
      north += Math.cos(radians);
      east += Math.sin(radians);
      count += 1;
    });
    if (count === 0) return NaN;
    var degrees = (Math.atan2(east, north) * 180) / Math.PI;
    return ((degrees % 360) + 360) % 360;
  }

  //  The polar model  //

  /** Ordinary least squares for y = A*V^2 + B/V^2, where y is the glide tangent tan(gamma). */
  function fitPolar(samples) {
    var s11 = 0;
    var s12 = 0;
    var s22 = 0;
    var s1y = 0;
    var s2y = 0;
    var count = 0;
    var vMin = Infinity;
    var vMax = -Infinity;
    samples.forEach(function (sample) {
      var v = sample.v;
      if (!(v > 0) || !(sample.vh > 0)) return;
      var v2 = v * v;
      var x1 = v2;
      var x2 = 1 / v2;
      var y = sample.vs / sample.vh;
      if (!isFinite(x1) || !isFinite(x2) || !isFinite(y)) return;
      s11 += x1 * x1;
      s12 += x1 * x2;
      s22 += x2 * x2;
      s1y += x1 * y;
      s2y += x2 * y;
      count += 1;
      if (v < vMin) vMin = v;
      if (v > vMax) vMax = v;
    });
    if (count < 12) return { error: 'fewer than 12 steady samples' };
    if (!(vMax - vMin >= 2)) return { error: 'speed range too narrow' };
    var det = s11 * s22 - s12 * s12;
    if (!(det > 0)) return { error: 'fit is not a glide polar (A or B not positive)' };
    var a = (s22 * s1y - s12 * s2y) / det;
    var b = (s11 * s2y - s12 * s1y) / det;
    if (!(a > 0) || !(b > 0)) return { error: 'fit is not a glide polar (A or B not positive)' };
    return { a: a, b: b, count: count };
  }

  function bestGlideSpeed(fit) {
    return Math.pow(fit.b / fit.a, 0.25);
  }

  function minSinkSpeed(fit) {
    return Math.pow(fit.b / (3 * fit.a), 0.25);
  }

  function glideRatio(fit) {
    return 1 / (2 * Math.sqrt(fit.a * fit.b));
  }

  function sinkAt(fit, v) {
    return fit.a * v * v * v + fit.b / v;
  }

  /** The air-relative horizontal and vertical speeds of a glide at total speed V. */
  function geometryAt(fit, v) {
    var tangent = fit.a * v * v + fit.b / (v * v);
    var scale = Math.sqrt(1 + tangent * tangent);
    return { vh: v / scale, vs: (v * tangent) / scale };
  }

  function aeroCalibration(samples) {
    var mass = typeof airData !== 'undefined' && airData && isFinite(airData.jumperMass) ? airData.jumperMass : 90;
    var area = typeof airData !== 'undefined' && airData && isFinite(airData.planformArea) ? airData.planformArea : 2;
    var altitude = meanOf(samples, 'altitude');
    if (!isFinite(altitude) || !(mass > 0) || !(area > 0)) return null;
    var rho = airDensity(altitude);
    if (!(rho > 0)) return null;
    return {
      mass: mass,
      area: area,
      altitude: altitude,
      rho: rho,
      cl: function (v) {
        return (2 * mass * GRAVITY) / (rho * area * v * v);
      },
    };
  }

  function percentile(values, fraction) {
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    if (sorted.length === 0) return NaN;
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * fraction)))];
  }

  /** Percentiles of the measured coefficients of a selection, or null if nothing usable is there. */
  function measuredCalibration(samples) {
    if (!samples || samples.length === 0) return null;
    var cds = [];
    var ratio = [];
    var cls = [];
    samples.forEach(function (sample) {
      var cl = sample.cl;
      var cd = sample.cd;
      if (!isFinite(cl) || !isFinite(cd) || !(cl > 0) || !(cd > 0)) return;
      if (!plausiblePoint(cl, cd)) return;
      cds.push(cd);
      cls.push(cl);
      ratio.push(cl / cd);
    });
    if (cds.length === 0) return null;
    var cd0 = percentile(cds, 0.05);
    var maxLD = percentile(ratio, 0.95);
    var clMax = percentile(cls, 0.98);
    if (!(cd0 > 0) || !(maxLD > 0) || !(clMax > 0)) return null;
    return { cd0: cd0, maxLD: maxLD, clMax: clMax };
  }

  /** The three numbers FlySight uses for a drag polar, read straight off the measured coefficients. */
  function autoCalibration(samples) {
    if (!samples || samples.length < 12) return null;
    return measuredCalibration(samples);
  }

  function activeCalibration() {
    if (state.source === 'manual' && state.manual) return state.manual;
    return state.calibration;
  }

  function curveFromCalibration(calibration) {
    if (!calibration) return [];
    var m = 1 / calibration.maxLD;
    var a = (m * m) / (4 * calibration.cd0);
    var points = [];
    for (var i = 0; i <= 60; i++) {
      var cl = (calibration.clMax * i) / 60;
      points.push([calibration.cd0 + a * cl * cl, cl]);
    }
    return points;
  }

  function windOn() {
    if (typeof window.windActive !== 'function') return false;
    return !!window.windActive();
  }

  function windState(samples) {
    if (typeof window.windAt !== 'function' || !windOn()) return null;
    var altitude = meanOf(samples, 'altitude');
    if (!isFinite(altitude)) return null;
    var vector = window.windAt(altitude);
    if (!vector || !isFinite(vector.north) || !isFinite(vector.east)) return null;
    var course = circularMean(samples);
    if (!isFinite(course)) return null;
    var radians = (course * Math.PI) / 180;
    return {
      north: vector.north,
      east: vector.east,
      course: course,
      w: -(vector.north * Math.cos(radians) + vector.east * Math.sin(radians)),
    };
  }

  function intoWindPoint(fit, samples, wind) {
    if (!wind || samples.length === 0) return null;
    var vMin = Infinity;
    var vMax = -Infinity;
    samples.forEach(function (sample) {
      if (sample.v < vMin) vMin = sample.v;
      if (sample.vh > vMax) vMax = sample.vh;
    });
    if (!isFinite(vMin) || !isFinite(vMax) || !(vMin > 0) || !(vMax > 0)) return null;
    var low = 0.4 * vMin;
    var high = 1.5 * vMax;
    if (!(high > low)) return null;
    var best = null;
    for (var i = 0; i <= 400; i++) {
      var v = low + ((high - low) * i) / 400;
      var point = geometryAt(fit, v);
      if (!(point.vs > 0)) continue;
      var ratio = (point.vh - wind.w) / point.vs;
      if (!isFinite(ratio)) continue;
      if (!best || ratio > best.ratio) {
        best = {
          v: v,
          vh: point.vh,
          vs: point.vs,
          ratio: ratio,
          gain: (1000 * (point.vh - wind.w)) / point.vs,
          w: wind.w,
        };
      }
    }
    return best;
  }

  function withFitCoefficients(coeffs, fit) {
    if (!coeffs || !fit) return;
    coeffs.cd0 = (2 * fit.a * coeffs.mass * GRAVITY) / (coeffs.rho * coeffs.area);
    coeffs.k = (fit.b * coeffs.rho * coeffs.area) / (2 * coeffs.mass * GRAVITY);
  }

  function describe(fit, coeffs, v) {
    var geometry = geometryAt(fit, v);
    var cl = coeffs.cl(v);
    return {
      v: v,
      vh: geometry.vh,
      vs: geometry.vs,
      cl: cl,
      cd: cl * (geometry.vs / geometry.vh),
    };
  }

  function operatingPoints(fit, coeffs, samples, intoWind) {
    var points = [];

    var glide = describe(fit, coeffs, bestGlideSpeed(fit));
    glide.id = 'glide';
    glide.name = 'Best glide';
    glide.gain = (1000 * glide.vh) / glide.vs;
    points.push(glide);

    var sink = describe(fit, coeffs, minSinkSpeed(fit));
    sink.id = 'sink';
    sink.name = 'Min sink';
    sink.gain = 1000 / sink.vs;
    points.push(sink);

    var fastest = null;
    samples.forEach(function (sample) {
      if (!fastest || sample.vh > fastest.vh) fastest = sample;
    });
    if (fastest) {
      var top = describe(fit, coeffs, fastest.v);
      top.id = 'speed';
      top.name = 'Max speed';
      top.vh = fastest.vh;
      top.vs = fastest.vs;
      top.cl = coeffs.cl(fastest.v);
      top.cd = top.cl * (fastest.vs / fastest.vh);
      points.push(top);
    }

    if (intoWind) {
      var cl = coeffs.cl(intoWind.v);
      points.push({
        id: 'wind',
        name: 'Into wind',
        v: intoWind.v,
        vh: intoWind.vh,
        vs: intoWind.vs,
        cl: cl,
        cd: cl * (intoWind.vs / intoWind.vh),
        groundVh: intoWind.vh - intoWind.w,
        gain: intoWind.gain,
      });
    }

    return points;
  }

  //  The fitted window  //

  function inRange(x) {
    if (!state.range) return true;
    return isFinite(x) && x >= state.range.from && x <= state.range.to;
  }

  function collect(range, data) {
    var allSamples = [];
    var samples = [];
    var stageCount = 0;
    data.xs.forEach(function (x, index) {
      if (!(x >= range.from - 1e-9 && x <= range.to + 1e-9)) return;
      if (!inRange(x)) return;
      var sample = sampleAt(data, index);
      if (!sample) return;
      stageCount += 1;
      allSamples.push(sample);
      var steady = steadyAt(data, index);
      if (steady) samples.push(steady);
    });
    return { allSamples: allSamples, samples: samples, stageCount: stageCount };
  }

  function chooseStage(ranges, data) {
    var canopy = ranges.filter(function (range) { return range.id === 'canopy' && range.enabled; })[0];
    if (canopy && !fitPolar(collect(canopy, data).samples).error) return 'canopy';
    var freefall = ranges.filter(function (range) { return range.id === 'freefall' && range.enabled; })[0];
    return freefall ? 'freefall' : 'all';
  }

  function compute() {
    var empty = {
      error: 'No flight metrics in this file.',
      ranges: [],
      samples: [],
      allSamples: [],
      stageCount: 0,
      operating: [],
    };

    var data = readColumns();
    if (data.xs.length === 0 || !data.horizontal || !data.vertical) return empty;

    var ranges = stageRanges(data.xs, data.markers);
    var stageRange = ranges.filter(function (candidate) {
      return candidate.id === state.stage && candidate.enabled;
    })[0];
    if (!stageRange) {
      state.stage = chooseStage(ranges, data);
      stageRange = ranges.filter(function (candidate) { return candidate.id === state.stage; })[0];
    }
    if (!stageRange || !stageRange.enabled) return empty;

    var range = state.range
      ? { id: null, from: state.range.from, to: state.range.to, enabled: true }
      : stageRange;
    var collected = collect(range, data);
    var fitted = fitPolar(collected.samples);
    var fit = fitted.error ? null : fitted;
    var coeffs = aeroCalibration(collected.samples.length > 0 ? collected.samples : collected.allSamples);
    if (fit) withFitCoefficients(coeffs, fit);
    var calibrated = coeffs && isFinite(coeffs.cd0) && isFinite(coeffs.k);
    var reason = fitted.error || (calibrated ? null : 'no mass/area for the coefficient view');
    var wind = fit ? windState(collected.samples) : null;
    var intoWind = fit ? intoWindPoint(fit, collected.samples, wind) : null;
    var operating = calibrated && reason === null
      ? operatingPoints(fit, coeffs, collected.samples, intoWind)
      : [];
    var calibration = autoCalibration(collected.samples) || autoCalibration(collected.allSamples);

    return {
      data: data,
      ranges: ranges,
      rangeId: range.id,
      range: range,
      stageCount: collected.stageCount,
      allSamples: collected.allSamples,
      samples: collected.samples,
      fit: fit,
      coeffs: coeffs,
      wind: wind,
      intoWind: intoWind,
      operating: operating,
      calibration: calibration,
      error: reason,
      bestGlide: operating.filter(function (point) { return point.id === 'glide'; })[0] || null,
      maxSpeed: operating.filter(function (point) { return point.id === 'speed'; })[0] || null,
    };
  }

  //  Chart  //

  function isPoint(point) {
    return Array.isArray(point) && isFinite(point[0]) && isFinite(point[1]);
  }

  /** Keeps the coefficients inside the range a ram-air canopy or a body can produce, so one bad sample cannot flatten the plot. */
  function plausiblePoint(cl, cd) {
    return isFinite(cl) && isFinite(cd) && cl >= 0 && cl <= 60 && cd >= 0 && cd <= 10;
  }

  function scatterValue(point) {
    if (Array.isArray(point)) return isPoint(point) ? point : null;
    return point && Array.isArray(point.value) && isPoint(point.value) ? point.value : null;
  }

  function scatterSeries(name, points, color, size) {
    return {
      name: name,
      type: 'scatter',
      data: points.filter(function (point) { return scatterValue(point) !== null; }),
      symbolSize: size,
      itemStyle: { color: color, opacity: 0.8 },
      emphasis: { disabled: true },
      animation: false,
    };
  }

  function lineSeries(name, points, color, width, style) {
    return {
      name: name,
      type: 'line',
      data: points.filter(isPoint),
      showSymbol: false,
      smooth: false,
      lineStyle: { color: color, width: width, type: style || 'solid' },
      itemStyle: { color: color },
      silent: true,
      animation: false,
    };
  }

  function markerSeries(points) {
    return {
      name: 'Operating points',
      type: 'scatter',
      data: points,
      symbol: 'diamond',
      symbolSize: 10,
      itemStyle: { color: '#c0392b' },
      label: {
        show: true,
        position: 'top',
        distance: 5,
        formatter: '{b}',
        fontSize: 11,
        color: '#333',
        backgroundColor: 'rgba(255,255,255,0.85)',
        padding: [1, 3],
        borderRadius: 2,
      },
      labelLayout: { hideOverlap: true },
      emphasis: { disabled: true },
      animation: false,
      z: 5,
    };
  }

  function percentile(values, fraction) {
    if (values.length === 0) return NaN;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var index = (sorted.length - 1) * fraction;
    var low = Math.floor(index);
    var high = Math.ceil(index);
    if (low === high) return sorted[low];
    return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
  }

  function axisMaxOf(values) {
    var cut = percentile(values, 0.99);
    return isFinite(cut) && cut > 0 ? cut * 1.2 : NaN;
  }

  function maxCoordinate(points, index) {
    var top = -Infinity;
    points.forEach(function (point) {
      if (isFinite(point[index]) && point[index] > top) top = point[index];
    });
    return top;
  }

  function extendMax(base, points, index) {
    var top = maxCoordinate(points, index);
    if (!isFinite(top)) return base;
    var extended = 1.05 * top;
    return isFinite(base) ? Math.max(base, extended) : extended;
  }

  function chartOption(xName, yName, inverse, description, series, bounds, tooltipFormatter) {
    var xAxis = {
      type: 'value',
      name: xName,
      nameLocation: 'middle',
      nameGap: 28,
      scale: true,
      axisLabel: { formatter: axisNumber },
    };
    var yAxis = {
      type: 'value',
      name: yName,
      nameLocation: 'middle',
      nameGap: 54,
      scale: true,
      inverse: inverse,
      axisLabel: { formatter: axisNumber },
    };
    if (bounds) {
      if (isFinite(bounds.xMax)) xAxis.max = bounds.xMax;
      if (isFinite(bounds.yMax)) yAxis.max = bounds.yMax;
      if (bounds.zero) {
        xAxis.min = 0;
        yAxis.min = 0;
      }
    }
    return {
      animation: false,
      aria: { enabled: true, label: { description: description } },
      legend: {
        type: 'scroll',
        top: 0,
        left: 8,
        right: 8,
        itemWidth: 14,
        itemHeight: 8,
        itemGap: 12,
        textStyle: { fontSize: 11 },
      },
      grid: { left: 78, right: 30, top: 34, bottom: 46 },
      tooltip: { trigger: 'item', textStyle: { fontSize: 11 }, formatter: tooltipFormatter },
      xAxis: xAxis,
      yAxis: yAxis,
      series: series,
    };
  }

  /** One sample, printed with the two axis names instead of a bare float. */
  function valueTooltip(xLabel, yLabel) {
    return function (info) {
      var value = Array.isArray(info.value) ? info.value : [info.value];
      var x = isFinite(value[0]) ? Number(value[0].toPrecision(3)) : '—';
      var y = isFinite(value[1]) ? Number(value[1].toPrecision(3)) : '—';
      return info.seriesName + '<br/>' + xLabel + ' ' + x + '<br/>' + yLabel + ' ' + y;
    };
  }

  function groundOffset() {
    var u = units();
    return u && isFinite(u.ground) ? u.ground : 0;
  }

  /** A scattered sample: where it happened, at what altitude and its two axis values. */
  function sampleTooltip(xLabel, yLabel) {
    var plain = valueTooltip(xLabel, yLabel);
    return function (info) {
      var data = info && info.data && !Array.isArray(info.data) ? info.data : null;
      if (!data || !isFinite(data.x)) return plain(info);
      var value = Array.isArray(info.value) ? info.value : [info.value];
      var x = isFinite(value[0]) ? Number(value[0].toPrecision(3)) : '—';
      var y = isFinite(value[1]) ? Number(value[1].toPrecision(3)) : '—';
      var lines = [
        'Time from exit: ' + clockText(data.x),
        'Altitude: ' + altitudeText(data.altitude - groundOffset()),
        xLabel + ': ' + x,
        yLabel + ': ' + y,
      ];
      return lines.join('<br/>');
    };
  }

  var FAILURES = {
    'fewer than 12 steady samples': ['Not enough steady glide in this range', 'Widen the band, or pick another flight section.'],
    'speed range too narrow': ['The glide speeds are too close together', 'Pick a section where the canopy flies at different speeds.'],
    'fit is not a glide polar (A or B not positive)': ['These samples do not form a glide polar', 'Try the canopy section, or a narrower band.'],
    'No flight metrics in this file.': ['No flight metrics in this file', 'There is nothing to fit.'],
  };

  function failureText(reason) {
    var pair = FAILURES[reason];
    return pair ? pair[0] + '. ' + pair[1] : 'The polar cannot be fitted to this range.';
  }

  function failureOption(reason) {
    var pair = FAILURES[reason] || ['The polar cannot be fitted to this range', ''];
    return {
      animation: false,
      aria: { enabled: true, label: { description: pair[0] + '. ' + pair[1] } },
      xAxis: { show: false, type: 'value' },
      yAxis: { show: false, type: 'value' },
      series: [],
      title: {
        left: 'center',
        top: '44%',
        text: pair[0],
        subtext: pair[1],
        textStyle: { fontSize: 14, fontWeight: 'normal', color: '#555' },
        subtextStyle: { fontSize: 12, color: '#888' },
      },
    };
  }

  function axisNumber(value) {
    return isFinite(value) ? String(Number(value.toPrecision(3))) : '';
  }

  function vGrid(samples, fit) {
    var low = Infinity;
    var high = -Infinity;
    samples.forEach(function (sample) {
      if (sample.v < low) low = sample.v;
      if (sample.v > high) high = sample.v;
    });
    if (fit) {
      var glide = bestGlideSpeed(fit);
      var sink = minSinkSpeed(fit);
      if (isFinite(glide)) {
        low = Math.min(low, 0.95 * glide);
        high = Math.max(high, 1.05 * glide);
      }
      if (isFinite(sink)) {
        low = Math.min(low, 0.95 * sink);
        high = Math.max(high, 1.05 * sink);
      }
    }
    if (!isFinite(low) || !isFinite(high) || !(low > 0)) return [];
    if (!(high > low)) high = low * 1.1;
    var grid = [];
    for (var i = 0; i <= 160; i++) grid.push(low + ((high - low) * i) / 160);
    return grid;
  }

  function keptKeys(result) {
    var keys = {};
    result.samples.forEach(function (sample) { keys[String(sample.x)] = true; });
    return keys;
  }

  /** Drops samples whose measured coefficients are not plausible for a wing or a body. */
  function plausibleSample(sample) {
    var cl = sample.cl;
    var cd = sample.cd;
    return isFinite(cl) && isFinite(cd) && cl > 0 && cd > 0 && plausiblePoint(cl, cd);
  }

  /** The selected samples, filtered once and split into stage and steady points for a graph. */
  function selectedPoints(result, axes) {
    var keys = keptKeys(result);
    var all = [];
    var grey = [];
    var kept = [];
    result.allSamples.forEach(function (sample) {
      if (!plausibleSample(sample)) return;
      var value = axes(sample);
      if (!isPoint(value)) return;
      var point = { value: value, x: sample.x, altitude: sample.altitude };
      all.push(point);
      if (keys[String(sample.x)]) kept.push(point);
      else grey.push(point);
    });
    return { all: all, grey: grey, kept: kept };
  }

  function markerData(result, view) {
    var data = [];
    var factor = speedFactor();
    result.operating.forEach(function (point) {
      var value = view === 'speed'
        ? [point.vh * factor, point.vs * factor]
        : [point.cd, point.cl];
      if (!isPoint(value)) return;
      if (view === 'drag' && !plausiblePoint(point.cl, point.cd)) return;
      data.push({ name: point.name, value: value });
    });
    return data;
  }

  function dragOption(result) {
    var coeffs = result.coeffs;
    var selection = selectedPoints(result, function (sample) { return [sample.cd, sample.cl]; });
    var grey = selection.grey;
    var kept = selection.kept;
    var curve = [];
    var operating = [];
    state.samplePoints = selection.all;
    var activeCal = state.source === 'manual' && state.manual ? state.manual : state.calibration;
    if (activeCal) curve = curveFromCalibration(activeCal);
    var fitted = result.fit && coeffs && isFinite(coeffs.cd0) && isFinite(coeffs.k);
    if (fitted) operating = markerData(result, 'drag').map(function (point) { return point.value; });
    if (!activeCal && fitted) {
      curve = vGrid(result.samples, result.fit).map(function (v) {
        var cl = coeffs.cl(v);
        return [coeffs.cd0 + coeffs.k * cl * cl, cl];
      }).filter(function (point) { return plausiblePoint(point[1], point[0]); });
    }

    var core = kept.map(function (point) { return point.value; }).concat(curve, operating);
    var bounds = {
      xMax: extendMax(axisMaxOf(core.map(function (point) { return point[0]; })), operating, 0),
      yMax: extendMax(axisMaxOf(core.map(function (point) { return point[1]; })), operating, 1),
      zero: true,
    };
    var series = [
      scatterSeries('Stage samples', grey, '#d9d9d9', 4),
      scatterSeries('Steady samples', kept, '#1f77b4', 5),
    ];
    if (curve.length > 0) {
      series.push(lineSeries('Model curve', curve, '#e8a33d', 2));
    }
    if (fitted) {
      if (result.bestGlide) {
        series.push(lineSeries('Best glide tangent', [[0, 0], [result.bestGlide.cd, result.bestGlide.cl]], '#555', 1, 'dashed'));
      }
      series.push(markerSeries(markerData(result, 'drag')));
    }
    return chartOption(
      'Drag coefficient',
      'Lift coefficient',
      false,
      'Drag polar of lift coefficient against drag coefficient: the stage samples, the coefficient-model curve, its tangent from the origin and the enabled operating points.',
      series,
      bounds,
      sampleTooltip('Drag coefficient', 'Lift coefficient'),
    );
  }

  function speedOption(result) {
    var factor = speedFactor();
    var unit = units().speedUnit;
    var series = [];
    var selection = selectedPoints(result, function (sample) { return [sample.vh * factor, sample.vs * factor]; });
    var grey = selection.grey;
    var kept = selection.kept;
    var curve = [];
    state.samplePoints = selection.all;
    series.push(scatterSeries('Stage samples', grey, '#d9d9d9', 4));
    series.push(scatterSeries('Steady samples', kept, '#1f77b4', 5));

    var enabled = [];
    if (result.fit) {
      curve = vGrid(result.samples, result.fit).map(function (v) {
        var geometry = geometryAt(result.fit, v);
        return [geometry.vh * factor, geometry.vs * factor];
      });
      series.push(lineSeries('Polar fit', curve, '#e8a33d', 2));
      if (result.bestGlide) {
        series.push(lineSeries(
          'Best glide tangent',
          [[0, 0], [result.bestGlide.vh * factor, result.bestGlide.vs * factor]],
          '#555',
          1,
          'dashed',
        ));
      }
      if (result.wind && result.intoWind) {
        var touch = result.operating.filter(function (point) { return point.id === 'wind'; })[0];
        if (touch) {
          series.push(lineSeries(
            'Wind tangent',
            [[result.wind.w * factor, 0], [touch.vh * factor, touch.vs * factor]],
            '#c0392b',
            1,
            'dashed',
          ));
        }
      }
      var markers = markerData(result, 'speed');
      enabled = markers.map(function (point) { return point.value; });
      series.push(markerSeries(markers));
    }

    var plotted = grey.map(function (point) { return point.value; })
      .concat(kept.map(function (point) { return point.value; }), curve, enabled);
    var bounds = {
      xMax: extendMax(1.05 * maxCoordinate(plotted, 0), enabled, 0),
      yMax: extendMax(1.05 * maxCoordinate(plotted, 1), enabled, 1),
      zero: true,
    };

    var description = result.fit
      ? 'Speed polar of sink rate against horizontal speed: the stage samples, the fitted glide curve, the best-glide tangent, the wind tangent and the enabled operating points.'
      : 'Speed polar of sink rate against horizontal speed: the samples of this range.';
    return chartOption(
      'Horizontal speed (' + unit + ')',
      'Sink rate (' + unit + ')',
      true,
      description,
      series,
      bounds,
      sampleTooltip('Speed (' + unit + ')', 'Sink (' + unit + ')'),
    );
  }

  function buildOption(result) {
    if (!result.data) return failureOption(result.error || 'No flight metrics in this file.');
    return state.view === 'speed' ? speedOption(result) : dragOption(result);
  }

  function visible() {
    var panel = document.getElementById('tab-polar');
    return !!panel && panel.classList.contains('active');
  }

  function clamp(value, bounds) {
    return Math.min(bounds.max, Math.max(bounds.min, value));
  }

  function insidePlot(pixel) {
    var model = chart && chart.getModel ? chart.getModel().getComponent('grid', 0) : null;
    var system = model && model.coordinateSystem;
    var rect = system && typeof system.getRect === 'function' ? system.getRect() : null;
    if (!rect) return true;
    return pixel[0] >= rect.x && pixel[0] <= rect.x + rect.width && pixel[1] >= rect.y && pixel[1] <= rect.y + rect.height;
  }

  function baseCalibration() {
    if (state.manual) return state.manual;
    if (state.calibration) return state.calibration;
    var result = compute();
    if (result.fit && result.coeffs && isFinite(result.coeffs.cd0)) {
      return { cd0: result.coeffs.cd0, maxLD: glideRatio(result.fit), clMax: NaN };
    }
    var samples = result.samples && result.samples.length > 0 ? result.samples : result.allSamples;
    return measuredCalibration(samples);
  }

  function setMaxLift(cl) {
    if (!(cl > 0)) return;
    var base = baseCalibration();
    if (!base) return;
    state.manual = {
      cd0: base.cd0,
      maxLD: base.maxLD,
      clMax: clamp(cl, CLMAX_BOUNDS),
    };
    state.source = 'manual';
    paintCalibration();
    draw();
  }

  function applyDragFit(pixel) {
    var point = chart.convertFromPixel({ gridIndex: 0 }, pixel);
    if (!point) return;
    var cd = point[0];
    var cl = point[1];
    if (!(cd > 0) || !(cl > 0)) return;
    var c = clamp(cd / 2, CD0_BOUNDS);
    var a = c / (cl * cl);
    var maxLD = clamp(1 / (2 * Math.sqrt(a * c)), MAXLD_BOUNDS);
    state.manual = {
      cd0: c,
      maxLD: maxLD,
      clMax: state.manual ? state.manual.clMax : state.calibration ? state.calibration.clMax : clamp(cl, CLMAX_BOUNDS),
    };
    state.source = 'manual';
    paintCalibration();
    draw();
  }

  function paintTimelinePoint() {
    if (!chart || !ring) return;
    var x = state.timelineX;
    if (x === null || !isFinite(x) || !state.samplePoints || state.samplePoints.length === 0) {
      ring.hide();
      chart.getZr().refresh();
      return;
    }
    var best = null;
    var bestGap = Infinity;
    state.samplePoints.forEach(function (point) {
      var gap = Math.abs(point.x - x);
      if (gap < bestGap) {
        bestGap = gap;
        best = point;
      }
    });
    var value = best ? scatterValue(best) : null;
    var pixel = value ? chart.convertToPixel({ gridIndex: 0 }, value) : null;
    if (!pixel || !isFinite(pixel[0]) || !isFinite(pixel[1])) {
      ring.hide();
      chart.getZr().refresh();
      return;
    }
    ring.attr({ shape: { cx: pixel[0], cy: pixel[1], r: 7 } });
    ring.show();
    chart.getZr().refresh();
  }

  function ensureChart() {
    if (chart) return chart;
    if (typeof echarts === 'undefined') return null;
    var box = document.getElementById('polar-chart');
    if (!box) return null;
    chart = echarts.init(box, null, { useDirtyRect: true });
    ring = new echarts.graphic.Circle({
      shape: { cx: 0, cy: 0, r: 7 },
      style: { fill: 'rgba(255,255,255,0)', stroke: '#333', lineWidth: 2 },
      silent: true,
      z: 110,
    });
    ring.hide();
    chart.getZr().add(ring);
    var dragging = false;
    var press = null;
    chart.getZr().on('mousedown', function (event) {
      dragging = false;
      press = { x: event.offsetX, y: event.offsetY };
    });
    chart.getZr().on('mousemove', function (event) {
      if (!event.event || !event.event.buttons || !press) return;
      if (!dragging) {
        var dx = event.offsetX - press.x;
        var dy = event.offsetY - press.y;
        if (dx * dx + dy * dy < 16) return;
      }
      dragging = true;
      applyDragFit([event.offsetX, event.offsetY]);
    });
    chart.getZr().on('mouseup', function () {
      if (!dragging && press && insidePlot([press.x, press.y])) {
        var point = chart.convertFromPixel({ gridIndex: 0 }, [press.x, press.y]);
        if (point) setMaxLift(point[1]);
      }
      dragging = false;
      press = null;
    });
    chart.getZr().on('globalout', function () {
      press = null;
    });
    chart.on('mouseover', function (params) {
      var data = params && params.data;
      if (data && !Array.isArray(data) && isFinite(data.x) && typeof window.setChartHighlight === 'function') {
        window.setChartHighlight(data.x);
      }
    });
    return chart;
  }

  //  Readout  //

  function fixed(value, digits) {
    return isFinite(value) ? value.toFixed(digits) : '—';
  }

  function gainText(value, suffix) {
    return isFinite(value) ? grouped(value) + ' ' + suffix : '—';
  }

  function grouped(value) {
    return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function clockText(seconds) {
    if (!isFinite(seconds)) return '—';
    var exit = 0;
    if (typeof window.chartValues === 'function') {
      var values = window.chartValues();
      if (values && isFinite(values.exit)) exit = values.exit;
    }
    var total = Math.round(seconds - exit);
    var sign = total < 0 ? '-' : '';
    var abs = Math.abs(total);
    var hours = Math.floor(abs / 3600);
    var minutes = Math.floor((abs % 3600) / 60);
    var rest = abs % 60;
    if (hours > 0) return sign + hours + ':' + pad2(minutes) + ':' + pad2(rest);
    return sign + pad2(minutes) + ':' + pad2(rest);
  }

  function altitudeText(metres) {
    if (!isFinite(metres)) return '—';
    return grouped(metres * heightFactor()) + ' ' + units().heightUnit;
  }

  function speedCell(value) {
    if (!isFinite(value)) return '—';
    return Number((value * speedFactor()).toPrecision(4)) + ' ' + units().speedUnit;
  }

  function glideCell(value) {
    return isFinite(value) ? value.toFixed(1) : '—';
  }

  function paintFit(result) {
    var node = document.getElementById('polar-fit');
    if (!node) return;
    if (!result.fit) {
      var seen = result.allSamples.length;
      node.innerHTML = '<p class="fit-failure"></p>';
      node.firstChild.textContent = (seen > 0 ? grouped(seen) + ' samples here · ' : '') + failureText(result.error || '');
      return;
    }
    var coeffs = result.coeffs || {};
    var rows = [
      ['Samples', grouped(result.samples.length) + ' of ' + grouped(result.stageCount) + ' steady'],
      ['Range', clockText(result.range.from) + '–' + clockText(result.range.to) + ' from exit'],
      ['Mean altitude', altitudeText(coeffs.altitude)],
      ['L/D', fixed(glideRatio(result.fit), 1)],
    ];
    if (isFinite(coeffs.cd0)) rows.push(['Min drag', fixed(coeffs.cd0, 2)]);
    if (isFinite(coeffs.k)) rows.push(['Induced drag', fixed(coeffs.k, 2)]);
    var html = '<dl class="fit-rows">';
    rows.forEach(function (row) {
      html += '<div><dt>' + row[0] + '</dt><dd>' + row[1] + '</dd></div>';
    });
    html += '</dl>';
    if (!windOn()) html += '<p class="fit-note">Ground data — apply wind on the Wind tab.</p>';
    node.innerHTML = html;
  }

  function paintReadout(result) {
    var node = document.getElementById('polar-readout');
    if (!node) return;
    if (!result.fit) {
      node.innerHTML = '';
      return;
    }
    if (result.operating.length === 0) {
      node.innerHTML = '<p class="card-note">Operating points need the jumper mass and planform area of this flight.</p>';
      return;
    }

    var unit = units().heightUnit;
    var rows = result.operating.map(function (point) {
      return [
        point.name,
        speedCell(point.vh),
        speedCell(point.vs),
        glideCell(point.id === 'wind' ? point.groundVh / point.vs : point.vh / point.vs),
        gainCell(point, unit),
      ];
    });

    var head =
      '<table><thead><tr><th>Point</th><th>Speed</th><th>Sink</th><th>Glide</th>' +
      '<th>Per 1,000 ' + unit + '</th></tr></thead><tbody>';
    var body = rows
      .map(function (cells) {
        return '<tr>' + cells.map(function (cell) { return '<td>' + cell + '</td>'; }).join('') + '</tr>';
      })
      .join('');
    node.innerHTML = head + body + '</tbody></table>';
  }

  /** Each point's gain per 1 000 of the selected height unit: distance for the glides, time for min sink. */
  function gainCell(point, unit) {
    if (point.id === 'sink') return gainText((1000 * (unit === 'ft' ? 0.3048 : 1)) / point.vs, 's');
    if (point.id === 'wind') return gainText(point.gain, unit);
    if (point.id === 'speed') return '—';
    return gainText(point.gain, unit);
  }

  //  Controls  //

  function bind(id, type, handler) {
    var node = document.getElementById(id);
    if (node) node.addEventListener(type, handler);
  }

  function calibrationValues() {
    return state.source === 'manual' && state.manual ? state.manual : state.calibration;
  }

  function paintCalibration() {
    var auto = document.getElementById('polar-source-auto');
    var manual = document.getElementById('polar-source-manual');
    if (auto) auto.classList.toggle('active', state.source === 'auto');
    if (manual) manual.classList.toggle('active', state.source === 'manual');
    var values = calibrationValues();
    var fields = [
      ['polar-cd0', values && values.cd0, 4],
      ['polar-maxld', values && values.maxLD, 4],
      ['polar-clmax', values && values.clMax, 4],
    ];
    fields.forEach(function (entry) {
      var input = document.getElementById(entry[0]);
      if (!input) return;
      input.disabled = state.source === 'auto';
      input.value = entry[1] && isFinite(entry[1]) ? Number(entry[1].toPrecision(entry[2])) : '';
    });
    var seed = document.getElementById('polar-seed');
    if (seed) seed.disabled = !state.calibration;
    var reset = document.getElementById('polar-reset');
    if (reset) reset.disabled = state.source === 'auto' && !state.manual;
  }

  function readCalibrationInputs() {
    var number = function (id) {
      var input = document.getElementById(id);
      return input ? Number(input.value) : NaN;
    };
    var cd0 = number('polar-cd0');
    var maxLD = number('polar-maxld');
    var clMax = number('polar-clmax');
    if (!(cd0 > 0) || !(maxLD > 0) || !(clMax > 0)) return;
    state.manual = { cd0: cd0, maxLD: maxLD, clMax: clMax };
    state.source = 'manual';
    draw();
  }

  function paintButtons(result) {
    var drag = document.getElementById('polar-view-drag');
    var speed = document.getElementById('polar-view-speed');
    if (drag) drag.classList.toggle('active', state.view === 'drag');
    if (speed) speed.classList.toggle('active', state.view === 'speed');
    var hint = document.getElementById('polar-chart-hint');
    if (hint) hint.hidden = state.view !== 'drag';

    state.stageSpans = stageSpansOf(result.ranges);
    if (!state.band && !state.range) state.band = state.stageSpans[state.stage] || null;

    paintCalibration();
  }

  function draw() {
    var result = compute();
    state.calibration = result.calibration || null;
    paintButtons(result);
    paintFit(result);
    paintReadout(result);
    if (!visible()) return;
    var module = ensurePicker(result);
    if (module) {
      module.setActive(state.range ? null : result.rangeId);
      module.setRange(state.range || (state.band ? { from: state.band[0], to: state.band[1] } : null));
    }
    if (!ensureChart()) return;
    state.samplePoints = [];
    chart.setOption(buildOption(result), true);
    paintTimelinePoint();
  }

  function stageSpansOf(ranges) {
    var spans = {};
    (ranges || []).forEach(function (range) {
      spans[range.id] = range.enabled ? [range.from, range.to] : null;
    });
    return spans;
  }

  function ensurePicker(result) {
    if (picker) return picker;
    var stripElement = document.getElementById('polar-strip');
    var stagesElement = document.getElementById('polar-sections');
    if (!stripElement || !stagesElement || !window.rangePicker) return null;
    picker = window.rangePicker.create({
      stripElement: stripElement,
      stagesElement: stagesElement,
      prefix: 'polar-stage-',
      spans: stageSpansOf(result.ranges),
      xs: result.data.xs,
      altitude: result.data.altitude,
      stripLabel: 'Altitude over time, brushed to pick the time range the polar is fitted to',
      canClear: function () {
        return !!state.range || state.stage !== 'all';
      },
      onRange: function (from, to) {
        state.band = null;
        state.range = from === null || to === null ? null : { from: from, to: to };
        draw();
        if (window.timelineLock && from !== null && to !== null) window.timelineLock.fromPolar(from, to);
      },
      onStage: function (name, span) {
        setStage(name);
        if (window.timelineLock && span) window.timelineLock.fromPolar(span[0], span[1]);
      },
      onClear: function () {
        state.band = null;
        state.range = null;
        state.stage = 'all';
        draw();
        if (window.timelineLock) window.timelineLock.fromPolar(null, null);
      },
    });
    return picker;
  }

  function wireControls() {
    bind('polar-view-drag', 'click', function () { setView('drag'); });
    bind('polar-view-speed', 'click', function () { setView('speed'); });
    bind('polar-source-auto', 'click', function () {
      state.source = 'auto';
      draw();
    });
    bind('polar-source-manual', 'click', function () {
      if (!state.manual && state.calibration) state.manual = { cd0: state.calibration.cd0, maxLD: state.calibration.maxLD, clMax: state.calibration.clMax };
      state.source = 'manual';
      draw();
    });
    bind('polar-seed', 'click', function () {
      if (!state.calibration) return;
      state.manual = { cd0: state.calibration.cd0, maxLD: state.calibration.maxLD, clMax: state.calibration.clMax };
      state.source = 'manual';
      draw();
    });
    bind('polar-reset', 'click', function () {
      state.manual = null;
      state.source = 'auto';
      draw();
    });
    ['polar-cd0', 'polar-maxld', 'polar-clmax'].forEach(function (id) {
      bind(id, 'change', readCalibrationInputs);
    });

    var steady = document.getElementById('polar-steady');
    if (steady) {
      state.steady = !!steady.checked;
      steady.addEventListener('change', function () {
        state.steady = !!steady.checked;
        draw();
      });
    }
  }

  function setView(view) {
    state.view = view;
    draw();
  }

  function setStage(stage) {
    state.stage = stage;
    state.range = null;
    state.band = state.stageSpans && state.stageSpans[stage] ? state.stageSpans[stage] : null;
    draw();
  }

  //  Wiring  //

  window.initPolar = function initPolar() {
    wireControls();
    window.addEventListener('beesight-units', draw);
    window.addEventListener('beesight-wind', draw);
    window.addEventListener('beesight-timeline-move', function (event) {
      state.timelineX = event.detail && isFinite(event.detail.x) ? event.detail.x : null;
      paintTimelinePoint();
    });
    window.addEventListener('resize', function () {
      if (!visible()) return;
      if (chart) chart.resize();
      if (picker) picker.resize();
      paintTimelinePoint();
      var result = compute();
      paintFit(result);
      paintReadout(result);
    });
    draw();
  };

  window.showPolar = function () {
    if (ensureChart()) chart.resize();
    draw();
    if (picker) picker.arm();
  };

  /** Applies a time range shared by the Timeline lock. */
  window.polarSetLockedRange = function (fromX, toX) {
    if (!isFinite(fromX) || !isFinite(toX)) return;
    state.range = { from: Math.min(fromX, toX), to: Math.max(fromX, toX) };
    state.band = null;
    draw();
  };

  /** Test/debug hook: applies a time range in seconds. */
  window.polarRange = function (fromX, toX) {
    if (!isFinite(fromX) || !isFinite(toX)) return window.polarDebug();
    state.range = { from: Math.min(fromX, toX), to: Math.max(fromX, toX) };
    draw();
    return window.polarDebug();
  };

  /** Test/debug hook: the fitted model and the calibration behind the drag view. */
  window.polarDebug = function () {
    var result = compute();
    var fit = result.fit;
    var coeffs = result.coeffs || {};
    var calibrated = isFinite(coeffs.cd0) && isFinite(coeffs.k);
    return {
      a: fit ? fit.a : null,
      b: fit ? fit.b : null,
      ld: fit ? glideRatio(fit) : null,
      cd0: calibrated ? coeffs.cd0 : null,
      k: calibrated ? coeffs.k : null,
      count: result.samples.length,
      meanAltitude: isFinite(coeffs.altitude) ? coeffs.altitude : null,
      rho: isFinite(coeffs.rho) ? coeffs.rho : null,
      mass: isFinite(coeffs.mass) ? coeffs.mass : null,
      area: isFinite(coeffs.area) ? coeffs.area : null,
      vb: fit ? bestGlideSpeed(fit) : null,
      vms: fit ? minSinkSpeed(fit) : null,
      reason: result.error || null,
      range: state.range ? { from: state.range.from, to: state.range.to } : null,
      wind: result.wind
        ? { w: result.wind.w, course: result.wind.course, north: result.wind.north, east: result.wind.east }
        : null,
      intoWind: result.intoWind
        ? { v: result.intoWind.v, vh: result.intoWind.vh, vs: result.intoWind.vs, gain: result.intoWind.gain }
        : null,
      source: state.source,
      calibration: state.calibration
        ? { cd0: state.calibration.cd0, maxLD: state.calibration.maxLD, clMax: state.calibration.clMax }
        : null,
      manual: state.manual ? { cd0: state.manual.cd0, maxLD: state.manual.maxLD, clMax: state.manual.clMax } : null,
      timelineX: state.timelineX,
    };
  };
})();
