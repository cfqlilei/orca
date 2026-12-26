import { AgentLaunchSettingsMutation } from '../../rpc-contract/agent-launch/agent-launch-settings-params'
import { describe, expect, it } from 'vitest'
import {
  agentPickerDraft,
  agentPickerEntriesFromRows,
  agentPickerLaunchInputs
} from '../picker/agent-launch-picker'
import {
  agentLaunchPresetDirectory,
  hostAgentLaunchPresets,
  withAgentLaunchPresets,
  setAgentLaunchPresetsHidden,
  hiddenBuiltinAgents
} from './agent-launch-preset-catalog'
import { AgentLaunch, AgentLaunchReplay } from '../../rpc-contract/agent-launch/agent-launch-params'
import { computeAgentLaunchFingerprint } from '../contracts/agent-launch-operation'
import { TUI_AGENT_AUTO_PICK_ORDER } from '../catalog/tui-agent-selection'
import { tokenizeStartupCommand } from '../startup/tui-agent-startup-shell'
import {
  applyAgentLaunchPreset,
  assertAgentLaunchPresets,
  isValidAgentLaunchPresetCommand,
  copyAgentLaunchPreset,
  listAgentLaunchPresets,
  type AgentLaunchPreset
} from './agent-launch-presets'
import { projectAgentLaunchProfile } from './agent-launch-profile'

const claude: AgentLaunchPreset = { id: 'claude', agent: 'claude' }
const glm: AgentLaunchPreset = {
  id: 'custom-glm',
  agent: 'claude',
  name: 'Claude GLM',
  command: 'claude',
  args: '--dangerously-skip-permissions --model "glm-5.3[1m]"'
}

