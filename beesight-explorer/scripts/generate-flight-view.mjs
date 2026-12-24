import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const explorerDir = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(explorerDir, '..');
const providedPage = process.env.BEESIGHT_FLIGHT_VIEW;

if (providedPage) {
  if (!existsSync(providedPage)) {
    console.error(`BEESIGHT_FLIGHT_VIEW does not exist: ${providedPage}`);
    process.exit(1);
  }
  console.log(`Using existing flight view: ${providedPage}`);
  process.exit(0);
}

const sourceCsv = path.join(repoRoot, 'src', 'test', 'resources', 'trimmed_16-33-08.CSV');
const fixtureMetadata = path.join(explorerDir, 'tests', 'fixtures', 'trimmed_16-33-08.CSV.meta');
const generatedDir = path.join(explorerDir, '.generated');
const inputDir = path.join(generatedDir, 'input');
const outputDir = path.join(generatedDir, 'output');
const flightViewPage = path.join(generatedDir, 'flight-view.html');

rmSync(generatedDir, { recursive: true, force: true });
mkdirSync(inputDir, { recursive: true });
copyFileSync(sourceCsv, path.join(inputDir, path.basename(sourceCsv)));
copyFileSync(fixtureMetadata, path.join(inputDir, path.basename(fixtureMetadata)));

const command = `beesight/run -i ${inputDir} -o ${outputDir} analyse`;
const cleanEnvironment = { ...process.env };
delete cleanEnvironment.XDG_RUNTIME_DIR;
const result = spawnSync('sbt', ['--no-colors', command], {
  cwd: repoRoot,
  stdio: 'inherit',
  env: cleanEnvironment,
});
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

const generatedPage = path.join(outputDir, 'input', 'trimmed_16-33-08.html');
if (!existsSync(generatedPage)) {
  console.error(`Flight view was not generated at ${generatedPage}`);
  process.exit(1);
}
copyFileSync(generatedPage, flightViewPage);
console.log(`Generated flight view: ${flightViewPage}`);
