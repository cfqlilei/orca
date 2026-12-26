import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  AgentLaunchSettings,
  AgentLaunchSettingsMutation
} from '../../../../../../shared/agent-launch/choices/agent-launch-settings'
import {
  type AgentPermissionsRenderer,
  AgentLaunchSettingsCatalog
} from './AgentLaunchSettingsCatalog'
import { AgentLaunchSettingsLoading } from './AgentLaunchSettingsLoading'

import {
  mutateHostAgentLaunchSettings,
  readHostAgentLaunchSettings,
  hostAgentLaunchSettingsSource,
  hostSupportsAutoPermissions,
  hostSupportsLaunchChoices,
  hostSupportsNativeChatPermissions,
  hostSupportsOwnChatPermissions,
  type AgentLaunchSettingsOwner
} from '../../../../runtime/agent-launch-settings/agent-launch-settings-transport'
import { Button } from '../../../ui/button'
import {
  useAgentPermissionOverrideNotice,
  type SelectPermissionOverrides
} from '../permissions/agent-permission-override-notice'
import { useTranslate } from '@/i18n/use-translate'

import { errorMessage } from '../../../../../../shared/errors/error-message'
import {
  hostAgentLaunchPresets,
  HOST_AGENT_LAUNCH_PRESETS_CHANGED
} from '../../../../../../shared/agent-launch/choices/agent-launch-preset-catalog'

/** 编辑快照需要设置写权限，不进入普通目录的共享读取缓存。 */
async function readHostAgentLaunchPresets(owner: AgentLaunchSettingsOwner, signal: AbortSignal) {
  const result = await callRuntimeRpc<{
    items: NonNullable<AgentLaunchSettings['agentLaunchPresets']>
  }>(
    { kind: 'environment', environmentId: owner.environmentId },
    'settings.getAgentLaunchPresets',
    undefined,
    { expectedEnvironmentPairingRevision: owner.pairingRevision, signal, timeoutMs: 15_000 }
  )
  return result.items
}

type ReadState =
  | { kind: 'loading' | 'unsupported' | 'failed' }
  | {
      kind: 'ready'
      settings: AgentLaunchSettings
      presets: AgentLaunchSettings['agentLaunchPresets']
      presetsStale?: true
      autoSupported: boolean
      choicesSupported: boolean
      nativeChatPermissionsSupported: boolean
      chatOwnSupported: boolean
    }

