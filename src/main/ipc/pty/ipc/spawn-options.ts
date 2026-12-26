import {
  admitPairedCreateColors,
  type PairedLauncherSpawnArgs
} from '../../../runtime/terminal/view/terminal-view-attribute-store'
import { isRestoreSpawnIntent } from '../../../../shared/terminal/pty/admission/spawn-admission-contract'
import { beginPtySpawnForWorktree } from '../host-env/fresh-spawn-routing'
import { makePaneSpawnReservationKey } from '../pane/spawn-reservation'
import { assemblePtySpawnLaunchOptions } from '../spawn/spawn-options-assembly'
import { seedPtySpawnSize } from '../spawn/spawn-size-seed'
import { assemblePtySpawnEnvDeletions } from '../spawn/spawn-env-deletions'
import { prepareAntigravityAccountForSpawnOptions } from '../../../antigravity/native-account-launch'
import type { PtyIpcSpawnState } from './spawn-state'

// SSH、WSL 等由窗口直接启动时只给新终端绑定配色，绝不改写已有终端。
export function admitWindowSpawnColors(
  args: Pick<
    PtyIpcSpawnState['args'],
    'sessionId' | 'attachOnlyView' | 'pairedTheme' | 'spawnIntent'
  >,
  adopted: boolean
): PairedLauncherSpawnArgs {
  if (
    !args.pairedTheme ||
    args.sessionId ||
    args.attachOnlyView ||
    adopted ||
    isRestoreSpawnIntent(args.spawnIntent)
  ) {
    return {}
  }
  return admitPairedCreateColors(
    args.pairedTheme.terminalColorQueryReplies,
    args.pairedTheme.terminalViewAttributes
  )
}

