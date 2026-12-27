import { PluginHostCallError } from './plugin-host-call-scope'
import { isWorkspaceRelativeRepo } from '../../../../shared/plugins/workers/plugin-host-api-workspace-methods'
import { GIT_REPO_SCOPED_WRITES_RUNTIME_CAPABILITY } from '../../../../shared/source-control/runtime/source-control-runtime-capabilities'

// Why shared: the `editor.openDiff` params schema runs the same check before any handler; one
// implementation keeps the router and the schema from drifting apart.
export { isWorkspaceRelativeRepo }

/**
 * Where one plugin `git.*` call runs (plan DP-20261129-09 §6.1 "single route").
 *
 * One entry for every host type: the workspace id says who owns the workspace, and this module
 * turns that into exactly one runtime method call — in this process for a local workspace, or
 * forwarded to the paired server for a `runtime:` one. A host this Orca cannot reach is refused;
 * nothing ever falls back to this machine.
 */

/** A workspace id this module understands: what `workspace.readContext` and `workspace.list` give. */
export type PluginWorkspaceAddress =
  | { kind: 'local'; selector: string }
  | { kind: 'runtime'; environmentId: string; selector: string }

export type PluginGitHostDeps = {
  /** A runtime method in this process (`pluginHostRpc`). */
  callLocal(method: string, params: unknown, signal?: AbortSignal): Promise<unknown>
  /**
   * The raw worktree id a paired server knows a workspace by. Its rows carry the instance id the
   * client-side identity was built from; the server's own identity names it `local`, so the
   * client identity is never forwarded as-is.
   */
  resolvePairedWorktreeId?(environmentId: string, instanceId: string): string | null
  /** A runtime method on a paired server (`callRuntimeEnvironment`). */
  callRuntimeEnvironment?(
    environmentId: string,
    method: string,
    params: unknown,
    signal?: AbortSignal
  ): Promise<unknown>
}

/** The identity key parts: `wt2:<encoded executionHostId>:<encoded instanceId>`. */
export function parseWorktreeIdentityKey(
  key: string
): { executionHostId: string; instanceId: string } | null {
  const parts = key.split(':')
  if (parts.length !== 3 || parts[0] !== 'wt2' || !parts[1] || !parts[2]) {
    return null
  }
  try {
    return {
      executionHostId: decodeURIComponent(parts[1]),
      instanceId: decodeURIComponent(parts[2])
    }
  } catch {
    return null
  }
}

/**
 * The host and selector one workspace id names.
 *
 * @throws PluginHostCallError `unavailable` when the workspace belongs to a host this Orca cannot
 *   read (an SSH target, a paired server without the instance id that addresses its rows), and
 *   `action_failed` for a folder workspace, which has no Git repository.
 */
export function resolveWorkspaceAddress(
  deps: PluginGitHostDeps,
  workspaceId: string
): PluginWorkspaceAddress {
  if (workspaceId.startsWith('folder:')) {
    throw new PluginHostCallError(
      'action_failed',
      'this workspace is a folder, not a Git repository'
    )
  }
  if (!workspaceId.startsWith('identity:')) {
    // A raw worktree id embeds its path and names a row of this machine's catalog only.
    return { kind: 'local', selector: `id:${workspaceId}` }
  }
  const identity = parseWorktreeIdentityKey(workspaceId.slice('identity:'.length))
  if (!identity) {
    throw new PluginHostCallError('invalid_params', 'workspaceId is not an identity key')
  }
  const hostId = identity.executionHostId
  if (hostId === 'local') {
    // This machine's rows take the identity selector as it is.
    return { kind: 'local', selector: `identity:${workspaceId.slice('identity:'.length)}` }
  }
  if (hostId.startsWith('runtime:')) {
    const environmentId = hostId.slice('runtime:'.length)
    const rawWorktreeId = deps.resolvePairedWorktreeId?.(environmentId, identity.instanceId) ?? null
    if (!rawWorktreeId) {
      throw new PluginHostCallError(
        'unavailable',
        'this workspace belongs to a paired Orca server whose rows this Orca does not hold'
      )
    }
    return { kind: 'runtime', environmentId, selector: `id:${rawWorktreeId}` }
  }
  // An SSH target's Git runs inside that host's own Orca service; a client cannot dial it here.
  throw new PluginHostCallError(
    'unavailable',
    'this workspace lives on an SSH host that this Orca cannot read directly'
  )
}

