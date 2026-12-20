<p align="center">
  <img src="docs/filters.svg" width="900" alt="Filter discovery with fluent-ffmpeg 2.1.3 and this fork on the same binaries. FFmpeg 4.4 went from 389 to 432, 7.1 from 436 to 484 and 9.0 from 0 to 485.">
</p>

# Fluent FFmpeg Compat

Check whether a Node.js media pipeline can run on a particular machine, before processing the first video.

[Run the check](#run-the-check) · [Generate a thumbnail](#generate-a-thumbnail) · [Compatibility tests](compat) · [API reference](API.md) · [中文说明](README.zh-CN.md) · [Report a problem](https://github.com/Zhang159515/fluent-ffmpeg-compat/issues/new)

This is an independent maintenance fork of [fluent-ffmpeg 2.1.3](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg/tree/7a701f560f6cd0f152cdef22c8a03132c56afc7b). The original project [was discontinued](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg/issues/1324). This fork focuses on capability discovery, process errors and deployment diagnostics for existing integrations.

## Run the check

Install Node.js 22.12+ or 24 and an FFmpeg build on your PATH. From this checkout, run the following.

```sh
npm ci --ignore-scripts
node bin/ffmpeg-compat.js --input lavfi --filter scale --output mp4 --encoder libx264 --smoke
```

Example from the FFmpeg 9.0 build used in local testing.

```text
FFmpeg | 414 formats, 485 filters, 199 encoders
OK       input lavfi
OK       output mp4
OK       filter scale
OK       encoder libx264
OK       smoke test
```

Use `--bin /path/to/ffmpeg` to select a binary. Repeat flags to check multiple names. Add `--json` for automation. Each requested component is checked against the binary's listings. The optional smoke test separately generates a frame with `lavfi`, scales it to 16 × 16 and sends it to the null muxer. Verify your actual codecs and hardware with a representative job.

| Exit | Meaning |
| --- | --- |
| 0 | All requested capabilities were found and the optional smoke test succeeded if enabled |
| 1 | One or more named requirements are missing |
| 2 | Invalid arguments, binary lookup failure, empty listing or failed smoke test |

## Generate a thumbnail

```sh
node examples/thumbnail.js < test/assets/testvideo-43.avi > thumbnail.png
```

The [stream example](examples/thumbnail.js) reads a video from standard input and writes a single 160 × 90 PNG. The regression test decodes the PNG and checks its dimensions and RGB pixels.

To use a local checkout in another project, run `npm install ./fluent-ffmpeg-compat` and use the scoped name below. The package is distributed from source.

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

Run `npm run test:compat` with FFmpeg available. This compares the list of filter names, exercises the CLI and tests process failures. To compare with another checkout, use `node examples/compare.js /path/to/node_modules/fluent-ffmpeg`. Set `FFMPEG_PATH` to an absolute path when testing multiple binaries.

`npm test` also runs the inherited suite. It requires `ffprobe`. When neither `flvmeta` nor `flvtool2` is on PATH, only the three tests that depend on finding these optional tools are automatically skipped. The explicit path setters are still tested. Use `FLVTOOL2_PRESENT=no` to skip the entire optional tool group. The original remote I/O and obsolete Node 0.8 tests remain skipped. The process timing tests read their source in real time so a fast computer cannot finish the fixture before a scheduled kill.

[MIT license](LICENSE) · [Original project](https://github.com/fluent-ffmpeg/node-fluent-ffmpeg)
