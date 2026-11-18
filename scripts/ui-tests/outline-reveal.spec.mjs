import { DatabaseSync } from 'node:sqlite';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test, expect, fixturePassword } from './fixture.mjs';

const report = '/api/reports/r_manufacturing_review';
const route = '/edit/r_manufacturing_review?page=production';
const target = 'sales_orders';
const title = '销售订单数';
const wrap = page => page.locator('.studio-report .canvas-wrap');
const frame = (page, id) => wrap(page).locator('[data-visual="' + id + '"]');
const toggle = page => page.getByRole('button', {name: '组件与图层', exact: true});
const layer = (page, name) => page.locator('.studio-outline-objects').getByTitle(name, {exact: true});

async function read(page, url) {
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  return response.json();
}

async function openDashboard(page, app) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width, height: {1440: 900, 1366: 768, 375: 812}[width]});
  const username = 'manufacturing_admin';
  expect((await page.request.post(app + '/api/auth/login', {data: {username, password: fixturePassword(app, username)}})).status()).toBe(200);
  const url = app + report;
  const published = await read(page, url + '/published');
  const {doc, model, revision, datasourceId} = await read(page, url);
  // The admin fields pane synchronizes common-column flags on first open.
  // Initialize that separate piece of fixture metadata before observing undo and saves.
  const {names} = await read(page, app + '/api/datasources/' + datasourceId + '/common-columns');
  for (const table of model.tables) {
    for (const col of table.columns) col.tech = names.includes(col.name.toLowerCase()) || undefined;
  }
  const sales = doc.pages.find(p => p.id === 'sales');
  Object.assign(sales, {width: 2400, height: 1700});
  Object.assign(sales.visuals.find(v => v.id === target), {x: 2112, y: 1456, w: 224, h: 128, groupId: 'sales-kpis'});
  sales.visuals.find(v => v.id === 'sales_amount').groupId = 'sales-kpis';
  Object.assign(sales.visuals.find(v => v.id === 'sales_detail'), {x: 1456, y: 1200});
  expect((await page.request.put(url, {data: {revision, doc, model}})).status()).toBe(200);
  const draft = await read(page, url);
  await page.goto(app + route);
  await expect(frame(page, 'planned').locator('.card-value')).toHaveText(/[0-9]/);
  const zoom = page.locator('.zoom-label');
  await expect(zoom).toHaveText(/适应 [1-9]\d?%/);
  for (let step = 0; step < 12; step++) {
    const current = Number((await zoom.innerText()).match(/\d+/)[0]);
    if (current === 100) break;
    await page.getByRole('button', {name: current < 100 ? '放大' : '缩小', exact: true}).click();
    await expect(zoom).not.toHaveText(new RegExp('^(适应 )?' + current + '%$'));
  }
  await expect(zoom).toHaveText('100%');
  return {draft, published, url};
}

async function openOutline(page, query) {
  if (await toggle(page).getAttribute('aria-expanded') === 'false') await toggle(page).press('Enter');
  await page.getByRole('button', {name: '页面与图层', exact: true}).click();
  await page.getByRole('textbox', {name: '查找页面或组件', exact: true}).fill(query);
}

async function viewport(page, id) {
  return frame(page, id).evaluate(el => {
    const scroller = el.closest('.canvas-wrap');
    const bounds = element => {
      const {x,y,width,height} = element.getBoundingClientRect();
      return {x,y,width,height};
    };
    const box = bounds(el), view = bounds(scroller);
    view.width = scroller.clientWidth;
    view.height = scroller.clientHeight;
    const inside = box.x >= view.x - 1 && box.x + box.width <= view.x + view.width + 1 &&
      box.y >= view.y - 1 && box.y + box.height <= view.y + view.height + 1;
    const hits = [[0.1,0.1], [0.5,0.5], [0.9,0.9]].map(([x,y]) =>
      el.contains(document.elementFromPoint(box.x + box.width*x, box.y + box.height*y)));
    return {box, view, inside, unobstructed: hits.every(Boolean),
      canvasScroll: [scroller.scrollLeft, scroller.scrollTop], windowScroll: [scrollX, scrollY],
      workAreaScroll: el.closest('.studio-report').scrollLeft,
      focus: document.activeElement?.textContent?.trim(),
      outlineOpen: !document.querySelector('#studio-library-dock').hidden,
      zoom: document.querySelector('.zoom-label').textContent};
  });
}

