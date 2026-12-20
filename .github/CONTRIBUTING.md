# Contributing to Fluent FFmpeg Compat

Include a small reproduction using synthetic media or a fixture under `test/assets`. Compare the same binary at the command line and in Node.js. Redact identifying paths, credentials, private URLs and media from any logs. For environment issues, tell us which setup step was unclear.

Add a regression under `compat/` for changes to discovery, the CLI or process handling. Run `npm ci --ignore-scripts` and `npm run test:compat` with FFmpeg on PATH. The full `npm test` suite needs ffprobe as well. See the [test instructions](../README.md#reproduce-the-comparison) for optional tools. Preserve the MIT license and attribution.

## Test toolchain

Use Node.js 22.12+ or 24 for development. The runtime package still targets Node.js 18 and newer. Only the test runner uses Mocha 12. Its glob and minimatch overrides are scoped to Mocha. Revisit these pins when Mocha accepts the updated versions directly. If you update either pin, check file selection with the following commands and run the full suite.

```sh
npm ci --ignore-scripts
npm exec --offline -- mocha --require should 'test/*.test.js' --dry-run
npm exec --offline -- mocha --require should 'test/*.test.js' --exclude 'test/processor.test.js' --dry-run
npm test
```
