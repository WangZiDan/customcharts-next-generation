import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { test, expect, fixturePassword } from './fixture.mjs';

test.use({seedMode: '--report-parameter'});

const report = 'r_manufacturing_review', sourcePage = 'parameter_source';
const destination = 'r_parameter_destination', receivingPage = 'customer_detail';
const receiver = JSON.stringify([destination, receivingPage]);
const appearance = {label: '客户订单明细（新按钮）', icon: 'none', background: '#14532d', color: '#fefce8', fontSize: 18};
const draftPath = '/edit/' + report + '?page=' + sourcePage;
const viewPath = '/view/' + report + '?page=' + sourcePage;
const visual = (root, id) => root.locator('[data-visual="' + id + '"]');
const build = page => page.getByRole('complementary', {name: '分析工具', exact: true});
const combo = (page, name) => build(page).getByRole('combobox', {name, exact: true});
const actionOf = (doc, id) => doc.pages.find(p => p.id === sourcePage).visuals.find(v => v.id === id)?.buttonAction;

function reference(fixtureDir) {
  const db = new DatabaseSync(join(fixtureDir, 'external', 'manufacturing-v2.sqlite'), {readOnly: true});
  try {
    const rows = db.prepare('SELECT id, customer_id, department_id FROM sales_orders WHERE id <= 2000 AND customer_id = ? ORDER BY id').all(1);
    const ordinary = db.prepare('SELECT COUNT(*) AS n FROM sales_orders WHERE id <= 2000 AND customer_id > 0').get().n;
    return {rows: rows.map(r => [r.id, r.customer_id, r.department_id]), ordinary};
  } finally {
    db.close();
  }
}

async function documentAt(page, url) {
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  return (await response.json()).doc;
}

async function openEditor(page, app) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width, height: {1440: 900, 1366: 768, 375: 812}[width]});
  const username = 'manufacturing_admin';
  expect((await page.request.post(app + '/api/auth/login', {data: {username, password: fixturePassword(app, username)}})).status()).toBe(200);
  await page.goto(app + draftPath);
  await expect(visual(page, 'parameter_go')).toBeVisible();
}

async function insertButton(page) {
  const library = page.getByRole('region', {name: '组件库', exact: true});
  if (!await library.isVisible()) await page.getByRole('button', {name: '组件与图层', exact: true}).press('Enter');
  await library.getByRole('textbox', {name: '搜索组件'}).fill('button');
  await library.getByRole('button', {name: '新增交互按钮', exact: true}).press('Enter');
  const selected = page.locator('.canvas-page [data-visual].selected');
  await expect(selected.getByRole('button', {name: '配置交互按钮', exact: true})).toBeAttached();
  await expect(combo(page, '按钮点击动作')).toHaveValue('navigate');
  return selected.getAttribute('data-visual');
}

async function publishAndSignInAsViewer(page, app) {
  await page.getByRole('button', {name: '发布', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '发布到用户菜单'});
  await dialog.getByRole('combobox').selectOption(sourcePage);
  const published = page.waitForResponse(r => r.url() === app + '/api/reports/' + report + '/publish' && r.request().method() === 'POST');
  await dialog.getByRole('button', {name: '更新发布菜单', exact: true}).click();
  expect((await published).status()).toBe(200);
  await expect(page).toHaveURL(app + viewPath);
  expect((await page.request.post(app + '/api/auth/logout')).ok()).toBe(true);
  await page.goto(app + viewPath);
  const username = 'manufacturing_viewer';
  await page.getByRole('textbox', {name: '用户名', exact: true}).fill(username);
  await page.getByLabel('密码', {exact: true}).fill(fixturePassword(app, username));
  await page.getByRole('button', {name: '登录', exact: true}).click();
  await expect(visual(page, 'customer_key').getByRole('checkbox', {name: '1', exact: true})).toBeAttached();
  if (page.viewportSize().width === 375) await page.getByRole('button', {name: '手机单列阅读', exact: true}).click();
}

async function selectCustomer(page) {
  const slicer = visual(page, 'customer_key');
  await slicer.locator('.slicer-items').getByText('1', {exact: true}).click();
  await expect(slicer.getByRole('checkbox', {name: '1', exact: true})).toBeChecked();
  await expect(visual(page, 'parameter_source_count').getByText('20', {exact: true})).toBeVisible();
}

function observePreparations(page) {
  const ids = [];
  page.on('request', req => {
    if (req.method() === 'POST' && new URL(req.url()).pathname.endsWith('/prepare-parameter')) ids.push(req.postDataJSON().visualId);
  });
  return ids;
}

async function capture(page, info, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: info.outputPath(name + '.png'), animations: 'disabled', caret: 'hide'});
}

