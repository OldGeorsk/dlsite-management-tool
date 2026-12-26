<p align="center">
  <img src="docs/IMAGE/dl-shelf.svg" width="224" alt="DL Shelf">
</p>

[English](README.md) | **简体中文**

[![Windows 10 / 11](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=flat)](#windows-快速开始)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat)](#windows-快速开始)
[![本地 Web 界面](https://img.shields.io/badge/Web%20UI-Local-2E7D32?style=flat)](#数据安全与隐私)
[![只读扫描](https://img.shields.io/badge/Scanning-Read--only-2E7D32?style=flat)](#数据安全与隐私)
[![MIT 许可证](https://img.shields.io/badge/License-MIT-546E7A?style=flat)](LICENSE)

把电脑里的 DLsite 音声收藏整理成可搜索的作品库。按标题、社团或声优找作品，也可以查看收藏统计或导出 Excel。

**[下载 DL Shelf（ZIP）](https://github.com/OldGeorsk/dl-shelf/archive/refs/heads/main.zip)**

<img src="docs/IMAGE/dl-shelf-divider.svg" width="100%" alt="">

## 五步上手

虚构作品演示 · 点图查看 2K GIF

**01**  左侧打开「目录管理」，点「添加目录」。

<p align="center">
  <a href="docs/DEMO/v32/zh-CN/1.gif"><img src="docs/DEMO/v35/zh-CN/1.avif" width="800" alt="打开目录管理"></a>
</p>

**02**  作品在 `D:\Audio\RJ900000001`，粘贴上一级路径 `D:\Audio`。

<p align="center">
  <a href="docs/DEMO/v32/zh-CN/2.gif"><img src="docs/DEMO/v35/zh-CN/2.avif" width="800" alt="粘贴总文件夹路径"></a>
</p>

**03**  保留「添加后仅扫描此新目录」勾选，点「添加并扫描」。如果提示目录重叠，请先核对父子路径。

<p align="center">
  <a href="docs/DEMO/v32/zh-CN/3.gif"><img src="docs/DEMO/v35/zh-CN/3.avif" width="800" alt="添加并扫描"></a>
</p>

**04**  在画廊搜索 `RJ900000001`，点标题查看详情。

<p align="center">
  <a href="docs/DEMO/v32/zh-CN/4.gif"><img src="docs/DEMO/v35/zh-CN/4.avif" width="800" alt="搜索并打开作品"></a>
</p>

**05**  点「播放」选音轨，用「−」收起播放器。

<p align="center">
  <a href="docs/DEMO/v32/zh-CN/5.gif"><img src="docs/DEMO/v35/zh-CN/5.avif" width="800" alt="直接播放本地音轨"></a>
</p>

## 怎样浏览作品库

列表 → 画廊 → 搜索「雨音」 → 固定分屏 → 按 ↓ 切换作品

<p align="center">
  <a href="docs/DEMO/v32/zh-CN/browse.gif"><img src="docs/DEMO/v35/zh-CN/browse.avif" width="800" alt="从列表切换到画廊，搜索「雨音」，固定分屏后按 ↓ 浏览下一部作品"></a>
</p>

<img src="docs/IMAGE/dl-shelf-divider.svg" width="100%" alt="">

## Windows 快速开始

1. 安装 [Python 3.11 或更高版本](https://www.python.org/downloads/windows/)。安装时勾选 **Add python.exe to PATH**。电脑上已有符合要求的 Python，可以跳过这一步。
2. 下载上方的 ZIP，右键选择「全部解压缩」。
3. 打开解压后的文件夹，双击 `启动 DLsite 工具.bat`。

首次启动需要联网，工具会自动安装所需组件。浏览器打开 DL Shelf 页面后，就可以添加收藏。

每部作品的最外层文件夹名需包含 RJ 编号。想补齐标题、社团和声优，可在添加目录时勾选「扫描后抓取官网信息」。

往已有目录放入新作品后，在「目录管理」点击该行的扫描图标，或点「扫描全部启用目录」。旁边的下拉菜单可以只扫描待扫目录。

<details>
<summary>功能速查（筛选、快捷键、统计和导出）</summary>

- **检查目录** — 展开盘符，点击目录名查看作品。可按待扫描、离线、扫描失败或已停用筛选。同一目录可能符合多种状态，筛选只改变显示范围。重新接入硬盘后点「刷新状态」。
- **找一部作品** — 在「作品列表」顶部的搜索框输入标题或 RJ 编号。也可按社团、声优、年份或标签筛选。
- **浏览收藏** — 切换「列表」或「画廊」，点击作品标题打开详情。按 ↑ / ↓ 连续浏览，Esc 关闭。宽屏可固定分屏。
- **边听边浏览** — 在作品详情点「播放」并选轨。点播放器右上角的「−」收起，点底栏字幕或曲名展开。浏览其他作品时，选中新音轨才会切换。
- **排序** — 选择发售日、平均评分、评价人数或销量，点击旁边的箭头切换方向。
- **打开音声文件夹** — 点开作品详情，再点「打开文件夹」。如果列出了多个路径，选择要打开的一个。
- **补齐官网信息** — 打开「数据更新」，点击「补抓官网信息」。
- **查看收藏统计** — 点击左侧栏的「资料库概览」，查看统计和排行。
- **导出 Excel** — 打开「Excel 导出」，选择「导出当前结果」或「导出全库」。

</details>

<img src="docs/IMAGE/dl-shelf-divider.svg" width="100%" alt="">

## 常见问题

### 双击启动文件后，浏览器没打开

确认 ZIP 已全部解压，再从解压后的文件夹双击启动文件。首次启动时请保持联网，等待组件安装完成。如果窗口提示找不到 Python，重新运行 Python 安装程序，确认版本为 3.11 或更高，并勾选 **Add python.exe to PATH**。

### 扫描结束后，列表还是空的

确认「已关联目录」中已添加并启用正确的总文件夹。检查作品最外层的文件夹名是否含有 RJ 编号。如果已经选了筛选条件，可以先点击「清除全部条件」。

### 官网信息获取失败

先确认浏览器能访问 DLsite。「设置」里的「代理」栏默认填了 `http://127.0.0.1:7892`。如果你没有在这个地址运行代理，清空代理栏后再试。如果你使用代理，填入实际可用的地址。仍然失败时，可以在任务进度或作品记录里查看原因。

<details>
<summary>RJ 文件夹命名</summary>

- 文件夹名称包含 `RJ` 加 6～9 位数字即可，大小写不限。编号可以放在作品名之前或之后。
- 同一部作品放在多个位置时，工具会合并同一 RJ 的作品记录，并保留所有已找到的路径。
- 如果作品已移动，打开失效路径后可手动补充新路径。新目录名须含相同的 RJ 编号，旧路径会保留。
- 在「目录管理」的历史目录旁点击「清理失效路径」，核对数量后确认。仅当同一 RJ 还有其他可用目录时，才会移除已确认失效的路径记录。作品和磁盘文件均保留。

</details>

## 数据安全与隐私

工具在本机运行，无需注册账号。扫描、搜索和统计都在本地完成。补齐官网信息、刷新销量与评价以及按需获取官网封面时会访问 DLsite。封面比对在本机完成，不上传本地图片。本项目与 DLsite 官方无关联。

打开作品详情，选择「更换封面」可指定作品目录中的图片、从电脑导入或恢复自动匹配。目录内的图片只记录位置，外部导入会在资料库中保存独立副本。支持 JPEG、PNG、WebP 和 BMP，单张不超过 32 MB 和 4000 万像素。

「设置 → 封面缓存」可以查看占用、调整默认 1 GB 上限、分类清理或手动补齐。优先复用与官网一致的本地高清图。清理只影响可重建的缓存，不会删除作品原图、导入副本或选图记录。备份时可以跳过 `data/dlsite_tool.covers.sqlite3`。

<details>
<summary>数据保存位置和备份方法</summary>

- 作品资料库保存在项目文件夹下的 `data/dlsite_tool.sqlite3`。
- 导出的 Excel 保存在 `exports/dlsite_works.xlsx`。如需保留不同版本，请另存副本。
- 备份前，等扫描或数据更新结束，再关闭工具。随后把整个 `data/` 文件夹复制到备份位置。

</details>

<img src="docs/IMAGE/dl-shelf-divider.svg" width="100%" alt="">

## 开发者资料

开发者启动、维护、测试和本地数据位置见[项目目录索引](docs/PROJECT-STRUCTURE.md)。

本项目采用 [MIT 许可证](LICENSE)。
