import {fixturePassword} from './fixture.mjs';
import {test,expect} from './fixture.mjs';
async function saved(page){await expect(page.locator('.save-state')).toHaveText('已保存');}
test('explicit missing metric recovery preserves item settings, draft and publication boundaries',async({auditedPage:page,app},info)=>{
 await page.goto(app+'/workspace?section=catalog');
 await page.locator('input[name=username]').fill('manufacturing_admin');await page.locator('input[name=password]').fill(fixturePassword(app,'manufacturing_admin'));await page.getByRole('button',{name:'登录',exact:true}).click();
 await expect(page.getByRole('heading',{name:'数据图谱',exact:true})).toBeVisible();
 const url=app+'/api/reports/r_manufacturing_review';const read=async()=>(await page.request.get(url)).json();
 const initial=await read(), published=await(await page.request.get(url+'/published')).json();
 const referenceResponse=await page.request.post(app+'/api/query',{data:{reportId:'r_manufacturing_review',mode:'published',pageId:'sales',visualId:'sales_amount'}});expect(referenceResponse.ok()).toBe(true);
 const referenceRows=(await referenceResponse.json()).main.rows;expect(referenceRows).toHaveLength(1);expect(typeof referenceRows[0][0]).toBe('number');expect(referenceRows[0][0]).toBeGreaterThan(0);
 const chart=doc=>doc.pages.flatMap(p=>p.visuals).find(v=>v.id==='sales_amount');
 const orphan=chart(initial.doc).wells.values[0];orphan.measureId='synthetic_removed_metric';orphan.label='待恢复销售金额';orphan.format={prefix:'¥',decimals:0};
 const seed=await page.request.put(url,{data:{revision:initial.revision,doc:initial.doc}});expect(seed.ok()).toBe(true);
 await page.goto(app+'/edit/r_manufacturing_review');await expect(page.getByLabel('看板名称')).toBeVisible();await saved(page);
 // Existing editor metadata normalization may autosave on initial load; settle before no-write checks.
 let previous='';let same=0;
 await expect.poll(async()=>{const current=JSON.stringify(await read());same=current===previous?same+1:0;previous=current;return same;},{intervals:[300],timeout:15000}).toBeGreaterThanOrEqual(5);
 const baseline=await read();
 await page.locator('[data-visual="sales_amount"]').click();
 await page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'构建',exact:true}).click();
 const trigger=page.getByRole('button',{name:'待恢复销售金额，指标绑定失效，选择替换',exact:true});
 await trigger.click();
 const select=page.getByLabel('替换为现有指标',{exact:true});await expect(select).toBeVisible();
 await expect(page.getByRole('button',{name:'应用指标替换',exact:true})).toBeDisabled();
 await select.selectOption('sales_yuan');
 // Waiting longer than the ordinary autosave debounce proves choosing alone did not save.
 await page.waitForTimeout(1200);expect(await read()).toEqual(baseline);
 await page.screenshot({path:info.outputPath('replacement-pending.png'),animations:'disabled'});
 const previewResponse=page.waitForResponse(r=>r.status()===200&&r.url().endsWith('/api/query')&&r.request().postDataJSON()?.visualId==='sales_amount'&&r.request().postDataJSON()?.visual?.wells?.values?.[0]?.measureId==='sales_yuan');
 await page.getByRole('button',{name:'应用指标替换',exact:true}).click();await saved(page);
 const previewRows=(await(await previewResponse).json()).main.rows;expect(previewRows).toEqual(referenceRows);
 await expect.poll(async()=>chart((await read()).doc).wells.values[0].measureId).toBe('sales_yuan');
 const repaired=await read(), expected=structuredClone(chart(baseline.doc));expected.wells.values[0].measureId='sales_yuan';
 expect(chart(repaired.doc)).toEqual(expected);expect(repaired.model).toEqual(baseline.model);
 expect(await(await page.request.get(url+'/published')).json()).toEqual(published);
 await page.keyboard.press('Escape');
 await expect(page.locator('[data-visual="sales_amount"]')).toContainText('¥');
 await page.screenshot({path:info.outputPath('recovered-preview.png'),animations:'disabled'});
 await page.getByRole('button',{name:'撤销（Ctrl+Z）',exact:true}).click();await saved(page);
 await expect.poll(async()=>chart((await read()).doc).wells.values[0].measureId).toBe('synthetic_removed_metric');
 await page.getByRole('button',{name:'重做（Ctrl+Y）',exact:true}).click();await saved(page);
 await expect.poll(async()=>chart((await read()).doc).wells.values[0].measureId).toBe('sales_yuan');
 await page.reload();await expect(page.getByLabel('看板名称')).toBeVisible();await saved(page);
 expect(chart((await read()).doc)).toEqual(expected);expect(await(await page.request.get(url+'/published')).json()).toEqual(published);
 await page.screenshot({path:info.outputPath('reloaded-recovery.png'),animations:'disabled'});
 // A separate synthetic draft state with no selectable metric offers guidance, not a broken action.
 const noOptions=await read();const emptyModel={...noOptions.model,measures:[]};
 expect((await page.request.put(url,{data:{revision:noOptions.revision,model:emptyModel}})).ok()).toBe(true);
 await page.reload();await expect(page.getByLabel('看板名称')).toBeVisible();await saved(page);
 await page.locator('[data-visual="sales_amount"]').click();
 await page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'构建',exact:true}).click();
 await trigger.click();await expect(page.getByText('当前没有可替换的指标。请先在模型中配置有效指标，或移除此绑定。',{exact:true})).toBeVisible();
 await expect(select).toHaveCount(0);await expect(page.getByRole('button',{name:'应用指标替换',exact:true})).toHaveCount(0);
 expect((await read()).model).toEqual(emptyModel);expect(await(await page.request.get(url+'/published')).json()).toEqual(published);
 await page.screenshot({path:info.outputPath('no-replacement-available.png'),animations:'disabled'});
 await info.attach('recovery-proof',{body:JSON.stringify({synthetic:true,noSaveOnSelect:true,onlyChartMeasureIdChanged:true,modelUnchanged:true,publishedUnchanged:true,undoRedoPersisted:true,noOptionGuidance:true,actualPreviewRows:previewRows,referencePublishedRows:referenceRows}),contentType:'application/json'});
});