test('author a new customer parameter button, reopen, preview and publish it to a viewer', async ({
  auditedPage: page, app, fixtureDir,
}, info) => {
  const sql = reference(fixtureDir);
  expect(sql.rows).toHaveLength(20);
  const url = app + '/api/reports/' + report;
  const preparations = observePreparations(page);
  await openEditor(page, app);
  const original = await documentAt(page, url + '/published');
  const id = await insertButton(page);
  expect(id).not.toBe('parameter_go');
  await build(page).getByLabel('按钮文字', {exact: true}).fill(appearance.label);
  await combo(page, '按钮图标').selectOption(appearance.icon);
  await build(page).getByLabel('按钮背景', {exact: true}).fill(appearance.background);
  await build(page).getByLabel('按钮文字颜色', {exact: true}).fill(appearance.color);
  await build(page).getByLabel('按钮字号', {exact: true}).fill(String(appearance.fontSize));
  await combo(page, '按钮点击动作').selectOption('reportParameter');
  await expect(combo(page, '按钮点击动作')).toHaveValue('reportParameter');
  const source = combo(page, '跨看板参数来源'), target = combo(page, '跨看板参数目标');
  await expect(source).toHaveValue('');
  await expect(target).toHaveValue('["",""]');
  const blank = {...appearance, kind: 'reportParameter', sourceVisualId: '', reportId: '', pageId: ''};
  await expect.poll(async () => actionOf(await documentAt(page, url), id)).toEqual(blank);
  await source.selectOption('customer_key');
  await expect(target.getByRole('option')).toHaveCount(2);
  await target.selectOption(receiver);
  const bound = {...blank, sourceVisualId: 'customer_key', reportId: destination, pageId: receivingPage};
  await expect.poll(async () => actionOf(await documentAt(page, url), id)).toEqual(bound);
  await page.goto(app + draftPath + '&visual=' + id);
  await expect(visual(page, id)).toHaveClass(/selected/);
  await page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '构建', exact: true}).click();
  await expect(combo(page, '按钮点击动作')).toHaveValue('reportParameter');
  await expect(source).toHaveValue('customer_key');
  await expect(target).toHaveValue(receiver);
  const form = build(page).locator('.pane-section').filter({has: page.getByRole('combobox', {name: '按钮点击动作'})});
  const layout = await form.evaluate(el => {
    const pane = el.closest('.pane-scroll');
    const bounds = pane.getBoundingClientRect();
    const outside = [...el.querySelectorAll('input, select, textarea')].filter(control => {
      const rect = control.getBoundingClientRect();
      return rect.left < bounds.left - 1 || rect.right > bounds.left + pane.clientWidth + 1;
    });
    return {width: el.clientWidth, scrollWidth: el.scrollWidth, paneWidth: pane.clientWidth, paneScrollWidth: pane.scrollWidth,
      outside: outside.map(control => control.getAttribute('aria-label'))};
  });
  await info.attach('form-layout', {body: JSON.stringify(layout), contentType: 'application/json'});
  expect(layout.scrollWidth).toBe(layout.width);
  expect(layout.paneScrollWidth).toBe(layout.paneWidth);
  expect(layout.outside).toEqual([]);

  const receiverName = '合成客户详情看板 / 客户详情受理页 / customer_id (number)';
  await expect(target.locator('option:checked')).toHaveText(receiverName);
  const description = form.getByText(receiverName, {exact: true}).filter({visible: true});
  await expect(target).toHaveAccessibleDescription(receiverName);
  await source.focus();
  await source.press('Tab');
  await expect(target).toBeFocused();
  await expect(target).toHaveCSS('outline-style', 'solid');
  if (page.viewportSize().width === 375) {
    // Keyboard focus alone must reveal the receiver, before any test-driven scrolling.
    await expect(description).toBeInViewport({ratio:1});
    const geometry = await description.evaluate(el => {
      const pane = el.closest('.pane-scroll'), box = el.getBoundingClientRect();
      const top = pane.getBoundingClientRect().top + pane.clientTop;
      return {receiver:box.toJSON(),scrollport:{top,bottom:top+pane.clientHeight},scrollTop:pane.scrollTop};
    });
    await info.attach('phone-receiver-focus', {body: JSON.stringify(geometry), contentType:'application/json'});
    expect(geometry.receiver.bottom).toBeLessThanOrEqual(geometry.scrollport.bottom-4);
  }
  await description.scrollIntoViewIfNeeded();
  await expect(description).toBeInViewport({ratio: 1});
  const textLayout = await description.evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const box = el.getBoundingClientRect(), lines = [...range.getClientRects()];
    return {lines: lines.length, readable: lines.every(line => line.left >= box.left - 1 && line.right <= box.right + 1 &&
      line.top >= box.top - 1 && line.bottom <= box.bottom + 1)};
  });
  expect(textLayout.lines).toBeGreaterThan(1);
  expect(textLayout.readable).toBe(true);
  await info.attach('receiver-layout', {body: JSON.stringify({receiverName, ...textLayout}), contentType: 'application/json'});
  await capture(page, info, 'reopened');

  await page.getByRole('button', {name: '设备预览', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '预览已保存版本'});
  const preset = {1440: 'desktop', 1366: 'laptop', 375: 'phone'}[page.viewportSize().width];
  await dialog.getByRole('combobox', {name: '设备视口'}).selectOption(preset);
  const previewButton = visual(dialog.frameLocator('iframe'), id).getByRole('button', {name: appearance.label});
  await expect(previewButton).toHaveAttribute('aria-disabled', 'true');
  await previewButton.press('Enter');
  await expect(dialog.frameLocator('iframe').locator('.viewer-context')).toContainText('设备预览');
  await dialog.getByRole('button', {name: '关闭设备预览'}).click();
  await page.goto(app + viewPath + '&review=1');
  await selectCustomer(page);
  const draftButton = visual(page, id).getByRole('button', {name: appearance.label});
  await expect(draftButton).toHaveAttribute('aria-disabled', 'true');
  await draftButton.press('Enter');
  await expect(page).toHaveURL(app + viewPath + '&review=1');
  expect(await documentAt(page, url + '/published')).toEqual(original);
  expect(preparations).toEqual([]);

  await page.goto(app + draftPath);
  await publishAndSignInAsViewer(page, app);
  expect(actionOf(await documentAt(page, url + '/published'), id)).toEqual(bound);
  await selectCustomer(page);
  const authored = visual(page, id).getByRole('button', {name: appearance.label});
  await authored.scrollIntoViewIfNeeded();
  await capture(page, info, 'source');
  const prepared = page.waitForResponse(r => r.url() === url + '/prepare-parameter' && r.request().method() === 'POST');
  await authored.click();
  expect((await prepared).status()).toBe(200);
  await expect(page).toHaveURL(app + '/view/' + destination);
  await expect(page.getByRole('status').filter({hasText: '跨看板单键上下文已验证'})).toBeVisible();
  await expect(visual(page, 'customer_count').getByText('20', {exact: true})).toBeVisible();
  const rows = visual(page, 'customer_rows').locator('tbody tr');
  await expect(rows).toHaveCount(sql.rows.length);
  const actual = await rows.evaluateAll(trs => trs.map(tr => [...tr.cells].slice(0, 3).map(td => Number(td.textContent))));
  expect(actual.sort((a, b) => a[0] - b[0])).toEqual(sql.rows);
  expect(await page.evaluate(() => history.state.usr)).toEqual({requiresParameter: true});
  expect(preparations).toEqual([id]);
  await capture(page, info, 'target');
  await info.attach('orders', {body: JSON.stringify({authoredId: id, receivedPath: new URL(page.url()).pathname, orderIds: sql.rows.map(row => row[0])}), contentType: 'application/json'});
});

