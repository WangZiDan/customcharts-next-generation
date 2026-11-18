import { writeFile } from 'node:fs/promises';
import { test, expect } from './fixture.mjs';
import { openModel, snapshot, tableName } from './model-fixture.mjs';

// Run this same spec + model-fixture.mjs on an independently built parent tree.
const baseline = process.env.CC_MODEL_MINIMAP_CAPTURE === 'baseline';
const toggleFor = page => page.getByRole('button', {name: /^(显示|收起)小地图$/});
const camera = page => page.locator('.react-flow__viewport').evaluate(el => {
  const {a:zoom, e:x, f:y} = new DOMMatrix(getComputedStyle(el).transform);
  return {x, y, zoom};
});

async function assertMap(page, open) {
  const button = toggleFor(page);
  await expect(button).toHaveAccessibleName(open ? '收起小地图' : '显示小地图');
  await expect(button).toHaveAttribute('aria-expanded', String(open));
  expect(await button.evaluate(el => document.getElementById(el.getAttribute('aria-controls'))?.hidden)).toBe(!open);
  await expect(page.getByRole('img', {name:'模型小地图'})).toHaveCount(Number(open));
}

async function capture(page, info, state) {
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.react-flow').evaluate(el => el.scrollIntoView({block:'center'}));
  const metrics = await page.evaluate(() => {
    const one = selector => document.querySelector(selector);
    const box = el => el ? el.getBoundingClientRect().toJSON() : null;
    const hit = (el, x, y) => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.x + r.width*x, r.y + r.height*y);
    };
    const clear = el => [[.12,.2], [.88,.2], [.5,.5], [.12,.8], [.88,.8]].every(([x,y]) => el.contains(hit(el,x,y)));
    const area = (a, b) => a && b ? Math.max(0, Math.min(a.right,b.right)-Math.max(a.left,b.left))
      * Math.max(0, Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)) : 0;
    const canvas = box(one('.react-flow')), map = one('.react-flow__minimap'), minimap = box(map);
    const toggle = one('.model-minimap-toggle'), toggleBox = box(toggle), search = box(one('.model-nav-search input'));
    const inset = area(canvas, minimap), node = one('.react-flow__node.selected');
    const pose = el => {
      if (!el) return null;
      const {a:scale, e:x, f:y} = new DOMMatrix(getComputedStyle(el).transform);
      return {x,y,scale};
    };
    const fields = Array.from(node?.querySelectorAll('.tcol') ?? [], el => ({
      name: el.title.split('（')[0], clear: clear(el), mapCoversCenter: !!map?.contains(hit(el,.5,.5)),
    }));
    const tools = Array.from(document.querySelectorAll('.model-toolbar button, .react-flow__controls button'), el => ({
      name: el.textContent.trim() || el.getAttribute('aria-label'), clear: clear(el), overlapsToggle: area(box(el),toggleBox),
    }));
    return {viewport:{width:innerWidth,height:innerHeight}, canvas, minimap, mapArea:inset,
      mapFraction:inset/(canvas.width*canvas.height), toggle:toggleBox, toggleClear:toggle ? clear(toggle) : null,
      toggleOverCanvas:area(toggleBox, canvas), toggleOverSearch:area(toggleBox,search), tools, node:box(node), fields,
      selectedTable:node?.getAttribute('data-id'), world:pose(node), camera:pose(one('.react-flow__viewport')),
      rootOverflow:document.documentElement.scrollWidth-innerWidth};
  });
  await page.screenshot({path:info.outputPath(state + '.png'), animations:'disabled', caret:'hide'});
  await writeFile(info.outputPath(state + '.json'), JSON.stringify(metrics, null, 2) + '\n');
  return metrics;
}

function usableControls(metrics) {
  expect(metrics.rootOverflow).toBeLessThanOrEqual(1);
  expect(metrics.canvas.width).toBeGreaterThan(0);
  expect(metrics.canvas.height).toBeGreaterThan(0);
  expect(metrics.tools).toHaveLength(6); // Add, detect, layout; zoom in/out, fit.
  expect(metrics.tools.filter(tool => !tool.clear || tool.overlapsToggle > 0)).toEqual([]);
  if (metrics.toggle) {
    expect(metrics.toggleClear).toBe(true);
    expect(metrics.toggleOverCanvas).toBe(0);
    expect(metrics.toggleOverSearch).toBe(0);
  }
}

async function locateSales(page, stored) {
  const input = page.getByRole('searchbox', {name:tableName});
  await input.fill('sales_orders');
  const row = page.locator('.model-nav-results button');
  await expect(row).toHaveCount(1);
  const start = await camera(page);
  await input.press('ArrowDown');
  await expect(row).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(row).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.model-panel')).toContainText('main.sales_orders');
  const node = page.locator('.react-flow__node[data-id="sales_orders"]');
  await expect(node).toHaveClass(/selected/);
  let previous;
  await expect.poll(async () => {
    const current = await camera(page);
    const stopped = current.zoom > start.zoom && previous === JSON.stringify(current);
    previous = JSON.stringify(current);
    return stopped;
  }).toBe(true);
  expect(await node.evaluate(el => {
    const {e:x, f:y} = new DOMMatrix(getComputedStyle(el).transform);
    return {x,y};
  })).toEqual({x:stored.x,y:stored.y});
}

