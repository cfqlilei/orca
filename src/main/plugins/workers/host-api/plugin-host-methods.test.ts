import { describe, expect, it, vi } from 'vitest'
import { executePluginHostCall } from './plugin-host-methods'
import { UNSCOPED_PLUGIN_HOST_CALL } from './plugin-host-call-scope'
import type { PluginHostServices } from './plugin-host-method-bindings'
import type { PluginRuntimeRpc } from './plugin-host-runtime-call'
import type { PluginAuditEntry } from '../../logging/plugin-audit-log'

// 宿主调用总入口的写操作审计（AC-015）：mutation 方法在审计 sink 缺失或 attempt 写失败时
// 必须拒绝执行，且拒绝发生在底层运行时被调用之前。

type AuditRecord = (entry: PluginAuditEntry) => Promise<void>

function fakeRuntime() {
  return vi.fn<PluginRuntimeRpc>(async () => undefined)
}

function fakeAudit(record: AuditRecord = async () => {}) {
  return { record: vi.fn<AuditRecord>(record) }
}

/** 一次 git.fetch 调用：worker 面、workspace:write 能力、根仓工作区。 */
function callFetch(
  runtimeRpc: ReturnType<typeof fakeRuntime>,
  audit?: ReturnType<typeof fakeAudit>
) {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the git.fetch binding reads only the runtimeRpc service.
  const services = { runtimeRpc } as unknown as PluginHostServices
  return executePluginHostCall({
    pluginId: 'acme.git-graph',
    method: 'git.fetch',
    params: { workspaceId: 'ws-1' },
    surface: 'worker',
    grantedCapabilities: ['workspace:write'],
    services,
    scope: UNSCOPED_PLUGIN_HOST_CALL,
    ...(audit ? { audit } : {})
  })
}

describe('executePluginHostCall mutation audit', () => {
  it('TC-016-1 正常：审计 sink 可用时先记 attempt 再执行，成功后记 ok', async () => {
    const runtimeRpc = fakeRuntime()
    const audit = fakeAudit()

    const outcome = await callFetch(runtimeRpc, audit)

    expect(outcome).toEqual({ ok: true, value: { ok: true } })
    expect(runtimeRpc).toHaveBeenCalledWith(
      'git.fetch',
      { worktree: 'id:ws-1' },
      expect.objectContaining({ plugin: { key: 'acme.git-graph', name: 'acme.git-graph' } })
    )
    expect(audit.record.mock.calls.map(([entry]) => entry.outcome)).toEqual(['attempt', 'ok'])
    for (const [entry] of audit.record.mock.calls) {
      expect(entry).toMatchObject({
        actor: 'plugin:acme.git-graph',
        method: 'git.fetch',
        summary: ''
      })
      expect(entry.ts).toBeTypeOf('number')
    }
    // attempt 必须在副作用之前落审计，否则审计不可用时无法阻止写操作。
    expect(audit.record.mock.invocationCallOrder[0]).toBeLessThan(
      runtimeRpc.mock.invocationCallOrder[0]!
    )
  })

  it('TC-016-2 边界：审计 sink 缺失时返回 unavailable，且不调用运行时', async () => {
    const runtimeRpc = fakeRuntime()

    const outcome = await callFetch(runtimeRpc)

    expect(outcome).toEqual({
      ok: false,
      code: 'unavailable',
      error: 'mutation audit log is not available'
    })
    expect(runtimeRpc).not.toHaveBeenCalled()
  })

  it('TC-016-3 异常：attempt 审计写失败时返回 action_failed，且不调用运行时', async () => {
    const runtimeRpc = fakeRuntime()
    const audit = fakeAudit(async () => {
      throw new Error('audit log is read-only')
    })

    const outcome = await callFetch(runtimeRpc, audit)

    expect(outcome).toEqual({
      ok: false,
      code: 'action_failed',
      error: 'mutation audit log could not be written'
    })
    expect(audit.record).toHaveBeenCalledTimes(1)
    expect(runtimeRpc).not.toHaveBeenCalled()
  })
})

describe('workspace.readContext path projection', () => {
  const context = {
    worktreeId: 'repo::/work/app',
    path: '/work/app',
    branch: 'main',
    displayName: 'app'
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the readContext binding reads only these two services.
  const services = {
    resolveActiveWorktreeContext: async () => context,
    listWorktreeTerminals: async () => []
  } as unknown as PluginHostServices

  const call = (surface: 'worker' | 'panel', params: unknown) =>
    executePluginHostCall({
      pluginId: 'acme.git-graph',
      method: 'workspace.readContext',
      params,
      surface,
      grantedCapabilities: ['workspace:read'],
      services
    })

  it('gives a worker the path only when it asks with includePath', async () => {
    const asked = await call('worker', { includePath: true })
    expect(asked).toEqual({
      ok: true,
      value: expect.objectContaining({ path: '/work/app', workspaceId: 'repo::/work/app' })
    })
    const plain = await call('worker', {})
    expect(plain.ok).toBe(true)
    if (plain.ok) {
      expect(plain.value).not.toHaveProperty('path')
    }
  })

  it('strips path and raw workspace id from panels even when includePath is passed', async () => {
    const panel = await call('panel', { includePath: true })
    expect(panel.ok).toBe(true)
    if (panel.ok) {
      expect(panel.value).not.toHaveProperty('path')
      expect(panel.value).not.toHaveProperty('workspaceId')
    }
  })
})
