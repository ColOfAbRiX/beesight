/**
 * Draws the swoop plots, in the spirit of the gswoop ones: the side view, the speed components, the dive angle, the
 * turn rate and the heading, all restricted to the swoop itself.
 */
function initSwoopPlots(payload) {
  var panels = [
    { id: 'swoop-side', title: 'Side view', x: 'distance' },
    { id: 'swoop-speeds', title: 'Speed components', x: 'altitude' },
    { id: 'swoop-dive', title: 'Dive angle', x: 'altitude' },
    { id: 'swoop-turn', title: 'Turn rate', x: 'altitude' },
    { id: 'swoop-heading', title: 'Heading', x: 'altitude' },
  ];

  function units() {
    var values = typeof window.chartValues === 'function' ? window.chartValues() : { heightUnit: 'm', speedUnit: 'm/s' };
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
      lineStyle: { color: color, width: 1.5 },
      data: x.map(function (value, index) {
        return [value, y[index]];
      }),
    };
  }

  function optionFor(panel, u) {
    var altitude = scaled(payload.alt, heightFactor(u.heightUnit));
    var distance = scaled(payload.dist, heightFactor(u.heightUnit));
    var fast = speedFactor(u.speedUnit);

    var series;
    var xData;
    if (panel.x === 'distance') {
      xData = distance;
      series = [line('Altitude (' + u.heightUnit + ')', '#1f77b4', xData, altitude)];
    } else if (panel.id === 'swoop-speeds') {
      xData = altitude;
      series = [
        line('Vertical (' + u.speedUnit + ')', '#ff7f0e', xData, scaled(payload.vert, fast)),
        line('Horizontal (' + u.speedUnit + ')', '#2ca02c', xData, scaled(payload.horiz, fast)),
        line('Total (' + u.speedUnit + ')', '#d62728', xData, scaled(payload.total, fast)),
      ];
    } else if (panel.id === 'swoop-dive') {
      xData = altitude;
      series = [line('Dive angle (deg)', '#9467bd', xData, payload.dive)];
    } else if (panel.id === 'swoop-turn') {
      xData = altitude;
      series = [line('Turn rate (deg/s)', '#17becf', xData, payload.turn)];
    } else {
      xData = altitude;
      series = [line('Heading (deg)', '#8c564b', xData, payload.course)];
    }

    return {
      animation: false,
      title: { text: panel.title, left: 'center', top: 4, textStyle: { fontSize: 12, fontWeight: 'normal', color: '#444' } },
      grid: { left: 56, right: 16, top: 34, bottom: 42 },
      tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
      legend: { show: series.length > 1, top: 20, textStyle: { fontSize: 10 } },
      xAxis: axis(panel.x === 'distance' ? 'Distance (' + u.heightUnit + ')' : 'Altitude (' + u.heightUnit + ')'),
      yAxis: axis(''),
      series: series,
    };
  }

  function render() {
    var u = units();
    panels.forEach(function (panel) {
      var node = document.getElementById(panel.id);
      if (node === null) return;
      var chart = echarts.getInstanceByDom(node);
      if (!chart) chart = echarts.init(node, null, { useDirtyRect: true });
      chart.setOption(optionFor(panel, u), true);
      chart.resize();
    });
  }

  var rendered = false;
  var shownUnits = null;

  window.showSwoopPlots = function () {
    if (payload === null || payload === undefined) return;
    var u = units();
    var key = u.heightUnit + ':' + u.speedUnit;
    if (!rendered || key !== shownUnits) {
      render();
      rendered = true;
      shownUnits = key;
    } else {
      panels.forEach(function (panel) {
        var node = document.getElementById(panel.id);
        if (node === null) return;
        var chart = echarts.getInstanceByDom(node);
        if (chart) chart.resize();
      });
    }
  };
}
