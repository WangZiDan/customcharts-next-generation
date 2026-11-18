"""Opt-in real Chromium regression; all mutations use UI against an owned fixture."""
import json
from importlib.metadata import version
import os
import re
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import traceback
from urllib.request import build_opener, ProxyHandler
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
REPORT = '/api/reports/r_manufacturing_review'
EDITOR = '/edit/r_manufacturing_review'


def connection_recovery(page, base, evidence, passed):
    """Use real SQLite responses, held until after a form edit; no saved config writes."""
    page.goto(base + '/workspace?section=sources')
    page.get_by_role('button', name='添加连接', exact=True).click()
    dialog = page.get_by_role('dialog')
    dialog.get_by_role('button', name='SQLite（外部文件）', exact=True).click()
    filename = dialog.get_by_placeholder('例如 sales.sqlite', exact=True)
    test = dialog.get_by_role('button', name='测试连接', exact=True)
    status = dialog.get_by_role('status')
    endpoint = base + '/api/datasources/test'
    held = []

    def hold(route):
        # Forward to the owned backend now; defer only browser delivery.
        response = route.fetch()
        held.append((route, response))
        page.evaluate("count => window.__heldConnectionProbes = count", len(held))

    def settle():
        route, response = held.pop(0)
        with page.expect_request_finished(lambda request: request.url == endpoint):
            route.fulfill(response=response)
        # Let fetch continuations and React paint finish before negative assertions.
        page.evaluate('() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))')

    for label, old_file, new_file in [
        ('old-success', 'manufacturing-v2.sqlite', 'missing-review.sqlite'),
        ('old-failure', 'missing-review.sqlite', 'manufacturing-v2.sqlite'),
    ]:
        page.evaluate("window.__heldConnectionProbes = 0")
        page.route(endpoint, hold)
        filename.fill(old_file)
        test.click()
        expect(test).to_be_disabled()
        page.wait_for_function('window.__heldConnectionProbes === 1')
        page.screenshot(path=str(evidence / (label + '-pending.jpg')), type='jpeg')
        filename.fill(new_file)
        expect(test).to_be_enabled()
        expect(status).to_have_count(0)
        test.click()
        expect(test).to_be_disabled()
        # Waiting on an actual event also pumps the route handlers (no sleeps).
        page.wait_for_function('window.__heldConnectionProbes === 2')
        assert len(held) == 2, 'both SQLite probes must have reached the interceptor'
        settle()
        expect(test).to_be_disabled()
        expect(status).to_have_count(0)
        page.screenshot(path=str(evidence / (label + '-ignored.jpg')), type='jpeg')
        settle()
        expect(test).to_be_enabled()
        expect(status).to_have_class('banner error' if label == 'old-success' else 'banner ok')
        page.unroute(endpoint, hold)
        passed(label + ' ignored after edit; current retry owns result and spinner')

    # Uninterposed probes validate actual recovery and public error presentation.
    for filename_value, banner in [('missing-review.sqlite', 'banner error'),
                                   ('manufacturing-v2.sqlite', 'banner ok')]:
        filename.fill(filename_value)
        test.click()
        expect(status).to_have_class(banner)
        expect(test).to_be_enabled()
        page.screenshot(path=str(evidence / ('real-' + banner.split()[-1] + '.jpg')), type='jpeg')
    dialog.get_by_role('button', name='取消', exact=True).click()
    expect(dialog).to_have_count(0)
    passed('real invalid/valid read-only SQLite probes recover without reload')


