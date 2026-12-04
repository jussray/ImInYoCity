import { readFileSync } from 'node:fs';

const [file] = process.argv.slice(2);
if (!file) throw new Error('Pass aapt dump badging output as a file');
const lines = readFileSync(file, 'utf8').split(/\r?\n/);
const packages = lines.filter((line) => line.startsWith('package:'));
const targets = lines.filter((line) => line.startsWith('targetSdkVersion:'));
const actualId = packages.length === 1 ? /^package: name='([^']+)'(?: |$)/.exec(packages[0])?.[1] : undefined;
const actualSdk = targets.length === 1 ? /^targetSdkVersion:'(\d+)'$/.exec(targets[0])?.[1] : undefined;
if (actualId !== 'company.jussco.iminyocity' || actualSdk !== '36') {
  throw new Error(`Native APK identity mismatch: package=${actualId ?? 'missing or malformed'}, target API=${actualSdk ?? 'missing or malformed'}`);
}
console.log(`Verified APK: ${actualId}, target API ${actualSdk}`);
