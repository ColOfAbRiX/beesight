/**
 * Draws the swoop plots, in the spirit of the gswoop ones: the overhead path, the dive speeds, the swoop speed, the
 * dive angle, the turn rate and the heading, all restricted to the swoop itself and sharing one hover cursor.
 */
function initSwoopPlots(payload) {
  var panels = [
    { id: 'swoop-overhead', title: 'Overhead', axis: 'distance', offset: 0 },
    { id: 'swoop-dive', title: 'Dive Speed', axis: 'altitude', offset: 0 },
    { id: 'swoop-swoop', title: 'Swoop Speed', axis: 'distance', offset: 0 },
    { id: 'swoop-angle', title: 'Dive Angle', axis: 'altitude', offset: 0 },
    { id: 'swoop-turn', title: 'Turn Rate', axis: 'altitude', offset: 0 },
    { id: 'swoop-heading', title: 'Heading', axis: 'altitude', offset: 0 },
  ];

  var charts = {};
  var dots = {};
  var expandedId = null;

  function units() {
    var values = typeof window.chartValues === 'function' ? window.chartValues() : null;
    return values || { heightUnit: 'm', speedUnit: 'm/s' };
  }

  function heightFactor(unit) {
    return unit === 'ft' ? 3.28084 : 1;
  }

  function speedFactor(unit) {
    if (unit === 'km/h') return 3.6;
    if (unit === 'mph') return 2.2369363;
    return 1;
  }

  function scaled(values, factor) {
    return values.map(function (value) {
      return value * factor;
    });
  }

  function axis(name) {
    return {
      type: 'value',
      name: name,
      nameLocation: 'middle',
      nameGap: 44,
      scale: true,
      axisLine: { onZero: false },
      axisLabel: { fontSize: 10 },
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

  function sig4(value) {
    var number = Number(value);
    return isFinite(number) ? String(Number(number.toPrecision(4))) : '-';
  }

  function tooltipFormatter(params) {
    if (!params || params.length === 0) return '';
    var lines = [params[0].axisValueLabel === undefined ? '' : params[0].axisValueLabel];
    params.forEach(function (item) {
      lines.push(item.marker + item.seriesName + ': ' + sig4(item.value[1]));
    });
    return lines
      .filter(function (line) {
        return line !== '';
      })
      .join('<br/>');
  }

  /** Marks the swoop points with a dot on the curve, never with a guide line. */
  function markPoints(series, offset) {
    var marks = payload.marks || [];
    series.markPoint = {
      symbol: 'circle',
      symbolSize: 7,
      itemStyle: { color: '#d62728', borderColor: '#fff', borderWidth: 1 },
      label: { show: false },
      silent: true,
      tooltip: { show: false },
      data: marks
        .filter(function (index) {
          return index >= offset && series.data[index - offset] !== undefined;
        })
        .map(function (index) {
          return { coord: series.data[index - offset] };
        }),
    };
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
    var yName;

    if (panel.id === 'swoop-overhead') {
      var overhead = payload.x.map(function (value, index) {
        return [value * heightFactor(u.heightUnit), payload.y[index] * heightFactor(u.heightUnit)];
      });
      series = [
        {
          name: 'Path',
          type: 'line',
          showSymbol: false,
          color: '#1f77b4',
          itemStyle: { color: '#1f77b4' },
          lineStyle: { color: '#1f77b4', width: 2 },
          data: overhead,
        },
      ];
      markPoints(series[0], 0);
      return {
        animation: false,
        title: titleOf(panel),
        grid: { left: 70, right: 20, top: 34, bottom: 52 },
        tooltip: tooltipConfig(function (params) {
          var item = params && params[0];
          if (!item || !item.value) return '';
          return 'East: ' + sig4(item.value[0]) + ' ' + hUnit + '<br/>North: ' + sig4(item.value[1]) + ' ' + hUnit;
        }),
        xAxis: Object.assign(axis('Distance east (' + hUnit + ')'), { splitLine: { show: false } }),
        yAxis: axis('Distance north (' + hUnit + ')'),
        series: series,
      };
    }

    if (panel.id === 'swoop-dive') {
      xData = altitude;
      xName = 'Altitude (' + hUnit + ')';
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
      series = [line('Heading (deg)', '#8c564b', xData, payload.course)];
    }

    series.forEach(function (item) {
      markPoints(item, panel.offset || 0);
    });

    return {
      animation: false,
      title: titleOf(panel),
      grid: { left: 70, right: 20, top: 34, bottom: 52 },
      tooltip: tooltipConfig(tooltipFormatter),
      legend: { show: series.length > 1, top: 18, textStyle: { fontSize: 10 } },
      xAxis: Object.assign(
        axis(xName),
        panel.axis === 'altitude'
          ? {
              min: function (value) {
                return value.min < 0 ? value.min : 0;
              },
            }
          : {},
        { splitLine: { show: false } },
      ),
      yAxis: axis(yName),
      series: series,
    };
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
  function ensureDots(panel) {
    var chart = charts[panel.id];
    if (!chart) return;
    var zr = chart.getZr();
    (dots[panel.id] || []).forEach(function (dot) {
      zr.remove(dot);
    });
    var series = chart.getOption().series || [];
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
      var series = chart.getOption().series || [];
      var local = index - (panel.offset || 0);
      var placed = false;
      list.forEach(function (dot, si) {
        var data = (series[si] && series[si].data) || [];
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
      var series = chart.getOption().series || [];
      var data = (series[0] && series[0].data) || [];
      if (data.length === 0) return;
      var local = index - (panel.offset || 0);
      var point = data[Math.max(0, Math.min(data.length - 1, local))];
      if (!point) return;
      var pixel = chart.convertToPixel({ seriesIndex: 0 }, point);
      if (!pixel) return;
      chart.dispatchAction({ type: 'showTip', x: pixel[0], y: pixel[1] });
    });
  }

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
        var data = chart.getOption().series[0].data || [];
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
    });
    document.body.classList.remove('has-expanded-panel');
    expandedId = null;
    hideCursors(null);

    if (expanding) {
      panel.classList.add('expanded');
      document.body.classList.add('has-expanded-panel');
      expandedId = panelId;
      var plot = panel.querySelector('.swoop-plot');
      if (plot) plot.style.height = window.innerHeight - 26 + 'px';
      hideCursors(expandedId);
    }

    resizeAll();
  }

  function resizeAll() {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (chart) chart.resize();
    });
    requestAnimationFrame(function () {
      panels.forEach(function (panel) {
        var chart = charts[panel.id];
        if (chart) chart.resize();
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
  }

  function render() {
    var u = units();
    panels.forEach(function (panel) {
      var node = document.getElementById(panel.id);
      if (node === null) return;
      var chart = charts[panel.id] || echarts.getInstanceByDom(node);
      if (!chart) chart = echarts.init(node, null, { useDirtyRect: true });
      charts[panel.id] = chart;
      chart.setOption(optionFor(panel, u), true);
      chart.resize();
      ensureDots(panel);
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
        if (chart) chart.resize();
      }).observe(node);
    });
  }

  var rendered = false;
  var shownUnits = null;

  setupExpand();

  window.showSwoopPlots = function () {
    if (payload === null || payload === undefined) return;
    var u = units();
    var key = u.heightUnit + ':' + u.speedUnit;
    if (!rendered || key !== shownUnits) {
      render();
      linkCursors();
      watchSizes();
      rendered = true;
      shownUnits = key;
    } else {
      resizeAll();
    }
  };

  window.swoopValues = function () {
    return { expanded: expandedId, charts: Object.keys(charts) };
  };
}

/**
 * Rewrites the altitudes of the info tables in the unit the flight data tab is using.
 */
window.syncTableUnits = function () {
  var values = typeof window.chartValues === 'function' ? window.chartValues() : null;
  if (!values) return;
  var factor = values.heightUnit === 'ft' ? 3.28084 : 1;

  document.querySelectorAll('.unit-height-label').forEach(function (label) {
    label.textContent = values.heightUnit;
  });

  document.querySelectorAll('td[data-m]').forEach(function (cell) {
    var metres = parseFloat(cell.dataset.m);
    if (isNaN(metres)) return;
    var value = metres * factor;
    cell.textContent = value.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  });
};
