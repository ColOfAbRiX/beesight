import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

const SERIES = {
  altitude: 'Altitude (m)',
  horizontal: 'Horizontal speed (m/s)',
  total: 'Total speed (m/s)',
  vertical: 'Vertical speed (m/s)',
  course: 'Course (deg)',
  courseRate: 'Course rate (deg/s)',
  glide: 'Glide ratio',
  lift: 'Lift coefficient',
  drag: 'Drag coefficient',
  dive: 'Dive angle (deg)',
  diveRate: 'Dive rate (deg/s)',
  turn: 'Turn rate (deg/s)',
  accH: 'Acceleration H (m/s²)',
  accV: 'Acceleration V (m/s²)',
  energy: 'Total energy (J/kg)',
};

function expectValueCloseTo(actual, expected, tolerance, label) {
  const difference = Math.abs(actual - expected);
  const scale = Math.max(1, Math.abs(expected));
  expect(difference / scale, `${label}: actual ${actual}, expected ${expected}`).toBeLessThanOrEqual(tolerance);
}

function expectAngleCloseTo(actual, expected, tolerance, label) {
  const difference = Math.abs(actual - expected) % 360;
  const angular = Math.min(difference, 360 - difference);
  expect(angular, `${label}: actual ${actual}, expected ${expected}`).toBeLessThanOrEqual(tolerance);
}

function signedAngleDifference(delta) {
  if (Math.abs(Math.abs(delta) - 180) < 1e-9) return Math.sign(delta) * 180;
  if (delta > 180) return delta - 360;
  if (delta < -180) return delta + 360;
  return delta;
}

function unwrapAngles(angles) {
  const out = new Array(angles.length);
  out[0] = angles[0];
  for (let i = 1; i < angles.length; i += 1) out[i] = out[i - 1] + signedAngleDifference(angles[i] - angles[i - 1]);
  return out;
}

function centredSlopes(values, xs, half) {
  const out = new Array(values.length);
  for (let i = 0; i < values.length; i += 1) {
    const low = Math.max(0, i - half);
    const high = Math.min(values.length - 1, i + half);
    const count = high - low + 1;
    if (count < 2) {
      out[i] = 0;
      continue;
    }
    let sumT = 0;
    let sumY = 0;
    for (let k = low; k <= high; k += 1) {
      sumT += xs[k];
      sumY += values[k];
    }
    const meanT = sumT / count;
    const meanY = sumY / count;
    let numerator = 0;
    let denominator = 0;
    for (let j = low; j <= high; j += 1) {
      numerator += (xs[j] - meanT) * (values[j] - meanY);
      denominator += (xs[j] - meanT) * (xs[j] - meanT);
    }
    out[i] = denominator === 0 ? 0 : numerator / denominator;
  }
  return out;
}

function turnRateSeries(courses, xs) {
  const out = new Array(courses.length);
  out[0] = 0;
  for (let i = 1; i < courses.length; i += 1) {
    const dt = xs[i] - xs[i - 1];
    out[i] = dt <= 0 ? 0 : signedAngleDifference(courses[i] - courses[i - 1]) / dt;
  }
  return out;
}

function standardAirDensity(altitude) {
  const gravity = 9.80665;
  const gasConstant = 8.31447;
  const molarMass = 0.0289644;
  const lapseRate = 0.0065;
  const seaLevelTemperature = 288.15;
  const seaLevelPressure = 101325;
  const exponent = (gravity * molarMass) / gasConstant / lapseRate;
  const pressure = seaLevelPressure * Math.pow(Math.max(1 - (lapseRate * altitude) / seaLevelTemperature, 0.01), exponent);
  const temperature = seaLevelTemperature - lapseRate * altitude;
  return pressure / (gasConstant / molarMass) / temperature;
}

