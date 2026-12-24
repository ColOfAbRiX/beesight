/**
 * Pure wind-fitting math for the Wind tab: a Kasa circle fit and the altitude-linear wind model
 * (centre and shear fitted by alternating linear sub-problems). No DOM or page state in here.
 */
(function () {
  function kasaFit(from, to, indices, cloud) {
    var east = cloud.east;
    var north = cloud.north;
    var sample = indices || null;
    var n = sample ? sample.length : to - from + 1;
    if (n < 3) return null;
    var at = function (i) {
      return sample ? sample[i] : from + i;
    };
    var xbar = 0;
    var ybar = 0;
    for (var i = 0; i < n; i++) {
      xbar += east[at(i)];
      ybar += north[at(i)];
    }
    xbar /= n;
    ybar /= n;
    var suu = 0;
    var suv = 0;
    var svv = 0;
    var suuu = 0;
    var suvv = 0;
    var svuu = 0;
    var svvv = 0;
    for (var j = 0; j < n; j++) {
      var u = east[at(j)] - xbar;
      var v = north[at(j)] - ybar;
      suu += u * u;
      suv += u * v;
      svv += v * v;
      suuu += u * u * u;
      suvv += u * v * v;
      svuu += v * u * u;
      svvv += v * v * v;
    }
    var det = suu * svv - suv * suv;
    if (det === 0) return null;
    var uc = (0.5 * svv * (suuu + suvv) - 0.5 * suv * (svvv + svuu)) / det;
    var vc = (0.5 * suu * (svvv + svuu) - 0.5 * suv * (suuu + suvv)) / det;
    var windE = uc + xbar;
    var windN = vc + ybar;
    var radius = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
    var speed = Math.sqrt(windE * windE + windN * windN);
    var fromDegrees = (Math.atan2(-windE, -windN) * 180) / Math.PI;
    return {
      windE: windE,
      windN: windN,
      radius: radius,
      speed: speed,
      from: ((fromDegrees % 360) + 360) % 360,
      count: n,
    };
  }

  function windModelFit(indices, shear, cloud) {
    var altitudes = cloud.altitudes;
    var east = cloud.east;
    var north = cloud.north;
    var count = indices.length;
    var scale = 1000;
    var base = kasaFit(0, 0, indices, cloud);
    if (!base) return null;

    var aE = base.windE;
    var aN = base.windN;
    var bE = 0;
    var bN = 0;
    var radius = base.radius;

    function offsets(index) {
      return altitudes[indices[index]] / scale;
    }
    function centre(index) {
      var u = offsets(index);
      return [aE + (shear ? bE * u : 0), aN + (shear ? bN * u : 0)];
    }
    function distance(index) {
      var centreNow = centre(index);
      var dx = east[indices[index]] - centreNow[0];
      var dy = north[indices[index]] - centreNow[1];
      return [Math.sqrt(dx * dx + dy * dy), dx, dy];
    }
    function cost() {
      var total = 0;
      for (var i = 0; i < count; i++) {
        var value = distance(i)[0] - radius;
        total += value * value;
      }
      return total;
    }
    function solveTwo(normal, gradient) {
      var det = normal[0][0] * normal[1][1] - normal[0][1] * normal[1][0];
      if (Math.abs(det) < 1e-12) return null;
      return [(-gradient[0] * normal[1][1] + gradient[1] * normal[0][1]) / det, (-gradient[1] * normal[0][0] + gradient[0] * normal[1][0]) / det];
    }

    radius = (function () {
      var total = 0;
      for (var i = 0; i < count; i++) total += distance(i)[0];
      return total / count;
    })();

    function stepCost(deltaE, deltaN, applyShear) {
      var savedE = aE;
      var savedN = aN;
      var savedBE = bE;
      var savedBN = bN;
      var before = cost();
      var factor = 1;
      for (var attempt = 0; attempt < 10; attempt++) {
        if (applyShear) {
          bE = savedBE + deltaE * factor;
          bN = savedBN + deltaN * factor;
        } else {
          aE = savedE + deltaE * factor;
          aN = savedN + deltaN * factor;
        }
        if (cost() < before) return true;
        factor /= 2;
      }
      aE = savedE;
      aN = savedN;
      bE = savedBE;
      bN = savedBN;
      return false;
    }

    var best = cost();
    for (var round = 0; round < 400; round++) {
      var startCost = best;

      var nc = [
        [0, 0],
        [0, 0],
      ];
      var gc = [0, 0];
      for (var i1 = 0; i1 < count; i1++) {
        var d1 = distance(i1);
        if (d1[0] === 0) continue;
        var jx = -d1[1] / d1[0];
        var jy = -d1[2] / d1[0];
        var resid1 = d1[0] - radius;
        nc[0][0] += jx * jx;
        nc[0][1] += jx * jy;
        nc[1][0] += jx * jy;
        nc[1][1] += jy * jy;
        gc[0] += jx * resid1;
        gc[1] += jy * resid1;
      }
      var dc = solveTwo(nc, gc);
      if (dc) stepCost(dc[0], dc[1], false);

      if (shear) {
        var ns = [
          [0, 0],
          [0, 0],
        ];
        var gs = [0, 0];
        for (var i2 = 0; i2 < count; i2++) {
          var d2 = distance(i2);
          if (d2[0] === 0) continue;
          var u2 = offsets(i2);
          var sx = (-d2[1] / d2[0]) * u2;
          var sy = (-d2[2] / d2[0]) * u2;
          var resid2 = d2[0] - radius;
          ns[0][0] += sx * sx;
          ns[0][1] += sx * sy;
          ns[1][0] += sx * sy;
          ns[1][1] += sy * sy;
          gs[0] += sx * resid2;
          gs[1] += sy * resid2;
        }
        var ds = solveTwo(ns, gs);
        if (ds) stepCost(ds[0], ds[1], true);
      }

      var total = 0;
      for (var i3 = 0; i3 < count; i3++) total += distance(i3)[0];
      radius = total / count;

      best = cost();
      if (startCost - best <= Math.max(1e-15, startCost * 1e-13)) break;
    }

    if (shear) {
      var lowAltitude = Infinity;
      var highAltitude = -Infinity;
      for (var iSpread = 0; iSpread < count; iSpread++) {
        var spreadAltitude = altitudes[indices[iSpread]];
        lowAltitude = Math.min(lowAltitude, spreadAltitude);
        highAltitude = Math.max(highAltitude, spreadAltitude);
      }
      if (highAltitude - lowAltitude < 150) {
        var flat = windModelFit(indices, false, cloud);
        if (flat) {
          flat.fellBack = true;
          flat.requestedShear = true;
          return flat;
        }
      }
    }
    if (shear) {
      var shearMagnitude = Math.sqrt(bE * bE + bN * bN);
      var information = [
        [0, 0],
        [0, 0],
      ];
      var half = 1e-4;
      for (var row = 0; row < count; row++) {
        var u = offsets(row);
        var d0 = distance(row);
        jx = d0[0] === 0 ? 0 : (-d0[1] / d0[0]) * u;
        jy = d0[0] === 0 ? 0 : (-d0[2] / d0[0]) * u;
        information[0][0] += jx * jx;
        information[0][1] += jx * jy;
        information[1][0] += jx * jy;
        information[1][1] += jy * jy;
      }
      var det = information[0][0] * information[1][1] - information[0][1] * information[1][0];
      var sigma2 = best / Math.max(1, count - 5);
      var shearError = Infinity;
      if (Math.abs(det) > 1e-12) {
        var varE = (sigma2 * information[1][1]) / det;
        var varN = (sigma2 * information[0][0]) / det;
        shearError = Math.sqrt(Math.max(0, varE + varN));
      }
      void half;
      if (!isFinite(shearMagnitude) || shearMagnitude < 2 * shearError) {
        var uniform = windModelFit(indices, false, cloud);
        if (uniform) {
          uniform.fellBack = true;
          uniform.requestedShear = true;
          return uniform;
        }
      }
    }

    var residualSum = 0;
    for (var iResidual = 0; iResidual < count; iResidual++) {
      var residualValue = distance(iResidual)[0] - radius;
      residualSum += residualValue * residualValue;
    }
    var residualRms = Math.sqrt(residualSum / Math.max(1, count));
    if (residualRms > 8) return null;
    if (!isFinite(radius) || radius > 100 || !isFinite(aE) || !isFinite(aN)) return null;
    if (shear && (!isFinite(bE) || !isFinite(bN) || Math.sqrt(bE * bE + bN * bN) > 30)) return null;

    var model = {
      windE: aE,
      windN: aN,
      shearE: shear ? bE : 0,
      shearN: shear ? bN : 0,
      radius: radius,
      scale: scale,
      count: count,
    };
    model.centreAt = function (altitudeMetres) {
      var altitude = altitudeMetres / scale;
      return [model.windE + model.shearE * altitude, model.windN + model.shearN * altitude];
    };
    model.vectorAt = function (altitudeMetres) {
      var centre = model.centreAt(altitudeMetres);
      var speed = Math.sqrt(centre[0] * centre[0] + centre[1] * centre[1]);
      var from = (Math.atan2(-centre[0], -centre[1]) * 180) / Math.PI;
      return { speed: speed, from: ((from % 360) + 360) % 360, windE: centre[0], windN: centre[1] };
    };
    return model;
  }

  window.windFit = { kasaFit: kasaFit, windModelFit: windModelFit };
})();