test('outline reveals a cross-page SQLite card while retaining the selected group and draft', async ({
  auditedPage: page, app, fixtureDir,
}, info) => {
  const {draft, published, url} = await openDashboard(page, app);
  const width = page.viewportSize().width;
  const database = new DatabaseSync(join(fixtureDir, 'external/manufacturing-v2.sqlite'), {readOnly: true});
  let orders;
  try { orders = database.prepare('SELECT COUNT(DISTINCT id) AS n FROM sales_orders').get().n; }
  finally { database.close(); }
  const writes = [];
  page.on('request', req => {
    if (req.method() === 'PUT' && req.url() === url) writes.push(req.url());
  });
  await openOutline(page, title);
  const row = layer(page, title);
  const before = await viewport(page, 'planned');
  if (width === 1366) await row.click();
  else await row.press('Enter');
  await expect(frame(page, target)).toHaveClass(/selected/);
  await expect(frame(page, 'sales_amount')).toHaveClass(/selected/);
  await expect(frame(page, target).locator('.card-value')).toHaveText(orders.toLocaleString('en-US'));
  await expect(frame(page, 'sales_detail').locator('tbody tr').first()).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
  const after = await viewport(page, target);
  await page.screenshot({path: info.outputPath('outline-activation.png'), animations: 'disabled', caret: 'hide'});
  await writeFile(info.outputPath('location.json'), JSON.stringify({viewport: page.viewportSize(), orders, before, after}, null, 2));
  expect(after.inside).toBe(true);
  expect(after.unobstructed).toBe(true);
  expect(after.windowScroll).toEqual(before.windowScroll);
  expect(after.workAreaScroll).toBe(before.workAreaScroll);
  expect(after.zoom).toBe(before.zoom);
  await expect(width === 375 ? toggle(page) : row).toBeFocused();
  await expect(page).toHaveURL(app + route);
  await expect(page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true})).toBeDisabled();
  expect(await read(page, url)).toEqual(draft);
  expect(await read(page, url + '/published')).toEqual(published);
  expect(writes).toEqual([]);
  const queried = await page.request.post(app + '/api/query', {data: {
    mode: 'published', reportId: 'r_manufacturing_review', pageId: 'sales', visualId: target,
  }});
  expect(queried.status()).toBe(200);
  expect((await queried.json()).main.rows).toEqual([[orders]]);
});

test('repeated outline activation scrolls only the clipped axis, including an overflowing dock', async ({auditedPage: page, app}, info) => {
  await openDashboard(page, app);
  for (const pct of ['110%', '120%']) {
    await page.getByRole('button', {name: '放大', exact: true}).click();
    await expect(page.locator('.zoom-label')).toHaveText(pct);
  }
  await page.getByTitle('展开筛选器', {exact: true}).click();
  const phone = page.viewportSize().width === 375;
  const area = page.locator('.studio-report');
  const row = layer(page, title);
  await openOutline(page, title);
  // Use the actual tab sequence from the search, past the page expander and page name.
  for (let tab = 0; tab < 3; tab++) await page.keyboard.press('Tab');
  await expect(row).toBeFocused();
  if (phone) {
    await area.evaluate(el => { el.scrollLeft = el.scrollWidth; });
  }
  const dockOffset = await area.evaluate(el => el.scrollLeft);
  if (phone) expect(dockOffset).toBeGreaterThan(0);
  await page.keyboard.press('Space');
  const revealed = await viewport(page, target);
  expect(revealed.inside && revealed.unobstructed).toBe(true);
  expect(revealed.windowScroll).toEqual([0, 0]);
  await expect(page.locator('.filters-pane')).toBeVisible();
  expect(revealed.zoom).toBe('120%');
  await info.attach('filter-dock-location', {body: JSON.stringify({dockOffset, revealed}), contentType: 'application/json'});
  if (phone) {
    await expect(frame(page, target).locator('.card-value')).toHaveText('3,000');
    await page.screenshot({path: info.outputPath('filtered-reveal.png'), animations: 'disabled'});
  }

  for (const axis of ['scrollLeft', 'scrollTop']) {
    const otherAxis = axis === 'scrollLeft' ? 1 : 0;
    await wrap(page).evaluate((el, axis) => { el[axis] = 0; }, axis);
    expect((await viewport(page, target)).inside).toBe(false);
    await openOutline(page, title);
    await row.click();
    const restored = await viewport(page, target);
    expect(restored.inside && restored.unobstructed).toBe(true);
    expect(restored.canvasScroll[otherAxis]).toBe(revealed.canvasScroll[otherAxis]);
  }
  const visible = await viewport(page, target);
  await openOutline(page, title);
  await row.press('Enter');
  expect((await viewport(page, target)).canvasScroll).toEqual(visible.canvasScroll);

  // This slicer is wider than the filtered canvas at all three sizes. Reveal its leading controls.
  const wide = '事业部筛选 · 联动本页图表';
  await openOutline(page, wide);
  await page.locator('.studio-outline-page').filter({has: page.getByTitle('销售经营总览', {exact: true})})
    .getByTitle(wide, {exact: true}).click();
  const slicer = await viewport(page, 'sales_filter');
  expect(slicer.box.width).toBeGreaterThan(slicer.view.width);
  expect(Math.abs(slicer.box.x - slicer.view.x)).toBeLessThanOrEqual(1);
  expect(slicer.box.y).toBeGreaterThanOrEqual(slicer.view.y);
  expect(slicer.windowScroll).toEqual([0, 0]);
});

