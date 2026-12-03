'use strict';

// Static accessibility checks on the page markup.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const tags = [...html.matchAll(/<([a-z]+)\b([^>]*)>/g)].map(([, name, rest]) => ({
  name, attrs: Object.fromEntries([...rest.matchAll(/([a-z-]+)="([^"]*)"/g)].map(m => [m[1], m[2]])),
}));
const byId = id => tags.find(t => t.attrs.id === id);

test('every form control has an accessible name, not only a placeholder', () => {
  const labelled = new Set(tags.filter(t => t.name === 'label').map(t => t.attrs.for));
  const controls = tags.filter(t => ['input', 'select', 'textarea'].includes(t.name) && t.attrs.type !== 'file');
  assert.ok(controls.length > 0);
  for (const { attrs } of controls) {
    assert.ok(attrs['aria-label'] || labelled.has(attrs.id), `#${attrs.id} has no label`);
  }
});

test('tabs and tab panels point at each other', () => {
  const tabs = tags.filter(t => t.attrs.role === 'tab');
  assert.strictEqual(tabs.length, 2);
  for (const { attrs } of tabs) {
    const panel = byId(attrs['aria-controls']);
    assert.strictEqual(panel.attrs.role, 'tabpanel');
    assert.strictEqual(panel.attrs['aria-labelledby'], attrs.id);
  }
});
