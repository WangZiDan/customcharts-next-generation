import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { test as base, expect, fixturePassword } from './fixture.mjs';

const reportId = 'r_manufacturing_review';
const metadataPath = '/api/datasources/ds_manufacturing_review/common-columns';
const prompt = '按 day_id 按月统计销售净额（元）趋势和异常报告';
const deniedField = { table: 'finance_entries', column: 'amount_cents' };
const salesPage = doc => doc.pages.find(page => page.id === 'sales');

async function login(request, app, username) {
  const response = await request.post(app + '/api/auth/login', {
    data: { username, password: fixturePassword(app, username) },
  });
  expect(response.status()).toBe(200);
  return (await response.json()).role;
}

async function read(request, url) {
  const response = await request.get(url);
  expect(response.status()).toBe(200);
  return response.json();
}

function referenceSales(fixtureDir) {
  const db = new DatabaseSync(join(fixtureDir, 'external', 'manufacturing-v2.sqlite'), { readOnly: true });
  try {
    expect(db.prepare("SELECT value FROM fixture_metadata WHERE key = 'synthetic'").get().value).toBe('true');
    const query = db.prepare(`
      SELECT substr(s.order_date, 1, 7) AS month, SUM(i.net_cents) AS cents
      FROM sales_orders AS s JOIN sales_order_items AS i ON i.order_id = s.id
      WHERE (:department IS NULL OR s.department_id = :department)
        AND (:lastOrder IS NULL OR s.id <= :lastOrder)
      GROUP BY month ORDER BY month
    `);
    const rows = (department, lastOrder) => query.all({ department, lastOrder }).map(r => [r.month, r.cents / 100]);
    const scoped = rows(1, 2000);
    expect(scoped).toHaveLength(11);
    expect(scoped[0]).not.toEqual(rows(null, 2000)[0]);
    expect(scoped.at(-1)).not.toEqual(rows(1, null).at(-1));
    return scoped;
  } finally {
    db.close();
  }
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function checkAnalysis(output, rows) {
  expect(output.plan).toMatchObject({ method: 'local-rules', status: 'ready', visual: { type: 'line' } });
  expect(output.plan.visual.wells.axis[0]).toMatchObject({ field: { table: 'calendar', column: 'day_id' }, grain: 'month' });
  expect(output.plan.visual.wells.values[0].measureId).toBe('sales_yuan');
  expect(output).not.toHaveProperty('rows');
  expect(output).not.toHaveProperty('sql');
  expect(output.report).not.toHaveProperty('sql');
  expect(output.report).toMatchObject({ method: 'local-rules', rowsAnalyzed: rows.length, partial: false });
  expect(output.report.metrics).toHaveLength(1);
  const values = rows.map(([, amount]) => amount);
  const first = values[0], last = values.at(-1), change = last - first;
  const metric = output.report.metrics[0];
  expect(metric).toMatchObject({ count: values.length, missing: 0 });
  for (const [key, expected] of Object.entries({ first, last, change, percent: change / Math.abs(first) * 100 })) {
    expect(metric.trend[key]).toBeCloseTo(expected, 5);
  }
  expect(metric.min).toBeCloseTo(Math.min(...values), 5);
  expect(metric.max).toBeCloseTo(Math.max(...values), 5);
  expect(metric.average).toBeCloseTo(values.reduce((sum, value) => sum + value, 0) / values.length, 5);
  const center = median(values), mad = median(values.map(value => Math.abs(value - center)));
  const unusual = rows.filter(([, value]) => mad > 0 && 0.67448975 * Math.abs(value - center) / mad > 3.5);
  expect(metric.anomalies.map(({ label, value }) => [label, value])).toEqual(unusual);
}

const test = base.extend({
  scope: async ({ app, fixtureDir, request: admin }, provide) => {
    const url = app + '/api/reports/' + reportId;
    expect(await login(admin, app, 'manufacturing_admin')).toBe('editor');
    const policy = await read(admin, url + '/access');
    const grant = policy.grants.find(item => item.id === 'grant_dept');
    expect(grant).toMatchObject({
      actions: ['view'], pageIds: ['sales'], visualIds: null,
      filters: [{ field: { table: 'sales_orders', column: 'department_id' }, op: 'in', values: [1] }],
    });
    grant.actions.push('design');
    grant.deniedFields.push(deniedField);
    expect((await admin.put(url + '/access', { data: policy })).status()).toBe(200);

    const draft = await read(admin, url);
    const sales = salesPage(draft.doc);
    expect(sales.filters).toEqual([]);
    sales.filters.push({ id: 'analysis_orders', field: { table: 'sales_orders', column: 'id' }, op: 'lte', values: [2000] });
    expect((await admin.put(url, { data: { doc: draft.doc, revision: draft.revision } })).status()).toBe(200);
    const fullDraft = await read(admin, url);
    const published = await read(admin, url + '/published');
    const checkPublication = async () => {
      // Compare the whole snapshot, including its timestamp, without logging session-bound metadata.
      expect(isDeepStrictEqual(await read(admin, url + '/published'), published)).toBe(true);
    };
    await provide({ url, fullDraft, checkPublication, rows: referenceSales(fixtureDir) });
  },
});

test('SQLite analysis and saved draft respect the department, page and field permissions', async ({
  app, scope, playwright, request: admin,
}, info) => {
  const { url, rows, fullDraft, checkPublication } = scope;
  const actor = await playwright.request.newContext();
  try {
    expect(Array.isArray((await read(admin, app + metadataPath)).names)).toBe(true);
    expect(await login(actor, app, 'manufacturing_viewer')).toBe('viewer');
    expect((await read(actor, url + '/published')).permissions).toContain('view');
    expect((await actor.get(url)).status()).toBe(403);
    expect((await actor.get(url + '/review')).status()).toBe(403);
    expect((await actor.put(url, { data: { revision: fullDraft.revision, doc: fullDraft.doc } })).status()).toBe(403);
    const viewerAnalysis = await actor.post(url + '/analysis', { data: { pageId: 'sales', prompt } });
    expect(viewerAnalysis.status()).toBe(403);
    expect(await viewerAnalysis.json()).not.toHaveProperty('report');

    expect(await login(actor, app, 'manufacturing_department')).toBe('viewer');
    const before = await read(actor, url);
    expect(before.permissions).toContain('design');
    expect(before.permissions).not.toContain('publish');
    expect(before.doc.pages.map(page => page.id)).toEqual(['sales']);
    const finance = model => model.tables.find(table => table.id === deniedField.table).columns.map(column => column.name);
    expect(finance(fullDraft.model)).toContain(deniedField.column);
    expect(finance(before.model)).not.toContain(deniedField.column);
    expect((await actor.get(app + metadataPath)).status()).toBe(403);
    expect((await actor.post(url + '/publish')).status()).toBe(403);
    const otherPage = await actor.post(url + '/analysis', { data: { pageId: 'finance', prompt } });
    expect(otherPage.status()).toBe(403);
    expect(await otherPage.json()).not.toHaveProperty('report');

    const response = await actor.post(url + '/analysis', { data: { pageId: 'sales', prompt } });
    expect(response.status()).toBe(200);
    const analysis = await response.json();
    checkAnalysis(analysis, rows);
    expect(await read(admin, url)).toEqual(fullDraft);
    const edited = structuredClone(before.doc);
    const chart = { ...analysis.plan.visual, id: 'analysis_preview' };
    salesPage(edited).visuals.push(chart);
    expect((await actor.put(url, { data: { revision: before.revision, doc: edited } })).status()).toBe(200);
    const saved = await read(actor, url + '/review');
    expect(saved.doc).toEqual(edited);
    const preview = await actor.post(app + '/api/query', { data: {
      reportId, mode: 'draft', pageId: 'sales', visualId: chart.id,
      pageFilters: salesPage(saved.doc).filters, reportFilters: saved.doc.filters, extra: [],
    } });
    expect(preview.status()).toBe(200);
    expect((await preview.json()).main.rows).toEqual(rows);
    const after = await read(admin, url);
    const expected = structuredClone(fullDraft.doc);
    salesPage(expected).visuals.push(chart);
    expect(after.doc).toEqual(expected);
    expect(after.model).toEqual(fullDraft.model);
    await checkPublication();
    expect((await actor.put(url, { data: { revision: after.revision, doc: before.doc } })).status()).toBe(200);
    expect((await read(admin, url)).doc).toEqual(fullDraft.doc);
    await checkPublication();
    await info.attach('scoped-api', { contentType: 'application/json', body: JSON.stringify({
      method: analysis.plan.method, months: rows.length, first: rows[0], last: rows.at(-1),
      change: analysis.report.metrics[0].trend.change,
      anomalyMonths: analysis.report.metrics[0].anomalies.map(a => a.label),
      previewRowsMatched: rows.length,
    }) });
  } finally {
    await actor.dispose();
  }
});

test('restricted designer analyzes, previews and undoes a saved chart without source metadata', async ({
  app, scope, auditedPage: page, request: admin,
}, info) => {
  const { url, rows, fullDraft, checkPublication } = scope;
  const sourceRequests = [], errors = [];
  page.on('request', req => {
    if (new URL(req.url()).pathname.endsWith('/common-columns')) sourceRequests.push(req.method());
  });
  page.on('response', res => {
    if (res.status() >= 400) errors.push({ path: new URL(res.url()).pathname, status: res.status() });
  });
  await login(page.request, app, 'manufacturing_department');
  await page.goto(app + '/edit/' + reportId);
  await expect(page.locator('.fields-pane')).toBeAttached();
  await expect(page.locator('.save-state')).toHaveText('已保存');
  await page.getByRole('button', { name: '智能分析', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/不调用云端 AI/)).toBeVisible();
  await dialog.getByLabel('分析需求', { exact: true }).fill(prompt);
  const analysisResponse = page.waitForResponse(r => r.url() === url + '/analysis' && r.request().method() === 'POST');
  await dialog.getByRole('button', { name: '生成建议与分析' }).click();
  const response = await analysisResponse;
  expect(response.status()).toBe(200);
  const output = await response.json();
  checkAnalysis(output, rows);
  await expect(dialog.getByText('本地规则分析', { exact: true })).toBeVisible();
  await expect(dialog.locator('pre')).toContainText('这不是预测');
  await expect(dialog.locator('pre')).toContainText('需复核的异常候选');
  await expect(dialog.getByText(/异常候选不是业务错误结论/)).toBeVisible();
  expect(await read(admin, url)).toEqual(fullDraft);
  await checkPublication();
  await page.screenshot({ path: info.outputPath('scoped-analysis.png'), animations: 'disabled' });
  expect(errors).toEqual([]);
  expect(sourceRequests).toEqual([]);

  await dialog.getByRole('button', { name: '确认口径并插入图表草稿' }).click();
  await expect(dialog).toHaveCount(0);
  const original = salesPage(fullDraft.doc).visuals;
  await expect.poll(async () => salesPage((await read(admin, url)).doc).visuals.length, { timeout: 15000 }).toBe(original.length + 1);
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const saved = await read(admin, url);
  const chart = salesPage(saved.doc).visuals.find(v => !original.some(old => old.id === v.id));
  expect(chart).toMatchObject({ type: 'line', wells: output.plan.visual.wells });
  // The inspector offers bindings from this designer's scoped report model.
  const choices = page.locator('.well-field-select option');
  await expect(choices.first()).toBeAttached();
  const available = await choices.evaluateAll(options => options.map(option => option.value));
  expect(available).toContain(JSON.stringify({kind: 'measure', measureId: 'sales_yuan'}));
  expect(available).not.toContain(JSON.stringify({kind: 'column', ...deniedField}));
  const expected = structuredClone(fullDraft.doc);
  salesPage(expected).visuals.push(chart);
  expect(saved.doc).toEqual(expected);
  expect(saved.model).toEqual(fullDraft.model);
  const chartCanvas = `[data-visual="${chart.id}"] canvas`;
  await expect(page.locator(chartCanvas).first()).toBeAttached();
  await checkPublication();

  await page.getByRole('button', { name: '设备预览', exact: true }).click();
  const width = page.viewportSize().width;
  await page.getByLabel('设备视口').selectOption({ 1440: 'desktop', 1366: 'laptop', 375: 'phone' }[width]);
  const frame = page.frameLocator('iframe[title="已保存设计设备预览"]');
  const canvas = frame.locator(chartCanvas).first();
  await expect(canvas).toBeAttached();
  const previousFrame = page.frames().find(f => f.parentFrame() === page.mainFrame());
  const chartQuery = page.waitForResponse(r => r.url() === app + '/api/query' && r.frame() !== previousFrame &&
    r.frame().parentFrame() === page.mainFrame() && r.request().postDataJSON()?.visualId === chart.id);
  await page.getByRole('button', { name: '重新读取已保存版本' }).click();
  const preview = await chartQuery;
  expect(preview.status()).toBe(200);
  expect(preview.request().postDataJSON().mode).toBe('draft');
  expect(await preview.frame().evaluate(() => window.innerWidth)).toBe(width);
  expect((await preview.json()).main.rows).toEqual(rows);
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toBeVisible();
  await page.screenshot({ path: info.outputPath('saved-chart-preview.png'), animations: 'disabled' });
  await page.getByRole('button', { name: '关闭设备预览' }).click();
  await page.getByRole('button', { name: '撤销（Ctrl+Z）', exact: true }).click();
  await expect.poll(async () => (await read(admin, url)).doc, { timeout: 15000 }).toEqual(fullDraft.doc);
  await expect(page.locator('.save-state')).toHaveText('已保存');
  await expect(page.locator(chartCanvas)).toHaveCount(0);
  await checkPublication();
  expect(sourceRequests).toEqual([]);
  expect(errors).toEqual([]);
  await info.attach('scoped-analysis', { contentType: 'application/json', body: JSON.stringify({
    method: output.plan.method, months: rows.length, first: rows[0], last: rows.at(-1),
    anomalyMonths: output.report.metrics[0].anomalies.map(a => a.label),
    previewRowsMatched: rows.length, automaticMetadataRequests: sourceRequests.length,
  }) });
});

test('global editor can refresh source metadata on open and manually in the field dictionary', async ({ app, auditedPage: page }) => {
  await login(page.request, app, 'manufacturing_admin');
  const metadata = () => page.waitForResponse(response => response.url() === app + metadataPath);
  const automatic = metadata();
  await page.goto(app + '/edit/' + reportId);
  expect((await automatic).status()).toBe(200);
  const fields = page.getByRole('group', { name: '分析工具面板' }).getByRole('button', { name: '字段', exact: true });
  if (await fields.getAttribute('aria-pressed') !== 'true') await fields.click();
  const table = page.locator('.fields-pane .ftable-head').first();
  await table.hover();
  await table.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('button', { name: '字段整理', exact: true }).click();
  const dictionary = page.getByRole('dialog');
  const manual = metadata();
  await dictionary.getByRole('button', { name: '按注释起名', exact: true }).click();
  expect((await manual).status()).toBe(200);
  await expect(page.getByText('已填入还没有起名的表和字段；已有显示名保留', { exact: true })).toBeVisible();
  await dictionary.getByRole('button', { name: '取消', exact: true }).click();
});
