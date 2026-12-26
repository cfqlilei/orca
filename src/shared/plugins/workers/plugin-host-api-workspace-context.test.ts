import { expect, it } from 'vitest'
import { workspaceChangedPayloadSchema } from '../events/plugin-events'
import {
  PLUGIN_HOST_API,
  PLUGIN_HOST_API_MINOR,
  pluginHostApiMinorFor,
  pluginWorkspaceContextSchema
} from './plugin-host-api'
import { PLUGIN_HOST_API_1_11_SINCE } from './plugin-host-api-1-11'
import { PLUGIN_HOST_API_MINOR_SINCE } from './plugin-host-api-releases'

it('advertises the focused path only to workers', () => {
  expect(PLUGIN_HOST_API_MINOR).toBe(11)
  expect(PLUGIN_HOST_API_MINOR_SINCE[11]).toBe(PLUGIN_HOST_API_1_11_SINCE)
  expect(PLUGIN_HOST_API_1_11_SINCE).toBe('1.4.324')
  expect(pluginHostApiMinorFor(['workspace.readContext'], 'worker')).toBe(11)
  expect(pluginHostApiMinorFor(['workspace.readContext'], 'panel')).toBe(0)
  expect(pluginHostApiMinorFor(['workspace.readContext'], 'editor')).toBe(0)
})

it('TC-001-1 takes includePath on workspace.readContext and advertises it as host API 1.11', () => {
  const spec = PLUGIN_HOST_API['workspace.readContext']
  const base = { workspaceId: 'ws-1', branch: 'main', displayName: 'app', terminals: [] }

  expect(spec.params.safeParse(undefined).success).toBe(true)
  expect(spec.params.safeParse({}).success).toBe(true)
  expect(spec.params.safeParse({ includePath: true }).success).toBe(true)
  expect(spec.params.safeParse({ includePath: false }).success).toBe(true)
  expect(spec.params.safeParse({ includePath: 'yes' }).success).toBe(false)
  expect(spec.params.safeParse({ other: true }).success).toBe(false)
  expect(spec.paramsSince).toEqual({ includePath: 11 })
  expect(pluginWorkspaceContextSchema.parse(base)).toEqual(base)
  expect(pluginWorkspaceContextSchema.parse({ ...base, path: '/work/app' })).toEqual({
    ...base,
    path: '/work/app'
  })
  expect(pluginWorkspaceContextSchema.safeParse({ ...base, path: '' }).success).toBe(false)
  expect(pluginWorkspaceContextSchema.safeParse({ ...base, extra: true }).success).toBe(false)
})

it('refuses a path in workspace.changed even from a development event', () => {
  const context = { branch: 'main', displayName: 'app', terminals: [] }
  expect(workspaceChangedPayloadSchema.safeParse({ context }).success).toBe(true)
  expect(
    workspaceChangedPayloadSchema.safeParse({ context: { ...context, path: '/work/app' } }).success
  ).toBe(false)
})
