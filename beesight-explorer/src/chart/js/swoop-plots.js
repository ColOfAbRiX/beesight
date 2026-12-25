/**
 * Draws the swoop plots, in the spirit of the gswoop ones: the overhead path, the dive speeds, the swoop speed, the
 * dive angle, the turn rate and the heading, all restricted to the swoop itself and sharing one hover cursor.
 */
function initSwoopPlots(payload) {
  var panels = [
    { id: 'swoop-overhead', title: 'Overhead view', axis: 'path', offset: 0 },
    { id: 'swoop-front', title: 'Front view', axis: 'path', offset: 0 },
    { id: 'swoop-side', title: 'Side view', axis: 'path', offset: 0 },
    { id: 'swoop-dive', title: 'Dive Speed', axis: 'altitude', offset: 0, inverseX: true },
    { id: 'swoop-swoop', title: 'Swoop Speed', axis: 'distance', offset: 0 },
    { id: 'swoop-angle', title: 'Dive Angle', axis: 'altitude', offset: 0, inverseX: true },
    { id: 'swoop-turn', title: 'Turn Rate', axis: 'altitude', offset: 0 },
    { id: 'swoop-heading', title: 'Heading', axis: 'altitude', offset: 0 },
  ];

  var charts = {};
  var dots = {};
  var drawnData = {};
  var fullPaths = {};
  var expandedId = null;
  var mode = 'z';
  var syncing = false;

  var UNITS = window.beesightUnits;
  var sig4 = UNITS.sig4;

  function units() {
    return UNITS.units();
  }

  function heightFactor(unit) {
    return UNITS.heightFactor(unit);
  }

  function speedFactor(unit) {
    return UNITS.speedFactor(unit);
  }

  function scaled(values, factor) {
    return values.map(function (value) {
      return value * factor;
    });
  }

  /** Degrees unwrapped so a heading that crosses north draws one continuous line. */
  function unwrapDegrees(values) {
    var offset = 0;
    var previous = null;
    return values.map(function (value) {
      if (previous !== null) {
        var step = value - previous;
        if (step > 180) offset -= 360;
        else if (step < -180) offset += 360;
      }
      previous = value;
      return value + offset;
    });
  }

  /** The drawn heading can sit outside 0-360; reads show the real compass value. */
  function normaliseDegrees(value) {
    return ((value % 360) + 360) % 360;
  }

  function axis(name) {
    return {
      type: 'value',
      name: name,
      nameLocation: 'middle',
      nameGap: 44,
      scale: true,
      axisLine: { onZero: false },
      axisLabel: {
        fontSize: 10,
        formatter: function (value) {
          return sig4(value);
        },
      },
      nameTextStyle: { fontSize: 11, color: '#555' },
      splitLine: { lineStyle: { color: '#eee' } },
    };
  }

  function line(name, color, x, y) {
    return {
      name: name,
      type: 'line',
      showSymbol: false,
      symbol: 'none',
      color: color,
      itemStyle: { color: color },
      lineStyle: { color: color, width: 1.6 },
      data: x.map(function (value, index) {
        return [value, y[index]];
      }),
    };
  }

  function tooltipFormatter(xName) {
    return function (params) {
      if (!params || params.length === 0) return '';
      var lines = [xName + ': ' + sig4(params[0].axisValue)];
      params.forEach(function (item) {
        var value = item.value[1];
        if (item.seriesName === 'Heading (deg)') value = normaliseDegrees(value);
        lines.push(item.marker + item.seriesName + ': ' + sig4(value));
      });
      return lines.join('<br/>');
    };
  }

  /** The Settings tab owns the swoop points; the marks follow its toggle. */
  function swoopPointsShown() {
    var toggle = document.getElementById('swoop-points-toggle');
    return !toggle || toggle.checked;
  }

  /** Marks the swoop points with a dot on the curve, never with a guide line. */
  function buildMarks(data, offset) {
    var marks = swoopPointsShown() ? payload.marks || [] : [];
    return marks
      .map(function (mark) {
        var index = typeof mark === 'object' ? mark.i : mark;
        var colour = typeof mark === 'object' && mark.c ? mark.c : '#d62728';
        return { index: index, colour: colour };
      })
      .filter(function (mark) {
        return mark.index >= offset && data[mark.index - offset] !== undefined;
      })
      .map(function (mark) {
        return { coord: data[mark.index - offset], itemStyle: { color: mark.colour } };
      });
  }

  /** One dot per swoop point, parked off-screen until the cursor lands on a point. */
  function markPoints(series, offset) {
    series.markPoint = {
      symbol: 'circle',
      symbolSize: 7,
      itemStyle: { color: '#d62728', borderColor: '#fff', borderWidth: 1 },
      label: { show: false },
      silent: true,
      tooltip: { show: false },
      data: buildMarks(series.data, offset),
    };
  }

  /** Keeps the swoop dots tied to the drawn part of the path: rebuilt from the payload for every slice. */
  function syncPathMarks(chart, data) {
    var series = chart.getOption().series[0];
    if (!series || !series.markPoint) return;
    chart.setOption({ series: [{ markPoint: { data: buildMarks(data, 0) } }] });
  }

  function tooltipConfig(formatter) {
    return {
      trigger: 'axis',
      axisPointer: {
        type: 'line',
        lineStyle: { type: 'dashed', color: '#888', width: 1 },
        label: { show: false },
      },
      formatter: formatter,
      textStyle: { fontSize: 10 },
    };
  }

  function optionFor(panel, u) {
    var altitude = scaled(payload.alt, heightFactor(u.heightUnit));
    var distance = scaled(payload.dist, heightFactor(u.heightUnit));
    var fast = speedFactor(u.speedUnit);
    var hUnit = u.heightUnit;
    var sUnit = u.speedUnit;

    var xData;
    var series;
    var xName;
    var tipName;
    var yName;

    if (panel.axis === 'path') {
      var along = payload.x.map(function (value) {
        return value * heightFactor(u.heightUnit);
      });
      var side = payload.y.map(function (value) {
        return value * heightFactor(u.heightUnit);
      });
      var up = altitude;
      var data;
      var xLabel;
      var yLabel;
      var tip;
      if (panel.id === 'swoop-overhead') {
        data = along.map(function (value, index) {
          return [value, side[index]];
        });
        xLabel = 'x distance from landing (' + hUnit + ')';
        yLabel = 'y distance from landing (' + hUnit + ')';
        tip = function (item) {
          return 'x (' + hUnit + '): ' + sig4(item.value[0]) + '<br/>y (' + hUnit + '): ' + sig4(item.value[1]);
        };
      } else if (panel.id === 'swoop-front') {
        data = side.map(function (value, index) {
          return [-value, up[index]];
        });
        xLabel = 'y distance from landing (' + hUnit + ')';
        yLabel = 'Altitude (' + hUnit + ')';
        tip = function (item) {
          return 'y (' + hUnit + '): ' + sig4(-item.value[0]) + '<br/>Altitude (' + hUnit + '): ' + sig4(item.value[1]);
        };
      } else {
        data = along.map(function (value, index) {
          return [value, up[index]];
        });
        xLabel = 'x distance from landing (' + hUnit + ')';
        yLabel = 'Altitude (' + hUnit + ')';
        tip = function (item) {
          return 'x (' + hUnit + '): ' + sig4(item.value[0]) + '<br/>Altitude (' + hUnit + '): ' + sig4(item.value[1]);
        };
      }
      series = [
        {
          name: 'Path',
          type: 'line',
          showSymbol: false,
          color: '#1f77b4',
          itemStyle: { color: '#1f77b4' },
          lineStyle: { color: '#1f77b4', width: 2 },
          data: data,
        },
      ];
      markPoints(series[0], 0);
      var pathBounds = fullBounds(series);
      var pathX = pathBounds
        ? { min: pathBounds.xMin - (pathBounds.xMax - pathBounds.xMin) * 0.1, max: pathBounds.xMax + (pathBounds.xMax - pathBounds.xMin) * 0.1 }
        : {};
      var pathY = pathBounds
        ? { min: pathBounds.yMin - (pathBounds.yMax - pathBounds.yMin) * 0.1, max: pathBounds.yMax + (pathBounds.yMax - pathBounds.yMin) * 0.1 }
        : {};
      return {
        animation: false,
        title: titleOf(panel),
        grid: { left: 70, right: 30, top: 34, bottom: 58 },
        tooltip: tooltipConfig(function (params) {
          var item = params && params[0];
          if (!item || !item.value) return '';
          return tip(item);
        }),
        toolbox: { show: false },
        brush: { xAxisIndex: 0, brushType: 'lineX', brushMode: 'single', transformable: false, throttleType: 'debounce', toolbox: [] },
        dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseWheel: false, moveOnMouseMove: false }],
        xAxis: Object.assign(axis(xLabel), pathX, { splitLine: { show: false } }),
        yAxis: Object.assign(axis(yLabel), pathY),
        series: series,
      };
    }

    if (panel.id === 'swoop-dive') {
      xData = altitude;
      xName = 'Altitude (' + hUnit + ')';
      tipName = xName;
      yName = 'Speed (' + sUnit + ')';
      series = [
        line('Vertical (' + sUnit + ')', '#ff7f0e', xData, scaled(payload.vert, fast)),
        line('Horizontal (' + sUnit + ')', '#2ca02c', xData, scaled(payload.horiz, fast)),
        line('Total (' + sUnit + ')', '#d62728', xData, scaled(payload.total, fast)),
      ];
    } else if (panel.id === 'swoop-swoop') {
      panel.offset = payload.speedFrom || 0;
      xData = distance.slice(panel.offset);
      xName = 'Distance to landing (' + hUnit + ')';
      tipName = 'Distance (' + hUnit + ')';
      yName = 'Horizontal speed (' + sUnit + ')';
      series = [line('Horizontal (' + sUnit + ')', '#2ca02c', xData, scaled(payload.horiz, fast).slice(panel.offset))];
    } else if (panel.id === 'swoop-angle') {
      xData = altitude;
      xName = 'Altitude (' + hUnit + ')';
      yName = 'Dive angle (deg)';
      series = [line('Dive angle (deg)', '#9467bd', xData, payload.dive)];
    } else if (panel.id === 'swoop-turn') {
      xData = altitude;
      xName = 'Altitude (' + hUnit + ')';
      yName = 'Turn rate (deg/s)';
      series = [line('Turn rate (deg/s)', '#17becf', xData, payload.turn)];
    } else {
      xData = altitude;
      xName = 'Altitude (' + hUnit + ')';
      yName = 'Heading (deg)';
      series = [line('Heading (deg)', '#8c564b', xData, unwrapDegrees(payload.course))];
    }

    series.forEach(function (item) {
      markPoints(item, panel.offset || 0);
    });

    var bounds = fullBounds(series);
    if (bounds) {
      var xSpan = bounds.xMax - bounds.xMin;
      var ySpan = bounds.yMax - bounds.yMin;
      var xLo = bounds.xMin - xSpan * 0.1;
      var xHi = bounds.xMax + xSpan * 0.1;
      var yLo = bounds.yMin - ySpan * 0.1;
      var yHi = bounds.yMax + ySpan * 0.1;
      if (panel.axis === 'altitude') {
        xLo = panel.inverseX ? 0 : Math.max(xLo, 0);
      }
      var axisBounds = { min: xLo, max: xHi };
      var valueBounds = { min: yLo, max: yHi };
    }

    return {
      animation: false,
      title: titleOf(panel),
      grid: { left: 70, right: 30, top: 34, bottom: 58 },
      tooltip: tooltipConfig(tooltipFormatter(tipName || xName)),
      toolbox: { show: false },
      dataZoom: [
        {
          type: 'inside',
          xAxisIndex: 0,
          filterMode: 'none',
          zoomOnMouseWheel: true,
          moveOnMouseWheel: false,
          moveOnMouseMove: false,
        },
      ],
      brush: { xAxisIndex: 0, brushType: 'lineX', brushMode: 'single', transformable: false, throttleType: 'debounce', toolbox: [] },
      legend: { show: series.length > 1, top: 18, textStyle: { fontSize: 10 } },
      xAxis: Object.assign(axis(xName), bounds ? axisBounds : {}, panel.inverseX ? { inverse: true } : {}, { splitLine: { show: false } }),
      yAxis: Object.assign(axis(yName), bounds ? valueBounds : {}),
      series: series,
    };
  }

  /** The min and max of every point across the panel's series. */
  function fullBounds(series) {
    var xMin = Infinity;
    var xMax = -Infinity;
    var yMin = Infinity;
    var yMax = -Infinity;
    series.forEach(function (item) {
      (item.data || []).forEach(function (point) {
        if (!Array.isArray(point) || typeof point[0] !== 'number' || typeof point[1] !== 'number') return;
        if (!isFinite(point[0]) || !isFinite(point[1])) return;
        if (point[0] < xMin) xMin = point[0];
        if (point[0] > xMax) xMax = point[0];
        if (point[1] < yMin) yMin = point[1];
        if (point[1] > yMax) yMax = point[1];
      });
    });
    if (!isFinite(xMin) || !isFinite(yMin)) return null;
    return { xMin: xMin, xMax: xMax, yMin: yMin, yMax: yMax };
  }

  function titleOf(panel) {
    return {
      text: panel.title,
      left: 'center',
      top: 4,
      textStyle: { fontSize: 12, fontWeight: 'normal', color: '#444' },
    };
  }

  /** One dot per series of the plot, parked off-screen until the cursor lands on a point. */
  function ensureDots(panel, optionSeries) {
    var chart = charts[panel.id];
    if (!chart) return;
    var zr = chart.getZr();
    (dots[panel.id] || []).forEach(function (dot) {
      zr.remove(dot);
    });
    var series = optionSeries || chart.getOption().series || [];
    dots[panel.id] = series.map(function (item) {
      var dot = new echarts.graphic.Circle({
        shape: { cx: -50, cy: -50, r: 3.5 },
        style: { fill: item.color || (item.lineStyle && item.lineStyle.color), stroke: '#fff', lineWidth: 1 },
        silent: true,
        z: 100,
      });
      dot.ignore = true;
      zr.add(dot);
      return dot;
    });
  }

  function placeDots(panel) {
    var chart = charts[panel.id];
    var list = dots[panel.id] || [];
    return function (index) {
      if (!chart || list.length === 0) return;
      var lists = drawnData[panel.id] || [];
      var local = index - (panel.offset || 0);
      var placed = false;
      list.forEach(function (dot, si) {
        var data = lists[si] || [];
        var point = data[Math.max(0, Math.min(data.length - 1, local))];
        var pixel = point ? chart.convertToPixel({ seriesIndex: si }, point) : null;
        if (!pixel) {
          dot.ignore = true;
          return;
        }
        dot.attr({ shape: { cx: pixel[0], cy: pixel[1], r: 3.5 } });
        dot.ignore = false;
        placed = true;
      });
      if (placed) chart.getZr().refresh();
    };
  }

  function hideCursors(exceptId) {
    panels.forEach(function (panel) {
      if (panel.id === exceptId) return;
      var chart = charts[panel.id];
      if (!chart) return;
      chart.dispatchAction({ type: 'hideTip' });
      (dots[panel.id] || []).forEach(function (dot) {
        dot.ignore = true;
      });
      chart.getZr().refresh();
    });
  }

  /** Puts the cursor of one data index on every plot that should follow it, dots included. */
  function updateCursors(sourceId, index) {
    if (expandedId !== null) hideCursors(expandedId);
    panels.forEach(function (panel) {
      if (expandedId !== null && panel.id !== expandedId) return;
      placeDots(panel)(index);
      if (panel.id === sourceId) return;
      var chart = charts[panel.id];
      if (!chart) return;
      var lists = drawnData[panel.id] || [];
      var data = lists[0] || [];
      if (data.length === 0) return;
      var local = index - (panel.offset || 0);
      var point = data[Math.max(0, Math.min(data.length - 1, local))];
      if (!point) return;
      var pixel = chart.convertToPixel({ seriesIndex: 0 }, point);
      if (!pixel) return;
      chart.dispatchAction({ type: 'showTip', x: pixel[0], y: pixel[1] });
    });
  }

  /** Puts the Measure table in the plot tooltip, while the cursor is inside the selected range. */
  function installTooltip(panel) {
    var chart = charts[panel.id];
    if (!chart) return;
    var base = panel.tooltipSpec || { trigger: 'axis' };
    var measure = panel.measure;
    var formatter = base.formatter;
    if (measure) {
      formatter = function (params) {
        var x = params && params[0] ? params[0].axisValue : null;
        if (x !== null && x !== undefined && x >= measure.low && x <= measure.high) return measure.html;
        return base.formatter ? base.formatter(params) : '';
      };
    }
    chart.setOption(
      {
        tooltip: {
          trigger: 'axis',
          confine: !!measure,
          axisPointer: measure ? { type: 'cross' } : base.axisPointer,
          textStyle: base.textStyle,
          formatter: formatter,
        },
      },
      { replaceMerge: ['tooltip'] },
    );
  }

  function panelById(panelId) {
    var found = null;
    panels.forEach(function (panel) {
      if (panel.id === panelId) found = panel;
    });
    return found;
  }

  function clearMeasure(panelId) {
    var panel = panelById(panelId);
    if (!panel || !panel.measure) return;
    panel.measure = null;
    installTooltip(panel);
  }

  function clearSelections() {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (chart) chart.dispatchAction({ type: 'brush', areas: [] });
      clearMeasure(panel.id);
    });
  }

  function armBrushMode() {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (!chart) return;
      chart.dispatchAction({
        type: 'takeGlobalCursor',
        key: 'brush',
        brushOption: { brushType: 'lineX', brushMode: 'single' },
      });
      chart.setOption({ dataZoom: [{ disabled: mode === 'm' }] });
    });
  }

  /** Statistics of the selected x interval, one row per curve of the plot. */
  function selectionStats(panel, from, to) {
    var chart = charts[panel.id];
    var series = chart.getOption().series || [];
    return series
      .map(function (item) {
        var computed = window.measure.stats(item.data || [], from, to);
        if (!computed) return null;
        return {
          name: item.name,
          color: item.color || (item.lineStyle && item.lineStyle.color),
          stats: computed,
        };
      })
      .filter(Boolean);
  }

  /** Builds the Measure table once per selection and hands it to the tooltip. */
  function showMeasure(panel, rows, low, high) {
    var from = Math.min(low, high);
    var to = Math.max(low, high);
    panel.measure = {
      low: from,
      high: to,
      html: window.measure.compact(
        rows.map(function (row) {
          return {
            name: row.name,
            marker: 'display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;background:' + row.color,
            delta: sig4(row.stats.delta),
            min: sig4(row.stats.min),
            max: sig4(row.stats.max),
            mean: sig4(row.stats.mean),
            count: row.stats.count,
          };
        }),
        { label: 'x', start: sig4(from), end: sig4(to) },
      ),
    };
    installTooltip(panel);
  }

  function onBrushEnd(panel, params) {
    var area = params.areas && params.areas[0];
    if (!area || !area.coordRange) return;
    var chart = charts[panel.id];
    if (!chart) return;
    var low = area.coordRange[0];
    var high = area.coordRange[1];
    if (mode === 'm') {
      showMeasure(panel, selectionStats(panel, low, high), low, high);
      return;
    }
    if (panel.axis === 'path') {
      var window = sampleWindow(panel.id, low, high);
      if (window) applyWindow(panel.id, window.first, window.last);
    } else {
      chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, startValue: low, endValue: high });
    }
    scheduleRescale();
    chart.dispatchAction({ type: 'brush', areas: [] });
  }

  /** Applies one zoom window to every plot, mapping the sample range through each chart's own x axis. */
  var rescaleFrame = null;
  var rescaleKey = {};

  /** Fits each y axis to the data inside the current window, the way the flight data chart does. */
  function rescaleAxes() {
    rescaleFrame = null;
    clearDots();
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (!chart) return;
      if (panel.axis === 'path') {
        return;
      }
      var component = chart.getModel().getComponent('dataZoom', 0);
      if (!component) {
        chart.setOption({ yAxis: { min: null, max: null } });
        return;
      }
      var zoom = component.option;
      var start = zoom.start || 0;
      var end = zoom.end === undefined ? 100 : zoom.end;
      var key = panel.id + ':' + start.toFixed(2) + ':' + end.toFixed(2);
      if (rescaleKey[panel.id] === key) return;
      rescaleKey[panel.id] = key;

      var series = chart.getOption().series || [];
      var low = Infinity;
      var high = -Infinity;
      var range = start <= 0.01 && end >= 99.99 ? null : zoomRange(chart, zoom);
      var lo = range ? Math.min(range[0], range[1]) : -Infinity;
      var hi = range ? Math.max(range[0], range[1]) : Infinity;
      series.forEach(function (item) {
        (item.data || []).forEach(function (point) {
          if (!Array.isArray(point)) return;
          if (range && (point[0] < lo || point[0] > hi)) return;
          var value = point[1];
          if (typeof value !== 'number' || !isFinite(value)) return;
          if (value < low) low = value;
          if (value > high) high = value;
        });
      });

      if (!isFinite(low) || !isFinite(high)) return;
      var pad = (high - low) * 0.1 || Math.abs(high) * 0.1 || 1;
      chart.setOption({ yAxis: { min: low - pad, max: high + pad } });
    });
  }

  function clearDots() {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (!chart) return;
      (dots[panel.id] || []).forEach(function (dot) {
        dot.ignore = true;
      });
      chart.getZr().refresh();
    });
  }

  function scheduleRescale() {
    if (rescaleFrame !== null) return;
    rescaleFrame = requestAnimationFrame(rescaleAxes);
  }

  /** The x values at the two edges of a plot's current window. */
  function zoomRange(chart, dz) {
    if (dz.startValue !== undefined && dz.endValue !== undefined) {
      return [dz.startValue, dz.endValue];
    }
    var axis = chart.getModel().getComponent('xAxis', 0).axis;
    if (!axis) return null;
    var extent = axis.scale.getExtent();
    var start = dz.start === undefined ? 0 : dz.start;
    var end = dz.end === undefined ? 100 : dz.end;
    return [extent[0] + ((extent[1] - extent[0]) * start) / 100, extent[0] + ((extent[1] - extent[0]) * end) / 100];
  }

  /** Drops the window on every plot. */
  function resetZoom() {
    syncing = true;
    try {
      panels.forEach(function (panel) {
        var chart = charts[panel.id];
        if (!chart) return;
        if (panel.axis === 'path') {
          var full = fullPaths[panel.id];
          if (full) {
            var restored = full.slice();
            chart.setOption({ series: [{ data: restored }] });
            if (drawnData[panel.id]) drawnData[panel.id][0] = restored;
            syncPathMarks(chart, full);
          }
          return;
        }
        if (!(chart.getOption().series[0].data || []).length) return;
        var yLow = Infinity;
        var yHigh = -Infinity;
        (chart.getOption().series || []).forEach(function (item) {
          (item.data || []).forEach(function (point) {
            if (!Array.isArray(point) || typeof point[1] !== 'number' || !isFinite(point[1])) return;
            if (point[1] < yLow) yLow = point[1];
            if (point[1] > yHigh) yHigh = point[1];
          });
        });
        if (isFinite(yLow) && isFinite(yHigh)) {
          var yPad = (yHigh - yLow) * 0.1 || Math.abs(yHigh) * 0.1 || 1;
          chart.setOption({ yAxis: { min: yLow - yPad, max: yHigh + yPad } });
        }
        rescaleKey[panel.id] = null;
        chart.dispatchAction({
          type: 'dataZoom',
          dataZoomIndex: 0,
          start: 0,
          end: 100,
        });
      });
    } finally {
      syncing = false;
    }
    scheduleRescale();
  }

  function syncZoom(sourceId, low, high) {
    if (syncing) return;
    syncing = true;
    try {
      applyZoom(sourceId, low, high);
    } finally {
      syncing = false;
    }
  }

  /** Samples covered by a value range on the x axis of one plot. */
  function sampleWindow(panelId, low, high) {
    var chart = charts[panelId];
    var panel = panels.filter(function (item) {
      return item.id === panelId;
    })[0];
    if (!chart || !panel) return null;
    var data = (drawnData[panelId] && drawnData[panelId][0]) || chart.getOption().series[0].data || [];
    if (data.length === 0) return null;

    var lo = Math.min(low, high);
    var hi = Math.max(low, high);
    var first = -1;
    var last = -1;
    for (var i = 0; i < data.length; i += 1) {
      var x = data[i][0];
      if (x >= lo && x <= hi) {
        if (first < 0) first = i;
        last = i;
      }
    }
    if (first < 0) return null;
    return { first: first + (panel.offset || 0), last: last + (panel.offset || 0) };
  }

  /**
   * Replays one selection on the other plots. The window is a set of samples, so each plot receives it on its own x
   * axis: altitude stays altitude, distance stays distance, and nothing is mirrored.
   */
  function applyZoom(sourceId, low, high) {
    var window = sampleWindow(sourceId, low, high);
    if (!window) return;
    applyWindow(sourceId, window.first, window.last);
  }

  /** Replays a range of samples, given as absolute indices, on every plot. */
  function applyWindow(sourceId, absFirst, absLast) {
    var window = { first: absFirst, last: absLast };

    panels.forEach(function (panel) {
      if (panel.id === sourceId) return;
      var chart = charts[panel.id];
      if (!chart) return;
      var data = (drawnData[panel.id] && drawnData[panel.id][0]) || chart.getOption().series[0].data || [];
      var span = data.length - 1;
      if (span < 1) return;

      var offset = panel.offset || 0;
      var first = window.first - offset;
      var last = window.last - offset;
      if (last < 0) {
        if (panel.id === 'swoop-swoop') {
          chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, start: 0, end: 100 });
        }
        return;
      }
      if (first > span) return;

      if (panel.axis === 'path') {
        var full = fullPaths[panel.id];
        if (!full) return;
        var a = Math.max(0, window.first - offset);
        var b = Math.min(full.length - 1, window.last - offset);
        var sliced = full.slice(Math.max(0, a), b + 1);
        chart.setOption({ series: [{ data: sliced }] });
        if (drawnData[panel.id]) drawnData[panel.id][0] = sliced;
        syncPathMarks(chart, sliced);
        return;
      }

      var from = data[Math.max(0, Math.min(span, first))][0];
      var to = data[Math.max(0, Math.min(span, last))][0];
      chart.dispatchAction({ type: 'dataZoom', dataZoomIndex: 0, startValue: from, endValue: to });
    });
  }

  function wireModes() {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (!chart) return;
      chart.off('brushEnd');
      chart.on('brushEnd', function (params) {
        onBrushEnd(panel, params);
      });
      chart.off('dataZoom');
      chart.on('dataZoom', function () {
        var component = chart.getModel().getComponent('dataZoom', 0);
        if (!component) return;
        var range = zoomRange(chart, component.option);
        if (range) syncZoom(panel.id, range[0], range[1]);
        scheduleRescale();
      });
      chart.getZr().off('dblclick');
      chart.getZr().on('dblclick', function () {
        if (mode !== 'z') return;
        resetZoom();
        chart.dispatchAction({ type: 'brush', areas: [] });
        clearMeasure(panel.id);
      });

      var lastClick = 0;
      chart.getZr().off('click');
      chart.getZr().on('click', function () {
        var now = Date.now();
        if (mode === 'z' && now - lastClick < 400) {
          resetZoom();
          chart.dispatchAction({ type: 'brush', areas: [] });
          clearMeasure(panel.id);
          lastClick = 0;
          return;
        }
        lastClick = now;
      });
    });
  }

  window.setSwoopMode = function (next) {
    mode = next;
    refreshModePills();
    clearSelections();
    armBrushMode();
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (chart) chart.dispatchAction({ type: 'brush', areas: [] });
    });
  };

  /** Index of the point closest, on the x axis, to the given value. */
  function nearestIndex(data, value) {
    var best = 0;
    var bestGap = Infinity;
    for (var i = 0; i < data.length; i += 1) {
      var gap = Math.abs(data[i][0] - value);
      if (gap < bestGap) {
        bestGap = gap;
        best = i;
      }
    }
    return best;
  }

  /** One cursor for every plot: the pointer is resolved to a data index, then replayed on the other plots. */
  function linkCursors() {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (!chart) return;
      var zr = chart.getZr();
      if (panel.mouseMove) zr.off('mousemove', panel.mouseMove);
      if (panel.mouseOut) zr.off('globalout', panel.mouseOut);

      panel.mouseMove = function (event) {
        var data = (drawnData[panel.id] && drawnData[panel.id][0]) || chart.getOption().series[0].data || [];
        if (data.length === 0) return;
        var value = chart.convertFromPixel({ seriesIndex: 0 }, [event.offsetX, event.offsetY]);
        if (!value) return;
        updateCursors(panel.id, nearestIndex(data, value[0]) + (panel.offset || 0));
      };

      panel.mouseOut = function () {
        hideCursors(panel.id);
      };

      zr.on('mousemove', panel.mouseMove);
      zr.on('globalout', panel.mouseOut);
    });
  }

  function togglePanel(panelId) {
    var panel = document.getElementById(panelId + '-panel');
    if (!panel) return;
    var expanding = !panel.classList.contains('expanded');

    document.querySelectorAll('.swoop-panel').forEach(function (other) {
      other.classList.remove('expanded');
      var plot = other.querySelector('.swoop-plot');
      if (plot) plot.style.height = '';
      var button = other.querySelector('.swoop-expand');
      if (button) button.setAttribute('aria-expanded', 'false');
    });
    document.body.classList.remove('has-expanded-panel');
    expandedId = null;
    hideCursors(null);

    if (expanding) {
      panel.classList.add('expanded');
      document.body.classList.add('has-expanded-panel');
      expandedId = panelId;
      var toggle = panel.querySelector('.swoop-expand');
      if (toggle) toggle.setAttribute('aria-expanded', 'true');
      var plot = panel.querySelector('.swoop-plot');
      if (plot) plot.style.height = window.innerHeight - 26 + 'px';
      hideCursors(expandedId);
    }

    resizeAll();
  }

  function resizeAll() {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (chart) {
        chart.resize();
      }
    });
    requestAnimationFrame(function () {
      panels.forEach(function (panel) {
        var chart = charts[panel.id];
        if (chart) {
          chart.resize();
        }
      });
    });
  }

  function setupExpand() {
    document.addEventListener('click', function (event) {
      var button = event.target && event.target.closest ? event.target.closest('.swoop-expand') : null;
      if (!button) return;
      togglePanel(button.dataset.panel);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Escape' || expandedId === null) return;
      togglePanel(expandedId);
    });

    var modes = document.getElementById('swoop-modes');
    if (modes) {
      modes.addEventListener('click', function (event) {
        var button = event.target.closest ? event.target.closest('[data-mode]') : null;
        if (!button) return;
        if (window.setChartMode) window.setChartMode(button.dataset.mode);
        else window.setSwoopMode(button.dataset.mode);
      });
    }
  }

  function refreshModePills() {
    var modes = document.getElementById('swoop-modes');
    if (!modes) return;
    modes.querySelectorAll('[data-mode]').forEach(function (button) {
      button.classList.toggle('active', button.dataset.mode === mode);
    });
  }

  var windGround = null;
  var payloadWindowStart = null;

  /** Index in the page's chart rows where this swoop payload window begins. */
  function payloadWindowStartIndex() {
    if (payloadWindowStart !== null) return payloadWindowStart;
    payloadWindowStart = -1;
    var series = typeof window.chartSeries === 'function' ? window.chartSeries() : [];
    var altitudeSeries = series.find(function (entry) {
      return entry.name === 'Altitude (m)';
    });
    var chartRows = altitudeSeries ? altitudeSeries.data.filter(Array.isArray) : [];
    var ground = isFinite(units().ground) ? units().ground : 0;
    var length = payload.alt.length;
    for (var candidate = 0; candidate + length <= chartRows.length; candidate += 1) {
      var matches = true;
      for (var index = 0; index < length; index += 1) {
        var chartAltitude = chartRows[candidate + index][1] - ground;
        if (Math.abs(chartAltitude - payload.alt[index]) > 0.02) {
          matches = false;
          break;
        }
      }
      if (matches) {
        payloadWindowStart = candidate;
        break;
      }
    }
    return payloadWindowStart;
  }

  /** Takes the slice of a page-wide series that belongs to this swoop window. */
  function payloadWindowSlice(values) {
    if (!values || !payload || values.length <= payload.alt.length) return values;
    var start = payloadWindowStartIndex();
    if (start < 0) return values;
    return values.slice(start, start + payload.alt.length);
  }

  /** Swaps in the wind-corrected horizontal and total speeds; passing null restores the ground values. */
  window.applySwoopWind = function (horiz, total) {
    if (!payload) return;
    if (windGround === null) {
      windGround = { horiz: payload.horiz.slice(), total: payload.total.slice() };
    }
    payload.horiz = horiz ? payloadWindowSlice(horiz.slice()) : windGround.horiz.slice();
    payload.total = total ? payloadWindowSlice(total.slice()) : windGround.total.slice();
    if (!rendered) return;
    if (!visible()) {
      dirty = true;
      return;
    }
    render();
  };

  function visible() {
    return window.chartKit.tabActive('tab-swoop');
  }

  function render() {
    var u = units();
    dirty = false;
    panels.forEach(function (panel) {
      var node = document.getElementById(panel.id);
      if (node === null) return;
      var chart = charts[panel.id] || echarts.getInstanceByDom(node);
      if (!chart) chart = window.chartKit.init(node);
      charts[panel.id] = chart;
      var option = optionFor(panel, u);
      option.aria = { enabled: true, description: panel.title + ' — swoop analysis plot' };
      panel.tooltipSpec = option.tooltip;
      panel.measure = null;
      chart.setOption(option, true);
      drawnData[panel.id] = option.series.map(function (item) {
        return item.data || [];
      });
      if (panel.axis === 'path') {
        fullPaths[panel.id] = (option.series[0].data || []).slice();
      }
      ensureDots(panel, option.series);
    });
  }

  /** Keeps the canvas in step with the panel whenever it changes size, expanded or not. */
  function watchSizes() {
    if (typeof ResizeObserver !== 'function') return;
    panels.forEach(function (panel) {
      var node = document.getElementById(panel.id);
      if (node === null || node.dataset.watched === 'yes') return;
      node.dataset.watched = 'yes';
      new ResizeObserver(function () {
        var chart = charts[panel.id];
        if (chart) {
          chart.resize();
        }
      }).observe(node);
    });
  }

  var rendered = false;
  var dirty = false;
  var shownUnits = null;

  setupExpand();

  var swoopPointsToggle = document.getElementById('swoop-points-toggle');
  if (swoopPointsToggle) {
    swoopPointsToggle.addEventListener('change', function () {
      if (!rendered) return;
      if (!visible()) {
        dirty = true;
        return;
      }
      render();
      if (expandedId !== null) hideCursors(expandedId);
    });
  }

  window.showSwoopPlots = function () {
    if (payload === null || payload === undefined) return;
    var u = units();
    var key = u.heightUnit + ':' + u.speedUnit;
    if (!rendered || dirty || key !== shownUnits) {
      render();
      linkCursors();
      watchSizes();
      wireModes();
      armBrushMode();
      rendered = true;
      shownUnits = key;
    } else {
      resizeAll();
    }
  };

  window.swoopValues = function () {
    return { expanded: expandedId, charts: Object.keys(charts) };
  };

  window.swoopResetZoom = function () {
    resetZoom();
  };
}
