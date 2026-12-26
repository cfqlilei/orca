import { afterEach, describe, expect, it } from 'vitest'
import {
  AgentLaunch,
  AgentLaunchReplay
} from '../../../../src/shared/rpc-contract/agent-launch/agent-launch-params'
import { CreateTerminalTab } from '../../../../src/shared/rpc-contract/session-tabs/session-tabs-schemas-params'
import { createFakeRpcClient } from '../../mobile-web-shell/test-support/bridge-host-test-fakes'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { RpcResponse } from '../../transport/rpc/rpc-wire-types'
import { applyMobileColorScheme } from '../../theme/mobile-theme'
import {
  agentLaunchCreateParams,
  agentLaunchExistingParams
} from '../../session/agent-launch/agent-launch-request'
import { requestMobileSessionTerminalCreate } from '../session/creation/mobile-session-terminal-create-request'
import { mobileTerminalCreateThemeParams } from './mobile-terminal-theme'

afterEach(() => {
  applyMobileColorScheme('dark')
})

function fakeClient(capture: { method?: string; params?: unknown }): RpcClient {
  return {
    ...createFakeRpcClient(),
    sendRequest: async (method, params): Promise<RpcResponse> => {
      capture.method = method
      capture.params = params
      return { id: 'rpc', ok: true, result: { tab: { type: 'terminal', id: 'tab-1' } } }
    }
  }
}

describe('mobile create request theme params', () => {
  it('attaches the current phone palette to session.tabs.createTerminal requests', async () => {
    applyMobileColorScheme('light')
    const capture: { method?: string; params?: unknown } = {}
    await requestMobileSessionTerminalCreate({
      client: fakeClient(capture),
      worktreeId: 'wt',
      clientMutationId: 'mutation-1'
    })

    expect(capture.method).toBe('session.tabs.createTerminal')
    const parsed = CreateTerminalTab.parse(capture.params)
    const expected = mobileTerminalCreateThemeParams('light')
    expect(parsed.terminalColorQueryReplies).toEqual(expected.terminalColorQueryReplies)
    expect(parsed.terminalViewAttributes).toEqual(expected.terminalViewAttributes)
  })

  it('attaches the current phone palette to agent.launch and agent.launchReplay params', () => {
    applyMobileColorScheme('dark')
    const expected = mobileTerminalCreateThemeParams('dark')
    const created = AgentLaunch.parse(
      agentLaunchCreateParams('codex', { repo: 'id:repo-1', name: 'feature' })
    )
    expect(created.terminalColorQueryReplies).toEqual(expected.terminalColorQueryReplies)
    expect(created.terminalViewAttributes).toEqual(expected.terminalViewAttributes)

    const existing = AgentLaunchReplay.parse(
      agentLaunchExistingParams({
        agent: 'codex',
        worktreeId: 'wt',
        operationId: '1766300000000-0123456789abcdef0123456789abcdef'
      })
    )
    expect(existing.terminalColorQueryReplies).toEqual(expected.terminalColorQueryReplies)
    expect(existing.terminalViewAttributes).toEqual(expected.terminalViewAttributes)
  })
})
