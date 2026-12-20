# Contributing to Fluent FFmpeg Compat

Include a small reproduction using synthetic media or a fixture under `test/assets`. Compare the same binary at the command line and in Node.js. Redact identifying paths, credentials, private URLs and media from any logs. For environment issues, tell us which setup step was unclear.

Add a regression under `compat/` for changes to discovery, the CLI or process handling. Run `npm ci --ignore-scripts` and `npm run test:compat` with FFmpeg on PATH. The full `npm test` suite needs ffprobe as well. See the [test instructions](../README.md#reproduce-the-comparison) for optional tools. Preserve the MIT license and attribution.
