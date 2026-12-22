import { describe, expect, it, vi } from 'vitest'
import type { RuntimeRpcResponse } from '../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import type { PluginGitHostRelay } from '../workers/host-api/plugin-host-git-bindings'
import {
  createPluginGitHostRelay,
  PLUGIN_GIT_HOST_RELAY_RESPONSE_TIMEOUT_MS,
  PLUGIN_GIT_HOST_RELAY_TIMEOUT_MS,
  PLUGIN_GIT_HOST_RELAY_WRITE_TIMEOUT_MS,
  type PluginGitHostRelayDeps
} from './plugin-git-host-relay'

const userDataPath = '/tmp/orca-user-data'

type RelayCall = PluginGitHostRelayDeps['callRuntimeEnvironment']

function reply(result: unknown): RuntimeRpcResponse<unknown> {
  return { id: 'req-1', ok: true, result, _meta: { runtimeId: 'rt-1' } }
}

function refusal(message: string, code = 'boom'): RuntimeRpcResponse<unknown> {
  return { id: 'req-1', ok: false, error: { code, message, data: undefined } }
}

function relay(options: { paired?: Record<string, string>; call?: RelayCall }): PluginGitHostRelay {
  const paired = options.paired ?? {}
  return createPluginGitHostRelay({
    userDataPath,
    resolvePairedWorktreeId: (environmentId, instanceId) =>
      paired[`${environmentId}\0${instanceId}`] ?? null,
    callRuntimeEnvironment: options.call ?? (async () => reply(null))
  })
}