function independentCorrections(ground, xs, wind, airInfo) {
  const n = ground.altitude.length;
  const airNorth = new Array(n);
  const airEast = new Array(n);
  const airDown = new Array(n);
  const horizontal = new Array(n);
  const total = new Array(n);
  const course = new Array(n);
  const glide = new Array(n);
  const dive = new Array(n);
  const energy = new Array(n);

  for (let i = 0; i < n; i += 1) {
    const radians = (ground.course[i] * Math.PI) / 180;
    const groundNorth = ground.horizontal[i] * Math.cos(radians);
    const groundEast = ground.horizontal[i] * Math.sin(radians);
    airNorth[i] = groundNorth - wind.north;
    airEast[i] = groundEast - wind.east;
    airDown[i] = ground.vertical[i];
    horizontal[i] = Math.sqrt(airNorth[i] * airNorth[i] + airEast[i] * airEast[i]);
    total[i] = Math.sqrt(horizontal[i] * horizontal[i] + airDown[i] * airDown[i]);
    const degrees = (Math.atan2(airEast[i], airNorth[i]) * 180) / Math.PI;
    course[i] = ((degrees % 360) + 360) % 360;
    glide[i] = ground.vertical[i] === 0 ? 0 : horizontal[i] / ground.vertical[i];
    dive[i] = (Math.atan2(airDown[i], horizontal[i]) * 180) / Math.PI;
    energy[i] = (total[i] * total[i]) / 2 + 9.80665 * ground.altitude[i];
  }

  const half = airInfo.slopeHalfWindow;
  const accN = centredSlopes(airNorth, xs, half);
  const accE = centredSlopes(airEast, xs, half);
  const accD = centredSlopes(airDown, xs, half);
  const accH = new Array(n);
  const accV = new Array(n);
  for (let i = 0; i < n; i += 1) {
    accH[i] = Math.sqrt(accN[i] * accN[i] + accE[i] * accE[i]);
    accV[i] = accD[i];
  }

  const courseRate = centredSlopes(unwrapAngles(course), xs, half);
  const diveRate = centredSlopes(dive, xs, half);
  const turn = turnRateSeries(course, xs);

  let lift = null;
  let drag = null;
  if (airInfo.mass > 0 && airInfo.area > 0) {
    lift = new Array(n);
    drag = new Array(n);
    for (let i = 0; i < n; i += 1) {
      const vn = airNorth[i];
      const ve = airEast[i];
      const vd = airDown[i];
      const speed = total[i];
      if (speed === 0) {
        lift[i] = 0;
        drag[i] = 0;
        continue;
      }
      const aeroN = accN[i];
      const aeroE = accE[i];
      const aeroD = accD[i] - 9.80665;
      const along = (aeroN * vn + aeroE * ve + aeroD * vd) / speed;
      const dragN = (vn * along) / speed;
      const dragE = (ve * along) / speed;
      const dragD = (vd * along) / speed;
      const liftN = aeroN - dragN;
      const liftE = aeroE - dragE;
      const liftD = aeroD - dragD;
      const dynamicPressure = (standardAirDensity(ground.altitude[i]) * speed * speed) / 2;
      if (dynamicPressure === 0) {
        lift[i] = 0;
        drag[i] = 0;
        continue;
      }
      lift[i] = (airInfo.mass * Math.sqrt(liftN * liftN + liftE * liftE + liftD * liftD)) / dynamicPressure / airInfo.area;
      drag[i] = (airInfo.mass * Math.sqrt(dragN * dragN + dragE * dragE + dragD * dragD)) / dynamicPressure / airInfo.area;
    }
  }

  return { horizontal, total, course, courseRate, glide, dive, diveRate, turn, accH, accV, energy, lift, drag };
}

async function readTrackSeries(page) {
  return page.evaluate((seriesNames) => {
    const series = window.chartSeries();
    const result = {};
    for (const [key, name] of Object.entries(seriesNames)) {
      const item = series.find((candidate) => candidate.name === name);
      result[key] = item ? item.data.filter(Array.isArray).map((pair) => pair[1]) : null;
    }
    const altitudeSeries = series.find((candidate) => candidate.name === seriesNames.altitude);
    result.xs = altitudeSeries ? altitudeSeries.data.filter(Array.isArray).map((pair) => pair[0]) : [];
    return result;
  }, SERIES);
}

async function applyUniformWind(page, speed, from) {
  await openTab(page, 'wind');
  await page.locator('input[name="wind-mode"][value="single"]').check();
  await page.locator('#wind-single-speed').fill(String(speed));
  await page.locator('#wind-single-from').fill(String(from));
  await page.locator('#wind-single-from').press('Tab');
  await page.locator('#wind-toggle').click();
  await expect.poll(() => page.evaluate(() => window.windValues().active)).toBe(true);
}