/**
 * The one dispatch point: address the workspace, then run `method` on its owner.
 *
 * `T` is the part of the runtime answer the caller reads; the plugin binding re-validates the
 * projected result against the method's own schema before it leaves, so nothing untyped escapes.
 *
 * @throws PluginHostCallError `invalid_params` for a path outside the workspace, `unavailable`
 *   when the owner cannot be reached, and the runtime's own refusal otherwise.
 */
export async function callGitOnWorkspace<T = unknown>(
  deps: PluginGitHostDeps,
  input: {
    workspaceId: string
    repo: string
    method: string
    /** Method params beyond the worktree selector. */
    params?: Record<string, unknown>
    signal?: AbortSignal
    /**
     * A write that must land in `repo` itself: a paired server without the repository-scoped
     * write capability would drop `repoPath` and act on the root repository instead, so it is
     * refused before any write is forwarded (DP-20261208-01 §6.3, DP-20261208-02 §6.3).
     */
    requireRepoPathSupport?: boolean
  }
): Promise<T> {
  if (!isWorkspaceRelativeRepo(input.repo)) {
    throw new PluginHostCallError('invalid_params', 'repo must be a path inside the workspace')
  }
  const address = resolveWorkspaceAddress(deps, input.workspaceId)
  // The worktree selector stays the workspace itself; `repoPath` names a repository inside it, so
  // the runtime never has to resolve a path that is not a registered workspace (REQ-001).
  const repoParams = input.repo === '' ? {} : { repoPath: input.repo }
  const params = { worktree: address.selector, ...repoParams, ...input.params }
  if (address.kind === 'local') {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: T names the fields the caller reads; the binding re-validates the projected result against the method schema.
    return (await deps.callLocal(input.method, params, input.signal)) as T
  }
  if (!deps.callRuntimeEnvironment) {
    throw new PluginHostCallError('unavailable', 'this Orca cannot reach the paired server')
  }
  if (input.requireRepoPathSupport === true && input.repo !== '') {
    await assertPairedServerAcceptsRepoPath(deps, address.environmentId, input.signal)
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the paired server answers the same runtime method, so T describes it the same way.
  return (await deps.callRuntimeEnvironment(
    address.environmentId,
    input.method,
    params,
    input.signal
  )) as T
}

/**
 * Refuses a repository-scoped write when the paired server does not advertise repository-scoped
 * writes: an older server strips the field and acts on the root repository instead, so a silent
 * wrong-repository write is worse than the refusal. The status read is not cached: a server can be
 * upgraded or re-paired mid-session, and the answer must describe it as it is now.
 */
async function assertPairedServerAcceptsRepoPath(
  deps: PluginGitHostDeps,
  environmentId: string,
  signal?: AbortSignal
): Promise<void> {
  if (!deps.callRuntimeEnvironment) {
    throw new PluginHostCallError('unavailable', 'this Orca cannot reach the paired server')
  }
  const status = await deps.callRuntimeEnvironment(environmentId, 'status.get', {}, signal)
  const capabilities =
    status &&
    typeof status === 'object' &&
    'capabilities' in status &&
    Array.isArray(status.capabilities)
      ? status.capabilities
      : []
  if (!capabilities.includes(GIT_REPO_SCOPED_WRITES_RUNTIME_CAPABILITY)) {
    throw new PluginHostCallError(
      'action_failed',
      'The paired Orca server cannot write a nested repository (update the server), so nothing was changed.'
    )
  }
}
