# DL Shelf README previews

The centered 800 × 500 animated AVIFs scale down with the README column. Each links to the original 2560 × 1600 GIF. Timing remains 25 fps. Animated AVIF requires a compatible browser.

From the repository root, run `python docs/DEMO/v35/encode.py` with FFmpeg 7.1 and libaom. Run `python docs/DEMO/v35/check_browser.py 3` with Python, markdown-it-py, AVIF-enabled Pillow, Playwright and Chromium. These are offline authoring tools.

The browser check serves local Markdown, logo and previews with GitHub-like image sizing. It excludes external badges and GitHub infrastructure. It prints the viewport, language, run, image count, size and overflow checks, displayed width, first preview download, last preview download and decode completion in milliseconds from navigation. It checks motion on the first mobile preview and decodes all animation frames separately.

At 10 Mbps down and 80 ms latency, the 16 cold-cache runs took 1.274–1.304 s through image decode. This measures the local fixture only. Slower networks and different clients may exceed 1.5 s.