/** Carries deletions to provider-owned environments, including persistent older daemons. */
export async function buildPtyIpcSpawnOptions(
  ctx: PtyIpcSpawnState,
  validateRestore: () => void
): Promise<void> {
  const args = ctx.args
  const settings = ctx.deps.getSettings?.()
  const deletions = assemblePtySpawnEnvDeletions({
    env: ctx.preAllocatedHandle
      ? { ...ctx.env, ORCA_TERMINAL_HANDLE: ctx.preAllocatedHandle }
      : ctx.env,
    callerEnvToDelete: args.envToDelete,
    agentTeamsEnvToDelete: ctx.agentTeamsEnvToDelete ?? [],
    isDaemonHostSpawn: ctx.isDaemonHostSpawn,
    connectionId: args.connectionId,
    skipCodexHomeEnv: ctx.skipCodexHomeEnv,
    stripInheritedOrcaCodexHome: ctx.stripInheritedOrcaCodexHome,
    codexResumeHomeSelected: ctx.codexResumeHomeSelected,
    settings
  })
  ctx.combinedEnvToDelete = deletions.envToDelete
  const pin = admitWindowSpawnColors(args, ctx.preAdoptedStablePane !== null)
  // 只采纳校验结果，窗口不能直接指定主进程内部的绑定字段。
  const launchArgs: PtyIpcSpawnState['args'] & PairedLauncherSpawnArgs = {
    ...args,
    launcherColorQueryReplies: pin.launcherColorQueryReplies,
    launcherViewAttributes: pin.launcherViewAttributes
  }
  const launch = await assemblePtySpawnLaunchOptions({
    args: launchArgs,
    env: deletions.env,
    envToDelete: ctx.combinedEnvToDelete,
    launchCommand: ctx.launchCommand,
    cwd: ctx.cwd,
    prevalidatedCwd: ctx.prevalidatedCwd,
    isDaemonHostSpawn: ctx.isDaemonHostSpawn,
    preAdoptedStablePane: ctx.preAdoptedStablePane !== null,
    isNewSession: ctx.ownsNewIncarnation,
    codexRuntime: ctx.codexSelectionTarget.runtime,
    expectedWslDistro: ctx.expectedWslDistro,
    requestedAgentTeamsPath: ctx.requestedAgentTeamsPath,
    selectedCodexHomePath: ctx.selectedCodexHomePath,
    shellOverride: ctx.effectiveShellOverride,
    gitBashAvailable: ctx.gitBashAvailable,
    paneKey: ctx.reservationPaneKey,
    sessionId: ctx.effectiveSessionId,
    // Window callers may declare restore intents only; other intents belong to the host.
    spawnIntent: isRestoreSpawnIntent(args.spawnIntent) ? args.spawnIntent : undefined,
    getSettings: ctx.deps.getSettings,
    store: ctx.deps.store,
    claudeAuth: ctx.claudeAuth
  })
  ctx.spawnOptions = launch.spawnOptions
  ctx.applyTeamRules = launch.applyTeamRules
  if (args.wslPassiveRestore === true) {
    ctx.spawnOptions.wslPassiveRestore = true
  }
  if (ctx.wslHoldReadAnchor !== undefined) {
    ctx.spawnOptions.wslHoldReadAnchor = ctx.wslHoldReadAnchor
  }
  ctx.spawnEnv = launch.env
  if (launch.env) {
    ctx.deps.runtime?.shareClaudeAgentTeamsLeadMcpEnv(launch.env)
  }
  ctx.launchCommand = launch.launchCommand
  ctx.terminalMcp = launch.terminalMcp
  ctx.antigravityAccountNotice = ctx.preAdoptedStablePane
    ? undefined
    : await prepareAntigravityAccountForSpawnOptions({
        launchAgent: args.launchAgent,
        command:
          launch.spawnOptions.command ??
          args.command ??
          launch.launchCommand ??
          ctx.effectiveLaunchConfig?.agentCommand ??
          args.launchConfig?.agentCommand,
        connectionId: args.connectionId,
        isWsl: ctx.codexSelectionTarget.runtime === 'wsl',
        env: launch.env,
        envToDelete: ctx.combinedEnvToDelete,
        isDaemonHostSpawn: ctx.isDaemonHostSpawn,
        spawnOptions: launch.spawnOptions,
        onAccountPrepared: (accountId, selectionRevision) => {
          ctx.antigravityLaunchAccountId = accountId
          ctx.antigravityLaunchSelectionRevision = selectionRevision
        }
      })
  validateRestore()
  ctx.provisionalPtySize = seedPtySpawnSize({
    sessionId: ctx.effectiveSessionId,
    sessionAppId: ctx.effectiveSessionAppId,
    isFreshSessionId: ctx.ownsNewIncarnation,
    requestIsUnmeasured: args.initiallyHidden === true,
    startGridUnmeasured: args.initiallyHidden === true,
    cols: args.cols,
    rows: args.rows
  })
  const resolvedPaneSpawnReservationKey = makePaneSpawnReservationKey(
    args.worktreeId,
    args.connectionId,
    ctx.reservationPaneKey
  )
  if (
    ctx.paneSpawnReservationKey &&
    resolvedPaneSpawnReservationKey !== ctx.paneSpawnReservationKey
  ) {
    throw new Error('terminal_pane_identity_changed')
  }
  ctx.paneSpawnReservationKey = resolvedPaneSpawnReservationKey
  ctx.finishTerminalInstall = beginPtySpawnForWorktree(args.worktreeId, ctx.cwd, args.connectionId)
  ctx.initiallyHidden = args.initiallyHidden === true
  // Mark daemon PTYs hidden before early output; renderer reset can still clear this attachment-owned mark after preflight.
  ctx.preSpawnHiddenMarkId =
    ctx.initiallyHidden && ctx.isDaemonHostSpawn && ctx.effectiveSessionAppId !== undefined
      ? ctx.effectiveSessionAppId
      : null
  if (ctx.preSpawnHiddenMarkId !== null) {
    ctx.deps.transitionSpawnHiddenRendererPtyDeliveryState(ctx.preSpawnHiddenMarkId, true)
  }
}
