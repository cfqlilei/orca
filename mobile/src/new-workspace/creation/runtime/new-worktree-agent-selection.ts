import type { ExecutionHostId } from '../../../../../src/shared/execution-host/execution-host'
import type { TuiAgent } from '../../../../../src/shared/agent-launch/catalog/tui-agent'
import type { AgentLaunchPreset } from '../../../../../src/shared/agent-launch/choices/agent-launch-preset-catalog'
import { mobileAgentCatalog } from '../../../agents/mobile-agent-catalog'
import {
  normalizeWorkspaceAgent,
  pickWorkspaceAgent,
  resolveWorkspaceAgentSelection
} from '../workspace-agent-selection'

export type NewWorktreeRuntimeSettings = {
  agentLaunchPresets?: AgentLaunchPreset[]
  defaultTuiAgent?: TuiAgent | 'blank' | null
  defaultWorktreeHostId?: ExecutionHostId | null
  disabledTuiAgents?: TuiAgent[]
}

export type NewWorktreeAgentOption = {
  id: TuiAgent | '__blank__'
  presetId?: string
  label: string
  faviconDomain?: string
}

// useNewWorkspaceAgentSelection names it in the UI language.
export const NEW_WORKTREE_BLANK_AGENT: NewWorktreeAgentOption = { id: '__blank__', label: '' }

export function pickPreferredNewWorktreeAgent(
  settings: NewWorktreeRuntimeSettings | null,
  detectedAgentIds: Set<string> | null
): NewWorktreeAgentOption {
  const preferred = pickWorkspaceAgent(settings ?? {}, detectedAgentIds)
  return (
    mobileAgentCatalog(settings?.agentLaunchPresets).find(
      (entry) => entry.id === preferred && !entry.presetId
    ) ?? NEW_WORKTREE_BLANK_AGENT
  )
}

export function resolveNewWorktreeAgentSelection({
  visible,
  selectedAgent,
  agentOverridden,
  runtimeSettings,
  detectedAgentIds
}: {
  visible: boolean
  selectedAgent: NewWorktreeAgentOption
  agentOverridden: boolean
  runtimeSettings: NewWorktreeRuntimeSettings | null
  detectedAgentIds: Set<string> | null
}): { selectedAgent: NewWorktreeAgentOption; agentOverridden: boolean } {
  const agent = normalizeWorkspaceAgent(selectedAgent.id)
  const resolved = resolveWorkspaceAgentSelection({
    selectionActive: visible,
    settings: runtimeSettings ?? {},
    detectedAgentIds,
    agent,
    overridden: agentOverridden
  })
  if (!visible || resolved.agent === 'blank') {
    return {
      selectedAgent: visible ? NEW_WORKTREE_BLANK_AGENT : selectedAgent,
      agentOverridden: resolved.overridden
    }
  }
  // 只允许显式选择自定义配置，隐藏或失效时不能启动同一 CLI 的其他配置。
  const current = mobileAgentCatalog(runtimeSettings?.agentLaunchPresets).find(
    (entry) =>
      entry.id === resolved.agent &&
      entry.presetId === (resolved.overridden ? selectedAgent.presetId : undefined)
  )
  return {
    selectedAgent: current ?? NEW_WORKTREE_BLANK_AGENT,
    agentOverridden: resolved.overridden
  }
}
