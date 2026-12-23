<p align="center">
  <img src="docs/filters.svg" width="900" alt="Filter discovery with fluent-ffmpeg 2.1.3 and this fork on the same binaries. FFmpeg 4.4 went from 389 to 432, 7.1 from 436 to 484 and 9.0 from 0 to 485.">
</p>

# Fluent FFmpeg Compat

Find missing FFmpeg filters and devices in Node.js. Test whether a listed video encoder can actually produce a packet at the size and frame rate you need.

[**Compare filters in your browser**](https://zhang159515.github.io/fluent-ffmpeg-compat/) · [Quick start](#run-the-check) · [Try a real encode](#test-a-video-encoder) · [Install in an app](#install-in-an-app) · [Generate a thumbnail](#generate-a-thumbnail) · [Compatibility tests](compat) · [API reference](API.md) · [中文说明](README.zh-CN.md) · [Report a problem](https://github.com/Zhang159515/fluent-ffmpeg-compat/issues/new)

This is an independent maintenance fork of [fluent-ffmpeg 2.1.3](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg/tree/7a701f560f6cd0f152cdef22c8a03132c56afc7b). The original project [was discontinued](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg/issues/1324). This fork focuses on capability discovery, process errors and deployment diagnostics for existing integrations.

## Why is fluent-ffmpeg missing filters?

[Try two six-line samples](https://zhang159515.github.io/fluent-ffmpeg-compat/) or save the [standalone HTML file](docs/index.html) to use offline. On the FFmpeg 9.0 sample, fluent-ffmpeg 2.1.3 reads 0 of 6 names because the flags occupy two columns. On the 7.1 sample, it reads 4 of 6 and misses `amix` and `concat`. The maintained parser reads all six on both samples.

To compare your build, run `ffmpeg -hide_banner -filters` and paste the output into **Paste my list**. Preserve the leading spaces. The text stays in the tab. The comparison checks listing syntax only. For full counts on the tested builds, [reproduce the comparison](#reproduce-the-comparison).

## Run the check

With Node.js and FFmpeg on your PATH, run these commands in the checkout. We tested the CLI on Node.js 22 and 24. No sample footage is required.

```sh
npm ci --ignore-scripts --omit=dev
node bin/ffmpeg-compat.js --input lavfi --filter scale --probe-video rawvideo
```

Example from our FFmpeg 9.0 build.

```text
FFmpeg | 414 formats, 485 filters, 199 encoders
OK       input lavfi
OK       filter scale
PASSED   rawvideo 320x240 at 25 fps | 115200 bytes
```

## Test a video encoder

The same encoder can pass a listing check and fail to encode a frame. Try these commands separately on a build with DV support. The middle command should fail.

```sh
node bin/ffmpeg-compat.js --encoder dvvideo --smoke
node bin/ffmpeg-compat.js --probe-video dvvideo --size 320x240 --json
node bin/ffmpeg-compat.js --probe-video dvvideo --size 720x576 --rate 25
```

| Check | Result on our FFmpeg 4.4, 7.1 and 9.0 builds | Exit |
| --- | --- | ---: |
| Listing + generic smoke test | DV is listed and the separate scale test succeeds | 0 |
| DV at 320×240, 25 fps | No matching DV profile | 2 |
| DV at 720×576, 25 fps | One 144,000-byte video packet | 0 |

- `--input`, `--output`, `--filter` and `--encoder` check names in the binary's listings. Repeat them to require several names. `--smoke` independently scales a synthetic frame to 16×16 and sends it to the null muxer.
- `--probe-video NAME` runs one encoder with a synthetic `lavfi` test pattern. The [probe](lib/video-probe.js) requires a non-empty packet recorded by `framecrc`. It writes no media file and allows 10 seconds for encoding. The default is 320×240 at 25 fps. Use even dimensions from 16 to 4096 and a rate of 1–120 fps, including fractions such as `30000/1001`.
- `--bin /path/to/ffmpeg` selects the executable. With `--json`, read `video.listed`, `video.status` and either `video.packetBytes` or `video.error`. Exit 0 means all requested checks passed. Exit 1 means a requirement is missing or the named probe encoder is not a video encoder. Exit 2 indicates invalid arguments, a lookup error, an empty listing or a failed test.

### When FFmpeg changes the frame rate

On our FFmpeg 4.4, 7.1 and 9.0 builds, the MPEG-1 encoder can silently turn a request for 120 fps into 60 fps. Try this with a build that includes `mpeg1video`.

```sh
node bin/ffmpeg-compat.js --probe-video mpeg1video --rate 120 --json
```

The probe uses the output time base and packet duration in the [framecrc report](https://ffmpeg.org/ffmpeg-formats.html#framecrc) to check the requested rate. A mismatch or missing timing fails the probe (exit 2). In this example, `video.rate` retains the request (`"120"`) and `video.error` reports the 60 fps timing. Equivalent rates such as `50/2` and `25` match.

A pass covers one synthetic frame with default encoder settings. It does not measure sustained throughput or inspect the encoded bitstream. A device-specific setup, a custom pixel format, decoding, or an output container may still need a representative job. A failed probe can also indicate a build without `testsrc2`, `lavfi` or `framecrc`.

## Generate a thumbnail

```sh
node examples/thumbnail.js < test/assets/testvideo-43.avi > thumbnail.png
```

The [stream example](examples/thumbnail.js) reads a video from standard input and writes a single 160 × 90 PNG. The regression test decodes the PNG and checks its dimensions and RGB pixels.

## Install in an app

If your app and this checkout are sibling directories, run this from the app. The package is distributed from source. With npm 11, `--install-links` packs a copy with runtime dependencies. An ordinary link to a clean external checkout can fail with `Cannot find module 'which'`.

```sh
npm install --install-links --ignore-scripts ../fluent-ffmpeg-compat
npm exec --offline -- ffmpeg-compat --probe-video rawvideo
```

```js
const ffmpeg = require('@zhang159515/fluent-ffmpeg-compat');
ffmpeg.getAvailableFilters((err, filters) => {
  if (err) throw err;
  console.log(filters.scale, filters.concat);
});
```

## What changed

- Parse device flags introduced in FFmpeg 7. `lavfi` and other devices now go through normal input validation. See [#1282](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg/issues/1282) and the earlier [upstream proposal](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg/pull/1276).
- Recognize legacy, two-column and three-column filter listings. Preserve multi-pad, dynamic and mixed input/output signatures. `isDevice` reflects an explicit device flag, which older listings may omit.
- Reset cached capabilities when the binary path changes. A late response from a previous lookup cannot overwrite the new cache.
- Return the original spawn error once, with diagnostic buffers. Input streams start only after successful spawn. See [#1316](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg/issues/1316).

## Reproduce the comparison

On macOS arm64 with Node.js 24.24.0, each row used the same FFmpeg executable for the original npm package and this fork. Counts depend on the build. The reference column comes from the executable's own `-filters` output.

| FFmpeg | Original filters | Fork filters | Reference | `lavfi` before → after |
| --- | ---: | ---: | ---: | --- |
| 4.4 | 389 | 432 | 432 | yes → yes |
| 7.1 | 436 | 484 | 484 | no → yes |
| 9.0 | 0 | 485 | 485 | no → yes |

For development, use Node.js 22.12+ on the 22.x line or Node.js 24. Install the test dependencies with `npm ci --ignore-scripts`. Run `npm run test:compat` with FFmpeg including `dvvideo`, `rawvideo`, `testsrc2`, `lavfi` and `framecrc`. This compares the list of filter names, exercises the CLI and tests process failures. To compare with another checkout, use `node examples/compare.js /path/to/node_modules/fluent-ffmpeg`. Set `FFMPEG_PATH` to an absolute path when testing multiple binaries.

`npm test` also runs the inherited suite. It requires `ffprobe`. When neither `flvmeta` nor `flvtool2` is on PATH, only the three tests that depend on finding these optional tools are automatically skipped. The explicit path setters are still tested. Use `FLVTOOL2_PRESENT=no` to skip the entire optional tool group. The original remote I/O and obsolete Node 0.8 tests remain skipped. The process timing tests read their source in real time so a fast computer cannot finish the fixture before a scheduled kill.

[MIT license](LICENSE) · [Original project](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg)
