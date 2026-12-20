'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { join } = require('node:path');
const { spawnSync, execFileSync } = require('node:child_process');
const { promisify } = require('node:util');
const ffmpeg = require('..');

const missing = join(__dirname, 'no-such-ffmpeg');
function doctor(...args) {
  const p = spawnSync(process.execPath, [join(__dirname, '../bin/ffmpeg-compat.js'), '--json', ...args],
    {encoding:'utf8', timeout:20000});
  if (p.error) throw p.error;
  return {status:p.status, report:JSON.parse(p.stdout)};
}

test('an unavailable binary produces one error, empty diagnostics and no start', async () => {
  const cmd = ffmpeg('placeholder').format('null').output('-');
  cmd.setFfmpegPath(missing);
  cmd._prepare = cb => cb(null, ['-version']);
  let starts = 0, errors = 0;
  cmd.on('start', () => starts++).on('end', () => assert.fail('unexpected success'));
  const result = await new Promise(resolve => {
    cmd.on('error', (error, stdout, stderr) => {
      errors++;
      resolve({error, stdout, stderr});
    }).run();
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(starts, 0);
  assert.equal(errors, 1);
  assert.equal(result.error.code, 'ENOENT');
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
  cmd._forgetPaths();
});

test('lookup and synchronous spawn failures retain buffers and the original cause', async () => {
  for (const binary of ['', 'bad\u0000path']) {
    const cmd = ffmpeg();
    cmd._getFfmpegPath = cb => cb(null, binary);
    const out = await new Promise(resolve => cmd._spawnFfmpeg([], (err, stdout, stderr) => {
      resolve([err.message, stdout.get(), stderr.get()]);
    }));
    assert.match(out[0], binary ? /null bytes/i : /Cannot find ffmpeg/);
    assert.deepEqual(out.slice(1), ['', '']);
  }
});

test('reported filters match the local FFmpeg listing', async () => {
  const list = execFileSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-hide_banner','-filters'], {encoding:'utf8'});
  const names = list.split(/\r?\n/).filter(line => line.includes('->'))
    .map(line => line.trim().split(/\s+/)).map(fields => fields[fields.findIndex(f => f.includes('->'))-1]);
  const found = await promisify(ffmpeg.getAvailableFilters)();
  assert.deepEqual(Object.keys(found).sort(), [...new Set(names)].sort());
  assert.ok(found.scale);
});

test('real lavfi video is scaled and sent to the null muxer', () => {
  const {status,report} = doctor('--input','lavfi','--filter','scale','--encoder','pcm_s16le','--output','null','--smoke');
  assert.equal(status, 0, JSON.stringify(report));
  assert.equal(report.smoke, 'passed');
  assert.equal(report.checks.length, 4);
  assert.equal(report.ok, true);
});

test('missing requirements are distinguished from an unreadable executable', () => {
  const absent = doctor('--filter','no-such-filter','--filter','scale','--output','lavfi');
  assert.equal(absent.status, 1);
  assert.deepEqual(absent.report.checks.map(check => check.available), [false,false,true]);
  const invalid = doctor('--bin', missing);
  assert.equal(invalid.status, 2);
  assert.equal(invalid.report.code, 'ENOENT');
});

test('in-memory video input produces a decodable 160 × 90 PNG thumbnail', async () => {
  const fs = require('node:fs');
  const thumbnail = require('../examples/thumbnail');
  const { Readable } = require('node:stream');
  const video = fs.readFileSync(join(__dirname, '../test/assets/testvideo-43.avi'));
  const png = await thumbnail(Readable.from([video.subarray(0,8192),video.subarray(8192)]));
  assert.equal(png.subarray(0,8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 160);
  assert.equal(png.readUInt32BE(20), 90);
  const pixels = execFileSync(process.env.FFMPEG_PATH || 'ffmpeg',
    ['-v','error','-i','pipe:0','-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],
    {input:png, timeout:10000});
  assert.equal(pixels.length, 160 * 90 * 3);
  assert.ok(new Set(pixels).size > 1);
});
