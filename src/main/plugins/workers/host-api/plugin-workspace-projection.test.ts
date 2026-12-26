import { describe, expect, it } from 'vitest'
import {
  pluginFrameEventPayload,
  pluginFrameWorkspaceContext,
  projectPluginWorkspaceContext
} from './plugin-workspace-projection'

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
    expect(payload).not.toHaveProperty('context.path')
    expect(payload).toHaveProperty('context.workspaceId', 'identity:wt2:local:i1')

    const rawPayload = pluginFrameEventPayload('workspace.changed', {
      context: projectPluginWorkspaceContext(rawContext, [], true)
    })
    expect(rawPayload).not.toHaveProperty('context.path')
    expect(rawPayload).not.toHaveProperty('context.workspaceId')
  })
})
