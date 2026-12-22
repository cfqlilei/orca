import { PluginHostCallError } from '../workers/host-api/plugin-host-call-scope'
import type { PluginGitHostRelay } from '../workers/host-api/plugin-host-git-bindings'
import type { RuntimeRpcResponse } from '../../../shared/remote-runtime/rpc/runtime-rpc-envelope'

/** A git read of a paired server: connect and handshake only; a slow host still fails in 15s. */
export const PLUGIN_GIT_HOST_RELAY_TIMEOUT_MS = 15_000
/**
 * 读请求发出后的回复预算：大仓库的 history / status 冷启动可超过 15 秒。
 * 必须小于插件面板请求上限 120000ms（插件 host/api.mjs 的 REQUEST_TIMEOUT_MS）。
 */
export const PLUGIN_GIT_HOST_RELAY_RESPONSE_TIMEOUT_MS = 60_000
/** A git write of a paired server: a fetch or pull may transfer a repository's worth of objects. */
export const PLUGIN_GIT_HOST_RELAY_WRITE_TIMEOUT_MS = 120_000

/** The methods that change the repository; they wait as long as a write, not as a read. */
export const PLUGIN_GIT_WRITE_METHODS: ReadonlySet<string> = new Set([
  'git.fetch',
  'git.pull',
  'git.createBranch',
  'git.switchBranch',
  // The plugin file writes reach the runtime by its bulk names (DP-20261208-01 REQ-007): a stage or
  // discard of a large tree pays a write's worth of index work, not a read's.
  'git.bulkStage',
  'git.bulkUnstage',
  'git.bulkDiscard'
])

export type PluginGitHostRelayDeps = {
  userDataPath: string
  /**
   * The raw worktree id a paired server knows a row by, from the rows the desktop already read;
   * null when none names this instance yet, which the route refuses rather than guesses.
   */
  resolvePairedWorktreeId(environmentId: string, instanceId: string): string | null
  /** `callRuntimeEnvironment`, injectable so a test can answer without a server. */
  callRuntimeEnvironment: (
    userDataPath: string,
    environmentId: string,
    method: string,
    params: unknown,
    timeoutMs: number,
    expectedPairingRevision: undefined,
    envelope: undefined,
    options: { signal?: AbortSignal; responseTimeoutMs?: number }
  ) => Promise<RuntimeRpcResponse<unknown>>
}

/**
 * The real paired-server half of the read-only git route (plan DP-20261129-09 §6.3).
 *
 * A call runs the same runtime method on the server that owns the workspace and stops there: a
 * server this desktop cannot reach is refused, and nothing here ever runs git on this machine in
 * its place.
 */
export function createPluginGitHostRelay(deps: PluginGitHostRelayDeps): PluginGitHostRelay {
  return {
    resolvePairedWorktreeId: (environmentId, instanceId) =>
      deps.resolvePairedWorktreeId(environmentId, instanceId),
    async callRuntimeEnvironment(environmentId, method, params, signal) {
      const write = PLUGIN_GIT_WRITE_METHODS.has(method)
      const response = await deps.callRuntimeEnvironment(
        deps.userDataPath,
        environmentId,
        method,
        params,
        write ? PLUGIN_GIT_HOST_RELAY_WRITE_TIMEOUT_MS : PLUGIN_GIT_HOST_RELAY_TIMEOUT_MS,
        undefined,
        undefined,
        {
          ...(signal ? { signal } : {}),
          // 写方法用 120s 总预算，不需要单独回复预算；读方法拆出 60s 回复等待。
          ...(write ? {} : { responseTimeoutMs: PLUGIN_GIT_HOST_RELAY_RESPONSE_TIMEOUT_MS })
        }
      )
      if (!response.ok) {
        // 缺少扫描方法说明服务可达，但当前服务包不支持仓库发现。
        if (method === 'worktree.scanGitRepos' && response.error.code === 'method_not_found') {
          throw new PluginHostCallError(
            'action_failed',
            '远端 Orca 服务缺少 Git 仓库扫描方法 worktree.scanGitRepos'
          )
        }
        throw new PluginHostCallError('unavailable', response.error.message)
      }
      return response.result
    }
  }
}
