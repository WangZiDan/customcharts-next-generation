type ConnectionResult = { ok: boolean; text: string } | null;

/** A test belongs to the form revision that started it, not the next edit. */
export function createConnectionTester(
  setTesting: (testing: boolean) => void,
  setResult: (result: ConnectionResult) => void,
) {
  let generation = 0;
  return {
    invalidate() { generation += 1; },
    reset() {
      generation += 1;
      setTesting(false);
      setResult(null);
    },
    async test(probe: () => Promise<{ version: string }>) {
      const request = ++generation;
      setTesting(true);
      setResult(null);
      try {
        const result = await probe();
        if (request === generation) setResult({ ok: true, text: `连接成功：${result.version}` });
      } catch (error) {
        if (request === generation) setResult({
          ok: false,
          text: error instanceof Error ? error.message : "连接失败，请重试",
        });
      } finally {
        if (request === generation) setTesting(false);
      }
    },
  };
}
