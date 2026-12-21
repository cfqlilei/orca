import { describe, expect, it, vi } from 'vitest'
import type { RpcContext } from '../../core'
import { agentLaunchFolderWorkspaceCreator } from './agent-launch-folder-workspace-creation'
import { agentLaunchWorkspaceFactory } from './agent-launch-worktree-creation'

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

describe('agentLaunchWorkspaceFactory launcher theme', () => {
  it('forwards launcher theme params into createManagedWorktree', async () => {
    const createManagedWorktree = vi.fn(async () => ({
      worktree: { id: 'wt-1', path: '/repo/wt-1', displayName: 'feature' },
      startupTerminal: { spawned: true, handle: 'term-1', paneKey: 'tab-1:leaf-1' }
    }))
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the factory reads only showRepo and createManagedWorktree here.
    const context = {
      runtime: {
        showRepo: vi.fn(async () => ({ id: 'repo-1', path: '/repo', connectionId: null })),
        createManagedWorktree
      }
    } as unknown as RpcContext

    await agentLaunchWorkspaceFactory(context, 'pi').createWorktree({
      create: { repo: 'id:repo-1', name: 'feature' },
      startupAgent: 'pi',
      terminalColorQueryReplies: COLORS,
      terminalViewAttributes: ATTRIBUTES
    })

    expect(createManagedWorktree).toHaveBeenCalledWith(
      expect.objectContaining({
        terminalColorQueryReplies: COLORS,
        terminalViewAttributes: ATTRIBUTES
      })
    )
  })

  it('forwards launcher theme params into createFolderWorkspace', async () => {
    const createFolderWorkspace = vi.fn(async () => ({
      folderWorkspace: { id: 'fw-1' },
      startupTerminal: { spawned: true, handle: 'term-1', paneKey: 'tab-1:leaf-1' }
    }))
    const showTerminalWorkspaceLaunchScope = vi.fn(async () => ({
      id: 'folder:fw-1',
      path: '/repo/fw-1',
      connectionId: null
    }))
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the creator reads only createFolderWorkspace and workspace scope here.
    const context = {
      runtime: { createFolderWorkspace, showTerminalWorkspaceLaunchScope }
    } as unknown as RpcContext

    const createFolder = agentLaunchFolderWorkspaceCreator(context, 'pi')
    if (!createFolder) {
      throw new Error('expected folder workspace creator')
    }
    await createFolder({
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the stubbed runtime ignores the create payload.
      create: { projectGroupId: 'group-1' } as never,
      startupAgent: undefined,
      terminalColorQueryReplies: COLORS,
      terminalViewAttributes: ATTRIBUTES
    })

    expect(createFolderWorkspace).toHaveBeenCalledWith(
      expect.objectContaining({
        terminalColorQueryReplies: COLORS,
        terminalViewAttributes: ATTRIBUTES
      })
    )
  })
})