describe('智能体启动配置', () => {
  it('未配置目录沿用宿主启用状态，显式空目录和自定义项保持原义', () => {
    const directory = hostAgentLaunchPresets({ disabledTuiAgents: ['gemini'] })
    const rows = withAgentLaunchPresets(
      [
        { kind: 'cli', agent: 'claude' },
        { kind: 'cli', agent: 'codex' },
        { kind: 'cli', agent: 'gemini' }
      ],
      ['claude', 'codex', 'gemini'],
      directory
    )
    expect(rows.map(({ agent }) => agent).sort()).toEqual(['claude', 'codex'])
    expect(withAgentLaunchPresets([], [], directory)).toEqual([])
    expect(hostAgentLaunchPresets({})).toContainEqual({
      id: 'codex',
      agent: 'codex',
      hidden: false
    })
    expect(hostAgentLaunchPresets({ agentLaunchPresets: [] })).toEqual([])
    const saved = [glm, { ...claude, hidden: true }]
    expect(hostAgentLaunchPresets({ agentLaunchPresets: saved })).toEqual(saved)
  })

  it('保存后保持混排和显隐，追加新增内置项，不按基础类型去重', () => {
    const saved = [glm, { ...claude, hidden: true }, { id: 'codex', agent: 'codex' }]
    const restored = JSON.parse(JSON.stringify(saved))
    const all = listAgentLaunchPresets(restored, true).map((item) => item.id)
    expect(all.slice(0, 3)).toEqual(['custom-glm', 'claude', 'codex'])
    expect(all).toHaveLength(TUI_AGENT_AUTO_PICK_ORDER.length + 1)
    expect(listAgentLaunchPresets(restored).map((item) => item.id)).toEqual(['custom-glm', 'codex'])
    expect(listAgentLaunchPresets(undefined)).toEqual([])
    expect(listAgentLaunchPresets([])).toEqual([])
    expect(listAgentLaunchPresets(undefined, true).map((item) => item.id)).toEqual(
      TUI_AGENT_AUTO_PICK_ORDER
    )
    expect(hiddenBuiltinAgents(restored)).toEqual(expect.arrayContaining(['claude', 'gemini']))
    expect(hiddenBuiltinAgents(restored)).not.toContain('codex')
  })

  it('显隐仅修改目标标志，保留排序、命令和启动参数', () => {
    const saved = [glm, claude]
    const hidden = setAgentLaunchPresetsHidden(saved, true)
    expect(hidden).toEqual(saved.map((item) => ({ ...item, hidden: true })))
    expect(listAgentLaunchPresets(hidden)).toEqual([])
    const single = setAgentLaunchPresetsHidden(hidden, false, glm.id)
    expect(listAgentLaunchPresets(single)).toEqual([{ ...glm, hidden: false }])
    const shown = setAgentLaunchPresetsHidden(single, false)
    expect(shown).toEqual(saved.map((item) => ({ ...item, hidden: false })))
    expect(setAgentLaunchPresetsHidden(shown, false)).toEqual(shown)
    expect(saved[0].hidden).toBeUndefined()
  })

  it('复制隐藏项默认显示，仍拒绝空名称', () => {
    const source = { ...glm, hidden: true }
    const copy = copyAgentLaunchPreset({}, source, 'copy', '副本')
    expect(listAgentLaunchPresets([copy])).toEqual([copy])
    expect(() => copyAgentLaunchPreset({}, source, 'copy', ' ')).toThrow()
  })

  it('复制启动快照后不跟随基础命令、模型或权限变化', () => {
    const snapshot = copyAgentLaunchPreset(
      {
        agentCmdOverrides: { claude: 'custom-claude' },
        agentDefaultArgs: { claude: '--verbose' },
        agentLaunchChoices: { claude: { model: 'sonnet' } },
        agentPermissionDefault: 'own'
      },
      claude,
      'custom-sonnet',
      'Sonnet'
    )
    const current = {
      agentLaunchPresets: [snapshot],
      agentCmdOverrides: { claude: 'new-claude' },
      agentPermissionDefault: 'full-access' as const,
      agentLaunchChoices: { claude: { model: 'opus' } }
    }
    const launch = applyAgentLaunchPreset(current, 'claude', snapshot.id)
    expect(launch.agentCmdOverrides?.claude).toBe('custom-claude')
    const { args } = projectAgentLaunchProfile('claude', launch, { target: 'terminal' })
    expect(tokenizeStartupCommand(args, 'posix')).toMatchObject({
      ok: true,
      tokens: ['--model', 'sonnet', '--verbose']
    })
    expect(current.agentCmdOverrides.claude).toBe('new-claude')
    expect(applyAgentLaunchPreset(current, 'claude')).toEqual(current)
  })

  it('复制自定义项保留独立参数，同名按标识启动，模型和权限只出现一次', () => {
    const copy = copyAgentLaunchPreset({}, glm, 'custom-copy', 'Claude GLM')
    expect(copy).toMatchObject({ ...glm, id: 'custom-copy' })
    const settings = {
      agentLaunchPresets: [{ ...glm, args: '' }, copy],
      agentDefaultArgs: { claude: '--model opus' },
      agentPermissionDefault: 'full-access' as const
    }
    const launch = applyAgentLaunchPreset(settings, 'claude', copy.id)
    const { args } = projectAgentLaunchProfile('claude', launch, { target: 'terminal' })
    const parsed = tokenizeStartupCommand(args, 'posix')
    expect(parsed.ok && parsed.tokens.toSorted()).toEqual([
      '--dangerously-skip-permissions',
      '--model',
      'glm-5.3[1m]'
    ])
    const empty = applyAgentLaunchPreset(settings, 'claude', glm.id)
    expect(projectAgentLaunchProfile('claude', empty, { target: 'terminal' }).args).toBe('')
  })

  it('拒绝空名称、已删除、已隐藏和基础类型不匹配的配置', () => {
    expect(() => copyAgentLaunchPreset({}, claude, 'custom-blank', '  ')).toThrow()
    expect(() => applyAgentLaunchPreset({}, 'claude', glm.id)).toThrow()
    expect(() =>
      applyAgentLaunchPreset({ agentLaunchPresets: [{ ...glm, hidden: true }] }, 'claude', glm.id)
    ).toThrow()
    expect(() => applyAgentLaunchPreset({ agentLaunchPresets: [glm] }, 'codex', glm.id)).toThrow()
  })
})

