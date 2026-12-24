# README motion · v32

两种语言沿用 v31 虚构界面关键帧。五步分别为 4.2、3.6、4.4、4.6、5 秒。主页 9.6 秒，跨状态渐显 380 ms。扫描时间经过压缩，新增数量是演示标注。

Remotion 生成缓动与弹性曲线。镜头按贝塞尔曲线推进，指针与标注使用阻尼缓停，标签随目标投影。Python 合成 768 × 480 的 60 fps 帧流，FFmpeg 采样至 25 fps。保留 v31 作为重渲染输入。

在仓库根目录执行。需要 Windows 微软雅黑、Python 的 Pillow、NumPy、OpenCV，以及 Node 和 FFmpeg。工具仅用于制作演示。

~~~powershell
npm install --prefix reports/timing --ignore-scripts remotion@4.0.551 react react-dom
$env:NODE_PATH=(Resolve-Path reports/timing/node_modules).Path
python docs/DEMO/v32/render.py
python docs/DEMO/v32/verify.py
~~~