export function HostAgentLaunchSettings({
  environmentId,
  pairingRevision,
  hostName,
  renderPermissions
}: AgentLaunchSettingsOwner & {
  hostName: string
  renderPermissions: AgentPermissionsRenderer
}): React.JSX.Element {
  const t = useTranslate()
  const owner = useMemo(
    () => ({ environmentId, pairingRevision }),
    [environmentId, pairingRevision]
  )
  const detectionTarget = useMemo(
    () => ({ kind: 'runtime' as const, environmentId }),
    [environmentId]
  )
  const notify = useAgentPermissionOverrideNotice()
  const controllerRef = useRef<AbortController | null>(null)
  const currentRead = useRef<ReadState>({ kind: 'loading' })
  const [read, publishRead] = useState(currentRead.current)
  const setRead = useCallback((next: ReadState): void => {
    currentRead.current = next
    publishRead(next)
  }, [])
  const [saveFailed, setSaveFailed] = useState(false)
  const mutationTail = useRef<Promise<void> | null>(null)
  const refresh = useCallback(async (): Promise<void> => {
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setSaveFailed(false)
    setRead({ kind: 'loading' })
    try {
      const [
        settings,
        autoSupported,
        nativeChatPermissionsSupported,
        chatOwnSupported,
        choicesSupported
      ] = await Promise.all([
        readHostAgentLaunchSettings(owner, controller.signal),
        hostSupportsAutoPermissions(owner),
        hostSupportsNativeChatPermissions(owner),
        hostSupportsOwnChatPermissions(owner),
        hostSupportsLaunchChoices(owner)
      ])
      // 旧服务或编辑权限不足时仍允许使用原有基础设置。
      const presets =
        settings?.presetsSupported && !controller.signal.aborted
          ? await readHostAgentLaunchPresets(owner, controller.signal).catch(() => undefined)
          : undefined
      if (!controller.signal.aborted) {
        setRead(
          settings
            ? {
                kind: 'ready',
                presets,
                settings,
                autoSupported,
                choicesSupported,
                nativeChatPermissionsSupported,
                chatOwnSupported
              }
            : { kind: 'unsupported' }
        )
      }
    } catch {
      if (!controller.signal.aborted) {
        setRead({ kind: 'failed' })
      }
    }
  }, [owner, setRead])
  useEffect(() => {
    void refresh()
    return () => controllerRef.current?.abort()
  }, [refresh])
  const enqueue = (operation: () => Promise<void>): Promise<void> => {
    const write = (mutationTail.current ?? Promise.resolve()).catch(() => {}).then(operation)
    mutationTail.current = write
    return write
  }
  const write = async (
    mutation: AgentLaunchSettingsMutation,
    acknowledged?: (before: AgentLaunchSettings, after: AgentLaunchSettings) => void
  ): Promise<void> => {
    const controller = controllerRef.current
    const latest = currentRead.current
    if (!controller || controller.signal.aborted || latest.kind !== 'ready') {
      throw new Error('agent_launch_settings_unavailable')
    }
    setSaveFailed(false)
    try {
      const settings = await mutateHostAgentLaunchSettings(owner, mutation, controller.signal)
      if (!controller.signal.aborted) {
        let presets = latest.presets
        if (mutation.type === 'presets') {
          presets = mutation.items
        } else if (presets && settings.agentLaunchPresets === undefined) {
          presets = hostAgentLaunchPresets(settings)
        }
        setRead({ ...latest, settings, presets })
        acknowledged?.(latest.settings, settings)
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        if (
          mutation.type === 'presets' &&
          errorMessage(error) === HOST_AGENT_LAUNCH_PRESETS_CHANGED
        ) {
          // 同步封锁排队的旧快照，只有显式刷新成功后才能再次保存。
          setRead({ ...latest, presetsStale: true })
        }
        setSaveFailed(true)
      }
      throw new Error('agent_launch_settings_save_failed')
    }
  }
  const permissions = () => {
    const latest = currentRead.current
    return latest.kind === 'ready' ? latest.settings.agentPermission : undefined
  }
  const follow = (select: SelectPermissionOverrides) =>
    enqueue(async () => {
      for (const agent of select(permissions())) {
        if (select(permissions()).includes(agent)) {
          await write({ type: 'permission', agent, choice: 'default' })
        }
      }
    })
  const mutate = (mutation: AgentLaunchSettingsMutation): Promise<void> =>
    enqueue(() =>
      write(mutation, (before, after) =>
        notify(before.agentPermission, after.agentPermission, mutation, follow)
      )
    )
  if (read.kind === 'loading') {
    return <AgentLaunchSettingsLoading />
  }
  const updateHost = t(
    'settings.agents.updateHost',
    'Update this server to edit its agent launch settings.'
  )
  const readFailed = t(
    'settings.agents.readFailed',
    'Couldn’t read agent settings. Check the host connection and try again.'
  )
  if (read.kind !== 'ready') {
    return (
      <div
        data-agent-settings-state={read.kind}
        className="space-y-2 text-sm text-muted-foreground"
      >
        <p>{read.kind === 'unsupported' ? updateHost : readFailed}</p>
        {read.kind === 'failed' ? (
          <Button type="button" variant="ghost" size="xs" onClick={() => void refresh()}>
            {t('auto.components.settings.AgentsPane.retryDetection', 'Retry')}
          </Button>
        ) : null}
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <fieldset className="min-w-0 space-y-10">
        <AgentLaunchSettingsCatalog
          settings={read.settings}
          remotePresets={
            read.presets
              ? {
                  settings: {
                    ...hostAgentLaunchSettingsSource(read.settings),
                    agentLaunchPresets: read.presets
                  },
                  updatePresets: (change) =>
                    enqueue(async () => {
                      const latest = currentRead.current
                      if (latest.kind !== 'ready' || !latest.presets || latest.presetsStale) {
                        throw new Error('agent_launch_settings_unavailable')
                      }
                      await write({
                        type: 'presets',
                        expected: latest.presets,
                        items: change(latest.presets)
                      })
                    })
                }
              : read.settings.presetsSupported
                ? readFailed
                : updateHost
          }
          mutate={mutate}
          detectionTarget={detectionTarget}
          hostName={hostName}
          renderPermissions={renderPermissions}
          autoSupported={read.autoSupported}
          choicesSupported={read.choicesSupported}
          nativeChatPermissionsSupported={read.nativeChatPermissionsSupported}
          chatOwnSupported={read.chatOwnSupported}
          refreshSettings={() => void refresh()}
        />
      </fieldset>
      {saveFailed || read.presetsStale ? (
        <p role="alert" className="text-xs text-destructive">
          {read.presetsStale
            ? t(
                'auto.components.settings.pluginInstallAction.catalogChanged',
                'The catalog changed. Refresh and try again.'
              )
            : t(
                'settings.agents.saveFailed',
                'Couldn’t save agent settings. Check the host connection and try again.'
              )}
          <Button type="button" variant="ghost" size="xs" onClick={() => void refresh()}>
            {t('auto.components.settings.AgentsPane.0d9e293a02', 'Refresh')}
          </Button>
        </p>
      ) : null}
    </div>
  )
}
