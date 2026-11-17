import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { waitForExportReady } from '../../web/src/export/readiness.ts';

function clock() {
  let time = 0;
  return { now: () => time, sleep: async (ms: number) => { time += ms; } };
}

describe('导出完整性等待', () => {
  it('未就绪或一直加载必须报超时，不静默生成半页', async () => {
    const time = clock();
    await assert.rejects(waitForExportReady(() => ({ ready: false }), { ...time, timeoutMs: 500 }), /加载超时/);
  });
  it('任何查询、渲染或资源错误立即终止', async () => {
    const time = clock();
    await assert.rejects(waitForExportReady(() => ({ ready: true, error: '图表查询失败' }), time), /图表查询失败/);
    assert.equal(time.now(), 0);
  });
  it('允许正常完成的空数据，但等待稳定窗口', async () => {
    const time = clock();
    await waitForExportReady(() => ({ ready: true }), { ...time, quietMs: 300 });
    assert.equal(time.now(), 300);
  });
  it('稳定期间再次加载会重新计时', async () => {
    const time = clock();
    await waitForExportReady(() => ({ ready: time.now() !== 200 }), { ...time, quietMs: 300 });
    assert.equal(time.now(), 600);
  });
  it('先等待取数，然后等待动画稳定，期间发现错误仍终止', async () => {
    const time = clock();
    await assert.rejects(waitForExportReady(() => ({ ready: time.now() >= 200, error: time.now() >= 400 ? '加载失败' : undefined }), { ...time, quietMs: 300 }), /加载失败/);
    assert.equal(time.now(), 400);
  });
});
