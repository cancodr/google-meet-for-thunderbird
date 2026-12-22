const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const api = { ExtensionCommon: { ExtensionAPI: class {} } };
const file = 'calendar/api.js';
if (fs.existsSync(file)) vm.runInNewContext(fs.readFileSync(file, 'utf8'), api);

test('enable native editor integration', () => {
  assert.ok(require('../manifest.json').experiment_apis?.meetEditor);
});

test('only extract a canonical Meet URL, never account or tracking parameters', () => {
  const url = 'https://meet.google.com/abc-defg-hij';
  assert.equal(api.meetLink(url + '?authuser=1#x'), url);
  for (const other of ['http://meet.google.com/abc-defg-hij', url + '/more',
    'https://meet.google.com/new', 'https://other.invalid/?url=' + url]) {
    assert.equal(api.meetLink(other), null);
  }
});

test('preserve the venue and avoid duplicate links', () => {
  const url = 'https://meet.google.com/abc-defg-hij';
  assert.equal(api.withMeet('', url), url);
  assert.equal(api.withMeet('Room A', url), 'Room A — ' + url);
  assert.equal(api.withMeet('Room A — ' + url, url), 'Room A — ' + url);
});
