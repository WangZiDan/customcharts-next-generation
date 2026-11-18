import { DatabaseSync } from 'node:sqlite';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect, fixturePassword } from './fixture.mjs';

const report = '/api/reports/r_manufacturing_review';
const route = '/edit/r_manufacturing_review?page=sales';
const name = '订单 · 深绿';
const library = page => page.getByRole('region', {name: '组件库', exact: true});
const inspector = page => page.getByRole('complementary', {name: '分析工具', exact: true});
const toggle = page => page.getByRole('button', {name: '组件与图层', exact: true});
const build = page => page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '构建', exact: true});
const selected = page => page.locator('.canvas-page > [data-visual].selected');
const wrap = page => page.locator('.studio-report .canvas-wrap');
const zoom = page => page.locator('.zoom-label');
const field = page => inspector(page).getByRole('combobox', {name: '字段 · 选择字段', exact: true});

async function read(page, url) {
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  return response.json();
}

function readFixtureRow(file, sql) {
  const db = new DatabaseSync(file, {readOnly: true});
  try { return db.prepare(sql).get(); }
  finally { db.close(); }
}

const publication = dir => readFixtureRow(join(dir, 'data/app.db'),
  "SELECT published_json, published_rev, published_at FROM reports WHERE id = 'r_manufacturing_review'");

async function openReport(page, app, {height = 2000, headingWidth} = {}) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width, height: {1440: 900, 1366: 768, 375: 812}[width]});
  const username = 'manufacturing_admin';
  expect((await page.request.post(app + '/api/auth/login', {data: {username, password: fixturePassword(app, username)}})).status()).toBe(200);
  const url = app + report;
  const published = await read(page, url + '/published');
  const {doc, model, revision, datasourceId} = await read(page, url);
  const sales = doc.pages.find(p => p.id === 'sales');
  Object.assign(sales, {width: 3200, height});
  if (headingWidth) sales.visuals.find(v => v.id === 'sales_title').w = headingWidth;
  Object.assign(sales.visuals.find(v => v.id === 'sales_detail'), {x: 1860, y: 1080});
  Object.assign(sales.visuals.find(v => v.id === 'sales_products'), {x: 1860, y: 1440});
  sales.visuals.find(v => v.id === 'sales_orders').format.card = {fontSize: 44, color: '#0d5c41'};
  // Seed the common-column flags normally synchronized by the admin fields pane on first entry.
  const {names} = await read(page, app + '/api/datasources/' + datasourceId + '/common-columns');
  for (const table of model.tables) {
    for (const col of table.columns) col.tech = names.includes(col.name.toLowerCase()) || undefined;
  }
  expect((await page.request.put(url, {data: {revision, doc, model}})).status()).toBe(200);
  await page.goto(app + route + '&visual=sales_orders');
  await expect(selected(page).locator('.card-value')).toHaveText(/[0-9]/);
  await expect(zoom(page)).toHaveText(/适应 [1-9]/);
  return {url, doc, published};
}

async function manualZoom(page, percent = 100) {
  const label = zoom(page);
  for (let step = 0; step < 30; step++) {
    const current = await label.innerText();
    if (current === percent + '%') return;
    const increase = Number(current.match(/\d+/)[0]) < percent;
    await page.getByRole('button', {name: increase ? '放大' : '缩小', exact: true}).click();
    await expect(label).not.toHaveText(current);
  }
  await expect(label).toHaveText(percent + '%');
}

async function setLibrary(page, open) {
  if (await library(page).isVisible() !== open) await toggle(page).press('Enter');
}

async function pickTile(page, query, title, personal = false, keyboard = true) {
  await setLibrary(page, true);
  if (personal) await library(page).getByRole('button', {name: '个人样式', exact: true}).click();
  const search = library(page).getByRole('textbox');
  await search.fill(query);
  const tile = library(page).getByRole('button', {name: title, exact: true});
  if (keyboard) {
    await search.press('ArrowDown');
    await expect(tile).toBeFocused();
  }
  return tile;
}

async function capture(page, info, filename) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: info.outputPath(filename + '.png'), animations: 'disabled', caret: 'hide'});
}

