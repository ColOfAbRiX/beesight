/**
 * Fills the Data tab with the raw numbers already carried by the chart payload: one row per sample, one column per
 * chart series plus the absolute timestamp. Columns are toggled independently of the chart legend, and the numbers
 * follow the units chosen in the Settings tab.
 */
function initDataTab(option, times) {
  var series = option.series || [];
  var values = series.map(function (item) {
    return (item.data || []).filter(function (point) {
      return Array.isArray(point);
    });
  });
  var rows = values.length > 0 ? values[0].length : 0;
  var xs = values.length > 0 ? values[0].map(function (point) { return point[0]; }) : [];

  var heightFactor = function (unit) {
    return unit === 'ft' ? 3.28084 : 1;
  };
  var speedFactor = function (unit) {
    if (unit === 'km/h') return 3.6;
    if (unit === 'mph') return 2.2369363;
    return 1;
  };
  var units = function () {
    var current = typeof window.chartValues === 'function' ? window.chartValues() : null;
    return current || { heightUnit: 'm', speedUnit: 'm/s' };
  };

  /** Splits a chart series name into its base label and the kind of quantity it holds. */
  function describe(name) {
    if (/\(m\)$/.test(name)) return { base: name.replace(/\s*\(m\)$/, ''), kind: 'height' };
    if (/\(m\/s\)$/.test(name)) return { base: name.replace(/\s*\(m\/s\)$/, ''), kind: 'speed' };
    return { base: name, kind: 'fixed' };
  }

  var columns = series.map(function (item, index) {
    var described = describe(item.name);
    return {
      name: item.name,
      base: described.base,
      kind: described.kind,
      index: index,
      visible: item.name === 'Altitude (m)' || item.name === 'Vertical speed (m/s)',
    };
  });

  function labelOf(column) {
    var current = units();
    if (column.kind === 'height') return column.base + ' (' + current.heightUnit + ')';
    if (column.kind === 'speed') return column.base + ' (' + current.speedUnit + ')';
    return column.name;
  }

  function valueOf(column, row) {
    var point = values[column.index][row];
    if (!point) return '';
    var value = point[1];
    var current = units();
    if (column.kind === 'height') return String(Number((value * heightFactor(current.heightUnit)).toPrecision(6)));
    if (column.kind === 'speed') return String(Number((value * speedFactor(current.speedUnit)).toPrecision(6)));
    return String(value);
  }

  var events = {};
  (series.length > 0 ? series[0].data || [] : [])
    .filter(function (item) {
      return !Array.isArray(item);
    })
    .forEach(function (mark) {
      var index = xs.indexOf(mark.value[0]);
      if (index < 0) return;
      var groups = mark.groups || [];
      events[index] = { name: mark.name, kind: groups.indexOf('jump') >= 0 ? 'row-jump' : 'row-swoop' };
    });

  var bar = document.getElementById('data-columns');
  var wrap = document.getElementById('data-table-wrap');
  if (!bar || !wrap) return;

  var stamp = new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
  });

  function render() {
    var shown = columns.filter(function (column) {
      return column.visible;
    });
    var head =
      '<thead><tr><th>time</th><th>event</th>' +
      shown
        .map(function (column) {
          return '<th>' + labelOf(column) + '</th>';
        })
        .join('') +
      '</tr></thead>';
    var body = [];
    for (var row = 0; row < rows; row += 1) {
      var event = events[row];
      var cells = '<td>' + (times[row] ? stamp.format(new Date(times[row])) : '') + '</td>';
      cells += '<td>' + (event ? '<span class="event-tag">' + event.name + '</span>' : '') + '</td>';
      shown.forEach(function (column) {
        cells += '<td>' + valueOf(column, row) + '</td>';
      });
      body.push('<tr class="' + (event ? event.kind : '') + '">' + cells + '</tr>');
    }
    wrap.innerHTML = '<table class="data-table">' + head + '<tbody>' + body.join('') + '</tbody></table>';
  }

  bar.innerHTML =
    '<label class="data-column-fixed"><input type="checkbox" checked disabled> <span>time</span></label>' +
    '<label class="data-column-fixed"><input type="checkbox" checked disabled> <span>event</span></label>' +
    columns
      .map(function (column) {
        return (
          '<label class="data-column"><input type="checkbox" data-column="' + column.index + '"' +
          (column.visible ? ' checked' : '') + '> <span>' + labelOf(column) + '</span></label>'
        );
      })
      .join('');

  bar.querySelectorAll('input[data-column]').forEach(function (input) {
    input.addEventListener('change', function () {
      var column = columns[Number(input.dataset.column)];
      column.visible = input.checked;
      input.parentElement.querySelector('span').textContent = labelOf(column);
      render();
    });
  });

  function fit() {
    if (!wrap || wrap.offsetParent === null) return;
    var top = wrap.getBoundingClientRect().top;
    wrap.style.height = Math.max(200, window.innerHeight - top - 12) + 'px';
  }

  window.addEventListener('beesight-units', function () {
    bar.querySelectorAll('input[data-column]').forEach(function (input) {
      var column = columns[Number(input.dataset.column)];
      input.parentElement.querySelector('span').textContent = labelOf(column);
    });
    render();
  });

  window.addEventListener('resize', fit);
  window.showDataTableFit = fit;

  render();
  fit();
  requestAnimationFrame(fit);
}
