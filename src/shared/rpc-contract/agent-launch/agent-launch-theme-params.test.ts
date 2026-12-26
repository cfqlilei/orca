import { describe, expect, it } from 'vitest'
import { computeAgentLaunchFingerprint } from '../../agent-launch/contracts/agent-launch-operation'
import { AgentLaunch, AgentLaunchReplay } from './agent-launch-params'

const THEME_FIELDS = {
  terminalColorQueryReplies: { foreground: '#ffffff', background: '#282c34' },
  terminalViewAttributes: {
    foreground: [255, 255, 255],
    background: [40, 44, 52],
    cursor: [255, 255, 255],
    ansi: [[0, 0, 0]],
    colorSchemeMode: 'dark',
    cursorStyle: 'bar',
    cursorBlink: false
  }
}
const BASE = {
  agent: 'codex' as const,
  target: { kind: 'existing' as const, worktree: 'id:wt' },
  operationId: '1766300000000-0123456789abcdef0123456789abcdef'
}

describe('agent.launch launcher theme params', () => {
  it('accepts and keeps theme fields on launch and replay', () => {
    const parsed = AgentLaunch.parse({ ...BASE, ...THEME_FIELDS })
    expect(parsed.terminalColorQueryReplies).toEqual(THEME_FIELDS.terminalColorQueryReplies)
    expect(parsed.terminalViewAttributes).toEqual(THEME_FIELDS.terminalViewAttributes)
    expect(AgentLaunchReplay.parse({ ...BASE, ...THEME_FIELDS }).terminalColorQueryReplies).toEqual(
      THEME_FIELDS.terminalColorQueryReplies
    )
  })

  it('rejects malformed reply colors', () => {
    expect(
      AgentLaunch.safeParse({
        ...BASE,
        terminalColorQueryReplies: { background: 7 }
      }).success
    ).toBe(false)
  })

  it('keeps theme fields outside the launch fingerprint', () => {
    expect(computeAgentLaunchFingerprint({ ...BASE, ...THEME_FIELDS })).toBe(
      computeAgentLaunchFingerprint(BASE)
    )
  })
})
