'use strict';

// Guards the offline app shell: every front-end module must be precached by the
// service worker, otherwise "My collection" breaks offline after an update.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const shellBlock = sw.match(/const SHELL = \[([\s\S]*?)\];/);
const shell = shellBlock ? [...shellBlock[1].matchAll(/'([^']+)'/g)].map(m => m[1]) : [];

test('service worker precaches every src/*.js module', () => {
  assert.ok(shell.length > 0, 'could not parse SHELL from sw.js');
  const modules = fs.readdirSync(path.join(root, 'src')).filter(f => f.endsWith('.js'));
  assert.ok(modules.length > 0);
  for (const file of modules) {
    assert.ok(shell.includes(`/src/${file}`), `/src/${file} is missing from the SHELL in sw.js`);
  }
});

test('every precached file exists on disk', () => {
  for (const url of shell) {
    if (url === '/') continue;
    assert.ok(fs.existsSync(path.join(root, url)), `${url} is in the SHELL but not on disk`);
  }
});

test('every src module imported by another module is precached', () => {
  for (const file of fs.readdirSync(path.join(root, 'src')).filter(f => f.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(root, 'src', file), 'utf8');
    for (const [, spec] of code.matchAll(/from\s+'\.\/([\w-]+\.js)'/g)) {
      assert.ok(shell.includes(`/src/${spec}`), `src/${file} imports ${spec}, which is not precached`);
    }
  }
});