async function exerciseMap(page, info) {
  // Real mouse drag and wheel on the map, not an imperative React Flow call.
  const map = page.locator('.react-flow__minimap-svg');
  const bounds = await map.boundingBox(), start = await camera(page);
  const x = bounds.x + bounds.width/2, y = bounds.y + bounds.height/2;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+15,y+9,{steps:5});
  await page.mouse.up();
  await expect.poll(async () => (await camera(page)).x).not.toBe(start.x);
  const panned = await camera(page);
  expect(panned.zoom).toBe(start.zoom);
  await page.mouse.wheel(0,-12);
  await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(panned.zoom);
  await writeFile(info.outputPath('map-navigation.json'), JSON.stringify({start,panned,zoomed:await camera(page)},null,2) + '\n');
}

test('default map coverage, real table fields, reversible focus and map navigation', async ({auditedPage:page, app, fixtureDir}, info) => {
  const unchanged = await openModel(page, app, fixtureDir);
  const original = snapshot(fixtureDir), stored = JSON.parse(original.report.model_json).tables.find(t => t.id === 'sales_orders');
  const small = page.viewportSize().width === 375;
  if (baseline) {
    await expect(toggleFor(page)).toHaveCount(0);
    await expect(page.locator('.react-flow__minimap')).toBeVisible();
  } else await assertMap(page, !small);
  const overview = await capture(page, info, 'overview');
  usableControls(overview);
  expect(overview.mapArea).toBe((baseline || !small) ? 200*150 : 0);

  await locateSales(page,stored);
  const located = await capture(page, info, 'located-default');
  usableControls(located);
  expect(located.fields.map(f => f.name)).toEqual(stored.columns.map(c => c.name));
  expect(located.node.left).toBeGreaterThanOrEqual(located.canvas.left-1);
  expect(located.node.right).toBeLessThanOrEqual(located.canvas.right+1);
  expect(located.node.top).toBeGreaterThanOrEqual(located.canvas.top-1);
  expect(located.node.bottom).toBeLessThanOrEqual(located.canvas.bottom+1);
  if (baseline) {
    if (small) {
      expect(located.mapFraction).toBeGreaterThan(.2);
      expect(located.fields.some(f => f.mapCoversCenter)).toBe(true);
    }
    await unchanged();
    return;
  }
  expect(located.fields.every(f => f.clear)).toBe(true);
  if (small) expect(located.toggle.height).toBeGreaterThanOrEqual(44);
  const button = toggleFor(page), currentCamera = await camera(page);
  // Arrive using normal Tab order, then toggle in-place using both native keys.
  await page.locator('.model-diagnostics summary').focus();
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await assertMap(page, small);
  await expect(button).toBeFocused();
  const toggled = await capture(page, info, 'located-toggled');
  usableControls(toggled);
  expect(toggled.mapArea).toBe(small ? 128*96 : 0);
  expect(await camera(page)).toEqual(currentCamera);
  await page.keyboard.press('Space');
  await assertMap(page, !small);
  await expect(button).toBeFocused();
  await expect(page.locator('.model-nav-results button')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('searchbox',{name:tableName})).toHaveValue('sales_orders');
  const restored = await capture(page, info, 'located-restored');
  expect(restored.mapArea).toBe(located.mapArea);
  expect(restored.fields).toEqual(located.fields);
  expect(await camera(page)).toEqual(currentCamera);

  if (small) await button.click();
  await assertMap(page,true);
  await exerciseMap(page, info);
  await expect(page.locator('.react-flow__node.selected')).toHaveAttribute('data-id','sales_orders');
  await capture(page, info, 'map-navigated');
  if (!small) await button.click(); // Finish opposite the default.
  if (small) {
    await page.setViewportSize({width:1366,height:768});
    await assertMap(page,true);
    await button.click();
    await page.setViewportSize({width:375,height:812});
    await assertMap(page,true); // The phone choice is independent of the desktop choice.
    await page.setViewportSize({width:1366,height:768});
    await assertMap(page,false);
    await page.setViewportSize({width:375,height:812});
  }
  await unchanged();
  await page.reload();
  await page.locator('.studio-stages').getByRole('button', {name:/连接模型/}).click();
  await assertMap(page,!small); // No restored local/session storage preference.
  await expect(page.locator('.save-state')).toHaveText('已保存');
  expect(snapshot(fixtureDir)).toEqual(original);
});

test('six-table models keep their canvas free of both map and toggle', async ({auditedPage:page, app, fixtureDir}) => {
  const unchanged = await openModel(page,app,fixtureDir,{tableLimit:6});
  await expect(page.locator('.react-flow__node')).toHaveCount(6);
  await expect(toggleFor(page)).toHaveCount(0);
  await expect(page.locator('.react-flow__minimap')).toHaveCount(0);
  await unchanged();
});
