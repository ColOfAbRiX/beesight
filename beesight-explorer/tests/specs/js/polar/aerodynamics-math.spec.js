import { expect, test } from '@playwright/test';
import { openFlightView, openTab } from '../../../support/flight-view.js';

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

function percentileOf(values, fraction) {
  const sorted = values.slice().sort((a, b) => a - b);
  const index = (sorted.length - 1) * fraction;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
}

test('Aerodynamics model, geometry, curve and operating points agree with closed-form physics', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'polar');
  await page.waitForFunction(() => typeof window.polarFit === 'object');

  const results = await page.evaluate(() => {
    const modelFit = window.polarFit;
    const altitude = 1500;
    const mass = 90;
    const area = 2;
    const rho = window.beesightUnits.airDensity(altitude);
    const calibration = { cd0: 0.72, maxLD: 4.2, clMax: 1.35 };
    const coeffs = { mass, area, rho, altitude };
    const model = modelFit.modelFromCalibration(calibration, coeffs);
    const bestGlideSpeed = modelFit.bestGlideSpeed(model);
    const minSinkSpeed = modelFit.minSinkSpeed(model);
    const background = modelFit.geometryAt(model, bestGlideSpeed);
    const minimumSink = modelFit.geometryAt(model, minSinkSpeed);
    const fastest = modelFit.geometryAt(model, 18);
    const sinkAtBest = modelFit.sinkAt(model, bestGlideSpeed);
    const curve = modelFit.curveFromCalibration(calibration, 1.5);
    const coeffFunctions = {
      cl: (speed) => (2 * mass * 9.80665) / (rho * area * speed * speed),
    };
    const described = modelFit.describe(model, coeffFunctions, bestGlideSpeed);

    const samples = [8, 10, 12, 14, 16, 18].map((v) => {
      const geometry = modelFit.geometryAt(model, v);
      const cl = coeffFunctions.cl(v);
      const cd = calibration.cd0 + model.k * cl * cl;
      return { v, vh: geometry.vh, vs: geometry.vs, cl, cd, altitude, x: v };
    });
    const operating = modelFit.operatingPoints(model, coeffFunctions, samples, null);
    const intoWind = modelFit.intoWindPoint(model, samples, { w: 0 });
    const percentiles = {
      median: modelFit.percentile([1, 2, 3, 4], 0.5),
      lower: modelFit.percentile([1, 2, 3, 4], 0),
      upper: modelFit.percentile([1, 2, 3, 4], 1),
    };
    const measured = modelFit.measuredCalibration([
      { cl: 0.5, cd: 1.2 },
      { cl: 0.7, cd: 0.72 },
      { cl: 0.9, cd: 0.9 },
      { cl: 1.1, cd: 1.1 },
      { cl: 1.3, cd: 1.4 },
      { cl: 80, cd: 2 },
    ]);
    return {
      rho,
      calibration,
      coeffs,
      model,
      bestGlideSpeed,
      minSinkSpeed,
      background,
      minimumSink,
      fastest,
      sinkAtBest,
      curve,
      described,
      operating,
      intoWind,
      percentiles,
      measured,
    };
  });

  const mass = 90;
  const area = 2;
  const gravity = 9.80665;
  const expectedRho = standardAirDensity(1500);
  expect(results.rho).toBeCloseTo(expectedRho, 12);
  const expectedK = 1 / (4 * results.calibration.cd0 * results.calibration.maxLD * results.calibration.maxLD);
  const scale = (2 * mass * gravity) / (expectedRho * area);
  const expectedA = results.calibration.cd0 / scale;
  const expectedB = expectedK * scale;

  expect(results.model.cd0).toBeCloseTo(results.calibration.cd0, 12);
  expect(results.model.k).toBeCloseTo(expectedK, 12);
  expect(results.model.maxLD).toBeCloseTo(results.calibration.maxLD, 12);
  expect(results.model.a).toBeCloseTo(expectedA, 12);
  expect(results.model.b).toBeCloseTo(expectedB, 12);
  expect(results.bestGlideSpeed).toBeCloseTo(Math.pow(expectedB / expectedA, 0.25), 10);
  expect(results.minSinkSpeed).toBeCloseTo(Math.pow(expectedB / (3 * expectedA), 0.25), 10);
  expect(results.background.vs / results.background.vh).toBeCloseTo(1 / results.calibration.maxLD, 10);
  expect(results.background.vh ** 2 + results.background.vs ** 2).toBeCloseTo(results.bestGlideSpeed ** 2, 10);
  expect(results.minimumSink.vh ** 2 + results.minimumSink.vs ** 2).toBeCloseTo(results.minSinkSpeed ** 2, 10);
  expect(results.sinkAtBest).toBeCloseTo(expectedA * results.bestGlideSpeed ** 3 + expectedB / results.bestGlideSpeed, 10);

  const m = 1 / results.calibration.maxLD;
  const expectedCurve = Array.from({ length: 61 }, (_, index) => {
    const cl = (1.5 * index) / 60;
    return [results.calibration.cd0 + ((m * m) / (4 * results.calibration.cd0)) * cl * cl, cl];
  });
  expect(results.curve.length).toBe(expectedCurve.length);
  for (let i = 0; i < expectedCurve.length; i += 1) {
    expect(results.curve[i][0]).toBeCloseTo(expectedCurve[i][0], 12);
    expect(results.curve[i][1]).toBeCloseTo(expectedCurve[i][1], 12);
  }

  const expectedCl = scale / (results.bestGlideSpeed * results.bestGlideSpeed);
  expect(results.described.cl).toBeCloseTo(expectedCl, 10);
  expect(results.described.cd).toBeCloseTo(results.calibration.cd0 + expectedK * expectedCl * expectedCl, 10);
  expect(results.described.cd).toBeCloseTo(results.described.cl * (results.described.vs / results.described.vh), 10);

  const bestGlidePoint = results.operating.find((point) => point.id === 'glide');
  const minSinkPoint = results.operating.find((point) => point.id === 'sink');
  const maxSpeedPoint = results.operating.find((point) => point.id === 'speed');
  expect(bestGlidePoint.vh / bestGlidePoint.vs).toBeCloseTo(results.calibration.maxLD, 10);
  expect(minSinkPoint.v).toBeCloseTo(results.minSinkSpeed, 10);
  expect(maxSpeedPoint.vh).toBeCloseTo(results.fastest.vh, 10);
  expect(maxSpeedPoint.vs).toBeCloseTo(results.fastest.vs, 10);
  expect(bestGlidePoint.gain).toBeCloseTo((1000 * bestGlidePoint.vh) / bestGlidePoint.vs, 10);
  expect(minSinkPoint.gain).toBeCloseTo(1000 / minSinkPoint.vs, 10);
  expect(results.intoWind.v).toBeGreaterThan(0);
  expect(results.intoWind.vh / results.intoWind.vs).toBeCloseTo(results.calibration.maxLD, 3);
  expect(results.intoWind.gain).toBeCloseTo(results.intoWind.ratio * 1000, 10);

  expect(results.percentiles.median).toBeCloseTo(2.5, 12);
  expect(results.percentiles.lower).toBe(1);
  expect(results.percentiles.upper).toBe(4);
  expect(results.measured).not.toBeNull();
  const measuredCl = [0.5, 0.7, 0.9, 1.1, 1.3];
  const measuredCd = [1.2, 0.72, 0.9, 1.1, 1.4];
  const measuredRatio = measuredCl.map((cl, index) => cl / measuredCd[index]);
  expect(results.measured.cd0).toBeCloseTo(percentileOf(measuredCd, 0.05), 12);
  expect(results.measured.maxLD).toBeCloseTo(percentileOf(measuredRatio, 0.95), 12);
  expect(results.measured.clMax).toBeCloseTo(percentileOf(measuredCl, 0.98), 12);
  expect(pageErrors).toEqual([]);
});

