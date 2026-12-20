'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ffmpeg = require('..');
const { promisify } = require('node:util');

function fixture(listing) {
  const cmd = ffmpeg();
  cmd._forgetPaths();
  cmd._spawnFfmpeg = (args, opts, callback) => {
    callback(null, {get: () => listing});
  };
  return cmd;
}

test('legacy format flags, modern devices and comma-separated aliases', async () => {
  const cmd = fixture([
    ' D.. = Demuxing supported', ' .E. = Muxing supported', ' ..d = Is a device',
    ' D  mov,mp4 QuickTime', '  E mp4  MP4', ' DE wav Wave audio',
    ' D d lavfi Libavfilter virtual input device', '  Ed sdl,sdl2 SDL output',
    ' DEd alsa ALSA audio device', ' D   dash DASH', '  E  data raw data'
  ].join('\r\n'));
  const f = await promisify(cmd.availableFormats.bind(cmd))();
  assert.equal(f.mp4.canMux, true);
  assert.equal(f.mp4.canDemux, true);
  assert.equal(f.mov.canMux, false);
  assert.equal(f.lavfi.canDemux, true);
  assert.equal(f.lavfi.isDevice, true);
  assert.equal(f.alsa.canMux && f.alsa.canDemux && f.alsa.isDevice, true);
  assert.equal(f.sdl2.isDevice, true);
  assert.equal(f.data.isDevice || f.dash.isDevice, false);
  assert.equal(f.d, undefined);
  assert.equal(f['='], undefined);
  assert.deepEqual(Object.keys(f).sort(), ['alsa','dash','data','lavfi','mov','mp4','sdl','sdl2','wav']);
});

test('legacy, two- and three-column filter flags including variable and mixed pads', async () => {
  const cmd = fixture([
    ' anull A->A Pass through audio.', ' TSC overlay VV->V Overlay video.',
    ' .. scale V->V Scale video.', ' .S concat N->N Concatenate streams.',
    ' ... setpts V->V Set timestamps.', ' .. split V->VV Split video.',
    ' .. group VVVV->V Combine streams.', ' .. avsrc |->AV Audio and video.',
    ' .. sink V->| Discard frames.', '  T.. = Timeline support'
  ].join('\n'));
  const f = await promisify(cmd.availableFilters.bind(cmd))();
  assert.equal(f.anull.input, 'audio');
  assert.equal(f.scale.input, 'video');
  assert.equal(f.overlay.multipleInputs, true);
  assert.equal(f.concat.input, 'dynamic');
  assert.equal(f.concat.multipleOutputs, true);
  assert.equal(f.split.multipleOutputs, true);
  assert.equal(f.group.multipleInputs, true);
  assert.equal(f.avsrc.input, 'none');
  assert.equal(f.avsrc.output, 'mixed');
  assert.equal(f.sink.output, 'none');
  assert.equal(Object.keys(f).length, 9);
});

test('switching binaries invalidates lookups, including late completions', async () => {
  const cmd = ffmpeg();
  cmd.setFfmpegPath('first');
  let complete;
  cmd._spawnFfmpeg = (args, options, callback) => { complete = callback; };
  const query = promisify(cmd.availableFormats.bind(cmd));
  const slow = query();
  cmd.setFfmpegPath('second');
  cmd._spawnFfmpeg = (args, options, callback) => callback(null, {get: () => ' DE new current'});
  assert.ok((await query()).new);
  complete(null, {get: () => ' DE old previous'});
  assert.ok((await slow).old);
  cmd._spawnFfmpeg = () => assert.fail('cache miss');
  assert.ok((await query()).new);
  cmd._forgetPaths();
});
