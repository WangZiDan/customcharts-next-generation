import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, expect, fixturePassword } from './fixture.mjs';

test.use({seedMode: '--style-templates'}); // Two independently authorized authors.
const id = 'r_manufacturing_review';
const editPath = '/edit/' + id + '?page=sales&visual=sales_orders';
const marker = 'synthetic-save-diagnostic';
const status = page => page.locator('.topbar .save-state');
const retry = page => page.getByRole('button', {name: '重试保存', exact: true});
const nameField = page => page.getByRole('textbox', {name: '看板名称'});
const undo = page => page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true});
const selected = page => page.locator('.canvas-page [data-visual="sales_orders"].selected');
const card = doc => doc.pages.find(p => p.id === 'sales').visuals.find(v => v.id === 'sales_orders');

function readRow(dir) {
  const db = new DatabaseSync(join(dir, 'data/app.db'), {readOnly: true});
  try {
    const row = db.prepare('SELECT name, model_json, doc_json, rev, CAST(published_json AS BLOB) AS bytes, published_rev, published_at FROM reports WHERE id = ?').get(id);
    return {draft: {name: row.name, model: JSON.parse(row.model_json), doc: JSON.parse(row.doc_json), revision: row.rev},
      publication: {bytes: Buffer.from(row.bytes), revision: row.published_rev, at: row.published_at}};
  } finally { db.close(); }
}

async function login(request, app, username) {
  const response = await request.post(app + '/api/auth/login', {data: {username, password: fixturePassword(app, username)}});
  expect(response.status()).toBe(200);
}

async function capture(page, info, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: info.outputPath(name + '.png'), animations: 'disabled', caret: 'hide'});
}

async function openDesigner(page, app, dir) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width, height: {1440: 900, 1366: 768, 375: 812}[width]});
  const url = app + '/api/reports/' + id;
  const publication = readRow(dir).publication;
  await login(page.request, app, 'manufacturing_admin');
  const {model, revision, datasourceId} = await (await page.request.get(url)).json();
  // Initialize the fields pane's normal first-load column flags outside the author's undo history.
  const {names} = await (await page.request.get(app + '/api/datasources/' + datasourceId + '/common-columns')).json();
  for (const table of model.tables) {
    for (const col of table.columns) col.tech = names.includes(col.name.toLowerCase()) || undefined;
  }
  expect((await page.request.put(url, {data: {model, revision}})).status()).toBe(200);
  await page.goto(app + editPath);
  await expect(selected(page).locator('.card-value')).toHaveText('3,000');
  await expect(undo(page)).toBeDisabled();
  // A normal debounced edit writes through the real endpoint before any interception.
  const writes = [];
  page.on('request', r => {
    if (r.method() === 'PUT' && r.url() === url) writes.push(r.postDataJSON());
  });
  await nameField(page).fill('产销周报');
  const normal = page.waitForResponse(r => r.request().method() === 'PUT' && r.url() === url);
  await nameField(page).press('Enter');
  expect((await normal).status()).toBe(200);
  await expect(status(page)).toHaveText('已保存');
  const {draft} = readRow(dir);
  expect(draft).toEqual({...writes[0], revision: revision + 2});
  expect(writes).toHaveLength(1);
  return {url, original: draft, publication, writes};
}

async function nudge(page) {
  await page.locator('.topbar-home').press('Shift+ArrowRight');
}

async function failOnce(page, url, holdRetry) {
  let intercepted = false;
  await page.route(url, async route => {
    if (route.request().method() !== 'PUT') return route.fallback();
    if (!intercepted) {
      intercepted = true;
      return route.fulfill({status: 503, json: {error: marker}});
    }
    if (holdRetry) await holdRetry;
    return route.continue();
  });
  await nudge(page);
  await expect(status(page)).toHaveText(/^(保存失败|保存未确认)$/);
}

async function expectDraft(page, dir, expected) {
  await expect(status(page)).toHaveText('已保存');
  await expect.poll(() => readRow(dir).draft).toEqual(expected);
}

