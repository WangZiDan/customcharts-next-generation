import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, fixturePassword } from './fixture.mjs';

const reportId = 'r_manufacturing_review';
const heights = {1440: 900, 1366: 768, 375: 812};
const column = {id: 'orders_by_region', type: 'columnClustered', title: '各地区订单数', field: 'region', first: '华东', next: '西南'};
const bar = {id: 'orders_by_status', type: 'barClustered', title: '各状态订单数', field: 'status', first: '待交付', next: '已取消'};
const charts = [column, bar];
const blank = '（空白）';
const label = v => v === null ? blank + ' · NULL' : v === '' ? blank + ' · 空字符串' : v === blank ? blank + ' · 文本' : v;
const visual = (page, id) => page.locator('[data-visual="' + id + '"]');
const trigger = (page, chart) => visual(page, chart.id).getByRole('button', {name: '按类别筛选：' + chart.title, exact: true});
const menu = page => page.getByRole('menu', {name: '按类别筛选', exact: true});
const chips = page => page.getByRole('region', {name: '当前生效的筛选'}).getByRole('listitem');

async function readDoc(request, url) {
  const response = await request.get(url);
  expect(response.status()).toBe(200);
  return response.json();
}

// Author the same minimal published layout on both builds, only in this test's disposable fixture.
async function prepare(admin, app, fixtureDir) {
  const file = join(fixtureDir, 'external', 'manufacturing-v2.sqlite');
  const db = new DatabaseSync(file);
  try {
    db.prepare('UPDATE customers SET region=? WHERE id=?').run('', 1);
    db.prepare('UPDATE customers SET region=? WHERE id=?').run(blank, 2);
    db.exec("UPDATE sales_orders SET status='其他事业部专用' WHERE id=(SELECT MIN(id) FROM sales_orders WHERE department_id=2)");
  } finally { db.close(); }
  const username = 'manufacturing_admin';
  expect((await admin.post(app + '/api/auth/login', {data: {username, password: fixturePassword(app, username)}})).status()).toBe(200);
  const url = app + '/api/reports/' + reportId;
  const {doc, revision, model} = await readDoc(admin, url);
  const sales = doc.pages.find(p => p.id === 'sales');
  const find = id => sales.visuals.find(v => v.id === id);
  const cards = ['sales_orders', 'sales_amount', 'sales_units'].map((id, index) =>
    ({...find(id), x: 24 + index * 416, y: 80, w: 400, h: 96}));
  const seed = find('sales_region');
  sales.height = 836;
  sales.visuals = [find('sales_title'), ...cards, ...charts.map((c, index) => ({
    ...seed, id: c.id, type: c.type, x: 24 + index * 628, y: 194, w: 604, h: 304, z: 20 + index,
    wells: {axis: [{id: c.id + '_dimension', kind: 'column', field: {table: index ? 'sales_orders' : 'customers', column: c.field},
      agg: 'none', label: index ? '订单状态' : '客户地区'}], values: [{...cards[0].wells.values[0], id: c.id + '_measure'}]},
    format: {...seed.format, title: {show: true, text: c.title}, legend: {show: false}, labels: {show: true, decimals: 0}},
  })), {...find('sales_detail'), x: 24, y: 516, w: 1232, h: 302}];
  expect((await admin.put(url, {data: {doc, revision, model}})).status()).toBe(200);
  expect((await admin.post(url + '/publish', {data: {}})).status()).toBe(200);
  return url;
}

