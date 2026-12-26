import type { GlobalSettings } from '../../settings/global-settings-types'
import type { TuiAgent } from '../catalog/tui-agent'
import { isTuiAgent, TUI_AGENT_CONFIG } from '../catalog/tui-agent-config'
import { structuredAgentCommandPlan } from '../startup/tui-agent-launch-command-override'
import { tokenizeStartupCommand } from '../startup/tui-agent-startup-shell'
import {
  editableHostAgentLaunchPresets,
  HOST_AGENT_LAUNCH_PRESET_LIMIT,
  HOST_AGENT_LAUNCH_PRESETS_CHANGED,
  type AgentLaunchPreset
} from './agent-launch-preset-catalog'
import { projectAgentLaunchProfile } from './agent-launch-profile'

export { listAgentLaunchPresets, type AgentLaunchPreset } from './agent-launch-preset-catalog'

/** 只在复制时合并原配置的模型及权限，此后参数独立维护。 */
export function copyAgentLaunchPreset(
  settings: Partial<GlobalSettings>,
  source: AgentLaunchPreset,
  id: string,
  name: string
): AgentLaunchPreset {
  const { agent } = source
  if (!name.trim()) {
    throw new Error('Enter a name for the agent.')
  }
  const builtin = source.id === agent
  return {
    id,
    agent,
    name: name.trim(),
    command: builtin
      ? settings.agentCmdOverrides?.[agent]?.trim() || TUI_AGENT_CONFIG[agent].launchCmd
      : source.command,
    args: builtin
      ? projectAgentLaunchProfile(agent, settings, { target: 'terminal' }).args
      : source.args
  }
}

/** 命令沿用已有可执行文件解析规则，参数由终端单独分词。 */
export function isValidAgentLaunchPresetCommand(command: string, args: string): boolean {
  return (
    Boolean(structuredAgentCommandPlan(command)) &&
    !args.includes('\0') &&
    tokenizeStartupCommand(args, 'posix').ok
  )
}

/** 设置写入前检查标识唯一性，保留内置标识，避免覆盖其他启动项。 */
export function assertAgentLaunchPresets(rows: AgentLaunchPreset[]): void {
  if (!Array.isArray(rows)) {
    throw new Error('Invalid agent launch preset list.')
  }
  const ids = new Set<string>()
  for (const row of rows) {
    if (
      !row ||
      !isTuiAgent(row.agent) ||
      typeof row.id !== 'string' ||
      !row.id.trim() ||
      ids.has(row.id) ||
      (row.hidden !== undefined && typeof row.hidden !== 'boolean')
    ) {
      throw new Error('Invalid agent launch preset ID or visibility.')
    }
    ids.add(row.id)
    if (row.id === row.agent) {
      if (row.name !== undefined || row.command !== undefined || row.args !== undefined) {
        throw new Error('Built-in agents cannot store separate launch arguments.')
      }
    } else if (
      isTuiAgent(row.id) ||
      typeof row.name !== 'string' ||
      !row.name.trim() ||
      typeof row.command !== 'string' ||
      typeof row.args !== 'string' ||
      !isValidAgentLaunchPresetCommand(row.command, row.args)
    ) {
      throw new Error('Invalid agent name, command or arguments.')
    }
  }
}

/** 校验已保存的配置，禁止按名称或基础类型猜测失效的选择。 */
export function requireAgentLaunchPreset(
  settings: Pick<GlobalSettings, 'agentLaunchPresets'>,
  agent: TuiAgent,
  id: string
) {
  const row = settings.agentLaunchPresets?.find((item) => item.id === id)
  if (!row || row.hidden || row.agent !== agent || id === agent) {
    throw new Error('The selected agent launch preset is no longer available.')
  }
  if (
    !row.command ||
    typeof row.args !== 'string' ||
    !isValidAgentLaunchPresetCommand(row.command, row.args)
  ) {
    throw new Error('Invalid agent launch command or arguments.')
  }
  return { command: row.command, args: row.args }
}

/** 只覆盖当前启动的设置，避免全局默认模型和权限再次叠加。 */
export function applyAgentLaunchPreset<T extends Partial<GlobalSettings>>(
  settings: T,
  agent: TuiAgent,
  presetId?: string
): T & Partial<GlobalSettings> {
  if (presetId === undefined) {
    return settings
  }
  const { command, args } = requireAgentLaunchPreset(settings, agent, presetId)
  return {
    ...settings,
    agentCmdOverrides: { ...settings.agentCmdOverrides, [agent]: command },
    agentDefaultArgs: { ...settings.agentDefaultArgs, [agent]: args },
    agentLaunchChoices: { ...settings.agentLaunchChoices, [agent]: {} },
    agentPermissionOverrides: { ...settings.agentPermissionOverrides, [agent]: 'own' },
    agentPermissionDefault: settings.agentPermissionDefault ?? 'own'
  }
}

/** 持久化前核对编辑快照和新目录。 */
export function assertHostAgentLaunchPresetChange(
  settings: Parameters<typeof editableHostAgentLaunchPresets>[0],
  mutation: { expected: AgentLaunchPreset[]; items: AgentLaunchPreset[] }
): void {
  // 事务内按字段比较，避免序列化属性顺序和缺省值影响并发检查。
  const current = editableHostAgentLaunchPresets(settings)
  if (
    current.length !== mutation.expected.length ||
    current.some((row, index) => {
      const previous = mutation.expected[index]
      return (
        row.id !== previous.id ||
        row.agent !== previous.agent ||
        row.name !== previous.name ||
        row.hidden !== previous.hidden ||
        row.command !== previous.command ||
        row.args !== previous.args
      )
    })
  ) {
    throw new Error(HOST_AGENT_LAUNCH_PRESETS_CHANGED)
  }
  assertAgentLaunchPresets(mutation.items)
  // 下次保存要原样回传完整快照，不能写入补齐后无法再编辑的目录。
  if (
    editableHostAgentLaunchPresets({ agentLaunchPresets: mutation.items }).length >
    HOST_AGENT_LAUNCH_PRESET_LIMIT
  ) {
    throw new Error('Too many agent launch presets.')
  }
}
