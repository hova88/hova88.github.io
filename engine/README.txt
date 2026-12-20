Clip Studio · 01   本地工作台
==========================

安装 Node.js 22 或更新版本和 FFmpeg 7 或更新版本（需要 ffprobe 和 libx264）。
https://nodejs.org/    https://ffmpeg.org/download.html
无需 npm install。启动后保持终端开启，点击或复制终端显示的完整地址到 Chrome / Edge。
仅在本机使用，不要分享含临时授权码的地址。关闭终端或按 Ctrl+C 停止服务。

macOS
  可通过 Homebrew 安装 brew install node ffmpeg
  打开 Start.command，或在解压目录的终端运行 node engine.mjs。
Windows
  可通过 winget install OpenJS.NodeJS.LTS 和 winget install Gyan.FFmpeg 安装。
  重开终端，双击 Start.cmd。也可将电影文件拖到 Start.cmd 上。
Linux
  用本机包管理器安装 Node.js、FFmpeg 和 zenity。在目录内运行 sh Start.sh。
  没有 zenity 可直接传文件路径。
三种系统都支持在解压目录中执行 node engine.mjs "电影的完整路径"。
如果设备的解码器与 FFmpeg 不兼容，可以设置环境变量 CLIP_HW=off 后重试。

在本机页面点击「导入视频」使用系统选片窗口。拖到网页上的文件走浏览器解码路径。
拖动时间线时显示低分辨率近似预览，松开等待准确画面。长片可用底部总览跳转，
放大后拖动手柄或按左右键逐帧调整。I 设入点，O 设出点，R 循环预览。
时间码使用时:分:秒:帧，按标称帧率、不跳帧计数。出点指第一帧不保留的画面。
以固定帧率片源为准。可变帧率按估算帧率定位。长片仅在可视范围小于等于 90 秒时计算波形。
预览使用降分辨率代理，导出重新读取原始选区，输出 H.264 8-bit MP4，保留首条音轨时转 AAC 立体声。
HDR 色彩、内嵌字幕、多音轨、无损直拷暂不支持。导出需要足够的本地临时空间。
本机引擎通过 127.0.0.1 与本机浏览器通信，不会把电影或成片发送到外部服务。
如遇浏览器编码或解码限制，请用本机窗口的「导入视频」，不要将文件拖到网页上。

第三方许可见 assets/vendor/media.LICENSE.txt 和 assets/fonts/。
