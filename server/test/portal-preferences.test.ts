import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRecent, catalogEntries, dashboardOrder, defaultDashboard, parsePreferences, preferenceKey, reconcilePreferences, searchCatalog } from '../../web/src/pages/portal-preferences.ts';
import type { PublishedMenu } from '../../shared/publications.ts';
const menus: PublishedMenu[] = [{ reportId: 'a', name: 'Allowed renamed report', startPageId: 'p', order: 0, publishedAt: '', pages: [{ id: 'p', name: 'Revenue' }] }];
test('browser preferences validate and bound IDs without retaining labels or URLs', () => {
  const prefs = parsePreferences(JSON.stringify({ starred: ['a', 'a', 42, '', 'x'.repeat(201)], recent: Array.from({ length: 30 }, (_, i) => String(i)), name: 'secret', url: '/private', compact: false }));
  assert.deepEqual(prefs.starred, ['a']); assert.equal(prefs.recent.length, 20);
  assert.equal(prefs.compact, false); assert.equal(JSON.stringify(prefs).includes('secret'), false);
  for (const raw of ['broken', 'null', '[]', '3']) assert.deepEqual(parsePreferences(raw), { starred: [], recent: [], collapsed: false, compact: true });
  assert.notEqual(preferenceKey('one'), preferenceKey('two'));
});
test('quick access uses only current catalog labels and links, dropping revoked IDs', () => {
  assert.deepEqual(catalogEntries(menus, ['revoked', 'a', 'a']), menus);
  assert.deepEqual(catalogEntries([], ['a']), []);
  const next = reconcilePreferences({ starred: ['revoked', 'a'], recent: ['a', 'unpublished'], collapsed: true, compact: false }, menus);
  assert.deepEqual(next, { starred: ['a'], recent: ['a'], collapsed: true, compact: false });
  assert.deepEqual(reconcilePreferences(next, []).starred, []);
});
test('search matches report or page names only within the supplied ACL catalog', () => {
  assert.deepEqual(searchCatalog(menus, ' REVENUE '), menus);
  assert.deepEqual(searchCatalog(menus, 'renamed'), menus);
  assert.deepEqual(searchCatalog(menus, 'revoked'), []);
  assert.deepEqual(searchCatalog([], ''), []);
});
test('recent visits deduplicate, reorder and remain bounded', () => {
  assert.deepEqual(addRecent(['b', 'a'], 'a'), ['a', 'b']);
  assert.equal(addRecent(Array.from({ length: 20 }, (_, i) => String(i)), 'new').length, 20);
});

test('one catalog prioritizes the authorized default, current report, favorites and recent visits', () => {
  const catalog = ['inventory', 'sales', 'quality', 'purchasing', 'shipping', 'forecast']
    .map(reportId => ({ ...menus[0]!, reportId }));
  const prefs = { ...parsePreferences(null), starred: ['revoked', 'quality', 'sales'], recent: ['quality', 'shipping', 'private'] };
  assert.equal(defaultDashboard(catalog, 'sales')?.reportId, 'sales');
  assert.equal(defaultDashboard(catalog, 'revoked'), catalog[0]);
  assert.equal(defaultDashboard([], 'sales'), undefined);
  assert.deepEqual(dashboardOrder(catalog, prefs, 'sales', 'purchasing').map(menu => menu.reportId),
    ['sales', 'purchasing', 'quality', 'shipping', 'inventory', 'forecast']);
  assert.deepEqual(dashboardOrder(catalog, prefs, 'private', 'revoked').map(menu => menu.reportId),
    ['quality', 'sales', 'shipping', 'inventory', 'purchasing', 'forecast']);
  assert.deepEqual(dashboardOrder([], prefs, 'sales', 'quality'), []);
});

test('the saved ID limit never truncates the rest of the authorized catalog', () => {
  const catalog = Array.from({ length: 35 }, (_, i) => ({ ...menus[0]!, reportId: String(i) }));
  assert.deepEqual(dashboardOrder(catalog, parsePreferences(null)), catalog);
});
