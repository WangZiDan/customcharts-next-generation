import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { productionDashboard } from '../production-dashboard.ts';
import { test, expect, fixturePassword } from './fixture.mjs';

const { id, menu } = productionDashboard;
const published = `/view/${id}?page=${menu.startPageId}`;
const division = '制造一部（合成）';
const quantity = new Intl.NumberFormat('en-US');
const sum = `SUM(p.planned_quantity) AS planned, SUM(p.completed_quantity) AS completed,
  SUM(p.planned_quantity - p.completed_quantity) AS gap,
  SUM(p.defect_quantity) AS defects, SUM(p.completed_quantity)*1.0/SUM(p.planned_quantity) AS completion,
  SUM(p.defect_quantity)*1.0/SUM(p.completed_quantity) AS quality`;

function sourceFigures(fixtureDir) {
  const db = new DatabaseSync(join(fixtureDir, 'external', 'manufacturing-v2.sqlite'), { readOnly: true });
  try {
    const total = db.prepare(`SELECT ${sum} FROM production_orders p`).get();
    const filtered = db.prepare(`SELECT ${sum} FROM production_orders p JOIN departments d ON d.id=p.department_id WHERE d.name=?`).get(division);
    const months = db.prepare(`SELECT substr(p.order_date,1,7) AS month, ${sum}
      FROM production_orders p GROUP BY month ORDER BY month`).all();
    return { total, filtered, months };
  } finally {
    db.close();
  }
}

async function expectCards(page, values) {
  const labels = {
    actual: `${(values.completed / 10000).toFixed(1)}万件`,
    gap: `${(values.gap / 10000).toFixed(1)}万件`,
    plan: `${(values.planned / 10000).toFixed(1)}万件`,
    completion: `${(values.completion * 100).toFixed(1)}%`,
    quality: `${(values.quality * 100).toFixed(2)}%`,
  };
  for (const [name, label] of Object.entries(labels)) {
    await expect(page.locator(`[data-visual="production_${name}"]`).getByText(label, { exact: true })).toBeVisible();
  }
}

async function expectUnclipped(frame, content) {
  await expect(content).toBeVisible();
  const [area, item] = await Promise.all([frame.boundingBox(), content.boundingBox()]);
  expect(item.y).toBeGreaterThanOrEqual(area.y);
  expect(item.y + item.height).toBeLessThanOrEqual(area.y + area.height);
}

async function settleCharts(page) {
  let previous;
  await expect.poll(async () => {
    const frame = await page.locator('.echart canvas').evaluateAll(canvases => canvases.map(canvas => canvas.toDataURL()).join());
    const settled = frame && frame === previous;
    previous = frame;
    return settled;
  }, { intervals: [400] }).toBe(true);
}

function tableRows(table) {
  return table.locator('tbody tr').evaluateAll(rows => rows.map(row => Array.from(row.cells, cell => cell.innerText)));
}

test.use({ seedMode: '--production-design' });

test('desktop production sample draws published data and filters against SQLite figures', async ({ auditedPage: page, app, fixtureDir }, info) => {
  test.skip(page.viewportSize().width < 1000, 'Desktop design sample');
  const { total, filtered, months } = sourceFigures(fixtureDir);
  const auth = await page.request.post(`${app}/api/auth/login`, {
    data: { username: 'manufacturing_viewer', password: fixturePassword(app, 'manufacturing_viewer') },
  });
  expect(auth.status()).toBe(200);
  await page.goto(app + published);

  await expect(page.getByRole('heading', { name: menu.name, exact: true })).toBeVisible();
  await expectCards(page, total);
  const comparison = page.locator('[data-visual="production_target_trend"]');
  const chart = comparison.locator('canvas');
  await expect(chart).toBeVisible();
  await expect(page.locator('[data-visual="production_quality_trend"] canvas')).toBeVisible();
  await expect(page.locator('[data-visual="production_department_gap"] canvas')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const title = page.locator('[data-visual="overview_title"]');
  const slicer = page.locator('[data-visual="overview_department"]');
  const selection = slicer.getByRole('button', { name: '全部', exact: true });
  await expectUnclipped(title, title.getByText('生产运营总览', { exact: true }));
  await expectUnclipped(slicer, selection);
  const box = await chart.boundingBox();
  await chart.hover({ position: { x: Math.round(box.width * .48), y: Math.round(box.height * .5) } });
  await expect(comparison.getByText('实际产量', { exact: true })).toBeVisible();
  await expect(comparison.getByText('计划产量', { exact: true })).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(comparison.getByText('计划产量', { exact: true })).toBeHidden();
  const byDepartment = page.locator('[data-visual="production_by_department"]');
  await expect(byDepartment.locator('tbody tr')).toHaveCount(2);
  await expectUnclipped(byDepartment.locator('.vz-body'), byDepartment.locator('tbody tr').last());
  await settleCharts(page);
  await page.screenshot({ path: info.outputPath('production-overview.png'), animations: 'disabled' });

  await selection.click();
  await page.locator('.slicer-pop').getByText(division, { exact: true }).click();
  await page.keyboard.press('Escape');
  await expectCards(page, filtered);
  await expect(byDepartment.locator('tbody tr')).toHaveCount(1);
  await expect(byDepartment.getByRole('cell', { name: quantity.format(filtered.gap), exact: true })).toBeVisible();

  await page.getByLabel('当前看板页面').selectOption('monthly');
  await expect(page).toHaveURL(app + `/view/${id}?page=monthly`);
  const monthlyTitle = page.locator('[data-visual="monthly_title"]');
  await expectUnclipped(monthlyTitle, monthlyTitle.getByText('月度生产明细', { exact: true }));
  const monthlySlicer = page.locator('[data-visual="monthly_department"]');
  await expectUnclipped(monthlySlicer, monthlySlicer.getByRole('button', { name: '全部', exact: true }));
  const details = page.locator('[data-visual="production_monthly_table"]');
  await expect(details.locator('tbody tr')).toHaveCount(months.length);
  const expected = months.map(row => [
    row.month, quantity.format(row.completed), quantity.format(row.planned), quantity.format(row.gap),
    `${(row.completion * 100).toFixed(1)}%`, quantity.format(row.defects), `${(row.quality * 100).toFixed(2)}%`,
  ]);
  expect(await tableRows(details)).toEqual(expected);
  const monthlyGap = page.locator('[data-visual="production_month_gap"]');
  await expect(monthlyGap.locator('canvas')).toBeVisible();
  await monthlyGap.getByRole('button', { name: '图表说明', exact: true }).click();
  await expect(page.getByText('距计划差额 = 计划产量 − 实际产量。正数表示未达计划，负数表示超额。')).toBeVisible();
  await page.keyboard.press('Escape');
  await monthlyTitle.getByText('月度生产明细', { exact: true }).click();
  await page.mouse.move(1, 1);
  await settleCharts(page);
  await page.screenshot({ path: info.outputPath('production-monthly.png'), animations: 'disabled' });

  await monthlyGap.getByRole('button', { name: '按类别筛选：每月距计划差额' }).click();
  await expect(page.getByRole('menuitemcheckbox')).toHaveText(months.map(row => row.month));
  await page.getByRole('menuitemcheckbox', { name: '2026-11', exact: true }).click();
  await expect(details.locator('tbody tr')).toHaveCount(1);
  expect(await tableRows(details)).toEqual(expected.slice(-1));
});
