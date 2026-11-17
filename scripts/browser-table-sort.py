"""Actual published detail-table sorting against owned SQLite; before/after capture."""
import os,sys,tempfile,subprocess,time,json,socket,secrets
from pathlib import Path
from urllib.request import build_opener,ProxyHandler
from playwright.sync_api import sync_playwright,expect
ROOT=Path(os.environ.get('CC_SORT_ROOT',Path(__file__).resolve().parents[1])).resolve()
STAGE=sys.argv[1] if len(sys.argv)>1 else 'after'
assert STAGE in ('before','after')
OUT=Path(os.environ.get('CC_SORT_EVIDENCE',str(ROOT/'docs/screenshots/2026-11-17/table-sort')));OUT.mkdir(parents=True,exist_ok=True)
env={k:v for k,v in os.environ.items() if not k.startswith(('CC_','CUSTOMCHARTS_TEST_'))}
checks=[]
with tempfile.TemporaryDirectory(prefix='customcharts-ui-owned-') as f:
 subprocess.run(['node','--disable-warning=ExperimentalWarning','scripts/seed-manufacturing-review.ts',f],cwd=ROOT,env=env,check=True,stdout=subprocess.DEVNULL)
 password=secrets.token_urlsafe(32)
 subprocess.run(['node','--disable-warning=ExperimentalWarning','scripts/seed-ephemeral-editor.ts',f],cwd=ROOT,env={**env,'CC_TEST_EDITOR_PASSWORD':password},check=True,stdout=subprocess.DEVNULL)
 with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
 env.update(CC_HOST='127.0.0.1',CC_PORT=str(port),CC_DATA_DIR=f+'/data',CC_EXTERNAL_SQLITE_DIR=f+'/external',CC_LOG_LEVEL='silent',CC_SESSION_COOKIE_NAME='cc_session_tablesort')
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
   page.goto(base+'/view/r_manufacturing_review');page.locator('input[name=username]').fill('manufacturing_admin');page.locator('input[name=password]').fill(password);page.get_by_role('button',name='登录',exact=True).click();expect(page.locator('.reader-navigation-toggle')).to_be_visible()
   # Owned fixture only: bind a real nullable text field, not fabricated rows.
   draft_url='/api/reports/r_manufacturing_review';draft=page.request.get(base+draft_url).json()
   detail=next(v for p in draft['doc']['pages'] for v in p['visuals'] if v['id']=='sales_detail')
   detail['wells']['columns'][1]['field']={'table':'customers','column':'region'};detail['wells']['columns'][1]['label']='客户地区'
   saved=page.request.put(base+draft_url,data={'doc':draft['doc'],'revision':draft['revision']});assert saved.ok,saved.text()
   published=page.request.post(base+draft_url+'/publish',data={'visibility':'all','allowExport':True});assert published.ok,published.text()
   report=draft_url+'/published';original=page.request.get(base+report).json();writes=[]
   page.on('request',lambda request:writes.append(request.method) if request.method in ('PUT','PATCH','DELETE') else None)
   for width in [1440,1366,375]:
    page.set_viewport_size({'width':width,'height':900});page.goto(base+'/view/r_manufacturing_review');table=page.locator('[data-visual="sales_detail"] table');expect(table.locator('tbody tr').first).to_be_visible();
    if width==375:page.get_by_role('button',name='手机单列阅读',exact=True).click()
    table.scroll_into_view_if_needed()
    read=lambda:table.locator('tbody tr').evaluate_all('(rows)=>rows.map(r=>Array.from(r.cells,c=>c.textContent))')
    initial=read();assert len(initial)>1;totals=table.locator('tfoot').inner_text()
    if STAGE=='before':
     assert table.get_by_role('button').count()==0;page.screenshot(path=str(OUT/f'before-{width}.jpg'),type='jpeg',quality=88);checks.append({'width':width,'noFocusableHeaderButtons':True});continue
    order=table.get_by_role('button',name='订单，排序',exact=True);order.focus();order.press('Enter');expect(order).to_be_focused();expect(table.locator('th[aria-sort]')).to_have_attribute('aria-sort','ascending');rows=read();assert [float(r[0]) for r in rows]==sorted(float(r[0]) for r in rows)
    order.press('Space');expect(order).to_be_focused();assert order.evaluate("el=>el.matches(':focus-visible') && parseFloat(getComputedStyle(el).outlineWidth)>=2 && parseFloat(getComputedStyle(el).outlineOffset)<0");expect(table.locator('th[aria-sort]')).to_have_attribute('aria-sort','descending');rows=read();assert [float(r[0]) for r in rows]==sorted((float(r[0]) for r in rows),reverse=True);page.screenshot(path=str(OUT/f'after-sort-{width}.jpg'),type='jpeg',quality=88)
    order.click();expect(table.locator('th[aria-sort]')).to_have_count(0);assert read()==initial
    quantity=table.get_by_role('button',name='数量，排序',exact=True);quantity.click();expect(table.locator('th[aria-sort]')).to_have_attribute('aria-sort','descending');rows=read();assert [float(r[2].replace(',','')) for r in rows]==sorted((float(r[2].replace(',','')) for r in rows),reverse=True);quantity.press('Enter');expect(table.locator('th[aria-sort]')).to_have_count(0);assert read()==initial
    customer=table.get_by_role('button',name='客户地区，排序',exact=True);customer.focus();customer.press('Enter');expect(table.locator('th[aria-sort]')).to_have_attribute('aria-sort','ascending');rows=read();blanks=[r for r in rows if r[1]=='（空白）'];assert blanks,'Fixture must contain actual null customer rows';assert rows[-len(blanks):]==blanks;assert sorted(map(str,rows))==sorted(map(str,initial));customer.press('Space');rows=read();assert rows[-len(blanks):]==[r for r in rows if r[1]=='（空白）'];customer.click();assert read()==initial
    assert table.locator('tfoot').inner_text()==totals
    current=page.request.get(base+report).json()
    for key in ('model','doc','publishedAt'):assert current[key]==original[key],key+' changed'
    assert not writes;assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    checks.append({'width':width,'keyboardEnterSpaceAndPointer':True,'focusRetained':True,'visibleInsetFocusRing':True,'dimensionAscDescReset':True,'existingMeasureDescReset':True,'nullRowsLastBothDirections':len(blanks),'totalsUnchanged':True,'publishedModelDocTimeUnchanged':True,'noWriteRequests':True})
   assert not errors,errors
   result={'stage':STAGE,'status':'passed','synthetic':True,'chromium':browser.version,'checks':checks,'pageErrors':errors,'role':'synthetic editor using published viewer, per-run rekeyed credential','database':'owned synthetic SQLite; actual returned rows, not new database compatibility claim'};(OUT/f'{STAGE}-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n');print(json.dumps(result,ensure_ascii=False));browser.close()
 finally:process.terminate();process.wait(timeout=10)
