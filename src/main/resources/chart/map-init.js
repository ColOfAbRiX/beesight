/**
 * Builds the flight map on first use: satellite imagery, the track split into the flight stages, the swoop path and
 * the event pins. The track is always drawn; the toggles only add the stage colours and the pins.
 */
function initTrackMap(payload) {
  var TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  var LABEL_URL =
    'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}';
  var ATTRIBUTION = 'Imagery &copy; Esri, Maxar, Earthstar Geographics | Labels &copy; Esri';

  var host = L.map('map', { zoomControl: true, preferCanvas: true, updateWhenIdle: true });
  var mapEl = document.getElementById('map');

  function fitMapHeight() {
    mapEl.style.height = Math.max(320, window.innerHeight - mapEl.getBoundingClientRect().top - 6) + 'px';
  }

  fitMapHeight();
  window.addEventListener('resize', function () {
    if (mapEl.offsetParent === null) return;
    fitMapHeight();
    host.invalidateSize();
  });
  var colourGroup = L.layerGroup();
  var pinGroup = L.layerGroup();
  var state = { stages: true, swoop: false, from: -1, to: -1 };
  window.__mapState = state;
  var pins = [];

  var imagery = L.tileLayer(TILE_URL, { maxZoom: 19, attribution: ATTRIBUTION });
  var labels = L.tileLayer(LABEL_URL, { maxZoom: 19, opacity: 0.7, attribution: ATTRIBUTION });
  imagery.on('tileerror', function () {
    document.getElementById('map-notice').textContent = 'Satellite tiles unavailable (offline).';
  });
  imagery.addTo(host);
  labels.addTo(host);

  var baseLine = L.polyline(payload.track, { color: '#37474f', weight: 3, opacity: 0.85 }).addTo(host);

  function paintBase() {
    var plain = !state.stages && !state.swoop;
    baseLine.setStyle({ color: plain ? '#c8c8c8' : '#37474f', opacity: plain ? 0.95 : 0.85 });
  }
  colourGroup.addTo(host);
  pinGroup.addTo(host);

  function slice(from, to) {
    return payload.track.slice(from, to + 1);
  }

  function segmentLine(segment, from, to, opacity) {
    var start = Math.max(segment.a, from);
    var end = Math.min(segment.b, to);
    if (end <= start) return null;
    return L.polyline(slice(start, end), { color: segment.c, weight: 5, opacity: opacity });
  }

  function activeSegments() {
    var segments = [];
    if (state.stages) segments = segments.concat(payload.segments || []);
    if (state.swoop) segments = segments.concat(payload.swoop || []);
    return segments;
  }

  function renderColours() {
    colourGroup.clearLayers();
    paintBase();
    var windowed = state.from >= 0;
    activeSegments().forEach(function (segment) {
      var faded = segmentLine(segment, 0, payload.track.length - 1, windowed ? 0.22 : 0.95);
      if (faded !== null) faded.addTo(colourGroup);
      if (windowed) {
        var focused = segmentLine(segment, state.from, state.to, 1);
        if (focused !== null) focused.addTo(colourGroup);
      }
    });
  }

  function settingChecked(id, fallback) {
    var toggle = document.getElementById(id);
    return toggle ? toggle.checked : fallback;
  }

  function renderPins() {
    pinGroup.clearLayers();
    var windowed = state.from >= 0;
    var jumpOn = settingChecked('points-toggle', true);
    var swoopOn = settingChecked('swoop-points-toggle', true);
    pins.forEach(function (pin) {
      var groups = pin.data.g || [];
      var shown = (jumpOn && groups.indexOf('jump') >= 0) || (swoopOn && groups.indexOf('swoop') >= 0);
      if (!shown) return;
      var inside = !windowed || (pin.data.i >= state.from && pin.data.i <= state.to);
      L.circleMarker(payload.track[pin.data.i], {
        radius: inside ? 5 : 4,
        color: '#fff',
        weight: 2,
        fillColor: pin.data.c,
        fillOpacity: inside ? 1 : 0.3,
        opacity: inside ? 1 : 0.3,
      })
        .bindTooltip(pin.data.n, { direction: 'bottom', className: 'pin-label', offset: [0, 4] })
        .addTo(pinGroup);
    });
  }

  (payload.events || []).forEach(function (event) {
    pins.push({ data: event });
  });

  renderColours();
  renderPins();

  var bounds = L.latLngBounds(payload.track);
  var flightSpan = payload.flight && payload.flight[1] > payload.flight[0] ? payload.flight : [0, payload.track.length - 1];
  host.fitBounds(L.latLngBounds(slice(flightSpan[0], flightSpan[1])), { padding: [24, 24], maxZoom: 17 });

  function fitRange(from, to) {
    var points = slice(from, to);
    if (points.length < 2) return;
    host.fitBounds(L.latLngBounds(points), { padding: [24, 24], maxZoom: 17 });
  }

  function mapVisible() {
    return document.getElementById('tab-maps').classList.contains('active');
  }

  window.refitMapWindow = function () {
    if (state.from >= 0) fitRange(state.from, state.to);
    else fitFlight();
  };

  function swoopRange() {
    if (payload.swoopArea) return payload.swoopArea;
    var spans = payload.swoop || [];
    if (spans.length > 0) return [spans[0].a, spans[spans.length - 1].b];
    var last = payload.segments && payload.segments.length > 0 ? payload.segments[payload.segments.length - 1] : null;
    return last ? [last.a, last.b] : [0, payload.track.length - 1];
  }

  document.getElementById('map-fit-all').addEventListener('click', function () {
    host.fitBounds(bounds, { padding: [24, 24], maxZoom: 17 });
  });

  document.getElementById('map-fit-swoop').addEventListener('click', function () {
    var range = swoopRange();
    fitRange(range[0], range[1]);
  });

  function eventIndex(name) {
    var pin = (payload.events || []).filter(function (event) {
      return event.n === name;
    })[0];
    return pin ? pin.i : -1;
  }

  function fitEvents(fromName, toName) {
    var from = eventIndex(fromName);
    var to = eventIndex(toName);
    if (from < 0 || to < 0 || to <= from) return false;
    fitRange(from, to);
    return true;
  }

  document.getElementById('map-fit-jump').addEventListener('click', function () {
    var span = payload.flight;
    if (span && span[1] > span[0]) fitRange(span[0], span[1]);
    else if (!fitEvents('Exit', 'Landing')) host.fitBounds(bounds, { padding: [24, 24], maxZoom: 17 });
  });

  document.getElementById('map-fit-freefall').addEventListener('click', function () {
    if (!fitEvents('Exit', 'Canopy')) host.fitBounds(bounds, { padding: [24, 24], maxZoom: 17 });
  });

  document.getElementById('map-fit-canopy').addEventListener('click', function () {
    if (!fitEvents('Canopy', 'Landing')) host.fitBounds(bounds, { padding: [24, 24], maxZoom: 17 });
  });

  document.getElementById('map-stages').addEventListener('change', function (e) {
    state.stages = e.target.checked;
    renderColours();
    renderPins();
  });

  document.getElementById('map-swoop').addEventListener('change', function (e) {
    state.swoop = e.target.checked;
    renderColours();
    renderPins();
  });

  ['points-toggle', 'swoop-points-toggle'].forEach(function (id) {
    var toggle = document.getElementById(id);
    if (toggle) toggle.addEventListener('change', renderPins);
  });

  function fitFlight() {
    host.fitBounds(L.latLngBounds(slice(flightSpan[0], flightSpan[1])), { padding: [24, 24], maxZoom: 17 });
  }

  window.applyMapWindow = function (from, to) {
    if (from < 0 || to <= from) {
      state.from = -1;
      state.to = -1;
      renderColours();
      renderPins();
      if (mapVisible()) fitFlight();
      return;
    }
    state.from = from;
    state.to = to;
    renderColours();
    renderPins();
    if (mapVisible()) fitRange(from, to);
  };

  return host;
}

