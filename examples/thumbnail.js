'use strict';
// Stream a video through FFmpeg and collect a single, bounded PNG in memory.
const ffmpeg = require('..');
const { Writable } = require('node:stream');

function thumbnail(source) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const sink = new Writable({
      write(chunk, encoding, done) {
        chunks.push(chunk);
        done();
      }
    });
    ffmpeg(source, {timeout: 20})
      .videoFilters('scale=160:90:force_original_aspect_ratio=decrease',
                    'pad=160:90:(ow-iw)/2:(oh-ih)/2')
      .noAudio()
      .videoCodec('png')
      .frames(1)
      .format('image2pipe')
      .on('error', reject)
      .on('end', () => {
        const image = Buffer.concat(chunks);
        if (!image.length) return reject(new Error('No video frame found'));
        resolve(image);
      })
      .pipe(sink);
  });
}

module.exports = thumbnail;
if (require.main === module) {
  thumbnail(process.stdin)
    .then(image => process.stdout.write(image))
    .catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
