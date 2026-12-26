import { describe, expect, it } from 'vitest'
import { CreateTerminalTab } from './session-tabs-schemas-params'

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

describe('session.tabs.createTerminal launcher theme params', () => {
  it('keeps optional launcher theme fields verbatim', () => {
    const parsed = CreateTerminalTab.parse({ worktree: 'id:wt', ...THEME_FIELDS })
    expect(parsed.terminalColorQueryReplies).toEqual(THEME_FIELDS.terminalColorQueryReplies)
    expect(parsed.terminalViewAttributes).toEqual(THEME_FIELDS.terminalViewAttributes)
  })

  it('omits launcher theme fields when the caller sends none', () => {
    const parsed = CreateTerminalTab.parse({ worktree: 'id:wt' })
    expect(parsed.terminalColorQueryReplies).toBeUndefined()
    expect(parsed.terminalViewAttributes).toBeUndefined()
  })

  it('rejects malformed reply colors', () => {
    expect(
      CreateTerminalTab.safeParse({
        worktree: 'id:wt',
        terminalColorQueryReplies: { foreground: 42 }
      }).success
    ).toBe(false)
  })
})