test('Wind correction reproduces independent air-vector, slope and coefficient formulas', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'settings');
  await page.locator('#unit-speed').selectOption('m/s');

  const ground = await readTrackSeries(page);
  const airInfo = await page.evaluate(() => ({
    mass: typeof airData !== 'undefined' && airData ? airData.jumperMass : undefined,
    area: typeof airData !== 'undefined' && airData ? airData.planformArea : undefined,
    slopeHalfWindow: typeof airData !== 'undefined' && airData && isFinite(airData.slopeHalfWindow) ? airData.slopeHalfWindow : 4,
  }));

  await applyUniformWind(page, 10, 270);
  const windState = await page.evaluate(() => window.windValues());
  expectValueCloseTo(windState.single.speed, 10, 1e-9, 'uniform wind speed in m/s');
  expectValueCloseTo(windState.single.from, 270, 1e-9, 'uniform wind from');

  const corrected = await readTrackSeries(page);
  const toRadians = ((270 + 180) * Math.PI) / 180;
  const wind = { north: 10 * Math.cos(toRadians), east: 10 * Math.sin(toRadians) };
  const expected = independentCorrections(ground, ground.xs, wind, {
    mass: airInfo.mass,
    area: airInfo.area,
    slopeHalfWindow: airInfo.slopeHalfWindow,
  });

  for (const key of ['horizontal', 'total', 'courseRate', 'glide', 'dive', 'diveRate', 'turn', 'accH', 'accV', 'energy']) {
    let maximumError = 0;
    for (let i = 0; i < expected[key].length; i += 1) {
      const ratio = Math.abs(corrected[key][i] - expected[key][i]) / Math.max(1, Math.abs(expected[key][i]));
      if (ratio > maximumError) maximumError = ratio;
    }
    expect(maximumError, `${key} maximum relative error`).toBeLessThanOrEqual(1e-6);
  }
  let maximumCourseError = 0;
  for (let i = 0; i < expected.course.length; i += 1) {
    const raw = Math.abs(corrected.course[i] - expected.course[i]) % 360;
    const angular = Math.min(raw, 360 - raw);
    if (angular > maximumCourseError) maximumCourseError = angular;
  }
  expect(maximumCourseError, 'course maximum angular error').toBeLessThanOrEqual(1e-6);

  if (expected.lift) {
    for (const key of ['lift', 'drag']) {
      let maximumError = 0;
      for (let i = 0; i < expected[key].length; i += 1) {
        const ratio = Math.abs(corrected[key][i] - expected[key][i]) / Math.max(1, Math.abs(expected[key][i]));
        if (ratio > maximumError) maximumError = ratio;
      }
      expect(maximumError, `${key} maximum relative error`).toBeLessThanOrEqual(1e-6);
    }
  } else {
    expect(corrected.lift).toEqual(ground.lift);
    expect(corrected.drag).toEqual(ground.drag);
  }

  await page.locator('#wind-toggle').click();
  await expect.poll(() => page.evaluate(() => window.windValues().active)).toBe(false);
  const restored = await readTrackSeries(page);
  for (const key of Object.keys(SERIES)) {
    expect(restored[key], `${key} restored exactly after removing wind`).toEqual(ground[key]);
  }

  await applyUniformWind(page, 10, 270);
  const beforeUnits = await readTrackSeries(page);
  await openTab(page, 'settings');
  await page.locator('#unit-height').selectOption('m');
  await page.locator('#unit-speed').selectOption('km/h');
  const afterUnits = await readTrackSeries(page);
  for (const key of Object.keys(SERIES)) {
    let maximumError = 0;
    for (let i = 0; i < beforeUnits[key].length; i += 1) {
      const scale = Math.max(1, Math.abs(beforeUnits[key][i]));
      maximumError = Math.max(maximumError, Math.abs(afterUnits[key][i] - beforeUnits[key][i]) / scale);
    }
    expect(maximumError, `${key} unchanged by display unit switch`).toBeLessThanOrEqual(1e-9);
  }
  expect(pageErrors).toEqual([]);
});

