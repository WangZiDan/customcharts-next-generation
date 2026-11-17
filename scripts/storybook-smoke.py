"""Real Chromium smoke checks for the isolated synthetic Storybook catalog.

Requires the project's existing Python Playwright/browser setup. This is not a
business workflow, SQL connector, authentication or production performance test.
"""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--base-url', default='http://127.0.0.1:6017')
parser.add_argument('--output', default='.tmp/storybook-evidence')
args = parser.parse_args()
base = args.base_url.rstrip('/')
assert urlparse(base).hostname in ('127.0.0.1', 'localhost'), 'Use a local catalog only'
out = Path(args.output)
out.mkdir(parents=True, exist_ok=True)
errors = []
checks = []
console_errors = []

with sync_playwright() as play:
    browser = play.chromium.launch(executable_path='/usr/bin/chromium', headless=True)
    context = browser.new_context(viewport={'width': 1440, 'height': 900}, reduced_motion='reduce', service_workers='block')
    page = context.new_page()
    page.on('pageerror', lambda error: (errors.append(str(error)), print('PAGE_ERROR', str(error), flush=True)))
    # Storybook catches play() failures and writes them to console rather than pageerror.
    page.on('console', lambda message: console_errors.append(message.text) if message.type == 'error' and 'Failed to load resource' not in message.text else None)
    response = page.request.get(base + '/index.json')
    assert response.ok, 'Storybook index failed'
    entries = response.json()['entries']

    def open_story(story, theme='light'):
        page.goto(f'{base}/iframe.html?id={story}&viewMode=story&globals=theme:{theme}')
        expect(page.locator('.catalog-notice')).to_be_visible()
        expect(page.locator('#storybook-root')).not_to_be_empty()
        page.wait_for_timeout(250)
        assert not page.locator('.sb-errordisplay').is_visible(), story

    def shot(name):
        page.screenshot(path=str(out / f'{name}.png'), full_page=True, animations='disabled')

    for story, info in entries.items():
        if info['type'] == 'story':
            open_story(story)
            checks.append('render:' + story)
    open_story('foundation-controls--disabled')
    expect(page.get_by_role('button', name='没有发布权限')).to_be_disabled()
    open_story('foundation-controls--loading')
    expect(page.get_by_role('button', name='正在保存')).to_be_disabled()
    checks.append('disabled and loading prevent action')
    open_story('foundation-controls--filters')
    # Story play() selects east; additionally exercise repeated input and reset.
    expect(page.get_by_label('测试区域')).to_have_value('east')
    page.get_by_label('测试名称', exact=True).fill('合成甲')
    expect(page.get_by_text('当前筛选：east · 合成甲')).to_be_visible()
    page.get_by_label('测试区域').select_option('all')
    expect(page.get_by_text('当前筛选：all · 合成甲')).to_be_visible()
    shot('filters-interaction-1440')
    checks.append('filter play assertion plus input and reset')
    open_story('foundation-controls--dialog')
    # Story play() opens then cancels; rerun real keyboard Escape/open/cancel/confirm.
    expect(page.get_by_role('dialog')).to_have_count(0)
    trigger = page.get_by_role('button', name='打开测试弹窗')
    trigger.click()
    expect(page.get_by_role('dialog')).to_be_visible()
    page.keyboard.press('Escape')
    expect(page.get_by_role('dialog')).to_have_count(0)
    expect(trigger).to_be_focused()
    trigger.click()
    expect(page.get_by_role('dialog')).to_be_visible()
    shot('dialog-open-1440')
    page.get_by_role('button', name='取消', exact=True).click()
    expect(page.get_by_text('已取消', exact=True)).to_be_visible()
    expect(trigger).to_be_focused()
    trigger.click()
    page.get_by_role('button', name='确认', exact=True).click()
    expect(page.get_by_text('已确认（仅组件状态）', exact=True)).to_be_visible()
    expect(trigger).to_be_focused()
    checks.append('dialog play, reopen, cancel, confirm and focus restore')
    open_story('foundation-controls--navigation')
    page.get_by_role('button', name='测试操作').click()
    page.get_by_role('button', name='查看明细').click()
    expect(page.get_by_text('当前组件视图：details')).to_be_visible()
    checks.append('dropdown selection')
    open_story('bi-visuals--column-chart')
    expect(page.locator('canvas')).to_be_visible()
    assert page.locator('canvas').evaluate('(c) => c.width > 0 && c.height > 0')
    assert page.locator('canvas').evaluate('(c) => { const b=c.getBoundingClientRect(), p=c.closest(".catalog-chart").getBoundingClientRect(); return b.width <= p.width + 1 && b.height <= p.height + 1 && b.left >= p.left - 1 && b.top >= p.top - 1; }')
    shot('echarts-1440')
    checks.append('real ECharts canvas')
    open_story('bi-visuals--zero-target')
    expect(page.get_by_text('目标为零，不计算完成率')).to_be_visible()
    checks.append('zero target boundary')
    open_story('bi-visuals--data-table')
    expect(page.get_by_role('table')).to_be_visible()
    expect(page.get_by_text('合成华东')).to_be_visible()
    assert page.get_by_role('table').evaluate('(t) => { const b=t.getBoundingClientRect(), p=t.closest(".catalog-table").getBoundingClientRect(); return b.left >= p.left - 1 && b.top >= p.top - 1 && b.right <= p.right + 1; }')
    shot('table-1440')
    checks.append('real table renderer')
    for width in (1440, 1366, 375):
        for theme in ('light', 'dark'):
            page.set_viewport_size({'width': width, 'height': 900})
            open_story('foundation-controls--layout-and-library', theme)
            page.get_by_label('搜索组件').fill('柱形')
            page.locator('[data-component-type="columnClustered"]').click()
            expect(page.get_by_text('已选择组件类型：columnClustered')).to_be_visible()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), f'overflow {width} {theme}'
            shot(f'library-{theme}-{width}')
            checks.append(f'library search/insert feedback, no overflow, {theme}, {width}')
    assert not errors, errors
    assert not console_errors, console_errors
    browser.close()
(out / 'results.json').write_text(json.dumps({'passed': checks, 'pageErrors': errors, 'consoleErrors': console_errors, 'scope': 'synthetic component catalog; not business integration'}, ensure_ascii=False, indent=2))
print(f'PASS {len(checks)} catalog checks; screenshots: {out}', flush=True)
