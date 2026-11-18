"""Actual source-list/detail workflow against isolated generated SQLite; before/after capture."""
import os,sys,tempfile,subprocess,time,json,socket
from pathlib import Path
from urllib.request import build_opener,ProxyHandler
from playwright.sync_api import sync_playwright,expect
ROOT=Path(os.environ.get('CC_RAIL_ROOT',Path(__file__).resolve().parents[1])).resolve()
STAGE=sys.argv[1] if len(sys.argv)>1 else 'after'
assert STAGE in ('before','after')
OUT=Path(os.environ.get('CC_RAIL_EVIDENCE',str(ROOT/'docs/screenshots/2026-11-17/viewer-rail-focus')));OUT.mkdir(parents=True,exist_ok=True)
env={k:v for k,v in os.environ.items() if not k.startswith(('CC_','CUSTOMCHARTS_TEST_'))}
checks=[]
with tempfile.TemporaryDirectory(prefix='cc-viewer-rail-focus-') as f:
 subprocess.run(['node','--disable-warning=ExperimentalWarning','scripts/seed-manufacturing-review.ts',f],cwd=ROOT,env=env,check=True,stdout=subprocess.DEVNULL)
 with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
 env.update(CC_HOST='127.0.0.1',CC_PORT=str(port),CC_DATA_DIR=f+'/data',CC_EXTERNAL_SQLITE_DIR=f+'/external',CC_LOG_LEVEL='silent',CC_SESSION_COOKIE_NAME='cc_session_readerfocus')
 process=subprocess.Popen(['node','--disable-warning=ExperimentalWarning','server/src/index.ts'],cwd=ROOT,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
 try:
  base=f'http://127.0.0.1:{port}';opener=build_opener(ProxyHandler({}))
  for _ in range(100):
   if process.poll() is not None:raise RuntimeError('Synthetic backend exited: '+process.stderr.read().decode())
   try:
    if json.load(opener.open(base+'/api/health/ready',timeout=1))['status']=='ready':break
   except Exception:time.sleep(.1)
  else:raise RuntimeError('Synthetic backend readiness timeout')
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=os.environ.get('CC_BROWSER_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
   page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   report='/api/reports/r_manufacturing_review/published'
   page.goto(base+'/view/r_manufacturing_review');page.locator('input[name=username]').fill('manufacturing_viewer');page.locator('input[name=password]').fill(json.loads((Path(f)/'fixture-credentials.json').read_text())['manufacturing_viewer']);page.get_by_role('button',name='登录',exact=True).click();expect(page.locator('.reader-navigation-toggle')).to_be_visible()
   original=page.request.get(base+report).json();writes=[]
   page.on('request',lambda request:writes.append(request.method+' '+request.url) if request.method in ('PUT','PATCH','DELETE') else None)
   for width in [1440,1366,375]:
    page.set_viewport_size({'width':width,'height':900});page.goto(base+'/view/r_manufacturing_review');opener=page.locator('.reader-navigation-toggle');expect(opener).to_be_visible();rail=page.get_by_role('complementary',name='分析导航与筛选');close=page.get_by_role('button',name='关闭目录与筛选',exact=True)
    opener.focus();opener.press('Enter');expect(rail).to_be_visible()
    if STAGE=='before':
     expect(opener).to_be_focused();opener.press('Escape');expect(rail).to_be_visible();page.screenshot(path=str(OUT/f'before-{width}.jpg'),type='jpeg',quality=88);checks.append({'width':width,'observedOpenerRetainsFocusAndEscapeDoesNotClose':True});close.click();continue
    expect(close).to_be_focused();page.screenshot(path=str(OUT/f'after-open-{width}.jpg'),type='jpeg',quality=88)
    for _ in range(2):
     close.press('Escape');expect(opener).to_be_focused();expect(rail).to_be_hidden();opener.press('Enter');expect(close).to_be_focused()
    close.press('Tab');expect(rail.get_by_role('navigation',name='分析页面').get_by_role('button').first).to_be_focused();page.keyboard.press('Shift+Tab');expect(close).to_be_focused();page.keyboard.press('Shift+Tab');assert not page.locator('#reader-navigation').evaluate('el=>el.contains(document.activeElement)')
    close.click();opener.click();expect(close).to_be_focused()
    selector=page.get_by_role('combobox',name='当前看板页面');values=selector.locator('option').evaluate_all('(options)=>options.map(o=>o.value)');assert len(values)>1;rail.get_by_role('navigation',name='分析页面').get_by_role('button').nth(1).click();expect(selector).to_have_value(values[1]);expect(opener).to_be_focused();expect(rail).to_be_hidden();selector.select_option(values[0]);expect(selector).to_have_value(values[0])
    opener.click();rail.get_by_role('combobox',name='选择字段',exact=True).select_option(json.dumps(['sales_orders','customer_id'],separators=(',',':')));rail.get_by_label('等于',exact=True).fill('1');rail.get_by_role('button',name='应用到本页',exact=True).click();expect(rail.locator('.reader-filter-list li')).to_have_count(1);expect(page.locator('.filter-chip').filter(has_text='1').first).to_be_visible();page.screenshot(path=str(OUT/f'after-filter-{width}.jpg'),type='jpeg',quality=88)
    rail.get_by_role('button',name='重置我的页面筛选',exact=True).click();expect(rail.locator('.reader-filter-list li')).to_have_count(0);close.click();expect(opener).to_be_focused();expect(rail).to_be_hidden()
    current=page.request.get(base+report).json()
    for key in ('model','doc','publishedAt'):assert current[key]==original[key],key+' changed'
    assert not writes,writes;assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    checks.append({'width':width,'keyboardEntryEscapeReturn':True,'nonmodalTab':True,'pointerOpen':True,'actualPageSelectorAndReaderFilter':True,'publishedModelDocTimeUnchanged':True,'noWriteRequests':True})
   assert not errors,errors
   result={'stage':STAGE,'status':'passed','synthetic':True,'chromium':browser.version,'checks':checks,'pageErrors':errors,'database':'owned synthetic SQLite; no new SQL/database compatibility claim'};(OUT/f'{STAGE}-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False));browser.close()
 finally:process.terminate();process.wait(timeout=10)