// Never derive expected counts, categories or detail rows from the application under test.
function oracle(fixtureDir) {
  const db = new DatabaseSync(join(fixtureDir, 'external', 'manufacturing-v2.sqlite'), {readOnly: true});
  try {
    expect(db.prepare('SELECT count(*) AS n FROM sales_orders').get().n).toBe(3000);
    expect(db.prepare("SELECT count(*) AS n FROM sales_orders WHERE status='其他事业部专用' AND department_id=2").get().n).toBe(1);
    const rows = db.prepare(`SELECT o.id, o.status, c.name, c.region, SUM(i.quantity) AS units
      FROM sales_orders o JOIN sales_order_items i ON i.order_id=o.id
      LEFT JOIN customers c ON c.id=o.customer_id WHERE o.department_id=1
      GROUP BY o.id, o.status, c.name, c.region ORDER BY o.id`).all();
    expect(rows).toHaveLength(991);
    for (const value of [null, '', blank]) expect(rows.some(r => r.region === value)).toBe(true);
    return rows;
  } finally { db.close(); }
}

async function checkOrders(page, rows) {
  await expect(visual(page, 'sales_orders').locator('.card-value')).toHaveText(rows.length.toLocaleString('en-US'));
  const detail = visual(page, 'sales_detail').locator('tbody tr');
  await expect(detail).toHaveCount(rows.length);
  const actual = await detail.evaluateAll(trs => trs.map(tr => [
    Number(tr.cells[0].textContent), tr.cells[1].textContent, Number(tr.cells[2].textContent.replaceAll(',', '')),
  ]).sort((a, b) => a[0] - b[0]));
  expect(actual).toEqual(rows.map(r => [r.id, r.name ?? blank, r.units]));
}

async function open(page, chart) {
  const button = trigger(page, chart);
  await expect(button).toBeEnabled();
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu(page)).toBeVisible();
  await expect.poll(() => menu(page).evaluate(el => el.contains(document.activeElement))).toBe(true);
}

async function choose(page, chart, name, keys = 'Enter') {
  const choices = menu(page).getByRole('menuitemcheckbox');
  const index = (await choices.allTextContents()).indexOf(name);
  expect(index).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Home');
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
  await expect(choices.nth(index)).toBeFocused();
  await page.keyboard.press(keys);
  await expect(trigger(page, chart)).toBeFocused();
}

async function clear(page, chart, all) {
  await open(page, chart);
  await page.keyboard.press('End');
  await expect(menu(page).getByRole('menuitem', {name: '清除本图筛选'})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(trigger(page, chart)).toBeFocused();
  await checkOrders(page, all);
  await expect(chips(page)).toHaveCount(0);
}

// Sample actual painted interiors along the category axis. Confirm both the name and the
// SQLite value from the visible canvas tooltip before clicking. No chart API or synthetic events.
async function paintedBars(page, c) {
  const chart = visual(page, c.id);
  const canvas = chart.locator('.echart canvas').first();
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toBeVisible();
  let points, last, stable = 0;
  await expect.poll(async () => {
    points = await canvas.evaluate((el, horizontal) => {
      const w = el.width, h = el.height, data = el.getContext('2d').getImageData(0, 0, w, h).data;
      const aMax = horizontal ? h : w, bMax = horizontal ? w : h;
      const runs = [];
      for (let a = 0; a < aMax; a++) {
        let start = 0, length = 0, middle = 0;
        for (let b = 0; b <= bMax; b++) {
          const i = 4 * (horizontal ? a * w + b : b * w + a);
          if (b < bMax && data[i + 3] > 180 && Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 65) continue;
          if (b - start > length) { length = b - start; middle = (b + start) / 2; }
          start = b + 1;
        }
        if (length < 3) continue;
        const run = runs.at(-1);
        if (!run || run.at(-1).a !== a - 1) runs.push([]);
        runs.at(-1).push({a, middle});
      }
      return runs.filter(r => r.length >= 3).map(r => {
        const {a, middle} = r[Math.floor(r.length / 2)];
        return horizontal ? [middle / w, a / h] : [a / w, middle / h];
      });
    }, c === bar);
    const signature = JSON.stringify(points);
    stable = points.length >= 2 && signature === last ? stable + 1 : 0;
    last = signature;
    return stable;
  }, {intervals: [120], timeout: 8000}).toBeGreaterThanOrEqual(3);
  return {points, box: await canvas.boundingBox()};
}

async function clickPaintedBar(page, c, rows) {
  const chart = visual(page, c.id);
  const {points, box} = await paintedBars(page, c);
  for (const [fx, fy] of points) {
    const x = box.x + box.width * fx, y = box.y + box.height * fy;
    await page.mouse.move(x, y);
    const tooltip = chart.locator('.echart b:visible').last();
    const matches = () => tooltip.evaluateAll(nodes => {
      const b = nodes.at(-1);
      return b ? [b.parentElement.previousElementSibling?.textContent, b.textContent] : null;
    });
    try {
      await expect.poll(matches, {intervals: [35], timeout: 400}).toEqual([c.first, String(rows.length)]);
    } catch { continue; }
    await page.mouse.click(x, y);
    return;
  }
  throw new Error('No painted ' + c.title + ' bar with the expected tooltip: ' + c.first + ' / ' + rows.length);
}

async function capture(page, info, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: info.outputPath(name + '.png'), animations: 'disabled', caret: 'hide'});
}
const record = (info, name, data) => writeFileSync(info.outputPath(name + '.json'), JSON.stringify(data, null, 2) + '\n');

