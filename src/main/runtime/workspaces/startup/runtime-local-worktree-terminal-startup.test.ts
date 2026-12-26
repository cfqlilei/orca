import { describe, expect, it, vi } from 'vitest'
import type { Worktree } from '../../../../shared/worktree/types'
import type { RuntimeTerminalCreate } from '../../../../shared/terminal/runtime/runtime-terminal-create-contract'
import type { TerminalCreateOptions } from '../../terminal/launch/terminal-create-options'
import { startRuntimeLocalWorktreeTerminals } from './runtime-local-worktree-terminal-startup'

const COLORS = { foreground: '#ffffff', background: '#282c34' }
const ATTRIBUTES = {
  foreground: [255, 255, 255],
  background: [40, 44, 52],
  cursor: [255, 255, 255],
  ansi: [[0, 0, 0]],
  colorSchemeMode: 'dark',
  cursorStyle: 'bar',
  cursorBlink: false
}

async function startWithTheme(request: {
  terminalColorQueryReplies?: typeof COLORS
  terminalViewAttributes?: typeof ATTRIBUTES
}) {
  const created: { selector: string; options: TerminalCreateOptions }[] = []
  const createTerminal = vi.fn(async (selector: string, options: TerminalCreateOptions) => {
    created.push({ selector, options })
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: startup reads only the handle and pane fields below.
    return {
      handle: 'term-1',
      tabId: 'tab-1',
      paneKey: 'tab-1:leaf-1',
      ptyId: 'pty-1',
      worktreeId: 'wt-1',
      title: null
    } as unknown as RuntimeTerminalCreate
  })
  const result = await startRuntimeLocalWorktreeTerminals({
    request: { activate: false, ...request },
    repo: { id: 'repo-1' },
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: startup reads only the workspace identity and path.
    worktree: { id: 'wt-1', path: '/repo/wt-1' } as unknown as Worktree,
    startup: { command: 'claude' },
    ports: {
      canSpawn: true,
      createTerminal,
      pasteDraft: () => {},
      sendFollowup: () => {},
      provision: async () => ({ setupSpawned: false, setupTerminalHandle: null }),
      activate: () => {}
    }
  })
  return { result, created }
}

describe('worktree startup terminal launcher theme', () => {
  it('pins the request launcher theme on the startup terminal', async () => {
    const { result, created } = await startWithTheme({
      terminalColorQueryReplies: COLORS,
      terminalViewAttributes: ATTRIBUTES
    })
    expect(result.didSpawnStartup).toBe(true)
    expect(created[0]?.selector).toBe('id:wt-1')
    expect(created[0]?.options.terminalColorQueryReplies).toEqual(COLORS)
    expect(created[0]?.options.terminalViewAttributes).toEqual(ATTRIBUTES)
  })

  it('leaves theme options absent when the request has none', async () => {
    const { created } = await startWithTheme({})
    expect(created[0]?.options).not.toHaveProperty('terminalColorQueryReplies')
    expect(created[0]?.options).not.toHaveProperty('terminalViewAttributes')
  })
})
