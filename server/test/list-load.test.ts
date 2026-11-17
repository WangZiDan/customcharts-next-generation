import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createListLoader, type ListLoadState } from '../../web/src/list-load.ts';

function setup() {
  const states: ListLoadState<string>[] = [];
  const loader = createListLoader<string>((state) => states.push(state));
  return { loader, states, current: () => states.at(-1)! };
}
function pending<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

describe('列表加载恢复', () => {
  it('首次失败终止加载，不把失败当成空列表；重试成功清除错误', async () => {
    const { loader, current } = setup();
    await loader.load(async () => { throw new Error('连接失败'); });
    assert.deepEqual(current(), { data: null, loading: false, error: '连接失败' });
    assert.deepEqual(await loader.load(async () => []), []);
    assert.deepEqual(current(), { data: [], loading: false, error: '' });
  });
  it('刷新失败保留最后成功数据，重试期间保留错误及数据', async () => {
    const { loader, current } = setup();
    await loader.load(async () => ['old']);
    await loader.load(async () => { throw new Error('刷新失败'); });
    assert.deepEqual(current(), { data: ['old'], loading: false, error: '刷新失败' });
    const request = pending<string[]>();
    const done = loader.load(() => request.promise);
    assert.deepEqual(current(), { data: ['old'], loading: true, error: '刷新失败' });
    request.resolve(['new']);
    await done;
    assert.deepEqual(current(), { data: ['new'], loading: false, error: '' });
  });
  it('旧请求后返回成功或失败都不能覆盖更新请求', async () => {
    for (const fails of [false, true]) {
      const { loader, current } = setup();
      const older = pending<string[]>();
      const done = loader.load(() => older.promise);
      await loader.load(async () => ['latest']);
      if (fails) older.reject(new Error('旧错误'));
      else older.resolve(['old']);
      assert.equal(await done, undefined);
      assert.deepEqual(current(), { data: ['latest'], loading: false, error: '' });
    }
  });
  it('卸载后完成不回写，重新加载仍然可用', async () => {
    const { loader, states, current } = setup();
    const older = pending<string[]>();
    const done = loader.load(() => older.promise);
    loader.invalidate();
    const count = states.length;
    older.resolve(['discarded']);
    assert.equal(await done, undefined);
    assert.equal(states.length, count);
    await loader.load(async () => ['remounted']);
    assert.deepEqual(current().data, ['remounted']);
  });
  it('未知错误也有可重试的提示', async () => {
    const { loader, current } = setup();
    await loader.load(async () => { throw null; });
    assert.equal(current().loading, false);
    assert.equal(current().error, '加载失败，请重试');
  });
});