async function enterReader(page, app, fixtureDir, admin, browser, info) {
  const width = page.viewportSize().width, viewport = {width, height: heights[width]};
  await page.setViewportSize(viewport);
  const url = await prepare(admin, app, fixtureDir);
  const all = oracle(fixtureDir), path = app + '/view/' + reportId + '?page=sales';
  const username = 'manufacturing_department';
  await page.goto(path);
  await page.locator('input[name=username]').fill(username);
  await page.locator('input[name=password]').fill(fixturePassword(app, username));
  await page.getByRole('button', {name: '登录', exact: true}).press('Enter');
  await checkOrders(page, all);
  const published = (await readDoc(page.request, url + '/published')).doc;
  expect(published.pages.map(p => p.id)).toEqual(['sales']);
  const frames = () => Promise.all(charts.map(c => visual(page, c.id).evaluate(el => [el.style.left, el.style.top, el.style.width, el.style.height])));
  const originalFrames = await frames();
  if (width === 375) {
    await page.getByRole('button', {name: '手机单列阅读'}).press('Enter');
    await expect(page.getByRole('button', {name: '恢复原始画布'})).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => visual(page, column.id).evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(300);
  }
  const counts = {};
  for (const c of charts) counts[c.id] = (await paintedBars(page, c)).points.length;
  // Both builds record the identical key sequence, real rendered charts, and actual focus.
  const entryHelp = visual(page, column.id).getByRole('button', {name: '图表说明'});
  await entryHelp.focus();
  await page.keyboard.press('Shift+Tab');
  await visual(page, column.id).scrollIntoViewIfNeeded();
  const entry = {viewport, node: process.version, chromium: browser.version(), originalFrames, paintedRuns: counts,
    entryCounts: await Promise.all(charts.map(c => trigger(page, c).count())),
    activeLabel: await page.evaluate(() => document.activeElement?.getAttribute('aria-label')),
    assets: await page.evaluate(() => [...document.querySelectorAll('script[src], link[href*="/assets/"]')].map(el => new URL(el.src || el.href).pathname))};
  record(info, 'entry', entry);
  await capture(page, info, 'entry');
  return {width, viewport, url, path, all, entry, entryHelp, frames, originalFrames, published};
}

// This separate comparison is opt-in and only passes on the untouched baseline build.
// The candidate test below never changes its expectations based on an environment variable.
if (process.env.CC_CARTESIAN_BASELINE === '1') {
  test('baseline: both rendered clustered charts have no keyboard category trigger', async ({auditedPage: page, app, fixtureDir, request: admin, browser}, info) => {
    const {entry} = await enterReader(page, app, fixtureDir, admin, browser, info);
    expect(entry.entryCounts).toEqual([0, 0]);
    expect(entry.activeLabel ?? '').not.toContain('按类别筛选');
  });
}