async function position(page) {
  return wrap(page).evaluate(view => ({
    scroll: [view.scrollLeft, view.scrollTop],
    area: view.closest('.studio-report').scrollLeft,
    window: [window.scrollX, window.scrollY],
  }));
}

async function location(page) {
  return selected(page).evaluate(el => {
    const viewport = el.closest('.canvas-wrap');
    const view = viewport.getBoundingClientRect(), box = el.getBoundingClientRect();
    const dock = document.querySelector('.studio-inspector:not([hidden])')?.getBoundingClientRect();
    const area = el.closest('.studio-report').getBoundingClientRect();
    const left = Math.max(view.left, area.left);
    const right = Math.min(view.left + viewport.clientWidth, area.right, dock?.left ?? Infinity);
    const top = view.top, bottom = top + viewport.clientHeight;
    const usableWidth = right - left;
    const inView = (start, size, low, high) => size <= high - low + 1
      ? start >= low - 1 && start + size <= high + 1 : Math.abs(start - low) <= 1;
    const hit = (x, y) => el.contains(document.elementFromPoint(x, y));
    return {x: box.x, y: box.y, w: box.width, h: box.height, left, top, usableWidth,
      fullWidth: viewport.clientWidth, fullHeight: viewport.clientHeight,
      visible: inView(box.x, box.width, left, right) && inView(box.y, box.height, top, bottom),
      hit: usableWidth > 0 && [0.1, 0.5, 0.9].every(part =>
        hit(box.x + Math.min(box.width, usableWidth) * part, box.y + Math.min(box.height, viewport.clientHeight) * part))};
  });
}

