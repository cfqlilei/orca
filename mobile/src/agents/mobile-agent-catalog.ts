import type { TuiAgent } from '../../../src/shared/agent-launch/catalog/tui-agent'
import {
  listAgentLaunchPresets,
  type AgentLaunchPreset
} from '../../../src/shared/agent-launch/choices/agent-launch-preset-catalog'
import { isTuiAgent } from '../../../src/shared/agent-launch/catalog/tui-agent-config'
import { MOBILE_TUI_AGENT_FAVICON_DOMAINS } from './mobile-tui-agents'
import { TUI_AGENT_DISPLAY_NAMES as MOBILE_TUI_AGENT_LABELS } from '../../../src/shared/agent-launch/catalog/tui-agent-display-names'

export type MobileAgentCatalogEntry = {
  id: TuiAgent
  presetId?: string
  label: string
  faviconDomain?: string
}

/** 配置标识区分同一 CLI 的多个入口，能力检查和图标仍按基础智能体。 */
export function mobileAgentCatalog(presets?: AgentLaunchPreset[]): MobileAgentCatalogEntry[] {
  return catalogEntries(listAgentLaunchPresets(presets))
}

function catalogEntries(items: AgentLaunchPreset[]): MobileAgentCatalogEntry[] {
  return items
    .filter((entry) => isTuiAgent(entry.agent))
    .map(({ agent: id, id: presetId, name }) => ({
      id,
      ...(id !== presetId ? { presetId } : {}),
      label: name ?? MOBILE_TUI_AGENT_LABELS[id],
      ...(MOBILE_TUI_AGENT_FAVICON_DOMAINS[id]
        ? { faviconDomain: MOBILE_TUI_AGENT_FAVICON_DOMAINS[id] }
        : {})
    }))
}

/** 图标和快捷命令使用完整内置元数据，不随启动入口显隐变化。 */
export const MOBILE_AGENT_CATALOG = catalogEntries(listAgentLaunchPresets(undefined, true))