test('Wind interpolation, vector mean, circle fit and altitude-linear model recover synthetic values', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await page.waitForFunction(() => typeof window.windModelTest === 'function' && typeof window.windMath === 'object');

  const results = await page.evaluate(() => {
    const table = [
      { altitude: 0, speed: 10, from: 270 },
      { altitude: 1000, speed: 20, from: 270 },
    ];
    const wrapTable = [
      { altitude: 0, speed: 10, from: 350 },
      { altitude: 1000, speed: 10, from: 10 },
    ];
    const interpolation = {
      middle: window.windMath.windVectorAt(500, table),
      below: window.windMath.windVectorAt(-200, table),
      above: window.windMath.windVectorAt(4000, table),
      wrapped: window.windMath.windVectorAt(500, wrapTable),
      opposingMean: window.windMath.meanWind([
        { speed: 10, from: 90 },
        { speed: 10, from: 270 },
      ]),
      alignedMean: window.windMath.meanWind([
        { speed: 10, from: 270 },
        { speed: 20, from: 270 },
      ]),
    };

    const pointsAroundCircle = [];
    for (let angle = 0; angle < 360; angle += 10) {
      const radians = (angle * Math.PI) / 180;
      pointsAroundCircle.push({ e: 3 + 8 * Math.cos(radians), n: -2 + 8 * Math.sin(radians) });
    }
    const circleFit = window.windToolFitPoints(pointsAroundCircle);

    const shearPoints = [];
    for (const altitude of [800, 1200, 1600, 2000, 2400, 2800]) {
      const centreEast = 2 + 3 * (altitude / 1000);
      const centreNorth = 1 - 4 * (altitude / 1000);
      for (let angle = 0; angle < 360; angle += 30) {
        const radians = (angle * Math.PI) / 180;
        shearPoints.push({
          e: centreEast + 9 * Math.cos(radians),
          n: centreNorth + 9 * Math.sin(radians),
          alt: altitude,
        });
      }
    }
    const shearFit = window.windModelTest(shearPoints, true);
    const narrowPoints = [];
    for (let angle = 0; angle < 360; angle += 30) {
      const radians = (angle * Math.PI) / 180;
      narrowPoints.push({ e: 5 + 9 * Math.cos(radians), n: 9 * Math.sin(radians), alt: 1000 });
    }
    const narrowFit = window.windModelTest(narrowPoints, true);
    const straightPoints = [1, 2, 3, 4, 5].map((east) => ({ e: east, n: 0, alt: 1000 }));
    const straightFit = window.windModelTest(straightPoints, true);
    return { interpolation, circleFit, shearFit, narrowFit, straightFit };
  });

  expectValueCloseTo(results.interpolation.middle.north, 0, 1e-12, 'interpolated north at midpoint');
  expectValueCloseTo(results.interpolation.middle.east, 15, 1e-12, 'interpolated east at midpoint');
  expectValueCloseTo(results.interpolation.below.east, 10, 1e-12, 'wind below lowest level clamps');
  expectValueCloseTo(results.interpolation.above.east, 20, 1e-12, 'wind above highest level clamps');
  expectValueCloseTo(results.interpolation.wrapped.north, -10, 1e-12, 'wrapped midpoint north');
  expectValueCloseTo(results.interpolation.wrapped.east, 0, 1e-12, 'wrapped midpoint east');
  expect(results.interpolation.opposingMean.speed).toBeLessThan(1e-12);
  expectValueCloseTo(results.interpolation.alignedMean.speed, 15, 1e-12, 'vector mean speed');
  expectAngleCloseTo(results.interpolation.alignedMean.from, 270, 1e-9, 'vector mean direction');

  const expectedFrom = ((((Math.atan2(-3, 2) * 180) / Math.PI) % 360) + 360) % 360;
  expectValueCloseTo(results.circleFit.speed, Math.sqrt(13), 1e-9, 'circle fit wind speed');
  expectAngleCloseTo(results.circleFit.from, expectedFrom, 1e-6, 'circle fit wind direction');
  expectValueCloseTo(results.circleFit.radius, 8, 1e-9, 'circle fit radius');
  expect(results.circleFit.count).toBe(36);

  const meanAltitude = 1800;
  const meanEast = 2 + 3 * (meanAltitude / 1000);
  const meanNorth = 1 - 4 * (meanAltitude / 1000);
  const expectedShearFrom = ((((Math.atan2(-meanEast, -meanNorth) * 180) / Math.PI) % 360) + 360) % 360;
  expectValueCloseTo(results.shearFit.speed, Math.sqrt(meanEast * meanEast + meanNorth * meanNorth), 1e-6, 'shear model speed');
  expectAngleCloseTo(results.shearFit.from, expectedShearFrom, 1e-5, 'shear model direction');
  expectValueCloseTo(results.shearFit.shear, 5, 1e-6, 'shear magnitude');
  expectValueCloseTo(results.shearFit.radius, 9, 1e-6, 'shear model radius');
  expect(results.shearFit.fellBack).toBe(false);

  expectValueCloseTo(results.narrowFit.speed, 5, 1e-6, 'narrow band falls back to uniform speed');
  expectValueCloseTo(results.narrowFit.from, 270, 1e-5, 'narrow band falls back to uniform direction');
  expect(results.narrowFit.fellBack).toBe(true);
  expect(results.narrowFit.shear).toBe(0);
  expect(results.straightFit).toBeNull();
  expect(pageErrors).toEqual([]);
});
