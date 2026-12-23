import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const suiteDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(suiteDir, '..');
const providedPage = process.env.BEESIGHT_REPORT;

if (providedPage) {
  if (!existsSync(providedPage)) {
    console.error(`BEESIGHT_REPORT does not exist: ${providedPage}`);
    process.exit(1);
  }
  console.log(`Using existing report: ${providedPage}`);
  process.exit(0);
}

const sourceCsv = path.join(repoRoot, 'src', 'test', 'resources', 'trimmed_16-33-08.CSV');
const generatedDir = path.join(suiteDir, '.generated');
const inputDir = path.join(generatedDir, 'input');
const outputDir = path.join(generatedDir, 'output');
const reportPage = path.join(generatedDir, 'report.html');

rmSync(generatedDir, { recursive: true, force: true });
mkdirSync(inputDir, { recursive: true });
copyFileSync(sourceCsv, path.join(inputDir, path.basename(sourceCsv)));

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
  console.error(`Report page was not generated at ${generatedPage}`);
  process.exit(1);
}
copyFileSync(generatedPage, reportPage);
console.log(`Generated report: ${reportPage}`);
