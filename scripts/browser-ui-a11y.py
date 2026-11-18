"""Targeted native Chromium checks for three audited UI findings; synthetic SQLite only."""
import os,tempfile,subprocess,time,json,socket
from pathlib import Path
from urllib.request import build_opener, ProxyHandler
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
out=Path(os.environ.get('CC_A11Y_EVIDENCE', str(ROOT/'docs/screenshots/2026-11-17/ui-a11y')));out.mkdir(parents=True,exist_ok=True)
env={k:v for k,v in os.environ.items() if not k.startswith(('CC_','CUSTOMCHARTS_TEST_'))}
checks=[]
with tempfile.TemporaryDirectory(prefix='ui-a11y-') as fixture:
 subprocess.run(['node','--disable-warning=ExperimentalWarning','scripts/seed-manufacturing-review.ts',fixture],cwd=ROOT,env=env,check=True,stdout=subprocess.DEVNULL)
 with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
 env.update(CC_HOST='127.0.0.1',CC_PORT=str(port),CC_DATA_DIR=fixture+'/data',CC_EXTERNAL_SQLITE_DIR=fixture+'/external',CC_LOG_LEVEL='silent',CC_SESSION_COOKIE_NAME='cc_session_uia11y')
 process=subprocess.Popen(['node','--disable-warning=ExperimentalWarning','server/src/index.ts'],cwd=ROOT,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
 try:
  base=f'http://127.0.0.1:{port}'
  opener=build_opener(ProxyHandler({}))
  for _ in range(100):
   if process.poll() is not None:raise RuntimeError('Owned fixture exited before readiness: '+process.stderr.read().decode())
   try:
    if json.load(opener.open(base+'/api/health/ready',timeout=1))['status']=='ready':break
   except Exception:time.sleep(.1)
  else:raise RuntimeError('Owned fixture readiness timeout')
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=os.environ.get('CC_BROWSER_CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
   page=browser.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda error:errors.append(str(error)))
   page.goto(base+'/');page.locator('input[name=username]').fill('manufacturing_admin');page.locator('input[name=password]').fill(json.loads((Path(fixture)/'fixture-credentials.json').read_text())['manufacturing_admin']);page.get_by_role('button',name='登录',exact=True).click();expect(page.locator('.next-shell')).to_be_visible()
   report='/api/reports/r_manufacturing_review';before=page.request.get(base+report).json()
   search=page.get_by_role('textbox',name='全局搜索已发布看板');search.focus();expect(search).not_to_have_attribute('aria-expanded');expect(search).to_have_attribute('aria-describedby','global-search-help')
   toggle=page.get_by_role('button',name='收起搜索结果',exact=True);expect(toggle).to_have_attribute('aria-expanded','true');toggle.click();expect(page.get_by_role('button',name='显示搜索结果',exact=True)).to_have_attribute('aria-expanded','false')
   page.get_by_role('button',name='显示搜索结果',exact=True).click();search.focus();search.press('ArrowDown');expect(page.locator('#global-search-results a').first).to_be_focused();page.keyboard.press('Escape');expect(search).to_be_focused();checks.append('native search instructions, button disclosure, arrow/Escape behavior')
   for theme in ['light','dark']:
    page.set_viewport_size({'width':1440,'height':900});page.get_by_label('界面外观（不改变看板主题）',exact=True).select_option(theme)
    for width in [1440,1366,375]:
     page.set_viewport_size({'width':width,'height':900});page.goto(base+'/view/r_manufacturing_review');expect(page.locator('.reader-navigation-toggle')).to_be_visible();expect(page.locator('.grid-wrap').first).to_be_visible()
     expect(page.locator('.grid-table tbody tr').first).to_be_visible()
     page.wait_for_function('Array.from(document.querySelectorAll(".grid-wrap")).every(e=>{const over=e.clientWidth>0&&e.clientHeight>0&&(e.scrollWidth>e.clientWidth||e.scrollHeight>e.clientHeight);return over?e.tabIndex===0&&e.getAttribute("role")==="region":!e.hasAttribute("tabindex")})')
     assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),f'root overflow {width}'
     stats=page.locator('.grid-wrap').evaluate_all('nodes=>nodes.map(e=>({overflow:e.clientWidth>0&&e.clientHeight>0&&(e.scrollWidth>e.clientWidth||e.scrollHeight>e.clientHeight),tab:e.getAttribute("tabindex"),role:e.getAttribute("role"),label:e.getAttribute("aria-label")}))')
     for stat in stats:
      if stat['overflow']:assert stat['tab']=='0' and stat['role']=='region' and stat['label'],stat
      else:assert stat['tab'] is None and stat['role'] is None,stat
     ratio=page.locator('.reader-navigation-toggle').evaluate('''e=>{const s=getComputedStyle(e),l=c=>{const a=c.match(/[\\d.]+/g).slice(0,3).map(Number).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return a[0]*.2126+a[1]*.7152+a[2]*.0722};const a=l(s.color),b=l(s.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)}''')
     assert ratio>=4.5,ratio
     scrollable=page.locator('.grid-wrap[tabindex="0"]').first
     if scrollable.count():
      scrollable.focus();expect(scrollable).to_be_focused();dims=scrollable.evaluate('e=>({top:e.scrollTop,h:e.scrollHeight,ch:e.clientHeight})')
      if dims['h']>dims['ch']:
       page.keyboard.press('ArrowDown');page.wait_for_function('document.activeElement.scrollTop>0')
     page.screenshot(path=str(out/f'{theme}-{width}.png'))
     checks.append({'theme':theme,'width':width,'contrast':round(ratio,3),'grids':stats})
   after=page.request.get(base+report).json();assert before['doc']==after['doc'];assert before['revision']==after['revision'];assert before==after,'Report response metadata changed during read-only checks';assert not errors,errors
   result={'status':'passed','checks':checks,'pageErrors':errors,'chromium':browser.version,'synthetic':True,'unchangedReportResponse':True,'revision':after['revision'],'scope':'three targeted findings, not an axe or WCAG compliance certification'}
   (out/'targeted-results.json').write_text(json.dumps(result,ensure_ascii=False,indent=2));print(json.dumps(result,ensure_ascii=False));browser.close()
 finally:process.terminate();process.wait(timeout=10)
