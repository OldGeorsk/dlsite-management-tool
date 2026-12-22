# DLsite Tool

![DLsite Tool audio library](docs/IMAGE/banner-design/dlsite-tool-banner-a.png)

**English** | [简体中文](README.zh-CN.md)

[![Windows 10 / 11](https://img.shields.io/badge/Windows-10%20%2F%2011-0078D4?style=flat)](#windows-quick-start)
[![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat)](#windows-quick-start)
[![Local Web UI](https://img.shields.io/badge/Web%20UI-Local-2E7D32?style=flat)](#data-safety-and-privacy)
[![Read-only scanning](https://img.shields.io/badge/Scanning-Read--only-2E7D32?style=flat)](#data-safety-and-privacy)
[![License: MIT](https://img.shields.io/badge/License-MIT-546E7A?style=flat)](LICENSE)

Turn the DLsite audio collection on your computer into a searchable library. Find works by title, circle, or voice actor, view library statistics, or export to Excel.

**[Download DLsite Tool (ZIP)](https://github.com/OldGeorsk/dlsite-management-tool/archive/refs/heads/main.zip)**

Your library records stay on your computer. Scanning reads your folders without changing your audio files.

![Switch to Gallery, search for rain sounds, and pin a work’s details](docs/DEMO/v23/en/tour.gif)

## Explore the library

The works and paths shown here are fictional. Click any screenshot to enlarge it.

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/en/02-gallery.png"><img src="docs/DEMO/v23/en/02-gallery.png" alt="Gallery" width="100%"></a><br>
      <strong>Gallery</strong><br>Browse by cover art
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/en/01-library.png"><img src="docs/DEMO/v23/en/01-library.png" alt="List" width="100%"></a><br>
      <strong>List</strong><br>Compare release dates, ratings, and sales
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/en/03-search.png"><img src="docs/DEMO/v23/en/03-search.png" alt="Search" width="100%"></a><br>
      <strong>Search</strong><br>Find 4 of 24 works with 雨音 (rain sounds)
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/en/04-details.png"><img src="docs/DEMO/v23/en/04-details.png" alt="Pinned details" width="100%"></a><br>
      <strong>Pinned details</strong><br>Keep a work in view as you browse
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/en/05-folders.png"><img src="docs/DEMO/v23/en/05-folders.png" alt="Folders" width="100%"></a><br>
      <strong>Folders</strong><br>Check linked folders and work counts
    </td>
    <td width="50%" align="center" valign="top">
      <a href="docs/DEMO/v23/en/06-add.png"><img src="docs/DEMO/v23/en/06-add.png" alt="Add Folder" width="100%"></a><br>
      <strong>Add Folder</strong><br>Choose a folder and when to scan it
    </td>
  </tr>
</table>

## Windows Quick Start

1. Install [Python 3.11 or later](https://www.python.org/downloads/windows/). Select **Add python.exe to PATH** during installation. If you already have a supported version of Python installed, skip this step.
2. Download the ZIP above, right-click it, and choose **Extract All**.
3. Open the extracted folder and double-click `启动 DLsite 工具.bat`.

The first launch needs an internet connection to install the required components automatically. You can start adding your collection when DLsite Tool opens in your browser.

## Import Your First Works

Put the RJ number in the outermost folder name for each work, for example `RJ00000001 Work Title`.

1. Open **Folders** in the sidebar and click **Add Folder**.
2. In File Explorer, open the parent folder that holds your work folders.
3. Copy the path from the address bar and paste it into **Audio Library Folder**.
4. Leave **Scan only this new folder after adding** checked and click **Add Folder**. If you clear the checkbox, click **Scan New** later.

When the scan finishes, recognized works appear under **Works**. To fill in official titles, circles, voice actors, and tags at the same time, open the arrow beside the scan button and select **Fetch official information after scanning** before adding the folder. This step needs access to DLsite.

<details>
<summary>Feature guide (filters, shortcuts, statistics, and exports)</summary>

| I want to | Where to find it |
| --- | --- |
| Find a work | Enter its title or RJ number in the search box at the top of the **Works** page. You can also filter by circle, voice actor, year, or tag. |
| Browse my collection | Choose **List** or **Gallery** and click a title. Use ↑ / ↓ to browse, Esc to close, or **Pin panel** on wide screens. |
| Listen while browsing | Select **Play** in a work’s details and choose a track. Click **−** to minimize the player. Click the subtitles or track name to expand it. Browsing another work keeps the current track playing until you choose a new one. |
| Sort works | Select release date, average rating, rating count or sales. Click the adjacent arrow to reverse the order. |
| Open an audio folder | Open the work details and click **Open Folder**. If several folders are listed, choose one. |
| Fill in official information | Open **Update Data** and click **Fetch Missing Metadata**. |
| See library statistics | Click **Library Overview** in the left sidebar to see statistics and rankings. |
| Export to Excel | Open **Export Excel** and choose **Export Current Results** or **Export Full Library**. |

</details>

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

The tool runs locally and requires no account. Scanning, searching, and statistics run on your computer. Fetching official information or refreshing sales and ratings contacts DLsite, and your browser loads cover images as needed. This project is not affiliated with DLsite.

<details>
<summary>Where data is stored and how to back it up</summary>

- Your library is stored in `data/dlsite_tool.sqlite3` inside the project folder.
- Excel exports are saved to `exports/dlsite_works.xlsx`. Save a separate copy if you want to keep older exports.
- Before backing up, wait for scans or updates to finish and close the tool. Copy the entire `data/` folder to your backup location.

</details>

## Developer Documentation

See the [project structure guide](docs/PROJECT-STRUCTURE.md) for developer setup, maintenance, tests, and local data locations.

This project is licensed under the [MIT License](LICENSE).
