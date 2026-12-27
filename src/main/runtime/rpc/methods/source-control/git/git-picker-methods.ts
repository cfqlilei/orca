import {
  GitRefs,
  GitRepoPage,
  GitBranchPage,
  GitGraphContext
} from '../../../../../../shared/rpc-contract/source-control/git-params'
import {
  scanWorkspaceRepos,
  type ScannedWorkspaceRepo
} from '../../../../../git/repos/workspace-repo-scan'
import { pickerPage, pickerSnapshot, projectBranches } from '../../../../../git/repos/git-picker'
import { defineMethod } from '../../../core'
import type { z } from 'zod'
import type { OrcaRuntimeService } from '../../../../orca-runtime'

type Workspace = { showManagedWorktree(selector: string): Promise<{ path: string }> }
type PickerRuntime = Workspace &
  Pick<OrcaRuntimeService, 'getRuntimeGitRefs' | 'getRuntimeGitStatus'>

const repositories = pickerSnapshot<ScannedWorkspaceRepo[]>()
const references = pickerSnapshot<Awaited<ReturnType<typeof readRefs>>>()

/** 仅在工作区所在主机建立完整索引，避免旧接口的一千条引用上限。 */
async function readRefs(runtime: PickerRuntime, params: { worktree: string; repoPath?: string }) {
  const [refs, status] = await Promise.all([
    runtime.getRuntimeGitRefs(
      params.worktree,
      undefined,
      params.repoPath,
      Number.POSITIVE_INFINITY
    ),
    runtime.getRuntimeGitStatus(params.worktree, { includeUpstreamStatus: true }, params.repoPath)
  ])
  if (status.readError) {
    throw new Error(status.readError)
  }
  const branch = status.branch?.replace(/^refs\/heads\//, '') ?? ''
  const upstream = status.upstreamStatus
  return {
    branch,
    head: status.head ?? null,
    items: projectBranches(refs, branch),
    upstreamSha: upstream?.hasUpstream
      ? (refs.find(
          (ref) => ref.category === 'remote branches' && ref.name === upstream.upstreamName
        )?.revision ?? null)
      : null,
    tags: refs
      .filter((ref) => ref.category === 'tags')
      .map((ref) => ({ name: ref.name, sha: ref.revision }))
  }
}

/** 分支选择器和图复用同一个仓库快照，重新加载首页时主动换新。 */
async function snapshotOf(
  runtime: PickerRuntime,
  params: { worktree: string; repoPath?: string },
  revision: string | true | undefined
) {
  const { path } = await runtime.showManagedWorktree(params.worktree)
  return references(JSON.stringify([path, params.repoPath ?? '']), revision, () =>
    readRefs(runtime, params)
  )
}

/** 仓库标签与面板使用相同语言和根目录标记。 */
export async function repoPage(
  params: z.output<typeof GitRepoPage>,
  { runtime }: { runtime: Workspace }
) {
  const { path } = await runtime.showManagedWorktree(params.worktree)
  const snapshot = await repositories(path, params.revision, () => scanWorkspaceRepos(path))
  const zh = params.locale === 'zh'
  return pickerPage(
    snapshot.rows,
    params,
    (row) => row.relPath,
    (row) => {
      const suffix = row.relPath || (zh ? '工作树根' : 'workspace root')
      return zh ? `${row.name}（${suffix}）` : `${row.name} (${suffix})`
    },
    snapshot.revision
  )
}

/** 在当前仓库的所有分支中定位和过滤。 */
export async function branchPage(
  params: z.output<typeof GitBranchPage>,
  { runtime }: { runtime: PickerRuntime }
) {
  const snapshot = await snapshotOf(runtime, params, params.revision)
  return pickerPage(
    snapshot.rows.items,
    params,
    (row) => row.name,
    (row) => (row.isHead ? `${row.name} · HEAD` : row.name),
    snapshot.revision
  )
}

/** 保留当前分支、所选主线和当前页附属引用。 */
export async function graphContext(
  params: z.output<typeof GitGraphContext>,
  { runtime }: { runtime: PickerRuntime }
) {
  const {
    rows: { branch, head, upstreamSha, tags, items }
  } = await snapshotOf(runtime, params, params.reuseSnapshot || undefined)
  const selected = params.branch && params.branch !== 'HEAD' ? params.branch : branch
  const shas = new Set(params.shas)
  return {
    head,
    branch,
    upstreamSha,
    mainlineSha:
      selected === branch ? head : (items.find((row) => row.name === selected)?.sha ?? null),
    tags: tags.filter((tag) => tag.sha && shas.has(tag.sha)).map((tag) => tag.name),
    branches: items.filter(
      (row) => row.isHead || row.name === selected || (row.sha && shas.has(row.sha))
    )
  }
}

/** 运行端先检索再分页，远程调用只返回窗口数据。 */
export const GIT_PICKER_METHODS = [
  defineMethod({
    name: 'git.refs',
    permission: 'workspace',
    share: 'not-shared',
    params: GitRefs,
    handler: async (params, { runtime }) =>
      runtime.getRuntimeGitRefs(params.worktree, params.query, params.repoPath)
  }),
  defineMethod({
    name: 'git.repoPage',
    permission: 'workspace',
    share: 'not-shared',
    params: GitRepoPage,
    handler: repoPage
  }),
  defineMethod({
    name: 'git.branchPage',
    permission: 'workspace',
    share: 'not-shared',
    params: GitBranchPage,
    handler: branchPage
  }),
  defineMethod({
    name: 'git.graphContext',
    permission: 'workspace',
    share: 'not-shared',
    params: GitGraphContext,
    handler: graphContext
  })
]
