#!/usr/bin/env node
'use strict';

const ffmpeg = require('..');
const { promisify, parseArgs } = require('node:util');

const usage = [
  'Usage: ffmpeg-compat [--bin PATH] [--smoke] [--json]',
  '       [--filter NAME] [--encoder NAME] [--input FORMAT] [--output FORMAT]',
  '',
  'Repeat a requirement to check several names. The optional smoke test',
  'generates one video frame, scales it and discards it through the null muxer.',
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
  const { values } = parseArgs({args, options: {
    bin: {type: 'string'}, smoke: {type: 'boolean'}, json: {type: 'boolean'},
    help: {type: 'boolean', short: 'h'},
    filter: list, encoder: list, input: list, output: list
  }});
  if (values.help) return console.log(usage);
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
  if (values.json) console.log(JSON.stringify(result, null, 2));
  else {
    console.log('FFmpeg | %d formats, %d filters, %d encoders',
      counts.formats, counts.filters, counts.encoders);
    for (const item of checks) {
      console.log('%s  %s %s', item.available ? 'OK     ' : 'MISSING', item.kind, item.name);
    }
    if (values.smoke) console.log('OK       smoke test');
  }
  if (!result.ok) process.exitCode = 1;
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
