import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { test, expect, fixturePassword } from './fixture.mjs';

test.use({seedMode: '--style-templates'});

const reportId = 'r_manufacturing_review';
const heights = {1440: 900, 1366: 768, 375: 812};
const standard = '订单 · 标准数字';
const emphasis = '订单 · 绿色大字';
const library = page => page.getByRole('region', {name: '组件库', exact: true});
const stylePanel = page => page.getByRole('region', {name: '个人样式模板', exact: true});
const inspector = page => page.getByRole('complementary', {name: '分析工具', exact: true});
const frames = page => page.locator('.canvas-page > [data-visual]');

async function signIn(page, app, username) {
  const response = await page.request.post(app + '/api/auth/login', {
    data: {username, password: fixturePassword(app, username)},
  });
  expect(response.status()).toBe(200);
}

async function capture(page, info, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: info.outputPath(name + '.png'), animations: 'disabled', caret: 'hide'});
}

function reportRow(fixtureDir) {
  const db = new DatabaseSync(join(fixtureDir, 'data', 'app.db'), {readOnly: true});
  try {
    return db.prepare('SELECT doc_json, published_json, published_rev, published_at FROM reports WHERE id=?').get(reportId);
  } finally { db.close(); }
}

function savedVisual(fixtureDir, id) {
  return JSON.parse(reportRow(fixtureDir).doc_json).pages.flatMap(p => p.visuals).find(v => v.id === id);
}

async function openLibrary(page) {
  if (!await library(page).isVisible()) {
    await page.getByRole('button', {name: '组件与图层', exact: true}).press('Enter');
    await expect(library(page).getByRole('textbox')).toBeFocused();
  }
}

async function saveAppearance(page, name) {
  const panel = stylePanel(page);
  await panel.getByRole('textbox', {name: '个人样式名称'}).fill(name);
  await panel.getByRole('button', {name: '保存当前样式'}).click();
  await expect(panel.locator('select option:checked')).toHaveText(name);
  return panel.getByRole('combobox').inputValue();
}

async function prepare(page, app) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width, height: heights[width]});
  await signIn(page, app, 'manufacturing_admin');
  await page.goto(app + '/edit/' + reportId + '?page=sales&visual=sales_orders');
  const orders = page.locator('[data-visual="sales_orders"].selected .card-value');
  await expect(orders).toHaveText('3,000');
  await page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '样式', exact: true}).click();
  const first = await saveAppearance(page, standard);
  const size = inspector(page).getByRole('spinbutton', {name: '数值字号'});
  await size.fill('60');
  await size.press('Enter');
  await inspector(page).getByRole('button', {name: /^数值颜色：/}).click();
  await page.getByTitle('#0d5c41', {exact: true}).click();
  await expect(orders).toHaveCSS('font-size', '60px');
  await expect(orders).toHaveCSS('color', 'rgb(13, 92, 65)');
  const chosen = await saveAppearance(page, emphasis);
  await page.getByRole('button', {name: '新建页面', exact: true}).click();
  await expect(frames(page)).toHaveCount(0);
  await openLibrary(page);
  return [first, chosen];
}

test('ordinary library insertion and manual Style application remain separate undo steps', async ({
  auditedPage: page, app, fixtureDir,
}, info) => {
  await prepare(page, app);
  const search = library(page).getByRole('textbox', {name: '搜索组件', exact: true});
  await search.fill(emphasis);
  await expect(library(page).getByText(/没有匹配项/)).toBeVisible();
  await capture(page, info, 'ordinary-library');
  await search.fill('card');
  await library(page).getByRole('button', {name: '新增卡片', exact: true}).press('Enter');
  const selected = frames(page).and(page.locator('.selected'));
  const id = await selected.getAttribute('data-visual');
  await expect.poll(() => savedVisual(fixtureDir, id)?.format).toEqual({});
  await inspector(page).getByRole('button', {name: /精调样式/}).click();
  const panel = stylePanel(page);
  const select = panel.getByRole('combobox', {name: '已保存个人样式'});
  await select.selectOption({label: emphasis});
  const apply = panel.getByRole('button', {name: '应用样式', exact: true});
  await apply.focus();
  await capture(page, info, 'manual-apply');
  await apply.press('Enter');
  await expect.poll(() => savedVisual(fixtureDir, id)?.format.card?.fontSize).toBe(60);
  const undo = page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true});
  await undo.click();
  await expect.poll(() => savedVisual(fixtureDir, id)?.format).toEqual({});
  await expect(frames(page)).toHaveCount(1);
  await undo.click();
  await expect(frames(page)).toHaveCount(0);
});
async function openStyles(page) {
  await openLibrary(page);
  await library(page).getByRole('button', {name: '个人样式', exact: true}).click();
}

