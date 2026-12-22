import { mobileAgentCatalog, type MobileAgentCatalogEntry } from '../../agents/mobile-agent-catalog'
import type { AgentLaunchPreset } from '../../../../src/shared/agent-launch/choices/agent-launch-preset-catalog'
import type { TuiAgent } from '../../../../src/shared/agent-launch/catalog/tui-agent'
import type { Translate } from '../../i18n/mobile-i18n'
import { isMobileTuiAgentEnabled } from '../../agents/mobile-tui-agents'
import {
  pickQuickWorkspaceAgent,
  resolveQuickWorkspaceAgentSelection
} from '../../../../src/shared/agent-launch/catalog/quick-workspace-agent-selection'
import { isTuiAgent as isMobileTuiAgent } from '../../../../src/shared/agent-launch/catalog/tui-agent-config'
import { TUI_AGENT_DISPLAY_NAMES as MOBILE_TUI_AGENT_LABELS } from '../../../../src/shared/agent-launch/catalog/tui-agent-display-names'

export type WorkspaceAgentChoice = TuiAgent | 'blank'

/** 工作区确认弹窗需保留用户选择的配置标识。 */
export type WorkspaceAgentPick = WorkspaceAgentChoice | MobileAgentCatalogEntry

type WorkspaceAgentSettings = {
  agentLaunchPresets?: AgentLaunchPreset[]
  defaultTuiAgent?: TuiAgent | 'blank' | null
  disabledTuiAgents?: unknown
}

export type WorkspaceAgentSelectionState = {
  agent: WorkspaceAgentChoice | null
  overridden: boolean
}

type ResolveWorkspaceAgentSelectionArgs = WorkspaceAgentSelectionState & {
  selectionActive: boolean
  settings: WorkspaceAgentSettings
  detectedAgentIds: Set<string> | null
}

export function workspaceAgentLabel(t: Translate, agent: WorkspaceAgentChoice): string {
  return agent === 'blank'
    ? t('tasks.workspaceAgentSelection.blankTerminal', 'Blank terminal')
    : MOBILE_TUI_AGENT_LABELS[agent]
}

export function normalizeWorkspaceAgent(value: unknown): WorkspaceAgentChoice | null {
  if (value === 'blank' || value === '__blank__') {
    return 'blank'
  }
  return isMobileTuiAgent(value) ? value : null
}

/** Desktop's quick-create pick; the phone has no chat offers yet, so every pick is a detected CLI. */
export function pickWorkspaceAgent(
  settings: WorkspaceAgentSettings,
  detectedAgentIds: Set<string> | null
): WorkspaceAgentChoice {
  const visible = new Set(
    mobileAgentCatalog(settings.agentLaunchPresets)
      .filter((entry) => !entry.presetId)
      .map((entry) => entry.id)
  )
  const detected = detectedTuiAgents(detectedAgentIds)
  return (
    pickQuickWorkspaceAgent(
      normalizeWorkspaceAgent(settings.defaultTuiAgent),
      detected ? detected.filter((id) => visible.has(id)) : [...visible],
      asDisabledList(settings.disabledTuiAgents)
    ) ?? 'blank'
  )
}

function detectedTuiAgents(detectedAgentIds: Set<string> | null): TuiAgent[] | null {
  return detectedAgentIds && [...detectedAgentIds].filter(isMobileTuiAgent)
}

function asDisabledList(disabled: unknown): unknown[] | null {
  return Array.isArray(disabled) ? disabled : null
}

/** 提交前核对最新目录，避免已隐藏或删除的配置被当作基础智能体启动。 */
export function isWorkspaceAgentEnabled(
  agent: TuiAgent,
  settings: WorkspaceAgentSettings | null,
  presetId?: string
): boolean {
  return (
    isMobileTuiAgentEnabled(agent, settings?.disabledTuiAgents) &&
    mobileAgentCatalog(settings?.agentLaunchPresets).some(
      (entry) => entry.id === agent && entry.presetId === presetId
    )
  )
}

export function resolveWorkspaceAgentSelection({
  selectionActive,
  settings,
  detectedAgentIds,
  agent,
  overridden
}: ResolveWorkspaceAgentSelectionArgs): WorkspaceAgentSelectionState {
  const current = { agent, overridden }
  if (!selectionActive) {
    return current
  }
  const pickedAgent = pickWorkspaceAgent(settings, detectedAgentIds)
  if (!overridden) {
    return agent === pickedAgent ? current : { agent: pickedAgent, overridden: false }
  }
  // Desktop's rule for keeping a user's choice; a blank terminal is its null override.
  const override = agent === 'blank' ? null : agent
  const { quickAgentOverride } = resolveQuickWorkspaceAgentSelection({
    quickAgentOverride: override,
    preferredQuickAgent: pickedAgent === 'blank' ? null : pickedAgent,
    detectedAgentIds: detectedTuiAgents(detectedAgentIds),
    disabledTuiAgents: asDisabledList(settings.disabledTuiAgents)
  })
  return quickAgentOverride === override ? current : { agent: pickedAgent, overridden: false }
}
