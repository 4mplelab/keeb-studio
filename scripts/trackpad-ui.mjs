#!/usr/bin/env node
// Builds the trackpad settings UI (submodule vendor/iqs9151-settings, the IQS9151 module's own web UI) into
// public/trackpad, where the app shows it in an iframe on the keyboard's connection (?embed=parent).
// The UI is not copied or rewritten here: changes go to that repository, and this only builds it.
import {execSync} from 'node:child_process';
import {existsSync, rmSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const web = join(root, 'vendor/iqs9151-settings/web');
const out = join(root, 'public/trackpad');
if (!existsSync(join(web, 'package.json'))) {
  console.error('vendor/iqs9151-settings がありません。git submodule update --init を実行してください。');
  process.exit(1);
}
const run = (cmd) => execSync(cmd, {cwd: web, stdio: 'inherit'});
// Install when missing, or when the UI's dependencies changed since (its lock file is newer than the install).
const installed = join(web, 'node_modules/.package-lock.json');
if (!existsSync(installed) || statSync(join(web, 'package-lock.json')).mtimeMs > statSync(installed).mtimeMs) run('npm ci');
rmSync(out, {recursive: true, force: true});
// The UI's own build (generate the protobuf types, type check, bundle), with relative paths and our output folder.
run(`npm run build -- --base ./ --outDir ${JSON.stringify(out)} --emptyOutDir`);
console.log(`trackpad settings UI → ${out}`);