test('incomplete, ordinary report link and same-report buttons retain their published behavior', async ({auditedPage: page, app, fixtureDir}) => {
  const preparations = observePreparations(page);
  const sql = reference(fixtureDir);
  await openEditor(page, app);
  const incomplete = await insertButton(page);
  await combo(page, '按钮点击动作').selectOption('reportParameter');
  await combo(page, '跨看板参数来源').selectOption('customer_key');
  const ordinary = await insertButton(page);
  await combo(page, '按钮点击动作').selectOption('reportLink');
  await combo(page, '目标已发布看板').selectOption(destination);
  await publishAndSignInAsViewer(page, app);
  const published = await documentAt(page, app + '/api/reports/' + report + '/published');
  expect(actionOf(published, incomplete)).toBeUndefined();
  const blocked = visual(page, incomplete).getByRole('button');
  await expect(blocked).toHaveAttribute('aria-disabled', 'true');
  await selectCustomer(page);
  await blocked.press('Enter');
  await expect(page).toHaveURL(app + viewPath);
  await visual(page, ordinary).getByRole('button').click();
  await expect(page).toHaveURL(app + '/view/' + destination);
  expect(sql.ordinary).toBe(1968);
  await expect(visual(page, 'customer_count').locator('.card-value')).toHaveText('1,968');
  await expect(page.getByRole('status').filter({hasText: '跨看板单键上下文已验证'})).toHaveCount(0);
  await page.goto(app + '/view/' + report + '?page=button_source');
  await visual(page, 'button_department').locator('.slicer-items').getByText('1', {exact: true}).click();
  await visual(page, 'button_go').getByRole('button').click();
  await expect(visual(page, 'button_count').locator('.card-value')).toHaveText('991');
  expect(preparations).toEqual([]);
});
