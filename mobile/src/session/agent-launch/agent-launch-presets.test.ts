import { expect, it } from 'vitest'
import { MOBILE_AGENT_CATALOG, mobileAgentCatalog } from '../../agents/mobile-agent-catalog'
import { buildMobileNewTabAgentOptions } from './mobile-new-tab-agent-options'
import { agentLaunchExistingParams } from './agent-launch-request'
import { resolveNewWorktreeAgentSelection } from '../../new-workspace/creation/runtime/new-worktree-agent-selection'

const first = { agent: 'claude' as const, id: 'first', name: 'GLM' }
const last = { ...first, id: 'last' }
const runtimeSettings = {
  defaultTuiAgent: 'codex' as const,
  agentLaunchPresets: [
    first,
    { agent: 'codex' as const, id: 'codex' },
    { agent: 'claude' as const, id: 'claude', hidden: true },
    last
  ]
}
const detectedAgentIds = new Set(['claude', 'codex'])

it('手机终端按宿主顺序选择同名配置，重放请求只携带配置标识及基础类型', () => {
  const options = buildMobileNewTabAgentOptions(runtimeSettings, detectedAgentIds)
  expect(options.map((row) => row.presetId ?? row.agent)).toEqual(['first', 'codex', 'last'])
  const request = agentLaunchExistingParams({
    ...options[2],
    worktreeId: 'wt',
    operationId: '1766300000000-0123456789abcdef0123456789abcdef'
  })
  expect(request).toMatchObject({ agent: 'claude', presetId: 'last' })
  expect(request).not.toHaveProperty('agentArgs')
})

it('手机工作区显式选择后保留配置，目录刷新移除时不能误启另一份配置', () => {
  const selection = {
    visible: true,
    selectedAgent: { id: first.agent, presetId: last.id, label: last.name },
    agentOverridden: true,
    detectedAgentIds,
    runtimeSettings
  }
  expect(resolveNewWorktreeAgentSelection(selection).selectedAgent.presetId).toBe(last.id)
  const stale = resolveNewWorktreeAgentSelection({
    ...selection,
    runtimeSettings: { agentLaunchPresets: [first] }
  })
  expect(stale.selectedAgent.id).toBe('__blank__')
})

it('手机启动目录默认隐藏，保留图标和快捷命令所需的完整元数据', () => {
  expect(MOBILE_AGENT_CATALOG.some((item) => item.id === 'claude')).toBe(true)
  expect(mobileAgentCatalog()).toEqual([])
  expect(buildMobileNewTabAgentOptions(runtimeSettings, null)).toEqual([])
  for (const settings of [
    undefined,
    {},
    { agentLaunchPresets: [] },
    {
      agentLaunchPresets: runtimeSettings.agentLaunchPresets.map((item) => ({
        ...item,
        hidden: true
      }))
    }
  ]) {
    expect(buildMobileNewTabAgentOptions(settings, detectedAgentIds)).toEqual([])
  }
  expect(
    buildMobileNewTabAgentOptions({ agentLaunchPresets: [first] }, detectedAgentIds).map(
      (item) => item.presetId
    )
  ).toEqual(['first'])
})
