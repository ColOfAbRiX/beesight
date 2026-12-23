var axisSignificantDigits = 4;

function localeMeasurementSystem() {
  var tag = String(navigator.language || 'en-US').split('@')[0].replace(/_/g, '-');
  try {
    var locale = new Intl.Locale(tag);
    var system = locale.measurementSystem || (locale.getMeasurementSystem && locale.getMeasurementSystem());
    if (system) return system;
  } catch (error) {
    // fall through to the region table
  }
  var parts = tag.split('-');
  var region = parts.length > 1 && parts[1].length === 2 ? parts[1].toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(region) || region === '') {
    try {
      region = new Intl.Locale(tag).maximize().region || '';
    } catch (error) {
      region = '';
    }
  }
  if (region === 'US' || region === 'LR' || region === 'MM') return 'us';
  if (region === 'GB') return 'uk';
  return 'metric';
}

function localeUnits() {
  var imperial = localeMeasurementSystem() !== 'metric';
  return { height: imperial ? 'ft' : 'm', speed: imperial ? 'mph' : 'km/h' };
}

function initChart(option) {
  var chartEl = document.getElementById('chart');
  var zoomPill = document.getElementById('pill-zoom');
  var measurePill = document.getElementById('pill-measure');
  var exitPill = document.getElementById('pill-exit');
  var groundPill = document.getElementById('pill-ground');
  var pointsToggle = document.getElementById('points-toggle');
  var swoopToggle = document.getElementById('swoop-points-toggle');
  var heightSelect = document.getElementById('unit-height');
  var speedSelect = document.getElementById('unit-speed');
  var visible = {};
  var mode = 'z';
  var mStats = null;
  var pendingSet = null;

  var defaults = (typeof chartDefaults !== 'undefined') ? chartDefaults : { exit: 0, ground: 0 };
  var defaultExit = defaults.exit;
  var defaultGround = defaults.ground;
  var exitZero = defaultExit;
  var groundOffset = defaultGround;

  function fitHeight() {
    var top = chartEl.getBoundingClientRect().top;
    chartEl.style.height = Math.max(240, window.innerHeight - top - 6) + 'px';
  }

  fitHeight();

  var chart = echarts.init(chartEl, null, { useDirtyRect: true });
  option.tooltip = baseTooltip();
  if (option.series && option.series[0]) {
    var initialMarks = altitudeMarksConfig([{ xAxis: exitZero }, { yAxis: groundOffset }], []);
    option.series[0].markLine = initialMarks.markLine;
    option.series[0].markArea = initialMarks.markArea;
  }
  chart.setOption(option);

  var highlightX = null;
  var highlightLine = new echarts.graphic.Line({
    shape: { x1: 0, y1: 0, x2: 0, y2: 0 },
    style: { stroke: '#333', lineWidth: 1, lineDash: [4, 3] },
    silent: true,
    z: 95,
  });
  highlightLine.hide();
  chart.getZr().add(highlightLine);

  function gridRect() {
    var model = chart.getModel().getComponent('grid', 0);
    var system = model && model.coordinateSystem;
    return system && typeof system.getRect === 'function' ? system.getRect() : null;
  }

  function paintHighlight() {
    if (highlightX === null || !isFinite(highlightX)) {
      highlightLine.hide();
      chart.getZr().refresh();
      return;
    }
    var rect = gridRect();
    var px = chart.convertToPixel({ xAxisIndex: 0 }, highlightX);
    if (!rect || px === null || px === undefined || !isFinite(px) || px < rect.x - 0.5 || px > rect.x + rect.width + 0.5) {
      highlightLine.hide();
      chart.getZr().refresh();
      return;
    }
    highlightLine.attr({ shape: { x1: px, y1: rect.y, x2: px, y2: rect.y + rect.height } });
    highlightLine.show();
    chart.getZr().refresh();
  }

  window.setChartHighlight = function (x) {
    highlightX = isFinite(x) ? x : null;
    paintHighlight();
  };
  window.chartHighlight = function () {
    return highlightX;
  };

  var selected = (option.legend && option.legend.selected) || {};
  (option.series || []).forEach(function (series) {
    visible[series.name] = selected[series.name] !== false;
  });

  var altitudeData = option.series[0] ? option.series[0].data : [];
  var appliedPoints = altitudeData;
  var linePairs = altitudeData.filter(Array.isArray);
  var pairsOf = (option.series || []).map(function (series) {
    return (series.data || []).filter(Array.isArray);
  });
  var pristine = (option.yAxis || []).map(function (axis) { return [axis.min, axis.max]; });
  var appliedSignature = null;
  var axisUnits = (option.yAxis || []).map(function (axis) { return axis.name; });
  var heightUnit = localeUnits().height;
  var speedUnit = localeUnits().speed;
  heightSelect.value = heightUnit;
  speedSelect.value = speedUnit;
  var UNITS = window.beesightUnits;

  function categoryOf(index) {
    var unit = axisUnits[index];
    if (unit === 'm') return 'height';
    if (unit === 'm/s') return 'speed';
    return 'raw';
  }

  function convert(index, value) {
    var category = categoryOf(index);
    if (category === 'height') return (value - groundOffset) * UNITS.heightFactor(heightUnit);
    if (category === 'speed') return value * UNITS.speedFactor(speedUnit);
    return value;
  }

  function seriesLabel(index, name) {
    var category = categoryOf(index);
    if (category === 'raw') return name;
    return name.replace(/\s*\([^)]*\)\s*$/, '') + ' (' + unitLabel(index) + ')';
  }

  function edgeLabel(value) {
    if (Math.abs(value) >= 1e5) return compact(value);
    return Math.abs(value) >= 10 ? String(Math.round(value)) : String(Number(value.toFixed(2)));
  }

  function unitLabel(index) {
    var category = categoryOf(index);
    if (category === 'height') return heightUnit;
    if (category === 'speed') return speedUnit;
    return axisUnits[index];
  }

  function compact(value) {
    var abs = Math.abs(value);
    if (abs >= 1e6) return String(Number((value / 1e6).toPrecision(axisSignificantDigits))) + 'M';
    if (abs >= 1e5) return String(Number((value / 1e3).toPrecision(axisSignificantDigits))) + 'k';
    return String(Number(value.toPrecision(axisSignificantDigits)));
  }

  function xFormat(value) {
    return String(Math.round(value));
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function timeFormat(value) {
    var total = Math.round(value);
    var sign = total < 0 ? '-' : '';
    var abs = Math.abs(total);
    var hours = Math.floor(abs / 3600);
    var minutes = Math.floor((abs % 3600) / 60);
    var seconds = abs % 60;
    if (hours > 0) return sign + hours + ':' + pad2(minutes) + ':' + pad2(seconds);
    return sign + pad2(minutes) + ':' + pad2(seconds);
  }

  function timeFormatter(value) {
    return timeFormat(value - exitZero);
  }

  window.valueFormat = compact;
  window.xFormat = xFormat;
  window.timeFormat = timeFormat;
  window.chartValues = function () {
    return {
      exit: exitZero,
      ground: groundOffset,
      defaults: { exit: defaultExit, ground: defaultGround },
      heightUnit: heightUnit,
      speedUnit: speedUnit,
      measurementSystem: localeMeasurementSystem(),
      mode: mode,
    };
  };

  window.setChartMode = function (next) {
    setMode(next);
  };

  var seriesIndexByName = {};
  (option.series || []).forEach(function (series, index) {
    seriesIndexByName[series.name] = index;
  });

  function xAxisLayout() {
    return [
      { offset: 0 },
      { axisLabel: { formatter: timeFormatter }, offset: 0 },
    ];
  }

  var scoringOverlay = null;

  function altitudeMarksConfig(lineData, areaData) {
    return {
      markLine: {
        silent: true,
        symbol: 'none',
        label: { show: false },
        lineStyle: { type: 'dashed', color: '#999', width: 1 },
        data: lineData,
      },
      markArea: {
        silent: true,
        label: { show: false },
        itemStyle: { color: 'rgba(0,0,0,0.05)' },
        data: areaData,
      },
    };
  }

  function paintAltitudeMarks() {
    var lineData = [{ xAxis: exitZero }, { yAxis: groundOffset }];
    var areaData = [];
    var minX = option.xAxis[0].min;
    var maxX = option.xAxis[0].max;
    (scoringOverlay || []).forEach(function (item) {
      (item.lines || []).forEach(function (y) {
        if (isFinite(y)) lineData.push({ yAxis: y });
      });
      if (isFinite(item.startX)) {
        lineData.push({ xAxis: item.startX });
        areaData.push([{ xAxis: minX }, { xAxis: item.startX }]);
      }
      if (isFinite(item.endX)) {
        lineData.push({ xAxis: item.endX });
        areaData.push([{ xAxis: item.endX }, { xAxis: maxX }]);
      }
    });
    var marks = altitudeMarksConfig(lineData, areaData);
    chart.setOption({ series: [{ markLine: marks.markLine, markArea: marks.markArea }] });
  }

  function updateGuideLines() {
    paintAltitudeMarks();
  }

  window.applyScoringOverlay = function (items) {
    var next = Array.isArray(items) && items.length > 0 ? items : null;
    if (next === null && scoringOverlay === null) return;
    scoringOverlay = next;
    paintAltitudeMarks();
  };

  function windowOf() {
    var dz = chart.getModel().getComponent('dataZoom', 0).option;
    var min = option.xAxis[0].min;
    var max = option.xAxis[0].max;
    var start = dz.startValue !== undefined ? dz.startValue : min + (max - min) * (dz.start || 0) / 100;
    var end = dz.endValue !== undefined ? dz.endValue : min + (max - min) * (dz.end === undefined ? 100 : dz.end) / 100;
    return [start, end];
  }

  var trackXs = null;

  function elapsedOf() {
    if (trackXs === null) {
      var altitude = (option.series || []).find(function (series) {
        return series.yAxisIndex === 0;
      });
      trackXs =
        altitude === undefined
          ? []
          : altitude.data
              .filter(function (item) {
                return Array.isArray(item);
              })
              .map(function (item) {
                return item[0];
              });
    }
    return trackXs;
  }

  function firstAtLeast(xs, value) {
    var lo = 0;
    var hi = xs.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (xs[mid] < value) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function lastAtMost(xs, value) {
    var lo = 0;
    var hi = xs.length;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (xs[mid] <= value) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, lo - 1);
  }

  function mapRangeFor(fromValue, toValue) {
    var xs = elapsedOf();
    if (xs.length < 2) return null;
    var from = firstAtLeast(xs, fromValue);
    var to = lastAtMost(xs, toValue);
    if (from > to) return null;
    var full = from <= 0 && to >= xs.length - 1;
    return full ? [-1, -1] : [from, to];
  }

  function syncMapWindow() {
    if (typeof window.applyMapWindow !== 'function') return;
    if (window.timelineLock && typeof window.timelineLock.isLocked === 'function' && !window.timelineLock.isLocked()) return;
    var span = windowOf();
    var mapped = mapRangeFor(span[0], span[1]);
    if (!mapped) return;
    window.applyMapWindow(mapped[0], mapped[1]);
  }

  function indexBefore(pairs, value) {
    var lo = 0;
    var hi = pairs.length - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (pairs[mid][0] < value) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function indexAfter(pairs, value) {
    var lo = 0;
    var hi = pairs.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (pairs[mid][0] > value) hi = mid - 1;
      else lo = mid;
    }
    return lo;
  }

  function windowedBounds(index, win) {
    var pairs = pairsOf[index];
    if (!pairs || pairs.length === 0) return null;
    if (win[1] < pairs[0][0] || win[0] > pairs[pairs.length - 1][0]) return null;

    var lo = Infinity;
    var hi = -Infinity;
    for (var i = indexBefore(pairs, win[0]); i <= indexAfter(pairs, win[1]); i++) {
      var y = pairs[i][1];
      if (y < lo) lo = y;
      if (y > hi) hi = y;
    }
    if (lo > hi) return null;
    var pad = Math.max((hi - lo) * 0.02, 0.1);
    return [lo - pad, hi + pad];
  }

  /** Replaces the values of the named series and refits the axes, leaving the rest of the chart untouched. */
  window.applyChartWind = function (byName) {
    (option.series || []).forEach(function (series, index) {
      var values = byName[series.name];
      if (!values) return;
      (series.data || []).forEach(function (item, row) {
        if (Array.isArray(item) && row < values.length) item[1] = values[row];
      });
      pairsOf[index] = series.data.filter(Array.isArray);
    });
    chart.setOption({
      series: (option.series || []).map(function (series) {
        return {
          name: series.name,
          data: series.data.map(function (item) {
            return Array.isArray(item) ? [item[0], item[1]] : item;
          }),
        };
      }),
    });
    applyAxes();
  };

  function applyAxes() {
    var live = chart.getModel().getComponent('legend', 0).option;
    var current = (live && live.selected) || visible;
    var win = windowOf();
    var shown = [];
    (option.series || []).forEach(function (series, index) {
      if (current[series.name] !== false) shown.push(index);
    });
    if (shown.length === 0) shown = [0];

    pristine = (option.yAxis || []).map(function (axis) {
      return [axis.min, axis.max];
    });
    shown.forEach(function (index) {
      var windowed = windowedBounds(index, win);
      if (windowed) pristine[index] = windowed;
    });

    var axes = (option.yAxis || []).map(function (axis, index) {
      var column = shown.indexOf(index);
      return {
        show: column >= 0,
        offset: (column < 0 ? 0 : column) * 60,
        name: unitLabel(index),
        min: pristine[index][0],
        max: pristine[index][1],
        splitLine: { show: column === 0 },
        axisLabel: {
          formatter: (function (i) {
            return function (value) {
              var raw = convert(i, value);
              var edge = Math.abs(value - pristine[i][0]) <= 1e-9 || Math.abs(value - pristine[i][1]) <= 1e-9;
              return edge ? edgeLabel(raw) : compact(raw);
            };
          })(index),
        },
      };
    });

    var signature = shown.join(',') + '|' + pristine.map(function (bound) {
      return bound[0].toFixed(6) + ':' + bound[1].toFixed(6);
    }).join(',') + '|' + heightUnit + ':' + speedUnit + '|' + groundOffset.toFixed(6) + ':' + exitZero.toFixed(6);
    if (signature === appliedSignature) return;
    appliedSignature = signature;

    chart.setOption({
      yAxis: axes,
      xAxis: xAxisLayout(),
      grid: { left: shown.length * 60 },
      legend: {
        formatter: function (name) {
          var index = seriesIndexByName[name];
          return index === undefined ? name : seriesLabel(index, name);
        },
      },
    });
  }

  window.applyAxes = applyAxes;

  function markerVisible(marker) {
    var groups = marker.groups || [];
    return (swoopToggle.checked && groups.indexOf('swoop') >= 0) || (pointsToggle.checked && groups.indexOf('jump') >= 0);
  }

  function applyPoints() {
    var markers = altitudeData.filter(function (item) {
      return !Array.isArray(item);
    });
    var shown = markers.filter(markerVisible);
    var combined = shown.length === 0 ? linePairs : linePairs.concat(shown).sort(function (a, b) {
      var ax = Array.isArray(a) ? a[0] : a.value[0];
      var bx = Array.isArray(b) ? b[0] : b.value[0];
      return ax - bx;
    });
    if (combined.length === appliedPoints.length) {
      var unchanged = true;
      for (var i = 0; i < combined.length; i++) {
        if (combined[i] !== appliedPoints[i]) {
          unchanged = false;
          break;
        }
      }
      if (unchanged) return;
    }
    chart.setOption({ series: [{ data: combined }] });
    appliedPoints = combined;
  }

  function selectionStats(x0, x1) {
    var rows = [];
    (option.series || []).forEach(function (series, index) {
      if (!visible[series.name]) return;
      var computed = window.measure.stats(series.data || [], x0, x1);
      if (!computed) return;
      rows.push({ index: index, name: series.name, stats: computed });
    });
    return rows;
  }

  function cursorInside() {
    if (cursorDataX === null || !mStats) return false;
    return cursorDataX >= mStats.x0 && cursorDataX <= mStats.x1;
  }

  function currentValue(index) {
    return cursorDataX !== null && pairsOf[index] ? valueAt(pairsOf[index], cursorDataX) : null;
  }

  function currentRowsHtml() {
    if (cursorDataX === null) return '';
    var rows = [];
    (option.series || []).forEach(function (series, index) {
      if (!visible[series.name]) return;
      var current = currentValue(index);
      if (current === null || !isFinite(current)) return;
      rows.push({ name: seriesLabel(index, series.name), current: compact(convert(index, current)) });
    });
    if (rows.length === 0) return '';
    return window.measure.table(rows, null, { columns: ['current'], firstHeader: 'Series' });
  }

  var clockFormat = new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
  });

  /** Clock time of the sample at an x value, from the timestamps carried by the page. */
  function clockAt(x) {
    var times = window.chartTimes || [];
    if (times.length === 0) return xFormat(x);
    var pairs = null;
    for (var i = 0; i < (option.series || []).length; i++) {
      if (Array.isArray(option.series[i].data) && option.series[i].data[0] && Array.isArray(option.series[i].data[0])) {
        pairs = option.series[i].data.filter(Array.isArray);
        break;
      }
    }
    if (!pairs || pairs.length === 0) return xFormat(x);
    var lo = 0;
    var hi = pairs.length - 1;
    if (x <= pairs[0][0]) lo = 0;
    else if (x >= pairs[hi][0]) lo = hi;
    else {
      while (hi - lo > 1) {
        var mid = (lo + hi) >> 1;
        if (pairs[mid][0] <= x) lo = mid;
        else hi = mid;
      }
      if (Math.abs(pairs[hi][0] - x) < Math.abs(pairs[lo][0] - x)) lo = hi;
    }
    var stamp = times[lo];
    if (!stamp) return xFormat(x);
    return clockFormat.format(new Date(stamp));
  }

  function statsHtml() {
    if (!mStats) return '<div>Select an interval</div>' + currentRowsHtml();
    var withCursor = cursorDataX !== null;
    var rows = mStats.rows.map(function (row) {
      var current = withCursor ? currentValue(row.index) : null;
      var format = function (value) { return compact(convert(row.index, value)); };
      return {
        name: seriesLabel(row.index, row.name),
        current: current === null || !isFinite(current) ? '' : format(current),
        start: format(row.stats.start),
        end: format(row.stats.end),
        delta: format(row.stats.delta),
        min: format(row.stats.min),
        max: format(row.stats.max),
        mean: format(row.stats.mean),
      };
    });
    var footer = {
      label: 'Time (local)',
      current: withCursor ? clockAt(cursorDataX) : '',
      start: clockAt(mStats.x0),
      end: clockAt(mStats.x1),
      delta: mStats.duration.toFixed(1) + ' s',
      min: '',
      max: '',
      mean: '',
    };
    var columns = withCursor
      ? ['current', 'start', 'end', 'delta', 'min', 'max', 'mean']
      : ['start', 'end', 'delta', 'min', 'max', 'mean'];
    return window.measure.table(rows, footer, { columns: columns, firstHeader: 'Series' });
  }

  function axisTooltipHtml(params) {
    if (!params || params.length === 0) return '';
    var xValue = Array.isArray(params[0].value) ? params[0].value[0] : null;
    var header =
      xValue === null
        ? ''
        : '<div>Time (s): ' + xFormat(xValue) + '</div>' +
          '<div>From exit: ' + timeFormat(xValue - exitZero) + '</div>';
    var rows = params.map(function (p) {
      var raw = Array.isArray(p.value) ? p.value[1] : p.value;
      return '<div>' + (p.marker || '') + seriesLabel(p.seriesIndex, p.seriesName) + ': <b>' + compact(convert(p.seriesIndex, raw)) + '</b></div>';
    });
    return header + rows.join('');
  }

  function baseTooltip() {
    return {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      extraCssText: 'font-size: 11px; padding: 4px 8px;',
      formatter: axisTooltipHtml,
    };
  }

  function applyTooltip() {
    if (mode === 'm') {
      var stats = baseTooltip();
      stats.formatter = statsHtml;
      chart.setOption({ tooltip: stats }, { replaceMerge: ['tooltip'] });
    } else {
      chart.setOption({ tooltip: baseTooltip() }, { replaceMerge: ['tooltip'] });
    }
  }

  function armBrush() {
    chart.dispatchAction({
      type: 'takeGlobalCursor',
      key: 'brush',
      brushOption: { brushType: 'lineX', brushMode: 'single' },
    });
  }

  function clearSelection() {
    chart.dispatchAction({ type: 'brush', areas: [] });
    mStats = null;
  }

  function refreshPills() {
    zoomPill.classList.toggle('active', mode === 'z');
    measurePill.classList.toggle('active', mode === 'm');
    exitPill.classList.toggle('armed', pendingSet === 'exit');
    groundPill.classList.toggle('armed', pendingSet === 'ground');
  }

  function setMode(next, preset) {
    mode = next;
    if (window.setSwoopMode) window.setSwoopMode(next);
    armBrush();
    if (!preset) {
      chart.setOption({ dataZoom: [{ disabled: next === 'm' }] });
      applyTooltip();
    }
    clearSelection();
    refreshPills();
  }

  function armSet(which) {
    pendingSet = which;
    refreshPills();
  }

  function disarmSet() {
    pendingSet = null;
    refreshPills();
  }

  function notifyRefs() {
    window.dispatchEvent(new CustomEvent('beesight-refs'));
  }

  function resetExit() {
    exitZero = defaultExit;
    updateGuideLines();
    notifyRefs();
  }

  function resetGround() {
    groundOffset = defaultGround;
    applyAxes();
    updateGuideLines();
    notifyRefs();
  }

  function resetAll() {
    exitZero = defaultExit;
    groundOffset = defaultGround;
    updateGuideLines();
    applyAxes();
    notifyRefs();
  }

  function applySetFromClick(pixel) {
    var point = chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, pixel);
    if (!point || point[0] === null || point[1] === null) return false;
    if (pendingSet === 'exit') {
      exitZero = point[0];
      updateGuideLines();
    } else if (pendingSet === 'ground') {
      groundOffset = point[1];
      applyAxes();
      updateGuideLines();
    } else {
      return false;
    }
    notifyRefs();
    disarmSet();
    armBrush();
    return true;
  }

  chart.on('legendselectchanged', function (params) {
    visible = params.selected;
    applyAxes();
  });

  var zoomFrame = null;
  chart.on('dataZoom', function () {
    if (zoomFrame !== null) return;
    zoomFrame = requestAnimationFrame(function () {
      zoomFrame = null;
      applyAxes();
      paintHighlight();
      paintTimelineSections(window.timelineSectionsMatch ? window.timelineSectionsMatch() : null);
      if (window.timelineLock && typeof window.timelineLock.timelineChanged === 'function') {
        var span = windowOf();
        window.timelineLock.timelineChanged(span[0], span[1]);
      } else {
        syncMapWindow();
      }
    });
  });

  chart.on('brushEnd', function (params) {
    var area = params.areas && params.areas[0];
    if (!area || !area.coordRange) return;
    if (mode === 'm') {
      mStats = {
        x0: area.coordRange[0],
        x1: area.coordRange[1],
        rows: selectionStats(area.coordRange[0], area.coordRange[1]),
        duration: area.coordRange[1] - area.coordRange[0],
      };
    } else {
      chart.dispatchAction({
        type: 'dataZoom',
        dataZoomIndex: 0,
        startValue: area.coordRange[0],
        endValue: area.coordRange[1],
      });
      clearSelection();
    }
  });

  chart.getZr().on('click', function (event) {
    if (pendingSet) {
      applySetFromClick([event.offsetX, event.offsetY]);
      return;
    }
    if (mode === 'm') clearSelection();
  });

  var panArmed = false;
  var panning = false;
  var panStart = null;

  function pixelX(event) {
    return event.offsetX !== undefined ? event.offsetX : event.event.offsetX;
  }

  chart.getZr().on('dblclick', function () {
    if (mode !== 'z' || pendingSet) return;
    panArmed = true;
    chart.dispatchAction({ type: 'takeGlobalCursor', key: 'brush', brushOption: { brushType: false } });
    chartEl.style.cursor = 'grab';
  });

  chart.getZr().on('mousedown', function (event) {
    if (!panArmed) return;
    panning = true;
    chartEl.style.cursor = 'grabbing';
    panStart = { dataX: chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [pixelX(event), 0])[0], win: windowOf() };
  });

  chart.getZr().on('mousemove', function (event) {
    if (!panning || !panStart) return;
    var dataX = chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [pixelX(event), 0])[0];
    var shift = dataX - panStart.dataX;
    shift = Math.max(option.xAxis[0].min - panStart.win[0], Math.min(shift, option.xAxis[0].max - panStart.win[1]));
    chart.dispatchAction({
      type: 'dataZoom',
      dataZoomIndex: 0,
      startValue: panStart.win[0] + shift,
      endValue: panStart.win[1] + shift,
    });
  });

  function endPan() {
    if (!panArmed) return;
    panArmed = false;
    panning = false;
    panStart = null;
    chartEl.style.cursor = '';
    armBrush();
  }

  chart.getZr().on('mouseup', endPan);
  chart.getZr().on('globalout', endPan);

  function valueAt(pairs, x) {
    if (x <= pairs[0][0]) return pairs[0][1];
    var last = pairs[pairs.length - 1];
    if (x >= last[0]) return last[1];
    var lo = 0;
    var hi = pairs.length - 1;
    while (hi - lo > 1) {
      var mid = (lo + hi) >> 1;
      if (pairs[mid][0] <= x) lo = mid;
      else hi = mid;
    }
    var a = pairs[lo];
    var b = pairs[hi];
    return a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
  }

  var cursorPoint = null;
  var cursorDataX = null;
  var cursorFrame = null;
  var cursorDots = [];
  var lastMoveX = null;

  function ensureCursorDots(count) {
    while (cursorDots.length < count) {
      var dot = new echarts.graphic.Circle({
        shape: { cx: 0, cy: 0, r: 2.5 },
        style: { fill: '#333' },
        silent: true,
        z: 100,
      });
      dot.__cursorDot = true;
      chart.getZr().add(dot);
      cursorDots.push(dot);
    }
  }

  function hideCursorDots() {
    cursorPoint = null;
    cursorDots.forEach(function (dot) {
      dot.show = false;
    });
    if (cursorDots.length) chart.getZr().refresh();
  }

  window.cursorDots = function () {
    return cursorDots
      .filter(function (dot) {
        return dot.show !== false;
      })
      .map(function (dot) {
        return { cx: dot.shape.cx, cy: dot.shape.cy, r: dot.shape.r, fill: dot.style.fill };
      });
  };

  function flushCursorDots() {
    cursorFrame = null;
    if (cursorPoint === null) return;
    var dataX = chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [cursorPoint, 0])[0];
    if (dataX === null || dataX === undefined || Number.isNaN(dataX)) {
      hideCursorDots();
      return;
    }
    dataX = Math.max(option.xAxis[0].min, Math.min(option.xAxis[0].max, dataX));
    if (dataX !== lastMoveX) {
      lastMoveX = dataX;
      window.dispatchEvent(new CustomEvent('beesight-timeline-move', { detail: { x: dataX } }));
    }
    var live = chart.getModel().getComponent('legend', 0).option;
    var current = (live && live.selected) || visible;
    var items = [];
    (option.series || []).forEach(function (series, index) {
      if (current[series.name] === false) return;
      var pairs = pairsOf[index];
      if (!pairs.length || dataX < pairs[0][0] || dataX > pairs[pairs.length - 1][0]) return;
      var y = valueAt(pairs, dataX);
      var point = chart.convertToPixel({ xAxisIndex: 0, yAxisIndex: index }, [dataX, y]);
      if (!point || point[0] === null || point[1] === null) return;
      items.push({ cx: point[0], cy: point[1], fill: (series.lineStyle && series.lineStyle.color) || '#333' });
    });

    ensureCursorDots(items.length);
    cursorDots.forEach(function (dot, i) {
      var item = items[i];
      dot.show = item !== undefined;
      if (!item) return;
      dot.attr({ shape: { cx: item.cx, cy: item.cy, r: 2.5 }, style: { fill: item.fill } });
    });
    chart.getZr().refresh();
  }

  chart.getZr().on('mousemove', function (event) {
    cursorPoint = pixelX(event);
    cursorDataX = chart.convertFromPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [cursorPoint, 0])[0];
    if (cursorFrame === null) cursorFrame = requestAnimationFrame(flushCursorDots);
  });

  chart.getZr().on('globalout', hideCursorDots);

  zoomPill.addEventListener('click', function () {
    zoomPill.blur();
    setMode('z');
  });

  measurePill.addEventListener('click', function () {
    measurePill.blur();
    setMode('m');
  });

  exitPill.addEventListener('click', function () {
    exitPill.blur();
    if (pendingSet === 'exit') {
      resetExit();
      disarmSet();
    } else {
      armSet('exit');
    }
  });

  groundPill.addEventListener('click', function () {
    groundPill.blur();
    if (pendingSet === 'ground') {
      resetGround();
      disarmSet();
    } else {
      armSet('ground');
    }
  });

  pointsToggle.addEventListener('change', applyPoints);
  swoopToggle.addEventListener('change', applyPoints);

  heightSelect.addEventListener('change', function () {
    heightUnit = heightSelect.value;
    applyAxes();
    window.dispatchEvent(new CustomEvent('beesight-units'));
  });

  speedSelect.addEventListener('change', function () {
    speedUnit = speedSelect.value;
    applyAxes();
    window.dispatchEvent(new CustomEvent('beesight-units'));
  });

  document.addEventListener('keydown', function (event) {
    var key = (event.key || '').toLowerCase();
    if (key === 'z') setMode('z');
    if (key === 'm') setMode('m');
    if (key === 'x') {
      if (pendingSet === 'exit') {
        resetExit();
        disarmSet();
      } else {
        armSet('exit');
      }
    }
    if (key === 'n') {
      if (pendingSet === 'ground') {
        resetGround();
        disarmSet();
      } else {
        armSet('ground');
      }
    }
    if (key === 'r') {
      resetAll();
      disarmSet();
    }
  });

  window.addEventListener('resize', function () {
    if (chartEl.offsetParent === null) return;
    fitHeight();
    chart.resize();
    paintHighlight();
  });

  applyPoints();
  applyAxes();
  setMode('z', true);

  var timelineSectionSpans = {};

  function paintTimelineSections(active) {
    Object.keys(timelineSectionSpans).forEach(function (name) {
      var button = document.getElementById('timeline-section-' + name);
      if (!button) return;
      var on = name === active;
      button.classList.toggle('toggled', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      button.disabled = timelineSectionSpans[name] === null;
    });
  }

  function timelineSectionsMatch() {
    var span = windowOf();
    var names = Object.keys(timelineSectionSpans);
    for (var i = 0; i < names.length; i++) {
      var bounds = timelineSectionSpans[names[i]];
      if (bounds && Math.abs(bounds[0] - span[0]) <= 0.25 && Math.abs(bounds[1] - span[1]) <= 0.25) return names[i];
    }
    return null;
  }

  function mountTimelineSections() {
    var host = document.getElementById('timeline-sections');
    if (!host || !window.sections) return;
    timelineSectionSpans = window.sections.spansFromChart(option, elapsedOf());
    window.sections.mount(host, {
      prefix: 'timeline-section-',
      spans: timelineSectionSpans,
      onPick: function (name, span) {
        paintTimelineSections(name);
        chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, startValue: span[0], endValue: span[1] });
      },
    });
  }
  window.timelineSectionsMatch = timelineSectionsMatch;
  mountTimelineSections();

  window.syncMapWindow = syncMapWindow;
  window.chartWindow = windowOf;
  window.chartDomain = function () {
    var axis = option.xAxis && option.xAxis[0];
    if (axis && isFinite(axis.min) && isFinite(axis.max) && axis.max > axis.min) return [axis.min, axis.max];
    var xs = elapsedOf();
    return xs.length > 1 ? [xs[0], xs[xs.length - 1]] : null;
  };
  window.setChartWindow = function (fromValue, toValue) {
    var domain = window.chartDomain();
    if (!domain) return;
    var from = Math.max(domain[0], Math.min(domain[1], fromValue));
    var to = Math.max(domain[0], Math.min(domain[1], toValue));
    chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, startValue: from, endValue: to });
  };
  window.mapRangeFor = mapRangeFor;
  window.chartSeries = function () { return option.series; };
}

