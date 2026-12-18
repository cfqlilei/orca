import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import { publishBots } from '@/lib/bot-catalog-snapshot'
import { makeTestBot } from '../../../../../shared/bots/bot.test-fixture'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { createWorktreeIdentity } from '../../../../../shared/worktree/identity'
import { openFolderWorkspace, openWorkspaceDiff } from './plugin-view-host-actions'

const REPO = 'repo-1'
const WORKTREE_A = `${REPO}::/work/a`
const WORKTREE_B = `${REPO}::/work/b`
const FOLDER = 'folder-f'

function seedVisitedWorktrees(): void {
  useAppStore.setState(useAppStore.getInitialState(), true)
  useAppStore.setState({
    activeView: 'terminal',
    worktreesByRepo: {
      [REPO]: [
        makeWorktree({ id: WORKTREE_A, repoId: REPO, path: '/work/a' }),
        makeWorktree({ id: WORKTREE_B, repoId: REPO, path: '/work/b' })
      ]
    },
    folderWorkspaces: [makeFolderWorkspace({ id: FOLDER, folderPath: '/work/f' })]
  })
  for (const worktreeId of [WORKTREE_A, WORKTREE_B]) {
    useAppStore.getState().setActiveWorktree(worktreeId)
    useAppStore.getState().recordWorktreeVisit(worktreeId)
  }
}

function openFolder() {
  return openFolderWorkspace({
    kind: 'open-folder-workspace',
    requestId: 'request-1',
    folderWorkspaceId: FOLDER
  })
}