test('keyboard retry saves the exact failed draft and preserves undo and publication', async ({page, app, fixtureDir}, info) => {
  const {url, original, publication, writes} = await openDesigner(page, app, fixtureDir);
  const expected = structuredClone(original);
  card(expected.doc).x += 16;
  const gate = Promise.withResolvers();
  try {
    await failOnce(page, url, gate.promise);
    await expect(page.locator('.topbar-home')).toBeFocused();
    // Outlast the old 6 s error toast and several debounce intervals.
    await page.waitForTimeout(6150);
    expect(writes).toHaveLength(2);
    expect(readRow(fixtureDir).draft).toEqual(original);
    await capture(page, info, 'failure');
    expect(await retry(page).count(), 'persistent draft retry after the toast lifetime').toBe(1);
    await expect(page.getByText(marker, {exact: false})).toHaveCount(0);
    await expect(retry(page)).toBeInViewport({ratio: 1});
    if (page.viewportSize().width > 375)
      await expect(page.getByRole('button', {name: '发布', exact: true})).toBeInViewport({ratio: 1});
    await expect(status(page)).toHaveRole('status');
    await expect(status(page)).toHaveAttribute('aria-live', 'polite');
    await expect(status(page)).toHaveAttribute('aria-atomic', 'true');
    await page.keyboard.press('Tab');
    await expect(nameField(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(retry(page)).toBeFocused();
    await expect(retry(page)).toBeInViewport({ratio: 1});
    await capture(page, info, 'retry-focus');
    await page.keyboard.press(page.viewportSize().width === 375 ? 'Space' : 'Enter');
    await expect(status(page)).toMatchAriaSnapshot('- status: 保存中…');
    await expect(status(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(retry(page)).toHaveCount(0);
    await expect.poll(() => writes.length).toBe(3);
    expect(writes[1]).toEqual(expected);
    expect(writes[2]).toEqual(expected);
    await capture(page, info, 'saving');
  } finally { gate.resolve(); }
  expected.revision++;
  await expectDraft(page, fixtureDir, expected);
  await expect(status(page)).toBeFocused();
  await expect(selected(page)).toHaveCSS('left', card(expected.doc).x + 'px');
  await expect(status(page)).toMatchAriaSnapshot('- status: 已保存');
  await capture(page, info, 'saved');
  // Read a fresh designer before undo/redo have a chance to write the same draft again.
  const reopened = await page.context().newPage();
  try {
    await reopened.goto(app + editPath);
    await expect(nameField(reopened)).toHaveValue(expected.name);
    await expect(selected(reopened)).toHaveCSS('left', card(expected.doc).x + 'px');
    await expect(selected(reopened).locator('.card-value')).toHaveText('3,000');
    await expectDraft(reopened, fixtureDir, expected);
  } finally { await reopened.close(); }
  await undo(page).click();
  await expectDraft(page, fixtureDir, {...original, revision: expected.revision + 1});
  await expect(undo(page)).toBeDisabled();
  await page.getByRole('button', {name: '重做（Ctrl+Y）', exact: true}).click();
  expected.revision += 2;
  await expectDraft(page, fixtureDir, expected);
  const final = readRow(fixtureDir);
  expect(final.publication).toEqual(publication);
  expect(writes).toHaveLength(5); // ordinary, injected 503, retry, undo, redo
  await writeFile(info.outputPath('proof.json'), JSON.stringify({ordinaryRevision: original.revision,
    reopenedRetryRevision: original.revision + 1, redoRevision: final.draft.revision, x: card(final.draft.doc).x,
    publicationBytes: publication.bytes.length, publicationSha256: createHash('sha256').update(publication.bytes).digest('hex')}));
});

test('a real concurrent save leaves the conflicting local draft open', async ({page, browser, app, fixtureDir}, info) => {
  const {url, original, publication, writes} = await openDesigner(page, app, fixtureDir);
  await failOnce(page, url);
  await expect(page.getByText(marker, {exact: false})).toHaveCount(0);
  const peer = await browser.newContext();
  try {
    await login(peer.request, app, 'manufacturing_editor_two');
    const other = await peer.newPage();
    await other.goto(app + editPath);
    await expect(selected(other).locator('.card-value')).toHaveText('3,000');
    await nameField(other).fill('产销周报 · 二次核对');
    await nameField(other).press('Enter');
    const peerDraft = {...original, name: '产销周报 · 二次核对', revision: original.revision + 1};
    await expectDraft(other, fixtureDir, peerDraft);
    const response = page.waitForResponse(r => r.request().method() === 'PUT' && r.url() === url);
    await retry(page).click();
    const conflict = await response;
    expect(conflict.status()).toBe(409);
    expect((await conflict.json()).code).toBe('revision_conflict');
    await expect(status(page)).toContainText('版本冲突');
    await expect(page.getByText(/保持本页打开/)).toBeInViewport({ratio: 1});
    await expect(nameField(page)).toHaveValue(original.name);
    await expect(selected(page)).toHaveCSS('left', card(original.doc).x + 16 + 'px');
    await expect(retry(page)).toHaveCount(0);
    await capture(page, info, 'conflict');
    // A subsequent edit and undo keep the user's local document and cannot adopt the peer's revision.
    await nudge(page);
    await expect(selected(page)).toHaveCSS('left', card(original.doc).x + 32 + 'px');
    await undo(page).click();
    await expect(selected(page)).toHaveCSS('left', card(original.doc).x + 16 + 'px');
    await page.waitForTimeout(1500);
    await expect(status(page)).toContainText('版本冲突');
    expect(writes.map(w => w.revision)).toEqual([original.revision - 1, original.revision, original.revision]);
    expect(readRow(fixtureDir)).toEqual({draft: peerDraft, publication});
  } finally { await peer.close(); }
});

test('an edit made during a slow retry is saved once with the acknowledged revision', async ({page, app, fixtureDir}) => {
  const {url, original, publication, writes} = await openDesigner(page, app, fixtureDir);
  const gate = Promise.withResolvers();
  try {
    await failOnce(page, url, gate.promise);
    await retry(page).click();
    await expect(status(page)).toHaveText('保存中…');
    await nudge(page);
    // Let the edit's timer fire while the retry is still in flight.
    await page.waitForTimeout(900);
    expect(writes).toHaveLength(3);
    expect(writes[2]).toEqual(writes[1]);
  } finally { gate.resolve(); }
  const latest = structuredClone(original);
  card(latest.doc).x += 32;
  latest.revision += 2;
  await expectDraft(page, fixtureDir, latest);
  await page.waitForTimeout(900);
  expect(writes).toHaveLength(4);
  expect(writes[3]).toEqual({...latest, revision: latest.revision - 1});
  expect(readRow(fixtureDir).publication).toEqual(publication);
});

test('losing a successful response keeps the author revision and shows a real conflict on retry', async ({page, app, fixtureDir}, info) => {
  const {url, original, publication, writes} = await openDesigner(page, app, fixtureDir);
  let forwarded = false;
  const acknowledgement = Promise.withResolvers();
  await page.route(url, async route => {
    if (route.request().method() !== 'PUT' || forwarded) return route.fallback();
    forwarded = true;
    const committed = await route.fetch();
    acknowledgement.resolve({status: committed.status(), body: await committed.json()});
    await route.abort('connectionreset'); // Only the response to the author is lost.
  });
  await nudge(page);
  const expected = structuredClone(original);
  card(expected.doc).x += 16;
  expected.revision++;
  const real = await acknowledgement.promise;
  expect(real.status).toBe(200);
  expect(real.body.revision).toBe(expected.revision);
  await expect(status(page)).toHaveText('保存未确认');
  expect(readRow(fixtureDir)).toEqual({draft: expected, publication});
  if (page.viewportSize().width === 375) {
    const toolbar = page.locator('.topbar');
    await toolbar.evaluate(el => { el.scrollLeft = el.scrollWidth; });
    expect(await toolbar.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    await expect(retry(page)).toBeInViewport({ratio: 1});
  }
  const pending = page.waitForResponse(r => r.request().method() === 'PUT' && r.url() === url);
  await retry(page).press('Enter');
  const conflict = await pending;
  expect(conflict.status()).toBe(409);
  expect((await conflict.json()).code).toBe('revision_conflict');
  await expect(status(page)).toHaveText('版本冲突');
  await expect(status(page)).toHaveAccessibleDescription(/服务器上的草稿版本已变化。本页保留当前修改/);
  await expect(retry(page)).toHaveCount(0);
  await expect(nameField(page)).toHaveValue(expected.name);
  await expect(selected(page)).toHaveCSS('left', card(expected.doc).x + 'px');
  await expect(undo(page)).toBeEnabled();
  await page.waitForTimeout(1500);
  expect(writes).toHaveLength(3);
  expect(writes[2]).toEqual(writes[1]);
  expect(writes[2].revision).toBe(original.revision);
  expect(readRow(fixtureDir)).toEqual({draft: expected, publication});
  await writeFile(info.outputPath('lost-response.json'), JSON.stringify({upstreamStatus: real.status,
    committedRevision: expected.revision, retryRevision: writes[2].revision, retryStatus: conflict.status(),
    finalRevision: readRow(fixtureDir).draft.revision, publicationBytes: publication.bytes.length}));
});

test('an unreadable retry acknowledgement keeps the draft available for another explicit retry', async ({page, app, fixtureDir}) => {
  const {url, original, publication, writes} = await openDesigner(page, app, fixtureDir);
  await failOnce(page, url);
  // A proxy's successful HTTP status without a report acknowledgement supplies no usable revision.
  await page.route(url, route => route.request().method() === 'PUT'
    ? route.fulfill({status: 200, contentType: 'text/plain', body: marker}) : route.fallback(), {times: 1});
  await retry(page).press('Enter');
  await expect(status(page)).toHaveText('保存未确认');
  await expect(status(page)).toBeFocused();
  await expect(page.getByText(marker, {exact: false})).toHaveCount(0);
  await page.waitForTimeout(1500);
  expect(writes).toHaveLength(3);
  expect(readRow(fixtureDir)).toEqual({draft: original, publication});
  await page.keyboard.press('Tab');
  await expect(retry(page)).toBeFocused();
  await page.keyboard.press('Enter');
  const expected = structuredClone(original);
  card(expected.doc).x += 16;
  expected.revision++;
  await expectDraft(page, fixtureDir, expected);
  expect(writes).toHaveLength(4);
  expect(writes.slice(1)).toEqual([writes[1], writes[1], writes[1]]);
  expect(readRow(fixtureDir).publication).toEqual(publication);
});