describe('宿主配置边界', () => {
  it('配对客户端目录仅保留标识、名称、基础类型与显隐', () => {
    const directory = agentLaunchPresetDirectory([glm, { ...claude, hidden: true }])
    expect(JSON.parse(JSON.stringify(directory))).toEqual([
      { agent: 'claude', id: glm.id, name: glm.name },
      { agent: 'claude', id: 'claude', hidden: true }
    ])
  })

  it.each([
    { command: '' },
    { command: 'claude ; echo invalid' },
    { args: undefined },
    { args: '--model "invalid' }
  ])('拒绝无效启动快照 %j', (invalid) => {
    const settings = { agentLaunchPresets: [{ ...glm, ...invalid }] }
    expect(() => applyAgentLaunchPreset(settings, 'claude', glm.id)).toThrow()
  })

  it('同一启动重放保留配置身份，不同配置不能复用响应', () => {
    const request = {
      agent: 'claude',
      target: { kind: 'existing', worktree: 'id:wt' },
      operationId: '1766300000000-0123456789abcdef0123456789abcdef',
      presetId: glm.id
    }
    const launch = AgentLaunch.parse(request)
    const replay = AgentLaunchReplay.parse(request)
    expect(launch.presetId).toBe(glm.id)
    expect(replay.presetId).toBe(glm.id)
    expect(computeAgentLaunchFingerprint(launch)).toEqual(computeAgentLaunchFingerprint(replay))
    expect(computeAgentLaunchFingerprint(launch)).not.toEqual(
      computeAgentLaunchFingerprint({ ...replay, presetId: 'another' })
    )
    expect(AgentLaunch.safeParse({ ...request, presetId: '' }).success).toBe(false)
  })
})

describe('配置写入与选择身份', () => {
  it('允许同名不同标识及正常开关，不允许覆盖内置项或重复标识', () => {
    const copy = { ...glm, id: 'other', hidden: false }
    expect(() => assertAgentLaunchPresets([claude, { ...glm, hidden: true }, copy])).not.toThrow()
    for (const rows of [
      [glm, glm],
      [{ ...glm, id: 'codex' }],
      [{ ...claude, command: 'override' }],
      [{ ...glm, name: ' ' }],
      [{ ...glm, args: '--model\0invalid' }],
      [{ ...glm, hidden: 'false' }],
      [{ ...glm, agent: 'unknown' }],
      [null],
      {}
    ]) {
      expect(() => assertAgentLaunchPresets(JSON.parse(JSON.stringify(rows)))).toThrow()
    }
    expect(isValidAgentLaunchPresetCommand('claude', '')).toBe(true)
    expect(isValidAgentLaunchPresetCommand('claude && extra', '')).toBe(false)
  })

  it('未配置时隐藏基础菜单，隐藏或主机缺少 CLI 时不生成独立入口', () => {
    const rows = [{ kind: 'chat' as const, agent: 'claude' as const }]
    expect(withAgentLaunchPresets(rows, null, undefined)).toEqual([])
    expect(withAgentLaunchPresets(rows, ['claude'], [])).toEqual([])
    const hidden = { ...claude, hidden: true }
    expect(withAgentLaunchPresets(rows, ['claude'], [hidden, { ...glm, hidden: true }])).toEqual([])
    expect(withAgentLaunchPresets(rows, null, [hidden, glm])).toEqual([])
    expect(withAgentLaunchPresets(rows, ['codex'], [hidden, glm])).toEqual([])
    expect(withAgentLaunchPresets([], ['claude'], [glm])).toEqual([])
  })

  it('桌面启动按标识区分同名同基础类型的选项，不泄漏基础模型参数', () => {
    const rows = withAgentLaunchPresets(
      [
        { kind: 'chat', agent: 'claude', executionHostId: 'local' },
        { kind: 'cli', agent: 'codex' }
      ],
      ['claude', 'codex'],
      [glm, { id: 'codex', agent: 'codex' }, { ...glm, id: 'other' }, { ...claude, hidden: true }]
    )
    expect(rows[0]).toMatchObject({ kind: 'cli', executionHostId: 'local', presetName: glm.name })
    const entries = agentPickerEntriesFromRows(
      rows,
      ['claude', 'codex'],
      () => ({ terminal: { model: 'opus' }, structured: {} }),
      (agent) => agent,
      'codex'
    )
    expect(entries.map((item) => item.presetId ?? item.agent)).toEqual([glm.id, 'codex', 'other'])
    expect(agentPickerLaunchInputs(agentPickerDraft(entries[2]), entries[2])).toEqual({
      presetId: 'other'
    })
  })
})

it('远端启动配置写入需要原始快照、合法智能体和完整字段边界', () => {
  const message = { type: 'presets', expected: [claude], items: [glm, claude] }
  expect(AgentLaunchSettingsMutation.parse(message)).toEqual(message)
  for (const invalid of [
    { expected: undefined },
    { items: [{ ...glm, agent: 'unknown' }] },
    { items: [{ ...glm, command: 'invalid\0' }] },
    { items: [{ ...glm, env: {} }] }
  ]) {
    expect(AgentLaunchSettingsMutation.safeParse({ ...message, ...invalid }).success).toBe(false)
  }
})