def navigation_smoke(page, base, evidence, passed):
    """Real published fixture, UI-only preference changes; no authored layout writes."""
    page.goto(base + '/')
    published = page.get_by_role('navigation', name='已发布看板', exact=True)
    report_link = published.get_by_role('link').first
    expect(report_link).to_be_visible()
    report_name = report_link.locator('span').inner_text()
    published.get_by_role('button', name='收藏 ' + report_name, exact=True).click()
    report_link.click()
    expect(page.locator('.viewer-toolbar')).to_be_visible()
    expect(page.locator('#reader-navigation')).to_be_hidden()
    expect(report_link).to_have_attribute('aria-description', re.compile('最近打开'))
    expect(page.locator('#global-navigation a[href^="/view/"]')).to_have_count(1)
    for width in [1440, 1366, 375]:
        page.set_viewport_size({'width': width, 'height': 900})
        expect(page.locator('#reader-navigation')).to_be_hidden()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'viewport overflow'
        # Capture a loaded page, not the preceding viewport transition or a query skeleton.
        page.evaluate("() => document.activeElement instanceof HTMLElement && document.activeElement.blur()")
        expect(page.get_by_role('textbox', name='全局搜索已发布看板', exact=True)).to_have_value('')
        expect(page.get_by_text('3,000',exact=True).first).to_be_visible()
        expect(page.locator('.viewer-stage canvas').first).to_be_visible()
        page.screenshot(path=str(evidence / f'navigation-{width}.jpg'), type='jpeg', animations='disabled')
        rail = page.get_by_role('button', name='目录与筛选', exact=True)
        rail.click()
        expect(page.get_by_role('complementary', name='分析导航与筛选')).to_be_visible()
        page.get_by_role('button', name='关闭目录与筛选', exact=True).click()
        expect(rail).to_be_focused()
        full = page.get_by_role('button', name='全屏查看看板', exact=True)
        full.click()
        expect(page.locator('.viewer-stage')).to_have_class(re.compile('is-fullscreen'))
        page.get_by_role('button', name='退出全屏', exact=True).click()
        expect(full).to_be_focused()
        if width > 760:
            page.get_by_role('button', name='收起主导航', exact=True).click()
            expect(page.locator('#global-navigation')).to_be_hidden()
            page.get_by_role('button', name='展开主导航', exact=True).click()
        else:
            page.get_by_role('button', name='打开主导航', exact=True).click()
            expect(report_link).to_be_visible()
            page.get_by_role('button', name='关闭主导航', exact=True).click()
            expect(page.get_by_role('button', name='打开主导航', exact=True)).to_be_focused()
        search = page.get_by_role('textbox', name='全局搜索已发布看板', exact=True)
        search.fill(report_name)
        expect(page.get_by_role('navigation', name='搜索结果').get_by_role('link', name=re.compile(report_name))).to_have_count(1)
        search.fill('does-not-exist-synthetic')
        expect(page.get_by_text('没有匹配的已发布看板', exact=True)).to_be_visible()
        search.fill('')
        search.press('Escape')
        expect(page.locator('#global-search-results')).to_have_count(0)
        passed(f'{width}px navigation, rail, fullscreen, catalog search and focus')
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.get_by_label('显示密度', exact=True).select_option('comfortable')
    page.reload()
    expect(page.get_by_label('显示密度', exact=True)).to_have_value('comfortable')
    expect(published.get_by_role('button', name='取消收藏 ' + report_name, exact=True)).to_have_attribute('aria-pressed', 'true')
    # Inspect only this feature's non-sensitive preference payload, never auth storage.
    prefs = page.evaluate("() => Object.keys(localStorage).filter(k => k.startsWith('cc:portal:v1:')).map(k => JSON.parse(localStorage.getItem(k)))")
    assert prefs and all(set(p) == {'starred', 'recent', 'collapsed', 'compact'} for p in prefs)
    assert all(len(p['recent']) <= 20 and len(p['starred']) <= 20 for p in prefs)
    passed('account-local density and starred IDs survive reload without serialized labels or URLs')
    page.goto(base + '/')
    saved_report = published.get_by_role('link',name=report_name,exact=True)
    expect(saved_report).to_have_attribute('aria-description', re.compile('最近打开'))
    saved_report.click()
    expect(page.get_by_text('3,000',exact=True).first).to_be_visible()
    page.keyboard.press('Control+k')
    global_search=page.get_by_role('textbox',name='全局搜索已发布看板',exact=True)
    expect(global_search).to_be_focused()
    global_search.fill('生产与质量')
    matches=page.get_by_role('navigation',name='搜索结果')
    match=matches.get_by_role('link',name=re.compile(report_name))
    expect(match).to_have_count(1)
    page.screenshot(path=str(evidence / 'search-1440.jpg'),type='jpeg',animations='disabled')
    match.click()
    page.get_by_label('当前看板页面',exact=True).select_option('production')
    expect(page.get_by_text('每月计划与完成量',exact=True).first).to_be_visible()
    passed('one-click favorite and keyboard page-name search open the published dashboard')



