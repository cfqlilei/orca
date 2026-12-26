import {
  pickQuickWorkspaceAgent,
  resolveQuickWorkspaceAgentSelection
} from '../../../../../shared/agent-launch/catalog/quick-workspace-agent-selection'
import { useCallback } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { appStoreActions } from '@/store/actions'
import { mutateHostAgentLaunchSettings } from '@/runtime/agent-launch-settings/agent-launch-settings-transport'
import type { useAgentMenuObservation } from '@/components/agent/launch-menu/use-new-tab-agent-menu-rows'
import { parseExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { hiddenBuiltinAgents } from '../../../../../shared/agent-launch/choices/agent-launch-preset-catalog'
import { buildDefaultAgentSettingsUpdate } from '../../../../../shared/agent-launch/choices/default-agent-settings'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import type { NewWorkspaceComposerCardProps } from './new-workspace-composer-card-props'

type Observation = Pick<
  ReturnType<typeof useAgentMenuObservation>,
  'model' | 'preferences' | 'preferencesInherited'
>

/** The rows' host default and list govern picks; until a paired server states them, this computer's apply. Set as default saves to the same place. */
export function useComposerAgentPreferences(
  observation: Observation,
  settings: GlobalSettings | null
): Pick<
  NewWorkspaceComposerCardProps,
  'defaultTuiAgent' | 'disabledTuiAgents' | 'onSetDefaultAgent'
> {
  const { model, preferencesInherited } = observation
  const preferences = preferencesInherited ? settings : observation.preferences
  const context = model.state === 'settled' ? model.pickerContext : undefined
  const host = preferencesInherited ? null : parseExecutionHostId(context?.executionHostId)
  const environmentId = host?.kind === 'runtime' ? host.environmentId : undefined
  const pairingRevision = context?.pairingRevision
  const runtimeId = context?.runtimeId ?? undefined
  const onSetDefaultAgent = useCallback(
    (next: TuiAgent | 'blank'): void => {
      if (!environmentId) {
        void appStoreActions.updateSettings(buildDefaultAgentSettingsUpdate(next))
        return
      }
      mutateHostAgentLaunchSettings(
        { environmentId, pairingRevision, runtimeId },
        { type: 'default', agent: next }
      ).catch((error: unknown) => {
        toast.error(
          error instanceof Error && error.message === 'agent_launch_settings_unsupported'
            ? translate(
                'settings.agents.updateHost',
                'Update this server to edit its agent launch settings.'
              )
            : translate(
                'settings.agents.saveFailed',
                'Couldn’t save agent settings. Check the host connection and try again.'
              )
        )
      })
    },
    [environmentId, pairingRevision, runtimeId]
  )
  return {
    defaultTuiAgent: preferences?.defaultTuiAgent,
    disabledTuiAgents: preferences?.disabledTuiAgents,
    onSetDefaultAgent
  }
}

/** 隐藏基础项只影响自动选择，显式选择的同类副本仍可启动。 */
export function resolveComposerAgentSelection(
  observation: Observation,
  agentPreferences: ReturnType<typeof useComposerAgentPreferences>,
  quickAgentOverride: TuiAgent | null | undefined,
  detectedAgentIds: Set<TuiAgent> | null,
  offeredAgentIds: ReadonlySet<TuiAgent> | null | undefined,
  choicePending: (agent: TuiAgent) => boolean,
  pickedForTarget: boolean
) {
  // 探测未完成时沿用原有候选目录。
  const hiddenBuiltins =
    observation.model.state === 'settled'
      ? hiddenBuiltinAgents(observation.model.pickerContext?.settings?.agentLaunchPresets)
      : undefined
  const preferredQuickAgent = pickQuickWorkspaceAgent(
    agentPreferences.defaultTuiAgent,
    detectedAgentIds,
    [...(agentPreferences.disabledTuiAgents ?? []), ...(hiddenBuiltins ?? [])],
    offeredAgentIds,
    choicePending
  )
  // 仅安装聊天程序的智能体仍允许显式选择。
  const { quickAgent } = resolveQuickWorkspaceAgentSelection({
    quickAgentOverride,
    preferredQuickAgent,
    detectedAgentIds,
    offeredAgentIds,
    keepUnavailableOverride:
      pickedForTarget || Boolean(quickAgentOverride && choicePending(quickAgentOverride)),
    disabledTuiAgents: observation.preferences.disabledTuiAgents
  })

  return {
    quickAgent,
    available: (selectedId?: string, activeId?: string) => {
      // 配置隐藏、删除或切换宿主后，拒绝按基础 CLI 提交原选择。
      if (selectedId) {
        return (
          selectedId === activeId &&
          observation.model.state === 'settled' &&
          observation.model.rows.some((row) => row.presetId === selectedId)
        )
      }
      return !quickAgent || !hiddenBuiltins?.includes(quickAgent)
    }
  }
}
