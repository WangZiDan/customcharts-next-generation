import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseWorkspaceTheme, resolveWorkspaceTheme } from '../../web/src/workspace/theme.ts';

describe('workspace theme preference (independent of report themes)', () => {
  it('accepts explicit preferences and defaults invalid or absent storage to system', () => {
    assert.equal(parseWorkspaceTheme('light'), 'light');
    assert.equal(parseWorkspaceTheme('dark'), 'dark');
    for (const value of [null, '', 'system', 'unexpected', '{}']) assert.equal(parseWorkspaceTheme(value), 'system');
  });
  it('only follows OS appearance when system is selected', () => {
    assert.equal(resolveWorkspaceTheme('system', false), 'light');
    assert.equal(resolveWorkspaceTheme('system', true), 'dark');
    assert.equal(resolveWorkspaceTheme('light', true), 'light');
    assert.equal(resolveWorkspaceTheme('dark', false), 'dark');
  });
});
