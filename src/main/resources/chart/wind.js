/**
 * Wind correction for the report page.
 *
 * The wind is a display-time correction: it never moves the recorded positions, it replaces the velocity the aircraft
 * sees with the velocity it flies through the air, and rebuilds every scalar derived from that velocity. The numbers
 * already carried by the page are the only input; nothing is fetched here except on the explicit Fetch action.
 */
(function () {
  var GRAVITY = 9.80665;
  var SEA_LEVEL_PRESSURE = 101325;
  var LAPSE_RATE = 0.0065;
  var SEA_LEVEL_TEMPERATURE = 288.15;
  var MOLAR_MASS_DRY_AIR = 0.0289644;
  var GAS_CONSTANT = 8.31447;

  var SPEED_SERIES = 'Horizontal speed (m/s)';
  var TOTAL_SERIES = 'Total speed (m/s)';
  var LIFT_SERIES = 'Lift coefficient';
  var DRAG_SERIES = 'Drag coefficient';
  var ALTITUDE_SERIES = 'Altitude (m)';
  var COURSE_SERIES = 'Course (deg)';
  var COURSE_RATE_SERIES = 'Course rate (deg/s)';
  var GLIDE_SERIES = 'Glide ratio';
  var DIVE_SERIES = 'Dive angle (deg)';
  var DIVE_RATE_SERIES = 'Dive rate (deg/s)';
  var TURN_SERIES = 'Turn rate (deg/s)';
  var ACC_H_SERIES = 'Acceleration H (m/s²)';
  var ACC_V_SERIES = 'Acceleration V (m/s²)';
  var ENERGY_SERIES = 'Total energy (J/kg)';
  var VERTICAL_SERIES = 'Vertical speed (m/s)';

  var DERIVED = [
    SPEED_SERIES, TOTAL_SERIES, LIFT_SERIES, DRAG_SERIES, COURSE_SERIES, COURSE_RATE_SERIES,
    GLIDE_SERIES, DIVE_SERIES, DIVE_RATE_SERIES, TURN_SERIES, ACC_H_SERIES, ACC_V_SERIES, ENERGY_SERIES,
  ];

  var PRESSURE_LEVELS = [1000, 975, 950, 925, 900, 850, 800, 700, 600, 500];
  var MODELS = ['best_match', 'gfs_seamless'];
  var FETCH_HOST = 'https://historical-forecast-api.open-meteo.com/v1/forecast';

  var state = {
    mode: 'none',
    heldRange: null,
    active: false,
    single: { speed: 0, from: 0 },
    layers: [],
    onlineSource: false,
  };

  var seriesByName = {};
  var ground = {};
  var option = null;

  var tool = {
    strip: null,
    wheel: null,
    xs: null,
    altitude: null,
    velE: null,
    velN: null,
    band: null,
    fit: null,
    layerFits: null,
    ready: false,
  };

  //  Units  //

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

  function shortNumber(value) {
    return String(Number(value.toPrecision(3)));
  }

  function valuesOf(name) {
    var series = seriesByName[name];
    return series ? series.map(function (pair) { return pair[1]; }) : null;
  }

  //  Wind vectors  //

  function shortestArc(from, to) {
    var delta = (to - from) % 360;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    return delta;
  }

  /** The drift velocity of the air: the direction the wind blows to, as north and east components. */
  function toVector(level) {
    var to = (((level.from + 180) % 360) * Math.PI) / 180;
    return { north: level.speed * Math.cos(to), east: level.speed * Math.sin(to) };
  }

  function tableForMode() {
    if (state.mode === 'single') {
      return [{ altitude: 0, speed: state.single.speed, from: state.single.from }];
    }
    return state.layers
      .filter(function (level) {
        return isFinite(level.altitude) && isFinite(level.speed) && isFinite(level.from);
      })
      .slice()
      .sort(function (a, b) { return a.altitude - b.altitude; });
  }

  /** Interpolates the wind table at an altitude in metres above sea level. */
  function windVectorAt(altitude) {
    var table = tableForMode();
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

  function airDensity(altitude) {
    var exponent = (GRAVITY * MOLAR_MASS_DRY_AIR) / GAS_CONSTANT / LAPSE_RATE;
    var base = 1 - (LAPSE_RATE * altitude) / SEA_LEVEL_TEMPERATURE;
    var pressure = SEA_LEVEL_PRESSURE * Math.pow(Math.max(base, 0.01), exponent);
    var temperature = SEA_LEVEL_TEMPERATURE - LAPSE_RATE * altitude;
    return pressure / (GAS_CONSTANT / MOLAR_MASS_DRY_AIR) / temperature;
  }

  //  Corrected measures  //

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

  /** Least-squares slope of one component over the metrics window, centred on each row. */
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

  /** Rebuilds every velocity-derived measure from the air-relative velocity vector and the wind table. */
  function corrections() {
    var altitude = valuesOf(ALTITUDE_SERIES);
    var horizontal = ground[SPEED_SERIES];
    var vertical = valuesOf(VERTICAL_SERIES);
    var groundCourse = ground[COURSE_SERIES];
    if (!altitude || !horizontal || !vertical || !groundCourse) return null;

    var xs = seriesByName[ALTITUDE_SERIES].map(function (pair) { return pair[0]; });
    var half = isFinite(airData.slopeHalfWindow) ? airData.slopeHalfWindow : 4;
    var mass = airData.jumperMass;
    var area = airData.planformArea;

    var n = altitude.length;
    var airNorth = new Array(n);
    var airEast = new Array(n);
    var airDown = new Array(n);
    var horizAir = new Array(n);
    var totalAir = new Array(n);
    var course = new Array(n);
    var glide = new Array(n);
    var dive = new Array(n);
    var accH = new Array(n);
    var accV = new Array(n);
    var energy = new Array(n);

    for (var i = 0; i < n; i++) {
      var wind = windVectorAt(altitude[i]) || { north: 0, east: 0 };
      var radians = (groundCourse[i] * Math.PI) / 180;
      var north = horizontal[i] * Math.cos(radians);
      var east = horizontal[i] * Math.sin(radians);
      airNorth[i] = north - wind.north;
      airEast[i] = east - wind.east;
      airDown[i] = vertical[i];
      horizAir[i] = Math.sqrt(airNorth[i] * airNorth[i] + airEast[i] * airEast[i]);
      totalAir[i] = Math.sqrt(horizAir[i] * horizAir[i] + airDown[i] * airDown[i]);
      course[i] = headingDegrees(airNorth[i], airEast[i]);
      glide[i] = vertical[i] === 0 ? 0 : horizAir[i] / vertical[i];
      dive[i] = (Math.atan2(airDown[i], horizAir[i]) * 180) / Math.PI;
      energy[i] = (totalAir[i] * totalAir[i]) / 2 + GRAVITY * altitude[i];
    }

    var accN = slopes(airNorth, xs, half);
    var accE = slopes(airEast, xs, half);
    var accD = slopes(airDown, xs, half);
    var courseRate = slopes(unwrap(course), xs, half);
    var diveRate = slopes(dive, xs, half);
    var turn = turnRates(course, xs);
    for (var row = 0; row < n; row++) {
      accH[row] = Math.sqrt(accN[row] * accN[row] + accE[row] * accE[row]);
      accV[row] = accD[row];
    }

    var lift = null;
    var drag = null;
    if (mass && area) {
      lift = new Array(n);
      drag = new Array(n);
      for (var k = 0; k < n; k++) {
        var vn = airNorth[k];
        var ve = airEast[k];
        var vd = airDown[k];
        var speed = totalAir[k];
        if (speed === 0) {
          lift[k] = 0;
          drag[k] = 0;
          continue;
        }
        var aeroN = accN[k];
        var aeroE = accE[k];
        var aeroD = accD[k] - GRAVITY;
        var along = (aeroN * vn + aeroE * ve + aeroD * vd) / speed;
        var dragN = (vn * along) / speed;
        var dragE = (ve * along) / speed;
        var dragD = (vd * along) / speed;
        var liftN = aeroN - dragN;
        var liftE = aeroE - dragE;
        var liftD = aeroD - dragD;
        var dynamicPressure = (airDensity(altitude[k]) * speed * speed) / 2;
        if (dynamicPressure === 0) {
          lift[k] = 0;
          drag[k] = 0;
          continue;
        }
        lift[k] = (mass * Math.sqrt(liftN * liftN + liftE * liftE + liftD * liftD)) / dynamicPressure / area;
        drag[k] = (mass * Math.sqrt(dragN * dragN + dragE * dragE + dragD * dragD)) / dynamicPressure / area;
      }
    }

    return {
      horizontal: horizAir,
      total: totalAir,
      course: course,
      courseRate: courseRate,
      glide: glide,
      dive: dive,
      diveRate: diveRate,
      turn: turn,
      accH: accH,
      accV: accV,
      energy: energy,
      lift: lift,
      drag: drag,
    };
  }

  //  Applying the correction  //

  function applyToPage(active) {
    if (!option) return;
    var corrected = active ? corrections() : null;
    var mapping = corrected
      ? {
          [SPEED_SERIES]: corrected.horizontal,
          [TOTAL_SERIES]: corrected.total,
          [COURSE_SERIES]: corrected.course,
          [COURSE_RATE_SERIES]: corrected.courseRate,
          [GLIDE_SERIES]: corrected.glide,
          [DIVE_SERIES]: corrected.dive,
          [DIVE_RATE_SERIES]: corrected.diveRate,
          [TURN_SERIES]: corrected.turn,
          [ACC_H_SERIES]: corrected.accH,
          [ACC_V_SERIES]: corrected.accV,
          [ENERGY_SERIES]: corrected.energy,
          [LIFT_SERIES]: corrected.lift,
          [DRAG_SERIES]: corrected.drag,
        }
      : ground;

    var byName = {};
    DERIVED.forEach(function (name) {
      if (mapping[name]) byName[name] = mapping[name];
    });
    if (typeof window.applyChartWind === 'function') window.applyChartWind(byName);
    if (typeof window.refreshDataTable === 'function') window.refreshDataTable();
    if (typeof window.applySwoopWind === 'function') {
      window.applySwoopWind(corrected ? corrected.horizontal : null, corrected ? corrected.total : null);
    }
    state.active = !!corrected;
    refreshChips();
    refreshBadge();
    window.dispatchEvent(new Event('beesight-wind'));
  }

  function maybeUpdate() {
    if (!state.active) return;
    applyToPage(true);
    refreshControls();
  }

  //  Page notices and badges  //

  function notice(text) {
    var node = document.getElementById('wind-notice');
    if (!node) return;
    node.textContent = text || '';
    node.hidden = !text;
  }

  function refreshBadge() {
    var badge = document.getElementById('wind-online-badge');
    if (badge) badge.hidden = !(state.mode !== 'none' && state.onlineSource);
  }

  function refreshChips() {
    document.querySelectorAll('.wind-chip').forEach(function (chip) {
      chip.hidden = state.mode === 'none';
      chip.textContent = state.active ? 'Wind correction' : 'Apply wind correction';
      chip.classList.toggle('off', !state.active);
    });
  }

  //  Wind tab controls  //

  function editorInputs() {
    return document.querySelectorAll(
      '#wind-card input[type="number"], #wind-card #wind-add-layer, #wind-card #wind-toggle, #wind-card #wind-fetch',
    );
  }

  function refreshControls() {
    var disabled = state.mode === 'none';
    editorInputs().forEach(function (node) {
      if (node.id === 'wind-fetch' && node.dataset.busy === 'yes') return;
      node.disabled = disabled;
    });
    var toggle = document.getElementById('wind-toggle');
    if (toggle) {
      toggle.hidden = state.mode === 'none';
      toggle.textContent = state.active ? 'Remove wind correction' : 'Apply wind correction';
      toggle.classList.toggle('wind-on', state.active);
    }
    var fetchButton = document.getElementById('wind-fetch');
    if (fetchButton) fetchButton.hidden = state.mode === 'none';
    var toolControls = document.getElementById('wind-tool-controls');
    if (toolControls) toolControls.hidden = state.mode === 'none';
  }

  function syncEditors() {
    var single = document.getElementById('wind-single');
    var layers = document.getElementById('wind-layers');
    if (single) single.hidden = state.mode !== 'single';
    if (layers) layers.hidden = state.mode !== 'layered';

    var speedNode = document.getElementById('wind-single-speed');
    var fromNode = document.getElementById('wind-single-from');
    if (speedNode) speedNode.value = Number((state.single.speed * speedFactor()).toFixed(1));
    if (fromNode) fromNode.value = Number(state.single.from.toFixed(0));
    var speedLabel = document.getElementById('wind-unit-speed');
    var speedLabel2 = document.getElementById('wind-unit-speed-2');
    var heightLabel = document.getElementById('wind-unit-height');
    if (speedLabel) speedLabel.textContent = units().speedUnit;
    if (speedLabel2) speedLabel2.textContent = units().speedUnit;
    if (heightLabel) heightLabel.textContent = units().heightUnit;
    renderLayers();
    refreshControls();
  }

  function readSingle() {
    var speed = Number(document.getElementById('wind-single-speed').value);
    var from = Number(document.getElementById('wind-single-from').value);
    state.single = {
      speed: (isFinite(speed) ? speed : 0) / speedFactor(),
      from: isFinite(from) ? ((from % 360) + 360) % 360 : 0,
    };
  }

  function renderLayers() {
    var body = document.getElementById('wind-layers-body');
    if (!body) return;
    var factor = speedFactor();
    var heights = heightFactor();
    body.innerHTML = '';
    state.layers.forEach(function (layer, index) {
      var row = document.createElement('tr');
      if (state.heldRange && (layer.altitude < state.heldRange.low || layer.altitude > state.heldRange.high)) {
        row.className = 'held';
        row.title = 'Held: repeats the nearest measured wind.';
      }
      row.innerHTML =
        '<td><input type="number" data-layer="' + index + '" data-field="altitude" value="' + Number((layer.altitude * heights).toFixed(0)) + '"></td>' +
        '<td><input type="number" data-layer="' + index + '" data-field="speed" value="' + Number((layer.speed * factor).toFixed(1)) + '"></td>' +
        '<td><input type="number" data-layer="' + index + '" data-field="from" min="0" max="359" value="' + Number(layer.from.toFixed(0)) + '"></td>' +
        '<td><button class="pill set" data-remove-layer="' + index + '">Remove</button></td>';
      body.appendChild(row);
    });
    body.querySelectorAll('input[data-layer]').forEach(function (input) {
      input.addEventListener('change', function () {
        var index = Number(input.dataset.layer);
        var field = input.dataset.field;
        var value = Number(input.value);
        if (!isFinite(value)) return;
        if (field === 'altitude') state.layers[index].altitude = value / heights;
        if (field === 'speed') state.layers[index].speed = value / factor;
        if (field === 'from') state.layers[index].from = ((value % 360) + 360) % 360;
        state.onlineSource = false;
        refreshBadge();
        maybeUpdate();
      });
    });
    body.querySelectorAll('[data-remove-layer]').forEach(function (button) {
      button.addEventListener('click', function () {
        state.layers.splice(Number(button.dataset.removeLayer), 1);
        state.onlineSource = false;
        refreshBadge();
        renderLayers();
        maybeUpdate();
      });
    });
  }

  function toggleCorrection() {
    if (state.active) {
      applyToPage(false);
      refreshControls();
      return;
    }
    if (state.mode === 'single') readSingle();
    applyToPage(true);
    refreshControls();
  }

  function setMode(mode) {
    var previous = state.mode;
    state.mode = mode;
    if (mode === 'none' && state.active) {
      applyToPage(false);
    } else if (mode !== 'none' && state.active) {
      applyToPage(true);
    }
    syncEditors();
    refreshChips();
    refreshBadge();
    refreshToolState();
    if (previous !== mode && tool.ready && tool.band && (mode === 'single' || mode === 'layered')) {
      storeSelection();
      renderTool();
    }
  }

  //  Online wind  //

  function archiveUrl(model) {
    var date = new Date(windSite.time).toISOString().slice(0, 10);
    var speed = PRESSURE_LEVELS.map(function (level) { return 'wind_speed_' + level + 'hPa'; }).join(',');
    var from = PRESSURE_LEVELS.map(function (level) { return 'wind_direction_' + level + 'hPa'; }).join(',');
    var heights = PRESSURE_LEVELS.map(function (level) { return 'geopotential_height_' + level + 'hPa'; }).join(',');
    return (
      FETCH_HOST +
      '?latitude=' + windSite.latitude.toFixed(4) +
      '&longitude=' + windSite.longitude.toFixed(4) +
      '&start_date=' + date + '&end_date=' + date +
      '&hourly=' + speed + ',' + from + ',' + heights +
      '&wind_speed_unit=ms&timezone=GMT&models=' + model
    );
  }

  function parseProfile(body) {
    var hourly = body && body.hourly;
    if (!hourly || !hourly.time || hourly.time.length === 0) return null;
    var target = Date.parse(windSite.time);
    var index = 0;
    var best = Infinity;
    hourly.time.forEach(function (hour, i) {
      var distance = Math.abs(Date.parse(hour + ':00Z') - target);
      if (isFinite(distance) && distance < best) {
        best = distance;
        index = i;
      }
    });
    var levels = [];
    PRESSURE_LEVELS.forEach(function (level) {
      var speed = (hourly['wind_speed_' + level + 'hPa'] || [])[index];
      var from = (hourly['wind_direction_' + level + 'hPa'] || [])[index];
      var height = (hourly['geopotential_height_' + level + 'hPa'] || [])[index];
      if (typeof speed !== 'number' || typeof from !== 'number') return;
      levels.push({ altitude: typeof height === 'number' ? height : 0, speed: speed, from: from });
    });
    levels.sort(function (a, b) { return a.altitude - b.altitude; });
    return levels.length > 0 ? levels : null;
  }

  function fetchModel(model) {
    return fetch(archiveUrl(model))
      .then(function (response) {
        if (!response.ok) return null;
        return response.json().then(parseProfile).catch(function () { return null; });
      })
      .catch(function () { return null; });
  }

  function fetchProfile() {
    var attempt = Promise.resolve(null);
    MODELS.forEach(function (model) {
      attempt = attempt.then(function (found) {
        return found || fetchModel(model);
      });
    });
    return attempt;
  }

  /** Metadata stores the service levels with the meteorological field named direction. */
  function fromStored(levels) {
    return levels.map(function (level) {
      return { altitude: level.altitude, speed: level.speed, from: level.direction };
    });
  }

  /** Re-samples a profile on a fixed altitude grid, every stepFeet from the ground up to the ceiling. */
  function toGrid(levels, stepFeet, ceilingMetres) {
    var step = stepFeet * 0.3048;
    var top = levels[levels.length - 1].altitude;
    if (isFinite(ceilingMetres) && ceilingMetres > 0) top = Math.min(top, ceilingMetres);
    var grid = [];
    for (var altitude = 0; altitude <= top + 1e-6; altitude += step) {
      var lower = levels[0];
      var upper = levels[levels.length - 1];
      if (altitude <= lower.altitude) {
        grid.push({ altitude: altitude, speed: lower.speed, from: lower.from });
      } else if (altitude >= upper.altitude) {
        grid.push({ altitude: altitude, speed: upper.speed, from: upper.from });
      } else {
        for (var i = 1; i < levels.length; i++) {
          if (altitude <= levels[i].altitude) {
            var a = levels[i - 1];
            var b = levels[i];
            var t = (altitude - a.altitude) / (b.altitude - a.altitude);
            grid.push({
              altitude: altitude,
              speed: a.speed + (b.speed - a.speed) * t,
              from: a.from + shortestArc(a.from, b.from) * t,
            });
            break;
          }
        }
      }
    }
    return grid;
  }

  function storeFetchedProfile(profile) {
    state.heldRange = null;
    var grid = toGrid(profile, 1000, Math.max.apply(null, valuesOf(ALTITUDE_SERIES)));
    if (state.mode === 'single') {
      state.single = meanWind(grid);
      syncEditors();
    } else {
      state.layers = grid;
      renderLayers();
    }
    state.onlineSource = true;
    refreshBadge();
    applyToPage(true);
    refreshControls();
  }

  function onFetch() {
    var fetchButton = document.getElementById('wind-fetch');
    if (typeof windSite === 'undefined' || windSite === null) {
      notice('No GPS position in this flight, so there is no wind to fetch.');
      return;
    }
    fetchButton.dataset.busy = 'yes';
    fetchButton.disabled = true;
    fetchButton.textContent = 'Fetching…';
    notice('');
    tool.band = null;
    tool.fit = null;
    tool.layerFits = null;
    renderTool();

    var stored =
      airData.wind && airData.wind.levels && airData.wind.levels.length ? fromStored(airData.wind.levels) : null;
    (stored ? Promise.resolve(stored) : fetchProfile())
      .then(function (profile) {
        if (profile) {
          storeFetchedProfile(profile);
        } else if (stored) {
          notice('Live wind unavailable; keeping the stored wind on this page.');
        } else {
          notice('No wind data available for this flight.');
        }
      })
      .finally(function () {
        fetchButton.dataset.busy = 'no';
        fetchButton.disabled = false;
        fetchButton.textContent = 'Fetch online wind';
        refreshControls();
      });
  }

  //  Wind tool: altitude strip, drift circle and hodograph wheel  //

  function toolFactors() {
    return { height: heightFactor(), speed: speedFactor() };
  }

  function stripOption() {
    var factors = toolFactors();
    return {
      animation: false,
      aria: { enabled: true, label: { description: 'Altitude profile of the flight, used to pick the range to fit.' } },
      grid: { left: 56, right: 16, top: 24, bottom: 34 },
      tooltip: { trigger: 'axis', textStyle: { fontSize: 10 } },
      brush: { xAxisIndex: 0, brushType: 'lineX', brushMode: 'single', transformable: false, throttleType: 'debounce', toolbox: [] },
      dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseWheel: false, moveOnMouseMove: false }],
      toolbox: { show: false },
      xAxis: {
        type: 'value',
        min: tool.xs[0],
        max: tool.xs[tool.xs.length - 1],
        name: 'Time (s)',
        nameLocation: 'middle',
        nameGap: 20,
        nameTextStyle: { fontSize: 10 },
        axisLabel: { fontSize: 10, hideOverlap: true, formatter: function (v) { return String(Math.round(v)); } },
      },
      yAxis: {
        type: 'value',
        name: 'Altitude (' + units().heightUnit + ')',
        nameTextStyle: { fontSize: 10 },
        axisLabel: { fontSize: 10, formatter: shortNumber },
      },
      series: [
        {
          type: 'line',
          symbol: 'none',
          lineStyle: { width: 1, color: '#1f77b4' },
          data: tool.xs.map(function (x, i) { return [x, tool.altitude[i] * factors.height]; }),
          markArea: tool.band
            ? {
                silent: true,
                itemStyle: { color: 'rgba(255, 0, 0, 0.10)' },
                data: [[{ xAxis: tool.xs[tool.band.from] }, { xAxis: tool.xs[tool.band.to] }]],
              }
            : { data: [] },
          markLine: tool.band
            ? {
                silent: true,
                symbol: 'none',
                lineStyle: { type: 'dashed', color: '#ff0000', width: 1 },
                label: { show: false },
                data: [{ xAxis: tool.xs[tool.band.from] }, { xAxis: tool.xs[tool.band.to] }],
              }
            : { data: [] },
        },
      ],
    };
  }

  function wheelOption() {
    var factors = toolFactors();
    var east = tool.velE.map(function (v) { return v * factors.speed; });
    var north = tool.velN.map(function (v) { return v * factors.speed; });
    var box = document.getElementById('wind-wheel');

    var limitIndices = [];
    if (tool.band) {
      for (var index = tool.band.from; index <= tool.band.to; index++) limitIndices.push(index);
    }
    var radii = (limitIndices.length > 0 ? limitIndices : east.map(function (_, i) { return i; }))
      .map(function (i) { return Math.sqrt(east[i] * east[i] + north[i] * north[i]); })
      .sort(function (a, b) { return a - b; });
    var limit = Math.max(5, (radii[Math.floor(radii.length * 0.98)] || 0) * 1.15);
    var fits = state.mode === 'single' ? (tool.fit && tool.fit.circle ? [tool.fit] : []) : tool.layerFits || [];
    fits.forEach(function (fit) {
      var magnitude = Math.sqrt((fit.windE || 0) * (fit.windE || 0) + (fit.windN || 0) * (fit.windN || 0));
      var ringRadius = isFinite(fit.radius) ? fit.radius : 0;
      limit = Math.max(limit, (magnitude + ringRadius) * factors.speed * 1.1);
    });
    var limit2 = isFinite(limit) && limit > 0 ? limit : 20;
    limit2 = limit2 <= 20 ? Math.ceil(limit2 / 5) * 5 : Math.ceil(limit2 / 10) * 10;

    var series = [];
    [0.25, 0.5, 0.75, 1].forEach(function (fraction) {
      var ring = [];
      for (var angle = 0; angle <= 360; angle += 6) {
        var radians = (angle * Math.PI) / 180;
        ring.push([limit2 * fraction * Math.cos(radians), limit2 * fraction * Math.sin(radians)]);
      }
      series.push({ type: 'line', symbol: 'none', silent: true, lineStyle: { width: 1, color: '#e0e0e0' }, data: ring });
    });

    var selected = null;
    if (tool.band) {
      selected = [];
      for (var i = tool.band.from; i <= tool.band.to; i++) selected.push([east[i], north[i]]);
    }
    series.push({
      type: 'scatter',
      symbolSize: 2,
      silent: true,
      itemStyle: { color: selected ? '#1f77b4' : 'rgba(31,119,180,0.35)' },
      data: selected || tool.xs.map(function (x, i) { return [east[i], north[i]]; }),
    });

    var arcsOnly = tool.layerFits && tool.layerFits.length > 0;
    fits.forEach(function (fit) {
      if (!arcsOnly && fit.circle) {
        series.push({
          type: 'line',
          symbol: 'none',
          silent: true,
          lineStyle: { width: 1, color: '#d62728' },
          data: fit.circle.map(function (point) {
            return [point[0] * factors.speed, point[1] * factors.speed];
          }),
        });
      }
      if (fit.arc) {
        series.push({
          type: 'line',
          symbol: 'none',
          silent: true,
          lineStyle: { width: 2, color: '#ff0000' },
          data: fit.arc.map(function (point) {
            return [point[0] * factors.speed, point[1] * factors.speed];
          }),
        });
      }
    });

    var side = Math.max(160, Math.min((box ? box.clientWidth : 640) - 150, (box ? box.clientHeight : 420) - 90));
    var boxWidth = box ? box.clientWidth : 640;

    return {
      animation: false,
      aria: { enabled: true, label: { description: 'Hodograph of ground velocity: the drift circle is the wind, its radius the airspeed.' } },
      grid: { left: Math.max(56, (boxWidth - side) / 2), top: 36, width: side, height: side },
      tooltip: { textStyle: { fontSize: 10 } },
      xAxis: {
        type: 'value', min: -limit2, max: limit2,
        name: 'east ' + units().speedUnit, nameLocation: 'end', nameGap: 10, nameTextStyle: { fontSize: 10 },
        axisLabel: { fontSize: 10, formatter: shortNumber },
        splitNumber: 4,
        splitLine: { lineStyle: { color: '#f0f0f0' } },
      },
      yAxis: {
        type: 'value', min: -limit2, max: limit2,
        name: 'north ' + units().speedUnit, nameLocation: 'middle', nameRotate: 90, nameGap: 40, nameTextStyle: { fontSize: 10 },
        axisLabel: { fontSize: 10, formatter: shortNumber },
        splitNumber: 4,
        splitLine: { lineStyle: { color: '#f0f0f0' } },
      },
      series: series,
    };
  }

  function fitStatsText() {
    var node = document.getElementById('wind-fit-stats');
    if (!node) return;
    var factors = toolFactors();
    if (!tool.band) {
      node.textContent = 'No range selected.';
      return;
    }
    var meanAlt = 0;
    for (var i = tool.band.from; i <= tool.band.to; i++) meanAlt += tool.altitude[i];
    meanAlt /= tool.band.to - tool.band.from + 1;
    var sweep = unwrap(tool.band.courses);
    var span = Math.max.apply(null, sweep) - Math.min.apply(null, sweep);
    var text =
      (tool.band.to - tool.band.from + 1) + ' samples · mean altitude ' +
      Number((meanAlt * factors.height).toFixed(0)) + ' ' + units().heightUnit +
      ' · sweep ' + Number(span.toFixed(0)) + '°';
    if (tool.layerFits && tool.layerFits.length > 0) {
      if (state.heldRange) {
        text +=
          ' · measured ' + Number((state.heldRange.low * factors.height).toFixed(0)) + '–' +
          Number((state.heldRange.high * factors.height).toFixed(0)) + ' ' + units().heightUnit;
      }
      if (tool.fit && tool.fit.fellBack) text += ' · shear not resolvable, uniform';
      else if (tool.fit && tool.fit.shear) {
        text += ' · shear ' + Number((tool.fit.shear * factors.speed * 0.3048).toFixed(1)) + ' ' +
          units().speedUnit + '/1000 ' + units().heightUnit;
      }
    } else if (tool.fit) {
      text +=
        ' · wind ' + Number((tool.fit.speed * factors.speed).toFixed(1)) + ' ' + units().speedUnit +
        ' from ' + Number(tool.fit.from.toFixed(0)) + '°';
    }
    node.textContent = text;
  }

  function renderTool() {
    if (!tool.ready) return;
    tool.strip.setOption(stripOption(), true);
    tool.wheel.setOption(wheelOption(), true);
    fitStatsText();
    refreshToolState();
  }

  function kasaFit(from, to, indices, cloud) {
    var east = cloud ? cloud.east : tool.velE;
    var north = cloud ? cloud.north : tool.velN;
    var sample = indices || null;
    var n = sample ? sample.length : to - from + 1;
    if (n < 3) return null;
    var at = function (i) { return sample ? sample[i] : from + i; };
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
    var from = (Math.atan2(-windE, -windN) * 180) / Math.PI;
    return {
      windE: windE,
      windN: windN,
      radius: radius,
      speed: speed,
      from: ((from % 360) + 360) % 360,
      count: n,
    };
  }

  function decorate(fit, indices) {
    fit.circle = [];
    for (var angle = 0; angle <= 360; angle += 5) {
      var radians = (angle * Math.PI) / 180;
      fit.circle.push([fit.windE + fit.radius * Math.cos(radians), fit.windN + fit.radius * Math.sin(radians)]);
    }
    var angles = indices.map(function (k) {
      return (Math.atan2(tool.velN[k] - fit.windN, tool.velE[k] - fit.windE) * 180) / Math.PI;
    });
    var unwrapped = [angles[0]];
    for (var a = 1; a < angles.length; a++) {
      unwrapped.push(unwrapped[a - 1] + wrapSigned(angles[a] - angles[a - 1]));
    }
    var start = Math.min.apply(null, unwrapped);
    var finish = Math.max.apply(null, unwrapped);
    fit.arc = [];
    var step = Math.max(2, (finish - start) / 120);
    for (var deg = start; deg <= finish; deg += step) {
      var rad = (deg * Math.PI) / 180;
      fit.arc.push([fit.windE + fit.radius * Math.cos(rad), fit.windN + fit.radius * Math.sin(rad)]);
    }
    return fit;
  }


  /**
   * Fits one drift model to the whole selection: the wind varies linearly with altitude, and every sample lies on a
   * circle of radius equal to the airspeed around the wind at its own altitude. Altitude is scaled to kilometres so the
   * shear terms stay comparable with the wind components.
   *
   * The fit alternates three linear sub-problems (centre, shear, radius), each solved by Gauss-Newton on a 2x2 or 1x1
   * system; that keeps every step monotone instead of letting a full 5-parameter solve wander off.
   */
  function windModelFit(indices, shear, cloud) {
    var altitudes = cloud ? cloud.altitudes : valuesOf(ALTITUDE_SERIES);
    var east = cloud ? cloud.east : tool.velE;
    var north = cloud ? cloud.north : tool.velN;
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
      return [
        (-gradient[0] * normal[1][1] + gradient[1] * normal[0][1]) / det,
        (-gradient[1] * normal[0][0] + gradient[0] * normal[1][0]) / det,
      ];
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

      var nc = [[0, 0], [0, 0]];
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
        var ns = [[0, 0], [0, 0]];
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

    var fellBack = false;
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
      var information = [[0, 0], [0, 0]];
      var half = 1e-4;
      for (var row = 0; row < count; row++) {
        var u = offsets(row);
        var d0 = distance(row);
        var jx = d0[0] === 0 ? 0 : (-d0[1] / d0[0]) * u;
        var jy = d0[0] === 0 ? 0 : (-d0[2] / d0[0]) * u;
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

  /** Fits the drift model on the selected range and stores it in the chosen mode, without applying it. */
  function storeSelection() {
    var node = document.getElementById('wind-fit-stats');
    if (!tool.band) {
      if (node) node.textContent = 'Drag a range on the altitude graph first.';
      return;
    }
    var indices = [];
    for (var i = tool.band.from; i <= tool.band.to; i++) indices.push(i);
    if (indices.length < 3) {
      if (node) node.textContent = 'Select a few samples first.';
      return;
    }
    var shear = state.mode !== 'single';
    var model = windModelFit(indices, shear);
    if (!model) {
      if (node) node.textContent = 'Not a circling range: pick a turning part of the flight.';
      return;
    }

    if (!shear) {
      var fit = {
        windE: model.windE,
        windN: model.windN,
        radius: model.radius,
        speed: model.vectorAt(0).speed,
        from: model.vectorAt(0).from,
        count: model.count,
      };
      decorate(fit, indices);
      tool.fit = fit;
      tool.layerFits = null;
      state.single = { speed: fit.speed, from: fit.from };
      syncEditors();
    } else {
      var altitudes = valuesOf(ALTITUDE_SERIES);
      var stepMetres = 1000 * 0.3048;
      var half = stepMetres / 2;
      var lowSample = Infinity;
      var highSample = -Infinity;
      for (var s = tool.band.from; s <= tool.band.to; s++) {
        lowSample = Math.min(lowSample, altitudes[s]);
        highSample = Math.max(highSample, altitudes[s]);
      }
      var rows =
        state.layers.length > 0
          ? state.layers.map(function (layer) { return layer.altitude; })
          : [0];

      var layerFits = [];
      var grid = rows.map(function (rowAltitude) {
        var bounded = Math.min(Math.max(rowAltitude, lowSample), highSample);
        var vector = model.vectorAt(bounded);
        var subset = [];
        for (var k = tool.band.from; k <= tool.band.to; k++) {
          if (Math.abs(altitudes[k] - rowAltitude) <= half) subset.push(k);
        }
        if (subset.length >= 3) {
          var radii = [];
          var angles = [];
          subset.forEach(function (index) {
            var centre = model.centreAt(altitudes[index]);
            var dx = tool.velE[index] - centre[0];
            var dy = tool.velN[index] - centre[1];
            radii.push(Math.sqrt(dx * dx + dy * dy));
            angles.push((Math.atan2(dy, dx) * 180) / Math.PI);
          });
          var radius = radii.reduce(function (total, value) { return total + value; }, 0) / radii.length;
          var unwrapped = [angles[0]];
          for (var a = 1; a < angles.length; a++) {
            unwrapped.push(unwrapped[a - 1] + wrapSigned(angles[a] - angles[a - 1]));
          }
          var start = Math.min.apply(null, unwrapped);
          var finish = Math.max.apply(null, unwrapped);
          var residual = radii.reduce(function (total, value) { return total + (value - radius) * (value - radius); }, 0);
          var spread = Math.sqrt(residual / radii.length);
          if (finish - start < 150 || spread > 5) return { altitude: rowAltitude, speed: vector.speed, from: vector.from };
          var arc = [];
          var arcStep = Math.max(2, (finish - start) / 120);
          for (var deg = start; deg <= finish; deg += arcStep) {
            var radians = (deg * Math.PI) / 180;
            arc.push([vector.windE + radius * Math.cos(radians), vector.windN + radius * Math.sin(radians)]);
          }
          layerFits.push({ windE: vector.windE, windN: vector.windN, radius: radius, arc: arc });
        }
        return { altitude: rowAltitude, speed: vector.speed, from: vector.from };
      });

      var meanAltitude = 0;
      for (var m = tool.band.from; m <= tool.band.to; m++) meanAltitude += altitudes[m];
      meanAltitude /= tool.band.from === tool.band.to ? 1 : tool.band.to - tool.band.from + 1;
      var meanVector = model.vectorAt(meanAltitude);
      tool.fit = {
        windE: meanVector.windE,
        windN: meanVector.windN,
        speed: meanVector.speed,
        from: meanVector.from,
        count: model.count,
        shear: Math.sqrt(model.shearE * model.shearE + model.shearN * model.shearN),
      };
      tool.layerFits = layerFits;
      state.heldRange = { low: lowSample, high: highSample };
      state.layers = grid;
      renderLayers();
    }
    state.onlineSource = false;
    refreshBadge();
    fitStatsText();
  }

  function selectRange(fromX, toX) {
    var lo = Math.min(fromX, toX);
    var hi = Math.max(fromX, toX);
    var from = 0;
    while (from < tool.xs.length && tool.xs[from] < lo) from++;
    var to = tool.xs.length - 1;
    while (to > 0 && tool.xs[to] > hi) to--;
    if (to <= from) return;
    var courses = new Array(to - from + 1);
    for (var i = from; i <= to; i++) courses[i - from] = ground[COURSE_SERIES][i];
    tool.band = { from: from, to: to, courses: courses };
    tool.fit = null;
    tool.layerFits = null;
    storeSelection();
    renderTool();
  }

  function refreshToolState() {
    var card = document.getElementById('wind-card');
    var enabled = state.mode === 'single' || state.mode === 'layered';
    if (card) card.classList.toggle('wind-tool-off', !enabled);
    if (tool.strip) {
      tool.strip.dispatchAction({
        type: 'takeGlobalCursor',
        key: 'brush',
        brushOption: enabled ? { brushType: 'lineX', brushMode: 'single' } : { brushType: false },
      });
    }
  }

  /** Time ranges of the plane ride, freefall and canopy from the jump markers on the altitude series. */
  function stageRanges() {
    var raw = (option.series && option.series[0] ? option.series[0].data || [] : []).filter(function (item) {
      return !Array.isArray(item) && item && item.name;
    });
    var marks = {};
    raw.forEach(function (mark) {
      marks[mark.name] = mark.value ? mark.value[0] : null;
    });
    var last = tool.xs[tool.xs.length - 1];
    var exit = marks.Exit;
    var canopy = marks.Canopy;
    var landing = marks.Landing === undefined || marks.Landing === null ? last : marks.Landing;
    return {
      plane: exit === undefined || exit === null ? null : [tool.xs[0], exit],
      freefall: exit === undefined || exit === null || canopy === undefined || canopy === null ? null : [exit, canopy],
      canopy: canopy === undefined || canopy === null ? null : [canopy, landing],
    };
  }

  function setupTool() {
    var stripEl = document.getElementById('wind-alt-strip');
    var wheelEl = document.getElementById('wind-wheel');
    if (!stripEl || !wheelEl) return;

    tool.xs = seriesByName[ALTITUDE_SERIES].map(function (pair) { return pair[0]; });
    tool.altitude = valuesOf(ALTITUDE_SERIES);
    tool.velE = ground[SPEED_SERIES].map(function (v, i) {
      return v * Math.sin((ground[COURSE_SERIES][i] * Math.PI) / 180);
    });
    tool.velN = ground[SPEED_SERIES].map(function (v, i) {
      return v * Math.cos((ground[COURSE_SERIES][i] * Math.PI) / 180);
    });

    function fitHeight() {
      var left = document.getElementById('wind-tool-left');
      var card = document.getElementById('wind-card');
      if (!left || !card) return;
      if (window.innerWidth <= 900) {
        left.style.height = '';
        wheelEl.style.height = Math.round(Math.max(240, Math.min(320, window.innerWidth - 60))) + 'px';
        return;
      }
      var top = card.getBoundingClientRect().top;
      var available = Math.max(560, window.innerHeight - top - 16);
      left.style.height = available + 'px';
      wheelEl.style.height = Math.max(300, available - 158) + 'px';
    }

    function wireButtons() {
      var all = document.getElementById('wind-select-all');
      if (all) {
        all.addEventListener('click', function () {
          if (tool.xs.length > 1) selectRange(tool.xs[0], tool.xs[tool.xs.length - 1]);
        });
      }
      var stages = stageRanges();
      [
        ['wind-select-plane', stages.plane],
        ['wind-select-freefall', stages.freefall],
        ['wind-select-canopy', stages.canopy],
      ].forEach(function (pair) {
        var node = document.getElementById(pair[0]);
        if (!node) return;
        node.disabled = pair[1] === null;
        node.addEventListener('click', function () {
          if (pair[1] !== null) selectRange(pair[1][0], pair[1][1]);
        });
      });
    }

    function ensure() {
      if (stripEl.clientWidth === 0) return;
      fitHeight();
      if (!tool.strip) {
        stripEl.setAttribute('role', 'img');
        stripEl.setAttribute('aria-label', 'Altitude profile for picking the wind fitting range');
        wheelEl.setAttribute('role', 'img');
        wheelEl.setAttribute('aria-label', 'Hodograph of ground velocity with the fitted wind circles');
        tool.strip = echarts.init(stripEl, null, { useDirtyRect: true });
        tool.wheel = echarts.init(wheelEl, null, { useDirtyRect: true });
        tool.strip.on('brushEnd', function (event) {
          var area = event && event.areas && event.areas[0];
          if (!area || !area.coordRange) return;
          selectRange(area.coordRange[0], area.coordRange[1]);
          tool.strip.dispatchAction({ type: 'brush', areas: [] });
        });
        wireButtons();
        tool.ready = true;
        renderTool();
      } else {
        tool.strip.resize();
        tool.wheel.resize();
        renderTool();
      }
    }

    if (typeof ResizeObserver === 'function') new ResizeObserver(ensure).observe(stripEl);
    else window.addEventListener('resize', ensure);

    window.addEventListener('resize', fitHeight);
    window.addEventListener('beesight-units', function () {
      if (tool.ready) {
        fitHeight();
        renderTool();
      }
    });

    /** Test/debug hook: fit a range given in elapsed seconds, without drawing a brush. */
    window.windToolFit = function (fromX, toX) {
      ensure();
      selectRange(fromX, toX);
      return tool.fit
        ? { speed: tool.fit.speed, from: tool.fit.from, count: tool.fit.count, layers: tool.layerFits ? tool.layerFits.length : 0 }
        : null;
    };
    window.windToolBand = function () {
      return tool.band ? { from: tool.band.from, to: tool.band.to } : null;
    };
    /** Test hook: fits the altitude model on a synthetic cloud of {e, n, alt} points. */
    window.windModelTest = function (points, shear) {
      var cloud = {
        east: points.map(function (point) { return point.e; }),
        north: points.map(function (point) { return point.n; }),
        altitudes: points.map(function (point) { return point.alt; }),
      };
      var indices = points.map(function (_, i) { return i; });
      var model = windModelFit(indices, shear, cloud);
      if (!model) return null;
      var mid = points.reduce(function (total, point) { return total + point.alt; }, 0) / points.length;
      var vector = model.vectorAt(mid);
      return {
        speed: vector.speed,
        from: vector.from,
        shear: Math.sqrt(model.shearE * model.shearE + model.shearN * model.shearN),
        fellBack: !!model.fellBack,
        radius: model.radius,
      };
    };

    /** Test hook: fits an arbitrary cloud of east/north velocity points. */
    window.windToolFitPoints = function (points) {
      var savedE = tool.velE;
      var savedN = tool.velN;
      tool.velE = points.map(function (point) { return point.e; });
      tool.velN = points.map(function (point) { return point.n; });
      var fit = kasaFit(0, points.length - 1, null);
      tool.velE = savedE;
      tool.velN = savedN;
      return fit ? { speed: fit.speed, from: fit.from, radius: fit.radius, count: fit.count } : null;
    };
  }

  //  Wiring  //

  function initialise() {
    state.mode = 'none';
    var none = document.querySelector('input[name="wind-mode"][value="none"]');
    if (none) none.checked = true;

    document.querySelectorAll('input[name="wind-mode"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (radio.checked) setMode(radio.value);
      });
    });

    var speedNode = document.getElementById('wind-single-speed');
    var fromNode = document.getElementById('wind-single-from');
    [speedNode, fromNode].forEach(function (node) {
      if (!node) return;
      node.addEventListener('change', function () {
        readSingle();
        state.onlineSource = false;
        refreshBadge();
        maybeUpdate();
      });
    });

    var add = document.getElementById('wind-add-layer');
    if (add) {
      add.addEventListener('click', function () {
        var top = state.layers.reduce(function (high, layer) { return Math.max(high, layer.altitude); }, 0);
        state.layers.push({ altitude: top + 304.8, speed: 0, from: 0 });
        state.onlineSource = false;
        refreshBadge();
        renderLayers();
        maybeUpdate();
      });
    }

    var toggle = document.getElementById('wind-toggle');
    if (toggle) toggle.addEventListener('click', toggleCorrection);
    document.querySelectorAll('.wind-chip').forEach(function (chip) {
      chip.addEventListener('click', toggleCorrection);
    });

    var fetchButton = document.getElementById('wind-fetch');
    if (fetchButton) fetchButton.addEventListener('click', onFetch);

    window.addEventListener('beesight-units', function () {
      syncEditors();
      if (state.active) applyToPage(true);
    });

    if (airData.wind && airData.wind.levels && state.layers.length === 0) {
      state.heldRange = null;
      state.layers = toGrid(fromStored(airData.wind.levels), 1000, Math.max.apply(null, valuesOf(ALTITUDE_SERIES)));
      state.single = meanWind(state.layers);
      state.onlineSource = true;
    }

    syncEditors();
    refreshChips();
    refreshToolState();
    refreshBadge();
    fitStatsText();

    window.windActive = function () { return state.active; };
    window.windAt = windVectorAt;
  }

  /** Lets the page and the tests read the current correction state. */
  window.windValues = function () {
    return {
      mode: state.mode,
      active: state.active,
      single: { speed: state.single.speed, from: state.single.from },
      layers: state.layers.map(function (layer) {
        return { altitude: layer.altitude, speed: layer.speed, from: layer.from };
      }),
      onlineSource: state.onlineSource,
    };
  };

  /** Bootstraps the correction once the chart option is decoded. */
  window.initWind = function (decodedOption) {
    if (typeof airData === 'undefined' || airData === null) return;
    option = decodedOption;
    seriesByName = {};
    (option.series || []).forEach(function (series) {
      seriesByName[series.name] = (series.data || []).filter(Array.isArray);
    });
    ground = {};
    DERIVED.forEach(function (name) {
      ground[name] = (valuesOf(name) || []).slice();
    });
    initialise();
    setupTool();
    refreshToolState();
  };
})();
