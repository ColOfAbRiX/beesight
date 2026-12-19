/**
 * Altitude strip used by the Wind and Aerodynamic tabs.
 *
 * One reusable ECharts instance: altitude over time from exit, a pink brush band with dashed red edges and a
 * tooltip that prints the time from exit and the altitude in the Settings unit.
 */
(function () {
  function units() {
    if (typeof window.chartValues === 'function') return window.chartValues();
    return { heightUnit: 'm', speedUnit: 'm/s' };
  }

  function heightFactor() {
    return units().heightUnit === 'ft' ? 3.28084 : 1;
  }

  function exitZero() {
    var values = units();
    return isFinite(values.exit) ? values.exit : 0;
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function clockText(value) {
    var total = Math.round(value - exitZero());
    var sign = total < 0 ? '-' : '';
    var abs = Math.abs(total);
    var hours = Math.floor(abs / 3600);
    var minutes = Math.floor((abs % 3600) / 60);
    var seconds = abs % 60;
    if (hours > 0) return sign + hours + ':' + pad2(minutes) + ':' + pad2(seconds);
    return sign + pad2(minutes) + ':' + pad2(seconds);
  }

  function grouped(value) {
    return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function axisNumber(value) {
    return isFinite(value) ? String(Number(value.toPrecision(3))) : '';
  }

  function tooltip(params) {
    var list = Array.isArray(params) ? params : [params];
    if (list.length === 0) return '';
    var point = list[0];
    var value = Array.isArray(point.value) ? point.value : [point.axisValue, point.data];
    if (!value || value.length < 2) return '';
    return 'Time from exit: ' + clockText(value[0]) + '<br/>Altitude: ' + grouped(value[1]) + ' ' + units().heightUnit;
  }

  function option(state) {
    var factor = heightFactor();
    var xs = state.xs || [];
    var points = [];
    xs.forEach(function (x, index) {
      var altitude = state.altitude[index] * factor;
      if (isFinite(x) && isFinite(altitude)) points.push([x, altitude]);
    });
    var area = state.range
      ? [[{ xAxis: state.range.from }, { xAxis: state.range.to }]]
      : [];
    var edges = state.range
      ? [{ xAxis: state.range.from }, { xAxis: state.range.to }]
      : [];
    return {
      animation: false,
      aria: { enabled: true, label: { description: state.ariaLabel } },
      grid: { left: 78, right: 30, top: 22, bottom: 34 },
      tooltip: { trigger: 'axis', textStyle: { fontSize: 10 }, formatter: tooltip },
      toolbox: { show: false },
      brush: { xAxisIndex: 0, brushType: 'lineX', brushMode: 'single', transformable: false, throttleType: 'debounce', toolbox: [] },
      dataZoom: [{ type: 'inside', xAxisIndex: 0, filterMode: 'none', zoomOnMouseWheel: true, moveOnMouseWheel: false, moveOnMouseMove: false }],
      xAxis: {
        type: 'value',
        name: 'Time from exit',
        nameLocation: 'middle',
        nameGap: 22,
        min: xs.length > 0 ? xs[0] : undefined,
        max: xs.length > 0 ? xs[xs.length - 1] : undefined,
        axisLabel: { formatter: clockText, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        name: 'Altitude (' + units().heightUnit + ')',
        nameLocation: 'middle',
        nameGap: 54,
        scale: true,
        splitNumber: 3,
        axisLabel: { formatter: axisNumber, fontSize: 10 },
      },
      series: [
        {
          type: 'line',
          data: points,
          showSymbol: false,
          lineStyle: { color: '#1f77b4', width: 1.5 },
          itemStyle: { color: '#1f77b4' },
          silent: true,
          animation: false,
          markArea: {
            silent: true,
            itemStyle: { color: 'rgba(255,0,0,0.10)' },
            data: area,
          },
          markLine: {
            silent: true,
            symbol: 'none',
            lineStyle: { type: 'dashed', color: '#ff0000', width: 1 },
            label: { show: false },
            data: edges,
          },
        },
      ],
    };
  }

  window.createAltitudeStrip = function (config) {
    var element = config.element;
    var state = {
      xs: config.xs || [],
      altitude: config.altitude || [],
      range: config.initialRange ? { from: config.initialRange.from, to: config.initialRange.to } : null,
      ariaLabel: config.ariaLabel || 'Altitude profile of the flight, used to pick the range to fit.',
      enabled: true,
    };
    var onRange = typeof config.onRange === 'function' ? config.onRange : function () {};
    var chart = null;

    function arm() {
      if (!chart || !state.enabled) return;
      chart.dispatchAction({
        type: 'takeGlobalCursor',
        key: 'brush',
        brushOption: { brushType: 'lineX', brushMode: 'single' },
      });
    }

    function ensure() {
      if (chart) return chart;
      if (!element || typeof echarts === 'undefined') return null;
      element.setAttribute('role', 'img');
      element.setAttribute('aria-label', state.ariaLabel);
      chart = echarts.init(element, null, { useDirtyRect: true });
      chart.on('brushEnd', function (event) {
        var area = event && event.areas && event.areas[0];
        if (!area || !area.coordRange) return;
        state.range = {
          from: Math.min(area.coordRange[0], area.coordRange[1]),
          to: Math.max(area.coordRange[0], area.coordRange[1]),
        };
        render();
        arm();
        onRange(state.range.from, state.range.to);
      });
      chart.getZr().on('dblclick', function () {
        if (!state.enabled || !state.range) return;
        clearRange();
      });
      return chart;
    }

    function render() {
      if (!ensure()) return;
      var zoom = null;
      var current = typeof chart.getOption === 'function' ? chart.getOption() : null;
      if (current && current.dataZoom) {
        var live = current.dataZoom[0];
        if (live && isFinite(live.start) && isFinite(live.end)) zoom = { start: live.start, end: live.end };
      }
      var next = option(state);
      if (zoom) {
        next.dataZoom[0].start = zoom.start;
        next.dataZoom[0].end = zoom.end;
      }
      chart.setOption(next, true);
      arm();
    }

    function currentWindow() {
      var xs = state.xs;
      if (!xs.length || !chart) return null;
      var domainFrom = xs[0];
      var domainTo = xs[xs.length - 1];
      var option = chart.getOption();
      var zoom = option && option.dataZoom && option.dataZoom[0];
      if (!zoom) return { from: domainFrom, to: domainTo };
      if (isFinite(zoom.startValue) && isFinite(zoom.endValue)) {
        return { from: zoom.startValue, to: zoom.endValue };
      }
      var start = isFinite(zoom.start) ? zoom.start : 0;
      var end = isFinite(zoom.end) ? zoom.end : 100;
      return {
        from: domainFrom + ((domainTo - domainFrom) * start) / 100,
        to: domainFrom + ((domainTo - domainFrom) * end) / 100,
      };
    }

    function ensureVisible() {
      if (!chart || !state.range) return currentWindow();
      var xs = state.xs;
      if (xs.length === 0) return null;
      var domainFrom = xs[0];
      var domainTo = xs[xs.length - 1];
      var span = domainTo - domainFrom;
      var current = currentWindow();
      if (current && current.from <= state.range.from && current.to >= state.range.to) return current;
      var margin = span * 0.1;
      var from = Math.max(domainFrom, Math.min(current ? current.from : domainFrom, state.range.from - margin));
      var to = Math.min(domainTo, Math.max(current ? current.to : domainTo, state.range.to + margin));
      chart.dispatchAction({ type: 'dataZoom', startValue: from, endValue: to });
      return { from: from, to: to };
    }

    function setRange(range) {
      state.range = range ? { from: range.from, to: range.to } : null;
      render();
      return ensureVisible();
    }

    function clearRange() {
      state.range = null;
      render();
      onRange(null);
    }

    function setEnabled(flag) {
      state.enabled = !!flag;
      if (element) {
        element.style.pointerEvents = state.enabled ? '' : 'none';
        element.style.opacity = state.enabled ? '' : '0.45';
      }
      if (state.enabled) arm();
    }

    window.addEventListener('resize', function () {
      if (chart) chart.resize();
    });
    window.addEventListener('beesight-units', function () {
      if (chart) render();
    });

    return {
      render: render,
      resize: function () {
        if (chart) chart.resize();
      },
      arm: arm,
      setEnabled: setEnabled,
      setRange: setRange,
      clearRange: clearRange,
      destroy: function () {
        if (chart) chart.dispose();
        chart = null;
      },
    };
  };
})();
