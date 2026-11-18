"""Opt-in UI foundation browser checks; synthetic SQLite only, no production configuration."""
import os,sys,tempfile,subprocess,time,json,socket
from pathlib import Path
from urllib.request import ProxyHandler,build_opener
from playwright.sync_api import sync_playwright,expect
root=Path(os.environ.get('CC_UI_SOURCE_ROOT', Path(__file__).resolve().parents[1])).resolve(); stage=sys.argv[1] if len(sys.argv)>1 else 'after'
assert stage in ('before', 'after')
out=Path(os.environ.get('CC_UI_EVIDENCE_DIR', str(root/'docs/screenshots/2026-11-17/ui-foundation')));out.mkdir(parents=True,exist_ok=True)
env={k:v for k,v in os.environ.items() if not k.startswith(('CC_','CUSTOMCHARTS_TEST_'))}
with tempfile.TemporaryDirectory(prefix='ui-foundation-') as f:
 subprocess.run(['node','--disable-warning=ExperimentalWarning','scripts/seed-manufacturing-review.ts',f],cwd=root,env=env,check=True,stdout=subprocess.DEVNULL)
 with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
 env.update(CC_HOST='127.0.0.1',CC_PORT=str(port),CC_DATA_DIR=f+'/data',CC_EXTERNAL_SQLITE_DIR=f+'/external',CC_LOG_LEVEL='silent',CC_SESSION_COOKIE_NAME='cc_session_uifoundation')
 p=subprocess.Popen(['node','--disable-warning=ExperimentalWarning','server/src/index.ts'],cwd=root,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
 try:
  base=f'http://127.0.0.1:{port}'
  opener=build_opener(ProxyHandler({}))
  for _ in range(100):
   if p.poll() is not None: raise RuntimeError(f'Synthetic server exited {p.returncode}: {p.stderr.read().decode()[-2000:]}')
   try:
    with opener.open(base+'/api/health/ready',timeout=1) as response:
     if json.load(response)['status']=='ready':break
   except (OSError,ValueError):time.sleep(.1)
  else: raise RuntimeError('Synthetic server did not become ready')
  with sync_playwright() as pw:
   b=pw.chromium.launch(executable_path=os.environ.get('CC_BROWSER_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox']);page=b.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.goto(base+'/');page.locator('input[name=username]').fill('manufacturing_admin');page.locator('input[name=password]').fill(json.loads((Path(f)/'fixture-credentials.json').read_text())['manufacturing_admin']);page.get_by_role('button',name='登录',exact=True).click();expect(page.locator('.next-shell')).to_be_visible()
   for width in [1440,1366,375]:
    page.set_viewport_size({'width':width,'height':900});page.goto(base+'/');expect(page.locator('.next-explore-card').first).to_be_visible();page.screenshot(path=str(out/f'{stage}-{width}.png'))
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),f'overflow {width}'
   if stage=='after':
    page.set_viewport_size({'width':1440,'height':900});page.goto(base+'/');expect(page.locator('.next-explore-card').first).to_be_visible();page.keyboard.press('Tab');expect(page.get_by_role('link',name='跳到工作区')).to_be_focused();page.keyboard.press('Enter');expect(page.locator('#workspace-content')).to_be_focused()
    page.keyboard.press('Control+k');search=page.get_by_role('textbox',name='全局搜索已发布看板');expect(search).to_be_focused();search.press('ArrowDown');expect(page.locator('#global-search-results a').first).to_be_focused();page.keyboard.press('Home');expect(search).to_be_focused();search.press('ArrowUp');expect(page.locator('#global-search-results a').last).to_be_focused();page.keyboard.press('Escape');expect(search).to_be_focused();expect(page.locator('#global-search-results')).to_have_count(0)
    theme=page.get_by_label('界面外观（不改变看板主题）',exact=True);theme.select_option('dark');expect(page.locator('html')).to_have_attribute('data-workspace-theme','dark');page.screenshot(path=str(out/'dark-1440.png'));theme.select_option('light');expect(page.locator('html')).to_have_attribute('data-workspace-theme','light')
    page.emulate_media(reduced_motion='reduce');assert page.locator('.next-primary-nav a').first.evaluate("el=>getComputedStyle(el).transitionProperty==='none'")
    page.get_by_label('显示密度',exact=True).select_option('comfortable');page.screenshot(path=str(out/'comfortable-1440.png'));page.get_by_label('显示密度',exact=True).select_option('compact');page.keyboard.press('Escape');page.get_by_role('button',name='收起主导航',exact=True).focus();page.screenshot(path=str(out/'keyboard-1440.png'))
   assert not errors,errors
   print(json.dumps({'stage':stage,'widths':[1440,1366,375],'pageErrors':errors,'chromium':b.version,'keyboard':stage=='after'}));b.close()
 finally:p.terminate();p.wait(timeout=10)
