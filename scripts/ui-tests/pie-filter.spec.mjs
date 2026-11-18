import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { test, expect, fixturePassword } from './fixture.mjs';

const visual = (page, id) => page.locator(`[data-visual="${id}"]`);
const regionName = '华东';
const otherRegion = '西南';

function salesReference(fixtureDir) {
  const db = new DatabaseSync(join(fixtureDir, 'external', 'manufacturing-v2.sqlite'), { readOnly: true });
  try {
    return db.prepare(`SELECT o.id, c.name, c.region, SUM(i.quantity) AS units
      FROM sales_orders o JOIN sales_order_items i ON i.order_id = o.id
      LEFT JOIN customers c ON c.id = o.customer_id
      WHERE o.department_id = 1 GROUP BY o.id, c.name, c.region ORDER BY o.id`).all();
  } finally {
    db.close();
  }
}

async function checkSales(page, reference) {
  await expect(visual(page, 'sales_orders').locator('.card-value')).toHaveText(String(reference.length));
  const rows = visual(page, 'sales_detail').locator('tbody tr');
  await expect(rows).toHaveCount(reference.length);
  const actual = await rows.evaluateAll(trs => trs.map(tr => [
    Number(tr.cells[0].textContent), tr.cells[1].textContent, Number(tr.cells[2].textContent.replaceAll(',', '')),
  ]).sort((a, b) => a[0] - b[0]));
  expect(actual).toEqual(reference.map(r => [r.id, r.name ?? '（空白）', r.units]));
}

async function openChoices(page, trigger) {
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', { name: '按类别筛选' });
  await expect(menu).toBeVisible();
  await expect.poll(() => menu.evaluate(el => el.contains(document.activeElement))).toBe(true);
  return menu;
}

async function moveToChoice(page, menu, name) {
  const choices = menu.getByRole('menuitemcheckbox');
  const names = await choices.allTextContents();
  const index = names.indexOf(name);
  expect(index).toBeGreaterThanOrEqual(0);
  await page.keyboard.press('Home');
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
  await expect(choices.nth(index)).toBeFocused();
}

// Only probe opaque, colored runs in the rendered canvas. Confirm the slice via
// its real tooltip before clicking, independently of the keyboard control.
async function slicePoint(page, chart, name) {
  const canvas = chart.locator('.echart canvas').first();
  await canvas.scrollIntoViewIfNeeded();
  const paintedRuns = () => canvas.evaluate(c => {
    const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data;
    const runs = [];
    for (let y = Math.floor(h * .12); y < h * .9; y += Math.max(1, Math.floor(h / 22))) {
      let start = 0, last = -1;
      for (let x = 0; x <= w; x++) {
        const i = 4 * (y * w + x), [r, g, b, a] = d.subarray(i, i + 4);
        const color = x < w && a > 180 && Math.max(r, g, b) - Math.min(r, g, b) > 60 ? (r << 16) + (g << 8) + b : -1;
        if (color === last) continue;
        if (last !== -1 && x - start > 4) runs.push({ x: (start + x) / (2 * w), y: y / h, length: x - start });
        last = color; start = x;
      }
    }
    return runs.sort((a, b) => b.length - a.length);
  });
  let samples, previous, stable = 0;
  await expect.poll(async () => {
    samples = await paintedRuns();
    const signature = JSON.stringify(samples);
    stable = samples.length > 10 && signature === previous ? stable + 1 : 0;
    previous = signature;
    return stable;
  }, { intervals: [100], timeout: 8000 }).toBeGreaterThanOrEqual(2);
  const box = await canvas.boundingBox();
  for (const sample of samples) {
    const x = box.x + sample.x * box.width, y = box.y + sample.y * box.height;
    await page.mouse.move(x, y);
    try {
      await expect(chart.locator('.echart').getByText(name, { exact: true })).toBeVisible({ timeout: 170 });
      return { x, y };
    } catch { /* This painted run belongs to a different slice or the legend. */ }
  }
  throw new Error('No tooltip for ' + name + ' among ' + samples.length + ' painted runs');
}

// The authored legend is on the right. Use its first colored swatch, clear of the ring.
async function clickFirstLegendSwatch(page, chart) {
  const canvas = chart.locator('.echart canvas').first();
  await canvas.scrollIntoViewIfNeeded();
  const swatch = () => canvas.evaluate(c => {
    const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y++) for (let x = Math.floor(w * .73); x < w; x++) {
      const i = 4 * (y * w + x);
      if (d[i + 3] > 200 && d[i + 2] - d[i] > 80) return [(x + 2) / w, (y + 2) / h];
    }
    return null;
  });
  await expect.poll(swatch).toBeTruthy();
  const [x, y] = await swatch();
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + x * box.width, box.y + y * box.height);
}

