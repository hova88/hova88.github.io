# hova88.github.io

[Blog](https://hova88.github.io/) · [Clip](https://hova88.github.io/clip/) · [Book](https://hova88.github.io/book/)

GitHub Pages 从本仓库的 `master` 根目录发布静态文件。读者无需登录，打开文章时不会请求 GitHub API。仓库中的 HTML、依赖、字体、音频和图像都可直接提供给浏览器。

## 写作和发布

1. 在主站点击页脚的锁，进入 [作者工作台](https://hova88.github.io/studio/)。核对地址栏的域名。
2. 用 `hova88` 在 GitHub [创建短期细粒度令牌](https://github.com/settings/personal-access-tokens/new?name=hova%20studio&contents=write&expires_in=7)。选择 **Only select repositories**，只勾选 **hova88.github.io**，把 **Contents** 设为 **Read and write**。其他权限保持默认。
3. 在工作台验证身份。选择已有文章或点击“写文章”，填写标题、网址、日期、摘要和 Markdown 正文。发布后的网址保持固定。可以插入单张不超过 5 MB 的 JPG、PNG、GIF 或 WebP。
4. 点击“预览”检查排版。“下载草稿”会在本地保存包含插图的 JSON，稍后可从列表导入。未发布的文字与图片只在当前页面中，退出、刷新或离开前请先保存。
5. 点击“发布”或“更新文章”并确认。文章、引用的新图片和首页列表会在一次提交里更新。等 GitHub Pages 构建完成后再查看公开地址。“撤下文章”会同时从当前版本移除该文章的目录和附件，Git 历史仍然公开。

[The Very Pulse of the Machine](https://hova88.github.io/blog/pulse-of-the-machine/) 是单独排版的图文作品。工作台支持修改它的标题、摘要、日期和图注，并保留原图顺序、版式和出处。

令牌授予所选仓库的内容写权限。只在自己的设备上使用，完成后退出，可随时在 GitHub 撤销。工作台不把令牌写入存储、草稿、网址或仓库。登录和写入前，页面通过 GitHub 检查用户 ID、登录名、仓库归属和推送权限。实际写入由 GitHub 在服务端鉴权。请保持仓库写权限只属于站主，并定期检查协作者、部署密钥和授权的应用。

工作台以打开列表时的分支版本为基础提交，始终关闭强制更新。若期间出现新提交，先下载草稿，再重新登录，对照最新内容后合并修改。

## Vis《看见之后》

Vis 暂停发布。使用 npm run dev 在本机预览。恢复发布时移除 _config.yml 中的 vis 排除项，并恢复导航。

- [封面](http://127.0.0.1:3000/vis/)的“探索车身”可进入三维展台，拖动旋转、双指缩放，或切换全车、前脸、轮毂、尾灯与[剖面](http://127.0.0.1:3000/vis/#cutaway)五个镜头。横幅、竖幅和演示使用同一套参数化车身。
- 在剖面中，沿着车头到车尾的滑杆移动切面。轮组留在原位，方便对照前桥、乘员舱、动力电池和后桥的相对位置。剖线由外壳三角网格与平面相交得到，截面取包络并挖出座舱与轮拱。车内结构为教学示意。点“转向几何”可继续观察两侧前轮的偏角。没有 WebGL 2 的设备可查看四个外观镜头和六个固定截面，横竖屏分别取景。
- [从 PointPillars 开始连续播放](http://127.0.0.1:3000/vis/pointpillars/?play=1&sound=1)，或打开 [Tesla FSD v15 的 Reality View 演示](http://127.0.0.1:3000/vis/tesla-fsd-v15/#step-5)。
- 点扬声器开启中文合成旁白。播放时每句话有自己的运镜，移动指针或轻触可唤回控件。启用系统的“减少动态效果”后，摄像机保持固定。空格播放或暂停，左右键切换分镜。可旋转、缩放、切换俯视与全屏，拖动时间轴定位。调节参数可暂停实验，恢复播放会使用讲解对应的预设值。
- 在 [PointPillars 第一幕](http://127.0.0.1:3000/vis/pointpillars/)跟随 #6616 号回波，观察它怎样进入下一幕的柱格。扫过点云的线段连接到原始数据中相应方位、线束和半径内的回波。样本没有逐点时间戳，动画仅演示空间方位。
- [从照片到点云](http://127.0.0.1:3000/vis/bevfusion/#ray-2-6616)也能从 BEVFusion 第一幕的相机照片打开。点一下画面可选回波，左右拖动可沿标定射线还原空间位置。六个镜头各自按相机参数投影。回波 #6616 离雷达的水平距离为 11.28 米，沿前视相机光轴的深度为 10.06 米。页面地址会记住镜头和回波编号。
- [PointPillars 第三幕](http://127.0.0.1:3000/vis/pointpillars/#step-3)的细条按各自通道峰值缩放，便于看清一根柱里每个点的激活值。通道之间请比较读数。默认 40 厘米格宽下，这一柱有 46 个点。
- [LSS 第三幕](http://127.0.0.1:3000/vis/lss/#step-3)中，前视照片、8 条射线和 50 厘米的格子使用同一套标定。默认深度 12 米时，从通道 0 换到通道 3，格子仍为 (127, 108)，特征和从 −3.3089 变为 +0.5023。
- [BEVFusion 第三幕](http://127.0.0.1:3000/vis/bevfusion/#step-3)可以点击玻璃格或下拉选择一个位置。相机与雷达会同时移去这一位置的输入，再点一次复原。默认两路输出是 1.0146，移去右邻格升至 1.0614，移去中心格变成 0。示例权重和每项乘积可以在推导里核算。
- [BEVFormer 第三幕](http://127.0.0.1:3000/vis/bevformer/#step-3)可直接在曲面上拖动交点，也可以用两个滑杆分别调整 u、v。在曲面外拖动可旋转视角。支柱高度表示特征值，橙色圆盘的面积表示插值权重，四个面积相加等于一个满圆。播放旁白时纵向坐标回到 0.35。
- 以上点选和曲面拖动使用 WebGL 2。静态分镜仍可切换输入层、查看不同的采样位置与计算表。
- 在 [PointPillars 第五幕](http://127.0.0.1:3000/vis/pointpillars/#step-5)将阈值从 0.72 调到 0.73。两条尺之间的交集仍是 8.601 米，并集仍是 11.801 米。改变的是同一辆卡车最终留下几个检测框。
- [LSS 第五幕](http://127.0.0.1:3000/vis/lss/#step-5)可水平拖动峰顶的白点。每条路线沿纵向每半米采样一次，展开推导可核对 41 行代价。山峰居中时两条绕行路线并列最低。
- [BEVFusion 第四幕](http://127.0.0.1:3000/vis/bevfusion/#step-4)的白色游标将偏移放大五倍。峰值格 84 的中心为 84.5，先加残差，再乘以 0.6 米并加横向起点 −54 米。偏移 0.45 格，预测框移动 27 厘米，卡车静止。
- [BEVFormer 第一幕](http://127.0.0.1:3000/vis/bevformer/)把列号从 91 调到 87，随后手动切到[第四幕](http://127.0.0.1:3000/vis/bevformer/#step-4)。命中相机从一路变成两路，八个采样点对应的读取总数从 256 增至 512。右侧示意物体查询读取地图，不计入左侧这一次空间交叉注意力。
- [VAD 第一幕](http://127.0.0.1:3000/vis/vad/)的放大镜沿弯道取一块直径 1 米的路面。折线从 6 段增加到 12 段，弦和圆弧间的最大距离从 9.13 厘米缩小到 2.28 厘米。两条线在镜面上使用相同比例。
- 在 [VAD 第二幕](http://127.0.0.1:3000/vis/vad/#step-2)拖动路边的滑块，到边界的距离不足 1 米时，琥珀色斜面的高度表示损失。[第三幕](http://127.0.0.1:3000/vis/vad/#step-3)旋转青色指针，偏转 −30° 时，4 米长的向量有 2 米横向分量。[第四幕](http://127.0.0.1:3000/vis/vad/#step-4)拖动蓝车上方的圆点，比较车心间距和 8 米的示例阈值。
- 在 [EMMA 第二幕](http://127.0.0.1:3000/vis/emma/#step-2)可以点选 23 个路点中的任何一个。第 11 点从整数到两位小数的平面误差依次为 45.98、5.22 和 0.48 厘米。第 6 点从一位增加到两位时只添了零。滚轮转动，真实误差没有变化。格宽每次缩小十倍。
- 在 [EMMA 第四幕](http://127.0.0.1:3000/vis/emma/#step-4)选择直行，点第五个圆点，或从菜单中选“互换 5、6”。坐标一个也没丢，总路程却由 25.60 米变为 32.00 米。橙色折返表示多走的路段。点亮的圆环表示当前读到的位置，立柱高度只表示顺序。
- [DiffusionDrive 第二幕](http://127.0.0.1:3000/vis/diffusiondrive/#step-2)可在 16 个路点间切换。第 11 点的噪声系数从 0.24 增至 0.70 时，左转和直行的分布重叠率从 1.86% 升至 55.27%。到第三幕，点任一颗球，金线会连接同一个路点的三次位置。
- 在 [DiffusionDrive 第一幕](http://127.0.0.1:3000/vis/diffusiondrive/)把每支样本数调到 5，直接切到第四幕，比较撤走和放回路障时的分数。演示的软惩罚仍可能选中穿过路障的轨迹。图中的线段与矩形求交独立于评分。
- [NAVSIM 第四幕](http://127.0.0.1:3000/vis/navsim/#step-4)用光圈表示评分中的两个乘数。每块玻璃对应一分。切换到越界后，DAC 归零，第二道光圈关闭。
- [Occ3D 第一幕](http://127.0.0.1:3000/vis/occ3d/)把同一辆卡车分别按 20、40 和 80 厘米划格。展开推导可以核对与网格表面相交的格数、紧挨外部空气的格数，以及每格体积。
- 在 [Waymo World Model 第一幕](http://127.0.0.1:3000/vis/waymo-world-model/)对照同一辆卡车。减速度为 2 m/s² 时，3 秒后两台相机相距 9 米，尾门像高分别为 193.7 和 97.9 像素。第二幕中，卡车横坐标为 −5.25 米时，头盔已经露出，后轮轴仍被挡住。第三幕在固定机位比较晴、雨、雾对三个深度的影响。
- 在[第四幕](http://127.0.0.1:3000/vis/waymo-world-model/#step-4)把尾门的 483 个模拟回波向光心平移 0.5 米。右上角错开 21.60 像素，中心仍在同一像素。拖动台座白点，可观察相反方向平移同样距离时的误差。四幕用本地几何模型做实验，没有接入生成服务。
- 在[小鹏 VLA 第二幕](http://127.0.0.1:3000/vis/xpeng-vla/#step-2)，把起点放在离线 13 米的位置。点中间的立柱，用时刚过一半，车头已走完 11 米减速路程中的 8.25 米。相同时间内走过的路程之比为 7 ∶ 5 ∶ 3 ∶ 1。
- 在[小鹏 VLA 第四幕](http://127.0.0.1:3000/vis/xpeng-vla/#step-4)，拖动标尺上的滑钮，改变执行延迟。延迟 500 毫秒时，沿用原减速度会让车头越线 1 米。切到「重算减速度」，示例在 8 米内从每秒 6 米降至零，所需减速度变为 2.25 m/s²。两幕共用同一条停车线，距离从实际车模前唇算起。
- 打开 [Waymo Driver 第二幕](http://127.0.0.1:3000/vis/waymo-driver/#step-2)，把蓝车的初始夹角转到 90°。瞬时径向速度是 0。选择 +0.500 s，蓝车已走 4 米，斜距从 12 米增至 12.65 米，径向速度变为 2.53 m/s。推导表列出沿途五个时刻的实际视线角度。
- 在 [Waymo Driver 第四幕](http://127.0.0.1:3000/vis/waymo-driver/#step-4)切换人类驾驶对照组和第三方责任理赔类别。两排刻度共用标尺，近处只放大前 10 格。表中使用 Swiss Re 研究摘要公布的相对降幅，分别把每组对照人群的理赔率记作 100。
- [FSD 第八幕](http://127.0.0.1:3000/vis/tesla-fsd-v15/#step-8)中，上方滑杆改变来车到达时间。拖动下方两条时间带上的白线，就能停在 4.5 秒模拟中的任一时刻。这个操作不会改变旁白进度。用键盘时，Tab 移到白线上，左右键可逐次移动 0.01 秒。
- 从同一幕[坐进驾驶席](http://127.0.0.1:3000/vis/tesla-fsd-v15/#driver)后，两车的位置会停住。左右拖动，也可以用方向键转头，按 End 对准铜色车。地址末尾记录百分之一秒和十分之一度，例如 [0.86 秒向左 23°](http://127.0.0.1:3000/vis/tesla-fsd-v15/#driver-86-230)。镜头固定在模拟驾驶席，跟随刹车的实体车。前方绿灯与左侧车辆能否同时入画取决于方向和画幅，不能据此判断人眼视野或通行条件。第 2 秒使用同一眼点的两张 90° 透视图，可以在没有 WebGL 2 的设备上连续转头。
- 展开每一幕的资料，可读技术细节、假设和原始出处。部分分镜另有计算表。WebGL 2 不可用时会切换到同一场景渲染的预设分镜，关闭 JavaScript 仍能逐幕阅读。
- 前四章采用同一帧 nuScenes 样本。后续数值实验使用合成场景。量产系统按公开功能和可复核证据讲解，厂商未公开的参数用明确标记的教学算例说明。演示不代表真实车辆的性能，也不能用来指导驾驶。

### 文件位置

| 路径 | 内容 |
| --- | --- |
| `index.html`、`blog/` | 发布列表、文章和图片。`/blog/` 指向首页 |
| `studio/` | 作者界面、Markdown 渲染与 GitHub Git Data API 客户端 |
| `book/` | 独立的阅读项目目录 |
| `vis/series.js` | 章节、分镜、资料和控件定义 |
| `vis/engine/` | Three.js 场景、光照、相机、参数化车辆与街道模型 |
| `vis/lessons/` | 标定投影、特征计算、规划算例与分镜 |
| `vis/data/` | 传感器样本、标注、模型导出与校验信息 |
| `vis/player.js`、`vis/timeline.js` | 播放控制、字幕、时间轴与参数联动 |
| `scripts/narration.json` | 每句的实验参数、字幕和可选的朗读文本 |
| `vis/frames/`、`vis/audio/` | 预渲染 WebP、计算结果、MP3 与逐句时间点 |
| `vis/art/` | 横竖版封面、15 个章节镜头、Alpamayo 2 的 22 帧合成输入和 FSD 的 11 帧合成曝光 |
| `scripts/photography/` | 从实时车身导出网格、搭建场景和渲染封面的源码 |

## 本地维护

使用 Node.js 22 或更高版本。开发服务器默认监听 [127.0.0.1:3000](http://127.0.0.1:3000/)，支持音频分段请求。浏览器测试优先使用系统的 `/usr/bin/chromium`，也可设置 `CHROMIUM` 路径，或用 `npx playwright install chromium` 安装。

```sh
npm ci
npm run dev
```

按修改范围更新对应产物。更改第三方依赖时重新打包。修改场景、画面参数或分镜预设时，重新生成分镜和计算结果。修改章节、时长或模板后，重新生成目录和阅读页。

```sh
npm run vendor
npm run sequence
npm run covers
npm run driver
npm run capture
npm run pages
npm test
npm run test:browser
npm run test:media
```

播放或转动时如果连续多帧较慢，渲染器会降低像素数，改用相同顶点和法线组成的简化网格。停下来后恢复完整细节。对于同一路口，网格和材质共用，车辆位置、天气和摄影机分别计算。

修改路口或车辆后，先运行 `npm run sequence` 按已定义的机位与采样时刻重拍合成输入。`npm run covers` 重拍章节目录。`npm run driver` 重拍驾驶席在第 2 秒的前方和左窗画面。可以用 `npm run capture -- hero lss tesla-fsd-v15` 只更新展台静帧和指定章节的备用画面。浏览器测试使用本地服务器、实际 WebGL 渲染和模拟 GitHub 写入，覆盖作者权限、草稿、图片、发布、修改、撤下、交互、手机与降级模式。媒体测试需要 FFmpeg。

### 可选的字体和封面制作

已提交的字体是本地 WOFF2。新增演示文字后可用 `python scripts/typography.py` 刷新中文字形。脚本使用 curl 下载固定版本的 Google Fonts 并核对 SHA-256，依赖 `fonttools==4.69.1` 和 `brotli==1.2.1`。新博客文章由读者的系统中文字体排版。

封面使用 Blender Cycles、AgX、Open Image Denoise 和程序化山体。导出器从三维课程中读取车身与轮组，按材质写入顶点和法线。以下示例在站点外工作，使用 Python 3.11、`bpy==4.5.16` 和 ImageMagick。低分辨率试镜可设 `W=640 H=360 SAMPLES=3`。

```sh
site="$PWD"
mkdir -p ../vis-photos
cd ../vis-photos
node "$site/scripts/photography/export.mjs"
W=2880 H=1620 SAMPLES=64 NAME=lead python "$site/scripts/photography/dawn.py"
W=1188 H=2048 SAMPLES=59 NAME=portrait PORTRAIT=1 python "$site/scripts/photography/dawn.py"
convert lead.png -quality 91 "$site/vis/art/dawn.webp"
convert portrait.png -quality 91 "$site/vis/art/portrait.webp"
cd "$site"
```

### 可选的离线配音

已有音轨可直接使用。重录时准备 FFmpeg 和带有 libmp3lame 的编码器。从 [sherpa-onnx 模型库](https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_1.tar.bz2) 下载 Kokoro v1.1 多语言模型，在站点目录外解压。示例使用 Python 3.12 和普通话音色 3。

```sh
python3 -m venv ../voice-env
../voice-env/bin/python -m pip install sherpa-onnx==2.0.4 numpy==2.5.5 soundfile==0.14.0
../voice-env/bin/python scripts/narrate.py --model ../kokoro-multi-lang-v1_1 --cache ../voice-cache
npm run pages
npm run test:media
```

生成器依据实际采样点计算每句的时间。若调整了每句的实验参数，也要更新对应的分镜。模型、令牌、个人草稿和临时 WAV 均应留在公开站点以外。

### 来源和许可证

[传感器和模型数据说明](vis/data/NOTICE.md) · [前端库](assets/vendor/LICENSES.txt) · [字体许可](assets/fonts/) · [Kokoro](vis/audio/KOKORO-LICENSE.txt)。各章末尾列出论文、项目、发布说明与报道，并在文中区分原始数据、几何演算、公开说明和假设。

## Clip Studio

[打开 Clip](https://hova88.github.io/clip/) · [2.1 Windows x64](https://hova88.github.io/clip/install/v2.1/ClipStudio-windows-x64.exe) · [macOS Apple 芯片](https://hova88.github.io/clip/install/v2.1/ClipStudio-mac-arm64.zip) · [macOS Intel](https://hova88.github.io/clip/install/v2.1/ClipStudio-mac-x64.zip) · [Linux x64](https://hova88.github.io/clip/install/v2.1/ClipStudio-linux-x64.zip) · [Linux ARM64](https://hova88.github.io/clip/install/v2.1/ClipStudio-linux-arm64.zip) · [SHA-256](https://hova88.github.io/clip/install/v2.1/SHA256SUMS.txt) · [历史版本 2.0](https://github.com/hova88/hova88.github.io/releases/tag/clip-v2.0.0)

1. 点击「本地引擎」，按系统和处理器选择安装器。Windows 运行 exe，macOS 和 Linux 解压后打开 Clip Studio。安装器未经 Windows 签名及 Apple 公证，如设备策略限制运行，仍可使用网页模式。
2. 在本机安装页点击「安装并启动」。首次需要联网从 GitHub 下载并校验约 38–60 MB 的 FFmpeg 和 ffprobe。可以勾选登录时启动。程序只监听本机 127.0.0.1:39761。
3. 在安装器打开的网页允许连接本机，看到「引擎已连接」后拖入电影。首次换浏览器可使用「已安装，重新连接」。若浏览器拦截本机连接，打开安装器中的「本机工作台」即可离线使用。
4. 通过「引擎已连接」打开管理页，管理登录启动或退出。卸载前先取消登录启动，退出后按提示删除安装目录。

页面使用浏览器 File 接口，仅向本机提供当前文件的分块读取。关闭或切换文件会结束会话。原片、导出文件都不会发往外网。浏览器模式使用 WebCodecs 和 Mediabunny，本机引擎缺失或未连接时仍可处理浏览器支持的格式。

### 从一部电影开始

- 打开[网页版](https://hova88.github.io/clip/)会载入可直接编辑的原创示例工程《海风来信》。拖入本机电影会切换到自己的工程。点击左上角工程名可新建空白工程或打开已有工程。建议使用桌面版 Chrome 或 Edge，网页版兼容已安装的 2.0 引擎，若想将旧安装器的离线选片页升级到完整工作台，请先退出旧引擎，打开 2.1 安装器，点击「更新已安装的离线工作台」。启动偏好与媒体组件保持不变。
- 「选片」里用 I 和 O 标记入点和出点，出点帧不计入片段。左右方向键逐帧移动，Z 聚焦选段，R 循环预览，B 暂存到选段夹。选段夹只在当前页面保留。「单独导出选段」仅处理原片音画。
- 从媒体池打开文件夹，会在同一目录匹配同名外挂字幕，例如 `scene.mkv` 和 `scene.zh.srt`。可以一起拖入视频和字幕。支持 SRT、WebVTT、ASS 和 SSA 的时间与对白，ASS 特效、矢量图形、图片字幕和压缩字幕不在支持范围内。
- 在「字幕」里读取 MKV 内封文本字幕，存在轨道索引时按需读取字幕包。若有遗漏，可以完整扫描。输入关键词后，Enter 定位第一条结果，Shift + Enter 或右侧选段按钮选取整句。「随片剪入」会根据偏移和选段边界裁剪台词，加入主画面时同步带入字幕。
- 点「加入合成」或按 Enter 追加选段，或从剪辑页的媒体池拖至主轨，第一段决定合成的初始帧率与画幅。按 Shift + F 可回到所选镜头对应的原片范围。4K 长片拖动时用低分辨率预览，停下后再请求清晰画面。解码、跳转和编码速度取决于硬件、格式和关键帧间隔。

### 剪辑和导出

- 在时间线上拖动镜头排序，拖边缘裁切，按 S 分割，D 复制，Ctrl / ⌘ + Z 撤销。链接到主画面的字幕会随镜头移动和拆分。默认收起空闲轨道，可用图层按钮展开。拖动时间线上缘可调节面板高度。
- 按 C 添加字幕，T 添加文字。选择片名、章节、注解或角标模板，拖入 PNG、JPEG 或 WebP 图片，在监看器直接拖动图层。画中画从选片页加入。检查器可以调整变换、字号、颜色、效果、对齐和渐变。
- 「调色」提供六种预览、RGB 直方图和曝光、对比度、饱和度、色温、锐化、暗角。按住对比查看原片，双击滑块复位。直方图按低分辨率画面估算。监看器相机按钮可保存合成帧 PNG。
- 原声在 A1，检查器可将其分离。在「音频」中导入配乐和音效，混音台调整 A1、A2、A3 的整轨增益、静音和独听。选中音频后在检查器调节单段音量和淡入淡出。监听静音只影响预览。
- Ctrl / ⌘ + S 下载本机工程 `.clip.json`，其中保存剪辑、字幕、图文、调色和混音参数以及素材引用。保留原始文件，重新打开时按名称与大小关联。支持读取旧版工程。
- 在监看器切换横屏、竖屏、方形或宽银幕画幅。导出时可选分辨率与编码质量，勾选压制字幕或另存 SRT。若配乐或图层长于主画面，导出时可选截去超出的尾段。合成在本机重新编码为 H.264 MP4，有声音时混为立体声 AAC。预估超过 350 MB 时，使用支持「直接写入本机文件」的浏览器，或缩短合成、降低分辨率。

### 开发和验证

- 安装器使用 Go 1.23+、zip、sha256sum 构建。运行 `bash scripts/clip-desktop.sh` 打包 Windows x64、macOS Intel / Apple 芯片和 Linux x64 / ARM64。验证后将安装器及校验文件复制至 clip/install/ 下的版本目录。仅打包网页使用 `bash scripts/clip-desktop.sh bundle`，随后在 engine/desktop 中执行 `go test ./...`。
- 媒体组件来自 [ffmpeg-static b6.1.1](https://github.com/eugeneware/ffmpeg-static/releases/tag/b6.1.1)，哈希固定在 engine/desktop/tools.go。安装器不内嵌 FFmpeg。网页依赖升级后用 `node scripts/clip-vendor.mjs` 刷新。
- 保留 [旧版命令行模式](engine/README.txt) 供开发使用。更新后用 `bash scripts/clip-package.sh` 打包旧版并运行 `node tests/clip-browser.mjs`。使用 `node tests/compose-browser.mjs` 验证跨轨移动、工程关联、画中画、音频混合与写盘。
- 运行 `npm test` 验证字幕解析、时间线、工程和画幅计算。运行 `node tests/clip-studio-browser.mjs` 验证拖拽、字幕检索、图文合成、调色、保存与重开，检查 PNG 和 MP4 的实际输出像素，以及所有素材始终在本地处理。
- 更换内置样片后运行 `node scripts/clip-peaks.mjs` 重新生成媒体池和时间线的预览波形。
