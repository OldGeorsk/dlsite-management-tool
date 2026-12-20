# DLsite Tool

![DLsite Tool 作品检索台横幅](docs/IMAGE/banner-design/dlsite-tool-banner-a.png)

[English](README.md) | **简体中文**

[![Windows 10 / 11](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=flat)](#windows-快速开始)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat)](#windows-快速开始)
[![本地 Web 界面](https://img.shields.io/badge/Web%20UI-Local-2E7D32?style=flat)](#数据安全与隐私)
[![只读扫描](https://img.shields.io/badge/Scanning-Read--only-2E7D32?style=flat)](#数据安全与隐私)
[![MIT 许可证](https://img.shields.io/badge/License-MIT-546E7A?style=flat)](LICENSE)

把电脑里的 DLsite 音声收藏整理成可搜索的作品库。按标题、社团或声优找作品，也可以查看收藏统计或导出 Excel。

**[下载 DLsite Tool（ZIP）](https://github.com/OldGeorsk/dlsite-management-tool/archive/refs/heads/main.zip)**

作品记录保存在本机。扫描只读取文件夹，不会改动音声文件。

![从列表切换到画廊，搜索「雨音」并固定作品详情](docs/DEMO/v23/tour.gif)

## 界面一览

以下作品和路径均为虚构示例。点击截图查看大图。

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/02-gallery.png"><img src="docs/DEMO/v23/02-gallery.png" alt="画廊" width="100%"></a><br>
      <strong>画廊</strong><br>按封面浏览作品
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/01-library.png"><img src="docs/DEMO/v23/01-library.png" alt="列表" width="100%"></a><br>
      <strong>列表</strong><br>对比发售日、评分和销量
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/03-search.png"><img src="docs/DEMO/v23/03-search.png" alt="搜索" width="100%"></a><br>
      <strong>搜索</strong><br>输入「雨音」，从 24 部中找到 4 部
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/04-details.png"><img src="docs/DEMO/v23/04-details.png" alt="固定详情" width="100%"></a><br>
      <strong>固定详情</strong><br>一边浏览结果，一边查看作品资料
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/05-folders.png"><img src="docs/DEMO/v23/05-folders.png" alt="目录管理" width="100%"></a><br>
      <strong>目录管理</strong><br>查看已关联的目录和作品数
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/06-add.png"><img src="docs/DEMO/v23/06-add.png" alt="添加目录" width="100%"></a><br>
      <strong>添加目录</strong><br>选择音声库目录并设置首次扫描
    </td>
  </tr>
</table>

## Windows 快速开始

1. 安装 [Python 3.11 或更高版本](https://www.python.org/downloads/windows/)。安装时勾选 **Add python.exe to PATH**。电脑上已有符合要求的 Python，可以跳过这一步。
2. 下载上方的 ZIP，右键选择「全部解压缩」。
3. 打开解压后的文件夹，双击 `启动 DLsite 工具.bat`。

首次启动需要联网，工具会自动安装所需组件。浏览器打开 DLsite Tool 页面后，就可以添加收藏。

## 导入第一批作品

把 RJ 编号放在每部作品最外层的文件夹名称中，例如 `RJ00000001 作品名`。

1. 在左侧打开「目录管理」，点击「添加目录」。
2. 在文件资源管理器中打开存放多部作品的总文件夹。
3. 复制地址栏里的路径，粘贴到「音声库目录」。
4. 保留「添加后仅扫描此新目录」勾选，点击「添加目录」。如取消勾选，稍后点击「扫描新目录」。

扫描结束后，识别到的作品会出现在「作品列表」。想同时补齐官网标题、社团、声优和标签，可以在添加目录前展开扫描按钮旁的箭头，勾选「扫描后抓取官网信息」。这一步需要访问 DLsite。

<details>
<summary>功能速查（筛选、快捷键、统计和导出）</summary>

| 我想做什么 | 在哪里操作 |
| --- | --- |
| 找一部作品 | 在「作品列表」顶部的搜索框输入标题或 RJ 编号。也可按社团、声优、年份或标签筛选。 |
| 浏览收藏 | 切换「列表」或「画廊」，点击作品标题打开详情。按 ↑ / ↓ 连续浏览，Esc 关闭。宽屏可固定分屏。 |
| 排序 | 选择发售日、平均评分、评价人数或销量，点击旁边的箭头切换方向。 |
| 打开音声文件夹 | 点开作品详情，再点「打开文件夹」。如果列出了多个路径，选择要打开的一个。 |
| 补齐官网信息 | 打开「数据更新」，点击「补抓官网信息」。 |
| 查看收藏统计 | 点击左侧栏的「资料库概览」，查看统计和排行。 |
| 导出 Excel | 打开「Excel 导出」，选择「导出当前结果」或「导出全库」。 |

</details>

## 常见问题

### 双击启动文件后，浏览器没打开

确认 ZIP 已全部解压，再从解压后的文件夹双击启动文件。首次启动时请保持联网，等待组件安装完成。如果窗口提示找不到 Python，重新运行 Python 安装程序，确认版本为 3.11 或更高，并勾选 **Add python.exe to PATH**。

### 扫描结束后，列表还是空的

确认「已关联目录」中已添加并启用正确的总文件夹。检查作品最外层的文件夹名是否含有 RJ 编号。如果已经选了筛选条件，可以先点击「清除全部条件」。

### 官网信息获取失败

先确认浏览器能访问 DLsite。「设置」里的「代理」栏默认填了 `http://127.0.0.1:7892`。如果你没有在这个地址运行代理，清空代理栏后再试。如果你使用代理，填入实际可用的地址。仍然失败时，可以在任务进度或作品记录里查看原因。

<details>
<summary>RJ 文件夹命名和 Everything 目录联想</summary>

- 文件夹名称包含 `RJ` 加 6～9 位数字即可，大小写不限。编号可以放在作品名之前或之后。
- 同一部作品放在多个位置时，工具会合并同一 RJ 的作品记录，并保留所有已找到的路径。
- Everything 只用于目录联想和辅助定位。启用联动需要运行支持 IPC 的 Everything 正式版，使用默认未命名实例。没有运行 Everything 时，可以手动输入目录路径。

</details>

## 数据安全与隐私

工具在本机运行，无需注册账号。扫描、搜索和统计都在本地完成。补齐官网信息和刷新销量与评价时会访问 DLsite，浏览器也会按需加载作品封面。本项目与 DLsite 官方无关联。

<details>
<summary>数据保存位置和备份方法</summary>

- 作品资料库保存在项目文件夹下的 `data/dlsite_tool.sqlite3`。
- 导出的 Excel 保存在 `exports/dlsite_works.xlsx`。如需保留不同版本，请另存副本。
- 备份前，等扫描或数据更新结束，再关闭工具。随后把整个 `data/` 文件夹复制到备份位置。

</details>

## 开发者资料

开发者启动、维护、测试和本地数据位置见[项目目录索引](docs/PROJECT-STRUCTURE.md)。SDK 文件与来源见 [Everything SDK 说明](vendor/everything-sdk/SOURCE.md)。

本项目采用 [MIT 许可证](LICENSE)。随附的 Everything SDK 适用其[附带的许可证和声明](vendor/everything-sdk/LICENSE.txt)。
