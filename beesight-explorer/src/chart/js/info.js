/**
 * Renders the summary line and the statistics tables from the data payload.
 */
(function () {
  function formatFixed(value, digits) {
    return Number(value).toLocaleString('en-GB', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }

  function formatWhole(value) {
    return Math.round(Number(value)).toLocaleString('en-GB');
  }

  function altitudeMarkup(metres) {
    return '<span data-m="' + metres + '" data-m-round="1">' + formatWhole(metres) + '</span> <span class="unit-height-label">m</span>';
  }

  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  /** "17 Aug202417:40:16" — the stamp the stats tables have always shown. */
  function stampText(iso, withSeconds) {
    var date = new Date(iso);
    var text =
      date.getDate() + ' ' + MONTHS[date.getMonth()] + ' ' + date.getFullYear() + ' ' + pad2(date.getHours()) + ':' + pad2(date.getMinutes());
    if (withSeconds) text += ':' + pad2(date.getSeconds());
    return text;
  }

  /** "18min14sec", "1h23min05sec", "45sec" — the vital-stats duration style. */
  function statsDuration(seconds) {
    var total = Math.max(0, Number(seconds));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var rest = total % 60;
    if (hours > 0) return hours + 'h ' + pad2(minutes) + 'min ' + pad2(rest) + 'sec';
    return minutes + 'min ' + pad2(rest) + 'sec';
  }

  /** "18 min14 s", "1 h23 min", "45 s" — the summary-line duration style. */
  function durationText(seconds) {
    var total = Math.max(0, Number(seconds));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var rest = total % 60;
    if (hours > 0) return hours + ' h ' + pad2(minutes) + ' min';
    if (minutes > 0) return minutes + ' min ' + pad2(rest) + ' s';
    return rest + ' s';
  }

  /** The summary line from the raw payload: date, recording, exit altitude, freefall, canopy. */
  function renderSummary(section, data) {
    if (!section || !data) return;
    section.innerHTML = '';

    var parts = [];
    if (data.exit) parts.push({ text: stampText(data.exit, false) });
    if (data.recording !== null && data.recording !== undefined) parts.push({ text: durationText(data.recording) });
    if (data.exitAltitude !== null && data.exitAltitude !== undefined) parts.push({ metres: data.exitAltitude });
    if (data.freefall !== null && data.freefall !== undefined) parts.push({ text: 'freefall ' + durationText(data.freefall) });
    if (data.canopy !== null && data.canopy !== undefined) parts.push({ text: 'canopy ' + durationText(data.canopy) });

    parts.forEach(function (part, index) {
      if (index > 0) section.appendChild(document.createTextNode(' · '));
      if (part.metres !== undefined && part.metres !== null) {
        var holder = document.createElement('span');
        holder.innerHTML = altitudeMarkup(part.metres);
        while (holder.firstChild) section.appendChild(holder.firstChild);
      } else {
        section.appendChild(document.createTextNode(part.text));
      }
    });
  }

  var ALTITUDE_ROWS = { exitAltitude: true, deployment: true };

  /** The vital rows from raw numbers: instants, seconds and metres, formatted here. */
  function renderVital(data) {
    if (!data) return;
    document.querySelectorAll('[data-vital]').forEach(function (cell) {
      var key = cell.getAttribute('data-vital');
      var value = data[key];
      cell.classList.remove('muted');
      if (value === null || value === undefined) {
        cell.classList.add('muted');
        cell.textContent = 'Not detected';
      } else if (key === 'exitTime') {
        cell.textContent = stampText(value, true);
      } else if (ALTITUDE_ROWS[key]) {
        cell.innerHTML = altitudeMarkup(value);
      } else if (key === 'freefall') {
        cell.textContent = statsDuration(value) + ' - ' + value + 'sec';
      } else {
        cell.textContent = statsDuration(value);
      }
    });
  }

  function renderStages(container, stages) {
    if (!container) return;
    var rows = container.querySelectorAll('tbody tr');
    ['takeoff', 'freefall', 'canopy', 'landing'].forEach(function (key, index) {
      var row = rows[index];
      if (!row) return;
      var label = row.children[0].textContent;
      var point = stages ? stages[key] : null;
      if (point === null || point === undefined) {
        row.innerHTML = '<td>' + label + '</td><td colspan="2" class="muted">Not detected</td>';
      } else {
        row.innerHTML =
          '<td>' + label + '</td><td>' + point.index + '</td><td data-m="' + point.altitude + '">' + formatFixed(point.altitude, 2) + '</td>';
      }
    });
  }

  function renderSwoop(data) {
    document.querySelectorAll('[data-swoop]').forEach(function (row) {
      var key = row.getAttribute('data-swoop');
      var label = row.children[0].textContent;
      if (key === 'rotation') {
        if (!data) {
          row.innerHTML = '<td>' + label + '</td><td colspan="2" class="muted">Not detected</td>';
        } else {
          row.innerHTML =
            '<td>' +
            label +
            '</td><td colspan="2">' +
            formatFixed(data.rotation, 2) +
            '° ' +
            (data.direction === 'left' ? 'Left' : 'Right') +
            '</td>';
        }
        return;
      }
      var point = data && data.rows ? data.rows[key] : null;
      if (point === null || point === undefined) {
        row.innerHTML = '<td>' + label + '</td><td colspan="2" class="muted">Not detected</td>';
      } else {
        row.innerHTML =
          '<td>' + label + '</td><td>' + point.index + '</td><td data-m="' + point.altitude + '">' + formatFixed(point.altitude, 2) + '</td>';
      }
    });
  }

  window.renderInfo = function (info) {
    renderSummary(document.getElementById('jump-summary'), info && info.summary);
    renderVital(info && info.vital);
    renderStages(document.getElementById('stats-stages'), info && info.stages);
    renderSwoop(info && info.swoop);
  };
})();
