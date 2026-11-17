export interface ExportReadiness {
  ready: boolean;
  error?: string;
}

/** A settled page can legitimately contain no rows; loading/errors are not empty data. */
export async function waitForExportReady(
  inspect: () => ExportReadiness,
  options: {
    timeoutMs?: number;
    quietMs?: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): Promise<void> {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const started = now();
  let readySince: number | null = null;
  while (now() - started < (options.timeoutMs ?? 45_000)) {
    const state = inspect();
    if (state.error) throw new Error(state.error);
    if (!state.ready) readySince = null;
    else {
      readySince ??= now();
      if (now() - readySince >= (options.quietMs ?? 650)) return;
    }
    await sleep(100);
  }
  throw new Error('页面数据或资源加载超时，未生成导出文件。请等待页面加载完成后重试');
}
