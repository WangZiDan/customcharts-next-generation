"""Actual source-list/detail workflow against isolated generated SQLite; before/after capture."""
import os,sys,tempfile,subprocess,time,json,socket,re
from pathlib import Path
from urllib.request import build_opener,ProxyHandler
from playwright.sync_api import sync_playwright,expect
ROOT=Path(os.environ.get('CC_MODEL_ROOT',Path(__file__).resolve().parents[1])).resolve()
STAGE=sys.argv[1] if len(sys.argv)>1 else 'after'
assert STAGE in ('before','after')
OUT=Path(os.environ.get('CC_MODEL_EVIDENCE',str(ROOT/'docs/screenshots/2026-11-17/model-relationship')));OUT.mkdir(parents=True,exist_ok=True)
env={k:v for k,v in os.environ.items() if not k.startswith(('CC_','CUSTOMCHARTS_TEST_'))}
checks=[]
def differences(a,b,path=''):
 if type(a)!=type(b):return [{'path':path,'before':a,'after':b}]
 if isinstance(a,dict):
  return sum((differences(a.get(k),b.get(k),path+'/'+k) for k in sorted(a.keys()|b.keys())),[])
 if isinstance(a,list):
  if len(a)!=len(b):return [{'path':path+'/length','before':len(a),'after':len(b)}]
  return sum((differences(x,y,path+'/'+str(i)) for i,(x,y) in enumerate(zip(a,b))),[])
 return [] if a==b else [{'path':path,'before':a,'after':b}]

with tempfile.TemporaryDirectory(prefix='cc-model-relationship-') as f:
 subprocess.run(['node','--disable-warning=ExperimentalWarning','scripts/seed-manufacturing-review.ts',f],cwd=ROOT,env=env,check=True,stdout=subprocess.DEVNULL)
 with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
 env.update(CC_HOST='127.0.0.1',CC_PORT=str(port),CC_DATA_DIR=f+'/data',CC_EXTERNAL_SQLITE_DIR=f+'/external',CC_LOG_LEVEL='silent',CC_SESSION_COOKIE_NAME='cc_session_modelrelation')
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
   report='/api/reports/r_manufacturing_review'
   page.goto(base+'/edit/r_manufacturing_review');page.locator('input[name=username]').fill('manufacturing_admin');page.locator('input[name=password]').fill(json.loads((Path(f)/'fixture-credentials.json').read_text())['manufacturing_admin']);page.get_by_role('button',name='登录',exact=True).click();expect(page.get_by_label('看板名称')).to_be_visible()
   original=page.request.get(base+report).json();model=original['model'];assert len(model['relationships'])>1
   # Fixture preparation: inactive authored relationship, no production or external data.
   model['relationships'][0]['active']=False
   response=page.request.put(base+report,data={'model':model,'revision':original['revision']});assert response.ok,response.text()
   raw_fixture=page.request.get(base+report).json();stable_reference=None;normalization=[]
   for width in [1440,1366,375]:
    page.set_viewport_size({'width':width,'height':900});page.goto(base+'/edit/r_manufacturing_review');expect(page.get_by_label('看板名称')).to_be_visible();page.locator('.studio-stages button').filter(has_text='连接模型').click();expect(page.locator('.model-navigator')).to_be_visible()
    # Existing editor infers technical column flags and autosaves once on first load.
    # Settle before navigation, while validating the only observed normalization paths.
    expect(page.locator('.save-state')).to_have_text('已保存')
    previous=None;stable_since=time.monotonic();deadline=time.monotonic()+15
    while time.monotonic()<deadline:
     loaded=page.request.get(base+report).json()
     if loaded!=previous:previous=loaded;stable_since=time.monotonic()
     if time.monotonic()-stable_since>=2:break
     page.wait_for_timeout(200)
    else:raise AssertionError('Loaded report did not stabilize before relationship navigation')
    if stable_reference is None:
     normalization=differences(raw_fixture,loaded)
     for delta in normalization:
      path=delta['path']
      if re.fullmatch(r'/model/tables/\d+/columns/\d+/tech',path):assert delta['before'] is None and delta['after'] is True,delta
      elif path=='/revision':assert delta['after']==delta['before']+1,delta
      elif path=='/updatedAt':assert isinstance(delta['after'],str) and delta['after']>=delta['before'],delta
      else:raise AssertionError('Unexpected initial editor normalization: '+json.dumps(delta))
     stable_reference=loaded
    else:assert loaded==stable_reference,'Reload changed fully settled report before navigation'
    expected=loaded
    if STAGE=='before':
     page.screenshot(path=str(OUT/f'before-{width}.jpg'),type='jpeg',quality=88);continue
    nav=page.locator('.model-navigator');table_search=nav.get_by_role('searchbox',name='按架构、表名或显示名搜索表');table_search.fill('sales_orders')
    switch=nav.get_by_role('group',name='模型导航类型');switch.get_by_role('button',name=__import__('re').compile('^关联')).click()
    search=nav.get_by_role('searchbox',name='按表、字段、基数或状态搜索关联');search.fill('未启用');rows=nav.locator('.model-nav-relationship');expect(rows).to_have_count(1);expect(rows.first).to_contain_text('未启用')
    rows.first.focus();rows.first.press('Enter');panel=page.get_by_role('region',name='关联配置');expect(panel).to_be_visible();expect(panel).to_be_focused();expect(panel.get_by_role('switch')).not_to_be_checked()
    page.screenshot(path=str(OUT/f'after-detail-{width}.jpg'),type='jpeg',quality=88)
    panel.get_by_role('button',name='关闭',exact=True).click();expect(rows.first).to_be_focused()
    search.fill('已启用');assert rows.count()==len(model['relationships'])-1;rows.first.click();expect(panel).to_be_visible();expect(panel.get_by_role('switch')).to_be_checked();panel.get_by_role('button',name='关闭',exact=True).click()
    search.fill('definitely-no-relationship');expect(rows).to_have_count(0);expect(nav.get_by_text('没有匹配的关联',exact=True)).to_be_visible()
    search.fill('customer');assert rows.count()>0
    switch.get_by_role('button',name=__import__('re').compile('^表')).click();expect(table_search).to_have_value('sales_orders');expect(nav.locator('.model-nav-table')).to_have_count(1)
    switch.get_by_role('button',name=__import__('re').compile('^关联')).click();expect(search).to_have_value('customer');assert nav.locator('.model-relationship-results').bounding_box()['height'] >= rows.first.bounding_box()['height'];page.screenshot(path=str(OUT/f'after-list-{width}.jpg'),type='jpeg',quality=88)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    page.wait_for_timeout(1600) # Beyond autosave debounce; no revision or timestamp exclusion.
    actual=page.request.get(base+report).json();delta=differences(expected,actual);print('FINAL_DIFF',width,json.dumps(delta,ensure_ascii=False));assert not delta,'Navigation unexpectedly changed saved report metadata/model/doc'
    checks.append({'width':width,'keyboardOpenAndReturn':True,'activeInactive':True,'searchAndNoMatches':True,'independentTableSearch':True,'savedReportUnchanged':True})
   assert not errors,errors
   result={'stage':STAGE,'status':'passed','synthetic':True,'chromium':browser.version,'checks':checks,'initialNormalization':normalization,'pageErrors':errors,'database':'owned synthetic SQLite fixture; navigation only, no new query compatibility claim'};(OUT/f'{STAGE}-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False));browser.close()
 finally:process.terminate();process.wait(timeout=10)