describe('createPluginGitHostRelay', () => {
  it('TC-RELAY-1 正常：按环境与 instanceId 找到配对行的原始 worktreeId', () => {
    const found = relay({
      paired: {
        'env-1\0inst-9': 'repo1::/home/dev/app',
        'env-1\0inst-10': 'repo1::/home/dev/other'
      }
    })
    expect(found.resolvePairedWorktreeId('env-1', 'inst-10')).toBe('repo1::/home/dev/other')
  })

  it('TC-RELAY-2 边界：环境或 instanceId 未命中时回答 null，不猜', () => {
    const found = relay({ paired: { 'env-1\0inst-9': 'repo1::/home/dev/app' } })
    expect(found.resolvePairedWorktreeId('env-2', 'inst-9')).toBeNull()
    expect(found.resolvePairedWorktreeId('env-1', 'inst-missing')).toBeNull()
  })

  it('TC-RELAY-3 正常：转发成功时返回 result，并带上 15 秒连接预算、60 秒回复预算与取消信号', async () => {
    const call = vi.fn<RelayCall>(async () => reply({ items: [] }))
    const found = relay({ call })
    const signal = new AbortController().signal
    await expect(
      found.callRuntimeEnvironment('env-1', 'git.history', { worktree: 'id:a' }, signal)
    ).resolves.toEqual({ items: [] })
    expect(call).toHaveBeenCalledWith(
      userDataPath,
      'env-1',
      'git.history',
      { worktree: 'id:a' },
      PLUGIN_GIT_HOST_RELAY_TIMEOUT_MS,
      undefined,
      undefined,
      { signal, responseTimeoutMs: PLUGIN_GIT_HOST_RELAY_RESPONSE_TIMEOUT_MS }
    )
    // options 必须恰为两项：toStrictEqual 会把值为 undefined 的键也算作差异。
    expect(call.mock.calls[0]?.[7]).toStrictEqual({
      signal,
      responseTimeoutMs: PLUGIN_GIT_HOST_RELAY_RESPONSE_TIMEOUT_MS
    })
  })

  it('TC-RELAY-4 异常：服务端拒绝时抛 PluginHostCallError(unavailable)', async () => {
    const found = relay({ call: async () => refusal('server refused') })
    await expect(found.callRuntimeEnvironment('env-1', 'git.history', {})).rejects.toMatchObject({
      code: 'unavailable',
      message: 'server refused'
    })
  })

  it('仅仓库扫描方法缺失时报告能力错误，不回显服务原文', async () => {
    const missing = relay({ call: async () => refusal('内部信息', 'method_not_found') })
    await expect(
      missing.callRuntimeEnvironment('env-1', 'worktree.scanGitRepos', {})
    ).rejects.toMatchObject({
      code: 'action_failed',
      message: expect.stringContaining('worktree.scanGitRepos')
    })
    await expect(missing.callRuntimeEnvironment('env-1', 'git.fetch', {})).rejects.toMatchObject({
      code: 'unavailable'
    })
    const offline = relay({ call: async () => refusal('offline') })
    await expect(
      offline.callRuntimeEnvironment('env-1', 'worktree.scanGitRepos', {})
    ).rejects.toMatchObject({ code: 'unavailable' })
  })

  it('TC-RELAY-5 异常：传输失败原样抛出，不回落本机', async () => {
    const failure = new Error('unreachable')
    const call = vi.fn<RelayCall>(async () => {
      throw failure
    })
    const found = relay({ call })
    await expect(found.callRuntimeEnvironment('env-1', 'git.history', {})).rejects.toBe(failure)
    // 失败前调用已带回复预算：异常路径不得回退到不带回复预算的旧参数。
    expect(call).toHaveBeenCalledWith(
      userDataPath,
      'env-1',
      'git.history',
      {},
      PLUGIN_GIT_HOST_RELAY_TIMEOUT_MS,
      undefined,
      undefined,
      { responseTimeoutMs: PLUGIN_GIT_HOST_RELAY_RESPONSE_TIMEOUT_MS }
    )
    expect(call.mock.calls[0]?.[7]).toStrictEqual({
      responseTimeoutMs: PLUGIN_GIT_HOST_RELAY_RESPONSE_TIMEOUT_MS
    })
  })

  it('TC-RELAY-6 边界：读方法不带 signal 时 options 只含 60 秒回复预算', async () => {
    const call = vi.fn<RelayCall>(async () => reply({ items: [] }))
    const found = relay({ call })
    await found.callRuntimeEnvironment('env-1', 'git.refs', { worktree: 'id:a' })
    expect(call).toHaveBeenCalledWith(
      userDataPath,
      'env-1',
      'git.refs',
      { worktree: 'id:a' },
      PLUGIN_GIT_HOST_RELAY_TIMEOUT_MS,
      undefined,
      undefined,
      { responseTimeoutMs: PLUGIN_GIT_HOST_RELAY_RESPONSE_TIMEOUT_MS }
    )
    // 无 signal 时 options 不得出现 signal 键。
    expect(call.mock.calls[0]?.[7]).toStrictEqual({
      responseTimeoutMs: PLUGIN_GIT_HOST_RELAY_RESPONSE_TIMEOUT_MS
    })
  })

  it('TC-009-1 正常：每个写方法都使用 120 秒超时', async () => {
    // 新增的文件写方法（DP-20261208-01）走 runtime 的 bulk 名，必须与既有写方法同一预算。
    for (const method of [
      'git.fetch',
      'git.pull',
      'git.createBranch',
      'git.switchBranch',
      'git.bulkStage',
      'git.bulkUnstage',
      'git.bulkDiscard'
    ]) {
      const call = vi.fn<RelayCall>(async () => reply({ ok: true }))
      const found = relay({ call })

      await found.callRuntimeEnvironment('env-1', method, { worktree: 'id:a' })

      expect(call).toHaveBeenCalledWith(
        userDataPath,
        'env-1',
        method,
        { worktree: 'id:a' },
        PLUGIN_GIT_HOST_RELAY_WRITE_TIMEOUT_MS,
        undefined,
        undefined,
        {}
      )
      // 写方法不得携带 responseTimeoutMs 键（含 undefined 值）。
      expect(call.mock.calls[0]?.[7]).toStrictEqual({})
    }
  })

  it('TC-009-2 边界：写方法带 signal 时 options 只含 signal，不含回复预算', async () => {
    const call = vi.fn<RelayCall>(async () => reply({ ok: true }))
    const found = relay({ call })
    const signal = new AbortController().signal

    await found.callRuntimeEnvironment('env-1', 'git.fetch', { worktree: 'id:a' }, signal)

    expect(call).toHaveBeenCalledWith(
      userDataPath,
      'env-1',
      'git.fetch',
      { worktree: 'id:a' },
      PLUGIN_GIT_HOST_RELAY_WRITE_TIMEOUT_MS,
      undefined,
      undefined,
      { signal }
    )
    // 写方法带 signal 时 options 恰为 { signal }。
    expect(call.mock.calls[0]?.[7]).toStrictEqual({ signal })
  })

  it('TC-009-3 异常：写方法服务端拒绝时抛 PluginHostCallError(unavailable)', async () => {
    const call = vi.fn<RelayCall>(async () => refusal('server refused'))
    const found = relay({ call })

    await expect(found.callRuntimeEnvironment('env-1', 'git.fetch', {})).rejects.toMatchObject({
      code: 'unavailable',
      message: 'server refused'
    })
    expect(call).toHaveBeenCalledWith(
      userDataPath,
      'env-1',
      'git.fetch',
      {},
      PLUGIN_GIT_HOST_RELAY_WRITE_TIMEOUT_MS,
      undefined,
      undefined,
      {}
    )
    // 写方法拒绝路径也不得携带 responseTimeoutMs 键。
    expect(call.mock.calls[0]?.[7]).toStrictEqual({})
  })
})
