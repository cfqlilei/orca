import { mobileAgentCatalog } from '../../agents/mobile-agent-catalog'
import type { AgentLaunchPreset } from '../../../../src/shared/agent-launch/choices/agent-launch-preset-catalog'
import type { TuiAgent } from '../../../../src/shared/agent-launch/catalog/tui-agent'
import { listedAgentIds } from '../../../../src/shared/agent-launch/picker/agent-launch-picker-listing'

export type MobileNewTabAgentSettings = {
  defaultTuiAgent?: TuiAgent | 'blank' | null
  disabledTuiAgents?: unknown
  agentLaunchPresets?: AgentLaunchPreset[]
}

export type MobileNewTabAgentOption = {
  agent: TuiAgent
  presetId?: string
  label: string
  /** The host can't run this agent as a chat. */
  cliOnly?: boolean
  /** This installation has no terminal launcher. */
  chatOnly?: boolean
  /** Whether a tap asks for a chat; absent leaves it to the host. */
  nativeChatDefault?: boolean
  /** CLI was picked, so the terminal opens as one even where this device shows chats. */
  terminalView?: boolean
}

/** 仅按检测结果筛选，顺序以宿主配置为准。 */
export function buildMobileNewTabAgentOptions(
  settings: MobileNewTabAgentSettings | null | undefined,
  detectedAgentIds: Iterable<unknown> | null
): MobileNewTabAgentOption[] {
  if (!detectedAgentIds) {
    return []
  }
  const enabled = listedAgentIds({
    detected: detectedAgentIds,
    disabled: settings?.disabledTuiAgents
  })
  return mobileAgentCatalog(settings?.agentLaunchPresets)
    .filter(({ id }) => enabled.includes(id))
    .map(({ id: agent, label, presetId }) => ({
      agent,
      label,
      ...(presetId ? { presetId } : {})
    }))
}