test('library activation reveals the inserted card and preserves its saved draft', async ({auditedPage: page, app, fixtureDir}, info) => {
  const snapshot = publication(fixtureDir);
  const {url, doc, published} = await openReport(page, app);
  const width = page.viewportSize().width, phone = width === 375, styled = width !== 1366;
  if (styled) {
    await page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '样式', exact: true}).click();
    const styles = page.getByRole('region', {name: '个人样式模板'});
    await styles.getByRole('textbox', {name: '个人样式名称'}).fill(name);
    await styles.getByRole('button', {name: '保存当前样式'}).click();
    await expect(styles.locator('select option:checked')).toHaveText(name);
    if (phone) await page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '样式', exact: true}).click();
  }
  await setLibrary(page, false);
  await manualZoom(page);
  await page.getByTitle('展开筛选器', {exact: true}).click();
  const canvas = wrap(page);
  await canvas.hover({position: {x: 50, y: 60}});
  await page.mouse.wheel(1840, 1040);
  await expect.poll(async () => (await position(page)).scroll).toEqual([1840, 1040]);
  await expect(page.locator('[data-visual="sales_detail"] tbody tr').first()).toBeAttached();

  const tile = await pickTile(page, styled ? name : 'card', styled ? '用「' + name + '」新增卡片' : '新增卡片', styled, width !== 1366);
  const before = await position(page);
  await capture(page, info, 'choose');
  if (width === 1366) await tile.click();
  else await page.keyboard.press('Enter');
  const card = selected(page);
  await expect(card).toHaveCount(1);
  const id = await card.getAttribute('data-visual');
  if (phone) {
    await expect(library(page)).toBeHidden();
    await expect(field(page)).toBeFocused();
  } else await expect(tile).toBeFocused();
  const withInspector = await location(page);
  const after = await position(page);
  await capture(page, info, 'inserted');
  if (phone) await build(page).press('Enter');
  const dismissed = await position(page);
  const exposed = await location(page);
  if (phone) await capture(page, info, 'inspector-closed');
  await writeFile(info.outputPath('location.json'), JSON.stringify({before, after, dismissed, withInspector, exposed}, null, 2));
  expect(withInspector.visible && withInspector.hit, JSON.stringify(withInspector)).toBe(true);
  expect(exposed.visible && exposed.hit, JSON.stringify(exposed)).toBe(true);
  expect(after.scroll[0]).toBeLessThan(before.scroll[0]);
  expect(after.scroll[1]).toBeLessThan(before.scroll[1]);
  expect(after.window).toEqual(before.window);
  expect(dismissed).toEqual(after);
  expect(after.window).toEqual([0, 0]);
  await expect(zoom(page)).toHaveText('100%');
  await expect(page.locator('.filters-pane')).toBeVisible();

  const getDoc = async () => (await read(page, url)).doc;
  const salesPage = document => document.pages.find(p => p.id === 'sales');
  await expect.poll(async () => salesPage(await getDoc()).visuals.at(-1)?.id).toBe(id);
  const inserted = await getDoc();
  const visual = salesPage(inserted).visuals.at(-1);
  expect(visual).toMatchObject({id, type: 'card', x: 1272, y: 24, w: 220, h: 120, wells: {}, filters: []});
  if (styled) expect(visual.format.card).toMatchObject({fontSize: 44, color: '#0d5c41'});
  else expect(visual.format).toEqual({});
  const expected = structuredClone(doc);
  salesPage(expected).visuals.push(visual);
  expect(inserted).toEqual(expected);

  // Pan away again. Neither undo nor redo should replay the one-time reveal.
  await canvas.evaluate(el => el.scrollTo(1840, 1040));
  const panned = await position(page);
  const undo = page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true});
  await undo.click();
  await expect.poll(getDoc).toEqual(doc);
  await expect(undo).toBeDisabled();
  expect((await position(page)).scroll).toEqual(panned.scroll);
  await page.getByRole('button', {name: '重做（Ctrl+Y）', exact: true}).click();
  await expect.poll(getDoc).toEqual(inserted);
  expect((await position(page)).scroll).toEqual(panned.scroll);

  await page.goto(app + route + '&visual=' + id);
  await expect(card).toHaveAttribute('data-visual', id);
  await expect(zoom(page)).toContainText('适应');
  expect((await position(page)).scroll).toEqual([0, 0]);
  await build(page).click();
  await field(page).selectOption(JSON.stringify({kind: 'column', table: 'sales_orders', column: 'id'}));
  await inspector(page).getByRole('button', {name: '字段 · 添加字段', exact: true}).press('Enter');
  await inspector(page).locator('.chip-main').press('Enter');
  await page.getByText('非重复计数', {exact: true}).click();
  const {orders} = readFixtureRow(join(fixtureDir, 'external/manufacturing-v2.sqlite'),
    'SELECT COUNT(DISTINCT id) AS orders FROM sales_orders');
  const value = card.locator('.card-value');
  await expect(value).toHaveText(orders.toLocaleString('en-US'));
  await expect.poll(async () => salesPage(await getDoc()).visuals.at(-1)?.wells.values?.[0]?.agg).toBe('countDistinct');
  await page.reload();
  await expect(value).toHaveText(orders.toLocaleString('en-US'));
  if (styled) await expect(value).toHaveCSS('color', 'rgb(13, 92, 65)');
  // Enlarge the saved card for inspecting its value in the screenshot.
  await manualZoom(page);
  await card.scrollIntoViewIfNeeded();
  await capture(page, info, 'bound');
  expect(await read(page, url + '/published')).toEqual(published);
  expect(publication(fixtureDir)).toEqual(snapshot);
});

test('fit and manual zoom preserve each axis where the new card already fits', async ({auditedPage: page, app}) => {
  await openReport(page, app, {height: 3200});
  const tile = await pickTile(page, 'card', '新增卡片', false, false);
  const phone = page.viewportSize().width === 375;
  await expect(zoom(page)).toContainText('适应');
  const fit = await position(page);
  await tile.click();
  await expect(zoom(page)).toContainText('适应');
  expect(await position(page)).toEqual(fit);
  const undo = page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true});
  await undo.click();

  // At 30% even the phone's exposed strip is wide enough for this card.
  const percent = phone ? 30 : 100;
  if (phone) await build(page).press('Enter');
  await manualZoom(page, percent);
  await page.getByTitle('展开筛选器', {exact: true}).click();
  const left = Math.floor(1272 * percent / 100) - 4, top = 4;
  for (const [x, y, keepX, keepY] of [[left, top, true, true], [0, top, false, true], [left, 400, true, false]]) {
    await setLibrary(page, true);
    await tile.focus();
    await wrap(page).evaluate((el, xy) => el.scrollTo(...xy), [x, y]);
    const before = await position(page);
    await page.keyboard.press('Space');
    const observed = await location(page);
    expect(observed.visible && observed.hit, JSON.stringify(observed)).toBe(true);
    const after = await position(page);
    expect(after.scroll[0] === before.scroll[0]).toBe(keepX);
    expect(after.scroll[1] === before.scroll[1]).toBe(keepY);
    expect(after.window).toEqual(before.window);
    await expect(zoom(page)).toHaveText(percent + '%');
    await undo.click();
  }
});

