import type { MobileRelayServerWorktreeRow } from '../../../shared/remote-runtime/relay/mobile-relay-hosts-contract'
import {
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../shared/execution-host/execution-host'
import { canonicalWorktreeIdentity } from '../../../shared/worktree/identity'

/**
 * The paired-server row an instance id names, as the desktop last read it. Rows arrive with
 * `worktreeInstanceId`; the client-side identity built from it cannot be sent back to the server
 * (its own identity names the host `local`), so the raw worktree id is the forwarding selector
 * (plan DP-20261129-09 F-23).
 */
export class PairedWorktreeIndex {
  /** Bounded like the context-miss map beside it; a full index just starts over. */
  private readonly byInstance = new Map<string, string>()
  private static readonly LIMIT = 512

  /** Records every row of one environment's last read; rows without an instance id are skipped. */
  note(environmentId: string, rows: readonly MobileRelayServerWorktreeRow[]): void {
    if (this.byInstance.size >= PairedWorktreeIndex.LIMIT) {
      this.byInstance.clear()
    }
    for (const row of rows) {
      const instanceId = row.worktreeInstanceId
      const worktreeId = row.worktreeId
      if (typeof instanceId === 'string' && instanceId && typeof worktreeId === 'string') {
        this.byInstance.set(`${environmentId}\0${instanceId}`, worktreeId)
      }
    }
  }

  /** Null until a row read under the current pairing has seen this instance; never guessed. */
  find(environmentId: string, instanceId: string): string | null {
    return this.byInstance.get(`${environmentId}\0${instanceId}`) ?? null
  }
}

/** The paired host's raw worktree id for an instance id, or null when no row read names it. */
export function pairedWorktreeIdForHost(
  index: PairedWorktreeIndex,
  hostId: ExecutionHostId,
  instanceId: string
): string | null {
  const parsed = parseExecutionHostId(hostId)
  return parsed?.kind === 'runtime' ? index.find(parsed.environmentId, instanceId) : null
}

/** The client-side identity of a paired row: its instance id names the checkout across hosts. */
export function pairedWorkspaceIdentityKey(
  row: { worktreeId: string; instanceId?: string },
  hostId: ExecutionHostId
): { identityKey: string } | Record<string, never> {
  return row.instanceId
    ? {
        identityKey: canonicalWorktreeIdentity({
          worktreeId: row.worktreeId,
          executionHostId: hostId,
          instanceId: row.instanceId
        })
      }
    : {}
}
