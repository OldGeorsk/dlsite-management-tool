// Uses an existing Playwright and Python with openpyxl. The real HTTP app uses only a temporary database.
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const readline = require('node:readline');
const { chromium } = require('playwright');

const python = process.env.STATS_PYTHON || 'python';
const root = path.resolve(__dirname, '..');
const tempRoot = fs.realpathSync(os.tmpdir());
const tmp = fs.mkdtempSync(path.join(tempRoot, 'dlsite-works-ui-'));
const publicCover = process.env.WORKS_PUBLIC_COVER;
const serverCode = `
import sys
from pathlib import Path
from dlsite_tool.models import Work
import server

from PIL import Image
download = server.covers.download
def mock_download(url, proxy, cancel=None):
    if not url.startswith("https://covers.example.invalid/"):
        return download(url, proxy, cancel)
    sizes = {"wide": (120,50), "square": (60,60), "tall": (50,120)}
    shape = Path(url).stem
    if shape not in sizes:
        raise OSError("fixture unavailable")
    return Image.new("RGB", sizes[shape], "#485bc7")
server.covers.download = mock_download
folder = Path(sys.argv[1])
server.DB_PATH = folder / 'works.sqlite3'
server.EXPORT_DIR = folder / 'exports'
with server.Store(server.DB_PATH) as store:
    for i in range(1, 31):
        rj = 'RJ329940' if i == 30 and sys.argv[2] else f'RJ{i:06d}'
        images = ['wide', 'square', 'tall', 'broken', '']
        shape = images[(i - 1) % len(images)]
        cover = (sys.argv[2] if i == 30 and sys.argv[2] else
                 f'https://covers.example.invalid/{shape}.svg' if shape else '')
        work = Work(rj=rj, local_title=f'Local {rj}', official_title=f'作品 {rj} ' + '長い日本語の作品名' * 6,
                    circle='ABC'[i % 3], voice_actors='林 / 森' if i == 3 else '林' if i <= 20 else '森',
                    tags=' '.join(f'タグ{n}' for n in range({1: 0, 2: 5, 3: 6, 4: 8}.get(i, 1))),
                    release_date=f'{2024 + i % 2}年01月01日',
                    fetch_status='失败' if i == 13 else '成功',
                    failure_reason='Synthetic failure reason' if i == 13 else '',
                    work_url=f'https://www.dlsite.com/home/work/=/product_id/{rj}.html',
                    cover_url=cover, local_paths=[f'example/{rj}/original', f'backup/{rj}/' + 'long-folder-name' * 15])
        store.upsert_scanned([work])
        store.update_metadata(work)
        work.rating_count = i
        work.rating_average = 4.5
        work.sales_count = i * 10
        store.update_metrics(work)

with server.ThreadingHTTPServer(('127.0.0.1', 0), server.AppHandler) as httpd:
    print(httpd.server_port, flush=True)
    httpd.serve_forever()
`;

const waitLoaded = (page) => page.locator('#worksScroll[aria-busy="false"]').waitFor();
const rows = (page) => page.locator('#worksBody tr[data-work-row]');
const scanPath = path.join(tmp, 'scan-a');

