/*
 * One Measure implementation for every plot in the flight view: the same statistics, the same table, the
 * same column order. Surfaces only decide how a drag becomes a value range and how a number is
 * formatted for its own units; everything else lives here.
 */
window.measure = (function () {
  /** Statistics of one curve over the inclusive x range [from, to]. */
  function stats(pairs, from, to) {
    var low = Math.min(from, to);
    var high = Math.max(from, to);
    var picked = [];
    for (var i = 0; i < pairs.length; i++) {
      var point = pairs[i];
      if (!Array.isArray(point)) continue;
      if (point[0] >= low && point[0] <= high) picked.push(point[1]);
    }
    if (picked.length === 0) return null;
    var sum = 0;
    for (var s = 0; s < picked.length; s++) sum += picked[s];
    return {
      start: picked[0],
      end: picked[picked.length - 1],
      delta: picked[picked.length - 1] - picked[0],
      min: Math.min.apply(null, picked),
      max: Math.max.apply(null, picked),
      mean: sum / picked.length,
      count: picked.length,
    };
  }

  var ORDER = [
    ['current', 'Current'],
    ['start', 'Start'],
    ['end', 'End'],
    ['delta', 'Δ'],
    ['min', 'Min'],
    ['max', 'Max'],
    ['mean', 'Avg'],
  ];

  /**
   * Renders the Measure table.
   * rows:    [{ name, marker, current, start, end, delta, min, max, mean }] already formatted to strings
   * footer:  optional row with the same keys, for the range itself (time of day, axis range)
   * options: { columns: ['current', 'start', ...], firstHeader: string }
   */
  function tableHtml(rows, footer, options) {
    var opts = options || {};
    var firstHeader = opts.firstHeader || 'Series';
    var wanted = (opts.columns || ['start', 'end', 'delta', 'min', 'max', 'mean']).filter(function (key) {
      return ORDER.some(function (pair) {
        return pair[0] === key;
      });
    });
    var cell = function (value, align) {
      return '<td style="text-align:' + (align || 'center') + ';padding:1px 8px;">' + value + '</td>';
    };
    var head = '<th style="text-align:left;padding:1px 8px 1px 0;">' + firstHeader + '</th>';
    wanted.forEach(function (key) {
      var label = ORDER.filter(function (pair) {
        return pair[0] === key;
      })[0][1];
      head += '<th style="text-align:center;padding:1px 8px;">' + label + '</th>';
    });
    var line = function (row, isFooter) {
      var marker = row.marker ? '<span style="' + row.marker + '"></span>' : '';
      var cells = wanted
        .map(function (key) {
          return cell(row[key] === undefined ? '' : row[key]);
        })
        .join('');
      return '<tr>' + cell(isFooter ? row.label : marker + row.name, 'left') + cells + '</tr>';
    };
    var body = (rows || [])
      .map(function (row) {
        return line(row, false);
      })
      .join('');
    if (footer) body += line(footer, true);
    return '<table style="border-collapse:collapse;font-size:11px;"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>';
  }

  /**
   * Stats for a narrow plot: one block per series, two short lines each, so the tooltip fits inside
   * a canvas that is a third of the page wide.
   */
  function compactHtml(rows, footer) {
    var block = function (row) {
      var marker = row.marker ? '<span style="' + row.marker + '"></span>' : '';
      var line = function (label, value) {
        return value === undefined || value === '' ? '' : '<span style="color:#555;">' + label + '</span> ' + value;
      };
      return (
        '<div style="margin-top:3px;">' +
        marker +
        row.name +
        '</div>' +
        '<div>' +
        [line('min', row.min), line('max', row.max)].filter(Boolean).join(' &nbsp; ') +
        '</div>' +
        '<div>' +
        [line('avg', row.mean), line('Δ', row.delta), line('n', row.count)].filter(Boolean).join(' &nbsp; ') +
        '</div>'
      );
    };
    var head = footer ? '<div style="color:#666;">' + footer.label + ' ' + footer.start + ' … ' + footer.end + '</div>' : '';
    return '<div style="font-size:10px;line-height:1.35;">' + head + (rows || []).map(block).join('') + '</div>';
  }

  return { stats: stats, table: tableHtml, compact: compactHtml };
})();
