import { defineMethod } from '../../core'
import { editableHostAgentLaunchPresets } from '../../../../../shared/agent-launch/choices/agent-launch-preset-catalog'
import { AgentLaunchSettingsMutation } from '../../../../../shared/rpc-contract/agent-launch/agent-launch-settings-params'

/** 普通目录仅含展示字段，读取完整命令需要与保存相同的权限。 */
export const CLIENT_AGENT_LAUNCH_METHODS = [
  defineMethod({
    name: 'settings.getAgentLaunch',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: (_params, { runtime }) => ({ settings: runtime.clientSettings.getAgentLaunch() })
  }),
  defineMethod({
    name: 'settings.getAgentLaunchPresets',
    permission: 'settings-write',
    share: 'not-shared',
    params: null,
    handler: (_params, { runtime }) => ({
      items: editableHostAgentLaunchPresets(runtime.requireStore().getSettings())
    })
  }),
  defineMethod({
    name: 'settings.mutateAgentLaunch',
    permission: 'settings-write',
    share: 'not-shared',
    params: AgentLaunchSettingsMutation,
    handler: async (params, { runtime }) => ({
      settings: await runtime.clientSettings.mutateAgentLaunch(params)
    })
  })
]