test('direct selection, nudge, undo, refresh and later navigation do not replay an outline jump', async ({auditedPage: page, app}) => {
  const {draft, published, url} = await openDashboard(page, app);
  await openOutline(page, title);
  await layer(page, title).click();
  await page.keyboard.press('Escape');
  await expect(frame(page, target)).not.toHaveClass(/selected/);
  // Pan until just the left edge of the card is visible, then click actual screen coordinates.
  const point = await frame(page, target).evaluate(el => {
    const viewport = el.closest('.canvas-wrap');
    const view = viewport.getBoundingClientRect();
    viewport.scrollBy({left: el.getBoundingClientRect().left - view.left - viewport.clientWidth + 40});
    const box = el.getBoundingClientRect();
    return {x: box.left + 16, y: box.top + 20};
  });
  const partial = await viewport(page, target);
  expect(partial.inside).toBe(false);
  await page.mouse.click(point.x, point.y);
  await expect(frame(page, target)).toHaveClass(/selected/);
  await expect(frame(page, 'sales_amount')).toHaveClass(/selected/);
  expect((await viewport(page, target)).canvasScroll).toEqual(partial.canvasScroll);

  const moved = structuredClone(draft.doc);
  for (const v of moved.pages.find(p => p.id === 'sales').visuals) if (v.groupId === 'sales-kpis') v.x += 4;
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await read(page, url)).doc).toEqual(moved);
  expect((await viewport(page, target)).canvasScroll).toEqual(partial.canvasScroll);
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await read(page, url)).doc).toEqual(draft.doc);
  await expect(page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true})).toBeDisabled();
  expect((await viewport(page, target)).canvasScroll).toEqual(partial.canvasScroll);

  await wrap(page).evaluate(el => el.scrollTo(0, 0));
  const refresh = page.waitForResponse(r => r.url().endsWith('/api/query') && r.request().postDataJSON()?.visualId === target);
  await page.getByRole('button', {name: '重新取数', exact: true}).click();
  expect((await refresh).status()).toBe(200);
  for (const name of ['生产与质量', '销售经营总览']) {
    await page.locator('.page-tab').getByText(name, {exact: true}).click();
  }
  await expect(frame(page, target).locator('.card-value')).toHaveText('3,000');
  await expect(wrap(page).locator('.selected')).toHaveCount(0);
  expect((await viewport(page, target)).canvasScroll).toEqual([0, 0]);

  await page.reload();
  await expect(frame(page, 'planned')).toBeAttached();
  await expect(page.locator('.zoom-label')).toContainText('适应');
  await openOutline(page, title);
  await layer(page, title).press('Enter');
  await expect(frame(page, target)).toHaveClass(/selected/);
  const fit = await viewport(page, target);
  expect(fit.inside && fit.unobstructed).toBe(true);
  expect(fit.canvasScroll).toEqual([0, 0]);
  expect(fit.zoom).toContain('适应');
  expect((await read(page, url)).doc).toEqual(draft.doc);
  expect(await read(page, url + '/published')).toEqual(published);
});
