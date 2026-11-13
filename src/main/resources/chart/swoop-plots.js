/**
 * Draws the swoop plots, in the spirit of the gswoop ones: the overhead path, the dive speeds, the swoop speed, the
 * dive angle, the turn rate and the heading, all restricted to the swoop itself and sharing one hover cursor.
 */
function initSwoopPlots(payload) {
  var panels = [
    { id: 'swoop-overhead', title: 'Overhead', x: 'distance', y: 'distance', offset: 0 },
    { id: 'swoop-dive', title: 'Dive Speed', x: 'altitude', y: 'speed', offset: 0 },
    { id: 'swoop-swoop', title: 'Swoop Speed', x: 'distance', y: 'speed', offset: 0 },
    { id: 'swoop-angle', title: 'Dive Angle', x: 'altitude', y: 'angle', offset: 0 },
    { id: 'swoop-turn', title: 'Turn Rate', x: 'altitude', y: 'rate', offset: 0 },
    { id: 'swoop-heading', title: 'Heading', x: 'altitude', y: 'heading', offset: 0 },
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
    return lines.filter(function (line) {
      return line !== '';
    }).join('<br/>');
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
    var series;
    var xName;

    if (panel.id === 'swoop-overhead') {
      xName = 'Distance east (' + xUnit + ')';
      var overhead = payload.x.map(function (value, index) {
        return [value * heightFactor(u.heightUnit), payload.y[index] * heightFactor(u.heightUnit)];
      });
      series = [
        {
          name: 'Path',
          type: 'line',
          showSymbol: false,
          lineStyle: { color: '#1f77b4', width: 2 },
          itemStyle: { color: '#1f77b4' },
          color: '#1f77b4',
          data: overhead,
          markPoint: {
            symbol: 'circle',
            symbolSize: 7,
            itemStyle: { color: '#d62728', borderColor: '#fff', borderWidth: 1 },
            label: { show: false },
            data: (payload.marks || [])
              .filter(function (index) {
                return overhead[index] !== undefined;
              })
              .map(function (index) {
                return { coord: overhead[index] };
              }),
          },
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
      panel.offset = from;
      xData = distance.slice(from);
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
      tooltip: { trigger: 'axis', axisPointer: { type: 'line' }, formatter: tooltipFormatter },
      legend: { show: series.length > 1, top: 20, textStyle: { fontSize: 10 } },
      xAxis: Object.assign(
        axis(panel.id === 'swoop-swoop' ? 'Distance to landing (' + xUnit + ')' : 'Altitude (' + xUnit + ')'),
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

  /** Index of the point of `series` closest, on the x axis, to the given value. */
  function nearestIndex(series, value) {
    var data = series;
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

  function broadcast(fromId, index) {
    panels.forEach(function (other) {
      if (other.id === fromId) return;
      var target = charts[other.id];
      if (!target) return;
      var data = target.getOption().series[0].data || [];
      if (data.length === 0) return;
      var local = index - (other.offset || 0);
      var point = data[Math.max(0, Math.min(data.length - 1, local))];
      if (!point) return;
      var pixel = target.convertToPixel({ seriesIndex: 0 }, point);
      if (!pixel) return;
      target.dispatchAction({ type: 'showTip', x: pixel[0], y: pixel[1] });
    });
  }

  /** One cursor for every plot: the pointer is resolved to a data index, then replayed on the other plots. */
  function linkCursors() {
    panels.forEach(function (panel) {
      var chart = charts[panel.id];
      if (!chart) return;
      var zr = chart.getZr();

      zr.off('mousemove');
      zr.off('globalout');

      zr.on('mousemove', function (event) {
        if (panel.id === 'swoop-overhead') return;
        var data = chart.getOption().series[0].data || [];
        if (data.length === 0) return;
        var value = chart.convertFromPixel({ seriesIndex: 0 }, [event.offsetX, event.offsetY]);
        if (!value) return;
        broadcast(panel.id, nearestIndex(data, value[0]));
      });

      zr.on('globalout', function () {
        panels.forEach(function (other) {
          var target = charts[other.id];
          if (target) target.dispatchAction({ type: 'hideTip' });
        });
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
      requestAnimationFrame(function () {
        panels.forEach(function (item) {
          var chart = charts[item.id];
          if (chart) chart.resize();
        });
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
      watchSizes();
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