test('a second library insertion reveals the leading edge of its own oversized frame', async ({auditedPage: page, app}) => {
  await openReport(page, app);
  const first = await pickTile(page, 'card', '新增卡片', false, false);
  await first.click();
  const previousId = await selected(page).getAttribute('data-visual');
  if (page.viewportSize().width === 375) await build(page).click();
  await manualZoom(page, 150);
  await page.getByTitle('展开筛选器', {exact: true}).click();
  const tile = await pickTile(page, 'colorCards', '新增自定义颜色卡片');
  await wrap(page).evaluate(el => el.scrollTo(2600, 1500));
  if (page.viewportSize().width === 375) {
    const area = page.locator('.studio-report');
    await area.evaluate(el => { el.scrollLeft = el.scrollWidth; });
    expect((await position(page)).area).toBeGreaterThan(0);
  }
  await expect(tile).toBeFocused();
  await page.keyboard.press('Enter');
  const id = await selected(page).getAttribute('data-visual');
  expect(id).not.toBe(previousId);
  await expect(page.locator('[data-visual="' + previousId + '"]')).not.toHaveClass(/selected/);
  const large = await location(page);
  expect(large.w).toBeGreaterThan(large.fullWidth);
  expect(large.h).toBeGreaterThan(large.fullHeight);
  expect(large.visible && large.hit, JSON.stringify(large)).toBe(true);
  expect((await position(page)).window).toEqual([0, 0]);
  await expect(page.locator('.filters-pane')).toBeVisible();
  await expect(zoom(page)).toHaveText('150%');
});

test('dragging a library card keeps the chosen point and the manual scroll', async ({auditedPage: page, app}) => {
  const {url} = await openReport(page, app);
  const dataDock = page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '字段', exact: true});
  if (await dataDock.getAttribute('aria-pressed') === 'true') await dataDock.click();
  await manualZoom(page);
  const tile = await pickTile(page, 'card', '新增卡片', false, false);
  const canvas = wrap(page);
  await canvas.evaluate(el => el.scrollTo(1600, 800));
  const before = await position(page);
  const phone = page.viewportSize().width === 375;
  // Keep the drop clear of the floating phone library. The card will be partially clipped.
  const target = await canvas.evaluate((el, phone) => ({x: phone ? el.clientWidth - 40 : 60, y: 44}), phone);
  const origin = await page.locator('.canvas-page').boundingBox();
  const bounds = await canvas.boundingBox();
  const x = Math.round((bounds.x + target.x - origin.x - 110) / 4) * 4;
  const y = Math.round((bounds.y + target.y - origin.y - 60) / 4) * 4;
  await tile.dragTo(canvas, {targetPosition: target});
  await expect.poll(async () => (await read(page, url)).doc.pages.find(p => p.id === 'sales').visuals.at(-1))
    .toMatchObject({type: 'card', x, y, w: 220, h: 120});
  expect(await position(page)).toEqual(before);
  await expect(zoom(page)).toHaveText('100%');
  if (!phone) await expect(inspector(page)).toBeHidden();
});

test('the last free grid slot remains reachable with a floating or closed inspector', async ({auditedPage: page, app}) => {
  await openReport(page, app, {headingWidth: 2910});
  const phone = page.viewportSize().width === 375;
  if (!phone) await page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '字段', exact: true}).click();
  await manualZoom(page, phone ? 30 : 100);
  const tile = await pickTile(page, 'card', '新增卡片', false, false);
  await tile.click();
  await expect(selected(page)).toHaveCSS('left', '2952px');
  const far = await location(page);
  expect(far.w).toBeLessThan(far.usableWidth);
  expect(far.visible && far.hit, JSON.stringify(far)).toBe(true);
  if (phone) {
    await expect(field(page)).toBeFocused();
    await build(page).press('Enter');
    expect((await location(page)).hit).toBe(true);
  } else await expect(inspector(page)).toBeHidden();
  expect((await position(page)).window).toEqual([0, 0]);
});