function styledTile(page, name) {
  return library(page).getByRole('button', {name: '用「' + name + '」新增卡片', exact: true});
}

function publication(fixtureDir) {
  const {published_json, published_rev, published_at} = reportRow(fixtureDir);
  return [published_json, published_rev, published_at];
}

function countOrders(fixtureDir) {
  const db = new DatabaseSync(join(fixtureDir, 'external', 'manufacturing-v2.sqlite'), {readOnly: true});
  try {
    return db.prepare('SELECT COUNT(DISTINCT id) AS count FROM sales_orders').get().count;
  } finally { db.close(); }
}

test('insert one chosen appearance, undo and reopen the draft, then explicitly bind the SQLite count', async ({
  auditedPage: page, app, fixtureDir,
}, info) => {
  const published = publication(fixtureDir);
  const identifiers = [standard, emphasis];
  const metadataRequests = [];
  page.on('request', request => {
    const url = new URL(request.url());
    if (identifiers.some(value => (request.postData() ?? '').includes(value) || decodeURI(url.href).includes(value))) {
      metadataRequests.push(url.pathname);
    }
  });
  identifiers.push(...await prepare(page, app));
  await openStyles(page);
  const panel = library(page);
  const search = panel.getByRole('textbox', {name: '搜索个人样式'});
  await expect(styledTile(page, standard)).toBeVisible();
  await expect(styledTile(page, emphasis)).toBeVisible();
  await panel.getByRole('button', {name: '图表', exact: true}).click();
  await expect(styledTile(page, emphasis)).toHaveCount(0);
  await panel.getByRole('button', {name: '指标卡', exact: true}).click();
  await search.fill('订单 card');
  await search.press('ArrowDown');
  await expect(styledTile(page, standard)).toBeFocused();
  await page.keyboard.press('Tab');
  const chosen = styledTile(page, emphasis);
  await expect(chosen).toBeFocused();
  await expect(frames(page)).toHaveCount(0);
  await capture(page, info, 'choose-style');

  const width = page.viewportSize().width;
  if (width === 1366) await chosen.click();
  else await chosen.press('Enter');
  const frame = frames(page).and(page.locator('.selected'));
  await expect(frame).toHaveCount(1);
  const id = await frame.getAttribute('data-visual');
  const field = inspector(page).getByRole('combobox', {name: '字段 · 选择字段', exact: true});
  if (width === 375) {
    await expect(field).toBeFocused();
    await expect(panel).toBeHidden();
  } else {
    await expect(chosen).toBeFocused();
  }
  await expect(field).toHaveValue('');
  await expect.poll(() => savedVisual(fixtureDir, id)?.format.card?.color).toBe('#0d5c41');
  const unbound = savedVisual(fixtureDir, id);
  expect(unbound).toMatchObject({type: 'card', wells: {}, filters: [], format: {card: {fontSize: 60}}});
  expect(unbound.wells).toEqual({});
  expect(unbound.format.title).not.toHaveProperty('text');
  expect(unbound).not.toHaveProperty('buttonAction');
  expect(unbound).not.toHaveProperty('description');
  const destination = JSON.parse(reportRow(fixtureDir).doc_json).pages.find(p => p.visuals.some(v => v.id === id));
  await capture(page, info, 'unbound');
  await page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true}).click();
  await expect(frames(page)).toHaveCount(0);
  await expect.poll(() => savedVisual(fixtureDir, id)).toBeUndefined();
  await page.getByRole('button', {name: '重做（Ctrl+Y）', exact: true}).click();
  await expect.poll(() => savedVisual(fixtureDir, id)).toEqual(unbound);

  const draftUrl = app + '/edit/' + reportId + '?page=' + destination.id + '&visual=' + id;
  await page.goto(draftUrl);
  await expect(frame).toHaveAttribute('data-visual', id);
  await page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '构建', exact: true}).click();
  await field.selectOption(JSON.stringify({kind: 'column', table: 'sales_orders', column: 'id'}));
  await expect(inspector(page).locator('.well .chip')).toHaveCount(0);
  expect(savedVisual(fixtureDir, id).wells).toEqual({});
  await inspector(page).getByRole('button', {name: '字段 · 添加字段', exact: true}).press('Enter');
  await inspector(page).locator('.chip-main').press('Enter');
  await page.getByText('非重复计数', {exact: true}).click();
  const sqlCount = countOrders(fixtureDir);
  expect(sqlCount).toBe(3000);
  const value = frame.locator('.card-value');
  await expect(value).toHaveText(sqlCount.toLocaleString('en-US'));
  await expect.poll(() => savedVisual(fixtureDir, id)?.wells.values?.[0]?.agg).toBe('countDistinct');
  await page.goto(draftUrl);
  await expect(value).toHaveText('3,000');
  await expect(value).toHaveCSS('color', 'rgb(13, 92, 65)');
  await expect(value).toHaveCSS('font-size', '60px');
  const bound = savedVisual(fixtureDir, id);
  expect(bound.wells.values[0].field).toEqual({table: 'sales_orders', column: 'id'});
  expect({...bound, wells: {}}).toEqual(unbound);
  if (width === 375) {
    const zoom = page.getByRole('button', {name: '放大', exact: true});
    for (let i = 0; i < 8 && (await frame.boundingBox()).width < 180; i++) await zoom.click();
  }
  await frame.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await capture(page, info, 'bound-reopened');
  expect(publication(fixtureDir)).toEqual(published);
  expect(metadataRequests).toEqual([]);
});

