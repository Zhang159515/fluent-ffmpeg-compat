'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const page = read('docs/index.html');
// Run only the comparison function from the standalone example. No browser
// dependencies, pasted text or remote files are loaded by this test.
const core = page.match(/<script>([\s\S]*?)<\/script>/)[1];
const compare = vm.runInNewContext(core + '\ncompare');

test('the browser example uses the library filter expression', () => {
  const pattern = read('lib/capabilities.js').match(/var filterRegexp = (.*);/)[1];
  assert.ok(core.includes('const compat = ' + pattern + ';'));
});

test('the two six-line samples show different reasons for missed names', () => {
  const samples = [...page.matchAll(/<template id="s(\d+)">([^<]+)<\/template>/g)];
  assert.deepEqual(samples.map(([,id]) => id).sort(), ['7','9']);
  for (const [, id, rows] of samples) {
    const {oldNames, newNames, unknown} = compare(rows.replaceAll('&gt;', '>'));
    assert.deepEqual([...newNames].sort(), ['amix','concat','fps','overlay','scale','volume']);
    assert.deepEqual([...oldNames].sort(), id === '9' ? [] : ['fps','overlay','scale','volume']);
    assert.equal(unknown.length, 0);
  }
});

test('counts distinct names, skips headers and identifies unrecognized rows', () => {
  const rows = 'Filters:\r\n .. scale V->V Resize\r ... scale V->V Resize\n .. nope X->V Unknown';
  const {oldNames, newNames, unknown} = compare(rows);
  assert.deepEqual([...newNames], ['scale']);
  assert.deepEqual([...oldNames], ['scale']);
  assert.deepEqual([...unknown], [4]);
  assert.equal(compare('No filters here').newNames.size, 0);
});
