import type { TerminalOscColorQueryReplyColors } from '../../../../src/shared/terminal/protocol/queries/terminal-osc-color-reply'
import {
  terminalViewColorQueryReplyColors,
  type TerminalViewAttributes
} from '../../../../src/shared/terminal/protocol/queries/terminal-view-attributes'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../transport/rpc/rpc-operation-result-reader'
import { sessionWriteUnreadReplySchema } from '../../transport/rpc/rpc-uninterpreted-reply-schemas'
import type { RpcResponse } from '../../transport/rpc/rpc-wire-types'

export type MobileTerminalViewerColorsParams = {
  colors: Required<TerminalOscColorQueryReplyColors>
  attributes: TerminalViewAttributes
}

function isPermanentRefusalCode(code: unknown): boolean {
  return code === 'method_not_found' || code === 'forbidden'
}

function isPermanentRefusalError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    isPermanentRefusalCode(error.code)
  )
}

export const terminalViewerColorsSet = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'terminal.set-viewer-colors',
    method: 'terminal.setViewerColors',
    acceptance: 'success-result-or-skip',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('terminal-viewer-colors-set', sessionWriteUnreadReplySchema)
  })
)

/**
 * Pushes the phone palette to its host on each connection; identical palettes are skipped and
 * permanent refusals (an older host) stop retries until the next connection.
 */
export function createMobileTerminalViewerColorsPush<Client>(
  send: (client: Client, params: MobileTerminalViewerColorsParams) => Promise<RpcResponse>
) {
  let connected: { client: Client; unsupported: boolean; lastAttributesKey: string | null } | null =
    null
  const current = (client: Client) => {
    if (!connected || connected.client !== client) {
      connected = { client, unsupported: false, lastAttributesKey: null }
    }
    return connected
  }
  const markUnsupported = (client: Client) => {
    if (connected?.client === client) {
      connected.unsupported = true
    }
  }
  return {
    push(client: Client, attributes: TerminalViewAttributes): void {
      const connection = current(client)
      if (connection.unsupported) {
        return
      }
      const key = JSON.stringify(attributes)
      if (connection.lastAttributesKey === key) {
        return
      }
      connection.lastAttributesKey = key
      const params: MobileTerminalViewerColorsParams = {
        colors: terminalViewColorQueryReplyColors(attributes),
        attributes
      }
      void send(client, params).then(
        (response) => {
          if (!response.ok && isPermanentRefusalCode(response.error.code)) {
            markUnsupported(client)
          }
        },
        (error: unknown) => {
          if (isPermanentRefusalError(error)) {
            markUnsupported(client)
          }
        }
      )
    },
    disconnect(): void {
      connected = null
    }
  }
}
