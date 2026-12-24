/*
 * Describes every control in the flight view for a first-time reader: buttons, tabs, checkboxes, radios,
 * selects and table columns get a native tooltip. Controls built later (wind rows, the Data table,
 * the polar tables) are covered on the next frame by a small observer, so nothing has to remember
 * to add its own tooltip.
 */
(function () {
  var byId = {
    'tabbtn-flight': 'Timeline: the flight in time, with altitude and speed traces and the jump and swoop points. Drag to zoom or measure, and set the exit and ground times on the chart.',
    'tabbtn-maps': 'Maps: satellite imagery with the GPS track coloured by flight stage. Fit the view to a stage, or pick what the track shows.',
    'tabbtn-swoop': 'Swoop: the eight swoop plots and the swoop analysis table. Pick a mode, then open any plot to read it full size.',
    'tabbtn-wind': 'Wind: set a wind correction, or fit the wind from the jumper circling. Choose how the wind is given, then Apply.',
    'tabbtn-polar': 'Aerodynamics: the glide polar of the canopy, sink rate against speed. Choose the range to fit, then read the fit.',
    'tabbtn-data': 'Data: the raw numbers behind the chart, one row per sample. Tick the columns to show; the event pills jump to a point.',
    'tabbtn-stats': 'Stats: the jump at a glance — exit time, recording duration, exit altitude, freefall and canopy times, plus the detected stages and swoop analysis tables.',
    'tabbtn-settings': 'Settings: show or hide jump and swoop points, and choose the units used everywhere. These apply to every tab.',
    'pill-zoom': 'Zoom mode: drag a range on the chart to zoom in, double-click to go back to the full flight.',
    'pill-measure': 'Measure mode: drag a range to read start, end, change, min, max and mean, plus the value under the cursor.',
    'pill-exit': 'Set exit: click the chart to move the zero of the time axis to that moment.',
    'pill-ground': 'Set ground: click the chart to set the ground level that heights are measured from.',
    'map-fit-all': 'Zoom the map to the flight, from takeoff to landing.',
    'map-fit-plane': 'Zoom the map to the aircraft ride, takeoff to exit.',
    'map-fit-jump': 'Zoom the map to the jump, from exit to landing.',
    'map-fit-freefall': 'Zoom the map to the freefall, from exit to canopy.',
    'map-fit-canopy': 'Zoom the map to the canopy, from canopy to landing.',
    'map-fit-swoop': 'Zoom the map to the swoop, from turn initiation to stop.',
    'map-stages': 'Colour the track by flight stage and show the jump points. The track itself is always drawn.',
    'map-swoop': 'Colour the swoop part of the track and show its points. Off by default.',
    'points-toggle': 'Show or hide the jump points: takeoff, exit, canopy and landing.',
    'swoop-points-toggle': 'Show or hide the swoop points on the chart, map and swoop plots.',
    'unit-height': 'Height unit used by every axis, table and tooltip.',
    'lock-timelines': 'Keep the Timeline zoom, the Map track highlight and the Wind and Aerodynamics altitude ranges in step.',
    'unit-speed': 'Speed unit used by every axis, table and tooltip.',
    'wind-toggle': 'Apply or remove the wind correction everywhere. Nothing changes until this is pressed.',
    'wind-select-plane': 'Fit the wind from the aircraft ride, takeoff to exit.',
    'wind-select-freefall': 'Fit the wind from the freefall phase only.',
    'wind-select-canopy': 'Fit the wind from the canopy phase only, where the jumper circles.',
    'wind-select-all': 'Fit the wind from the whole flight, takeoff to landing.',
    'wind-select-jump': 'Fit the wind from the jump, exit to landing.',
    'wind-select-swoop': 'Fit the wind from the swoop, turn initiation to landing.',
    'wind-add-layer': 'Add a wind layer at another altitude.',
    'polar-view-drag': 'Drag polar: sink rate against speed, the classic canopy polar.',
    'polar-view-speed': 'Speed polar: horizontal speed against vertical speed, seen from above.',
    'polar-stage-all': 'Fit the polar to the whole flight, takeoff to landing.',
    'polar-stage-plane': 'Fit the polar to the aircraft ride, takeoff to exit.',
    'polar-stage-jump': 'Fit the polar to the jump, exit to landing.',
    'polar-stage-freefall': 'Fit the polar to the freefall phase only.',
    'polar-stage-canopy': 'Fit the polar to the canopy phase only.',
    'polar-source-auto': 'Draw the curve fitted from the samples in the current range.',
    'polar-source-manual': 'Draw the curve from the three numbers below, adjusted by hand.',
    'polar-cd0': 'Minimum drag coefficient: the bottom of the polar curve.',
    'polar-maxld': 'Maximum glide ratio: sets how far the curve sits from the origin.',
    'polar-clmax': 'Maximum lift coefficient before the wing stalls: where the curve stops.',
    'polar-seed': 'Copy the fitted values into the manual fields so you can adjust them.',
    'polar-reset': 'Go back to the automatically fitted curve.',
    'polar-steady': 'Only use samples where the canopy was flying steadily, not turning hard or accelerating.',
  };

  var byValue = {
    none: 'No wind correction: show the values as recorded on the ground.',
    single: 'Uniform wind: one speed and direction, applied at every altitude.',
    layered: 'Wind by altitude: one value per 1,000 ft layer, fitted or entered by hand.',
    online: 'Online wind: use the wind stored with the flight, or fetch it from the archive.',
  };

  var rules = [
    ['.tab', 'Switch to this tab.'],
    ['.wind-chip', 'Turn the wind correction on or off for this tab.'],
    ['.swoop-expand', 'Expand this plot to fill the page. Escape closes it.'],
    ['#tab-swoop .mode-z', 'Zoom mode for the swoop plots: drag a range to zoom every plot.'],
    ['#tab-swoop .mode-m', 'Measure mode for the swoop plots: drag a range to read its statistics.'],
    ['#wind-fetch.wind-online', 'Use wind holograph: switch back to the local altitude and hodograph tools.'],
    ['#wind-fetch', 'Fetch the wind for this flight from the stored profile first and the online archive second, then switch to it.'],
    ['#data-columns input', 'Show or hide this column of the table.'],
    ['#data-pills button', 'Jump to this event row in the table.'],
    ['[data-remove-layer]', 'Remove this wind layer.'],
  ];

  var columns = {
    time: 'When the sample was recorded, in your local time.',
    event: 'The jump or swoop event detected at this sample, if any.',
    'Altitude (ft)': 'Altitude of this wind layer, in the height unit above.',
    'Speed (mph)': 'Wind speed applied at this layer.',
    'From (°)': 'Direction the wind blows from, in degrees true.',
    Event: 'The detected event: takeoff, exit, canopy, landing or a swoop point.',
    Point: 'The sample number in the recording.',
    Speed: 'Horizontal or total speed at the operating point.',
    Sink: 'How fast the canopy loses altitude.',
    Glide: 'Distance covered per metre of altitude lost.',
    Gain: 'Altitude gained per unit of time, where the sample allows it.',
  };

  function textFor(element) {
    if (element.id && byId[element.id]) return byId[element.id];
    if (element.name === 'wind-mode' && byValue[element.value]) return byValue[element.value];
    if (element.id) return '';
    return '';
  }

  function ruleFor(element) {
    for (var i = 0; i < rules.length; i++) {
      if (element.matches && element.matches(rules[i][0])) return rules[i][1];
    }
    return '';
  }

  function columnFor(element) {
    var label = (element.textContent || '').trim();
    if (columns[label]) return columns[label];
    if (element.closest && element.closest('#data-table')) return 'Column ' + label + ': the value of this measure at each sample.';
    if (element.closest && element.closest('#wind-layers')) return 'Column ' + label + ' of the wind layers.';
    return '';
  }

  function headingFor(element) {
    var cell = element.closest && element.closest('td');
    var table = element.closest && element.closest('table');
    if (!cell || !table) return '';
    var head = table.querySelector('thead tr');
    if (!head || !head.children[cell.cellIndex]) return '';
    return (head.children[cell.cellIndex].textContent || '').trim();
  }

  function fallbackFor(element) {
    var label =
      (element.textContent || '').trim() ||
      element.getAttribute('aria-label') ||
      (element.closest && element.closest('label') ? element.closest('label').textContent.trim() : '') ||
      headingFor(element) ||
      '';
    if (element.tagName === 'TH') return label ? 'Column ' + label + '.' : 'A table column.';
    if (element.type === 'checkbox') return label ? label + ': tick to turn this on.' : 'Tick to turn this on.';
    if (element.tagName === 'SELECT') return label || 'Choose an option.';
    if (element.tagName === 'INPUT' && /number|text/.test(element.type)) return label ? label + ': enter the value.' : 'Enter the value.';
    return label ? label : '';
  }

  function describe(element) {
    return (
      textFor(element) ||
      ruleFor(element) ||
      (element.tagName === 'TH' ? columnFor(element) : '') ||
      fallbackFor(element)
    );
  }

  var SELECTOR = 'button, input[type=checkbox], input[type=radio], input[type=number], input[type=text], select, th';

  function labelsOf(element) {
    var found = [];
    if (element.labels) {
      for (var i = 0; i < element.labels.length; i++) found.push(element.labels[i]);
    } else if (element.closest) {
      var wrapper = element.closest('label');
      if (wrapper) found.push(wrapper);
    }
    return found;
  }

  function applyNodeList(nodes) {
    for (var i = 0; i < nodes.length; i++) {
      var element = nodes[i];
      var text = describe(element);
      if (!text) continue;
      if (element.getAttribute('title') !== text) element.setAttribute('title', text);
      var labels = labelsOf(element);
      for (var l = 0; l < labels.length; l++) {
        if (labels[l].getAttribute('title') !== text) labels[l].setAttribute('title', text);
      }
    }
  }

  function applyWithin(root) {
    if (!root || root.nodeType !== 1) return;
    var nodes = [];
    if (root.matches && root.matches(SELECTOR)) nodes.push(root);
    if (root.querySelectorAll) {
      var inside = root.querySelectorAll(SELECTOR);
      for (var i = 0; i < inside.length; i++) nodes.push(inside[i]);
    }
    applyNodeList(nodes);
  }

  function apply(scope) {
    if (scope) {
      applyWithin(scope);
      return;
    }
    applyNodeList(document.querySelectorAll(SELECTOR));
  }

  var pendingRoots = [];

  function scheduleRoots(roots) {
    for (var i = 0; i < roots.length; i++) pendingRoots.push(roots[i]);
    if (window.__tooltipsPending) return;
    window.__tooltipsPending = true;
    window.requestAnimationFrame(function () {
      window.__tooltipsPending = false;
      var batch = pendingRoots;
      pendingRoots = [];
      for (var j = 0; j < batch.length; j++) applyWithin(batch[j]);
    });
  }

  new MutationObserver(function (mutations) {
    var roots = [];
    for (var i = 0; i < mutations.length; i++) {
      var added = mutations[i].addedNodes || [];
      for (var j = 0; j < added.length; j++) {
        var node = added[j];
        if (node.nodeType === 1) {
          var label = node.matches && node.matches(SELECTOR) ? null : node.closest && node.closest('label');
          roots.push(label || node);
        } else if (node.nodeType === 3 && mutations[i].target && mutations[i].target.nodeType === 1) {
          var parent = mutations[i].target;
          roots.push((parent.closest && parent.closest('label')) || parent);
        }
      }
    }
    if (roots.length > 0) scheduleRoots(roots);
  }).observe(document.body, { childList: true, subtree: true });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { apply(); });
  } else {
    apply();
  }
  window.__applyTooltips = apply;
})();