test('published clustered columns and bars filter only the reader’s SQLite orders', async ({auditedPage: page, app, fixtureDir, request: admin, browser}, info) => {
  const {width, viewport, url, path, all, entry, entryHelp, frames, originalFrames, published} = await enterReader(page, app, fixtureDir, admin, browser, info);
  expect(entry.entryCounts).toEqual([1, 1]);
  await expect(trigger(page, column)).toBeFocused({timeout: 1500});
  const states = {};
  for (const c of charts) {
    const button = trigger(page, c);
    if (c === bar) {
      await visual(page, c.id).getByRole('button', {name: '图表说明'}).focus();
      await page.keyboard.press('Shift+Tab');
    }
    await open(page, c);
    const choices = await menu(page).getByRole('menuitemcheckbox').allTextContents();
    expect([...choices].sort()).toEqual([...new Set(all.map(r => label(r[c.field])))].sort());
    const one = all.filter(r => r[c.field] === c.first);
    const both = all.filter(r => [c.first, c.next].includes(r[c.field]));
    await choose(page, c, c.first, c === column ? 'Enter' : 'Space');
    await checkOrders(page, one);
    const keyboardChips = await chips(page).allTextContents();
    expect(keyboardChips.join('')).toContain(c.first);
    await open(page, c);
    const checked = menu(page).getByRole('menuitemcheckbox', {name: c.first, exact: true});
    await expect(checked).toBeChecked();
    await expect(checked).toBeFocused();
    await capture(page, info, c.type + '-checked');
    await choose(page, c, c.next, c === column ? 'Control+Enter' : 'Meta+Enter');
    await checkOrders(page, both);
    await open(page, c);
    await expect(menu(page).getByRole('menuitemcheckbox', {checked: true})).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(button).toBeFocused();
    await clear(page, c, all);
    await clickPaintedBar(page, c, one);
    await checkOrders(page, one);
    expect(await chips(page).allTextContents()).toEqual(keyboardChips);
    if (width === 1440 && c === bar) await capture(page, info, 'pointer');
    await button.focus();
    await open(page, c);
    await expect(menu(page).getByRole('menuitemcheckbox', {name: c.first, exact: true})).toBeChecked();
    await choose(page, c, c.first);
    await checkOrders(page, all);
    await expect(chips(page)).toHaveCount(0);
    states[c.type] = {choices, keyboard: one.length, additive: both.length, pointer: one.length, cleared: all.length, keyboardChips};
  }
  await trigger(page, column).focus();
  const special = [];
  for (const value of [null, '', blank]) {
    const rows = all.filter(r => r.region === value), name = label(value);
    await open(page, column);
    await choose(page, column, name);
    await checkOrders(page, rows);
    await open(page, column);
    await expect(menu(page).getByRole('menuitemcheckbox', {name, exact: true})).toBeChecked();
    if (value === '' && width === 375) await capture(page, info, 'empty-string');
    await page.keyboard.press('Escape');
    await clear(page, column, all);
    special.push({name, orders: rows.length});
  }
  await open(page, column);
  await page.keyboard.press('Tab');
  await expect(menu(page)).toBeHidden();
  await expect(entryHelp).toBeFocused();
  await page.mouse.move(0, 0);
  if (width === 1366) await capture(page, info, 'restored');
  await expect(page).toHaveURL(path);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  if (width === 375) await page.getByRole('button', {name: '恢复原始画布'}).press('Enter');
  expect(await frames()).toEqual(originalFrames);
  expect((await readDoc(page.request, url + '/published')).doc).toEqual(published);
  record(info, 'measurements', {viewport, scope: {department: 1, unscoped: 3000, authorized: all.length}, states, special,
    comparedEveryOrder: ['id', 'customer', 'units'], publishedDocUnchanged: true, originalFramesUnchanged: true,
    singleColumnTested: width === 375, noDocumentOverflow: true});
});
