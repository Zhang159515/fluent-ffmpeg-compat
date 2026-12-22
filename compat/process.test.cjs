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

test('video probe confirms a non-empty packet at a fractional frame rate', () => {
  const {status, report} = doctor('--probe-video', 'rawvideo', '--rate', '30000/1001');
  assert.equal(status, 0, JSON.stringify(report));
  assert.equal(report.ok, true);
  assert.equal(report.smoke, 'skipped');
  assert.deepEqual(report.video, {
    name: 'rawvideo', size: '320x240', rate: '30000/1001',
    listed: true, status: 'passed', packetBytes: 115200
  });
});

test('a listed DV encoder passes the generic smoke test but rejects an invalid frame size', () => {
  const plain = doctor('--encoder', 'dvvideo', '--smoke');
  assert.equal(plain.status, 0, JSON.stringify(plain.report));
  assert.equal(Object.hasOwn(plain.report, 'video'), false);

  const bad = doctor('--encoder', 'dvvideo', '--probe-video', 'dvvideo');
  assert.equal(bad.status, 2);
  assert.equal(bad.report.ok, false);
  assert.equal(bad.report.checks[0].available, true);
  assert.equal(bad.report.video.listed, true);
  assert.equal(bad.report.video.status, 'failed');
  assert.ok(bad.report.video.error);

  const good = doctor('--probe-video', 'dvvideo', '--size', '720x576', '--rate', '25');
  assert.equal(good.status, 0, JSON.stringify(good.report));
  assert.equal(good.report.video.packetBytes, 144000);
});

test('unlisted and audio encoders skip the video probe with exit 1', () => {
  for (const [name, listed] of [['no_such_encoder', false], ['pcm_s16le', true]]) {
    const {status, report} = doctor('--probe-video', name);
    assert.equal(status, 1);
    assert.equal(report.ok, false);
    assert.equal(report.video.listed, listed);
    assert.equal(report.video.status, 'skipped');
    assert.ok(report.video.error);
  }
});

test('a successful video probe cannot hide another missing requirement', () => {
  const {status, report} = doctor('--filter', 'no_such_filter', '--probe-video', 'rawvideo');
  assert.equal(status, 1);
  assert.equal(report.ok, false);
  assert.equal(report.video.status, 'passed');
});

test('bad probe arguments fail before any executable lookup', () => {
  for (const args of [
    ['--size', '720x576'], ['--rate', '25'],
    ['--probe-video', 'rawvideo', '--probe-video', 'dvvideo'],
    ['--probe-video', 'rawvideo', '--size', '320x240', '--size', '720x576'],
    ['--probe-video', 'rawvideo', '--size', '720x575'],
    ['--probe-video', 'rawvideo', '--size', '8192x8192'],
    ['--probe-video', 'rawvideo', '--size', '32x32,scale=16:16'],
    ['--probe-video', 'rawvideo', '--rate', '25/0'],
    ['--probe-video', 'rawvideo', '--rate', '121'],
    ['--probe-video', 'rawvideo', '--rate', '25:duration=10'],
    ['--probe-video', 'rawvideo -y']
  ]) {
    const {status, report} = doctor('--bin', missing, ...args);
    assert.equal(status, 2);
    assert.match(report.error, /--(size|rate|probe-video)/);
  }
});

test('packet check ignores metadata and empty output, including a zero byte packet', () => {
  const { packetBytes } = require('../lib/video-probe');
  for (const output of ['', '#software: Lavf\n#dimensions 0: 320x240\n', '0, 0, 0, 1, 0, 0x0\n']) {
    assert.throws(() => packetBytes(output), /no non-empty video packet/);
  }
  assert.equal(packetBytes('#tb 0: 1/25\r\n0,  0, 0, 1, 1234, 0x1234, S=1\r\n'), 1234);
});

test('packet timing uses both the time base and duration, including equivalent fractions', () => {
  const { packetBytes } = require('../lib/video-probe');
  const packet = (base, ticks) =>
    '#tb 0: ' + base + '\r\n0, 0, 0, ' + ticks + ', 4321, 0x0, S=1\r\n';
  assert.equal(packetBytes(packet('1/90000', '3600'), '50/2'), 4321);
  assert.equal(packetBytes(packet('1/90000', '3003'), '30000/1001'), 4321);
  assert.throws(() => packetBytes(packet('1/25', '1'), '27'), /27 fps.*25 fps/);
  assert.throws(() => packetBytes(packet('1/120', '2'), '120'), /120 fps.*60 fps/);
  assert.throws(() => packetBytes(packet('1001/30000', '1'), '30'), /30 fps.*30000\/1001 fps/);
});

test('missing or invalid packet timing cannot confirm the requested frame rate', () => {
  const { packetBytes } = require('../lib/video-probe');
  for (const header of ['', '#tb 1: 1/25', '#tb 0: 0/25', '#tb 0: 1/0', '#tb 0: bad']) {
    assert.throws(() => packetBytes(header + '\n0, 0, 0, 1, 100, 0x0', '25'), /timing/);
  }
  for (const duration of ['0', '-1', '', 'N/A', '1.2']) {
    assert.throws(() => packetBytes('#tb 0: 1/25\n0, 0, 0, ' + duration + ', 100, 0x0', '25'), /timing/);
  }
});

test('MPEG-1 cannot silently substitute another rate on the video probe', t => {
  const mpeg = rate => doctor('--probe-video', 'mpeg1video', '--rate', rate);
  const control = mpeg('50/2');
  if (control.report.video?.listed === false) return t.skip('This build has no MPEG-1 encoder');
  assert.equal(control.status, 0, JSON.stringify(control.report));
  assert.equal(control.report.video.rate, '50/2');
  for (const requested of ['27', '120']) {
    const { status, report } = mpeg(requested);
    assert.equal(status, 2, JSON.stringify(report));
    assert.equal(report.ok, false);
    assert.equal(report.video.status, 'failed');
    assert.equal(report.video.rate, requested);
    assert.ok(report.video.error);
    const raw = doctor('--probe-video', 'rawvideo', '--rate', requested);
    assert.equal(raw.status, 0, JSON.stringify(raw.report));
  }
});