async function startServer() {
  const child = spawn(python, ['-B', '-c', serverCode, tmp, publicCover || ''], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  const ready = readline.createInterface({ input: child.stdout });
  let errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  const port = await new Promise((resolve, reject) => {
    ready.once('line', value => resolve(Number(value)));
    child.once('error', reject);
    child.once('exit', () => reject(new Error(errors || 'Temporary server exited')));
  });
  return { child, url: `http://127.0.0.1:${port}` };
}

async function exportFile(page, selector, workIds, lang) {
  await page.click('#exportMenu');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
  await page.keyboard.press('Escape');
  const output = path.join(tmp, 'download.xlsx');
  await download.saveAs(output);
  const actual = execFileSync(python, ['-X', 'utf8', '-B', '-c', `
import json, sys
from openpyxl import load_workbook
book = load_workbook(sys.argv[1], read_only=True)
rows = list(book.active.values)
print(json.dumps([rows[0][0], [row[0] for row in rows[1:]]]))
book.close()
`, output], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(actual), [lang, workIds]);
}

async function checkWorkViews(page) {
  const row = (id) => rows(page).filter({ has: page.locator(`[data-work-title="RJ00000${id}"]`) });
  for (const [id, tags, hasToggle] of [[1, 0, false], [2, 5, false], [3, 5, true], [4, 5, true]]) {
    assert.equal(await row(id).locator('.work-tag').count(), tags);
    assert.equal(await row(id).locator('[data-tags-toggle]').count(), Number(hasToggle));
  }
  await row(3).locator('[data-tags-toggle]').click();
  assert.equal(await row(3).locator('.work-tag').count(), 6);
  assert.equal(await row(4).locator('.work-tag').count(), 5);
  await row(3).locator('[data-tags-toggle]').click();
  await row(4).locator('[data-tags-toggle]').click();
  assert.equal(await row(4).locator('.work-tag').count(), 8);
  await row(4).locator('[data-tags-toggle]').click();
  assert.match(await row(1).textContent(), /2025年01月01日.*评分\s+4\.50.*总售出数\s+10/s);
  assert.equal(await row(5).locator('.row-rj > span:last-child').textContent(), 'RJ000005');

  await page.locator('#worksScroll').focus();
  await page.keyboard.press('/');
  assert.ok(await page.locator('#searchInput').evaluate(input => document.activeElement === input));
  await page.keyboard.press('/');
  assert.equal(await page.locator('#searchInput').inputValue(), '/');
  await page.locator('#searchInput').fill('');
  await page.waitForTimeout(280);
  await waitLoaded(page);

  await page.locator('#pageNumber').fill('2');
  await page.locator('#pageJump button').click();
  const secondPage = await rows(page).evaluateAll(nodes => nodes.map(node => node.dataset.workRow));
  await page.click('[data-view="gallery"]');
  const cards = page.locator('#worksGallery .work-card');
  assert.deepEqual(await cards.evaluateAll(nodes => nodes.map(node => node.dataset.workRow)), secondPage);
  const cover = cards.first().locator('.work-cover');
  assert.ok(Math.abs(await cover.evaluate(node => node.offsetWidth / node.offsetHeight) - 4 / 3) < 0.025);
  if (process.env.WORKS_SCREENSHOTS) {
    await page.screenshot({ path: path.join(process.env.WORKS_SCREENSHOTS, 'gallery-desktop.png') });
  }
  const trigger = cards.first().locator('.work-title');
  await cards.first().locator('.card-credits').click();
  await page.locator('#workDetails[open]').waitFor();
  assert.equal(await page.locator('#detailRj').textContent(), secondPage[0]);
  await page.locator('#openFolder').click();
  await page.locator('#pathChoiceHint').waitFor();
  assert.ok(await page.locator('#detailPaths button').first().evaluate(node => node === document.activeElement));
  await page.keyboard.press('Escape');
  await page.waitForFunction(rj => document.activeElement?.dataset.workTitle === rj, secondPage[0]);
  assert.equal(await trigger.isVisible(), true);
  assert.match(await page.locator('#pageCount').textContent(), /2 \/ 3/);
  await page.click('[data-view="list"]');
  assert.deepEqual(await rows(page).evaluateAll(nodes => nodes.map(node => node.dataset.workRow)), secondPage);
  for (const size of ['20', '50', '12']) {
    await page.selectOption('#pageSize', size);
    assert.match(await page.locator('#pageCount').textContent(), /第 1 /);
    assert.equal(await rows(page).count(), Math.min(Number(size), 30));
  }

  const layout = await page.evaluate(() => {
    const first = document.querySelector('.topbar');
    const filters = document.querySelector('.search-workbench');
    const footer = document.querySelector('.works-footer');
    const pagination = document.querySelector('#pagination');
    const scroll = document.querySelector('#worksScroll');
    const before = [first, filters, footer].map(node => node.getBoundingClientRect().top);
    const footerRect = footer.getBoundingClientRect();
    const pageRect = pagination.getBoundingClientRect();
    scroll.scrollTop = 350;
    return {
      controlsStay: [first, filters, footer].every((node, i) => node.getBoundingClientRect().top === before[i]),
      footerVisible: footerRect.top >= 0 && footerRect.bottom <= window.innerHeight && pageRect.height > 0 && pageRect.bottom <= window.innerHeight,
      scroll: scroll.scrollTop,
    };
  });
  assert.ok(layout.controlsStay && layout.footerVisible && layout.scroll > 0);
  const belowFold = page.locator('[data-work-title="RJ000011"]');
  await belowFold.scrollIntoViewIfNeeded();
  const scroll = page.locator('#worksScroll');
  const savedPosition = await scroll.evaluate(node => node.scrollTop);
  assert.ok(savedPosition > 0);
  await belowFold.click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.dataset.workTitle === 'RJ000011');
  assert.equal(await scroll.evaluate(node => node.scrollTop), savedPosition);
  await page.locator('#worksScroll').evaluate(node => { node.scrollTop = 0; });
}

function modifyPaths(rj, newPath) {
  execFileSync(python, ['-B', '-c', `
import sys
from dlsite_tool.db import Store
with Store(sys.argv[1]) as store:
    assert store.add_path(sys.argv[2], sys.argv[3])
`, path.join(tmp, 'works.sqlite3'), rj, newPath], { cwd: root });
}

async function layout(page, width, title) {
  await page.setViewportSize({ width, height: 900 });
  const sizes = await page.evaluate(() => ({
    client: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
    sidebar: document.querySelector('.library-sidebar').getBoundingClientRect().toJSON(),
    main: document.querySelector('.library-main').getBoundingClientRect().toJSON(),
  }));
  assert.equal(sizes.sidebar.left, 0, `${title} ${width} sidebar left`);
  assert.ok(sizes.scroll <= sizes.client, `${title} ${width} overflow: ${sizes.scroll} > ${sizes.client}`);
  assert.equal(sizes.main.right, sizes.client);
  assert.equal(await page.locator('.sidebar-divider').isVisible(), width > 760);
  if (width > 760) assert.equal(sizes.sidebar.right, sizes.main.left);
}

async function checkFacetMotion(page) {
  const panel = page.locator('[data-facet="circles"]');
  const summary = panel.locator('summary');
  const waitForOffset = (offset) => page.waitForFunction(expected => {
    const trigger = document.querySelector('[data-facet="circles"] summary');
    return new DOMMatrixReadOnly(getComputedStyle(trigger, '::after').transform).f === expected;
  }, offset);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await summary.hover();
  await page.mouse.down();
  await waitForOffset(1);
  await page.mouse.up();
  await panel.locator('.facet-search').waitFor();
  const animation = await panel.evaluate(async node => {
    const sample = () => new Promise(resolve => requestAnimationFrame(resolve));
    const surface = node.querySelector('.facet-content');
    const trigger = node.querySelector('summary');
    const visibility = () => getComputedStyle(node, '::details-content').contentVisibility;
    const supportsMotion = CSS.supports('selector(details::details-content)') && CSS.supports('transition-behavior: allow-discrete');
    if (!supportsMotion) return null;
    await Promise.all(surface.getAnimations().map(motion => motion.finished));
    trigger.click();
    await sample();
    await sample();
    const closing = { visibility: visibility(), interactive: getComputedStyle(surface).pointerEvents };
    if (CSS.supports('interactivity: inert')) {
      surface.querySelector('input').focus();
      if (surface.contains(document.activeElement)) throw new Error('Closing filter accepted focus');
    }
    trigger.click();
    await sample();
    await Promise.all(surface.getAnimations().map(motion => motion.finished));
    const reopened = node.open && getComputedStyle(surface).opacity === '1';
    trigger.click();
    await Promise.all(surface.getAnimations().map(motion => motion.finished));
    return { closing, reopened, finalVisibility: visibility() };
  });
  if (animation) assert.deepEqual(animation, {
    closing: { visibility: 'visible', interactive: 'none' },
    reopened: true,
    finalVisibility: 'hidden',
  });
  await summary.focus();
  await page.keyboard.press('Enter');
  await panel.locator('.facet-search').focus();
  await page.keyboard.press('Escape');
  assert.ok(!await panel.evaluate(node => node.open));
  assert.ok(await summary.evaluate(node => document.activeElement === node));
  // Let the previous close finish before changing the motion preference.
  await page.waitForFunction(() => !document.querySelector('[data-facet="circles"] .facet-content').getAnimations().length);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  await summary.press('Space');
  assert.ok(await panel.evaluate(node => node.open));
  // The shared reduced-motion rule uses a 0.01ms transition.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await panel.locator('.facet-content').evaluate(node => node.getAnimations().length), 0);
  await page.keyboard.press('Escape');
}

