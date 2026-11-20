import { test, expect, fixturePassword } from './fixture.mjs';

const report = '/r_manufacturing_review';
const edit = '/edit' + report + '?page=sales';
const published = '/view' + report + '?page=sales';

test.beforeEach(async ({ page }) => {
  const { width } = page.viewportSize();
  if (width === 1366) await page.setViewportSize({ width, height: 768 });
  if (width === 375) await page.setViewportSize({ width, height: 812 });
});

async function signIn(page, app, username = 'manufacturing_admin') {
  const response = await page.request.post(app + '/api/auth/login', {
    data: { username, password: fixturePassword(app, username) },
  });
  expect(response.status()).toBe(200);
}

async function capture(page, info, name) {
  if (name === 'designer') await expect(page.locator('.save-state')).toHaveText('已保存');
  if (name === 'designer' || name === 'published') {
    const charts = page.locator('.canvas-page .echart canvas');
    await expect(charts).toHaveCount(3);
    // Canvas animations continue independently of Playwright's CSS animation setting.
    let previous;
    await expect.poll(async () => {
      const frame = await charts.evaluateAll(nodes => nodes.map(canvas => canvas.toDataURL()).join('|'));
      const settled = frame === previous;
      previous = frame;
      return settled;
    }, { intervals: [200] }).toBe(true);
  }
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled', caret: 'hide' });
}

