/**
 * Pure wind math for the Wind tab: wind-vector interpolation, short-arc/unwrap angle helpers,
 * moving-window slopes, turn rates and the mean wind. No DOM or page state here.
 */
(function () {
  function shortestArc(from, to) {
    var delta = (to - from) % 360;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    return delta;
  }

  function toVector(level) {
    var to = (((level.from + 180) % 360) * Math.PI) / 180;
    return { north: level.speed * Math.cos(to), east: level.speed * Math.sin(to) };
  }

  function windVectorAt(altitude, table) {
    if (table.length === 0) return null;
    var lower = table[0];
    var upper = table[table.length - 1];
    if (altitude <= lower.altitude) return toVector(lower);
    if (altitude >= upper.altitude) return toVector(upper);
    for (var i = 1; i < table.length; i++) {
      if (altitude <= table[i].altitude) {
        var a = table[i - 1];
        var b = table[i];
        var span = b.altitude - a.altitude;
        var t = span === 0 ? 0 : (altitude - a.altitude) / span;
        return toVector({
          altitude: altitude,
          speed: a.speed + (b.speed - a.speed) * t,
          from: a.from + shortestArc(a.from, b.from) * t,
        });
      }
    }
    return toVector(upper);
  }

  function meanWind(layers) {
    if (layers.length === 0) return { speed: 0, from: 0 };
    var north = 0;
    var east = 0;
    layers.forEach(function (layer) {
      var vector = toVector(layer);
      north += vector.north;
      east += vector.east;
    });
    north /= layers.length;
    east /= layers.length;
    var speed = Math.sqrt(north * north + east * east);
    var from = (Math.atan2(-east, -north) * 180) / Math.PI;
    return { speed: speed, from: ((from % 360) + 360) % 360 };
  }

  function headingDegrees(north, east) {
    var degrees = (Math.atan2(east, north) * 180) / Math.PI;
    return ((degrees % 360) + 360) % 360;
  }

  function wrapSigned(delta) {
    if (Math.abs(Math.abs(delta) - 180) < 1e-9) return Math.sign(delta) * 180;
    if (delta > 180) return delta - 360;
    if (delta < -180) return delta + 360;
    return delta;
  }

  function unwrap(angles) {
    var out = new Array(angles.length);
    if (angles.length === 0) return out;
    out[0] = angles[0];
    for (var i = 1; i < angles.length; i++) {
      out[i] = out[i - 1] + wrapSigned(angles[i] - angles[i - 1]);
    }
    return out;
  }

  function slopes(samples, times, half) {
    var out = new Array(samples.length);
    for (var i = 0; i < samples.length; i++) {
      var lo = Math.max(0, i - half);
      var hi = Math.min(samples.length - 1, i + half);
      var n = hi - lo + 1;
      if (n < 2) {
        out[i] = 0;
        continue;
      }
      var sumT = 0;
      var sumY = 0;
      for (var k = lo; k <= hi; k++) {
        sumT += times[k];
        sumY += samples[k];
      }
      var meanT = sumT / n;
      var meanY = sumY / n;
      var num = 0;
      var den = 0;
      for (var j = lo; j <= hi; j++) {
        num += (times[j] - meanT) * (samples[j] - meanY);
        den += (times[j] - meanT) * (times[j] - meanT);
      }
      out[i] = den === 0 ? 0 : num / den;
    }
    return out;
  }

  function turnRates(courses, times) {
    var out = new Array(courses.length);
    out[0] = 0;
    for (var i = 1; i < courses.length; i++) {
      var dt = times[i] - times[i - 1];
      out[i] = dt <= 0 ? 0 : wrapSigned(courses[i] - courses[i - 1]) / dt;
    }
    return out;
  }

  window.windMath = {
    shortestArc: shortestArc,
    toVector: toVector,
    windVectorAt: windVectorAt,
    meanWind: meanWind,
    headingDegrees: headingDegrees,
    wrapSigned: wrapSigned,
    unwrap: unwrap,
    slopes: slopes,
    turnRates: turnRates,
  };
})();