test('published donut keyboard and pointer filter the same authorized SQLite orders', async ({ auditedPage: page, app, fixtureDir }, info) => {
  const width = page.viewportSize().width;
  await page.setViewportSize({ width, height: { 1440: 900, 1366: 768, 375: 812 }[width] });
  const all = salesReference(fixtureDir), east = all.filter(r => r.region === regionName);
  const both = all.filter(r => [regionName, otherRegion].includes(r.region)), blank = all.filter(r => r.region === null);
  const url = app + '/view/r_manufacturing_review?page=sales';
  await page.goto(url);
  const user = 'manufacturing_department';
  await page.locator('input[name=username]').fill(user);
  await page.locator('input[name=password]').fill(fixturePassword(app, user));
  await page.getByRole('button', { name: '登录', exact: true }).press('Enter');
  await checkSales(page, all);
  const definition = async () => (await (await page.request.get(app + '/api/reports/r_manufacturing_review/published')).json()).doc;
  const original = await definition();
  const chart = visual(page, 'sales_region');
  const authoredFrame = () => chart.evaluate(el => [el.style.left, el.style.top, el.style.width, el.style.height]);
  const frame = await authoredFrame();
  if (width === 375) {
    await page.getByRole('button', { name: '手机单列阅读' }).press('Enter');
    await expect(page.getByRole('button', { name: '恢复原始画布' })).toHaveAttribute('aria-pressed', 'true');
    await expect(chart.locator('canvas').first()).toBeVisible();
    await expect.poll(() => chart.evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(300);
  }
  const trigger = chart.getByRole('button', { name: '按类别筛选：客户地区销售构成' });
  await visual(page, 'sales_trend').getByRole('button', { name: '下钻', exact: true }).focus();
  await page.keyboard.press('Tab');
  let menu = await openChoices(page, trigger);
  const choices = await menu.getByRole('menuitemcheckbox').allTextContents();
  expect([...choices].sort()).toEqual([...new Set(all.map(r => r.region ?? '（空白）'))].sort());
  await moveToChoice(page, menu, regionName);
  await page.keyboard.press('Enter');
  await expect(trigger).toBeFocused();
  await checkSales(page, east);
  await chart.scrollIntoViewIfNeeded();
  const chips = page.getByRole('region', { name: '当前生效的筛选' }).getByRole('listitem');
  const keyboardChip = await chips.allTextContents();
  expect(keyboardChip.join('')).toContain(regionName);
  const capture = async name => {
    let previous, stable = 0;
    await expect.poll(async () => {
      const frame = await chart.locator('.echart canvas').first().evaluate(canvas => canvas.toDataURL());
      stable = frame === previous ? stable + 1 : 0;
      previous = frame;
      return stable;
    }, { intervals: [120] }).toBeGreaterThanOrEqual(3);
    await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' });
  };
  if (width === 375) {
    await visual(page, 'sales_orders').scrollIntoViewIfNeeded();
    await capture('mobile-orders');
    await chart.scrollIntoViewIfNeeded();
  }
  await capture('keyboard');
  menu = await openChoices(page, trigger);
  await expect(menu.getByRole('menuitemcheckbox', { name: regionName })).toBeChecked();
  await expect(menu.getByRole('menuitemcheckbox', { name: regionName })).toBeFocused();
  await capture('checked');
  await moveToChoice(page, menu, otherRegion);
  await page.keyboard.press('Control+Enter');
  await expect(trigger).toBeFocused();
  await checkSales(page, both);
  menu = await openChoices(page, trigger);
  await expect(menu.getByRole('menuitemcheckbox', { checked: true })).toHaveCount(2);
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: '清除本图筛选' })).toBeFocused();
  await page.keyboard.press('Enter');
  await checkSales(page, all);
  await expect(trigger).toBeFocused();

  menu = await openChoices(page, trigger);
  await moveToChoice(page, menu, '（空白）');
  await page.keyboard.press('Space');
  await checkSales(page, blank);
  menu = await openChoices(page, trigger);
  await expect(menu.getByRole('menuitemcheckbox', { name: '（空白）' })).toBeFocused();
  await page.keyboard.press('Space');
  await checkSales(page, all);

  const pointer = await slicePoint(page, chart, regionName);
  await page.mouse.click(pointer.x, pointer.y);
  await checkSales(page, east);
  expect(await chips.allTextContents()).toEqual(keyboardChip);
  await capture('pointer');
  await trigger.focus();
  menu = await openChoices(page, trigger);
  await expect(menu.getByRole('menuitemcheckbox', { name: regionName })).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  menu = await openChoices(page, trigger);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await checkSales(page, all);
  await expect(chips).toHaveCount(0);
  await chart.scrollIntoViewIfNeeded();
  await capture('restored');
  menu = await openChoices(page, trigger);
  await page.keyboard.press('Tab');
  await expect(menu).toBeHidden();
  await expect(chart.getByRole('button', { name: '图表说明' })).toBeFocused();
  await clickFirstLegendSwatch(page, chart);
  await trigger.focus();
  menu = await openChoices(page, trigger);
  await expect(menu.getByRole('menuitemcheckbox', { name: choices[0] })).toHaveCount(0);
  await expect(menu.getByRole('menuitemcheckbox')).toHaveCount(choices.length - 1);
  await page.keyboard.press('Escape');
  await checkSales(page, all);
  await expect(page).toHaveURL(url);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  if (width === 375) await page.getByRole('button', { name: '恢复原始画布' }).press('Enter');
  expect(await authoredFrame()).toEqual(frame);
  expect(await definition()).toEqual(original);
  writeFileSync(info.outputPath('measurements.json'), JSON.stringify({
    viewport: page.viewportSize(), department: 1, choices, total: all.length, east: east.length,
    eastAndSouthwest: both.length, blank: blank.length, pointerEast: east.length, restored: all.length,
    comparedTableColumns: ['orderId', 'customer', 'units'], checkedEveryOrder: true, authoredFrame: frame,
    publishedDefinitionUnchanged: true, singleColumnTested: width === 375,
  }, null, 2));
});

