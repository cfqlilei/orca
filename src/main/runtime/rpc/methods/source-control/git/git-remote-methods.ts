import { defineMethod } from '../../../core'
import { GitRemotes } from '../../../../../../shared/rpc-contract/source-control/git-params'

export const GIT_REMOTE_METHODS = [
  defineMethod({
    name: 'git.remotes',
    permission: 'workspace',
    share: 'not-shared',
    params: GitRemotes,
    handler: async (params, { runtime }) =>
      runtime.getRuntimeGitRemotes(params.worktree, params.repoPath)
  })
]
