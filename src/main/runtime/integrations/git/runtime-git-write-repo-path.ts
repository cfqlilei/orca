import { realpath } from 'node:fs/promises'
import { sep } from 'node:path'
import { gitRepoRootFor } from './runtime-git-repo-path'

/**
 * The repository root one write addresses, proven inside the worktree on disk. The lexical check
 * in `gitRepoRootFor` cannot see a symlink that leaves the workspace, and a write through one
 * would stage, discard or commit files outside it; the read paths keep their cheaper lexical rule.
 * @param worktreePath the resolved worktree root
 * @param repoPath root-relative repository path; absent or empty is the worktree itself
 * @returns the same root `gitRepoRootFor` returns (the link path, not its target)
 * @throws `invalid_repo_path` when the path exists but resolves outside the worktree
 */
export async function writeRepoRootFor(
  worktreePath: string,
  repoPath: string | undefined
): Promise<string> {
  const root = gitRepoRootFor(worktreePath, repoPath)
  if (repoPath === undefined || repoPath === '') {
    return root
  }
  const [realWorktree, realRoot] = await Promise.all([realpath(worktreePath), realpath(root)])
  if (realRoot !== realWorktree && !realRoot.startsWith(`${realWorktree}${sep}`)) {
    throw new Error('invalid_repo_path')
  }
  return root
}
