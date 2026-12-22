'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const runFile = promisify(execFile);

// Only the validated dimensions and rate enter the lavfi expression.
function videoOptions(values) {
  for (const flag of ['probe-video', 'size', 'rate']) {
    if (values[flag]?.length > 1) throw new Error('Use --' + flag + ' only once');
  }
  const name = values['probe-video']?.[0];
  if (name === undefined) {
    if (values.size !== undefined || values.rate !== undefined) {
      throw new Error('--size and --rate require --probe-video');
    }
    return;
  }
  if (!/^[a-z0-9_][a-z0-9_.-]*$/i.test(name)) {
    throw new Error('--probe-video needs one encoder name');
  }

  const size = values.size?.[0] ?? '320x240';
  const rate = values.rate?.[0] ?? '25';
  if (!/^[1-9]\d{1,3}x[1-9]\d{1,3}$/.test(size) ||
      !size.split('x').map(Number).every(n => n >= 16 && n <= 4096 && n % 2 === 0)) {
    throw new Error('--size needs even dimensions from 16 to 4096, e.g. 720x576');
  }
  const [num, den = 1] = rate.split('/').map(Number);
  if (!/^[1-9]\d{0,6}(?:\/[1-9]\d{0,6})?$/.test(rate) || num < den || num > 120 * den) {
    throw new Error('--rate needs 1 to 120 fps, e.g. 25 or 30000/1001');
  }
  return {name, size, rate};
}

// For a single synthetic frame, the packet duration is expressed in ticks of
// the output time base. The time base alone need not be the frame interval.
function checkPacketRate(output, duration, requested) {
  const base = /^#tb[ \t]+0:[ \t]*(\d{1,10})\/(\d{1,10})[ \t]*\r?$/m.exec(output);
  if (!base || !/^\d{1,19}$/.test(duration)) {
    throw new Error('Missing or invalid FFmpeg packet timing');
  }
  const numerator = BigInt(base[2]);
  const denominator = BigInt(base[1]) * BigInt(duration);
  if (!numerator || !denominator) throw new Error('Invalid FFmpeg packet timing');

  // Compare exactly even for 30000/1001 fps and non-reduced input like 50/2.
  const [num, den = 1n] = requested.split('/').map(BigInt);
  if (numerator * den === denominator * num) return;
  let a = numerator, b = denominator;
  while (b) [a, b] = [b, a % b];
  const reported = denominator === a ? String(numerator / a) : (numerator / a) + '/' + (denominator / a);
  throw new Error(`Requested ${requested} fps but FFmpeg packet timing indicates ${reported} fps`);
}

function packetBytes(output, rate) {
  for (const line of output.split(/\r?\n/)) {
    if (!/^\s*0,/.test(line)) continue;
    const fields = line.split(',');
    const size = Number(fields[4]);
    if (!Number.isSafeInteger(size) || size <= 0) continue;
    if (rate !== undefined) checkPacketRate(output, fields[3].trim(), rate);
    return size;
  }
  throw new Error('FFmpeg produced no non-empty video packet');
}

async function probeVideo(binary, encoders, options) {
  const {name, size, rate} = options;
  const listed = Object.hasOwn(encoders, name);
  const info = {...options, listed};
  if (!listed || encoders[name].type !== 'video') {
    return {...info, status: 'skipped',
      error: listed ? 'Expected a video encoder' : 'Encoder is not listed'};
  }

  const args = [
    '-hide_banner', '-nostdin', '-v', 'error',
    '-f', 'lavfi', '-i', 'testsrc2=size=' + size + ':rate=' + rate + ':duration=1',
    '-map', '0:v:0', '-frames:v', '1', '-c:v', name, '-f', 'framecrc', 'pipe:1'
  ];
  try {
    const {stdout} = await runFile(binary, args, {
      encoding: 'utf8', windowsHide: true, timeout: 10000, killSignal: 'SIGKILL',
      maxBuffer: 256 * 1024
    });
    return {...info, status: 'passed', packetBytes: packetBytes(stdout, rate)};
  } catch (err) {
    const detail = (err.stderr || '').trim().split(/\r?\n/)[0]
      .replace(/ @ 0x[0-9a-f]+/ig, '').slice(0, 500);
    const error = err.killed ? 'Video probe timed out or was killed' : detail || err.message;
    return {...info, status: 'failed', error};
  }
}

module.exports = {videoOptions, packetBytes, probeVideo};
