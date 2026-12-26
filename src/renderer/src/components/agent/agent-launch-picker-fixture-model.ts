import type { NewTabAgentMenuModel } from '@/lib/agent-session/launch/new-tab/new-tab-agent-menu-model'
import type { AgentPickerEntry } from '../../../../shared/agent-launch/picker/agent-launch-picker'
import {
  withAgentLaunchPresets,
  type AgentLaunchPreset
} from '../../../../shared/agent-launch/choices/agent-launch-preset-catalog'
import type { AgentSessionModelOption } from '../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'

export function entry(
  agent: TuiAgent,
  label: string,
  surfaces: AgentPickerEntry['surfaces'],
  models: AgentSessionModelOption[] = []
): AgentPickerEntry {
  return {
    agent,
    label,
    rows: [
      surfaces.includes('terminal')
        ? { kind: 'cli', agent, ...(surfaces.includes('chat') ? { chat: true as const } : {}) }
        : { kind: 'chat-unavailable', agent, reason: 'not-installed' }
    ],
    surfaces,
    defaultSurface: 'terminal',
    terminal: {},
    structured: {},
    catalog: models.length
      ? { origin: 'probe', fetchedAt: 1, listingNamesConfiguredModel: true, models }
      : { origin: 'unknown' },
    catalogRead: 'settled'
  }
}

export function menuModel(
  entries: AgentPickerEntry[],
  presets?: AgentLaunchPreset[]
): NewTabAgentMenuModel {
  const detectedIds = [...new Set(entries.map((row) => row.agent))]
  const rows = entries.flatMap((item) => item.rows)
  return {
    state: 'settled',
    rows: presets ? withAgentLaunchPresets(rows, detectedIds, presets) : rows,
    detection: {
      detectedIds,
      isLoading: false,
      isRefreshing: false,
      detectionFailed: false,
      needsServerUpdate: false,
      refresh: async () => detectedIds
    },
    ...(presets && {
      terminalOffered: true,
      pickerContext: {
        key: 'fixture-presets',
        executionHostId: 'local',
        workspace: { kind: 'git-worktree', repoId: 'fixture', worktreeId: 'fixture-main' },
        settings: { agentLaunchPresets: presets }
      }
    })
  }
}

export const settle = () => new Promise((resolve) => setTimeout(resolve, 200))
export const waitForLauncherElement = async (selector: string) => {
  for (let i = 0; i < 50; i++) {
    const element = document.querySelector<HTMLElement>(selector)
    if (element) {
      return element
    }
    await settle()
  }
  throw new Error(`Launcher fixture timed out waiting for ${selector}`)
}
export const openDropdown = async () => {
  const trigger = document.querySelector<HTMLElement>('[data-agent-launch-picker-trigger]')
  trigger?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 }))
  await settle()
}
