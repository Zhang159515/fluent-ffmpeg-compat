'use strict';
const {promisify} = require('node:util');
const {execFileSync} = require('node:child_process');
const {resolve} = require('node:path');

async function compare() {
  const binary = process.env.FFMPEG_PATH || 'ffmpeg';
  const rows = execFileSync(binary, ['-hide_banner','-filters'], {encoding:'utf8'});
  const reference = new Set(rows.split(/\r?\n/).filter(line => line.includes('->'))
    .map(line => line.trim().split(/\s+/)).map(parts => parts[parts.findIndex(x => x.includes('->')) - 1]));
  const packages = [['this checkout', require('..')]];
  if (process.argv[2]) packages.unshift(['comparison', require(resolve(process.argv[2]))]);
  console.log('Reference filters:', reference.size);
  for (const [name, api] of packages) {
    api.setFfmpegPath(binary);
    const filters = await promisify(api.getAvailableFilters)();
    const formats = await promisify(api.getAvailableFormats)();
    const missing = [...reference].filter(k => !Object.hasOwn(filters,k));
    console.log(name, {filters: Object.keys(filters).length, missing:missing.length,
      lavfi: Boolean(formats.lavfi && formats.lavfi.canDemux)});
  }
}
compare().catch(error => { console.error(error.message); process.exitCode = 1; });
