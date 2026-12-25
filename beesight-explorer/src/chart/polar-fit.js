/**
 * Pure aerodynamic model for the Aerodynamics tab: coefficient calibration, model curve,
 * operating points and wind-corrected glide geometry. No DOM, chart or page state here.
 */
(function () {
  var GRAVITY = window.beesightUnits.GRAVITY;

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

  function geometryAt(fit, v) {
    var tangent = fit.a * v * v + fit.b / (v * v);
    var scale = Math.sqrt(1 + tangent * tangent);
    return { vh: v / scale, vs: (v * tangent) / scale };
  }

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

  function autoCalibration(samples) {
    if (!samples || samples.length < 12) return null;
    return measuredCalibration(samples);
  }

  /** The glide-polar model `tan gamma = A v^2 + B / v^2` that a coefficient calibration (min drag, max L/D) implies. */
  function modelFromCalibration(calibration, coeffs) {
    if (!calibration || !coeffs) return null;
    var cd0 = calibration.cd0;
    var maxLD = calibration.maxLD;
    if (!(cd0 > 0) || !(maxLD > 0)) return null;
    if (!(coeffs.mass > 0) || !(coeffs.area > 0) || !(coeffs.rho > 0)) return null;
    var k = 1 / (maxLD * maxLD * 4 * cd0);
    var scale = (2 * coeffs.mass * GRAVITY) / (coeffs.rho * coeffs.area);
    if (!(scale > 0)) return null;
    return { a: cd0 / scale, b: k * scale, cd0: cd0, k: k, maxLD: maxLD };
  }

  function curveFromCalibration(calibration, clTop) {
    if (!calibration) return [];
    var m = 1 / calibration.maxLD;
    var a = (m * m) / (4 * calibration.cd0);
    var top = isFinite(clTop) && clTop > 0 ? clTop : calibration.clMax;
    var points = [];
    for (var i = 0; i <= 60; i++) {
      var cl = (top * i) / 60;
      points.push([calibration.cd0 + a * cl * cl, cl]);
    }
    return points;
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

  function plausiblePoint(cl, cd) {
    return isFinite(cl) && isFinite(cd) && cl >= 0 && cl <= 60 && cd >= 0 && cd <= 10;
  }

  function percentile(values, fraction) {
    if (values.length === 0) return NaN;
    var sorted = values.slice().sort(function (a, b) {
      return a - b;
    });
    var index = (sorted.length - 1) * fraction;
    var low = Math.floor(index);
    var high = Math.ceil(index);
    if (low === high) return sorted[low];
    return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
  }

  window.polarFit = {
    bestGlideSpeed: bestGlideSpeed,
    minSinkSpeed: minSinkSpeed,
    glideRatio: glideRatio,
    sinkAt: sinkAt,
    geometryAt: geometryAt,
    measuredCalibration: measuredCalibration,
    autoCalibration: autoCalibration,
    modelFromCalibration: modelFromCalibration,
    curveFromCalibration: curveFromCalibration,
    intoWindPoint: intoWindPoint,
    describe: describe,
    operatingPoints: operatingPoints,
    percentile: percentile,
    plausiblePoint: plausiblePoint,
  };
})();
