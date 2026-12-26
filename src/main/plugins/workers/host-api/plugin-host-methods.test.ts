import { describe, expect, it } from 'vitest'
import { executePluginHostCall } from './plugin-host-methods'
import type { PluginHostServices } from './plugin-host-method-bindings'

describe('workspace.readContext path projection', () => {
  const context = {
    worktreeId: 'repo::/work/app',
    path: '/work/app',
    branch: 'main',
    displayName: 'app'
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: 读取上下文只调用这两项服务。
  const services = {
    resolveActiveWorktreeContext: async () => context,
    listWorktreeTerminals: async () => []
  } as unknown as PluginHostServices

  const call = (surface: 'worker' | 'panel' | 'editor', params: unknown) =>
    executePluginHostCall({
      pluginId: 'acme.workspace',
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
    for (const params of [undefined, {}, { includePath: false }]) {
      const plain = await call('worker', params)
      expect(plain.ok).toBe(true)
      expect(plain).not.toHaveProperty('value.path')
    }
  })

  it.each(['panel', 'editor'] as const)(
    'strips path and raw workspace id from %s even when includePath is passed',
    async (surface) => {
      const frame = await call(surface, { includePath: true })
      expect(frame.ok).toBe(true)
      expect(frame).not.toHaveProperty('value.path')
      expect(frame).not.toHaveProperty('value.workspaceId')
    }
  )
})
