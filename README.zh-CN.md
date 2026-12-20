# Fluent FFmpeg Compat · 转码环境检查

[English](README.md) · [命令行源码](bin/ffmpeg-compat.js) · [回归测试](compat) · [试用反馈](https://github.com/Zhang159515/fluent-ffmpeg-compat/issues/new)

原版 fluent-ffmpeg 已归档。这个独立维护分支面向需要继续使用原有 Node.js 调用方式的项目，重点修复设备和滤镜识别、进程启动失败及切换 FFmpeg 版本后的缓存问题。

## 转码前先检查

准备 Node.js 22.12 及以上的 22.x 版本或 Node.js 24 和 FFmpeg，在仓库根目录执行以下命令。

```sh
npm ci --ignore-scripts
node bin/ffmpeg-compat.js --input lavfi --filter scale --encoder libx264 --output mp4 --smoke --json
```

`--bin` 可指定 FFmpeg 路径，`--filter` 等参数可重复。退出码 0 表示列出的能力都找到了，1 表示缺少指定能力，2 表示参数、探测或试运行出了问题。`--smoke` 会实际生成一帧图像并缩放，输出给空封装器。检查指定编码器时只核对清单，硬件能否正常工作还需要实际转码。

## 在同一台机器上对照

在 macOS arm64、Node.js 24.24.0 环境下，分别让 npm 原版 2.1.3 和本分支读取同一个可执行文件。不同 FFmpeg 构建包含的滤镜可能不同。

| FFmpeg | 原版识别 | 本分支识别 | FFmpeg 实际列出 |
| --- | ---: | ---: | ---: |
| 4.4 | 389 | 432 | 432 |
| 7.1 | 436 | 484 | 484 |
| 9.0 | 0 | 485 | 485 |

`npm run test:compat` 会逐个核对滤镜名，并把实际视频流转成 160 × 90 的 PNG，再解码检查像素。要直接试用缩略图示例，可以执行以下命令。

```sh
node examples/thumbnail.js < test/assets/testvideo-43.avi > thumbnail.png
```

完整测试需要 ffprobe。系统没有 flvtool2 和 flvmeta 时，自动跳过依赖这两个工具的三项路径查找测试，仍会验证手动指定路径。详见[英文说明](README.md#reproduce-the-comparison)。
