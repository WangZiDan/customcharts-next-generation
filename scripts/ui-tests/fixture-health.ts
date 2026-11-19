import type { ChildProcess } from 'node:child_process';
import { get } from 'node:http';
import { constants } from 'node:os';

type Endpoint = 'live' | 'ready';
type ErrorCategory = 'connection-refused' | 'connection-closed' | 'timeout' | 'unreachable' | 'permission-denied' | 'not-found' | 'aborted' | 'other-error';
type Result = number | ErrorCategory;
type Probe = (port: number, endpoint: Endpoint, signal: AbortSignal) => Promise<Result>;
type Phase = 'build' | 'seed' | 'reserve-port' | 'credentials' | 'spawn' | 'readiness';

// Diagnostic values are deliberately finite. Error messages, stacks, URLs,
// headers, response bodies, commands and the child's stderr/env are not input.
function category(error: unknown): ErrorCategory {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  switch (code) {
    case 'ECONNREFUSED': return 'connection-refused';
    case 'EPIPE': case 'ECONNRESET': return 'connection-closed';
    case 'ETIMEDOUT': return 'timeout';
    case 'ENETUNREACH': case 'EHOSTUNREACH': return 'unreachable';
    case 'EACCES': case 'EPERM': return 'permission-denied';
    case 'ENOENT': return 'not-found';
    case 'ABORT_ERR': return 'aborted';
    default: return 'other-error';
  }
}

const probeLoopback: Probe = (port, endpoint, signal) => new Promise(resolve => {
  const request = get({host:'127.0.0.1', port, path:`/api/health/${endpoint}`, signal}, response => {
    response.resume();
    const status = response.statusCode;
    resolve(status && status >= 100 && status <= 599 ? status : 'other-error');
  });
  request.on('error', error => resolve(category(error)));
  request.setTimeout(1000, () => { resolve('timeout'); request.destroy(); });
});

export function fixtureStartup(probe: Probe = probeLoopback) {
  const controller = new AbortController();
  let child: ChildProcess | undefined, spawned = false, error: ErrorCategory | undefined;
  let ready: Result | 'not-probed' = 'not-probed', live: Result | 'not-probed' | 'pending' = 'not-probed';
  let livePending = false;
  function childState() {
    if (!child) return 'not-started';
    if (error) return `${spawned ? 'process-error' : 'spawn-error'}:${error}`;
    if (child.signalCode) return 'signal:' + (Object.hasOwn(constants.signals, child.signalCode) ? child.signalCode : 'other');
    if (child.exitCode !== null) return 'exit:' + (Number.isSafeInteger(child.exitCode) ? child.exitCode : 'unknown');
    return spawned ? 'running' : 'spawning';
  }
  return {
    observe(childProcess: ChildProcess) {
      child = childProcess;
      child.once('spawn', () => { spawned = true; });
      child.once('error', reason => { error = category(reason); });
    },
    async sample(port: number) {
      if (error || (child && (child.exitCode !== null || child.signalCode))) throw new Error('Fixture process stopped');
      ready = await probe(port, 'ready', controller.signal);
      // Liveness is diagnostic only. Start it after a failed readiness sample;
      // never await it, extend the poll budget, or allow it to satisfy readiness.
      if (ready !== 200 && !livePending && !controller.signal.aborted) {
        livePending = true;
        if (live === 'not-probed') live = 'pending';
        void probe(port, 'live', controller.signal).then(result => { live = result; }, e => { live = category(e); })
          .finally(() => { livePending = false; });
      }
      return typeof ready === 'number' ? ready : 0;
    },
    failure(phase: Phase, built: boolean, cause: unknown) {
      const summary = `stage=${phase}; built-entry=${built ? 'yes' : 'no'}; child=${childState()}; live=${live}; ready=${ready}`;
      // Preserve the useful numeric seed exit without repeating a command, path or stderr.
      const seedExit = phase === 'seed' && cause && typeof cause === 'object' && 'code' in cause && cause.code === 'FIXTURE_SEED_EXIT';
      const reason = seedExit ? 'seed-exit:' + ('exitCode' in cause && Number.isSafeInteger(cause.exitCode) ? cause.exitCode : 'unknown') : category(cause);
      return new Error(`Owned UI fixture startup failed: ${summary}; error=${reason}.${built ? '' : ' Run npm run build first.'}`);
    },
    close() { controller.abort(); },
  };
}
