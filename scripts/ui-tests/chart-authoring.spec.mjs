import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, expect, fixturePassword } from './fixture.mjs';

const reportId = 'r_manufacturing_review';
const screenHeights = {1440: 900, 1366: 768, 375: 812};

async function capture(page, info, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: info.outputPath(name + '.png'), animations: 'disabled', caret: 'hide'});
}

async function insertChart(page, app, info) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width, height: screenHeights[width]});
  const login = await page.request.post(app + '/api/auth/login', {
    data: {username: 'manufacturing_admin', password: fixturePassword(app, 'manufacturing_admin')},
  });
  expect(login.ok()).toBe(true);
  await page.goto(app + '/edit/' + reportId + '?page=sales');
  await expect(page.locator('[data-visual="sales_orders"] .card-value')).toHaveText('3,000');
  await page.getByRole('button', {name: '新建页面', exact: true}).click();
  await expect(page.locator('.canvas-page [data-visual]')).toHaveCount(0);
  const library = page.getByRole('region', {name: '组件库', exact: true});
  const toggle = page.getByRole('button', {name: '组件与图层', exact: true});
  if (width === 375) await toggle.press('Enter');
  const search = library.getByRole('textbox', {name: '搜索组件'});
  await search.fill('columnClustered');
  await search.press('ArrowDown');
  const tile = library.getByRole('button', {name: '新增簇状柱形图', exact: true});
  await expect(tile).toBeFocused();
  await capture(page, info, 'library');
  await tile.press('Enter');
  const chart = page.locator('.canvas-page [data-visual].selected');
  await expect(chart).toHaveCount(1);
  const build = page.getByRole('complementary', {name: '分析工具', exact: true});
  await expect(build.getByRole('combobox', {name: '更改当前类型'})).toHaveValue('columnClustered');
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const focus = await page.evaluate(() => {
    const el = document.activeElement;
    return {tag: el.tagName, label: el.getAttribute('aria-label'), inBuild: !!el.closest('.studio-inspector'), inLibrary: !!el.closest('.component-library')};
  });
  await info.attach('insertion-focus', {body: JSON.stringify(focus), contentType: 'application/json'});
  await capture(page, info, 'inserted');
  return {width, library, toggle, tile, search, build, chart, focus};
}

async function readReport(page, app, suffix = '') {
  const response = await page.request.get(app + '/api/reports/' + reportId + suffix);
  expect(response.status()).toBe(200);
  return (await response.json()).doc;
}

function orderCounts(fixtureDir) {
  const db = new DatabaseSync(join(fixtureDir, 'external', 'manufacturing-v2.sqlite'), {readOnly: true});
  try {
    const rows = db.prepare('SELECT status, COUNT(DISTINCT id) AS orders FROM sales_orders GROUP BY status ORDER BY status').all();
    expect(rows.reduce((n, row) => n + row.orders, 0)).toBe(3000);
    return Object.fromEntries(rows.map(row => [row.status, row.orders]));
  } finally {
    db.close();
  }
}

// Find the three painted bar interiors. Read the actual tooltip after a real mouse move.
async function renderedCounts(page, chart, expected) {
  const canvas = chart.locator('.echart canvas').first();
  await expect(canvas).toBeVisible();
  await canvas.scrollIntoViewIfNeeded();
  let bars = [];
  await expect.poll(async () => {
    bars = await canvas.evaluate(c => {
      const {width, height} = c;
      const {data} = c.getContext('2d').getImageData(0, 0, width, height);
      const columns = [];
      for (let x = 0; x < width; x++) {
        let top = -1, bottom = -1;
        for (let y = Math.floor(height * .30); y < height * .94; y++) {
          const i = 4 * (y * width + x);
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (data[i + 3] > 200 && Math.max(r, g, b) - Math.min(r, g, b) > 55) {
            if (top < 0) top = y;
            bottom = y;
          }
        }
        if (bottom > top) columns.push({x, y: (top + bottom) / 2});
      }
      const runs = [];
      for (const col of columns) {
        if (!runs.length || col.x !== runs.at(-1).at(-1).x + 1) runs.push([]);
        runs.at(-1).push(col);
      }
      return runs.filter(run => run.length >= 3).map(run => {
        const middle = run[Math.floor(run.length / 2)];
        return {x: middle.x / width, y: middle.y / height};
      });
    });
    return bars.length;
  }, {timeout: 10000}).toBe(Object.keys(expected).length);
  const box = await canvas.boundingBox();
  const observed = {};
  for (const bar of bars) {
    await page.mouse.move(box.x + bar.x * box.width, box.y + bar.y * box.height);
    const value = chart.locator('.echart b:visible').last();
    await expect(value).toBeVisible();
    await expect.poll(async () => {
      const pair = await value.evaluate(b => [b.parentElement.previousElementSibling.textContent, b.textContent]);
      const [label, text] = pair;
      if (Object.hasOwn(observed, label) || text !== expected[label]?.toLocaleString('en-US')) return false;
      observed[label] = Number(text.replaceAll(',', ''));
      return true;
    }).toBe(true);
  }
  return observed;
}

