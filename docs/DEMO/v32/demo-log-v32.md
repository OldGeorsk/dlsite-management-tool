# README motion · v32

两种语言通过 Playwright 从当前静态页面重新采集，全部请求在本地拦截。虚构作品、封面、目录和播放状态仅供演示。五步分别为 4.2、3.6、4.4、4.6、5 秒。主页 9.6 秒，跨状态渐显 380 ms。扫描时间经过压缩，新增数量是演示标注。

Remotion 生成缓动与弹性曲线。镜头按贝塞尔曲线推进，指针与标注使用阻尼缓停，标签随目标投影。以 1280 × 800 布局和 3.25 倍像素密度采集 4160 × 2600 PNG。镜头范围为 1–1.6 倍，Python 直接从原图合成 2560 × 1600 的 60 fps 帧流，FFmpeg 采样至 25 fps。黄色单线使用柔和阴影，录制时隐藏控件焦点环。

在仓库根目录执行。需要 Windows 微软雅黑、Python 的 Pillow、NumPy、OpenCV、Playwright 和对应的 Chromium，以及 Node 和 FFmpeg。工具仅用于制作演示。

~~~powershell
npm install --prefix reports/timing --ignore-scripts remotion@4.0.551 react react-dom
$env:NODE_PATH=(Resolve-Path reports/timing/node_modules).Path
python docs/DEMO/v32/capture.py
python docs/DEMO/v32/render.py
python docs/DEMO/v32/verify.py
~~~