/**
 * Snapshot of what the map is currently drawing, used by the end to end checks.
 */
window.mapValues = function () {
  var host = window.trackMap;
  if (!host) return null;
  var lines = [];
  var pins = 0;
  host.eachLayer(function (layer) {
    if (layer instanceof L.Polyline && !(layer instanceof L.Polygon)) {
      lines.push({ color: layer.options.color, points: layer.getLatLngs().length, weight: layer.options.weight, opacity: layer.options.opacity });
    } else if (layer instanceof L.CircleMarker) {
      pins += 1;
    }
  });
  var tiles = document.querySelectorAll('#map img.leaflet-tile-loaded').length;
  return { lines: lines, pins: pins, tiles: tiles, zoom: host.getZoom(), window: window.__mapState, loaded: true };
};

window.showTrackMap = function () {
  if (window.mapGz === null || window.mapGz === undefined) return;
  var node = document.getElementById('map');
  if (node === null) return;

  if (window.trackMap) {
    window.trackMap.invalidateSize();
    if (typeof window.refitMapWindow === 'function') window.refitMapWindow();
    return;
  }

  var bytes = Uint8Array.from(atob(window.mapGz), function (c) { return c.charCodeAt(0); });
  var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));

  new Response(stream)
    .text()
    .then(function (text) {
      window.trackMap = initTrackMap(JSON.parse(text));
      if (typeof window.syncMapWindow === 'function') window.syncMapWindow();
      return null;
    })
    .catch(function (error) {
      node.textContent = 'Failed to load map data: ' + error;
    });
};
