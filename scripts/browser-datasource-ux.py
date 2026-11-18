"""Actual source-list/detail workflow against isolated generated SQLite; before/after capture."""
import os,sys,tempfile,subprocess,time,json,socket
from pathlib import Path
from urllib.request import build_opener,ProxyHandler
from playwright.sync_api import sync_playwright,expect
ROOT=Path(os.environ.get('CC_DS_ROOT',Path(__file__).resolve().parents[1])).resolve()
STAGE=sys.argv[1] if len(sys.argv)>1 else 'after'
assert STAGE in ('before','after')
OUT=Path(os.environ.get('CC_DS_EVIDENCE',str(ROOT/'docs/screenshots/2026-11-17/datasource-ux')));OUT.mkdir(parents=True,exist_ok=True)
env={k:v for k,v in os.environ.items() if not k.startswith(('CC_','CUSTOMCHARTS_TEST_'))}
checks=[]
with tempfile.TemporaryDirectory(prefix='cc-datasource-ux-') as f:
 subprocess.run(['node','--disable-warning=ExperimentalWarning','scripts/seed-manufacturing-review.ts',f],cwd=ROOT,env=env,check=True,stdout=subprocess.DEVNULL)
 with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
 env.update(CC_HOST='127.0.0.1',CC_PORT=str(port),CC_DATA_DIR=f+'/data',CC_EXTERNAL_SQLITE_DIR=f+'/external',CC_LOG_LEVEL='silent',CC_SESSION_COOKIE_NAME='cc_session_datasourceux')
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
   page.goto(base+'/workspace?section=sources');page.locator('input[name=username]').fill('manufacturing_admin');page.locator('input[name=password]').fill(json.loads((Path(f)/'fixture-credentials.json').read_text())['manufacturing_admin']);page.get_by_role('button',name='登录',exact=True).click();expect(page.get_by_role('button',name='添加连接',exact=True)).to_be_visible()
   sources={}
   # Fixture preparation only; all connections point to the same owned read-only synthetic file.
   for i in range(1,6):
    name=f'合成连接 {i}';response=page.request.post(base+'/api/datasources',data={'name':name,'kind':'sqlite','mode':'fields','database':'manufacturing-v2.sqlite'});assert response.ok;sources[name]=response.json()['id']
   for width in [1440,1366,375]:
    page.set_viewport_size({'width':width,'height':900});page.goto(base+'/workspace?section=sources');expect(page.get_by_role('button',name='合成连接 3',exact=True)).to_be_visible()
    search=page.get_by_role('textbox',name='搜索连接',exact=True)
    if STAGE=='after':search.fill('合成连接 3')
    chosen=page.get_by_role('button',name='合成连接 3',exact=True);chosen.focus();chosen.press('Enter')
    inspector=page.get_by_role('complementary',name='连接详情',exact=True)
    expect(inspector.get_by_role('heading',name='合成连接 3',exact=True)).to_be_visible()
    if STAGE=='before':page.screenshot(path=str(OUT/f'before-{width}.jpg'),type='jpeg',quality=88);continue
    if width<=850:
     expect(inspector.get_by_role('heading',name='合成连接 3',exact=True)).to_be_focused();expect(search).not_to_be_visible()
    else:expect(search).to_be_visible();expect(chosen).to_be_focused()
    tableSearch=inspector.get_by_role('textbox',name='筛选数据库表',exact=True);tableSearch.fill('sales_orders');inspector.locator('.next-schema-table-list button').filter(has_text='sales_orders').first.click();expect(inspector.locator('.next-schema-columns tbody tr').first).to_be_visible()
    with page.expect_request(lambda request:request.url==base+'/api/datasources/test' and request.method=='POST') as request:inspector.get_by_role('button',name='检查连接',exact=True).click()
    assert request.value.post_data_json['id']==sources['合成连接 3'];expect(inspector.get_by_text('最近检查通过',exact=True)).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'root overflow {width}'
    page.screenshot(path=str(OUT/f'after-detail-{width}.jpg'),type='jpeg',quality=88)
    if width<=850:
     inspector.get_by_role('button',name='返回连接列表',exact=True).click();expect(chosen).to_be_focused();expect(search).to_have_value('合成连接 3');expect(inspector).not_to_be_visible();page.screenshot(path=str(OUT/f'after-list-{width}.jpg'),type='jpeg',quality=88)
    search.fill('no-synthetic-match');expect(page.get_by_text('没有匹配的连接',exact=True)).to_be_visible();expect(inspector.get_by_role('button',name='检查连接',exact=True)).to_have_count(0)
    search.fill('合成连接 3');page.get_by_role('combobox',name='数据库类型',exact=True).select_option('mysql');expect(inspector.get_by_role('button',name='检查连接',exact=True)).to_have_count(0);page.get_by_role('combobox',name='数据库类型',exact=True).select_option('sqlite')
    checks.append({'width':width,'keyboardSelection':True,'metadataDiscovery':True,'realSQLiteProbeForSelectedId':True,'hiddenFilterActionsAbsent':True,'mobileReturnFocus':width<=850})
   if STAGE=='after':
    page.get_by_role('button',name='添加连接',exact=True).click();dialog=page.get_by_role('dialog');dialog.get_by_role('button',name='SQLite（外部文件）',exact=True).click();dialog.locator('input').first.fill('合成移动新增连接');dialog.get_by_placeholder('例如 sales.sqlite',exact=True).fill('manufacturing-v2.sqlite');dialog.get_by_role('button',name='测试连接',exact=True).click();expect(dialog.locator('.banner.ok')).to_be_visible();dialog.get_by_role('button',name='保存',exact=True).click();inspector=page.get_by_role('complementary',name='连接详情',exact=True);expect(inspector.get_by_role('heading',name='合成移动新增连接',exact=True)).to_be_visible();inspector.get_by_role('button',name='编辑配置',exact=True).click();dialog=page.get_by_role('dialog');dialog.locator('input').first.fill('合成移动编辑连接');dialog.get_by_role('button',name='保存',exact=True).click();expect(inspector.get_by_role('heading',name='合成移动编辑连接',exact=True)).to_be_visible();page.screenshot(path=str(OUT/'after-create-edit-375.jpg'),type='jpeg',quality=88)
    inspector.get_by_role('button',name='返回连接列表',exact=True).click();expect(page.get_by_role('textbox',name='搜索连接',exact=True)).to_have_value('');expect(page.get_by_role('combobox',name='数据库类型',exact=True)).to_have_value('sqlite');expect(page.get_by_role('button',name='合成移动编辑连接',exact=True)).to_be_focused();checks.append('375px real UI create/test/save/edit; only excluding name query cleared; matching SQLite filter preserved; back focus restored')
    search=page.get_by_role('textbox',name='搜索连接',exact=True);search.fill('合成移动');page.get_by_role('button',name='合成移动编辑连接',exact=True).click();inspector.get_by_role('button',name='编辑配置',exact=True).click();dialog=page.get_by_role('dialog');dialog.locator('input').first.fill('合成移动编辑连接保留筛选');dialog.get_by_role('button',name='保存',exact=True).click();expect(inspector.get_by_role('heading',name='合成移动编辑连接保留筛选',exact=True)).to_be_visible();inspector.get_by_role('button',name='返回连接列表',exact=True).click();expect(search).to_have_value('合成移动');expect(page.get_by_role('combobox',name='数据库类型',exact=True)).to_have_value('sqlite');expect(page.get_by_role('button',name='合成移动编辑连接保留筛选',exact=True)).to_be_focused();page.screenshot(path=str(OUT/'after-preserved-filter-375.jpg'),type='jpeg',quality=88);checks.append('ordinary edit preserves matching name query and engine filter and restores row focus')
    viewer=browser.new_page();viewer.goto(base+'/');viewer.locator('input[name=username]').fill('manufacturing_viewer');viewer.locator('input[name=password]').fill(json.loads((Path(f)/'fixture-credentials.json').read_text())['manufacturing_viewer']);viewer.get_by_role('button',name='登录',exact=True).click();expect(viewer.locator('.next-shell')).to_be_visible();assert viewer.request.get(base+'/api/datasources').status==403;checks.append('viewer remains denied connection management API')
   assert not errors,errors
   result={'stage':STAGE,'status':'passed','synthetic':True,'chromium':browser.version,'checks':checks,'pageErrors':errors,'database':'real owned SQLite only; no external database compatibility claim'};(OUT/f'{STAGE}-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False));browser.close()
 finally:process.terminate();process.wait(timeout=10)