test('reader filter stays out of the authored PNG and editor', async ({ auditedPage: page, app }, info) => {
  const path = '/view/r_manufacturing_review?page=production';
  const login = async user => {
    const response = await page.request.post(app + '/api/auth/login', { data: { username: user, password: fixturePassword(app, user) } });
    expect(response.ok()).toBe(true);
  };
  await login('manufacturing_viewer');
  await page.goto(app + path);
  const chart = visual(page, 'production_status');
  const picker = chart.getByRole('button', { name: '按类别筛选：生产订单状态' });
  await expect(picker).toBeVisible();
  await expect(page.getByRole('region', { name: '组件库' })).toHaveCount(0);
  // Replacing the related table's one-product selection also requeries the donut.
  const product = visual(page, 'production_detail').locator('tbody tr').first();
  const narrowed = page.waitForResponse(r => r.url() === app + '/api/query' &&
    r.request().postDataJSON()?.visualId === 'production_status' && r.request().postDataJSON().extra.length);
  await product.click();
  expect((await narrowed).ok()).toBe(true);
  await expect(picker).toBeEnabled();
  await picker.focus();
  const menu = await openChoices(page, picker);
  await moveToChoice(page, menu, '生产中');
  const refreshed = chart.locator('.vz').evaluate(el => new Promise(resolve => {
    let loading = false;
    const observer = new MutationObserver(() => {
      if (el.dataset.exportState === 'loading') loading = true;
      if (loading && el.dataset.exportState === 'ready') { observer.disconnect(); resolve(); }
    });
    observer.observe(el, { attributes: true, attributeFilter: ['data-export-state'] });
  }));
  await page.keyboard.press('Enter');
  await refreshed;
  await expect(picker).toBeEnabled();
  await expect(picker).toBeFocused();
  await page.getByRole('button', { name: '更多操作', exact: true }).click();
  const capture = page.locator('.canvas-page').evaluate(el => new Promise(resolve => {
    const observer = new MutationObserver(() => {
      if (!el.classList.contains('exporting')) return;
      observer.disconnect();
      const v = el.querySelector('[data-visual="production_status"]');
      resolve({ picker: !!v.querySelector('.pie-filter-trigger'), canvas: !!v.querySelector('canvas'),
        frame: [v.style.left, v.style.top, v.style.width, v.style.height] });
    });
    observer.observe(el, { attributes: true, attributeFilter: ['class'] });
  }));
  const [download, captured] = await Promise.all([page.waitForEvent('download'), capture,
    page.getByRole('button', { name: '当前页图片（保留当前筛选）' }).click()]);
  expect(captured).toEqual({ picker: false, canvas: true, frame: ['800px', '294px', '456px', '280px'] });
  const file = info.outputPath('published-page.png');
  await download.saveAs(file);
  const png = readFileSync(file);
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2560, 1920]);
  await expect(picker).toBeVisible();
  await page.request.post(app + '/api/auth/logout');
  await login('manufacturing_admin');
  await page.goto(app + '/edit/r_manufacturing_review?page=production');
  await expect(chart.locator('canvas').first()).toBeVisible();
  await expect(picker).toHaveCount(0);
});