def insert_component(page, component):
    dock = page.get_by_role('complementary', name='组件与图层', exact=True)
    if not dock.is_visible():
        page.get_by_role('button', name='组件与图层', exact=True).click()
    dock.get_by_role('button', name='组件库', exact=True).click()
    dock.get_by_role('textbox', name='搜索组件', exact=True).fill(component)
    dock.locator('[data-component-type="' + component + '"]').click()


def library_smoke(page, report, saved, evidence, passed):
    original = report()
    original_visuals = [v for p in original['doc']['pages'] for v in p['visuals']]
    before_ids = {v['id'] for v in original_visuals}
    page.locator('[data-visual="sales_trend"]').click(position={'x': 25, 'y': 15})
    dock = page.get_by_role('complementary', name='组件与图层', exact=True)
    eligible = {
        'columnClustered', 'columnStacked', 'column100', 'barClustered', 'barStacked', 'bar100',
        'line', 'area', 'areaStacked', 'combo', 'pie', 'donut', 'trendKpi', 'progressCard',
        'statusCard', 'rankingCard', 'heatmap', 'scatter', 'bubble', 'radar', 'boxplot', 'sankey',
        'waterfall', 'funnel', 'treemap', 'gauge', 'card', 'multiCard', 'table', 'matrix',
        'slicer', 'actionButton', 'text', 'flowCard', 'colorCards', 'parentChildTable',
    }
    expect(dock.locator('[data-component-type]')).to_have_count(len(eligible))
    initial_build = page.get_by_role('group',name='分析工具面板').get_by_role('button',name='构建',exact=True)
    if initial_build.get_attribute('aria-pressed') != 'true':
        initial_build.click()
    expect(page.get_by_label('更改当前类型',exact=True)).to_have_value('line')
    expect(page.get_by_text('3,000',exact=True).first).to_be_visible()
    page.screenshot(path=str(evidence/'library-clean-1440.jpg'),type='jpeg',animations='disabled')
    assert set(dock.locator('[data-component-type]').evaluate_all('(els) => els.map(el => el.dataset.componentType)')) == eligible
    search = dock.get_by_role('textbox', name='搜索组件', exact=True)
    search.fill('no-such-component')
    expect(dock.get_by_text('当前搜索与分类没有匹配项。重置筛选可查看全部组件。', exact=True)).to_be_visible()
    search.fill('line')
    expect(dock.locator('[data-component-type]')).to_have_count(1)
    # Native button activation exercises keyboard insertion, with an existing selected chart.
    tile = dock.locator('[data-component-type="line"]')
    tile.focus()
    tile.press('Enter')
    saved()
    added = [v for p in report()['doc']['pages'] for v in p['visuals'] if v['id'] not in before_ids]
    assert len(added) == 1 and added[0]['type'] == 'line'
    new = added[0]
    assert [v for p in report()['doc']['pages'] for v in p['visuals'] if v['id'] in before_ids] == original_visuals
    expect(page.get_by_label('更改当前类型', exact=True)).to_have_value('line')
    page.get_by_role('button', name='撤销（Ctrl+Z）', exact=True).click()
    saved()
    assert new['id'] not in {v['id'] for p in report()['doc']['pages'] for v in p['visuals']}
    page.get_by_role('button', name='重做（Ctrl+Y）', exact=True).click()
    saved()
    assert new in [v for p in report()['doc']['pages'] for v in p['visuals']]
    passed('library eligibility, search, keyboard insert, original bindings, persisted undo/redo')
    for component in ['card', 'table', 'slicer']:
        insert_component(page, component)
        saved()
        expect(page.get_by_label('更改当前类型', exact=True)).to_have_value(component)
    additions = [v for p in report()['doc']['pages'] for v in p['visuals'] if v['id'] not in before_ids]
    assert sorted(v['type'] for v in additions) == ['card', 'line', 'slicer', 'table']
    passed('click inserts real chart, card, table and control drafts without replacing selection')
    for width, height in [(1440, 900), (1366, 768), (375, 844)]:
        page.set_viewport_size({'width': width, 'height': height})
        page.reload()
        expect(page.get_by_label('看板名称')).to_be_visible()
        if not dock.is_visible():
            page.get_by_role('button', name='组件与图层', exact=True).click()
        expect(dock.get_by_role('textbox', name='搜索组件', exact=True)).to_be_visible()
        page.screenshot(path=str(evidence / f'library-{width}.jpg'), type='jpeg', animations='disabled')
        dock.get_by_role('button', name='页面与图层', exact=True).click()
        expect(dock.get_by_role('textbox', name='查找页面或组件', exact=True)).to_be_visible()
        page.get_by_role('button', name='组件与图层', exact=True).click()
        switches = page.get_by_role('group', name='分析工具面板')
        build = switches.get_by_role('button', name='构建', exact=True)
        if build.get_attribute('aria-pressed') != 'true':
            build.click()
        expect(page.get_by_role('complementary', name='分析工具', exact=True)).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'editor root overflow'
        page.screenshot(path=str(evidence / f'inspector-{width}.jpg'), type='jpeg', animations='disabled')
        passed(f'{width}px library/layers and inspector access without root overflow')
    return additions