test('two authorized editors on the same browser origin see only their own template choices', async ({
  auditedPage: page, app, fixtureDir,
}, info) => {
  const published = publication(fixtureDir);
  await prepare(page, app);
  await openStyles(page);
  await expect(styledTile(page, emphasis)).toBeVisible();
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const url = app + '/edit/' + reportId + '?page=sales&visual=sales_orders';
  async function switchEditor(username) {
    expect((await page.request.post(app + '/api/auth/logout')).status()).toBe(200);
    await signIn(page, app, username);
    await page.goto(url);
    await expect(page.locator('[data-visual="sales_orders"].selected .card-value')).toHaveText('3,000');
    await openStyles(page);
  }
  await switchEditor('manufacturing_editor_two');
  await expect(library(page).getByText(/还没有个人样式/)).toBeVisible();
  await expect(styledTile(page, emphasis)).toHaveCount(0);
  await capture(page, info, 'second-account');
  const otherStyle = '第二编辑员 · 数字';
  const unused = '临时字号';
  const existingLibrary = await library(page).elementHandle();
  const format = page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '样式', exact: true});
  await format.click();
  await saveAppearance(page, otherStyle);
  await saveAppearance(page, unused);
  await openLibrary(page);
  await expect(styledTile(page, otherStyle)).toBeVisible();
  await expect(styledTile(page, unused)).toBeVisible();
  await expect(styledTile(page, standard)).toHaveCount(0);
  if (await format.getAttribute('aria-pressed') !== 'true') await format.click();
  await stylePanel(page).getByRole('combobox', {name: '已保存个人样式'}).selectOption({label: unused});
  await stylePanel(page).getByRole('button', {name: '删除样式', exact: true}).click();
  await openLibrary(page);
  await expect(styledTile(page, unused)).toHaveCount(0);
  await expect(styledTile(page, otherStyle)).toBeVisible();
  expect(await existingLibrary.evaluate(element => element.isConnected)).toBe(true);
  const count = await frames(page).count();
  await styledTile(page, otherStyle).press('Enter');
  await expect(frames(page)).toHaveCount(count + 1);
  const insertedId = await frames(page).and(page.locator('.selected')).getAttribute('data-visual');
  await expect.poll(() => savedVisual(fixtureDir, insertedId)?.format.card?.color).toBe('#0d5c41');
  await page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true}).click();
  await expect.poll(() => savedVisual(fixtureDir, insertedId)).toBeUndefined();
  await switchEditor('manufacturing_admin');
  await expect(styledTile(page, standard)).toBeVisible();
  await expect(styledTile(page, emphasis)).toBeVisible();
  await expect(styledTile(page, otherStyle)).toHaveCount(0);
  expect(publication(fixtureDir)).toEqual(published);
});
