import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const validator = fileURLToPath(new URL('../scripts/verify-android-badging.mjs', import.meta.url));
const good = "package: name='company.jussco.iminyocity' versionCode='1' versionName='1.0'\ntargetSdkVersion:'36'\n";
const cases = [
  ['recognizes the Android tool format', good, true],
  ['rejects the broken colon-based assumption', good.replace('name=', 'name:'), false],
  ['rejects another application', good.replace('iminyocity', 'wrong'), false],
  ['rejects a lower SDK', good.replace("'36'", "'35'"), false],
  ['rejects missing SDK', good.split('\n')[0], false],
  ['rejects ambiguous repeated package records', good + good, false],
];
for (const [name, fixture, pass] of cases) {
  test(name, (t) => {
    const directory = mkdtempSync(join(tmpdir(), 'city-badging-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const path = join(directory, 'badging.txt');
    writeFileSync(path, fixture);
    const result = spawnSync(process.execPath, [validator, path], { encoding: 'utf8' });
    assert.equal(result.status, pass ? 0 : 1, result.stderr);
  });
}