test('bind chart wells, edit its aggregation and reopen the rendered SQLite chart', async ({
  auditedPage: page, app, fixtureDir,
}, info) => {
  const {width, library, toggle, tile, search, build, chart} = await insertChart(page, app, info);
  const mobile = width === 375;
  const axis = build.getByRole('combobox', {name: 'X 轴 · 选择字段', exact: true});
  const values = build.getByRole('combobox', {name: 'Y 轴 · 选择字段', exact: true});
  if (mobile) {
    await expect(library).toBeHidden();
    await expect(axis).toBeFocused();
    expect((await axis.boundingBox()).height).toBeGreaterThanOrEqual(44);
  } else {
    await expect(tile).toBeFocused();
    await expect(library).toBeVisible();
  }
  const published = await readReport(page, app, '/published');
  const id = await chart.getAttribute('data-visual');
  const payload = column => JSON.stringify({kind: 'column', table: 'sales_orders', column});
  const metric = JSON.stringify({kind: 'measure', measureId: 'sales_yuan'});
  expect(await axis.locator('option').evaluateAll(nodes => nodes.map(n => n.value))).not.toContain(metric);
  expect(await values.locator('option').evaluateAll(nodes => nodes.map(n => n.value))).toContain(metric);
  const addAxis = build.getByRole('button', {name: 'X 轴 · 添加字段'});
  const addValue = build.getByRole('button', {name: 'Y 轴 · 添加字段'});
  await axis.focus();
  await axis.press('ArrowDown');
  await expect(addAxis).toBeEnabled();
  await expect(build.locator('.well .chip')).toHaveCount(0);
  await axis.selectOption(payload('status'));
  await page.keyboard.press('Tab');
  await expect(addAxis).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(axis).toBeFocused();
  await values.selectOption(payload('id'));
  await addValue.press('Enter');
  await expect(values).toBeFocused();
  const yWell = build.locator('.well').filter({has: page.locator('.well-label > span', {hasText: /^Y 轴$/})});
  await yWell.locator('.chip-main').press('Enter');
  await page.getByText('非重复计数', {exact: true}).click();
  await yWell.locator('.chip-main').press('Enter');
  await expect(yWell.locator('.chip-main')).toContainText('非重复计数');
  await expect(chart.locator('canvas').first()).toBeVisible();
  await expect(page.locator('.save-state')).toHaveText('已保存');
  await page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true}).click();
  await expect(yWell.locator('.chip-main')).not.toContainText('非重复计数');
  await page.getByRole('button', {name: '重做（Ctrl+Y）', exact: true}).click();
  await expect(yWell.locator('.chip-main')).toContainText('非重复计数');

  const inspectorTabs = build.getByRole('group', {name: '分析工具类型'});
  await inspectorTabs.getByRole('button', {name: /精调样式/}).click();
  const title = build.getByPlaceholder('自动（按字段生成）', {exact: true});
  await title.fill('各状态销售订单数');
  await title.press('Enter');
  const labels = build.locator('.fmt-head').filter({has: page.getByRole('button', {name: '数据标签', exact: true})}).getByRole('switch');
  await labels.click();
  await expect(labels).toBeChecked();
  await inspectorTabs.getByRole('button', {name: /构建图表/}).click();
  await expect(page.locator('.save-state')).toHaveText('已保存');
  await capture(page, info, 'bound');

  const doc = await readReport(page, app);
  const savedPage = doc.pages.find(p => p.visuals.some(v => v.id === id));
  const savedChart = savedPage.visuals.find(v => v.id === id);
  expect(savedChart.wells.axis[0].field).toEqual({table: 'sales_orders', column: 'status'});
  expect(savedChart.wells.values[0]).toMatchObject({field: {table: 'sales_orders', column: 'id'}, agg: 'countDistinct'});
  expect(savedChart.format).toMatchObject({title: {text: '各状态销售订单数'}, labels: {show: true}});
  if (mobile) {
    await toggle.press('Enter');
    await expect(search).toBeFocused();
    await expect(build).toBeHidden();
    await expect(search).toHaveValue('columnClustered');
    await capture(page, info, 'return-library');
    await toggle.press('Enter');
  }
  await expect(page.locator('.save-state')).toHaveText('已保存');
  await page.reload();
  await expect(page.locator('[data-visual="sales_orders"] .card-value')).toHaveText('3,000');
  await page.locator('.page-tab').getByText(savedPage.name, {exact: true}).click();
  const reopened = page.locator('[data-visual="' + id + '"]');
  // Use the existing zoom control for a legible narrow-screen tooltip capture.
  if (mobile) {
    const zoom = page.getByRole('button', {name: '放大', exact: true});
    for (let step = 0; step < 6; step++) {
      const before = (await reopened.boundingBox()).width;
      if (before >= 290) break;
      await zoom.click();
      await expect.poll(async () => (await reopened.boundingBox()).width).toBeGreaterThan(before);
    }
  }
  const sql = orderCounts(fixtureDir);
  const tooltips = await renderedCounts(page, reopened, sql);
  expect(tooltips).toEqual(sql);
  await capture(page, info, 'reopened');
  await page.mouse.move(0, 0);
  expect((await readReport(page, app)).pages.find(p => p.id === savedPage.id)).toEqual(savedPage);

  // Switch between existing authoring views. Returning must not steal focus for a stale insertion.
  const stages = page.getByRole('navigation', {name: '分析构建流程'});
  await stages.getByRole('button', {name: /连接模型/}).press('Enter');
  await expect(page.locator('.studio-report')).toHaveCount(0);
  const reportStage = stages.getByRole('button', {name: /编排看板/});
  await reportStage.press('Enter');
  await expect(reopened).toBeVisible();
  await expect(reportStage).toBeFocused();
  if (!mobile) {
    const fieldDock = page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '字段', exact: true});
    await reopened.click({position: {x: 10, y: 10}});
    await expect(fieldDock).toHaveAttribute('aria-pressed', 'true');
    await fieldDock.press('Enter');
    await expect(build).toBeHidden();
    await search.fill('columnClustered');
    await tile.dragTo(page.locator('.canvas-page'), {targetPosition: {x: 400, y: 220}});
    await expect(page.locator('.canvas-page [data-visual]')).toHaveCount(2);
    await expect(build).toBeHidden();
    await expect(search).toHaveValue('columnClustered');
    await page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true}).click();
    await expect(page.locator('.canvas-page [data-visual]')).toHaveCount(1);
    await expect(page.locator('.save-state')).toHaveText('已保存');
    expect((await readReport(page, app)).pages.find(p => p.id === savedPage.id)).toEqual(savedPage);
  }
  const preview = page.getByRole('button', {name: '设备预览', exact: true});
  await preview.click();
  const dialog = page.getByRole('dialog', {name: '预览已保存版本'});
  await dialog.getByRole('combobox', {name: '设备视口'}).selectOption(mobile ? 'phone' : width === 1366 ? 'laptop' : 'desktop');
  const frame = dialog.frameLocator('iframe');
  await expect(frame.locator('[data-visual="' + id + '"] canvas').first()).toBeVisible();
  await dialog.getByRole('button', {name: '关闭设备预览'}).click();
  await expect(preview).toBeFocused();
  expect(await readReport(page, app, '/published')).toEqual(published);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await info.attach('sqlite-chart', {body: JSON.stringify({
    sql, tooltips, width, chart: savedChart.type, x: savedChart.wells.axis[0].field,
    y: savedChart.wells.values[0].field, aggregation: savedChart.wells.values[0].agg,
  }), contentType: 'application/json'});
});