async function test() {
  let server, browser;
  try {
    server = await startServer();
    browser = await chromium.launch({ channel: process.env.STATS_BROWSER || 'chrome', headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'zh-CN' });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const requests = [];
    let worksFail = false;
    let emptyLibrary = false;
    let shrinkAfterJob = false;
    let polls = 0;
    let jobType, rootReads = 0;
    let jobStatusOverride = null;
    let realScan = false;
    await page.route('**/api/**', async route => {
      const request = route.request();
      const endpoint = new URL(request.url()).pathname;
      if (endpoint === '/api/scan-roots' && request.postDataJSON().action === 'list') rootReads++;
      if (endpoint === '/api/works' && worksFail) return route.fulfill({ status: 500, json: { error: 'Synthetic load failure' } });
      if (endpoint === '/api/works' && emptyLibrary) {
        const data = await (await route.fetch()).json();
        return route.fulfill({ json: { ...data, works: [], total_works: 0, matched_works: 0 } });
      }
      if (endpoint === '/api/works' && shrinkAfterJob) {
        const data = await (await route.fetch()).json();
        return route.fulfill({ json: { ...data, works: data.works.slice(0, 7), matched_works: 7 } });
      }
      if (endpoint.startsWith('/api/paths/')) {
        const body = request.postDataJSON();
        assert.ok(request.headers()['x-local-session']);
        requests.push({ endpoint, body });
        if (endpoint === '/api/paths/open-saved') {
          if (body.path.endsWith('original')) return route.fulfill({ status: 404, json: { status: 'missing', error: 'Missing' } });
        }
        if (endpoint === '/api/paths/add-manual') modifyPaths(body.rj, body.path);
        return route.fulfill({ json: { status: 'ok' } });
      }
      if (!realScan && ['/api/scan', '/api/fetch', '/api/metrics/refresh'].includes(endpoint)) {
        jobType = endpoint === '/api/metrics/refresh' ? 'metrics_refresh' : endpoint.split('/').pop();
        polls = 0;
        requests.push({ endpoint, body: request.postDataJSON() });
        return route.fulfill({ json: { job_id: 'job-test' } });
      }
      if (endpoint === '/api/jobs/job-test') {
        if (jobStatusOverride === 'missing') return route.fulfill({ status: 404, json: { error: 'Task missing' } });
        if (jobStatusOverride === 'offline') return route.abort();
        const status = jobStatusOverride || (++polls >= 2 ? 'success' : 'running');
        if (status === 'success') shrinkAfterJob = true;
        return route.fulfill({ json: { job: {
          type: jobType, status, total: 4, completed: status === 'success' ? 4 : 1,
          message_code: status === 'success' ? 'job.message.completed' : 'job.waiting',
        } } });
      }
      return route.continue();
    });

    if (process.env.WORKS_SCREENSHOTS) fs.mkdirSync(process.env.WORKS_SCREENSHOTS, { recursive: true });
    await page.goto(server.url + '/?sort_by=rating_count&sort_dir=asc');
    await waitLoaded(page);
    assert.equal(await page.locator('#sortFilter').inputValue(), 'rating_count');
    const metrics = rows(page).first().locator('.work-metrics');
    assert.equal(await metrics.locator('svg').count(), 5);
    assert.deepEqual(await metrics.evaluate(el => {
      const [rating, score, sales, count] = [...el.children].map(child => child.getBoundingClientRect());
      return [rating.top === score.top, sales.top === count.top, sales.top > rating.bottom,
        score.left === count.left, score.right <= el.parentElement.getBoundingClientRect().right];
    }), [true, true, true, true, true]);
    assert.equal(await page.evaluate(() => ratingMeterHtml(null)), '');
    assert.equal(await page.evaluate(() => linkOrText('Title', '')), 'Title');
    assert.equal(await metrics.locator('svg').last().evaluate(svg => svg.getBoundingClientRect().width), 16);
    // Sample the polygon independently of the width lookup used by the renderer.
    const fills = await metrics.evaluate(el => {
      const meter = el.querySelector('.rating-meter').cloneNode();
      const star = new Path2D(el.querySelector('path').getAttribute('d'));
      const ctx = document.createElement('canvas').getContext('2d');
      const xs = [];
      for (let x = 1.05; x < 19; x += 0.1) {
        for (let y = 1.05; y < 19; y += 0.1) {
          if (ctx.isPointInPath(star, x, y)) xs.push(x);
        }
      }
      return [4, 4.5, 4.73, 4.83, 5].map(score => {
        meter.innerHTML = ratingMeterHtml(score);
        const clip = meter.querySelector('svg:last-child path:last-child').style.clipPath;
        const inset = Number(clip.match(/([\d.]+)%/)?.[1] ?? 0);
        return Math.round(100 * xs.filter(x => x < 19 - 18 * inset / 100).length / xs.length);
      });
    });
    assert.deepEqual(fills, [0, 50, 73, 83, 100]);
    await rows(page).first().locator('.work-title').click();
    const official = page.locator('#workDetails .official-link');
    assert.equal(await official.getAttribute('target'), '_blank');
    assert.ok(await official.locator('svg').isVisible());
    await official.hover();
    assert.equal(await official.evaluate(a => getComputedStyle(a).textDecorationLine), 'underline');
    await page.keyboard.press('Escape');
    await page.locator('#workDetails').waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#sortFilter option').count(), 4);
    assert.equal(await page.locator('#themeSwitch').count(), 0);
    const filters = page.locator('.status-field .ef-dd-trigger, .sort-field .ef-dd-trigger, #sortDirection, .advanced-filters summary, .facet-panel > summary');
    const colors = () => filters.evaluateAll(nodes => nodes.map(node =>
      getComputedStyle(node, node.matches('.facet-panel > summary') ? '::after' : null).backgroundColor));
    const waitForSortColor = () => page.locator('#sortDirection').evaluate(async button => {
      await new Promise(requestAnimationFrame);
      await Promise.all(button.getAnimations().map(animation => animation.finished));
    });
    const base = await colors();
    assert.equal(new Set(base).size, 1);
    assert.equal(base[0], 'rgb(255, 255, 255)');
    await page.locator('#sortDirection').hover();
    await waitForSortColor();
    assert.deepEqual((await colors()).map((color, i) => color !== base[i]), [false, false, true, false, false, false, false, false]);
    await page.locator('#searchInput').hover();
    await waitForSortColor();
    assert.deepEqual(await colors(), base);
    await page.locator('.status-field .ef-dd-trigger').click();
    assert.equal(await page.locator('.status-field .ef-popover.open').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(255, 255, 255)');
    await page.keyboard.press('Escape');
    await page.click('#toggleFolders');
    assert.ok(await page.evaluate(() => document.body.classList.contains('folders-hidden')));
    await page.click('#toggleFolders');
    assert.equal(await page.evaluate(() => document.body.classList.contains('folders-hidden')), false);
    await page.click('[data-nav-view="folders"]');
    assert.ok(await page.locator('#folderPane').isVisible());
    assert.equal(await page.locator('#worksWorkspace').isVisible(), false);
    await page.click('[data-nav-view="works"]');
    assert.ok(await page.locator('#worksWorkspace').isVisible());
    assert.equal(await page.locator('#folderPane').isVisible(), false);
    await page.selectOption('#sortFilter', 'sales_count');
    await waitLoaded(page);
    assert.equal(await rows(page).first().getAttribute('data-work-row'), 'RJ000001');
    await page.click('#sortDirection');
    await waitLoaded(page);
    assert.equal(await rows(page).first().getAttribute('data-work-row'), 'RJ000030');
    assert.ok((await page.locator('#exportCurrent').getAttribute('href')).includes('sort_by=sales_count&sort_dir=desc'));
    await rows(page).last().locator('.work-title').click();
    await page.click('#pinDetails');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.locator('#detailRj').textContent(), 'RJ000018');
    assert.match(await page.locator('#pageCount').textContent(), /2 \/ 3/);
    assert.equal(await rows(page).first().getAttribute('data-work-row'), 'RJ000018');
    assert.ok(await page.locator('body.split .selected-work').isVisible());
    if (process.env.WORKS_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.WORKS_SCREENSHOTS, 'split.png') });
    await page.setViewportSize({ width: 1024, height: 900 });
    await page.locator('#workDetails:modal').waitFor();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.click('#pinDetails');
    await page.click('#pinDetails');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.locator('#detailRj').textContent(), 'RJ000019');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement?.dataset.workTitle === 'RJ000019');
    await page.goto(server.url + '/stats?release_year=2025');
    await page.locator('#statsContent').waitFor();
    const down = page.locator('.rank-top [href*="circle="]').first();
    const shown = Number((await down.locator('.rank-value').evaluate(node => node.firstChild.textContent)).match(/\d+/)[0]);
    await down.click();
    await waitLoaded(page);
    assert.equal(await rows(page).count(), shown);
    assert.equal(new URL(page.url()).searchParams.get('release_year'), '2025');
    assert.ok(await page.locator('#activeFilters').isVisible());

    await page.goto(server.url + '/?sort_by=rating_count&sort_dir=asc');
    await waitLoaded(page);
    assert.equal(await rows(page).count(), 12);
    if (process.env.WORKS_SCREENSHOTS) {
      await page.screenshot({ path: path.join(process.env.WORKS_SCREENSHOTS, 'works-desktop.png') });
    }
    await checkFacetMotion(page);
    const third = page.locator('tr[data-work-row="RJ000003"]');
    const tag = third.locator('[data-pivot-tag="タグ4"]');
    const group = third.locator('[data-credit="circles"]');
    const actorButton = third.locator('[data-credit="voice_actors"][value="森"]');
    for (const [button, count] of [[tag, 3], [group, 1], [actorButton, 1], [group, 1], [actorButton, 3], [tag, 12]]) {
      if (button === actorButton) await button.press('Enter');
      else await button.click();
      await waitLoaded(page);
      assert.equal(await rows(page).count(), count);
      assert.equal(await page.locator('dialog[open]').count(), 0);
    }
    await checkWorkViews(page);
    const circle = page.locator('[data-facet="circles"]');
    const actor = page.locator('[data-facet="voice_actors"]');
    const selected = (menu, value) => menu.locator(`input[value="${value}"]`);
    await circle.locator('summary').click();
    const facetSearch = circle.locator('.facet-search');
    assert.equal(await facetSearch.evaluate(input => {
      input.focus();
      input.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      input.value = 'a';
      input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
      I18n.setLocale('en');
      const retained = document.activeElement === input && input.value === 'a';
      input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
      I18n.setLocale('zh-CN');
      return retained;
    }), true);
    assert.equal(await circle.locator('.facet-option').count(), 1);
    await circle.locator('.facet-search').fill('');
    await selected(circle, 'A').check();
    await waitLoaded(page);
    assert.ok(await circle.locator('.facet-status-match').textContent());
    assert.ok(await circle.locator('.facet-delta').count() >= 1);
    await selected(circle, 'B').check();
    await waitLoaded(page);
    assert.deepEqual(new URL(page.url()).searchParams.getAll('circle'), ['A', 'B']);
    assert.ok(await circle.evaluate(element => element.open));
    await actor.locator('summary').click();
    assert.ok(!await circle.evaluate(element => element.open));
    await selected(actor, '林').check();
    await waitLoaded(page);
    const filtered = await page.request.get(page.url().replace('/?', '/api/works?')).then(response => response.json());
    assert.equal(filtered.works.length, 13);
    assert.equal(await rows(page).count(), 12);
    await page.keyboard.press('Escape');
    assert.ok(!await actor.evaluate(element => element.open));
    await page.selectOption('#statusFilter', '失败');
    await waitLoaded(page);
    await circle.locator('summary').click();
    assert.ok(await selected(circle, 'A').isChecked());
    assert.equal(await selected(circle, 'A').locator('..').locator('strong').textContent(), '0');
    await selected(circle, 'A').uncheck();
    await waitLoaded(page);
    await page.keyboard.press('Escape');
    await page.selectOption('#statusFilter', '');
    await waitLoaded(page);
    await circle.locator('summary').click();
    await selected(circle, 'A').check();
    await waitLoaded(page);
    await page.locator('[data-locale="en"]').click();
    assert.equal(await page.locator('h1:visible').textContent(), 'Audio archive');
    const ids = filtered.works.map(work => work.rj);
    await exportFile(page, '#exportCurrent', ids, 'RJ ID');
    const all = await page.request.get(server.url + '/api/works').then(response => response.json());
    await exportFile(page, '#exportAll', all.works.map(work => work.rj), 'RJ ID');
    await page.locator('[data-locale="zh-CN"]').click();
    await exportFile(page, '#exportCurrent', ids, 'RJ号');

    await page.goto(server.url + '/?sort_by=rating_count&sort_dir=asc');
    await waitLoaded(page);
    const tagsFacet = page.locator('[data-facet="tags"]');
    await tagsFacet.locator('summary').click();
    assert.match(await tagsFacet.locator('.facet-rule-hint').textContent(), /交集/);
    await selected(tagsFacet, 'タグ0').check();
    await waitLoaded(page);
    await selected(tagsFacet, 'タグ5').check();
    await waitLoaded(page);
    assert.equal(await rows(page).count(), 2);
    assert.deepEqual(await rows(page).evaluateAll(nodes => nodes.map(n => n.dataset.workRow)), ['RJ000003', 'RJ000004']);
    assert.equal(await tagsFacet.locator('.facet-delta').count(), 0);
    await tagsFacet.locator('[data-facet-clear="tags"]').click();
    await waitLoaded(page);
    assert.equal(await rows(page).count(), 12);
    await page.keyboard.press('Escape');

    await page.goto(server.url + '/?sort_by=rating_count&sort_dir=asc');
    await waitLoaded(page);
    await page.click('#nextPage');
    const trigger = page.locator('[data-work-title="RJ000013"]');
    await trigger.scrollIntoViewIfNeeded();
    const scrollBefore = await page.locator('#worksScroll').evaluate(node => node.scrollTop);
    await trigger.click();
    assert.equal(await page.locator('#detailPaths button').count(), 2);
    assert.ok(await page.locator('#copyDetailRj').isVisible());
    assert.match(await page.locator('#detailPos').textContent(), /\d+\s*\/\s*\d+/);
    assert.match(await page.locator('#detailMetadata').textContent(), /失败.*Synthetic failure reason/s);
    assert.equal(await page.locator('#detailMetadata a').count(), 1);
    if (process.env.WORKS_SCREENSHOTS) {
      await page.screenshot({ path: path.join(process.env.WORKS_SCREENSHOTS, 'details-desktop.png') });
    }
    await page.getByRole('button', { name: 'example/RJ000013/original', exact: true }).click();
    await page.locator('[data-manual-path]').fill('new/path');
    await page.locator('[data-add-manual]').click();
    assert.equal(await page.locator('#pathConfirm p').textContent(), 'new/path');
    await page.click('#cancelPath');
    assert.ok(!requests.some(entry => entry.endpoint === '/api/paths/add-manual'));
    await page.locator('[data-add-manual]').click();
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.locator('#detailRj').textContent(), 'RJ000013');
    await page.click('#confirmPath');
    await page.getByRole('button', { name: 'new/path', exact: true }).waitFor();
    assert.equal(await page.locator('#detailPaths button').count(), 3);
    assert.deepEqual(requests.find(entry => entry.endpoint === '/api/paths/add-manual').body, { rj: 'RJ000013', path: 'new/path' });
    await page.getByRole('button', { name: 'example/RJ000013/original', exact: true }).click();
    await page.locator('[data-manual-path]').waitFor();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement?.dataset.workTitle === 'RJ000013');
    assert.equal(await page.locator('#pageCount').textContent(), '第 2 / 3 页');
    assert.equal(await page.locator('#worksScroll').evaluate(node => node.scrollTop), scrollBefore);
    await page.locator('[data-work-title="RJ000014"]').click();
    assert.equal(await page.locator('#detailRepair').textContent(), '');
    await page.locator('#workDetails .close-button').click();

    await page.goto(server.url + '/?sort_by=rating_count&sort_dir=asc');
    await waitLoaded(page);
    const expectedCovers = [[1, 120, 50], [2, 60, 60], [3, 50, 120]];
    for (const [id, width, height] of expectedCovers) {
      const thumb = page.locator(`[data-cover="RJ00000${id}"] img`);
      await thumb.scrollIntoViewIfNeeded();
      await thumb.waitFor();
      await page.waitForFunction(id=>document.querySelector(`[data-cover="RJ00000${id}"] img`)?.naturalWidth,id);
      await thumb.evaluate(img => img.decode());
      assert.deepEqual(await thumb.evaluate(img => [img.naturalWidth, img.naturalHeight, getComputedStyle(img).objectFit]), [width, height, 'contain']);
    }
    await page.locator('[data-cover="RJ000005"]').scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector('[data-cover="RJ000005"] img').hidden);
    await page.waitForFunction(() => document.querySelector('[data-cover="RJ000004"]').disabled);
    const cover = page.locator('[data-cover="RJ000001"]');
    await cover.scrollIntoViewIfNeeded();
    await page.locator('.settings summary').click();
    for (const [size, expected] of [['compact', [72, 54]], ['standard', [96, 72]], ['large', [120, 90]]]) {
      await page.selectOption('#coverSize', size);
      assert.deepEqual(await cover.evaluate(button => [button.offsetWidth, button.offsetHeight]), expected);
    }
    await page.keyboard.press('Escape');
    await cover.hover();
    await page.locator('#coverPreview').waitFor();
    await page.locator('.settings summary').click();
    await page.uncheck('#coverHover');
    await page.keyboard.press('Escape');
    await cover.hover();
    await page.waitForTimeout(350);
    assert.ok(!await page.locator('#coverPreview').isVisible());
    await cover.click();
    await page.locator('#coverViewer[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#coverViewer').waitFor({ state: 'hidden' });
    assert.ok(!await page.locator('#workDetails').isVisible());

    for (const route of ['/', '/stats']) {
      await page.goto(server.url + route);
      if (route === '/') await waitLoaded(page);
      else await page.locator('#statsContent').waitFor();
      for (const width of [1920, 2560, 1024, 760, 390, 320]) await layout(page, width, route);
      await layout(page, 2560, route);
      const splitter = page.locator('.sidebar-divider');
      const rect = await splitter.boundingBox();
      await page.mouse.move(rect.x + 4, 100);
      await page.mouse.down();
      await page.mouse.move(1500, 100);
      await page.mouse.up();
      assert.equal(await splitter.getAttribute('aria-valuenow'), '768');
      await splitter.focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await splitter.getAttribute('aria-valuenow'), '768');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await splitter.getAttribute('aria-valuenow'), '756');
      await layout(page, 1024, route);
      await page.waitForFunction(() => document.querySelector('.sidebar-divider').getAttribute('aria-valuenow') === '307');
      for (let i = 0; i < 11; i++) await page.keyboard.press('ArrowLeft');
      assert.equal(await splitter.getAttribute('aria-valuenow'), '188');
    }

    const touch = await browser.newPage({ viewport: { width: 390, height: 720 }, hasTouch: true, isMobile: true });
    await touch.goto(server.url + '/?sort_by=rating_count&sort_dir=asc');
    await waitLoaded(touch);
    await touch.waitForFunction(()=>document.querySelector('[data-cover="RJ000001"] img')?.naturalWidth);
    await touch.locator('[data-cover="RJ000001"]').tap();
    assert.ok(await touch.locator('#coverViewer').isVisible());
    await touch.locator('#coverViewer .close-button').tap();
    await touch.locator('[data-work-title="RJ000001"]').tap();
    const mobileDetails = touch.locator('#workDetails');
    await mobileDetails.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished)));
    const { y, height } = await mobileDetails.boundingBox();
    assert.equal(Math.round(height), Math.round(720 * 0.88));
    assert.equal(Math.round(y + height), 720);
    assert.ok(await mobileDetails.locator('.detail-body').evaluate(node => node.scrollWidth <= node.clientWidth));
    if (process.env.WORKS_SCREENSHOTS) {
      await touch.screenshot({ path: path.join(process.env.WORKS_SCREENSHOTS, 'details-mobile.png') });
    }
    await mobileDetails.locator('.close-button').tap();
    await touch.setViewportSize({ width: 320, height: 720 });
    await touch.locator('[data-view="gallery"]').tap();
    await touch.locator('.work-card').first().waitFor();
    await touch.locator('[data-nav-view="folders"]').tap();
    await touch.locator('#rootsEmpty').waitFor();
    await touch.locator('#addRootTrigger').tap();
    await touch.locator('#addRootDialog[open]').waitFor();
    assert.ok(await touch.locator('#addRootDialog').evaluate(node => node.scrollWidth <= node.clientWidth));
    await touch.locator('#addRootDialog .close-button').tap();
    await touch.close();

    if (publicCover) {
      await page.goto(server.url + '/?q=RJ329940');
      await waitLoaded(page);
      const image = page.locator('[data-cover="RJ329940"] img');
      await page.waitForFunction(()=>document.querySelector('[data-cover="RJ329940"] img')?.naturalWidth);
      await image.evaluate(img => img.decode());
      assert.ok(await image.evaluate(img => img.naturalWidth > 0));
      console.log('Live DLsite cover decoded.');
    }

    emptyLibrary = true;
    await page.goto(server.url);
    await waitLoaded(page);
    assert.match(await page.locator('.empty-results').textContent(), /资料库暂无作品/);
    emptyLibrary = false;
    await page.goto(server.url + '/?q=nonexistent');
    await waitLoaded(page);
    assert.match(await page.locator('.empty-results').textContent(), /没有匹配/);
    await page.locator('#emptyWorks button').click();
    await waitLoaded(page);
    assert.equal(await rows(page).count(), 12);
    worksFail = true;
    await page.reload();
    await page.locator('#searchError').waitFor();
    assert.equal(await page.locator('.empty-results').isVisible(), false);
    worksFail = false;
    await page.locator('#searchError button').click();
    await waitLoaded(page);

    fs.mkdirSync(scanPath, { recursive: true });
    await page.click('#nextPage');
    await page.click('#nextPage');
    await page.locator('.settings summary').click();
    await page.check('#forceMetricsInput');
    await page.fill('#proxyInput', 'http://example.invalid:7890');
    await page.click('[data-nav-view="folders"]');
    await page.click('#addRootTrigger');
    await page.uncheck('#scanAfterAdd');
    await page.fill('#pathInput', scanPath);
    assert.equal(await page.locator('#pathInput').inputValue(), scanPath);
    await page.click('#addRootSubmit');
    await page.locator('.root-nav-item[data-select-root]').filter({ hasText: 'scan-a' }).waitFor();
    await page.click('#addRootTrigger');
    await page.check('#scanAfterAdd');
    await page.fill('#pathInput', scanPath + '/.');
    await page.click('#addRootSubmit');
    await page.locator('#toast').filter({ hasText: '此目录已关联' }).waitFor();
    assert.ok(!requests.some(entry => entry.endpoint === '/api/scan'));
    await page.click('#scanOptions summary');
    await page.check('#fetchInput');
    for (const [button, endpoint] of [
      ['#scanButton', '/api/scan'], ['#fetchButton', '/api/fetch'], ['#metricsButton', '/api/metrics/refresh'],
    ]) {
      const before = rootReads;
      if (endpoint === '/api/metrics/refresh') {
        await page.waitForFunction(() => {
          window.beforeMetrics = [...document.querySelectorAll('#worksBody img[data-art]')].find(img => img.naturalWidth);
          return !!window.beforeMetrics;
        });
      }
      const completed = page.waitForResponse(async response => response.url().endsWith('/api/jobs/job-test')
        && response.ok() && (await response.json()).job.status === 'success');
      if (endpoint !== '/api/scan') {
        await page.click('#updateMenu');
      }
      await page.click(button);
      await completed;
      await page.waitForFunction(() => document.querySelector('#jobPercent').textContent === '100%');
      if (endpoint === '/api/scan') await page.click('[data-nav-view="works"]');
      await waitLoaded(page);
      await page.waitForFunction(() => !state.rootsPending);
      assert.equal(rootReads - before, endpoint === '/api/scan' ? 1 : 0);
      if (endpoint === '/api/metrics/refresh') {
        assert.ok(await page.evaluate(() => window.beforeMetrics.isConnected && window.beforeMetrics.naturalWidth));
      }
      assert.equal(requests.at(-1).endpoint, endpoint);
    }
    assert.match(await page.locator('#pageCount').textContent(), /1 \/ 1/);
    assert.equal(await rows(page).count(), 7);
    assert.equal(requests.find(entry => entry.endpoint === '/api/scan').body.scope, 'all_enabled');
    assert.equal(requests.find(entry => entry.endpoint === '/api/scan').body.path, undefined);
    assert.equal(requests.find(entry => entry.endpoint === '/api/scan').body.fetch, true);
    assert.equal(requests.find(entry => entry.endpoint === '/api/metrics/refresh').body.force, true);

    const goToOverview = () => page.locator('.page-nav a[href="/stats"]').click();
    const returnToWorks = () => page.locator('.page-nav a[href="/"]').click();
    const waitForProgress = () => page.waitForFunction(() => document.querySelector('#jobCount').textContent === '1 / 4');
    jobStatusOverride = 'running';
    const jobStarts = requests.length;
    await page.click('[data-nav-view="folders"]');
    await page.click('#scanButton');
    await waitForProgress();
    await goToOverview();
    await returnToWorks();
    await waitForProgress();
    assert.ok(await page.locator('#scanButton').isDisabled());
    await page.reload();
    await waitForProgress();
    await goToOverview();
    await page.goBack();
    await waitForProgress();

    if (!await page.locator('#jobControl').evaluate(node => node.open)) await page.locator('#jobControl summary').click();
    jobStatusOverride = 'offline';
    await page.locator('#jobError').waitFor();
    assert.ok(await page.locator('#fetchButton').isDisabled());
    jobStatusOverride = 'running';
    await page.locator('#jobError').waitFor({ state: 'hidden' });

    await goToOverview();
    jobStatusOverride = 'success';
    await returnToWorks();
    await page.waitForFunction(() => document.querySelector('#jobPercent').textContent === '100%');
    assert.ok(await page.locator('#fetchButton').isEnabled());
    assert.equal(requests.length, jobStarts + 1);

    jobStatusOverride = 'running';
    await page.click('#updateMenu');
    await page.click('#fetchButton');
    await waitForProgress();
    await goToOverview();
    jobStatusOverride = 'missing';
    const lookup = page.waitForResponse(response => response.url().endsWith('/api/jobs/job-test') && response.status() === 404);
    await returnToWorks();
    await lookup;
    await page.locator('#jobPanel').waitFor({ state: 'hidden' });
    await page.locator('#scanButton:enabled').waitFor({ state: 'attached' });

    // Exercise the real scan routes and worker on temporary directories.
    realScan = true;
    shrinkAfterJob = false;
    fs.mkdirSync(path.join(scanPath, 'RJ199901'), { recursive: true });
    const offline = path.join(tmp, 'scan-offline');
    fs.mkdirSync(offline, { recursive: true });
    await page.locator('[data-locale="en"]').click();
    await page.click('[data-nav-view="folders"]');
    await page.click('#addRootTrigger');
    await page.uncheck('#scanAfterAdd');
    await page.fill('#pathInput', offline);
    await page.click('#addRootSubmit');
    await page.waitForFunction(() => document.querySelectorAll('.root-nav-item[data-select-root]:not([data-select-root=""])').length === 2);
    fs.rmSync(offline, { recursive: true, force: true });

    const offlineNav = page.locator('.root-nav-item[data-select-root]').filter({ hasText: 'scan-offline' });
    const offlineRow = page.locator('.tree-row').filter({ has: offlineNav });
    await page.click('#refreshRoots');
    await offlineRow.locator('.offline').waitFor();
    await offlineRow.locator('summary').click();
    await offlineRow.getByRole('button', { name: 'Disable', exact: true }).click();
    await offlineRow.locator('.disabled').waitFor();
    await page.reload();
    await page.click('[data-nav-view="folders"]');
    await page.click('[data-root-filter="disabled"]');
    await offlineRow.locator('.disabled').waitFor();
    assert.equal(await page.locator('.tree-row').count(), 1);
    await offlineRow.locator('summary').click();
    await offlineRow.getByRole('button', { name: 'Enable', exact: true }).click();
    await page.locator('#rootsEmpty').waitFor();
    await page.click('[data-root-filter="offline"]');
    assert.ok(await offlineRow.locator('[data-quick-scan]').isDisabled());
    assert.ok(await page.locator('#scanButton').innerText().then(s => s.includes('(2)')));
    await page.click('#scanButton');
    await page.locator('#jobControl[data-status="partial"]').waitFor();
    await offlineRow.locator('.tree-error').waitFor();
    await page.click('[data-root-filter="failed"]');
    assert.equal(await page.locator('.tree-row').count(), 1);
    await page.click('[data-root-filter="normal"]');
    assert.match(await page.locator('#jobResult').textContent(), /Folders scanned 1\/2 │ Works saved 1/);
    assert.ok((await page.locator('#jobScanErrors').textContent()).includes(offline));
    const scanned = await page.request.get(server.url + '/api/works?q=RJ199901').then(response => response.json());
    assert.equal(scanned.works.length, 1);
    assert.equal(await page.locator('.tree-row').count(), 1);
    await page.locator('.root-nav-item[data-select-root]').filter({ hasText: 'scan-a' }).click();
    assert.match(await page.locator('#worksBody tr[data-work-row="RJ199901"] .path-owner-badge').first().textContent(), /scan-a/);
    await page.click('[data-chip-key="root"]');
    await page.locator('[data-chip-key="root"]').waitFor({ state: 'detached' });
    assert.ok(!new URL(await page.locator('#exportCurrent').evaluate(a => a.href)).searchParams.has('root'));
    await page.goBack();
    await page.locator('[data-chip-key="root"]').filter({ hasText: 'scan-a' }).waitFor();
    await page.click('[data-clear-all-inline]');
    await page.locator('[data-chip-key="root"]').waitFor({ state: 'detached' });

    await page.click('[data-nav-view="folders"]');
    await page.click('[data-root-filter="all"]');
    await offlineRow.locator('summary').click();
    await offlineRow.getByRole('button', { name: 'Remove', exact: true }).click();
    await page.click('#confirmRemoveRoot');
    await offlineNav.waitFor({ state: 'detached' });

    // The first submit only previews an overlap. Cancelling must not insert a root.
    const childRoot = path.join(scanPath, 'nested-child');
    fs.mkdirSync(childRoot, { recursive: true });
    await page.click('[data-nav-view="folders"]');
    await page.click('#addRootTrigger');
    await page.uncheck('#scanAfterAdd');
    await page.fill('#pathInput', childRoot);
    await page.click('#addRootSubmit');
    await page.locator('#rootOverlapNotice').waitFor();
    await page.locator('#addRootDialog .close-button').click();
    await page.click('#refreshRoots');
    await page.waitForFunction(() => !state.rootsPending);
    assert.equal(await page.locator('.tree-row').count(), 1);
    await page.click('#addRootTrigger');
    await page.uncheck('#scanAfterAdd');
    await page.fill('#pathInput', childRoot);
    await page.click('#addRootSubmit');
    await page.locator('#rootOverlapNotice').waitFor();
    await page.click('#addRootSubmit');
    const treeToggle = page.locator('.tree-branch').first();
    await treeToggle.waitFor();
    const childNav = page.locator('.root-nav-item[data-select-root]').filter({ hasText: 'nested-child' });
    assert.ok(await childNav.isVisible());
    await treeToggle.click();
    await childNav.waitFor({ state: 'hidden' });
    await treeToggle.click();
    await childNav.waitFor({ state: 'visible' });

    await page.click('.tree-drive');
    await childNav.waitFor({ state: 'hidden' });
    await page.click('[data-root-filter="pendingScan"]');
    await childNav.waitFor();
    assert.equal(await page.locator('.tree-row').count(), 1);
    await page.click('#scanOptions summary');
    const pendingRequest = page.waitForRequest(req => req.url().endsWith('/api/scan'));
    await page.click('#scanNew');
    assert.equal((await pendingRequest).postDataJSON().scope, 'new_only');
    await page.locator('#rootsEmpty').waitFor();
    await page.click('[data-root-filter="all"]');
    assert.ok(!await childNav.isVisible());
    await page.click('.tree-drive');
    await page.click('#foldersUnownedPanel summary');
    await page.locator('[data-select-unowned]').click();
    await page.locator('[data-chip-key="unowned"]').waitFor();
    // Remove and re-adopt a real temporary path while the legacy filter stays active.
    await page.click('[data-nav-view="folders"]');
    await page.locator('.root-more summary').first().click();
    await page.locator('[data-remove-root]').first().click();
    await page.click('#confirmRemoveRoot');
    await page.locator('#foldersUnownedPanel [data-adopt-root]').first().click();
    await page.locator('#rootOverlapNotice').waitFor();
    assert.equal(await page.locator('#scanAfterAdd').isChecked(), false);
    await page.click('#addRootSubmit');
    await page.waitForFunction(() => !state.rootsPending && state.matchedWorks === state.unownedWorkCount);
    assert.ok(await page.evaluate(() => state.query.unowned && !state.works.some(w => w.rj === 'RJ199901')));
    await page.evaluate(() => {
      document.body.style.setProperty('--sidebar-width', '188px');
    });
    assert.ok(await page.locator('.library-sidebar').evaluate(node => node.scrollWidth <= node.clientWidth));

    const stopped = once(server.child, 'exit');
    server.child.kill();
    await stopped;
    server = await startServer();
    await page.goto(server.url);
    await page.click('[data-nav-view="folders"]');
    await page.locator('.root-nav-item[data-select-root]').filter({ hasText: 'scan-a' }).waitFor();
    assert.equal(await page.locator('.root-nav-item[data-select-root]:not([data-select-root=""])').count(), 2);
    assert.deepEqual(errors, []);
    console.log('v17 themes, sorting, pinned navigation, path confirmation, sidebar roots, parent-child tree, incremental scan, unowned groups, list/gallery, work details, task tracking, responsiveness, and XLSX exports passed.');
  } finally {
    await browser?.close();
    if (server?.child.exitCode === null) {
      server.child.kill();
      await once(server.child, 'exit');
    }
    if (path.dirname(fs.realpathSync(tmp)) === tempRoot) fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test().catch(error => { console.error(error); process.exitCode = 1; });
