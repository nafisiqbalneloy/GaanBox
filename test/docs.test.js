'use strict';

// Guards the documentation: every local image and file that a Markdown page
// points to must exist, so screenshots and guides do not silently break.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGES = ['README.md', 'CONTRIBUTING.md', 'SECURITY.md', 'docs/DEPLOYMENT.md'];
// Markdown [text](target) and ![alt](target), plus HTML src="..." / href="...".
const TARGET = /\]\(([^)\s]+)\)|\b(?:src|href)="([^"]+)"/g;

function localTargets(page) {
  const text = fs.readFileSync(path.join(ROOT, page), 'utf8');
  return [...text.matchAll(TARGET)]
    .map(m => (m[1] || m[2]).split('#')[0])
    .filter(t => t && !/^[a-z][a-z0-9+.-]*:/i.test(t));
}

test('local links and images in the docs point to files that exist', () => {
  for (const page of PAGES) {
    for (const target of localTargets(page)) {
      const file = path.join(ROOT, path.dirname(page), target);
      assert.ok(fs.existsSync(file), `${page} links to missing file ${target}`);
    }
  }
});

test('the README shows screenshots with alt text', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const images = readme.match(/<img [^>]*src="docs\/screenshots\/[^>]*>/g) || [];
  assert.ok(images.length >= 3, 'expected the README screenshots');
  for (const tag of images) assert.match(tag, /\balt="[^"]{20,}"/);
});