describe('openFolderWorkspace', () => {
  beforeEach(seedVisitedWorktrees)
  afterEach(() => publishBots([]))

  it('records the folder in back/forward history so Back returns to the previous workspace', () => {
    expect(openFolder()).toEqual({ requestId: 'request-1', ok: true })

    const opened = useAppStore.getState()
    expect(opened.activeWorktreeId).toBe(folderWorkspaceKey(FOLDER))
    expect(opened.worktreeNavHistory.at(-1)).toBe(folderWorkspaceKey(FOLDER))

    opened.goBackWorktree()

    const back = useAppStore.getState()
    expect(back.activeWorktreeId).toBe(WORKTREE_B)
    expect(back.worktreeNavHistory[back.worktreeNavHistoryIndex]).toBe(WORKTREE_B)
  })

  it('fails the call when the folder path is blocked', async () => {
    vi.stubGlobal('window', {
      api: {
        folderWorkspaces: {
          getPathStatus: async () => ({ path: '/work/f', exists: false, reason: 'missing' })
        }
      }
    })
    try {
      await useAppStore
        .getState()
        .fetchFolderWorkspacePathStatus(
          { scope: 'folder-workspace', folderWorkspaceId: FOLDER },
          { runtimeEnvironmentId: null }
        )

      expect(openFolder()).toMatchObject({
        requestId: 'request-1',
        ok: false,
        code: 'action_failed'
      })
      expect(useAppStore.getState().activeWorktreeId).toBe(WORKTREE_B)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it("opens a bot's empty Home as the bot's page, without seeding a terminal", () => {
    publishBots([makeTestBot({ folderWorkspaceId: FOLDER })])

    expect(openFolder()).toEqual({ requestId: 'request-1', ok: true })

    const opened = useAppStore.getState()
    expect(opened.activeWorktreeId).toBe(folderWorkspaceKey(FOLDER))
    expect(opened.unifiedTabsByWorktree[folderWorkspaceKey(FOLDER)] ?? []).toHaveLength(0)
  })
})

// 配对远端把自身主机命名为 local，而插件按客户端的 runtime:<environment> 拼写身份；
// 同一 checkout 的实例号一致，窗口必须能识别这两种拼写。
describe('openWorkspaceDiff paired runtime identity', () => {
  const PAIRED_WORKTREE = `${REPO}::/work/remote`
  const PAIRED_WORKSPACE_ID = 'identity:wt2:runtime%3Aenv-1:inst-9'
  const COMPARE = {
    commitOid: 'a'.repeat(40),
    parentOid: 'b'.repeat(40),
    compareRef: 'c'.repeat(40),
    baseRef: 'b'.repeat(40)
  }

  function seedPairedWorktree(overrides: { runtimeOwnerEnvironmentId?: string } = {}): void {
    useAppStore.setState(useAppStore.getInitialState(), true)
    useAppStore.setState({
      worktreesByRepo: {
        [REPO]: [
          makeWorktree({
            id: PAIRED_WORKTREE,
            repoId: REPO,
            path: '/work/remote',
            identity: createWorktreeIdentity({
              worktreeId: PAIRED_WORKTREE,
              executionHostId: 'local',
              instanceId: 'inst-9'
            }),
            hostId: 'runtime:env-1',
            runtimeOwnerEnvironmentId:
              'runtimeOwnerEnvironmentId' in overrides
                ? overrides.runtimeOwnerEnvironmentId
                : 'env-1'
          })
        ]
      }
    })
  }

  function spyOpenDiff() {
    const readState = useAppStore.getState
    const openDiff = vi.fn<ReturnType<typeof useAppStore.getState>['openDiff']>()
    vi.spyOn(useAppStore, 'getState').mockImplementation(() => ({ ...readState(), openDiff }))
    return openDiff
  }

  function spyOpenCommitDiff() {
    const readState = useAppStore.getState
    const openCommitDiff = vi.fn<ReturnType<typeof useAppStore.getState>['openCommitDiff']>()
    vi.spyOn(useAppStore, 'getState').mockImplementation(() => ({
      ...readState(),
      openCommitDiff
    }))
    return openCommitDiff
  }

  beforeEach(() => seedPairedWorktree())
  afterEach(() => vi.restoreAllMocks())

  it('opens the WIP diff of a paired worktree named by the client runtime host', () => {
    const openDiff = spyOpenDiff()

    expect(
      openWorkspaceDiff({
        kind: 'open-diff',
        requestId: 'request-1',
        workspaceId: PAIRED_WORKSPACE_ID,
        repo: '',
        path: 'a.ts',
        source: { kind: 'worktree', staged: false }
      })
    ).toEqual({ requestId: 'request-1', ok: true })
    expect(openDiff).toHaveBeenCalledWith(
      PAIRED_WORKTREE,
      '/work/remote/a.ts',
      'a.ts',
      'typescript',
      false,
      { repoPath: '' }
    )
  })

  it('opens the commit diff of a paired worktree named by the client runtime host', () => {
    const openCommitDiff = spyOpenCommitDiff()

    expect(
      openWorkspaceDiff({
        kind: 'open-diff',
        requestId: 'request-1',
        workspaceId: PAIRED_WORKSPACE_ID,
        repo: '',
        path: 'a.ts',
        source: {
          kind: 'commit',
          compare: COMPARE,
          entry: { path: 'a.ts', status: 'modified' }
        }
      })
    ).toEqual({ requestId: 'request-1', ok: true })
    expect(openCommitDiff).toHaveBeenCalledWith(
      PAIRED_WORKTREE,
      '/work/remote',
      { path: 'a.ts', status: 'modified', oldPath: undefined },
      COMPARE,
      'typescript',
      { repoPath: '' }
    )
  })

  it('still resolves a local identity by its exact key', () => {
    useAppStore.setState({
      worktreesByRepo: {
        [REPO]: [
          makeWorktree({
            id: WORKTREE_A,
            repoId: REPO,
            path: '/work/a',
            identity: createWorktreeIdentity({
              worktreeId: WORKTREE_A,
              executionHostId: 'local',
              instanceId: 'inst-1'
            })
          })
        ]
      }
    })
    const openDiff = spyOpenDiff()

    expect(
      openWorkspaceDiff({
        kind: 'open-diff',
        requestId: 'request-1',
        workspaceId: 'identity:wt2:local:inst-1',
        repo: '',
        path: 'a.ts',
        source: { kind: 'worktree', staged: false }
      })
    ).toEqual({ requestId: 'request-1', ok: true })
    expect(openDiff).toHaveBeenCalledTimes(1)
  })

  it('still resolves a direct SSH identity by its exact key', () => {
    useAppStore.setState({
      worktreesByRepo: {
        [REPO]: [
          makeWorktree({
            id: WORKTREE_B,
            repoId: REPO,
            path: '/work/b',
            identity: createWorktreeIdentity({
              worktreeId: WORKTREE_B,
              executionHostId: 'ssh:ssh-target-1',
              instanceId: 'inst-7'
            }),
            hostId: 'ssh:ssh-target-1'
          })
        ]
      }
    })
    const openDiff = spyOpenDiff()

    expect(
      openWorkspaceDiff({
        kind: 'open-diff',
        requestId: 'request-1',
        workspaceId: 'identity:wt2:ssh%3Assh-target-1:inst-7',
        repo: '',
        path: 'a.ts',
        source: { kind: 'worktree', staged: false }
      })
    ).toEqual({ requestId: 'request-1', ok: true })
    expect(openDiff).toHaveBeenCalledWith(WORKTREE_B, '/work/b/a.ts', 'a.ts', 'typescript', false, {
      repoPath: ''
    })
  })

  it('does not match the same instance owned by another runtime environment', () => {
    const openDiff = spyOpenDiff()

    expect(
      openWorkspaceDiff({
        kind: 'open-diff',
        requestId: 'request-1',
        workspaceId: 'identity:wt2:runtime%3Aenv-2:inst-9',
        repo: '',
        path: 'a.ts',
        source: { kind: 'worktree', staged: false }
      })
    ).toMatchObject({ requestId: 'request-1', ok: false, code: 'workspace_not_found' })
    expect(openDiff).not.toHaveBeenCalled()
  })

  it('does not rebuild an identity for a row without a runtime owner', () => {
    seedPairedWorktree({ runtimeOwnerEnvironmentId: undefined })
    const openDiff = spyOpenDiff()

    expect(
      openWorkspaceDiff({
        kind: 'open-diff',
        requestId: 'request-1',
        workspaceId: PAIRED_WORKSPACE_ID,
        repo: '',
        path: 'a.ts',
        source: { kind: 'worktree', staged: false }
      })
    ).toMatchObject({ requestId: 'request-1', ok: false, code: 'workspace_not_found' })
    expect(openDiff).not.toHaveBeenCalled()
  })
})
