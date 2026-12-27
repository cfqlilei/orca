import { expect, it } from 'vitest'
import type { GitHistoryItemRef } from '../../../../../../shared/git/history/git-history-types'
import type { GitStatusResult } from '../../../../../../shared/git/status/git-status-types'
import { branchPage, graphContext, repoPage } from './git-picker-methods'
import { gitRepoRootFor } from '../../../../integrations/git/runtime-git-repo-path'

it('paginates beyond 1000 refs, keeps off-page graph facts and invalidates stale revisions', async () => {
  const head = 'a'.repeat(40)
  const tip = 'b'.repeat(40)
  const refs: GitHistoryItemRef[] = Array.from({ length: 1101 }, (_, i) => ({
    name: 'topic-' + i,
    id: 'refs/heads/topic-' + i,
    category: 'branches',
    revision: i === 0 ? head : tip
  }))
  refs.push(
    { name: 'v1', id: 'refs/tags/v1', category: 'tags', revision: head },
    {
      name: 'origin/topic-0',
      id: 'refs/remotes/origin/topic-0',
      category: 'remote branches',
      revision: tip
    }
  )
  let reads = 0
  const runtime = {
    showManagedWorktree: async () => ({ path: '/workspace' }),
    async getRuntimeGitRefs(_selector: string, _query?: string, repo?: string, limit = 1000) {
      gitRepoRootFor('/workspace', repo)
      reads++
      return refs.slice(0, limit)
    },
    async getRuntimeGitStatus(): Promise<GitStatusResult> {
      return {
        head,
        branch: 'refs/heads/topic-0',
        entries: [],
        conflictOperation: 'unknown',
        upstreamStatus: { hasUpstream: true, upstreamName: 'origin/topic-0', ahead: 1, behind: 2 }
      }
    }
  }
  const page = { worktree: 'test', offset: 1100, limit: 10, query: '' }
  const result = await branchPage(page, { runtime })
  expect(result.total).toBe(1101)
  expect(result.items.map((item) => item.name)).toEqual(['topic-1100'])
  const query = { worktree: 'test', branch: 'topic-1100', shas: [head], reuseSnapshot: true }
  const graph = await graphContext(query, { runtime })
  expect(graph).toMatchObject({
    branch: 'topic-0',
    head,
    upstreamSha: tip,
    mainlineSha: tip,
    tags: ['v1']
  })
  expect(graph.branches.map((row) => row.name)).toEqual(['topic-0', 'topic-1100'])
  refs.shift()
  expect((await branchPage({ ...page, revision: result.revision }, { runtime })).total).toBe(1101)
  expect(reads).toBe(1)
  expect((await branchPage(page, { runtime })).total).toBe(1100)
  expect((await branchPage({ ...page, revision: result.revision }, { runtime })).items).toEqual([])
  await expect(branchPage({ ...page, repoPath: '../outside' }, { runtime })).rejects.toThrow(
    'invalid_repo_path'
  )
})

it('reads the workspace root as a single localized search match', async () => {
  const result = await repoPage(
    { worktree: 'test', query: '工作树根', locale: 'zh', offset: 0, limit: 1 },
    { runtime: { showManagedWorktree: async () => ({ path: process.cwd() }) } }
  )
  expect(result.total).toBe(1)
  expect(result.items[0]?.relPath).toBe('')
})