async function loadedReport(page) {
  await expect(page.locator('[data-visual="sales_orders"] .card-value')).toHaveText('3,000');
  await expect(page.locator('[data-visual="sales_trend"] canvas').first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

async function measureCanvas(page) {
  return page.locator('.canvas-wrap').evaluate(wrap => {
    const sheet = wrap.querySelector('.canvas-page');
    const rect = sheet.getBoundingClientRect();
    const measure = selector => {
      const element = document.querySelector(selector);
      if (!element || !element.getClientRects().length) return null;
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    return {
      viewport: measure('.canvas-wrap'),
      client: { width: wrap.clientWidth, height: wrap.clientHeight },
      authored: { width: sheet.offsetWidth, height: sheet.offsetHeight },
      rendered: { width: rect.width, height: rect.height },
      scale: new DOMMatrixReadOnly(getComputedStyle(sheet).transform).a,
      topbar: measure('.topbar, .next-topbar'),
      workflow: measure('.studio-workflow'), ribbon: measure('.ribbon'),
      footer: measure('.editor-footer'), library: measure('.studio-library-dock'),
      inspector: measure('.studio-inspector'), rail: measure('.next-rail'),
      readerTools: measure('.viewer-toolbar'), filterBar: measure('.filter-bar'),
    };
  });
}

test('measure the dashboard and designer at default fit', async ({ auditedPage: page, app, browser }, info) => {
  const size = page.viewportSize();
  const mobile = size.width === 375;
  const evidence = { screen: size, chromium: browser.version() };
  await signIn(page, app);
  await page.goto(app + '/');
  const first = page.locator('.next-explore-card').first();
  await expect(first.getByRole('link').first()).toBeVisible();
  evidence.firstDashboardCard = await first.boundingBox();
  await capture(page, info, 'explore');

  await page.goto(app + published);
  await loadedReport(page);
  evidence.dashboard = await measureCanvas(page);
  await capture(page, info, 'published');
  if (mobile) {
    const menu = page.getByRole('button', { name: '打开主导航', exact: true });
    await menu.focus();
    await menu.press('Enter');
    await expect(page.locator('.next-published-nav a[aria-current="page"]')).toBeFocused();
    await expect(page.locator('.next-stage')).toHaveAttribute('inert', '');
    await capture(page, info, 'drawer');
    await page.keyboard.press('Escape');
    await expect(menu).toBeFocused();
    expect((await menu.boundingBox()).height).toBeGreaterThanOrEqual(44);
  } else {
    const currentTitle = page.locator('.next-published-nav a[aria-current="page"] > span');
    expect(await currentTitle.evaluate(el => el.scrollHeight <= el.clientHeight + 1)).toBe(true);
    await expect(page.getByRole('button', { name: '适应宽度', exact: true })).toHaveAttribute('aria-pressed', 'true');
    expect(evidence.dashboard.scale).toBeCloseTo((evidence.dashboard.client.width - 32) / 1280, 5);
  }

  await page.goto(app + edit);
  await loadedReport(page);
  const library = page.getByRole('complementary', { name: '组件与图层', exact: true });
  const inspector = page.getByRole('complementary', { name: '分析工具', exact: true });
  if (mobile) {
    await expect(library).toBeHidden();
    await expect(inspector).toBeHidden();
  } else {
    await expect(library).toBeVisible();
    await expect(inspector).toBeVisible();
  }
  await expect(page.locator('.zoom-label')).toHaveClass(/fit/);
  const designer = await measureCanvas(page);
  const widthFit = (designer.client.width - 56) / designer.authored.width;
  const heightFit = (designer.client.height - 56) / designer.authored.height;
  expect(designer.authored).toEqual({ width: 1280, height: 960 });
  expect(designer.scale).toBeCloseTo(Math.min(widthFit, heightFit), 5);
  expect(designer.rendered.width / designer.authored.width).toBeCloseTo(designer.scale, 5);
  expect(designer.rendered.height / designer.authored.height).toBeCloseTo(designer.scale, 5);
  evidence.designer = { ...designer, widthFit, heightFit, bindingAxis: widthFit < heightFit ? 'width' : 'height' };
  await capture(page, info, 'designer');
  await info.attach('work-area', { body: JSON.stringify(evidence), contentType: 'application/json' });
});

test('desktop publication uses the compact style while respecting the saved report', async ({ auditedPage: page, app }, info) => {
  test.skip(page.viewportSize().width < 1024, 'Desktop published presentation');
  await signIn(page, app);
  const snapshot = await readDoc(page, app, '/published');
  await page.goto(app + published);
  await loadedReport(page);

  const reader = page.locator('.desktop-reader');
  await expect(reader).toBeVisible();
  await expect(reader.locator('.reader-document')).toHaveCSS('background-color', 'rgb(243, 244, 244)');
  // The older fixture authored its canvas color and used string-valued visual backgrounds.
  await expect(page.locator('.canvas-page')).toHaveCSS('background-color', 'rgb(241, 245, 249)');
  const card = page.locator('[data-visual="sales_orders"]');
  await expect(card.locator('.vz')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(card.locator('.card-value')).toHaveCSS('font-size', '30px');
  const slicer = page.locator('[data-visual="sales_filter"] .slicer-items');
  await expect(slicer.locator('.slicer-tile').first()).toBeVisible();
  expect(await slicer.evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true);
  const table = page.locator('[data-visual="sales_detail"]');
  await expect(table.locator('thead th').first()).toHaveCSS('background-color', 'rgb(238, 240, 239)');
  await expect(table.getByRole('button', { name: '导出 Excel', exact: true })).toBeVisible();

  const chart = page.locator('[data-visual="sales_trend"]');
  const help = chart.getByRole('button', { name: '图表说明', exact: true });
  const drill = chart.getByRole('button', { name: '下钻', exact: true });
  await help.click();
  await expect(page.locator('.visual-explanation')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.visual-explanation')).toBeHidden();
  await drill.click();
  await expect(drill).toHaveAttribute('aria-pressed', 'true');
  await drill.click();
  await expect(drill).toHaveAttribute('aria-pressed', 'false');

  const toolbar = reader.locator('.viewer-toolbar');
  const [title, pages, controls] = await Promise.all(['.viewer-header', '.viewer-page-switch', '.viewer-display-controls']
    .map(selector => toolbar.locator(selector).boundingBox()));
  expect(Math.abs(title.y - pages.y)).toBeLessThan(4);
  expect(Math.abs(pages.y - controls.y)).toBeLessThan(4);
  await page.mouse.move(1, 1);
  await capture(page, info, 'published');

  await page.getByLabel('界面外观（不改变看板主题）', { exact: true }).selectOption('dark');
  await expect(reader.locator('.reader-document')).toHaveCSS('background-color', 'rgb(24, 27, 32)');
  await expect(card.locator('.vz')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.screenshot({ path: info.outputPath('published-dark.png'), animations: 'disabled' });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(reader).toHaveCount(0);
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(reader).toBeVisible();
  await page.goto(app + published + '&review=1');
  await loadedReport(page);
  await expect(reader).toHaveCount(0);
  await expect(card.locator('.card-value')).toHaveCSS('font-size', '36px');
  expect(await readDoc(page, app, '/published')).toEqual(snapshot);
});

async function densityControl(page) {
  const menu = page.getByRole('button', { name: '打开主导航', exact: true });
  if (page.viewportSize().width === 375) await menu.press('Enter');
  return page.getByRole('combobox', { name: '显示密度', exact: true });
}

async function readDoc(page, app, suffix = '') {
  const response = await page.request.get(app + '/api/reports' + report + suffix);
  expect(response.status()).toBe(200);
  return (await response.json()).doc;
}

const geometry = doc => doc.pages.map(({ id, width, height, visuals }) => ({
  id, width, height, visuals: visuals.map(({ id, x, y, w, h }) => ({ id, x, y, w, h })),
}));

test('account density survives reload and applies to open designers without changing the report', async ({ auditedPage: page, app }, info) => {
  await signIn(page, app);
  const draft = geometry(await readDoc(page, app));
  const snapshot = await readDoc(page, app, '/published');
  const mobile = page.viewportSize().width === 375;
  await page.goto(app + '/');
  const setting = await densityControl(page);
  await expect(setting).toHaveValue('compact');
  await setting.selectOption('comfortable');
  await page.reload();
  await expect(await densityControl(page)).toHaveValue('comfortable');

  await page.goto(app + edit);
  await loadedReport(page);
  await expect(page.locator('.next-studio')).not.toHaveClass(/density-compact/);
  const comfortable = await measureCanvas(page);
  const settingsPage = await page.context().newPage();
  await settingsPage.setViewportSize(page.viewportSize());
  try {
    await settingsPage.goto(app + '/');
    await (await densityControl(settingsPage)).selectOption('compact');
    await expect(page.locator('.next-studio')).toHaveClass(/density-compact/);
  } finally {
    await settingsPage.close();
  }
  await page.reload();
  await loadedReport(page);
  await expect(page.locator('.next-studio')).toHaveClass(/density-compact/);
  const compact = await measureCanvas(page);
  if (!mobile) {
    expect(compact.client.height).toBeGreaterThan(comfortable.client.height);
    expect(compact.client.width).toBeGreaterThan(comfortable.client.width);
    expect(compact.scale).toBeGreaterThan(comfortable.scale);
  }

  const stages = page.getByRole('navigation', { name: '分析构建流程' });
  await stages.getByRole('button', { name: /连接模型/ }).focus();
  await page.keyboard.press('Tab');
  const reportStage = stages.getByRole('button', { name: /编排看板/ });
  await expect(reportStage).toBeFocused();
  expect(await reportStage.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none')).toBe(true);

  const library = page.getByRole('complementary', { name: '组件与图层', exact: true });
  const libraryToggle = page.getByRole('button', { name: '组件与图层', exact: true });
  if (!mobile) {
    await libraryToggle.press('Enter');
    await expect(library).toBeHidden();
  }
  await libraryToggle.press('Enter');
  await expect(library).toBeVisible();
  await library.getByRole('button', { name: '页面与图层', exact: true }).press('Enter');
  await expect(library.getByRole('button', { name: '页面与图层', exact: true })).toBeFocused();
  await capture(page, info, 'layers-keyboard');
  const modes = page.getByRole('group', { name: '分析工具面板' });
  await modes.getByRole('button', { name: '构建', exact: true }).press('Enter');
  await expect(page.getByRole('complementary', { name: '分析工具', exact: true })).toBeVisible();
  await expect(modes.getByRole('button', { name: '构建', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await modes.getByRole('button', { name: '构建', exact: true }).press('Enter');
  await page.getByRole('button', { name: '放大', exact: true }).press('Enter');
  await expect(page.locator('.zoom-label')).not.toHaveClass(/fit/);
  await page.locator('.zoom-label').press('Enter');
  await expect(page.locator('.zoom-label')).toHaveClass(/fit/);
  expect(geometry(await readDoc(page, app))).toEqual(draft);
  expect(await readDoc(page, app, '/published')).toEqual(snapshot);

  // A second account in the same browser keeps its own preference.
  await page.goto(app + '/');
  await (await densityControl(page)).selectOption('comfortable');
  await signIn(page, app, 'manufacturing_viewer');
  await page.goto(app + published);
  await loadedReport(page);
  await expect(await densityControl(page)).toHaveValue('compact');
  await info.attach('density-modes', { body: JSON.stringify({ comfortable, compact }), contentType: 'application/json' });
});
