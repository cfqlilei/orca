import { expect, it } from 'vitest'
import { RuntimeClientSettingsController } from '../../client/settings/runtime-client-settings'
import { getDefaultSettings } from '../../../../shared/orca-profiles/constants'
import { resolveAgentStartupPlanInputs } from '../../../../shared/agent-launch/startup/agent-startup-plan-inputs'
import { tokenizeStartupCommand } from '../../../../shared/agent-launch/startup/tui-agent-startup-shell'
import { buildExecutionHostAgentStartupPlan } from '../../../opencode/model-launch/opencode-model-startup-plan'
import {
  buildWorktreeStartupForAgent,
  buildWorktreeStartupForDraft,
  resolveWorktreeCreateAgentStartup
} from './runtime-worktree-agent-startup'

const preset = {
  id: 'custom-glm',
  name: 'GLM',
  agent: 'claude' as const,
  command: 'custom-claude',
  args: '--dangerously-skip-permissions --model "glm-5.3[1m]"'
}
const settings = {
  workspaceDir: process.cwd(),
  nestWorkspaces: false,
  refreshLocalBaseRefOnWorktreeCreate: false,
  branchPrefix: '',
  branchPrefixCustom: '',
  agentLaunchPresets: [preset],
  agentLaunchChoices: { claude: { model: 'opus' } },
  agentDefaultArgs: { claude: '--model sonnet' },
  agentPermissionDefault: 'full-access' as const
}
const runtime = {
  platform: 'linux' as const,
  shell: 'posix' as const,
  launchRuntime: {
    platform: 'linux' as const,
    pty: { shellOverride: undefined, terminalWindowsWslDistro: null }
  }
}
const launch = {
  presetId: preset.id,
  settings,
  agentArgs: '--model sonnet',
  sessionOptions: { model: 'opus' }
}

/** 检查主机实际交给终端的参数。 */
function expectPresetCommand(command: string | undefined) {
  const parsed = tokenizeStartupCommand(command ?? '', 'posix')
  expect(parsed.ok && parsed.tokens[0]).toBe('custom-claude')
  expect(parsed.ok && parsed.tokens.slice(1).toSorted()).toEqual([
    '--dangerously-skip-permissions',
    '--model',
    'glm-5.3[1m]'
  ])
}

it('终端按配置标识生成命令，不重复应用基础模型和权限', async () => {
  const inputs = resolveAgentStartupPlanInputs({
    ...launch,
    ...runtime,
    agent: 'claude',
    isRemote: false
  })
  const plan = await buildExecutionHostAgentStartupPlan({ inputs, prompt: '', cwd: process.cwd() })
  expectPresetCommand(plan?.launchCommand)
})

it('工作区创建与草稿启动均保留自定义命令及原生智能体身份', async () => {
  const environment = { settings, repo: { path: process.cwd() }, getLaunchRuntime: () => runtime }
  const created = await resolveWorktreeCreateAgentStartup(
    { startupAgent: 'claude', startupPresetId: preset.id },
    (agent, prompt, launchPreferences, inputs) =>
      buildWorktreeStartupForAgent({
        ...environment,
        ...inputs,
        agent,
        prompt,
        launchPreferences,
        toSessionOptions: () => launch.sessionOptions
      })
  )
  expect(created?.agent).toBe('claude')
  expectPresetCommand(created?.startup.command)
  const draft = await buildWorktreeStartupForDraft({
    ...environment,
    ...launch,
    draft: 'draft',
    requestedAgent: 'claude'
  })
  expect(draft?.agent).toBe('claude')
  expect(draft?.startup.command).toContain('custom-claude')
  expect(draft?.startup.command).toContain('glm-5.3[1m]')
})

it('宿主设置与启动设置都提供同一脱敏目录，保留顺序和显隐', () => {
  const hidden = { id: 'claude', agent: 'claude' as const, hidden: true }
  const stored = { ...getDefaultSettings(process.cwd()), agentLaunchPresets: [preset, hidden] }
  const controller = new RuntimeClientSettingsController({ getSettings: () => stored })
  const directory = [{ id: preset.id, agent: preset.agent, name: preset.name }, hidden]
  for (const view of [controller.get(), controller.getAgentLaunch()]) {
    expect(view.agentLaunchPresets).toEqual(directory)
    expect(JSON.stringify(view)).not.toContain(preset.command)
    expect(JSON.stringify(view)).not.toContain('glm-5.3[1m]')
  }
  expect(stored.agentLaunchPresets[0]).toEqual(preset)
})
