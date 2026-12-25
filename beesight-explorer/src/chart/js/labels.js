/**
 * Every human-readable label of the flight view. The payloads carry stable ids; this module is the
 * single place that turns them into text and normalises the decoded payloads before any consumer
 * reads them, so the generated Scala code never contains visible wording.
 */
window.beesightLabels = (function () {
  var traces = {
    altitude: 'Altitude (m)',
    verticalSpeed: 'Vertical speed (m/s)',
    horizontalSpeed: 'Horizontal speed (m/s)',
    totalSpeed: 'Total speed (m/s)',
    course: 'Course (deg)',
    courseRate: 'Course rate (deg/s)',
    glideRatio: 'Glide ratio',
    liftCoefficient: 'Lift coefficient',
    dragCoefficient: 'Drag coefficient',
    diveAngle: 'Dive angle (deg)',
    diveRate: 'Dive rate (deg/s)',
    turnRate: 'Turn rate (deg/s)',
    accelerationH: 'Acceleration H (m/s²)',
    accelerationV: 'Acceleration V (m/s²)',
    totalEnergy: 'Total energy (J/kg)',
  };

  var markers = {
    takeoff: 'Takeoff',
    exit: 'Exit',
    canopy: 'Canopy',
    landing: 'Landing',
    divePoint: 'Dive point',
    turnInitiation: 'Turn initiation',
    rolloutStart: 'Rollout start',
    bottomOfTurn: 'Bottom of turn',
  };

  var axisName = 'Time from exit (mm:ss)';
  var ariaDescription = 'Traces of altitude, speeds, coefficients and flight metrics over elapsed time, with detected event markers.';

  /** Renames the decoded chart option's ids to labels in place, so every consumer reads display text. */
  function normalizeOption(option) {
    if (!option) return option;

    var idToLabel = {};
    (option.series || []).forEach(function (series) {
      var label = traces[series.name] || series.name;
      idToLabel[series.name] = label;
      series.name = label;
      (series.data || []).forEach(function (entry) {
        if (entry && !Array.isArray(entry) && entry.id) {
          entry.name = markers[entry.id] || entry.id;
        }
      });
    });

    var legend = option.legend;
    if (legend) {
      if (Array.isArray(legend.data)) {
        legend.data = legend.data.map(function (id) {
          return idToLabel[id] || id;
        });
      }
      if (legend.selected) {
        var remapped = {};
        Object.keys(legend.selected).forEach(function (id) {
          remapped[idToLabel[id] || id] = legend.selected[id];
        });
        legend.selected = remapped;
      }
    }

    option.aria = option.aria || {};
    option.aria.description = ariaDescription;
    if (option.xAxis && option.xAxis[1]) option.xAxis[1].name = axisName;

    return option;
  }

  /** The map payload carries marker ids; rename them to labels in place. */
  function normalizeMap(payload) {
    if (!payload) return payload;
    (payload.events || []).forEach(function (event) {
      event.n = markers[event.id] || event.id;
    });
    return payload;
  }

  function marker(id) {
    return markers[id] || id;
  }

  return {
    traces: traces,
    markers: markers,
    axisName: axisName,
    ariaDescription: ariaDescription,
    normalizeOption: normalizeOption,
    normalizeMap: normalizeMap,
    marker: marker,
  };
})();