def run():
    chromium = os.environ.get('CC_BROWSER_CHROMIUM') or shutil.which('chromium')
    if not chromium:
        raise RuntimeError('System Chromium required; set CC_BROWSER_CHROMIUM. No browser is downloaded.')
    if not (ROOT / 'web/dist/index.html').exists():
        raise RuntimeError('Run npm run build first.')
    evidence = Path(tempfile.mkdtemp(prefix='customcharts-browser-evidence-'))
    result = {'checks': [], 'status': 'failed', 'synthetic': True, 'playwright': version('playwright')}
    phase = 'fixture startup'
    process = None
    # Never inherit a platform store, external DB configuration, or dedicated DB test flag.
    env = {k: v for k, v in os.environ.items()
           if not k.startswith(('CC_', 'CUSTOMCHARTS_TEST_'))}
    try:
        with tempfile.TemporaryDirectory(prefix='customcharts-browser-fixture-') as fixture:
            subprocess.run(['node', '--disable-warning=ExperimentalWarning',
                            'scripts/seed-manufacturing-review.ts', fixture],
                           cwd=ROOT, env=env, check=True, stdout=subprocess.DEVNULL,
                           stderr=subprocess.PIPE, timeout=90)
            with socket.socket() as sock:
                sock.bind(('127.0.0.1', 0))
                port = sock.getsockname()[1]
            base = f'http://127.0.0.1:{port}'
            env.update(CC_HOST='127.0.0.1', CC_PORT=str(port),
                       CC_DATA_DIR=f'{fixture}/data', CC_EXTERNAL_SQLITE_DIR=f'{fixture}/external',
                       CC_LOG_LEVEL='silent', CC_SESSION_COOKIE_NAME='cc_session_browserqa')
            process = subprocess.Popen(['node', '--disable-warning=ExperimentalWarning',
                                        'server/src/index.ts'], cwd=ROOT, env=env,
                                       stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
            try:
                opener = build_opener(ProxyHandler({}))
                for _ in range(100):
                    if process.poll() is not None:
                        raise RuntimeError('Owned backend exited before readiness: ' + process.stderr.read().decode())
                    try:
                        with opener.open(base + '/api/health/ready', timeout=1) as response:
                            if json.load(response)['status'] == 'ready':
                                break
                    except OSError:
                        time.sleep(.1)
                else:
                    raise RuntimeError('Owned backend readiness timeout')
                with sync_playwright() as pw:
                    phase = 'Chromium launch'
                    browser = pw.chromium.launch(executable_path=chromium, headless=True,
                                                 args=['--no-sandbox'])
                    result['chromium'] = browser.version
                    errors, outbound = [], []

                    def context():
                        ctx = browser.new_context(viewport={'width': 1440, 'height': 1000},
                                                  service_workers='block')
                        def guard(route):
                            url = urlsplit(route.request.url)
                            if f'{url.scheme}://{url.netloc}' != base:
                                outbound.append(route.request.url)
                                route.abort()
                            else:
                                route.continue_()
                        ctx.route('**/*', guard)
                        ctx.on('page', lambda page: page.on('pageerror', lambda error: errors.append(str(error))))
                        return ctx

                    ctx = context()
                    page = ctx.new_page()
                    page.set_default_timeout(10000)

                    def login():
                        page.goto(base + EDITOR)
                        page.locator('input[name=username]').fill('manufacturing_admin')
                        page.locator('input[name=password]').fill(json.loads((Path(fixture)/'fixture-credentials.json').read_text())['manufacturing_admin'])
                        page.get_by_role('button', name='登录', exact=True).click()
                        expect(page.get_by_label('看板名称')).to_be_visible()

                    def report():
                        response = ctx.request.get(base + REPORT)
                        assert response.ok, f'report read returned {response.status}'
                        return response.json()

                    def saved():
                        expect(page.locator('.save-state')).to_have_text('已保存', timeout=15000)

                    def visual(doc, ident):
                        return next(v for p in doc['doc']['pages'] for v in p['visuals'] if v['id'] == ident)

                    def passed(name):
                        result['checks'].append(name)
                        print('PASS:', name, flush=True)

                    try:
                        if os.environ.get('CC_BROWSER_NAVIGATION_TEST') == '1':
                            phase = 'Stage 1 navigation'
                            page.goto(base + '/')
                            page.locator('input[name=username]').fill('manufacturing_viewer')
                            page.locator('input[name=password]').fill(json.loads((Path(fixture)/'fixture-credentials.json').read_text())['manufacturing_viewer'])
                            page.get_by_role('button', name='登录', exact=True).click()
                            expect(page.get_by_role('navigation', name='已发布看板')).to_be_visible()
                            navigation_smoke(page, base, evidence, passed)
                            assert not errors, errors
                            assert not outbound, outbound
                            result['status'] = 'passed'
                            return
                        if os.environ.get('CC_BROWSER_CONNECTION_TEST') == '1':
                            phase = 'connection test edit and retry'
                            login()
                            connection_recovery(page, base, evidence, passed)
                            assert not errors, errors
                            assert not outbound, outbound
                            result['status'] = 'passed'
                            return
                        if os.environ.get('CC_BROWSER_LIBRARY_TEST') == '1':
                            phase = 'Stage 2 component library'
                            login()
                            additions = library_smoke(page, report, saved, evidence, passed)
                            ctx.close()
                            ctx = context()
                            page = ctx.new_page()
                            login()
                            reopened = report()
                            for item in additions:
                                assert visual(reopened, item['id']) == item
                                expect(page.locator('[data-visual="' + item['id'] + '"]')).to_be_visible()
                            passed('fresh authenticated context reopens persisted library components and layout')
                            assert not errors, errors
                            assert not outbound, outbound
                            result['status'] = 'passed'
                            return
                        phase = 'login and chart edit'
                        login()
                        original = report()
                        page.screenshot(path=str(evidence / 'initial-designer.jpg'), type='jpeg')
                        chart = page.locator('[data-visual="sales_trend"]')
                        expect(chart).to_be_visible()
                        chart.click(position={'x': 25, 'y': 15})
                        page.get_by_role('group', name='分析工具面板').get_by_role('button', name='样式', exact=True).click()
                        description = page.get_by_role('textbox', name='图表说明', exact=True)
                        description.fill('QA intermediate')
                        description.fill('QA persisted synthetic monthly sales')
                        saved()
                        assert visual(report(), 'sales_trend')['description'] == 'QA persisted synthetic monthly sales'
                        passed('repeated chart edits persist the final description')

                        phase = 'create chart and keyboard layout'
                        insert_component(page, 'columnClustered')
                        saved()
                        after = report()
                        before_ids = {v['id'] for p in original['doc']['pages'] for v in p['visuals']}
                        added = [v for p in after['doc']['pages'] for v in p['visuals'] if v['id'] not in before_ids]
                        assert len(added) == 1 and added[0]['type'] == 'columnClustered'
                        new = added[0]
                        # Blur toolbar focus without selecting another chart.
                        page.locator('[data-visual="' + new['id'] + '"]').click(position={'x': 20, 'y': 15})
                        page.keyboard.press('ArrowRight')
                        page.keyboard.press('ArrowRight')
                        page.keyboard.press('ArrowDown')
                        saved()
                        moved = visual(report(), new['id'])
                        assert (moved['x'], moved['y']) == (new['x'] + 8, new['y'] + 4), (new, moved)
                        passed('new column chart created once; repeated keyboard movement persisted')

                        phase = 'interrupted save and recovery'
                        def interrupt(route):
                            if route.request.method == 'PUT':
                                route.abort('failed')
                            else:
                                route.fallback()
                        page.route(base + REPORT, interrupt)
                        name = page.get_by_label('看板名称')
                        name.fill('QA interrupted draft')
                        name.press('Enter')
                        expect(page.locator('.save-state')).to_have_text('保存未确认', timeout=15000)
                        expect(page.get_by_role('button', name='重试保存', exact=True)).to_be_visible()
                        assert report()['name'] == original['name']
                        page.unroute(base + REPORT, interrupt)
                        name.fill('QA recovered dashboard')
                        name.press('Enter')
                        saved()
                        assert report()['name'] == 'QA recovered dashboard'
                        passed('interrupted save reports failure; subsequent edit recovers without reload')

                        phase = 'model metadata edit'
                        page.get_by_text('连接模型', exact=True).click()
                        page.get_by_role('button', name='选择并定位 产品，main.products', exact=True).click()
                        table_label = page.get_by_placeholder('products', exact=True)
                        table_label.fill('QA 产品模型')
                        table_label.press('Enter')
                        saved()
                        assert next(t for t in report()['model']['tables'] if t['id'] == 'products')['label'] == 'QA 产品模型'
                        passed('model table display name edited and persisted')

                        phase = 'fresh context reopen and narrow viewport'
                        ctx.close()
                        ctx = context()
                        page = ctx.new_page()
                        login()
                        expect(page.get_by_label('看板名称')).to_have_value('QA recovered dashboard')
                        reopened = report()
                        assert visual(reopened, 'sales_trend')['description'] == 'QA persisted synthetic monthly sales'
                        assert (visual(reopened, new['id'])['x'], visual(reopened, new['id'])['y']) == (moved['x'], moved['y'])
                        assert next(t for t in reopened['model']['tables'] if t['id'] == 'products')['label'] == 'QA 产品模型'
                        passed('fresh authenticated browser context reopens saved chart, layout, model and name')
                        page.screenshot(path=str(evidence / 'reopened.jpg'), type='jpeg')
                        page.set_viewport_size({'width': 390, 'height': 844})
                        page.reload()
                        expect(page.get_by_label('看板名称')).to_be_visible()
                        switches = page.get_by_role('group', name='分析工具面板')
                        switches.get_by_role('button', name='样式', exact=True).click()
                        expect(page.get_by_role('complementary', name='分析工具', exact=True)).to_be_visible()
                        page.screenshot(path=str(evidence / 'narrow-inspector.jpg'), type='jpeg')
                        switches.get_by_role('button', name='样式', exact=True).click()
                        expect(page.get_by_role('complementary', name='分析工具', exact=True)).to_be_hidden()
                        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'narrow editor overflows viewport'
                        passed('390px editor fits viewport and inspector opens/closes')
                        assert not errors, errors
                        assert not outbound, outbound
                        passed('no uncaught page errors or non-loopback browser requests')
                        result['status'] = 'passed'
                    except Exception:
                        result.update(phase=phase, error=traceback.format_exc(), page_errors=errors,
                                      blocked_requests=outbound)
                        # Only disposable synthetic UI; never cookies, storage state, headers or DB files.
                        page.screenshot(path=str(evidence / 'failure.png'), full_page=True)
                        (evidence / 'failure.txt').write_text(page.locator('body').inner_text())
                        raise
                    finally:
                        browser.close()
            finally:
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()
    except Exception:
        result.setdefault('error', traceback.format_exc())
        raise
    finally:
        result.setdefault('phase', phase)
        (evidence / 'result.json').write_text(json.dumps(result, ensure_ascii=False, indent=2))
        print(f'Evidence (outside git): {evidence}', flush=True)


if __name__ == '__main__':
    run()
