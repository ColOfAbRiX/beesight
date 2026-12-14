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

  /** Two decimals is as much as a table cell can show without turning into noise. */
  function display(value) {
    var number = Number(value);
    if (!isFinite(number)) return String(value);
    return String(Number(number.toFixed(2)));
  }

  function valueOf(column, row) {
    var point = values[column.index][row];
    if (!point) return '';
    var value = point[1];
    var current = units();
    if (column.kind === 'height') return display(value * heightFactor(current.heightUnit));
    if (column.kind === 'speed') return display(value * speedFactor(current.speedUnit));
    return display(value);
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
      var style = mark.itemStyle || {};
      events[index] = {
        name: mark.name,
        kind: groups.indexOf('jump') >= 0 ? 'row-jump' : 'row-swoop',
        color: style.color || null,
      };
    });

  /** The marker colour at a lower opacity, for the row background. */
  function tint(color, alpha) {
    if (!color) return null;
    var parts = color.match(/\d+/g);
    if (!parts || parts.length < 3) return null;
    return 'rgba(' + parts[0] + ', ' + parts[1] + ', ' + parts[2] + ', ' + alpha + ')';
  }

  function inkOn(color) {
    if (!color) return '#1a1a1a';
    var parts = color.match(/\d+/g);
    if (!parts || parts.length < 3) return '#1a1a1a';
    var channels = parts.slice(0, 3).map(Number);
    var linear = channels.map(function (value) {
      var c = value / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    var luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    var whiteRatio = 1.05 / (luminance + 0.05);
    return whiteRatio >= 4.5 ? '#fff' : '#1a1a1a';
  }

  var bar = document.getElementById('data-columns');
  var wrap = document.getElementById('data-table-wrap');
  if (!bar || !wrap) return;

  /** One fixed timestamp format, so a column of times reads as a column. */
  function stampText(iso) {
    var date = new Date(iso);
    if (isNaN(date.getTime())) return '';
    var pad = function (value, size) {
      return String(value).padStart(size || 2, '0');
    };
    return (
      date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
      ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds()) +
      '.' + pad(date.getMilliseconds(), 3)
    );
  }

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
      var cells = '<td>' + (times[row] ? stampText(times[row]) : '') + '</td>';
      var tag = '';
      var rowStyle = '';
      if (event) {
        tag = '<span class="event-tag"' + (event.color ? ' style="background:' + event.color + ';color:' + inkOn(event.color) + '"' : '') + '>' + event.name + '</span>';
        var background = tint(event.color, 0.16);
        if (background) rowStyle = ' style="--event-bg:' + background + '"';
      }
      cells += '<td>' + tag + '</td>';
      shown.forEach(function (column) {
        cells += '<td>' + valueOf(column, row) + '</td>';
      });
      body.push('<tr data-row="' + row + '" class="' + (event ? event.kind : '') + '"' + rowStyle + '>' + cells + '</tr>');
    }
    wrap.innerHTML = '<table class="data-table">' + head + '<tbody>' + body.join('') + '</tbody></table>';
  }

  var focusTimer = null;

  function jumpToRow(row) {
    var target = wrap.querySelector('tbody tr[data-row="' + row + '"]');
    if (!target) return;
    target.scrollIntoView({ block: 'center' });
    target.classList.add('row-focus');
    if (focusTimer) clearTimeout(focusTimer);
    focusTimer = setTimeout(function () {
      target.classList.remove('row-focus');
    }, 1600);
  }

  function renderPills() {
    var pills = document.getElementById('data-pills');
    if (!pills) return;
    var ordered = Object.keys(events)
      .map(Number)
      .sort(function (a, b) {
        return a - b;
      });
    pills.innerHTML = ordered
      .map(function (row) {
        var event = events[row];
        var style = event.color ? ' style="background:' + event.color + '"' : '';
        return '<button type="button" class="data-pill" data-row="' + row + '"' + style + '>' + event.name + '</button>';
      })
      .join('');
    pills.querySelectorAll('.data-pill').forEach(function (pill) {
      pill.addEventListener('click', function () {
        jumpToRow(Number(pill.dataset.row));
      });
    });
  }

  bar.innerHTML =
    '<label class="data-column-fixed"><input type="checkbox" checked disabled title="Always visible"> <span>time</span></label>' +
    '<label class="data-column-fixed"><input type="checkbox" checked disabled title="Always visible"> <span>event</span></label>' +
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

  /** Re-reads the series values (they are mutated in place by the wind correction) and repaints the table. */
  window.refreshDataTable = function () {
    series.forEach(function (item, index) {
      values[index] = (item.data || []).filter(Array.isArray);
    });
    render();
    renderPills();
  };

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
  renderPills();
  fit();
  requestAnimationFrame(fit);
}
