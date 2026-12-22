import {
  requestServerAgentPolicy,
  withServerAgentPolicy
} from '../../../session/agent-launch/mobile-new-tab-settings-operations'
import {
  optionalSettingsRead,
  settingsRead
} from '../../../settings/mobile-settings-read-operations'
import type { RpcClient } from '../../../transport/rpc/rpc-client-contract'
import type { NewWorktreeRuntimeSettings } from './new-worktree-agent-selection'

/** 打开工作区和提交前复用相同的宿主配置读取逻辑，保留原接口对空响应的区别。 */
export async function workspaceAgentSettings(client: RpcClient, stage: 'open' | 'submit') {
  const operation = stage === 'open' ? optionalSettingsRead : settingsRead
  const [reply, readPolicy] = await Promise.all([
    operation.request(client),
    requestServerAgentPolicy(client)
  ])
  const settings = operation.interpret(reply)
  if (!settings.accepted) {
    return null
  }
  const value = withServerAgentPolicy(settings.value, readPolicy())
  const result: (NewWorktreeRuntimeSettings & { visibleTaskProviders?: unknown }) | null =
    value && typeof value === 'object' ? value : null
  return { value: result }
}
