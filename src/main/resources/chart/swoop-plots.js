/**
 * Draws the swoop plots, in the spirit of the gswoop ones: the overhead path, the dive speeds, the swoop speed, the
 * dive angle, the turn rate and the heading, all restricted to the swoop itself and sharing one hover cursor.
 */
function initSwoopPlots(payload) {
  var panels = [
    { id: 'swoop-overhead', title: 'Overhead', x: 'distance', y: 'distance' },
    { id: 'swoop-dive', title: 'Dive Speed', x: 'altitude', y: 'speed' },
    { id: 'swoop-swoop', title: 'Swoop Speed', x: 'distance', y: 'speed' },
    { id: 'swoop-angle', title: 'Dive Angle', x: 'altitude', y: 'angle' },
    { id: 'swoop-turn', title: 'Turn Rate', x: 'altitude', y: 'rate' },
    { id: 'swoop-heading', title: 'Heading', x: 'altitude', y: 'heading' },
  ];

  var charts = {};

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
      nameGap: 26,
      scale: true,
      axisLabel: { fontSize: 10 },
      nameTextStyle: { fontSize: 10 },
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

  function marksOf(series, offset) {
    var marks = payload.marks || [];
    series.markLine = {
      silent: true,
      symbol: 'none',
      label: { show: false },
      lineStyle: { type: 'dashed', width: 1, color: '#999' },
      data: marks
        .filter(function (index) {
          return index >= offset && series.data[index - offset] !== undefined;
        })
        .map(function (index) {
          return { xAxis: series.data[index - offset][0] };
        }),
    };
  }

  function optionFor(panel, u) {
    var altitude = scaled(payload.alt, heightFactor(u.heightUnit));
    var distance = scaled(payload.dist, heightFactor(u.heightUnit));
    var fast = speedFactor(u.speedUnit);
    var xUnit = u.heightUnit;
    var speedUnit = u.speedUnit;

    var xData;
    var yData;
    var series;
    var xName;

    if (panel.id === 'swoop-overhead') {
      xName = 'Distance east (' + xUnit + ')';
      series = [
        {
          name: 'Path',
          type: 'line',
          showSymbol: false,
          lineStyle: { color: '#1f77b4', width: 2 },
          itemStyle: { color: '#1f77b4' },
          color: '#1f77b4',
          data: payload.x.map(function (value, index) {
            return [value * heightFactor(u.heightUnit), payload.y[index] * heightFactor(u.heightUnit)];
          }),
        },
      ];
      return {
        animation: false,
        title: { text: panel.title, left: 'center', top: 4, textStyle: { fontSize: 12, fontWeight: 'normal', color: '#444' } },
        grid: { left: 60, right: 16, top: 34, bottom: 42 },
        tooltip: { trigger: 'none' },
        xAxis: axis(xName),
        yAxis: axis('Distance north (' + xUnit + ')'),
        series: series,
      };
    }

    if (panel.id === 'swoop-dive') {
      xData = altitude;
      series = [
        line('Vertical (' + speedUnit + ')', '#ff7f0e', xData, scaled(payload.vert, fast)),
        line('Horizontal (' + speedUnit + ')', '#2ca02c', xData, scaled(payload.horiz, fast)),
        line('Total (' + speedUnit + ')', '#d62728', xData, scaled(payload.total, fast)),
      ];
    } else if (panel.id === 'swoop-swoop') {
      var from = payload.speedFrom || 0;
      var startAt = distance[from] || 0;
      xData = distance.slice(from).map(function (value) {
        return value - startAt;
      });
      series = [line('Horizontal (' + speedUnit + ')', '#2ca02c', xData, scaled(payload.horiz, fast).slice(from))];
      series.forEach(function (item) {
        marksOf(item, from);
      });
    } else if (panel.id === 'swoop-angle') {
      xData = altitude;
      series = [line('Dive angle (deg)', '#9467bd', xData, payload.dive)];
    } else if (panel.id === 'swoop-turn') {
      xData = altitude;
      series = [line('Turn rate (deg/s)', '#17becf', xData, payload.turn)];
    } else {
      xData = altitude;
      series = [line('Heading (deg)', '#8c564b', xData, payload.course)];
    }

    series.forEach(function (item) {
      marksOf(item, 0);
    });

    return {
      animation: false,
      title: { text: panel.title, left: 'center', top: 4, textStyle: { fontSize: 12, fontWeight: 'normal', color: '#444' } },
      grid: { left: 56, right: 16, top: 34, bottom: 42 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'line' } },
      legend: { show: series.length > 1, top: 20, textStyle: { fontSize: 10 } },
      xAxis: Object.assign(
        axis(panel.id === 'swoop-swoop' ? 'Distance past max speed (' + xUnit + ')' : 'Altitude (' + xUnit + ')'),
        panel.x === 'altitude'
          ? {
              min: function (value) {
                return value.min < 0 ? value.min : 0;
              },
            }
          : {},
      ),
      yAxis: axis(''),
      series: series,
    };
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
    });
  }

  function hideAll(except) {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (chart && panel.id !== except) chart.dispatchAction({ type: 'hideTip' });
    });
  }

  /** One cursor for every plot: hovering a point shows the same index on all of them. */
  function linkCursors() {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (!chart) return;
      chart.off('updateAxisPointer');
      chart.on('updateAxisPointer', function (event) {
        var info = event.axesInfo && event.axesInfo[0];
        if (!info) {
          hideAll(null);
          return;
        }
        var index = info.value;
        panels.forEach(function (other) {
          if (other.id === panel.id) return;
          var target = charts[other.id];
          if (!target) return;
          var count = (target.getOption().series[0].data || []).length;
          if (count === 0) return;
          target.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: Math.max(0, Math.min(count - 1, index)) });
        });
      });
      chart.on('globalout', function () {
        hideAll(panel.id);
      });
    });
  }

  function setupExpand() {
    document.addEventListener('click', function (event) {
      var button = event.target && event.target.closest ? event.target.closest('.swoop-expand') : null;
      if (!button) return;
      var panel = document.getElementById(button.dataset.panel + '-panel');
      if (!panel) return;
      var expanding = !panel.classList.contains('expanded');
      document.querySelectorAll('.swoop-panel').forEach(function (other) {
        other.classList.remove('expanded');
        var plot = other.querySelector('.swoop-plot');
        if (plot) plot.style.height = '';
      });
      if (expanding) {
        panel.classList.add('expanded');
        var plot = panel.querySelector('.swoop-plot');
        var top = panel.getBoundingClientRect().top;
        if (plot) plot.style.height = Math.max(300, window.innerHeight - top - 24) + 'px';
      }
      panels.forEach(function (item) {
        var chart = charts[item.id];
        if (chart) chart.resize();
      });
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
      rendered = true;
      shownUnits = key;
    } else {
      panels.forEach(function (panel) {
        var chart = charts[panel.id];
        if (chart) chart.resize();
      });
    }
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