test('Aerodynamics applies wind correction and display units without changing physical results', async ({ page }) => {
  const pageErrors = await openFlightView(page);
  await openTab(page, 'polar');
  await page.waitForFunction(() => {
    const instance = window.echarts.getInstanceByDom(document.getElementById('polar-chart'));
    return !!instance;
  });
  const noWind = await page.evaluate(() => window.polarDebug());
  expect(noWind.wind).toBeNull();
  expect(noWind.reason).toBeNull();

  await openTab(page, 'wind');
  await page.locator('input[name="wind-mode"][value="single"]').check();
  await page.locator('#wind-single-speed').fill('10');
  await page.locator('#wind-single-from').fill('270');
  await page.locator('#wind-single-from').press('Tab');
  await page.locator('#wind-toggle').click();
  await expect.poll(() => page.evaluate(() => window.windValues().active)).toBe(true);

  await openTab(page, 'polar');
  await expect.poll(() => page.evaluate(() => !!window.polarDebug().wind)).toBe(true);
  const withWind = await page.evaluate(() => window.polarDebug());
  expect(withWind.wind).not.toBeNull();
  expect(Number.isFinite(withWind.wind.w)).toBe(true);
  expect(withWind.reason).toBeNull();
  expect(Number.isFinite(withWind.ld)).toBe(true);
  expect(withWind.ld).toBeGreaterThan(0);

  await openTab(page, 'settings');
  await page.locator('#unit-height').selectOption('m');
  await page.locator('#unit-speed').selectOption('km/h');
  await openTab(page, 'polar');
  const convertedUnits = await page.evaluate(() => window.polarDebug());
  expect(convertedUnits.ld).toBeCloseTo(withWind.ld, 9);
  expect(convertedUnits.cd0).toBeCloseTo(withWind.cd0, 9);
  expect(convertedUnits.k).toBeCloseTo(withWind.k, 9);
  expect(convertedUnits.count).toBe(withWind.count);
  expect(pageErrors).toEqual([]);
});
