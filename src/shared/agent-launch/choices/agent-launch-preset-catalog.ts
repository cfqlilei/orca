import type { NewTabAgentMenuRow } from '../picker/agent-launch-picker-rows'
import type { TuiAgent } from '../catalog/tui-agent'
import { TUI_AGENT_CONFIG } from '../catalog/tui-agent-config'
import { listedAgentIds } from '../picker/agent-launch-picker-listing'
import type { AgentLaunchChoices } from './agent-launch-choices'

/** 宿主和客户端共用默认参数与启动配置的数据契约。 */
export type AgentLaunchDefaults = {
  agentDefaultArgs?: Partial<Record<TuiAgent, string>>
  agentLaunchChoices?: AgentLaunchChoices
  agentLaunchPresets?: AgentLaunchPreset[]
}

/** 远端编辑快照和保存请求的共同上限，包含补齐的内置项。 */
export const HOST_AGENT_LAUNCH_PRESET_LIMIT = 1024
export const HOST_AGENT_LAUNCH_PRESETS_CHANGED = 'agent_launch_presets_changed'

const builtinAgents = listedAgentIds({ detected: Object.keys(TUI_AGENT_CONFIG) })

/** 内置项使用智能体标识，自定义项用独立标识保存启动快照。 */
export type AgentLaunchPreset = {
  id: string
  agent: TuiAgent
  name?: string
  hidden?: boolean
  command?: string
  args?: string
}

/** 先补齐新增内置项再过滤，避免隐藏项被重新追加。 */
export function listAgentLaunchPresets(
  presets: readonly AgentLaunchPreset[] = [],
  includeHidden = false
): AgentLaunchPreset[] {
  const ids = new Set(presets.map(({ id }) => id))
  const rows = [...presets]
  for (const agent of builtinAgents) {
    if (!ids.has(agent)) {
      rows.push({ id: agent, agent, hidden: true })
    }
  }
  return includeHidden ? rows : rows.filter((row) => !row.hidden)
}

/** 未配置目录时沿用该宿主的启用状态，显式空目录表示全部隐藏。 */
export function hostAgentLaunchPresets(settings: {
  agentLaunchPresets?: AgentLaunchPreset[]
  disabledTuiAgents?: TuiAgent[]
}): AgentLaunchPreset[] {
  return (
    settings.agentLaunchPresets ??
    builtinAgents.map((agent) => ({
      id: agent,
      agent,
      hidden: settings.disabledTuiAgents?.includes(agent) ?? false
    }))
  )
}

/** 编辑快照补齐内置项，旧目录仍可通过界面逐项恢复。 */
export function editableHostAgentLaunchPresets(
  settings: Parameters<typeof hostAgentLaunchPresets>[0]
) {
  return listAgentLaunchPresets(hostAgentLaunchPresets(settings), true)
}

/** 自动选择和安装推荐也必须排除尚未配置的内置项。 */
export function hiddenBuiltinAgents(presets?: readonly AgentLaunchPreset[]): TuiAgent[] {
  return listAgentLaunchPresets(presets, true)
    .filter((item) => item.id === item.agent && item.hidden)
    .map((item) => item.agent)
}

/** 单项和批量操作只修改最新目录的显隐标志。 */
export function setAgentLaunchPresetsHidden(
  rows: readonly AgentLaunchPreset[],
  hidden: boolean,
  id?: string
): AgentLaunchPreset[] {
  return rows.map((row) => (id === undefined || row.id === id ? { ...row, hidden } : row))
}

/** 配对客户端只接收目录，实际启动命令保留在宿主。 */
export function agentLaunchPresetDirectory(presets?: readonly AgentLaunchPreset[]) {
  return presets?.map(({ id, agent, name, hidden }) => ({ id, agent, name, hidden }))
}

/** 可见内置项保留原启动方式，独立配置只启动检测通过的终端。 */
export function withAgentLaunchPresets(
  baseRows: NewTabAgentMenuRow[],
  detectedIds: readonly TuiAgent[] | null,
  presets: AgentLaunchDefaults['agentLaunchPresets']
) {
  return listAgentLaunchPresets(presets).flatMap<NewTabAgentMenuRow>((item, presetOrder) => {
    const own = baseRows.filter((row) => row.agent === item.agent)
    if (item.id === item.agent) {
      return own.map((row) => ({ ...row, presetOrder }))
    }
    if (!detectedIds?.includes(item.agent) || !own.length) {
      return []
    }
    return [
      {
        kind: 'cli' as const,
        agent: item.agent,
        presetId: item.id,
        presetName: item.name,
        presetOrder,
        executionHostId: own[0].executionHostId
      }
    ]
  })
}
