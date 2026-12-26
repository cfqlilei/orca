import { agentLaunchSettingsRollbackUpdates } from '../../terminal/launch/agent-launch-settings-rollback'
import { editableHostAgentLaunchPresets } from '../../../../shared/agent-launch/choices/agent-launch-preset-catalog'
import { AgentLaunchSettingsMutation } from '../../../../shared/rpc-contract/agent-launch/agent-launch-settings-params'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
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

function presetHost() {
  let stored: GlobalSettings = {
    ...getDefaultSettings(process.cwd()),
    disabledTuiAgents: ['claude']
  }
  const controller = new RuntimeClientSettingsController({
    getSettings: () => stored,
    updateSettings: (updates: Partial<GlobalSettings>) => (stored = { ...stored, ...updates }),
    runDurableMutation: <T>(mutate: () => { value: T }) => Promise.resolve(mutate().value)
  })
  return { controller, read: () => editableHostAgentLaunchPresets(stored) }
}

it('授权编辑按宿主独立持久化，旧快照与无效输入不能覆盖已保存的命令', async () => {
  const first = presetHost()
  const other = presetHost()
  expect(first.controller.getAgentLaunch().presetsSupported).toBe(true)
  const before = first.read()
  expect(before.find((row) => row.id === 'claude')?.hidden).toBe(true)
  const rows = [preset, ...before]
  const save = (expected: typeof before, items: typeof rows) =>
    first.controller.mutateAgentLaunch(
      AgentLaunchSettingsMutation.parse({ type: 'presets', expected, items })
    )
  const saved = await save(before, rows)
  expect(saved.agentLaunchPresets?.[0]).not.toHaveProperty('command')
  expect(first.read()).toEqual(rows)
  expect(other.read()).toEqual(before)
  await expect(save(before, [])).rejects.toThrow('agent_launch_presets_changed')
  const stale = [{ ...preset, args: '--model previous' }, ...before]
  await expect(save(stale, [])).rejects.toThrow('agent_launch_presets_changed')
  await expect(save(rows, [preset, preset])).rejects.toThrow()
  expect(first.read()).toEqual(rows)
  await save(rows, [])
  expect(first.read().every((row) => row.hidden)).toBe(true)
})

it('写盘失败回滚至未配置状态，不覆盖其后保存的目录', () => {
  const applied = { agentLaunchPresets: [preset] }
  const rollback = agentLaunchSettingsRollbackUpdates({}, applied, applied, applied)
  expect(rollback).toStrictEqual({ agentLaunchPresets: undefined })
  expect(
    agentLaunchSettingsRollbackUpdates({}, applied, { agentLaunchPresets: [] }, applied)
  ).toEqual({})
})

it('补齐内置项后恰好 1024 项仍能再次编辑，超限写入不得留下无法回传的快照', async () => {
  const host = presetHost()
  const builtins = host.read()
  const custom = Array.from({ length: 1024 }, (_, index) => ({ ...preset, id: `custom-${index}` }))
  const save = async (items: typeof builtins) =>
    host.controller.mutateAgentLaunch(
      AgentLaunchSettingsMutation.parse({ type: 'presets', expected: host.read(), items })
    )

  const atLimit = [...custom.slice(builtins.length), ...builtins]
  await save(atLimit)
  expect(host.read()).toEqual(atLimit)
  const edited = atLimit.map((item, index) => (index === 0 ? { ...item, name: 'Edited' } : item))
  await save(edited)
  expect(host.read()).toEqual(edited)

  // 原始列表未超限，但补齐内置项后会突破下一次写入的快照长度上限。
  await expect(save(custom)).rejects.toThrow()
  expect(host.read()).toEqual(edited)
})
