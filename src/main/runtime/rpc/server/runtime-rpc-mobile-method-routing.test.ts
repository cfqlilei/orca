import { describe, expect, it } from 'vitest'
import {
  EXECUTION_HOST_METHODS,
  MOBILE_RPC_METHOD_ROUTES
} from './runtime-rpc-mobile-method-routing'

describe('mobile terminal viewer colors route', () => {
  it('allows terminal.setViewerColors on the execution host', () => {
    expect(EXECUTION_HOST_METHODS).toContain('terminal.setViewerColors')
    expect(MOBILE_RPC_METHOD_ROUTES.get('terminal.setViewerColors')).toBe('execution-host')
  })
})
