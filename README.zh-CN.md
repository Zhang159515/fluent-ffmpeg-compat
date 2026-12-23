# Fluent FFmpeg Compat · 转码环境检查

[**在线对比滤镜**](https://zhang159515.github.io/fluent-ffmpeg-compat/#zh) · [English](README.md) · [命令行源码](bin/ffmpeg-compat.js) · [回归测试](compat) · [试用反馈](https://github.com/Zhang159515/fluent-ffmpeg-compat/issues/new)

原版 fluent-ffmpeg 已归档。这个独立维护分支面向需要继续使用原有 Node.js 调用方式的项目，重点修复设备和滤镜识别、进程启动失败及切换 FFmpeg 版本后的缓存问题。

## 为什么会漏掉滤镜？

[打开浏览器示例](https://zhang159515.github.io/fluent-ffmpeg-compat/#zh)，也可以下载[单文件版](docs/index.html)离线使用。每个示例都从实测清单中摘出 6 行。FFmpeg 9.0 的标记位缩减为两列，原版 fluent-ffmpeg 2.1.3 在示例中一个也没读出。7.1 的示例能读出 4 个，漏掉了输入数量可变的 `amix` 和 `concat`。维护版在两份示例里都能读出 6 个。

运行 `ffmpeg -hide_banner -filters`，选择「粘贴清单」，贴入输出并保留行首空格。页面只在当前标签页内比较名称，不上传内容。解析结果不能证明滤镜运行成功。完整清单的对照方法见[在同一台机器上对照](#在同一台机器上对照)。

## 转码前先检查

确保终端能运行 Node.js 和 FFmpeg。命令行工具在 Node.js 22 和 24 上通过了测试。在仓库根目录执行以下命令，无需准备视频。

```sh
npm ci --ignore-scripts --omit=dev
node bin/ffmpeg-compat.js --input lavfi --filter scale --probe-video rawvideo
```

默认用 320×240、每秒 25 帧的测试图。实测 `rawvideo` 编码得到一个 115,200 字节的视频包。

## 验证指定编码器

在带 DV 编码器的构建上逐条执行下面三条命令。第二条预期会失败。

```sh
node bin/ffmpeg-compat.js --encoder dvvideo --smoke
node bin/ffmpeg-compat.js --probe-video dvvideo --size 320x240 --json
node bin/ffmpeg-compat.js --probe-video dvvideo --size 720x576 --rate 25
```

| 检查 | 本机 FFmpeg 4.4、7.1、9.0 的结果 | 退出码 |
| --- | --- | ---: |
| 查清单并做通用测试 | 找到 DV，单独的缩放测试通过 | 0 |
| 320×240、每秒 25 帧试编码 | 找不到匹配的 DV 规格 | 2 |
| 720×576、每秒 25 帧试编码 | 输出一个 144,000 字节的视频包 | 0 |

- `--input`、`--output`、`--filter` 和 `--encoder` 只查清单，可重复。独立的 `--smoke` 测试将生成的一帧缩放到 16×16，交给空封装器。
- `--probe-video 编码器名` 对合成画面实际编码，通过 `framecrc` 确认产生了非空视频包。试编码限时 10 秒，不保存视频。宽、高均为 16 到 4096 的偶数，帧率范围为 1 到 120，支持 `30000/1001` 这样的分数。
- `--bin` 可指定 FFmpeg 路径。加 `--json` 可以读出 `video.listed`、`video.status`，以及 `video.packetBytes` 或 `video.error`。退出码 0 表示请求的检查全部通过，1 表示缺少指定能力或选择了非视频编码器，2 表示参数、程序查找、清单或试运行出错。

### FFmpeg 自动改变帧率时

在本机 FFmpeg 4.4、7.1、9.0 的构建中，MPEG-1 编码器收到每秒 120 帧的请求后，会按每秒 60 帧输出。可在包含 `mpeg1video` 的环境中复现。

```sh
node bin/ffmpeg-compat.js --probe-video mpeg1video --rate 120 --json
```

工具使用 [framecrc 报告](https://ffmpeg.org/ffmpeg-formats.html#framecrc)中的时间基和视频包持续时长核对帧率。两者换算出的帧率与请求不符，或缺少有效计时信息时，试编码失败并返回退出码 2。上例的 `video.rate` 保留请求值 `"120"`，`video.error` 会提示视频包对应每秒 60 帧。`50/2` 和 `25` 等值，按同一帧率处理。

单帧测试只检查当前配置下的视频包，不测持续编码性能，也不解析视频码流。使用指定设备、像素格式、解码器或容器时还应验证实际任务。若构建缺少 `testsrc2`、`lavfi` 或 `framecrc`，试编码也可能失败。

## 在另一个项目中安装

假设应用和本仓库位于同一父目录，在应用目录中运行下列命令。npm 11 使用 `--install-links` 可以把本地源码打包安装并解析运行依赖。直接链接到尚未安装依赖的外部目录可能报 `Cannot find module 'which'`。

```sh
npm install --install-links --ignore-scripts ../fluent-ffmpeg-compat
npm exec --offline -- ffmpeg-compat --probe-video rawvideo
```

## 在同一台机器上对照

在 macOS arm64、Node.js 24.24.0 环境下，分别让 npm 原版 2.1.3 和本分支读取同一个可执行文件。不同 FFmpeg 构建包含的滤镜可能不同。

| FFmpeg | 原版识别 | 本分支识别 | FFmpeg 实际列出 |
| --- | ---: | ---: | ---: |
| 4.4 | 389 | 432 | 432 |
| 7.1 | 436 | 484 | 484 |
| 9.0 | 0 | 485 | 485 |

开发测试请使用 Node.js 22.x（至少 22.12）或 24，先运行 `npm ci --ignore-scripts` 安装测试依赖。FFmpeg 需要包含 `dvvideo`、`rawvideo` 和合成测试所需组件。`npm run test:compat` 会逐个核对滤镜名，并把实际视频流转成 160 × 90 的 PNG，再解码检查像素。要直接试用缩略图示例，可以执行以下命令。

```sh
node examples/thumbnail.js < test/assets/testvideo-43.avi > thumbnail.png
```

完整测试需要 ffprobe。系统没有 flvtool2 和 flvmeta 时，自动跳过依赖这两个工具的三项路径查找测试，仍会验证手动指定路径。详见[英文说明](README.md#reproduce-the-comparison)。
