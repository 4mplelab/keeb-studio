import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {releases, appVersion} from '../src/lib/changelog.ts';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('the newest release note is the version in package.json', () => {
  assert.equal(releases[0].version, pkg.version);
  assert.equal(appVersion, `v${pkg.version}`);
});

test('release notes are newest first, with dates, and no empty groups', () => {
  const num = (v: string) => v.split('.').map(Number);
  for (let i = 0; i < releases.length; i++) {
    const r = releases[i];
    assert.match(r.version, /^\d+\.\d+\.\d+$/);
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(r.changes.length && r.changes.every(c => c.items.length), `v${r.version} has an empty group`);
    if (i) {
      const [a, b] = [num(releases[i - 1].version), num(r.version)];
      assert.ok(a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2]))), `v${r.version} is out of order`);
      assert.ok(releases[i - 1].date >= r.date);
    }
  }
});
