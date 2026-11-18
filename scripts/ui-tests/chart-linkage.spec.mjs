import {fixturePassword} from './fixture.mjs';
import {test, expect} from './fixture.mjs';
const visual=(page,id)=>page.locator(`[data-visual="${id}"]`);
const flow=page=>visual(page,'sankey_flow');

// Discover a REAL rendered edge by pixel-supported pointer hover and its exact tooltip.
// No chart.dispatchAction, injected click events, random coordinates or mocked query data.
async function edgePoint(page,label) {
  const canvas=flow(page).locator('.echart canvas').first();
  await canvas.scrollIntoViewIfNeeded();
  await expect(canvas).toBeVisible();
  await expect.poll(async()=>canvas.evaluate(c=>{
    const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let colored=0;for(let i=0;i<data.length;i+=16) if(data[i+3]>100&&Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])>30)colored++;
    return colored;
  }),{timeout:12000}).toBeGreaterThan(50);
  // Candidate points come from colored edge pixels in the canvas interior, not guessed node positions.
  const sample=()=>canvas.evaluate(c=>{
    const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data, points=[];
    for(const fraction of [.5,.6,.4,.75]) for(let j=1;j<20;j++) {
      const x=Math.floor(c.width*fraction),y=Math.floor(c.height*j/20),i=4*(y*c.width+x);
      if(data[i+3]>5&&Math.max(data[i],data[i+1],data[i+2])-Math.min(data[i],data[i+1],data[i+2])>12) points.push([x/c.width,y/c.height]);
    }
    return points;
  });
  let previous='',stable=0,points=[];
  await expect.poll(async()=>{
    points=await sample();
    const signature=JSON.stringify(points);
    stable=points.length>0&&signature===previous ? stable+1 : 0; previous=signature;
    return stable;
  },{timeout:12000,intervals:[100]}).toBeGreaterThanOrEqual(3);
  const box=await canvas.boundingBox();
  for(const [fx,fy] of points) {
    const point={x:box.x+box.width*fx,y:box.y+box.height*fy};
    await page.mouse.move(point.x,point.y);
    try {
      await expect(page.getByText(label,{exact:true}).last()).toBeVisible({timeout:180});
      return point;
    } catch { /* Bounded hover probe of an actual colored segment; try the next visible segment. */ }
  }
  throw new Error(`No rendered edge with tooltip ${label} among ${points.length} colored candidates`);
}

async function rightStagePainted(page) {
  const canvas=flow(page).locator('.echart canvas').first();
  await expect.poll(async()=>canvas.evaluate(c=>{
    const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let count=0;
    for(let y=20;y<c.height-20;y+=4) for(let x=Math.floor(c.width*.93);x<c.width-4;x+=2) {
      const i=4*(y*c.width+x);
      if(d[i+3]>15 && Math.max(d[i],d[i+1],d[i+2])-Math.min(d[i],d[i+1],d[i+2])>25) count++;
    }
    return count;
  }),{timeout:12000,intervals:[100]}).toBeGreaterThan(40);
}

test.describe('actual chart pointer linkage',()=>{
  test.use({seedMode:'--sankey'});
  test('rendered Sankey edge pointer filters real linked card and clears correctly',async({auditedPage:page,app},info)=>{
    await page.goto(app+'/view/r_manufacturing_review?page=sankey_review');
    await page.getByRole('textbox',{name:'用户名',exact:true}).fill('manufacturing_viewer');
    await page.getByLabel('密码',{exact:true}).fill(fixturePassword(app,'manufacturing_viewer'));
    await page.getByRole('button',{name:'登录',exact:true}).click();
    const summary=visual(page,'sankey_selected');
    await expect(summary.getByText('69',{exact:true})).toBeVisible();
    if(page.viewportSize().width<760) {
      await expect(page.getByRole('button',{name:'手机单列阅读',exact:true})).toBeDisabled();
      // Existing product does not support Sankey in single-column mode; test actual fit-width canvas.
    }
    const query=await page.request.post(app+'/api/query',{data:{reportId:'r_manufacturing_review',pageId:'sankey_review',visualId:'sankey_flow',mode:'published',extra:[]}});
    expect(query.status()).toBe(200);
    const rows=(await query.json()).main.rows;
    expect(rows).toHaveLength(7);
    expect(rows).toEqual(expect.arrayContaining([['A','A',15],['A','B',20],['B','A',30],['B','C',0],['C','C',-4],['D','D',null],[null,'A',8]]));
    await expect(flow(page).getByRole('status').filter({hasText:'4'})).toBeVisible();
    const initialUrl=page.url();
    const first=await edgePoint(page,'A → B');
    await page.screenshot({path:info.outputPath('chart-initial.png'),animations:'disabled',fullPage:true});
    await page.mouse.click(first.x,first.y);
    await expect(summary.getByText('20',{exact:true})).toBeVisible();
    const chips=page.getByRole('region',{name:'当前生效的筛选'}).getByRole('listitem');
    await expect(chips).toHaveCount(2);
    await expect(page.getByRole('button',{name:'去掉「source 是 A」',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'去掉「target 是 B」',exact:true})).toBeVisible();
    await rightStagePainted(page);
    await page.screenshot({path:info.outputPath('chart-edge-ab.png'),animations:'disabled',fullPage:true});
    const second=await edgePoint(page,'A → A');
    await page.keyboard.down('Control');
    try {await page.mouse.click(second.x,second.y);} finally {await page.keyboard.up('Control');}
    await expect(summary.getByText('15',{exact:true})).toBeVisible();
    await expect(chips).toHaveCount(2);
    await rightStagePainted(page);
    await page.screenshot({path:info.outputPath('chart-edge-aa.png'),animations:'disabled',fullPage:true});
    await page.getByRole('button',{name:'清除全部',exact:true}).click();
    await expect(summary.getByText('69',{exact:true})).toBeVisible();
    await expect(chips).toHaveCount(0);
    await expect(page).toHaveURL(initialUrl);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await rightStagePainted(page);
    await page.screenshot({path:info.outputPath('chart-cleared.png'),animations:'disabled',fullPage:true});
    await info.attach('chart-pointer-result',{body:JSON.stringify({synthetic:true,interaction:'real mouse hover-confirmed edge; Control+click replaces two endpoint filter context',weightSums:[69,20,15,69],edgeLabels:['A → B','A → A'],queryRows:rows,omittedInvalidEdges:4,unchangedUrl:true}),contentType:'application/json'});
  });
});
