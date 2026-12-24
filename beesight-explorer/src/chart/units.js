/**
 * One place for the page-wide units, air model, number formatting and information-table unit sync.
 * Loaded before every tab module so Wind, Aerodynamics, Swoop, Scoring, Data and the Timeline share
 * the same conversions instead of carrying private copies.
 */
(function () {
  var GRAVITY = 9.80665;
  var SEA_LEVEL_PRESSURE = 101325;
  var LAPSE_RATE = 0.0065;
  var SEA_LEVEL_TEMPERATURE = 288.15;
  var MOLAR_MASS_DRY_AIR = 0.0289644;
  var GAS_CONSTANT = 8.31447;

  function units() {
    if (typeof window.chartValues === 'function') return window.chartValues();
    return { heightUnit: 'm', speedUnit: 'm/s', measurementSystem: 'metric', exit: 0, ground: 0 };
  }

  function heightFactor(unit) {
    var chosen = unit || units().heightUnit;
    return chosen === 'ft' ? 3.28084 : 1;
  }

  function speedFactor(unit) {
    var chosen = unit || units().speedUnit;
    if (chosen === 'km/h') return 3.6;
    if (chosen === 'mph') return 2.2369363;
    return 1;
  }

  /** ISA density at an altitude in metres. */
  function airDensity(altitude) {
    var exponent = (GRAVITY * MOLAR_MASS_DRY_AIR) / GAS_CONSTANT / LAPSE_RATE;
    var base = 1 - (LAPSE_RATE * altitude) / SEA_LEVEL_TEMPERATURE;
    var pressure = SEA_LEVEL_PRESSURE * Math.pow(Math.max(base, 0.01), exponent);
    var temperature = SEA_LEVEL_TEMPERATURE - LAPSE_RATE * altitude;
    return pressure / (GAS_CONSTANT / MOLAR_MASS_DRY_AIR) / temperature;
  }

  function pad2(value) {
    return value < 10 ? '0' + value : String(value);
  }

  function grouped(value) {
    return Math.round(value)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function axisNumber(value) {
    return isFinite(value) ? String(Number(value.toPrecision(3))) : '';
  }

  function sig4(value) {
    var number = Number(value);
    return isFinite(number) ? String(Number(number.toPrecision(4))) : '-';
  }

  /** Rewrites the altitudes of the info tables in the unit the flight data tab is using. */
  function syncTableUnits() {
    var values = units();
    if (!values) return;
    var factor = heightFactor(values.heightUnit);

    document.querySelectorAll('.unit-height-label').forEach(function (label) {
      label.textContent = values.heightUnit;
    });

    document.querySelectorAll('[data-m]').forEach(function (cell) {
      var metres = parseFloat(cell.dataset.m);
      if (isNaN(metres)) return;
      var digits = cell.dataset.mRound === '1' ? 0 : 2;
      var value = metres * factor;
      cell.textContent = value.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
    });
  }

  window.beesightUnits = {
    GRAVITY: GRAVITY,
    SEA_LEVEL_PRESSURE: SEA_LEVEL_PRESSURE,
    LAPSE_RATE: LAPSE_RATE,
    SEA_LEVEL_TEMPERATURE: SEA_LEVEL_TEMPERATURE,
    MOLAR_MASS_DRY_AIR: MOLAR_MASS_DRY_AIR,
    GAS_CONSTANT: GAS_CONSTANT,
    units: units,
    heightFactor: heightFactor,
    speedFactor: speedFactor,
    airDensity: airDensity,
    pad2: pad2,
    grouped: grouped,
    axisNumber: axisNumber,
    sig4: sig4,
    syncTableUnits: syncTableUnits,
  };
  window.syncTableUnits = syncTableUnits;

  //  Keep the info tables in step with the Settings height selector  //
  var height = document.getElementById('unit-height');
  if (height) {
    height.addEventListener('change', function () {
      setTimeout(syncTableUnits, 0);
    });
  }
  syncTableUnits();
})();
