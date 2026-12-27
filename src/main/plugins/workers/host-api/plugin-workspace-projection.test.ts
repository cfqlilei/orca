import { describe, expect, it } from 'vitest'
import {
  pluginFrameEventPayload,
  pluginFrameWorkspaceContext,
  pluginWorkspaceTerminal,
  projectPluginWorkspaceAgents,
  projectPluginWorkspaceContext
} from './plugin-workspace-projection'

const restored = {
  handle: 'term_restored',
  title: 'claude',
  tabId: 'pty:p1',
  leafId: 'pty:p1',
  recordedPaneKey: 'tab1:leaf1'
}
const row = {
  paneKey: 'tab1:leaf1',
  worktreeId: 'wt1',
  terminalHandle: 'term_before_restart',
  state: 'done' as const,
  stateStartedAt: 1
}

describe('projectPluginWorkspaceAgents', () => {
  it('names an unshown restored terminal by its recorded pane, unless a shown terminal holds it or another restored one claims it', () => {
    const terminalIds = (terminals: (typeof restored)[]) =>
      projectPluginWorkspaceAgents('wt1', terminals.map(pluginWorkspaceTerminal), [row]).map(
        (agent) => agent.terminalId
      )

    expect(terminalIds([restored])).toEqual(['term_restored'])
    expect(
      terminalIds([restored, { ...restored, handle: 'term_shown', tabId: 'tab1', leafId: 'leaf1' }])
    ).toEqual(['term_shown'])
    expect(terminalIds([restored, { ...restored, handle: 'term_other' }])).toEqual([null])
  })
})

describe('projectPluginWorkspaceContext / frame stripping', () => {
  const context = {
    worktreeId: 'repo::/work/app',
    identityKey: 'wt2:local:i1',
    path: '/work/app',
    branch: 'main',
    displayName: 'app'
  }
  const rawContext = {
    worktreeId: 'repo::/work/app',
    path: '/work/app',
    branch: 'main',
    displayName: 'app'
  }

  it('adds path only to a worker that asked for it and strips it from frames and events', () => {
    expect(projectPluginWorkspaceContext(context, [], true)).toMatchObject({ path: '/work/app' })
    expect(projectPluginWorkspaceContext(context, [])).not.toHaveProperty('path')
    expect(projectPluginWorkspaceContext(null, [], true)).toBeNull()
    expect(projectPluginWorkspaceContext({ ...context, path: '' }, [], true)).not.toHaveProperty(
      'path'
    )

    const framed = pluginFrameWorkspaceContext(projectPluginWorkspaceContext(context, [], true))
    expect(framed).not.toHaveProperty('path')
    expect(framed).toMatchObject({ workspaceId: 'identity:wt2:local:i1' })

    const rawFramed = pluginFrameWorkspaceContext(
      projectPluginWorkspaceContext(rawContext, [], true)
    )
    expect(rawFramed).not.toHaveProperty('path')
    expect(rawFramed).not.toHaveProperty('workspaceId')

    const folderContext = {
      ...context,
      worktreeId: 'folder:notes',
      identityKey: undefined,
      path: '/work/notes'
    }
    const folderFramed = pluginFrameWorkspaceContext(
      projectPluginWorkspaceContext(folderContext, [], true)
    )
    expect(folderFramed).not.toHaveProperty('path')
    expect(folderFramed).toMatchObject({ workspaceId: 'folder:notes' })

    const payload = pluginFrameEventPayload('workspace.changed', {
      context: projectPluginWorkspaceContext(context, [], true)
    })
    expect(payload).toHaveProperty('context')
    expect(payload).not.toHaveProperty('context.path')
    expect(payload).toHaveProperty('context.workspaceId', 'identity:wt2:local:i1')

    const rawPayload = pluginFrameEventPayload('workspace.changed', {
      context: projectPluginWorkspaceContext(rawContext, [], true)
    })
    expect(rawPayload).toHaveProperty('context')
    expect(rawPayload).not.toHaveProperty('context.path')
    expect(rawPayload).not.toHaveProperty('context.workspaceId')
  })
})
