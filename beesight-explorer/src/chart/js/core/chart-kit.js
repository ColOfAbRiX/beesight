/**
 * Small shared seams for the flight view's ECharts instances and tab panels.
 * Loaded before every chart module so each tab creates charts and tests visibility the same way.
 */
window.chartKit = {
  init: function (element) {
    return echarts.init(element, null, { useDirtyRect: true });
  },
  tabActive: function (tabId) {
    var panel = document.getElementById(tabId);
    return !!panel && panel.classList.contains('active');
  },
  bind: function (id, type, handler) {
    var node = document.getElementById(id);
    if (node) node.addEventListener(type, handler);
  },
  allSeries: function () {
    if (typeof window.chartSeries !== 'function') return [];
    return window.chartSeries() || [];
  },
  seriesNamed: function (name) {
    var found = null;
    var series = window.chartKit.allSeries();
    for (var i = 0; i < series.length; i++) {
      if (series[i] && series[i].name === name) {
        found = series[i];
        break;
      }
    }
    return found;
  },
};
