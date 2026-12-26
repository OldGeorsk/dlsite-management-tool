<p align="center">
  <img src="docs/IMAGE/dl-shelf.svg" width="224" alt="DL Shelf">
</p>

**English** | [简体中文](README.zh-CN.md)

[![Windows 10 / 11](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=flat)](#windows-quick-start)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat)](#windows-quick-start)
[![Local Web UI](https://img.shields.io/badge/Web%20UI-Local-2E7D32?style=flat)](#data-safety-and-privacy)
[![Read-only scanning](https://img.shields.io/badge/Scanning-Read--only-2E7D32?style=flat)](#data-safety-and-privacy)
[![License: MIT](https://img.shields.io/badge/License-MIT-546E7A?style=flat)](LICENSE)

Turn the DLsite audio collection on your computer into a searchable library. Find works by title, circle, or voice actor, view library statistics, or export to Excel.

**[Download DL Shelf (ZIP)](https://github.com/OldGeorsk/dl-shelf/archive/refs/heads/main.zip)**

<img src="docs/IMAGE/dl-shelf-divider.svg" width="100%" alt="">

## Five steps to playback

Fictional library · Tap any preview to open the 2K GIF

**01**  Open **Folders** in the sidebar and click **Add Folder**.

<p align="center">
  <a href="docs/DEMO/v32/en/1.gif"><img src="docs/DEMO/v35/en/1.avif" width="800" alt="Open Folders"></a>
</p>

**02**  For `D:\Audio\RJ900000001`, paste the parent path `D:\Audio`.

<p align="center">
  <a href="docs/DEMO/v32/en/2.gif"><img src="docs/DEMO/v35/en/2.avif" width="800" alt="Paste the parent folder path"></a>
</p>

**03**  Leave **Scan only this new folder after adding** checked and click **Add and scan**. If you see an overlap warning, check the parent and child paths before confirming.

<p align="center">
  <a href="docs/DEMO/v32/en/3.gif"><img src="docs/DEMO/v35/en/3.avif" width="800" alt="Add and scan"></a>
</p>

**04**  Search for `RJ900000001` in Gallery and click the title.

<p align="center">
  <a href="docs/DEMO/v32/en/4.gif"><img src="docs/DEMO/v35/en/4.avif" width="800" alt="Find and open a work"></a>
</p>

**05**  Click **Play**, select a track and use **−** to minimize the player.

<p align="center">
  <a href="docs/DEMO/v32/en/5.gif"><img src="docs/DEMO/v35/en/5.avif" width="800" alt="Play a local track"></a>
</p>

## Browse the library

List → Gallery → Search for 雨音 (rain) → Pin panel → ↓ for the next work

<p align="center">
  <a href="docs/DEMO/v32/en/browse.gif"><img src="docs/DEMO/v35/en/browse.avif" width="800" alt="Switch to Gallery, search for 雨音, pin the panel and press ↓ for the next work"></a>
</p>

<img src="docs/IMAGE/dl-shelf-divider.svg" width="100%" alt="">

## Windows Quick Start

1. Install [Python 3.11 or later](https://www.python.org/downloads/windows/). Select **Add python.exe to PATH** during installation. If you already have a supported version of Python installed, skip this step.
2. Download the ZIP above, right-click it, and choose **Extract All**.
3. Open the extracted folder and double-click `启动 DLsite 工具.bat`.

The first launch needs an internet connection to install the required components automatically. You can start adding your collection when DL Shelf opens in your browser.

Include the RJ number in each work’s outermost folder name. For titles, circles and voice actors, enable **Fetch official information after scanning** when adding a folder.

After adding works to an existing folder, open **Folders** and click the scan icon on its row or **Scan all enabled**. The adjacent menu can scan just the pending folders.

<details>
<summary>Feature guide (filters, shortcuts, statistics, and exports)</summary>

- **Check folders** — Expand a drive and click a folder name to see its works. Filter by pending, offline, failed or disabled. A folder may match multiple statuses. Filters only affect the display. Click **Refresh status** after reconnecting a drive.
- **Find a work** — Enter its title or RJ number in the search box at the top of the **Works** page. You can also filter by circle, voice actor, year, or tag.
- **Browse my collection** — Choose **List** or **Gallery** and click a title. Use ↑ / ↓ to browse, Esc to close, or **Pin panel** on wide screens.
- **Listen while browsing** — Select **Play** in a work’s details and choose a track. Click **−** to minimize the player. Click the subtitles or track name to expand it. Browsing another work keeps the current track playing until you choose a new one.
- **Sort works** — Select release date, average rating, rating count or sales. Click the adjacent arrow to reverse the order.
- **Open an audio folder** — Open the work details and click **Open Folder**. If several folders are listed, choose one.
- **Fill in official information** — Open **Update Data** and click **Fetch Missing Metadata**.
- **See library statistics** — Click **Library Overview** in the left sidebar to see statistics and rankings.
- **Export to Excel** — Open **Export Excel** and choose **Export Current Results** or **Export Full Library**.

</details>

<img src="docs/IMAGE/dl-shelf-divider.svg" width="100%" alt="">

## Common Questions

### My browser did not open after I double-clicked the launcher

Make sure you extracted the entire ZIP, then double-click the launcher in the extracted folder. Stay online during the first launch and wait for setup to finish. If the launcher cannot find Python, run the Python installer again. Install version 3.11 or later and select **Add python.exe to PATH**.

### The list is empty after scanning

Under **Linked Folders**, make sure you added and enabled the correct parent folder. Check that each work's outermost folder contains its RJ number. If you have filters selected, try **Clear All Filters**.

### DLsite information could not be retrieved

First, check whether you can open DLsite in your browser. The **Proxy** field under **Settings** is prefilled with `http://127.0.0.1:7892`. If you are not running a proxy at that address, clear the field and try again. If you use a proxy, enter its actual address. If the request still fails, check the task progress or the work record for the reason.

<details>
<summary>RJ folder names</summary>

- Folder names are recognized when they contain `RJ` followed by 6 to 9 digits, in any letter case. The number can appear before or after the work title.
- If the same RJ number appears in multiple locations, the tool combines them into one work record and keeps all known paths.
- If a work has moved, click its missing path and enter the new folder path. The folder name must contain the same RJ number. The original path stays on record.
- In **Folders**, choose **Clean up missing paths** beside a legacy folder. Review the counts before confirming. The tool removes only missing path records for works with another verified folder. Files and works are preserved.

</details>

## Data Safety and Privacy

The tool runs locally and requires no account. Scanning, searching, and statistics run on your computer. Metadata, sales, ratings and on-demand official cover requests contact DLsite. Cover matching runs locally without uploading your images. This project is not affiliated with DLsite.

In work details, choose **Change cover** to select a picture from the work folder, import a file or restore automatic matching. Folder images are referenced by path. Imports are copied into the library. JPEG, PNG, WebP and BMP are supported up to 32 MB and 40 megapixels per file.

Use **Settings → Cover cache** to check usage, adjust the default 1 GB limit, clear selected categories or fill the cache. The tool reuses matching high-resolution local images. Clearing the cache preserves original files, imported copies and cover choices. You can omit `data/dlsite_tool.covers.sqlite3` from backups.

<details>
<summary>Where data is stored and how to back it up</summary>

- Your library is stored in `data/dlsite_tool.sqlite3` inside the project folder.
- Excel exports are saved to `exports/dlsite_works.xlsx`. Save a separate copy if you want to keep older exports.
- Before backing up, wait for scans or updates to finish and close the tool. Copy the entire `data/` folder to your backup location.

</details>

<img src="docs/IMAGE/dl-shelf-divider.svg" width="100%" alt="">

## Developer Documentation

See the [project structure guide](docs/PROJECT-STRUCTURE.md) for developer setup, maintenance, tests, and local data locations.

This project is licensed under the [MIT License](LICENSE).
