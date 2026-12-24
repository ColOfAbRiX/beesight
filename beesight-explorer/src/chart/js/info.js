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

  function renderSummary(section, data) {
    if (!section || !data) return;
    section.innerHTML = '';
    var parts = data.parts || [];
    parts.forEach(function (part, index) {
      if (index > 0) section.appendChild(document.createTextNode(' · '));
      if (part.metres !== undefined && part.metres !== null) {
        var holder = document.createElement('span');
        holder.innerHTML = altitudeMarkup(part.metres);
        while (holder.firstChild) section.appendChild(holder.firstChild);
      } else if (part.text !== undefined && part.text !== null) {
        section.appendChild(document.createTextNode(part.text));
      }
    });
  }

  function renderVital(data) {
    if (!data) return;
    document.querySelectorAll('[data-vital]').forEach(function (cell) {
      var value = data[cell.getAttribute('data-vital')];
      cell.classList.remove('muted');
      if (value === null || value === undefined) {
        cell.classList.add('muted');
        cell.textContent = 'Not detected';
      } else if (typeof value === 'object' && value.metres !== undefined) {
        cell.innerHTML = altitudeMarkup(value.metres);
      } else {
        cell.textContent = String(value);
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
          row.innerHTML = '<td>' + label + '</td><td colspan="2">' + formatFixed(data.rotation, 2) + '° ' + data.direction + '</td>';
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
