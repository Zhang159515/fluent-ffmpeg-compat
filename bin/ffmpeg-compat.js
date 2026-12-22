#!/usr/bin/env node
'use strict';

const ffmpeg = require('..');
const { videoOptions, probeVideo } = require('../lib/video-probe');
const { promisify, parseArgs } = require('node:util');

const usage = [
  'Usage: ffmpeg-compat [--bin PATH] [--smoke] [--json]',
  '       [--filter NAME] [--encoder NAME] [--input FORMAT] [--output FORMAT]',
  '       [--probe-video NAME [--size WxH] [--rate FPS]]',
  '',
  'Repeat --input, --output, --encoder or --filter for listing checks.',
  '--probe-video encodes one synthetic frame at 320x240 and 25 fps by default.',
  'Use even dimensions (16 to 4096) and 1 to 120 fps, e.g. 30000/1001.',
  'The probe fails if output packet timing is missing or differs from the requested rate.',
  '--smoke scales one frame separately and discards it through the null muxer.',
  'Exit 0 = ready, 1 = requirement missing, 2 = invalid arguments or probe failed.'
].join('\n');

function smoke() {
  return new Promise((resolve, reject) => {
    ffmpeg('testsrc=size=32x32:rate=1:duration=1', {timeout: 10})
      .inputFormat('lavfi')
      .videoFilters('scale=16:16')
      .outputOptions('-frames:v', '1')
      .format('null')
      .on('end', () => resolve('passed'))
      .on('error', reject)
      .save('-');
  });
}

async function run(args) {
  const list = {type: 'string', multiple: true, default: []};
  const single = {type: 'string', multiple: true};
  const { values } = parseArgs({args, options: {
    bin: {type: 'string'}, smoke: {type: 'boolean'}, json: {type: 'boolean'},
    help: {type: 'boolean', short: 'h'},
    'probe-video': single, size: single, rate: single,
    filter: list, encoder: list, input: list, output: list
  }});
  if (values.help) return console.log(usage);
  const video = videoOptions(values);
  if (values.bin !== undefined) {
    if (!values.bin) throw new Error('--bin needs an executable path');
    ffmpeg.setFfmpegPath(values.bin);
  }
  const [formats, filters, encoders] = await Promise.all([
    promisify(ffmpeg.getAvailableFormats)(),
    promisify(ffmpeg.getAvailableFilters)(),
    promisify(ffmpeg.getAvailableEncoders)()
  ]);
  const counts = {
    formats: Object.keys(formats).length,
    filters: Object.keys(filters).length,
    encoders: Object.keys(encoders).length
  };
  if (Object.values(counts).some(n => !n)) {
    throw new Error('Empty FFmpeg listing. Check the selected binary and its output format.');
  }
  const checks = [];
  function check(kind, map, flag) {
    for (const name of new Set(values[kind])) {
      const available = Object.hasOwn(map, name) && (!flag || map[name][flag]);
      checks.push({kind, name, available});
    }
  }
  check('input', formats, 'canDemux');
  check('output', formats, 'canMux');
  check('filter', filters);
  check('encoder', encoders);
  const result = {
    ok: checks.every(item => item.available),
    counts, checks,
    smoke: values.smoke ? await smoke() : 'skipped'
  };
  if (video) {
    const cmd = ffmpeg();
    const binary = await promisify(cmd._getFfmpegPath.bind(cmd))();
    result.video = await probeVideo(binary, encoders, video);
    if (result.video.status !== 'passed') result.ok = false;
  }
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log('FFmpeg | %d formats, %d filters, %d encoders',
      counts.formats, counts.filters, counts.encoders);
    for (const item of checks) {
      console.log('%s  %s %s', item.available ? 'OK     ' : 'MISSING', item.kind, item.name);
    }
    if (values.smoke) console.log('OK       smoke test');
    if (result.video) {
      const v = result.video;
      const detail = v.status === 'passed' ? v.packetBytes + ' bytes' : v.error;
      console.log('%s  %s %s at %s fps | %s',
        v.status.toUpperCase().padEnd(7), v.name, v.size, v.rate, detail);
    }
  }
  if (!result.ok) process.exitCode = result.video?.status === 'failed' ? 2 : 1;
}

const args = process.argv.slice(2);
run(args).catch(error => {
  const message = error.message || String(error);
  if (args.includes('--json')) {
    console.log(JSON.stringify({ok:false, error:message, code:error.code || null}));
  } else {
    console.error('ffmpeg-compat: %s', message);
  }
  process.exitCode = 2;
});
