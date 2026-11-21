// Requires Playwright, Chrome, and a Python with openpyxl, like the other browser checks.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright');

const fixture = `
from pathlib import Path
from tempfile import TemporaryDirectory
import server

with TemporaryDirectory() as folder:
    server.DB_PATH = Path(folder) / 'works.sqlite3'
    server.serve_web_ui(0, lambda url: print(url, flush=True) or True)
`;

async function main() {
  const child = spawn(process.env.STATS_PYTHON || 'python', ['-B', '-c', fixture], {
    cwd: require('node:path').resolve(__dirname, '..'), stdio: ['ignore', 'pipe', 'inherit'],
  });
  const stopped = once(child, 'exit');
  const lines = createInterface({ input: child.stdout });
  let browser;
  try {
    const [url] = await once(lines, 'line', { signal: AbortSignal.timeout(5000) });
    browser = await chromium.launch({ channel: process.env.STATS_BROWSER || 'chrome' });
    const context = await browser.newContext();
    const works = await context.newPage();
    const overview = await context.newPage();
    const connected = (tab) => tab.waitForResponse(response =>
      response.url() === `${url}/api/web-ui` && response.ok());
    await Promise.all([connected(works), works.goto(url)]);
    await Promise.all([connected(works), works.reload()]);
    await Promise.all([connected(works), works.locator('.page-nav a[href="/stats"]').click()]);
    await Promise.all([connected(overview), overview.goto(`${url}/stats`)]);
    await overview.close();
    await delay(5500);
    assert.equal(child.exitCode, null, 'The background tab keeps the local server alive');
    const autoStopped = once(child, 'exit', { signal: AbortSignal.timeout(12000) });
    await works.close();
    assert.deepEqual(await autoStopped, [0, null]);
    await assert.rejects(fetch(url));
    console.log('WebUI refresh, navigation, multiple tabs, and automatic server exit passed.');
  } finally {
    await browser?.close();
    if (child.exitCode === null) child.kill();
    await stopped;
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
