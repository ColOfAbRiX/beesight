/**
 * Drag polar for the report page.
 *
 * The page already carries every sample's speeds; this tab fits the classic glide polar
 * V_s = A*V^3 + B/V on the steady ones and draws it twice: as the aerodynamic drag polar (C_L against C_D)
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

  var TOGGLE_BUTTONS = {
    glide: 'polar-best-glide',
    sink: 'polar-min-sink',
    speed: 'polar-max-speed',
    wind: 'polar-into-wind',
  };

  var state = {
    view: 'drag',
    stage: null,
    steady: true,
    altitude: null,
  };

  var toggles = { glide: true, sink: true, speed: true, wind: false };
  var chart = null;
  var strip = null;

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
      markers: markersOf(seriesNamed(ALTITUDE_SERIES)),
    };
  }

  //  Stage and sample selection  //

  function stageRanges(xs, markers) {
    var first = xs.length > 0 ? xs[0] : NaN;
    var last = xs.length > 0 ? xs[xs.length - 1] : NaN;
    var exit = markers['Exit'];
    var canopy = markers['Canopy'];
    var landing = isFinite(markers['Landing']) ? markers['Landing'] : last;
    return [
      { id: 'all', from: first, to: last, enabled: isFinite(first) && isFinite(last) },
      { id: 'freefall', from: exit, to: canopy, enabled: isFinite(exit) && isFinite(canopy) && exit <= canopy },
      { id: 'canopy', from: canopy, to: landing, enabled: isFinite(canopy) && isFinite(landing) && canopy <= landing },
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
    if (count < 30) return { error: 'fewer than 30 steady samples' };
    if (!(vMax - vMin >= 3)) return { error: 'speed range too narrow' };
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

  function inBand(altitude) {
    if (!state.altitude) return true;
    return isFinite(altitude) && altitude >= state.altitude.low && altitude <= state.altitude.high;
  }

  function collect(range, data) {
    var allSamples = [];
    var samples = [];
    var stageCount = 0;
    data.xs.forEach(function (x, index) {
      if (!(x >= range.from - 1e-9 && x <= range.to + 1e-9)) return;
      var sample = sampleAt(data, index);
      if (!sample || !inBand(sample.altitude)) return;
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
    var range = ranges.filter(function (candidate) {
      return candidate.id === state.stage && candidate.enabled;
    })[0];
    if (!range) {
      state.stage = chooseStage(ranges, data);
      range = ranges.filter(function (candidate) { return candidate.id === state.stage; })[0];
    }
    if (!range || !range.enabled) return empty;

    var collected = collect(range, data);
    var fitted = fitPolar(collected.samples);
    var fit = fitted.error ? null : fitted;
    var coeffs = aeroCalibration(collected.samples);
    if (fit) withFitCoefficients(coeffs, fit);
    var calibrated = coeffs && isFinite(coeffs.cd0) && isFinite(coeffs.k);
    var reason = fitted.error || (calibrated ? null : 'no mass/area for the coefficient view');
    var wind = fit ? windState(collected.samples) : null;
    var intoWind = fit ? intoWindPoint(fit, collected.samples, wind) : null;
    var operating = calibrated && reason === null
      ? operatingPoints(fit, coeffs, collected.samples, intoWind)
      : [];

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

  function scatterSeries(name, points, color, size) {
    return {
      name: name,
      type: 'scatter',
      data: points.filter(isPoint),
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

  function chartOption(xName, yName, inverse, description, series, bounds) {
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
      tooltip: { trigger: 'item', textStyle: { fontSize: 11 } },
      xAxis: xAxis,
      yAxis: yAxis,
      series: series,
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

  function markerData(result, view) {
    var data = [];
    var factor = speedFactor();
    result.operating.forEach(function (point) {
      if (!toggles[point.id]) return;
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
    var grey = [];
    var kept = [];
    var curve = [];
    var operating = [];
    if (coeffs) {
      var keys = keptKeys(result);
      result.allSamples.forEach(function (sample) {
        var cl = coeffs.cl(sample.v);
        var cd = cl * (sample.vs / sample.vh);
        if (!plausiblePoint(cl, cd)) return;
        if (keys[String(sample.x)]) kept.push([cd, cl]);
        else grey.push([cd, cl]);
      });
    }
    var fitted = result.fit && coeffs && isFinite(coeffs.cd0) && isFinite(coeffs.k);
    if (fitted) {
      curve = vGrid(result.samples, result.fit).map(function (v) {
        var cl = coeffs.cl(v);
        return [coeffs.cd0 + coeffs.k * cl * cl, cl];
      }).filter(function (point) { return plausiblePoint(point[1], point[0]); });
      operating = markerData(result, 'drag').map(function (point) { return point.value; });
    }

    var core = kept.concat(curve, operating);
    var bounds = {
      xMax: extendMax(axisMaxOf(core.map(function (point) { return point[0]; })), operating, 0),
      yMax: extendMax(axisMaxOf(core.map(function (point) { return point[1]; })), operating, 1),
      zero: true,
    };
    var shown = grey.filter(function (point) {
      var inX = !isFinite(bounds.xMax) || point[0] <= bounds.xMax;
      var inY = !isFinite(bounds.yMax) || point[1] <= bounds.yMax;
      return inX && inY;
    });

    var series = [
      scatterSeries('Stage samples', shown, '#d9d9d9', 4),
      scatterSeries('Steady samples', kept, '#1f77b4', 5),
    ];
    if (fitted) {
      series.push(lineSeries('Polar fit', curve, '#e8a33d', 2));
      if (result.bestGlide) {
        series.push(lineSeries('Best glide tangent', [[0, 0], [result.bestGlide.cd, result.bestGlide.cl]], '#555', 1, 'dashed'));
      }
      series.push(markerSeries(markerData(result, 'drag')));
    }
    return chartOption(
      'Drag coefficient (C_D)',
      'Lift coefficient (C_L)',
      false,
      'Drag polar of lift coefficient C_L against drag coefficient C_D: the stage samples, the fitted curve, its tangent from the origin and the enabled operating points.',
      series,
      bounds,
    );
  }

  function speedOption(result) {
    var factor = speedFactor();
    var unit = units().speedUnit;
    var series = [];
    var keys = keptKeys(result);
    var grey = [];
    var kept = [];
    var curve = [];
    result.allSamples.forEach(function (sample) {
      var point = [sample.vh * factor, sample.vs * factor];
      if (!isPoint(point)) return;
      if (keys[String(sample.x)]) kept.push(point);
      else grey.push(point);
    });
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

    var plotted = grey.concat(kept, curve, enabled);
    var bounds = {
      xMax: extendMax(1.05 * maxCoordinate(plotted, 0), enabled, 0),
      yMax: extendMax(1.05 * maxCoordinate(plotted, 1), enabled, 1),
      zero: true,
    };

    return chartOption(
      'Horizontal speed (' + unit + ')',
      'Sink rate (' + unit + ')',
      true,
      'Speed polar of sink rate against horizontal speed: the stage samples, the fitted glide curve, the best-glide tangent, the wind tangent and the enabled operating points.',
      series,
      bounds,
    );
  }

  function buildOption(result) {
    return state.view === 'speed' ? speedOption(result) : dragOption(result);
  }

  function visible() {
    var panel = document.getElementById('tab-polar');
    return !!panel && panel.classList.contains('active');
  }

  function ensureChart() {
    if (chart) return chart;
    if (typeof echarts === 'undefined') return null;
    var box = document.getElementById('polar-chart');
    if (!box) return null;
    chart = echarts.init(box, null, { useDirtyRect: true });
    return chart;
  }

  //  Altitude strip  //

  function stripData(data) {
    var factor = heightFactor();
    var points = [];
    data.xs.forEach(function (x, index) {
      var altitude = data.altitude[index] * factor;
      if (isFinite(x) && isFinite(altitude)) points.push([x, altitude]);
    });
    return points;
  }

  function bandArea() {
    if (!state.altitude) return [];
    var factor = heightFactor();
    return [[
      { yAxis: state.altitude.low * factor },
      { yAxis: state.altitude.high * factor },
    ]];
  }

  function ensureStrip() {
    if (strip) return strip;
    if (typeof echarts === 'undefined') return null;
    var box = document.getElementById('polar-strip');
    if (!box) return null;
    strip = echarts.init(box, null, { useDirtyRect: true });
    strip.on('brushEnd', function (event) {
      var area = event && event.areas && event.areas[0];
      if (!area || !area.coordRange) return;
      var factor = heightFactor();
      var low = Math.min(area.coordRange[0], area.coordRange[1]) / factor;
      var high = Math.max(area.coordRange[0], area.coordRange[1]) / factor;
      state.altitude = { low: low, high: high };
      draw();
      armStripBrush();
    });
    return strip;
  }

  function renderStrip(data) {
    if (!visible() || !ensureStrip()) return;
    var unit = units().heightUnit;
    strip.setOption(
      {
        animation: false,
        aria: { enabled: true, label: { description: 'Altitude over time, brushed to pick the band used by the polar.' } },
        grid: { left: 78, right: 30, top: 22, bottom: 34 },
        tooltip: { trigger: 'axis', textStyle: { fontSize: 10 } },
        toolbox: { show: false },
        brush: {
          yAxisIndex: 0,
          brushType: 'lineY',
          brushMode: 'single',
          transformable: false,
          throttleType: 'debounce',
          toolbox: [],
          brushStyle: { color: 'rgba(255,0,0,0.10)', borderColor: '#ff0000', borderWidth: 1, borderType: 'dashed' },
        },
        dataZoom: [{ type: 'inside', xAxisIndex: 0 }],
        xAxis: {
          type: 'value',
          name: 'Time from exit',
          nameLocation: 'middle',
          nameGap: 22,
          min: data.xs.length ? data.xs[0] : undefined,
          max: data.xs.length ? data.xs[data.xs.length - 1] : undefined,
          axisLabel: { formatter: timeLabel, fontSize: 10 },
        },
        yAxis: {
          type: 'value',
          name: 'Altitude (' + unit + ')',
          nameLocation: 'middle',
          nameGap: 54,
          scale: true,
          splitNumber: 3,
          axisLabel: { formatter: axisNumber, fontSize: 10 },
        },
        series: [
          {
            type: 'line',
            data: stripData(data),
            showSymbol: false,
            lineStyle: { color: '#1f77b4', width: 1.5 },
            itemStyle: { color: '#1f77b4' },
            silent: true,
            animation: false,
            markArea: {
              silent: true,
              itemStyle: {
                color: 'rgba(255,0,0,0.10)',
                borderColor: '#ff0000',
                borderWidth: 1,
                borderType: 'dashed',
              },
              data: bandArea(),
            },
          },
        ],
      },
      true,
    );
  }

  function timeLabel(value) {
    return clockText(value);
  }

  function armStripBrush() {
    if (!strip) return;
    strip.dispatchAction({
      type: 'takeGlobalCursor',
      key: 'brush',
      brushOption: { brushType: 'lineY', brushMode: 'single' },
    });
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

  function bandText(band) {
    return grouped(band.low * heightFactor()) + '–' + grouped(band.high * heightFactor()) + ' ' + units().heightUnit;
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
    if (result.error) {
      node.textContent = result.error;
      return;
    }
    if (!result.fit || !result.coeffs) {
      node.textContent = 'Not enough steady samples in this range.';
      return;
    }
    var text = [
      result.samples.length + ' steady samples of ' + result.stageCount,
      'range ' + clockText(result.range.from) + '–' + clockText(result.range.to),
      state.altitude ? 'altitude band ' + bandText(state.altitude) : null,
      'mean altitude ' + altitudeText(result.coeffs.altitude),
      'L/D ' + fixed(glideRatio(result.fit), 1),
      'CD0 ' + fixed(result.coeffs.cd0, 2),
      'k ' + fixed(result.coeffs.k, 2),
    ].filter(function (part) { return part !== null; }).join(' · ');
    if (!windOn()) text += ' · ground data — apply wind on the Wind tab';
    node.textContent = text;
  }

  function paintReadout(result) {
    var node = document.getElementById('polar-readout');
    if (!node) return;
    if (result.error || !result.fit || result.operating.length === 0) {
      node.innerHTML = '';
      return;
    }

    var rows = result.operating.map(function (point) {
      var gain = point.id === 'speed' ? '—' : gainText(point.gain, 'm');
      if (point.id === 'sink') gain = gainText(point.gain, 's');
      if (point.id === 'wind') gain = gainText(point.gain, 'm upwind');
      return [
        point.name,
        speedCell(point.vh),
        speedCell(point.vs),
        glideCell(point.id === 'wind' ? point.groundVh / point.vs : point.vh / point.vs),
        gain,
      ];
    });
    if (!rows.some(function (row) { return row[0] === 'Into wind'; })) {
      rows.push([
        'Into wind',
        '—',
        '—',
        '—',
        windOn()
          ? '—'
          : 'Apply wind correction on the Wind tab',
      ]);
    }

    var head = '<table><thead><tr><th>Point</th><th>Speed</th><th>Sink</th><th>Glide</th><th>Gain</th></tr></thead><tbody>';
    var body = rows
      .map(function (cells) {
        return '<tr>' + cells.map(function (cell) { return '<td>' + cell + '</td>'; }).join('') + '</tr>';
      })
      .join('');
    node.innerHTML = head + body + '</tbody></table>';
  }

  //  Controls  //

  function bind(id, type, handler) {
    var node = document.getElementById(id);
    if (node) node.addEventListener(type, handler);
  }

  function paintButtons(result) {
    var drag = document.getElementById('polar-view-drag');
    var speed = document.getElementById('polar-view-speed');
    if (drag) drag.classList.toggle('active', state.view === 'drag');
    if (speed) speed.classList.toggle('active', state.view === 'speed');

    var ranges = result.ranges || [];
    ['all', 'freefall', 'canopy'].forEach(function (id) {
      var button = document.getElementById('polar-stage-' + id);
      if (!button) return;
      var range = ranges.filter(function (candidate) { return candidate.id === id; })[0];
      button.disabled = !range || !range.enabled;
      button.classList.toggle('toggled', id === result.rangeId);
    });

    Object.keys(TOGGLE_BUTTONS).forEach(function (key) {
      var button = document.getElementById(TOGGLE_BUTTONS[key]);
      if (button) button.classList.toggle('toggled', !!toggles[key]);
    });

    var intoWind = document.getElementById('polar-into-wind');
    if (intoWind) intoWind.disabled = !(result.wind && result.intoWind);

    var clear = document.getElementById('polar-range-clear');
    if (clear) clear.disabled = !state.altitude;
  }

  function draw() {
    var result = compute();
    paintButtons(result);
    paintFit(result);
    paintReadout(result);
    if (result.error) {
      if (chart) chart.clear();
      return;
    }
    if (!visible() || !ensureChart()) return;
    chart.setOption(buildOption(result), true);
    renderStrip(result.data);
  }

  function wireControls() {
    bind('polar-view-drag', 'click', function () { setView('drag'); });
    bind('polar-view-speed', 'click', function () { setView('speed'); });
    bind('polar-stage-all', 'click', function () { setStage('all'); });
    bind('polar-stage-freefall', 'click', function () { setStage('freefall'); });
    bind('polar-stage-canopy', 'click', function () { setStage('canopy'); });
    bind('polar-range-clear', 'click', function () {
      state.altitude = null;
      draw();
    });
    bind('polar-best-glide', 'click', function () { togglePoint('glide'); });
    bind('polar-min-sink', 'click', function () { togglePoint('sink'); });
    bind('polar-max-speed', 'click', function () { togglePoint('speed'); });
    bind('polar-into-wind', 'click', function () { togglePoint('wind'); });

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
    state.altitude = null;
    draw();
  }

  function togglePoint(id) {
    var button = document.getElementById(TOGGLE_BUTTONS[id]);
    if (button && button.disabled) return;
    toggles[id] = !toggles[id];
    if (button) button.classList.toggle('toggled', toggles[id]);
    draw();
  }

  //  Wiring  //

  window.initPolar = function initPolar() {
    wireControls();
    window.addEventListener('beesight-units', draw);
    window.addEventListener('beesight-wind', draw);
    window.addEventListener('resize', function () {
      if (!visible()) return;
      if (chart) chart.resize();
      if (strip) strip.resize();
      var result = compute();
      paintFit(result);
      paintReadout(result);
    });
    draw();
  };

  window.showPolar = function () {
    if (ensureChart()) chart.resize();
    draw();
    armStripBrush();
  };

  /** Test/debug hook: applies an altitude band in metres. */
  window.polarRange = function (low, high) {
    if (!isFinite(low) || !isFinite(high)) return window.polarDebug();
    state.altitude = { low: Math.min(low, high), high: Math.max(low, high) };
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
      band: state.altitude ? { low: state.altitude.low, high: state.altitude.high } : null,
      wind: result.wind
        ? { w: result.wind.w, course: result.wind.course, north: result.wind.north, east: result.wind.east }
        : null,
      intoWind: result.intoWind
        ? { v: result.intoWind.v, vh: result.intoWind.vh, vs: result.intoWind.vs, gain: result.intoWind.gain }
        : null,
    };
  };
})();
